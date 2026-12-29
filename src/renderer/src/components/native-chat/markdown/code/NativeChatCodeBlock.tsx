// @protected-copy: preserve code controls used by approval prompts.
import React, { useContext, useEffect, useRef, useState } from 'react'
import { WrapText } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { withoutRenderedCodeNewline } from '@/lib/clipboard/clipboard-line-endings'
import { getCodeFenceLanguageLabel } from './code-fence-language-label'
import { NativeChatCopyButton } from '../../messages/actions/NativeChatCopyButton'
import { NativeChatMarkdownCodeBlockContext } from '../native-chat-markdown-code-block-context'
import { useNativeChatDisclosure } from '../../messages/disclosure/native-chat-disclosure-store'
import { NativeChatDiagramCard } from '../../NativeChatDiagramCard'
import { NativeChatMarkupPreview } from '../../NativeChatMarkupPreview'
import { NativeChatMermaidDiagram } from '../../NativeChatMermaidDiagram'
import { NativeChatWidgetCard } from '../../NativeChatWidgetCard'
import { NativeChatProjectCard } from '../../NativeChatProjectCard'
import { NativeChatProofCard } from '../../NativeChatProofCard'
import { NativeChatLinkCards } from '../../NativeChatLinkCards'
import { NativeChatShellRunBlock } from '../../NativeChatShellRunBlock'
import { NativeChatSlackDraftCard } from '../../NativeChatSlackDraftCard'
import { NativeChatSlackMessageCard } from '../../NativeChatSlackMessageCard'
import {
  NativeChatFencePreviewContext,
  nativeChatFenceRoute
} from '../../native-chat-fence-preview'
import { NativeChatShellRunContext } from '../../native-chat-shell-run-workspace'
import { NativeChatHighlightedCode } from './NativeChatHighlightedCode'
import { NativeChatHtmlPreview, NativeChatHtmlViewToggle } from './NativeChatHtmlPreview'
import { isHtmlDocumentCodeBlock } from '../../../../../../shared/markdown/html-document-fences'
import { useNativeChatFindInDrawnSource } from '../../viewport/find/NativeChatFindDrawnSource'
import { observeTranscriptVisibility } from '../../media/images/native-chat-image-visibility'

/** Code fences need their own copy target rather than the whole chat message.
 *  Finished mermaid fences, and html/svg/widget fences in a reply, render as diagrams;
 *  a finished project-card fence in a reply renders as a live project card, and a
 *  slack-message or slack-draft fence as a Slack card, a proof-card fence as a
 *  viewer of an agent's finished work, a link-cards fence as link previews; a finished
 *  shell fence in the agent's reply gets a Run button when the chat can run it. */
export function NativeChatCodeBlock({
  children,
  language,
  sourceLine,
  fenceClosed = false,
  plain = false,
  deferHighlight = false
}: {
  children?: React.ReactNode
  language?: string
  sourceLine?: number
  fenceClosed?: boolean
  plain?: boolean
  /** Color only once on screen (an item's clamped, unvirtualized text); chat colors at once. */
  deferHighlight?: boolean
}): React.JSX.Element {
  const code = extractCodeText(children)
  const scope = useContext(NativeChatFencePreviewContext)
  const canRun = useContext(NativeChatShellRunContext) !== null
  const route = nativeChatFenceRoute({
    language,
    code,
    scope: canRun ? scope : { ...scope, shellRuns: false }
  })
  const source = (
    <NativeChatFenceSource
      language={language}
      code={code}
      body={children}
      sourceLine={sourceLine}
      fenceClosed={fenceClosed}
      plain={plain}
      deferHighlight={deferHighlight}
    />
  )

  if (route === 'mermaid') {
    return (
      <NativeChatDiagramCard kind="mermaid" label={getCodeFenceLanguageLabel(route)} source={code}>
        <NativeChatMermaidDiagram source={code.trimEnd()} />
      </NativeChatDiagramCard>
    )
  }
  if (route === 'project-card') {
    return <NativeChatProjectCard source={code} fallback={source} />
  }
  if (route === 'slack-message' || route === 'slack-draft') {
    const SlackCard =
      route === 'slack-message' ? NativeChatSlackMessageCard : NativeChatSlackDraftCard
    return <SlackCard source={code} fallback={source} />
  }
  if (route === 'proof-card') {
    return <NativeChatProofCard source={code} fallback={source} />
  }
  if (route === 'link-cards') {
    return <NativeChatLinkCards source={code} fallback={source} />
  }
  if (route === 'shell-run') {
    return <NativeChatShellRunBlock language={language} code={code} body={children} />
  }
  if (route === 'widget') {
    return (
      <NativeChatWidgetCard source={code}>
        <NativeChatMarkupPreview source={code} kind="widget" />
      </NativeChatWidgetCard>
    )
  }
  if (route === 'html' || route === 'svg') {
    return (
      <NativeChatDiagramCard
        kind={route}
        // No catalog entry for svg; the format name reads the same in every locale.
        label={route === 'html' ? getCodeFenceLanguageLabel(route) : route.toUpperCase()}
        source={code}
      >
        <NativeChatMarkupPreview source={code} kind={route} />
      </NativeChatDiagramCard>
    )
  }
  return source
}

