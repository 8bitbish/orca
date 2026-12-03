import type { NativeChatLiveTurnIndicator } from '../../../src/shared/native-chat/transcript/turns/native-chat-turn-status'
import type { Translate } from '../i18n/mobile-i18n'
import type { MobileNativeChatInputLockReason } from './native-chat/MobileNativeChatView'
import type { MobileNativeChatQueueSurface } from './MobileNativeChatTerminalQueuedMessages'
import { mobileNativeChatComposerPlaceholder as hostComposerPlaceholder } from './native-chat/composer/field/use-mobile-native-chat-input-lease'

/** The composer's hint: why input is locked, what a send does while stopping, or that a send now
 *  waits in the host's terminal queue. */
export function hostQueueComposerPlaceholder(
  { lockReason }: { lockReason: MobileNativeChatInputLockReason | null },
  turnIndicator: Pick<NativeChatLiveTurnIndicator, 'afterStop'> | null | undefined,
  queue: Pick<MobileNativeChatQueueSurface, 'willQueue'> | undefined,
  t: Translate
): string {
  const afterStop = turnIndicator?.afterStop
  if (
    queue?.willQueue === true &&
    !afterStop &&
    lockReason !== 'disconnected' &&
    lockReason !== 'waiting'
  ) {
    return 'Queue a message for when it finishes'
  }
  return hostComposerPlaceholder(lockReason, t, afterStop)
}
