// The composer send on a host that holds mid-turn prompts (terminal.message-queue.v1), and the
// unchanged path on a host without one.

import { createElement } from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import type { MobileNativeChatSendOrigin } from './native-chat/transcript/sending/mobile-native-chat-pending-echo'
import { mobileNativeChatDraftDestination } from './native-chat/composer/drafts/mobile-native-chat-draft-inputs'
import type { MobileQueueSubmitOutcome } from './use-mobile-native-chat-message-queue'

const sendWithOutcome = vi.fn()
const clearInputWrite = vi.fn()
const heal = vi.fn()
vi.mock('./native-chat/composer/delivery/mobile-native-chat-send', () => ({
  sendMobileNativeChatMessageWithOutcome: (...args: unknown[]) => sendWithOutcome(...args),
  typeMobileNativeChatCommandWithOutcome: vi.fn(),
  clearMobileNativeChatInput: (...args: unknown[]) => clearInputWrite(...args),
  readMobileNativeChatInputClear: async () => '\u0015',
  openMobileNativeChatSendBudget: () => Date.now() + 15_000,
  MOBILE_NATIVE_CHAT_SEND_TIMEOUT_MS: 15_000,
  MOBILE_NATIVE_CHAT_MIN_WRITE_TIMEOUT_MS: 2_000
}))
vi.mock('./native-chat/composer/delivery/mobile-native-chat-stale-input', () => ({
  healMobileNativeChatStaleInput: (...args: unknown[]) => heal(...args)
}))

import { useMobileNativeChatQueuedMessageSend } from './native-chat/transcript/use-mobile-native-chat-queued-message-send'

type Send = ReturnType<typeof useMobileNativeChatQueuedMessageSend>

