import { classifyPairingOfferRefusal } from '#shared/mobile-pairing-offer-freshness'
import { cleanPastedPairingCode } from '#shared/remote-runtime/pairing/pasted-pairing-code'
import type { Translate } from '../i18n/mobile-i18n'
import { expiredCodeMessage } from './expired-code-message'
import { isExpiredPairingCode } from './pairing'
import { getPairingScanErrorMessage } from './pairing-scan-error-message'

/** Blames a slow phone clock when that is why a code was refused; otherwise the caller's message. */
export function pairingRefusalMessage(input: string, fallback: string, now = Date.now()): string {
  return classifyPairingOfferRefusal(input, now) === 'clock-behind'
    ? "This phone's clock is behind, so the code isn't valid yet here. Turn on automatic date and time, then scan again."
    : fallback
}

/** The pair screen's message for a scanned code it could not use. */
export function scannedPairingRefusalMessage(data: string, t: Translate): string {
  return pairingRefusalMessage(data, getPairingScanErrorMessage(data, t))
}

/** The pair screen's message for a pasted code it could not use. */
export function pastedPairingRefusalMessage(input: string, t: Translate): string {
  return pairingRefusalMessage(
    cleanPastedPairingCode(input),
    isExpiredPairingCode(input)
      ? expiredCodeMessage(t)
      : t(
          'app.pairScan.invalidPairingCode',
          'Not a valid pairing code — copy it from your computer and paste again'
        )
  )
}
