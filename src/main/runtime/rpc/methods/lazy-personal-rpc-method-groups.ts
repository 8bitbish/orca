// Personal-only RPC methods, reachable through the lazy groups the runtime actually serves.
// Why: a method that no group loads answers method_not_found on the phone (1.4.287-1.4.304).
import { prefixRpcMethodGroup as group, type LazyRpcMethodGroup } from '../lazy-rpc-method-group'

/** Everything under `nativeChat.`: upstream's chat methods plus the personal ones. */
export async function loadNativeChatMethods() {
  const [chat, slack, linkPreview, proofMedia] = await Promise.all([
    import('./native-chat/native-chat'),
    import('./native-chat/native-chat-slack'),
    import('./native-chat/native-chat-link-preview'),
    import('./native-chat/native-chat-proof-media')
  ])
  return [
    ...chat.NATIVE_CHAT_METHODS,
    ...slack.NATIVE_CHAT_SLACK_METHODS,
    ...linkPreview.NATIVE_CHAT_LINK_PREVIEW_METHODS,
    ...proofMedia.NATIVE_CHAT_PROOF_MEDIA_METHODS
  ]
}

export const LAZY_PERSONAL_RPC_METHOD_GROUPS = [
  group(
    ['terminalMessageQueue.'],
    async () => (await import('./terminal/terminal-message-queue')).TERMINAL_MESSAGE_QUEUE_METHODS,
    { streamingNames: ['terminalMessageQueue.subscribe'] }
  )
] as const satisfies readonly LazyRpcMethodGroup[]