/** The fence as source: a language header with wrap and copy buttons, then the code. */
function NativeChatFenceSource({
  language,
  code,
  body,
  sourceLine,
  fenceClosed,
  plain,
  deferHighlight
}: {
  language?: string
  code: string
  body: React.ReactNode
  sourceLine?: number
  fenceClosed: boolean
  plain: boolean
  deferHighlight: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const { rowKey, growing } = useContext(NativeChatMarkdownCodeBlockContext)
  // Keep wrap state in the transcript store so windowing and streaming block recuts cannot reset it; never persist it.
  const blockKey =
    rowKey === undefined || sourceLine === undefined ? undefined : `${rowKey}:${sourceLine}`
  const { open: wrapped, setOpen: setWrapped } = useNativeChatDisclosure(
    blockKey && `code-wrap:${blockKey}`,
    false
  )
  const htmlDocument = !plain && isHtmlDocumentCodeBlock(language, code)
  const { open: previewOpen, setOpen: setPreviewing } = useNativeChatDisclosure(
    blockKey && `code-preview:${blockKey}`,
    false
  )
  const previewAvailable = !growing || fenceClosed
  const previewing = htmlDocument && previewAvailable && previewOpen
  // Find counts the page's source, so a match in it shows the source under the preview.
  const foundUnderPreview = useNativeChatFindInDrawnSource(previewing ? code : null)
  const sourceHidden = previewing && !foundUnderPreview
  const content = useRef<HTMLPreElement | null>(null)
  const highlights = Boolean(language && code && !plain)
  const colored = useSeenOnScreen(content, highlights && deferHighlight && !sourceHidden)
  const actions = code ? (
    <>
      <NativeChatCodeWrapButton wrapped={wrapped} onToggle={() => setWrapped(!wrapped)} />
      <NativeChatCopyButton
        platformLineEndings
        text={withoutRenderedCodeNewline(code)}
        label={t('components.native-chat.copyCode', 'Copy code')}
      />
    </>
  ) : null
  // A mermaid fence still streaming shows its text: its <code> child would render the diagram.
  const plainBody = language?.toLowerCase() === 'mermaid' ? <code>{code}</code> : body

  return (
    <div
      dir="ltr"
      data-native-chat-code-block={code ? '' : undefined}
      className="group/code relative my-3 min-w-0 max-w-full overflow-hidden rounded-lg border border-chat-code-border bg-chat-code-surface"
    >
      {language ? (
        <div
          className={cn(
            // Not the message's words, so a copied or quoted selection leaves them out.
            'flex select-none items-center justify-between gap-2 px-3',
            htmlDocument ? 'h-8.5' : 'h-7.5'
          )}
        >
          {htmlDocument ? (
            <NativeChatHtmlViewToggle
              previewing={previewing}
              previewAvailable={previewAvailable}
              onChange={setPreviewing}
            />
          ) : (
            <span
              data-code-language={language}
              // Chrome, not the message's words: Find counts what the message says.
              data-native-chat-find-skip
              className="min-w-0 truncate font-sans text-xs text-chat-foreground-faint"
            >
              {getCodeFenceLanguageLabel(language)}
            </span>
          )}
          {code ? <div className="flex shrink-0 items-center gap-0.5">{actions}</div> : null}
        </div>
      ) : null}
      {previewing ? <NativeChatHtmlPreview code={code} /> : null}
      <pre
        ref={content}
        data-native-chat-code-content
        hidden={sourceHidden}
        className={cn(
          'scrollbar-sleek m-0 max-w-full font-mono text-chat-code leading-[1.625] text-chat-code-foreground',
          // Long inline code stalls Chromium layout. min-content preserves the padding after wide lines.
          code.length >= 10_000 &&
            React.isValidElement(plainBody) &&
            '[&>code]:block [&>code]:min-w-min',
          wrapped ? 'whitespace-pre-wrap [overflow-wrap:anywhere]' : 'overflow-x-auto',
          // Margin, not padding: overflowing text scrolls under padding, so only a margin keeps it out from under the actions.
          htmlDocument
            ? cn(
                'px-3 pb-3',
                foundUnderPreview ? 'border-t border-chat-code-border pt-3' : 'pt-0.5'
              )
            : language
              ? 'px-3 pt-0.5 pb-3'
              : 'mr-17 p-3 pr-1.5'
        )}
      >
        {highlights && language ? (
          <code>
            {colored && !sourceHidden ? (
              <NativeChatHighlightedCode
                code={code}
                language={language}
                streaming={growing && !fenceClosed}
              />
            ) : (
              code
            )}
          </code>
        ) : (
          plainBody
        )}
      </pre>
      {code && !language ? (
        <div className="absolute right-1.5 top-1.5 flex items-center gap-0.5 opacity-100 transition-opacity can-hover:pointer-events-none can-hover:opacity-0 group-hover/code:pointer-events-auto group-hover/code:opacity-100 [[class~='group/code']:has(:focus-visible)_&]:pointer-events-auto [[class~='group/code']:has(:focus-visible)_&]:opacity-100">
          {actions}
        </div>
      ) : null}
    </div>
  )
}

/** Tokens are a DOM node each: a deferred block off screen (or cut by a clamp) stays plain until
 *  first seen, then stays colored. */
function useSeenOnScreen(node: React.RefObject<HTMLElement | null>, waits: boolean): boolean {
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const element = node.current
    if (!waits || seen || !element) {
      return
    }
    return observeTranscriptVisibility(element, (visible) => {
      if (visible) {
        setSeen(true)
      }
    })
  }, [node, waits, seen])
  return seen || !waits
}

