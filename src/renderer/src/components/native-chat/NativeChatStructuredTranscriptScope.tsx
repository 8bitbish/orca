import type { ComponentProps, RefObject } from 'react'
import type { NativeChatMessage } from '../../../../shared/native-chat/native-chat-types'
import type { NativeChatComposerHandle } from '@/store/native-chat/mounted-composers/native-chat-composer-handle'
import { useNativeChatProjectReplyChannel } from './native-chat-project-reply-context'
import { NativeChatReplyScope } from './NativeChatReplyScope'
import { NativeChatRowActionsProvider } from './messages/actions/NativeChatRowActionsProvider'
import { NativeChatHostSetupContext } from './host-access/native-chat-host-setup'
import {
  NativeChatOrcaStopContext,
  type NativeChatOrcaStopView
} from './messages/notices/native-chat-orca-stop-context'

type RowActions = ComponentProps<typeof NativeChatRowActionsProvider>

/** A structured chat transcript's contexts: row actions, Orca stop, host setup, and replies
 *  that act through the composer (which a pending prompt card replaces) or run in the
 *  workspace. */
export function NativeChatStructuredTranscriptScope(props: {
  composerRef: RefObject<NativeChatComposerHandle | null>
  canSend: boolean
  messages: readonly NativeChatMessage[]
  pane: RowActions['pane'] & { sessionId: string }
  chat: RowActions['chat']
  forks: RowActions['forks']
  worktreeId: string | null | undefined
  view: NativeChatOrcaStopView
  setup: React.ContextType<typeof NativeChatHostSetupContext>
  children: React.ReactNode
}): React.JSX.Element {
  const projectReplies = useNativeChatProjectReplyChannel(
    props.composerRef,
    props.canSend,
    props.messages
  )
  return (
    <NativeChatReplyScope
      projectReplies={projectReplies}
      worktreeId={props.worktreeId}
      sessionId={props.pane.sessionId}
    >
      <NativeChatRowActionsProvider pane={props.pane} chat={props.chat} forks={props.forks}>
        <NativeChatOrcaStopContext.Provider value={props.view}>
          <NativeChatHostSetupContext.Provider value={props.setup}>
            {props.children}
          </NativeChatHostSetupContext.Provider>
        </NativeChatOrcaStopContext.Provider>
      </NativeChatRowActionsProvider>
    </NativeChatReplyScope>
  )
}
