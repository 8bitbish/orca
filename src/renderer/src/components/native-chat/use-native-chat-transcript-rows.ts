import { useMemo } from 'react'
import type { AgentType } from '../../../../shared/agent-status/contracts/agent-status-types'
import type { AgentJournalRenderItem } from '../../../../shared/agent-session/journal/agent-session-journal-types'
import type { NativeChatMessage } from '../../../../shared/native-chat/native-chat-types'
import type { NativeChatTurnRows } from './conversation/slots/use-native-chat-turn-membership'
import { useNativeChatShownRows } from './conversation/slots/use-native-chat-shown-rows'
import { useNativeChatTaskListPredecessors } from './tools/use-native-chat-task-list-predecessors'
import { useNativeChatRowTurns } from './use-native-chat-row-turns'

/** The message list's rows: the scope's turns with harness turns and thought timing layered on,
 *  the rows it draws, and what the list reads off them. */
export function useNativeChatTranscriptRows(
  session: { agent: AgentType; messages: readonly NativeChatMessage[] },
  scope: {
    agentId: string | null
    messages: readonly NativeChatMessage[]
    turnRows: NativeChatTurnRows
  },
  journalItems: readonly AgentJournalRenderItem[] | undefined
) {
  const conversation = scope.agentId === null
  const turnRows = useNativeChatRowTurns(session, scope.turnRows, journalItems, conversation)
  // Ids never change with a reply's text, so the set holds while one streams.
  const saved = turnRows.structureMessages ?? scope.messages
  const loadedMessageIds = useMemo(() => new Set(saved.map(({ id }) => id)), [saved])
  const shown = useNativeChatShownRows(turnRows)
  const taskListPredecessors = useNativeChatTaskListPredecessors(scope.messages)
  return {
    ...shown,
    turnRows,
    turns: conversation ? turnRows : null,
    liveTurnKey: turnRows.liveTurnKey,
    thoughtTiming: turnRows.thoughtTiming,
    saved,
    loadedMessageIds,
    taskListPredecessors
  }
}