function NativeChatCodeWrapButton({
  wrapped,
  onToggle
}: {
  wrapped: boolean
  onToggle: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const label = wrapped
    ? t('components.native-chat.disableLineWrap', 'Disable line wrap')
    : t('components.native-chat.wrapLines', 'Wrap lines')
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={label}
      aria-pressed={wrapped}
      title={label}
      className="flex size-6 shrink-0 items-center justify-center rounded-md text-chat-foreground-faint transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-accent aria-pressed:text-accent-foreground"
    >
      <WrapText className="size-3.5" />
    </button>
  )
}

/** For an item's text: unvirtualized and clamped, so only blocks on screen pay for their tokens. */
export function NativeChatDeferredCodeBlock(props: {
  children?: React.ReactNode
  language?: string
  sourceLine?: number
}): React.JSX.Element {
  return <NativeChatCodeBlock {...props} deferHighlight />
}

/** For dimmed rows: their code keeps the row's faint color, so it is not tokenized at all. */
export function NativeChatPlainCodeBlock(props: {
  children?: React.ReactNode
  language?: string
  sourceLine?: number
}): React.JSX.Element {
  return <NativeChatCodeBlock {...props} plain />
}

function extractCodeText(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node)
  }
  if (Array.isArray(node)) {
    return node.map(extractCodeText).join('')
  }
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractCodeText(node.props.children)
  }
  return ''
}
