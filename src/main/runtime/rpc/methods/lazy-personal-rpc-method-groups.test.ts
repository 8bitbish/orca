import { describe, expect, it } from 'vitest'
import { eraseRpcMethods } from '../core'
import { DEFAULT_LAZY_RPC_METHOD_GROUPS, EAGER_RPC_METHODS } from './eager-rpc-method-registry'
import { NATIVE_CHAT_LINK_PREVIEW_METHODS } from './native-chat/native-chat-link-preview'
import { NATIVE_CHAT_PROOF_MEDIA_METHODS } from './native-chat/native-chat-proof-media'
import { NATIVE_CHAT_SLACK_METHODS } from './native-chat/native-chat-slack'
import { TERMINAL_MESSAGE_QUEUE_METHODS } from './terminal/terminal-message-queue'

// The served registry is EAGER_RPC_METHODS + the lazy groups (runtime-rpc-state.ts), never
// ALL_RPC_METHODS. A personal method that no group loads answers method_not_found: on
// 1.4.287–1.4.304 Companion got that for every proof image (nativeChat.proofMediaInfo).
const PERSONAL_METHOD_NAMES = eraseRpcMethods([
  ...NATIVE_CHAT_PROOF_MEDIA_METHODS,
  ...NATIVE_CHAT_SLACK_METHODS,
  ...NATIVE_CHAT_LINK_PREVIEW_METHODS,
  ...TERMINAL_MESSAGE_QUEUE_METHODS
]).map((method) => method.name)

/** What the dispatcher would find for a name: an eager method, else the first matching lazy group's. */
async function served(name: string): Promise<string | undefined> {
  if (eraseRpcMethods(EAGER_RPC_METHODS).some((method) => method.name === name)) {
    return name
  }
  const group = DEFAULT_LAZY_RPC_METHOD_GROUPS.find((entry) => entry.matches(name))
  if (!group) {
    return undefined
  }
  return eraseRpcMethods(await group.load()).find((method) => method.name === name)?.name
}

describe('personal RPC methods are served', () => {
  it.each([
    'nativeChat.proofMediaInfo',
    'nativeChat.proofMediaRead',
    'nativeChat.proofMediaThumbnail',
    'nativeChat.proofImageRegion',
    'nativeChat.slackImage',
    'nativeChat.linkPreview',
    'terminalMessageQueue.list'
  ])('%s resolves through the lazy groups', async (name) => {
    expect(PERSONAL_METHOD_NAMES).toContain(name)
    expect(await served(name)).toBe(name)
  })

  it('every personal method resolves, and upstream chat methods still do', async () => {
    for (const name of [
      ...PERSONAL_METHOD_NAMES,
      'nativeChat.readSession',
      'nativeChat.subscribe'
    ]) {
      expect(await served(name), name).toBe(name)
    }
  })
})
