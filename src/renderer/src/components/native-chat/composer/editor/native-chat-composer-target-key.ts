import type { NativeChatComposerProps } from '../native-chat-composer-types'

/** What the composer handle is bound to; a change re-binds it. */
export function nativeChatComposerTargetKey(
  props: Pick<NativeChatComposerProps, 'paneKey' | 'targetPtyId' | 'structuredTransport'>
): string {
  const transport = props.structuredTransport
  return JSON.stringify([
    props.paneKey,
    props.targetPtyId,
    transport?.sessionId,
    transport?.worktreeId,
    transport?.runtimeEnvironmentId
  ])
}
