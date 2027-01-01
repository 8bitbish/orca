import { useCallback } from 'react'
import { agentStatusAuthorityObservedAt } from '#shared/agent-status/contracts/agent-status-freshness'
import type { MobileNativeChatSendOrigin } from './transcript/sending/mobile-native-chat-pending-echo'

/** How far a computer's clock may run behind the phone's when it has told no time of its own. */
const CLOCK_DRIFT_MS = 60_000

/** A terminal send's origin, stamped with the working epoch it was typed in. */
export function useMobileNativeChatTerminalSendOrigin(
  captureSendOrigin: (text: string, sentAt?: number) => MobileNativeChatSendOrigin | null,
  workingEpoch: number | null | undefined,
  status: Parameters<typeof agentStatusAuthorityObservedAt>[0] | null | undefined
): (text: string, sentAt?: number) => MobileNativeChatSendOrigin | null {
  const statusObservedAt = status ? agentStatusAuthorityObservedAt(status) : null
  return useCallback(
    (text: string, sentAt?: number) => {
      const origin = captureSendOrigin(text, sentAt)
      if (!origin) {
        return null
      }
      // No session to name a row yet: only the computer's own clock tells its history from the sent row.
      const boundary = origin.pendingKey
        ? origin.boundary
        : {
            ...origin.boundary,
            afterMessageTimestamp: statusObservedAt ?? origin.sentAt - CLOCK_DRIFT_MS
          }
      return { ...origin, boundary, queuedDuringWorkingEpoch: workingEpoch }
    },
    [captureSendOrigin, statusObservedAt, workingEpoch]
  )
}
