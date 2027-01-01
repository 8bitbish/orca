import { useMemo } from 'react'
import {
  nativeChatPendingSendPlacement,
  type NativeChatPendingSend
} from '#shared/native-chat/transcript/pending-sends/native-chat-pending-sends'

/** Marks each pending echo active or queued against the turn that was working when it was sent. */
export function useMobileNativeChatPlacedPending<
  T extends Pick<NativeChatPendingSend, 'queuedDuringWorkingEpoch' | 'delivery'>
>(
  pending: readonly T[],
  workingEpoch: number | null | undefined
): (T & {
  pendingSend: 'active' | 'queued'
})[] {
  return useMemo(
    () =>
      pending.map((entry) => ({
        ...entry,
        pendingSend:
          entry.delivery === 'rejected'
            ? ('queued' as const)
            : nativeChatPendingSendPlacement(entry, workingEpoch)
      })),
    [pending, workingEpoch]
  )
}
