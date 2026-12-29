import type { AgentJournalItemIdentity } from '#shared/agent-session/journal/agent-session-journal-identity'
import type { AgentJournalMessageItem } from '#shared/agent-session/journal/agent-session-journal-types'
import type { AgentJournalTurnScope } from '#shared/agent-session/journal/agent-session-journal-turn-scope'
import { agentJournalItemKey } from '#shared/agent-session/journal/agent-session-journal-item-key'
import { nativeChatThoughtMarkerBlocks } from '#shared/native-chat-thought-marker'
import {
  endedJournalReasoning,
  journalReasoningBody
} from '../../../native-chat/agent-session-journal/item-lifecycle/journal-reasoning-row'
import type { AgentSessionDeltaCoalescerDeps } from '../../../native-chat/agent-session-wire/publication/subscribers/agent-session-delta-coalescer'
import type { StructuredAgentSessionEventSink } from '../../../native-chat/agent-session-wire/journal-ingress/structured-agent-session-event-sink'
import { NATIVE_CHAT_NARRATION_PRESENTATION } from '#shared/native-chat/transcript/row-content/native-chat-narration'
import { isClaudeNarration } from '../../transcripts/claude-narration'
import { createClaudeStreamedBlockRegistry } from './claude-streamed-block-identity'
import { createClaudeSilentThinkingStarts } from './claude-silent-thinking-starts'
import {
  createClaudeStreamedTextCheckpoints,
  type ClaudeStreamedBlockEnd
} from './claude-streamed-text-checkpoints'
import {
  claudeRecord,
  claudeText,
  claudeThinkingIdentity,
  claudeThinkingText,
  type ClaudeMessageEnvelope
} from './claude-structured-item-translation'
import type { ClaudeSubagentLinkageSource } from '../../subagents/claude-subagent-linkage'

function streamScope(frame: Record<string, unknown>): string | null {
  const event = claudeRecord(frame.event)
  const sessionId = claudeText(frame.session_id)
  if (frame.type !== 'stream_event' || event?.type !== 'message_start' || !sessionId) {
    return null
  }
  return `${sessionId}/${claudeText(frame.parent_tool_use_id) ?? ''}`
}

export type ClaudeStreamedThinking = ReturnType<typeof createClaudeStreamedThinking>

export type ClaudeReasoningFinal = {
  identity: AgentJournalItemIdentity
  body: AgentJournalMessageItem
  startedAt?: number
}

