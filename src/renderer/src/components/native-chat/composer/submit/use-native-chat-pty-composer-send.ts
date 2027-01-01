import { readNativeChatComposerDraft } from '@/store/native-chat/drafts/native-chat-composer-draft-store'
import { recoverUnsentSlashDraft } from './recover-unsent-slash-draft'
import { formatAgentTypeLabel } from '../../../../../../shared/agent-status/presentation/agent-type-label'
import { serializeNativeChatAgentReferences } from '../pickers/native-chat-agent-reference-send'
import {
  nativeChatReplyCustody,
  readNativeChatReplyTarget,
  restoreNativeChatReplyTarget,
  settleNativeChatReplySend,
  type NativeChatReplyTarget
} from '@/store/native-chat/replies/native-chat-reply-target'
import {
  nativeChatSendCarriesReply,
  withNativeChatReplyContext
} from '@/store/native-chat/replies/native-chat-reply-quote'
import {
  admitNativeChatPastedText,
  resolveNativeChatPastedText
} from '../../paste/native-chat-composer-pasted-text-references'
import { useCallback, useContext, type Dispatch, type SetStateAction } from 'react'
import { NativeChatComposerHostQueueContext } from '../../native-chat-composer-host-queue-context'
import type { AgentType } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import type { NativeChatLaunchDraft } from '@/lib/agent-session/launch/prompt/native-chat-launch-prompt'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '../../../../store/index'
import { emitNativeChatMessageSent } from '@/lib/agent-session/telemetry/native-chat-telemetry'
import {
  backendChatDelivery,
  sendNativeChatMessage,
  sendNativeChatTypedCommand,
  submitNativeChatPrompt,
  type NativeChatSendHandle
} from '../../session/terminal/send/native-chat-runtime-send'
import { sendNativeChatMessageWithImageAttachments } from '../../session/terminal/send/native-chat-runtime-image-send'
import { watchRuntimePtyAnswers } from '@/runtime/hosted-terminals/input/runtime-terminal-answer-watch'
import { resolveNativeChatLaunchDraftSend } from '../../drafts/native-chat-launch-draft-send'
import {
  nativeChatComposerTargetIsRemote,
  type NativeChatResolvedTarget
} from './native-chat-composer-target'
import { isSlashCommandDraft } from '../../../../../../shared/native-chat/input/commands/native-chat-slash-commands'
import type { NativeChatPickerState } from '../pickers/use-native-chat-picker-state'
import type { NativeChatSendClassification } from '../../../../../../shared/native-chat/input/commands/native-chat-slash-commands'
import type { NativeChatSendLifecycle } from '../../session/terminal/send/use-native-chat-send-lifecycle'
import type { NativeChatPtySessionOptionsSurface } from '../../../../../../shared/native-chat/input/session-options/native-chat-pty-session-options'
import type { NativeChatOptimisticSendOutcome } from '../../session/terminal/delivery/native-chat-optimistic-send-outcome'
import {
  answerNativeChatCommandInComposer,
  type NativeChatLocalCommandAnswer
} from '../../session/options/terminal/use-native-chat-local-command-answer'

/** How a terminal chat delivers a send: slash-like text alone is typed as a command; anything with images is a message. */
function nativeChatPtySendRoute(
  classification: NativeChatSendClassification,
  imageCount: number
): 'command' | 'message' {
  return classification !== 'chat' && imageCount === 0 ? 'command' : 'message'
}

/** Claude's sends already report their own answers, and a local write has none. */
function watchUnobservedAnswers(agent: AgentType, ptyId: string): (() => Promise<boolean>) | null {
  return agent !== 'claude' && nativeChatComposerTargetIsRemote(ptyId)
    ? watchRuntimePtyAnswers(ptyId)
    : null
}

function reportUnansweredSend(
  handle: NativeChatSendHandle,
  allAccepted: () => Promise<boolean>,
  pendingId: string | undefined,
  report: NativeChatOptimisticSendOutcome | undefined
): void {
  void handle.outcome?.then(async (outcome) => {
    const accepted = await allAccepted()
    if (pendingId && (outcome !== 'submitted' || !accepted)) {
      report?.holdUnanswered(pendingId)
    }
  })
}

type PtyComposerSendArgs = {
  agent: AgentType
  draft: string
  draftScopeKey: string
  imageAttachments: readonly { path: string }[]
  disabled: boolean
  isDispatchingSessionOption: boolean
  launchDraft?: NativeChatLaunchDraft | null
  launchDraftResolved: boolean
  readTerminalDraft?: () => string | null
  resolveTarget: () => NativeChatResolvedTarget | null
  classifySend: NativeChatPickerState['classifySend']
  onOptimisticSend?: (text: string, imagePaths?: string[], recovery?: boolean) => string | undefined
  optimisticSendOutcome?: NativeChatOptimisticSendOutcome
  onSlashCommand?: (command: string, output?: string) => void
  onCommandSent: (command: string, delivery: NativeChatSendHandle) => void
  answerCommandLocally?: NativeChatLocalCommandAnswer
  onSubmitted?: () => void
  sessionOptionsSurface: NativeChatPtySessionOptionsSurface | null
  terminalTabId: string
  trackPendingSend: NativeChatSendLifecycle['trackPendingSend']
  setDraft: (value: string) => void
  setCaret: Dispatch<SetStateAction<number>>
  clearSkillOrigin: () => void
  clearImageAttachments: () => void
  setNotice: (notice: string | null) => void
}