describe('useMobileNativeChatQueuedMessageSend', () => {
  let renderer: ReactTestRenderer | null = null
  let api: Send | null = null
  const origin: MobileNativeChatSendOrigin = {
    draftKey: 'k',
    draftDestination: mobileNativeChatDraftDestination('k'),
    draftEditGeneration: 0,
    pendingKey: 'p',
    normalizedText: '',
    boundary: { afterMessageId: null },
    sentAt: 0,
    queuedDuringWorkingEpoch: null
  }
  // The send goes through the mocked writers, so the client is never called.
  const client: RpcClient = {
    sendRequest: vi.fn(),
    subscribe: () => () => {},
    updateTerminalSubscriptionViewport: () => {},
    getState: () => 'connected',
    getReconnectAttempt: () => 0,
    getLastConnectedAt: () => null,
    onStateChange: () => () => {},
    notifyForeground: () => {},
    close: () => {}
  }
  const showSend = vi.fn()
  const refuseSend = vi.fn()
  const captureSendOrigin = vi.fn(() => origin)
  const clearDraftForSend = vi.fn()
  const restoreRejectedDraft = vi.fn()
  const onSendError = vi.fn()
  const queueSubmit = vi.fn<(text: string) => Promise<MobileQueueSubmitOutcome>>()

  const mount = (queue: typeof queueSubmit | null): void => {
    function Probe(): null {
      api = useMobileNativeChatQueuedMessageSend({
        client,
        enabled: true,
        handleRef: { current: 'term' },
        deviceTokenRef: { current: 'device' },
        agentRef: { current: 'claude' },
        commandSendRef: { current: vi.fn() },
        captureSendOrigin,
        readSeededLaunchDraftSeed: () => null,
        clearDraftForSend,
        restoreRejectedDraft,
        showSend,
        refuseSend,
        withdrawSend: vi.fn(),
        holdUnconfirmedSend: vi.fn(),
        onSendError,
        queueSubmit: queue,
        workingEpoch: null
      })
      return null
    }
    act(() => {
      renderer = create(createElement(Probe))
    })
  }

  const send = async (text: string): Promise<boolean | undefined> => {
    let accepted: boolean | undefined
    await act(async () => {
      accepted = await api?.send(text)
    })
    return accepted
  }

  beforeEach(() => {
    for (const mock of [
      sendWithOutcome,
      clearInputWrite,
      heal,
      showSend,
      refuseSend,
      clearDraftForSend,
      restoreRejectedDraft,
      onSendError,
      queueSubmit
    ]) {
      mock.mockReset()
    }
    sendWithOutcome.mockResolvedValue('accepted')
    clearInputWrite.mockResolvedValue(true)
    heal.mockResolvedValue(true)
  })
  afterEach(() => {
    act(() => renderer?.unmount())
    renderer = null
    api = null
  })

  it('hands a mid-turn send to the host and echoes nothing until it is delivered', async () => {
    queueSubmit.mockResolvedValue('queued')
    mount(queueSubmit)
    expect(await send('next question  ')).toBe(true)
    expect(queueSubmit).toHaveBeenCalledWith('next question', undefined)
    expect(clearDraftForSend).toHaveBeenCalledWith(origin, 'next question  ')
    expect(sendWithOutcome).not.toHaveBeenCalled()
    expect(clearInputWrite).not.toHaveBeenCalled()
    expect(heal).not.toHaveBeenCalled()
    expect(showSend).not.toHaveBeenCalled()
    expect(restoreRejectedDraft).not.toHaveBeenCalled()
  })

  it('sends the way it always did when the host answers direct', async () => {
    queueSubmit.mockResolvedValue('direct')
    mount(queueSubmit)
    expect(await send('hello')).toBe(true)
    expect(queueSubmit).toHaveBeenCalledTimes(1)
    expect(sendWithOutcome).toHaveBeenCalledTimes(1)
    expect(sendWithOutcome.mock.calls[0]![0]).toMatchObject({ terminal: 'term', text: 'hello' })
    expect(showSend).toHaveBeenCalledWith(expect.any(String), origin, 'hello', undefined)
    expect(restoreRejectedDraft).not.toHaveBeenCalled()
  })

  it('falls back to a direct send when the host refused the queue call outright', async () => {
    queueSubmit.mockResolvedValue('unavailable')
    mount(queueSubmit)
    expect(await send('hello')).toBe(true)
    expect(sendWithOutcome).toHaveBeenCalledTimes(1)
  })

  it('never types a send whose queue reply was lost, and gives the text back', async () => {
    queueSubmit.mockResolvedValue('unknown')
    mount(queueSubmit)
    expect(await send('maybe queued')).toBe(false)
    expect(sendWithOutcome).not.toHaveBeenCalled()
    expect(restoreRejectedDraft).toHaveBeenCalledWith(origin, 'maybe queued', { skillOrigin: null })
    expect(onSendError).toHaveBeenCalledWith('Queue unconfirmed — check the queue before resending')
  })

  it('reports a full queue and restores the draft', async () => {
    queueSubmit.mockResolvedValue('queue-full')
    mount(queueSubmit)
    expect(await send('one more')).toBe(false)
    expect(sendWithOutcome).not.toHaveBeenCalled()
    expect(restoreRejectedDraft).toHaveBeenCalledWith(origin, 'one more', { skillOrigin: null })
    expect(onSendError).toHaveBeenCalledWith('Message not sent (queue is full)')
  })

  it('keeps the words in the chat when the direct send that follows cannot heal the input', async () => {
    queueSubmit.mockResolvedValue('direct')
    heal.mockResolvedValue(false)
    mount(queueSubmit)
    expect(await send('hello')).toBe(false)
    expect(showSend).toHaveBeenCalledWith(expect.any(String), origin, 'hello', undefined)
    expect(refuseSend).toHaveBeenCalledWith(showSend.mock.calls[0]![0], expect.anything())
    expect(sendWithOutcome).not.toHaveBeenCalled()
  })

  it('keeps slash commands off the queue', async () => {
    queueSubmit.mockResolvedValue('queued')
    mount(queueSubmit)
    await send('/compact')
    expect(queueSubmit).not.toHaveBeenCalled()
  })

  it('keeps the old path on a host without the queue', async () => {
    mount(null)
    expect(await send('hello')).toBe(true)
    expect(queueSubmit).not.toHaveBeenCalled()
    expect(clearDraftForSend).toHaveBeenCalledTimes(1)
    expect(sendWithOutcome).toHaveBeenCalledTimes(1)
    expect(showSend).toHaveBeenCalledWith(expect.any(String), origin, 'hello', undefined)
  })
})
