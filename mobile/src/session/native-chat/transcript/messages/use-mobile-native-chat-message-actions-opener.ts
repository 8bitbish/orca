import { useCallback, useLayoutEffect, useRef } from 'react'
import type { NativeChatMessage } from '../../../../../../src/shared/native-chat/native-chat-types'

/** Opens a row's actions on its latest message; the ref keeps the memoized Markdown context stable as the message streams. */
export function useMobileNativeChatMessageActionsOpener(
  message: NativeChatMessage,
  openSheet: (message: NativeChatMessage) => void
): () => void {
  const pressedMessage = useRef(message)
  useLayoutEffect(() => {
    pressedMessage.current = message
  }, [message])
  return useCallback(() => openSheet(pressedMessage.current), [openSheet])
}
