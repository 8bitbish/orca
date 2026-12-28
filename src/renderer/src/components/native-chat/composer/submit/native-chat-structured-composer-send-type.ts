import type { NativeChatComposerSendIntent } from './native-chat-composer-send-intent'
import type { NativeChatComposerImageAttachment } from '@/store/native-chat/attachments/native-chat-image-attachment'

/** A structured send. `keepDraft`: a card's reply, sent as typed text, leaves the draft alone. */
export type NativeChatStructuredComposerSend = (
  text: string,
  attachments?: readonly NativeChatComposerImageAttachment[],
  intent?: NativeChatComposerSendIntent,
  options?: { keepDraft?: boolean }
) => Promise<boolean>