/** Keep thinking deltas and their final frame on one row until finalization or turn end. */
export function createClaudeStreamedThinking(deps: {
  sink: StructuredAgentSessionEventSink
  producer: ClaudeSubagentLinkageSource
  turnScope: () => AgentJournalTurnScope
  coalesceMs?: number
  schedule?: AgentSessionDeltaCoalescerDeps['schedule']
}) {
  const blocks = createClaudeStreamedBlockRegistry('thinking')
  const silentStarts = createClaudeSilentThinkingStarts()
  /** `startedAt`: host time of the block's first visible words, when a chat can first show it. */
  const open = new Map<string, { scope: string; startedAt?: number }>()
  const checkpoints = createClaudeStreamedTextCheckpoints({
    ...(deps.coalesceMs === undefined ? {} : { coalesceMs: deps.coalesceMs }),
    ...(deps.schedule ? { schedule: deps.schedule } : {}),
    producer: deps.producer,
    sink: deps.sink,
    liveBody: (text) => journalReasoningBody(text, { state: 'running' }),
    persist: (identity, text, options, ended, onCommitted) => {
      const body = journalReasoningBody(
        text,
        ended ? endedJournalReasoning(ended.completedAt) : { state: 'running' }
      )
      if (body) {
        const startedAt = open.get(agentJournalItemKey(identity))?.startedAt
        deps.sink.appendItem(
          identity,
          body,
          {
            ...options,
            turnScope: deps.turnScope(),
            ...(startedAt === undefined ? {} : { observedAt: startedAt }),
            // Preserve terminal writes under pressure so reasoning cannot remain open.
            ...(ended ? { lifecycle: true } : {})
          },
          onCommitted
        )
        deps.sink.publish()
      }
    }
  })
  const finish = (ended: ClaudeStreamedBlockEnd, scope?: string): void => {
    checkpoints.finish(
      ended,
      scope === undefined ? undefined : (key) => open.get(key)?.scope === scope
    )
    for (const [key, block] of open) {
      if (scope === undefined || block.scope === scope) {
        open.delete(key)
      }
    }
  }

  return {
    observe: (frame: Record<string, unknown>, observedAt: number): boolean => {
      // A new message abandons unfinished blocks in the same stream.
      const restarted = streamScope(frame)
      if (restarted !== null) {
        finish({ completedAt: observedAt }, restarted)
      }
      silentStarts.observe(frame, observedAt)
      if (blocks.placeAt(frame)) {
        return true
      }
      const delta = blocks.observe(frame)
      if (!delta) {
        return false
      }
      const identity = delta.identity
      if (identity.provider === 'claude') {
        const key = agentJournalItemKey(identity)
        if (open.get(key)?.startedAt === undefined) {
          open.set(key, {
            scope: `${identity.sessionId}/${delta.parentToolUseId ?? ''}`,
            ...(/\S/.test(delta.text) ? { startedAt: observedAt } : {})
          })
        }
      }
      checkpoints.append(identity, delta.text, delta.parentToolUseId)
      return true
    },
    /** Close the streamed row if present; only words seen before it give an observed duration. */
    finalize: (
      envelope: ClaudeMessageEnvelope,
      observedAt: number,
      /** A relay continuation's final: with no streamed block, its block stop places it. */
      continued = false
    ): ClaudeReasoningFinal | null => {
      const thinking = envelope.content.filter((part) => {
        const type = claudeRecord(part)?.type
        return type === 'thinking' || type === 'redacted_thinking'
      })
      if (thinking.length === 0) {
        return null
      }
      const streamed = blocks.reconcile(envelope)
      const identity =
        streamed?.identity ?? claudeThinkingIdentity(envelope.sessionId, envelope.uuid)
      const key = agentJournalItemKey(identity)
      const retired = streamed?.retired ? agentJournalItemKey(streamed.retired) : key
      // A textless final frame still closes its streamed row.
      // `||`: a thought with no text reads '' here, and the streamed text still wins.
      const text = claudeThinkingText(envelope) || checkpoints.latest(retired) || ''
      const silentSince = streamed ? silentStarts.take(envelope, streamed.index) : undefined
      const startedAt = open.get(retired)?.startedAt ?? (text.trim() ? undefined : silentSince)
      for (const each of new Set([key, retired])) {
        checkpoints.forget(each)
        open.delete(each)
      }
      if (streamed?.retired) {
        deps.sink.appendTombstone(streamed.retired, { lifecycle: true })
      }
      const ended = endedJournalReasoning(startedAt === undefined ? undefined : observedAt)
      // Thinking with no text still journals: it is the row "Thought for Ns" reads.
      const body: AgentJournalMessageItem = journalReasoningBody(
        text,
        ended,
        isClaudeNarration(thinking) ? NATIVE_CHAT_NARRATION_PRESENTATION : undefined
      ) ?? {
        kind: 'message',
        role: 'reasoning',
        blocks: nativeChatThoughtMarkerBlocks(),
        ...ended
      }
      const { messageId } = envelope
      if (!streamed && continued && messageId) {
        blocks.holdUnplaced({ ...envelope, messageId }, (row) => {
          deps.sink.appendItem(row, body, { turnScope: deps.turnScope(), lifecycle: true })
          deps.sink.appendTombstone(identity, { lifecycle: true })
        })
      }
      return { identity, body, startedAt }
    },
    /** End root reasoning only; a subagent's streams continue. */
    finishRoot: (sessionId: string, completedAt: number): void => {
      finish({ completedAt }, `${sessionId}/`)
      blocks.clearScope(sessionId, null)
      silentStarts.clearRoot(sessionId)
    },
    finishOpen: (completedAt: number): void => {
      finish({ completedAt })
      blocks.clear()
      silentStarts.clear()
    },
    flush: checkpoints.flush,
    reattribute: checkpoints.reattribute,
    dispose: (): void => {
      blocks.clear()
      silentStarts.clear()
      open.clear()
      checkpoints.dispose()
    },
    get pending() {
      return checkpoints.pending
    },
    get unsaved() {
      return checkpoints.unsaved
    }
  }
}
