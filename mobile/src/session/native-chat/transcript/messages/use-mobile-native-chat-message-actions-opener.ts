import { useCallback, useLayoutEffect, useRef, type ContextType } from 'react'
import type { NativeChatMessage } from '../../../../../../src/shared/native-chat/native-chat-types'
import type { MobileNativeChatRowOverlaysContext } from '../message-actions/mobile-native-chat-row-overlays'

/** Opens a row's actions on its latest message; the ref keeps the memoized Markdown context stable as the message streams. */
export function useMobileNativeChatMessageActionsOpener(
  message: NativeChatMessage,
  openSheet: ContextType<typeof MobileNativeChatRowOverlaysContext>['openActions'],
  rewindable: true | undefined
): () => void {
  const pressedMessage = useRef(message)
  useLayoutEffect(() => {
    pressedMessage.current = message
  }, [message])
  return useCallback(
    () => openSheet(pressedMessage.current, 'longPress', rewindable ? { rewindable } : undefined),
    [openSheet, rewindable]
  )
}
