import { useContext } from 'react'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { translate } from '@/i18n/i18n'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import type { NativeChatMessage } from '../../../../../../shared/native-chat/native-chat-types'
import { isNativeChatThoughtMarker } from '../../../../../../shared/native-chat-thought-marker'
import {
  nativeChatReasoningDisclosureKey,
  nativeChatReasoningHeadline,
  type NativeChatReasoningHeadline
} from '../../../../../../shared/native-chat/transcript/row-content/native-chat-reasoning-row'
import { NativeChatReasoningBody } from './NativeChatReasoningDisclosure'
import { NativeChatTimelineRightSlot } from '../events/native-chat-timeline-row'
import { NativeChatToolRunIcon } from '../../tools/lines/NativeChatToolIcon'
import { useNativeChatDisclosure } from '../disclosure/native-chat-disclosure-store'
import {
  NativeChatThoughtTimingContext,
  nativeChatReasoningHeadlineWithFallback
} from '../../native-chat-thought-markers'
import {
  NativeChatReplyRevealsContext,
  useNativeChatHeldReveals
} from '../../markdown/native-chat-reply-reveals'

function translatedHeadline(
  headline: NativeChatReasoningHeadline,
  t: Translate = translate
): string {
  if (headline.kind === 'thoughtFor') {
    return t('components.native-chat.thoughtForDuration', 'Thought for {{duration}}', {
      duration: headline.duration
    })
  }
  return headline.kind === 'thought'
    ? t('components.native-chat.thought', 'Thought')
    : t('components.native-chat.reasoning', 'Reasoning')
}

export function NativeChatReasoningRow({
  message,
  markdown,
  turnIsWorking = false
}: {
  message: Pick<
    NativeChatMessage,
    'id' | 'role' | 'state' | 'completedAt' | 'timestamp' | 'journalRevision'
  > &
    Partial<Pick<NativeChatMessage, 'blocks'>>
  markdown: string
  /** The row's own turn (or subagent) is still running; an open row there has not ended. */
  turnIsWorking?: boolean
}): React.JSX.Element | null {
  const t = useTranslate()
  // Keyed like the live line, so a block opened while it streamed lands open, and windowing keeps it.
  const disclosureKey = nativeChatReasoningDisclosureKey(message.id)
  const disclosure = useNativeChatDisclosure(disclosureKey, false)
  // Held outside the collapsible body, so collapsing and reopening a streaming thought resumes its reveal.
  const heldReveals = useNativeChatHeldReveals(disclosureKey)
  const timing = useContext(NativeChatThoughtTimingContext)
  const { blocks } = message
  const isMarker = blocks !== undefined && isNativeChatThoughtMarker({ role: message.role, blocks })
  if ((!markdown.trim() && !isMarker) || timing.merged.has(message.id)) {
    return null
  }
  const label = t('components.native-chat.reasoning', 'Reasoning')
  const headline = translatedHeadline(
    nativeChatReasoningHeadlineWithFallback(
      nativeChatReasoningHeadline(message, { live: turnIsWorking }, t),
      timing.seconds.get(message.id),
      isMarker,
      t
    ),
    t
  )
  if (isMarker) {
    // The provider recorded that it thought, not what: one line, nothing to open.
    return (
      <div
        data-native-chat-thought-marker=""
        className="flex min-h-6 min-w-0 items-center gap-1.5 py-0.5 text-sm text-chat-foreground-faint"
      >
        <NativeChatToolRunIcon iconName="brain" className="text-chat-foreground-faint" />
        <span className="min-w-0 truncate text-sm leading-relaxed text-chat-foreground-faint">
          {headline}
        </span>
      </div>
    )
  }

  return (
    <div className="min-w-0 text-sm text-chat-foreground-faint">
      <Collapsible open={disclosure.open} onOpenChange={disclosure.setOpen}>
        <CollapsibleTrigger asChild>
          <button
            type="button"
            className="group/timeline-row flex min-h-6 w-full min-w-0 items-center gap-1.5 rounded-md py-0.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            {headline === label ? null : <span className="sr-only">{label}: </span>}
            <NativeChatToolRunIcon iconName="brain" className="text-chat-foreground-faint" />
            <span className="min-w-0 truncate text-sm leading-relaxed text-chat-foreground-faint transition-colors group-hover/timeline-row:text-chat-foreground">
              {headline}
            </span>
            <NativeChatTimelineRightSlot
              kind="chevron"
              open={disclosure.open}
              className="ms-0 size-3.5"
            />
          </button>
        </CollapsibleTrigger>
        <CollapsibleContent animation="height">
          <NativeChatReplyRevealsContext.Provider value={heldReveals}>
            <NativeChatReasoningBody
              rowKey={disclosureKey}
              markdown={markdown}
              streaming={turnIsWorking && message.state !== 'completed'}
              growing={turnIsWorking && message.state === 'running'}
              savedRevision={message.journalRevision}
            />
          </NativeChatReplyRevealsContext.Provider>
        </CollapsibleContent>
      </Collapsible>
    </div>
  )
}