/** A failed chat message sent again as-is; the draft is left alone. */
export type NativeChatPtyRetry = { text: string; imagePaths?: string[] }

export function useNativeChatPtyComposerSend(
  args: PtyComposerSendArgs
): (send?: string | NativeChatPtyRetry) => boolean {
  const queue = useContext(NativeChatComposerHostQueueContext)
  // A string `cardReply` (a project card's action) is sent as typed text and leaves the draft alone.
  return useCallback(
    (send?: string | NativeChatPtyRetry): boolean => {
      const cardReply = typeof send === 'string' ? send : undefined
      const retry = typeof send === 'object' ? send : undefined
      const keepDraft = send !== undefined
      let text = cardReply ?? retry?.text ?? args.draft
      const imagePaths =
        retry?.imagePaths ??
        (keepDraft ? [] : args.imageAttachments.map((attachment) => attachment.path))
      if ((text.trim() === '' && imagePaths.length === 0) || args.disabled) {
        return false
      }
      // Prevent option commands from interleaving with prompt writes on the PTY input line.
      if (args.isDispatchingSessionOption) {
        return false
      }
      const target = args.resolveTarget()
      if (!target) {
        return false
      }
      const classification = retry ? 'chat' : args.classifySend(text)
      // A card reply is never a composer-answered command; only the typed draft can be.
      if (
        cardReply === undefined &&
        classification === 'command' &&
        answerNativeChatCommandInComposer(args)
      ) {
        return false
      }
      let replyTarget: NativeChatReplyTarget | null = null
      if (cardReply === undefined) {
        if (!admitNativeChatPastedText(args.draftScopeKey, text, args.setNotice)) {
          return false
        }
        const submitted = readNativeChatComposerDraft(args.draftScopeKey)
        text = retry
          ? resolveNativeChatPastedText(args.draftScopeKey, text)
          : serializeNativeChatAgentReferences(text, submitted.document, submitted.pastedTextFiles)
        // Quoted once into the sent text; a retry resends that text and never reads the current reply.
        // Only a message carries the reply; a real command keeps it for the next message.
        replyTarget =
          !retry && nativeChatSendCarriesReply(classification, imagePaths.length)
            ? readNativeChatReplyTarget(args.draftScopeKey)
            : null
        if (replyTarget) {
          text = withNativeChatReplyContext(text, replyTarget, formatAgentTypeLabel(args.agent))
        }
      }
      const settlesReply = !retry && cardReply === undefined
      if (classification === 'chat' && queue?.willQueue) {
        // Why: typed into a mid-turn TUI, the prompt is absorbed into the running turn. The host
        // holds it instead; if it answers that the agent went idle meanwhile, or cannot hold it,
        // the prompt goes out the way it always did.
        void queue.enqueue(text, imagePaths).then((outcome) => {
          if (outcome !== 'queued') {
            sendNow(args, target, text, imagePaths, classification, retry !== undefined)
          }
        })
        if (settlesReply) {
          settleNativeChatReplySend(args.draftScopeKey, replyTarget?.id)
        }
        finishSend(args, keepDraft)
        return true
      }
      const sent = sendNow(args, target, text, imagePaths, classification, retry !== undefined)
      // An unreadable input line leaves the draft in place to retry.
      if (!sent) {
        return false
      }
      if (settlesReply) {
        settleDraftSend(args.draftScopeKey, replyTarget, classification, sent)
      }
      finishSend(args, keepDraft)
      return true
    },
    [args, queue]
  )
}

