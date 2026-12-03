import type { Components } from 'react-markdown'
import { isNativeChatSlackHref } from '../../../../shared/native-chat-slack-href'

/** Draws an `orca-worktree:` or Slack chip link; only native chat passes one, so only it keeps
 *  those schemes. */
export type ChatLinkRenderer = (props: {
  href: string
  children?: React.ReactNode
}) => React.JSX.Element

const ORCA_WORKTREE_HREF = /^\s*orca-worktree:/i

export function isOrcaWorktreeHref(href: string | undefined): href is string {
  return href !== undefined && ORCA_WORKTREE_HREF.test(href)
}

/** The chat-only schemes: project chips and Slack chips. */
export function isChatLinkHref(href: string | undefined): href is string {
  return isOrcaWorktreeHref(href) || isNativeChatSlackHref(href)
}

/** Chat-link anchors draw through `renderChatLink`; every other link keeps the document anchor. */
export function withChatLinkAnchors(
  components: Components,
  renderChatLink: ChatLinkRenderer
): Components {
  const Anchor = components.a
  if (!Anchor || typeof Anchor === 'string') {
    return components
  }
  return {
    ...components,
    a: (props) =>
      isChatLinkHref(props.href) ? (
        renderChatLink({ href: props.href, children: props.children })
      ) : (
        <Anchor {...props} />
      )
  }
}
