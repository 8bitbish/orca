import type { NativeChatMessage } from '../../../shared/native-chat/native-chat-types'
import { extractString } from '../../../shared/text/trimmed-string'
import { isNativeChatThoughtMarker } from '../../../shared/native-chat-thought-marker'
import { isClaudeNarration } from '../../claude/transcripts/claude-narration'
import { isClaudeNoResponseFiller } from './transcript-claude-harness-turn-records'
import { claudeThinkingOnlyBlocks } from './transcript-record-blocks'

/** An assistant record drawn as something other than a reply: null drops it, a message replaces
 *  it, undefined leaves it to the normal decoder. */
export function claudeAssistantAside(
  record: Record<string, unknown>,
  message: Record<string, unknown> | null,
  fallbackId: string,
  timestamp: number | null
): NativeChatMessage | null | undefined {
  if (record.type !== 'assistant') {
    return undefined
  }
  // Why: the harness's stand-in reply to a meta turn. Drawn, it is the newest prose of the
  // turn it lands in, so it would stand as that turn's answer and fold the real reply away.
  if (isClaudeNoResponseFiller(message)) {
    return null
  }
  const thought = claudeThinkingOnlyBlocks(message?.content)
  if (!thought) {
    return undefined
  }
  // Narration is words to the person, which the normal decoder marks as such.
  if (
    isClaudeNarration(message?.content) &&
    !isNativeChatThoughtMarker({ role: 'reasoning', blocks: thought })
  ) {
    return undefined
  }
  return {
    id: extractString(record.uuid) ?? extractString(message?.id) ?? fallbackId,
    role: 'reasoning',
    blocks: thought,
    timestamp,
    source: 'transcript'
  }
}
