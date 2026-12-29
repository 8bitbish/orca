import { claudeRecord, claudeText } from './claude-structured-item-translation'

type Scope = { sessionId: string; parentToolUseId: string | null }

/** When each streamed thinking block opened, so a thought with no words still has a duration. */
export function createClaudeSilentThinkingStarts() {
  const scopes = new Map<string, Map<number, number>>()
  const scopeKey = (scope: Scope): string => `${scope.sessionId}/${scope.parentToolUseId ?? ''}`
  return {
    observe: (frame: Record<string, unknown>, observedAt: number): void => {
      const event = claudeRecord(frame.event)
      const sessionId = claudeText(frame.session_id)
      if (frame.type !== 'stream_event' || !event || !sessionId) {
        return
      }
      const key = scopeKey({ sessionId, parentToolUseId: claudeText(frame.parent_tool_use_id) })
      if (event.type === 'message_start') {
        scopes.delete(key)
      } else if (
        event.type === 'content_block_start' &&
        typeof event.index === 'number' &&
        claudeRecord(event.content_block)?.type === 'thinking'
      ) {
        const starts = scopes.get(key) ?? new Map<number, number>()
        starts.set(event.index, observedAt)
        scopes.set(key, starts)
      }
    },
    take: (scope: Scope, index: number): number | undefined => {
      const starts = scopes.get(scopeKey(scope))
      const startedAt = starts?.get(index)
      starts?.delete(index)
      return startedAt
    },
    clearRoot: (sessionId: string): void => {
      scopes.delete(scopeKey({ sessionId, parentToolUseId: null }))
    },
    clear: (): void => scopes.clear()
  }
}
