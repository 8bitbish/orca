import {
  TerminalMessageQueueHost,
  type ResolvedTerminalMessageQueueTarget,
  type TerminalMessageQueueTargetRef
} from './terminal-message-queue-host'
import { deliverQueuedMessage, QUEUE_INTERRUPT_KEY } from './terminal-message-queue-delivery'
import { messageQueueStatusSourceFromHookServer } from './terminal-message-queue-status-source'
import { watchTranscriptForInterrupts } from './terminal-message-queue-transcript-watch'
import { isSshOwnedPtyId } from '../runtime/session-lifecycle/projection/runtime-owned-pty-id'
import { sendAgentTurn } from '../runtime/orchestration/turn-delivery/send-agent-turn'
import type { PtyExits } from '../runtime/terminal/lifecycle/pty-exits-contract'
import type { TerminalInputPart } from '../runtime/terminal/input/terminal-input-part'
import type { TerminalRecords } from '../runtime/terminal/records/terminal-records-contract'
import type { TerminalQueuedMessage } from '../../shared/terminal-message-queue-contract'

type TerminalMessageQueueDeps = {
  records: TerminalRecords
  input: Pick<TerminalInputPart, 'sendTerminal' | 'sendTerminalAgentPrompt'>
}

/** Hosts the per-terminal message queue next to the PTYs it writes to. */
export class TerminalMessageQueuePart {
  readonly queue = new TerminalMessageQueueHost(
    {
      resolveTarget: (ref) => this.resolveTarget(ref),
      paneKeyForPty: (ptyId) => this.deps.records.ptysById.get(ptyId)?.paneKey ?? null,
      deliver: (target, item, agent) => this.deliver(target, item, agent),
      interrupt: async (target) => {
        try {
          await this.deps.input.sendTerminal(
            target.handle,
            { text: QUEUE_INTERRUPT_KEY },
            { inputKind: 'driving' }
          )
          return true
        } catch {
          return false
        }
      }
    },
    watchTranscriptForInterrupts
  )

  constructor(private readonly deps: TerminalMessageQueueDeps) {}

  /** The execution host's hook server is the queue's status store; until then every lead reads `unknown`. */
  attachHookServer(server: Parameters<typeof messageQueueStatusSourceFromHookServer>[0]): void {
    this.queue.attachStatusSource(messageQueueStatusSourceFromHookServer(server))
  }

  /** Runs before the exit is processed, while the PTY's record still names its incarnation. */
  notePtyExit(
    ...[ptyId, exitCode, exitIncarnationId, options]: Parameters<PtyExits['onPtyExit']>
  ): void {
    const incarnationId = this.deps.records.ptysById.get(ptyId)?.incarnationId ?? undefined
    if (
      exitIncarnationId !== undefined &&
      incarnationId !== undefined &&
      exitIncarnationId !== incarnationId
    ) {
      return
    }
    // Why: an SSH exit the host did not confirm is a lost view of the PTY, not its death.
    const unconfirmedSsh =
      isSshOwnedPtyId(ptyId) && exitCode < 0 && options?.hostExitConfirmed !== true
    this.queue.onPtyExit(ptyId, unconfirmedSsh ? 'unverifiable' : 'exited')
  }

  private resolveTarget(
    ref: TerminalMessageQueueTargetRef
  ): ResolvedTerminalMessageQueueTarget | null {
    const { records } = this.deps
    if (ref.terminal) {
      const ptyId =
        records.getLivePtyForHandle(ref.terminal)?.pty.ptyId ??
        records.handles.get(ref.terminal)?.ptyId
      return ptyId ? { ptyId, handle: ref.terminal } : null
    }
    const pty = ref.ptyId ? records.ptysById.get(ref.ptyId) : undefined
    return ref.ptyId && pty ? { ptyId: ref.ptyId, handle: records.issuePtyHandle(pty) } : null
  }

  private deliver(
    target: ResolvedTerminalMessageQueueTarget,
    item: TerminalQueuedMessage,
    sessionAgent: string | null
  ): ReturnType<typeof deliverQueuedMessage> {
    const { records, input } = this.deps
    const pty = records.ptysById.get(target.ptyId)
    const agent = sessionAgent ?? pty?.foregroundAgent ?? pty?.launchAgent ?? null
    const write = async (action: { text?: string; enter?: boolean }): Promise<void> => {
      await input.sendTerminal(target.handle, action, { inputKind: 'driving' })
    }
    return deliverQueuedMessage(
      {
        writeRaw: (bytes) => write({ text: bytes }),
        sendPrompt: async (text) => {
          await sendAgentTurn({
            kind: 'terminal',
            runtime: input,
            handle: target.handle,
            turn: { purpose: 'queued-message', body: text, operationId: item.id }
          })
        },
        submit: () => write({ enter: true }),
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms))
      },
      item,
      agent
    )
  }
}
