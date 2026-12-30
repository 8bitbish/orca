// `terminalMessageQueue.*` — prompts sent while a terminal agent is mid-turn, held on the execution
// host and delivered in order at each turn end. Gated by TERMINAL_MESSAGE_QUEUE_RUNTIME_CAPABILITY:
// clients that predate it keep writing straight to the terminal and never see a queued reply.

import { randomUUID } from 'node:crypto'
import { defineMethod, defineStreamingMethod, type RpcContext } from '../../core'
import {
  TerminalMessageQueueEdit,
  TerminalMessageQueueRemove,
  TerminalMessageQueueSubmit,
  TerminalMessageQueueSubscribe,
  TerminalMessageQueueTarget,
  TerminalMessageQueueUnsubscribe
} from '../../../../../shared/rpc-contract/terminal-message-queue-params'
import { bindStructuredAgentSessionStream } from '../structured-sessions/subscriptions/structured-agent-session-status-stream'

function targetOf(params: { terminal?: string; ptyId?: string }): {
  terminal?: string
  ptyId?: string
} {
  return {
    ...(params.terminal ? { terminal: params.terminal } : {}),
    ...(params.ptyId ? { ptyId: params.ptyId } : {})
  }
}

// One per stream: a paired phone multiplexes every chat's stream over one socket, so the frame id
// keeps one unsubscribe from ending a sibling's stream.
function subscriptionIdFor(ctx: RpcContext, frameId: string): string {
  return `terminalMessageQueue:${ctx.connectionId ?? 'local'}:${frameId}`
}

function queueOf(ctx: RpcContext): RpcContext['runtime']['parts']['messageQueue']['queue'] {
  return ctx.runtime.parts.messageQueue.queue
}

export const TERMINAL_MESSAGE_QUEUE_METHODS = [
  defineMethod({
    name: 'terminalMessageQueue.submit',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: TerminalMessageQueueSubmit,
    handler: async (params, ctx) =>
      queueOf(ctx).submit(targetOf(params), params.session, {
        text: params.text,
        ...(params.imagePaths ? { imagePaths: params.imagePaths } : {})
      })
  }),
  defineMethod({
    name: 'terminalMessageQueue.list',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: TerminalMessageQueueTarget,
    handler: async (params, ctx) => ({ snapshot: queueOf(ctx).list(targetOf(params)) })
  }),
  defineMethod({
    name: 'terminalMessageQueue.remove',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: TerminalMessageQueueRemove,
    handler: async (params, ctx) => ({
      snapshot: queueOf(ctx).remove(targetOf(params), params.itemId)
    })
  }),
  defineMethod({
    name: 'terminalMessageQueue.edit',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: TerminalMessageQueueEdit,
    handler: async (params, ctx) =>
      queueOf(ctx).edit(targetOf(params), params.itemId, {
        ...(params.text !== undefined ? { text: params.text } : {}),
        ...(params.editing !== undefined ? { editing: params.editing } : {})
      })
  }),
  defineMethod({
    name: 'terminalMessageQueue.stop',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: TerminalMessageQueueTarget,
    handler: async (params, ctx) => queueOf(ctx).stop(targetOf(params), params.session)
  }),
  defineMethod({
    name: 'terminalMessageQueue.sendNext',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: TerminalMessageQueueTarget,
    handler: async (params, ctx) => queueOf(ctx).sendNext(targetOf(params))
  }),
  defineStreamingMethod({
    name: 'terminalMessageQueue.subscribe',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: TerminalMessageQueueSubscribe,
    handler: async (params, ctx, emit) => {
      const subscriptionId = subscriptionIdFor(ctx, ctx.requestId ?? randomUUID())
      let dispose = (): void => {}
      const stream = bindStructuredAgentSessionStream(ctx, subscriptionId, () => {
        dispose()
        emit({ type: 'end' })
      })
      if (stream.isClosed()) {
        return
      }
      dispose = queueOf(ctx).subscribe(targetOf(params), params.session, emit)
      if (stream.isClosed()) {
        dispose()
      }
    }
  }),
  // Gated by TERMINAL_MESSAGE_QUEUE_UNSUBSCRIBE_RUNTIME_CAPABILITY. A socket close still ends every
  // stream it carried; this ends one while the socket stays up.
  defineMethod({
    name: 'terminalMessageQueue.unsubscribe',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: TerminalMessageQueueUnsubscribe,
    handler: async (params, ctx) => {
      ctx.runtime.parts.events.subscriptions.cleanup(subscriptionIdFor(ctx, params.subscriptionId))
      return { unsubscribed: true }
    }
  })
]
