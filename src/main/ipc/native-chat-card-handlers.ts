import { registerLazyNativeChatHandlers } from './lazy-native-chat-handlers'
import type { AgentHookIpcRegistrar } from './agent-hooks/agent-hooks'
import { registerNativeChatSlackHandlers } from './native-chat-slack'
import { registerNativeChatLinkPreviewHandlers } from './native-chat-link-preview'
import { registerNativeChatProofHandlers } from './native-chat-proof'

/** Chat IPC plus what chat cards need: Slack names, link previews and proof media. Registered in
 *  place of the plain chat handlers so the core registrar stays within its line budget. */
export function registerNativeChatWithCardHandlers(registrar: AgentHookIpcRegistrar): void {
  registerLazyNativeChatHandlers(registrar)
  registerNativeChatSlackHandlers()
  registerNativeChatLinkPreviewHandlers()
  registerNativeChatProofHandlers()
}