function sendNow(
  args: PtyComposerSendArgs,
  target: NativeChatResolvedTarget,
  text: string,
  imagePaths: string[],
  classification: ReturnType<NativeChatPickerState['classifySend']>,
  retry: boolean
): SentPtyMessage | null {
  const { sendOptions: launchSendOptions } = resolveNativeChatLaunchDraftSend({
    launchDraft: args.launchDraft,
    launchDraftResolved: args.launchDraftResolved,
    agent: args.agent,
    readInputLine: () => args.readTerminalDraft?.()
  })
  if (launchSendOptions.clearInput === null) {
    args.setNotice(translate('components.native-chat.messageNotSent', 'Message not sent'))
    return null
  }
  let pendingId: string | undefined
  let pendingHandle: NativeChatSendHandle | null = null
  let writeRefused = false
  const delivery = backendChatDelivery(target.ptyId, () =>
    Boolean(pendingId && args.optimisticSendOutcome)
  )
  // Observed writes report a refusal; a slash send has no pending row, so its outcome must.
  const sendOptions =
    args.agent === 'claude' || classification !== 'chat' || delivery
      ? {
          ...launchSendOptions,
          ...delivery,
          onWriteRejected: () => {
            writeRefused = true
            // A retry can still be uncertain if only Enter failed. Let its outcome settle it once.
            if (pendingId && !(retry && pendingHandle?.outcome)) {
              args.optimisticSendOutcome?.reject(pendingId)
            }
          },
          onWriteUnconfirmed: () => {
            if (pendingId) {
              args.optimisticSendOutcome?.holdUnconfirmed(pendingId, Boolean(delivery))
            }
          }
        }
      : launchSendOptions
  const allAccepted =
    !retry && classification === 'chat' && (imagePaths.length > 0 || text.trim().length > 0)
      ? watchUnobservedAnswers(args.agent, target.ptyId)
      : null
  // Why: slash-like text must not silently drop its attached images.
  if (nativeChatPtySendRoute(classification, imagePaths.length) === 'command') {
    pendingHandle =
      args.agent === 'codex' && isSlashCommandDraft(text)
        ? sendNativeChatTypedCommand(target.ptyId, text, sendOptions)
        : sendNativeChatMessage(target.ptyId, text, sendOptions)
  } else if (imagePaths.length > 0) {
    pendingHandle = sendNativeChatMessageWithImageAttachments(
      args.agent,
      target.ptyId,
      text,
      imagePaths,
      sendOptions
    )
  } else if (text.trim().length > 0) {
    pendingHandle = sendNativeChatMessage(target.ptyId, text, sendOptions)
  } else {
    submitNativeChatPrompt(target.ptyId)
  }
  if (classification !== 'chat') {
    if (pendingHandle) {
      args.trackPendingSend(pendingHandle)
    }
    if (classification === 'command' && pendingHandle) {
      args.onCommandSent(text.trim(), pendingHandle)
    }
  } else {
    pendingId = args.onOptimisticSend?.(text, imagePaths, retry)
    if (pendingHandle) {
      args.trackPendingSend(pendingHandle, pendingId)
      if (allAccepted) {
        reportUnansweredSend(pendingHandle, allAccepted, pendingId, args.optimisticSendOutcome)
      } else if (retry && pendingId) {
        const id = pendingId
        void pendingHandle.outcome?.then((outcome) => {
          if (outcome === 'not-submitted') {
            args.optimisticSendOutcome?.reject(id)
          } else if (outcome === 'uncertain') {
            args.optimisticSendOutcome?.holdUnconfirmed(id, Boolean(delivery))
          }
        })
      }
    }
  }
  emitNativeChatMessageSent({
    agent: args.agent,
    runtime: nativeChatComposerTargetIsRemote(target.ptyId) ? 'remote' : 'local'
  })
  // The launch draft's TUI line was consumed by this write either way.
  useAppStore.getState().clearNativeChatLaunchDraft(args.terminalTabId)
  return { pendingHandle, pendingId, writeRefused: () => writeRefused }
}

type SentPtyMessage = {
  pendingHandle: NativeChatSendHandle | null
  pendingId: string | undefined
  writeRefused: () => boolean
}

// A shown message returns as "not sent → Edit" with its quote; without one, an unsent message puts
// the reply back, and an unsent slash send its whole draft too. Call before the box is cleared.
function settleDraftSend(
  scopeKey: string,
  replyTarget: NativeChatReplyTarget | null,
  classification: NativeChatSendClassification,
  sent: SentPtyMessage
): void {
  const unshownReply =
    settleNativeChatReplySend(scopeKey, replyTarget?.id) && !sent.pendingId ? replyTarget : null
  const takenAt = nativeChatReplyCustody(scopeKey)
  const restoreReply = (): void => {
    if (unshownReply) {
      restoreNativeChatReplyTarget(scopeKey, unshownReply, takenAt)
    }
  }
  if (classification !== 'chat' && sent.pendingHandle) {
    recoverUnsentSlashDraft(scopeKey, sent.pendingHandle, sent.writeRefused, restoreReply)
    return
  }
  void sent.pendingHandle?.outcome?.then((outcome) => {
    if (outcome === 'not-submitted') {
      restoreReply()
    }
  })
}

function finishSend(args: PtyComposerSendArgs, keepDraft: boolean): void {
  args.onSubmitted?.()
  if (keepDraft) {
    return
  }
  args.setDraft('')
  args.setCaret(0)
  args.clearSkillOrigin()
  args.clearImageAttachments()
  args.setNotice(null)
}
