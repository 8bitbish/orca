import type { HostMoves } from '../../hosts/host-moves-contract'
import type { SidebarInputs } from '../../sidebar-inputs/sidebar-inputs-contract'
import type { TerminalMessageQueuePart } from '../../../terminal-message-queue/terminal-message-queue-part'
import type { TerminalRecords } from '../records/terminal-records-contract'
import type { PtyEnding } from './pty-ending-contract'

/** The entry point for a process exit: ends the PTY, then refreshes what showed it. */
export type PtyExits = {
  onPtyExit: PtyEnding['endPty']
}

export type PtyExitsDeps = {
  records: TerminalRecords
  hostMoves: HostMoves
  sidebar: SidebarInputs
  messageQueue: Pick<TerminalMessageQueuePart, 'notePtyExit'>
  ending: PtyEnding
}

/** What the runtime service offers its callers from here. */
export const PTY_EXITS_API = ['onPtyExit'] as const
