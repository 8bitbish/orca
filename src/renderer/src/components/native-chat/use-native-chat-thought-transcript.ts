import { useMemo, useState } from 'react'
import type { NativeChatMessage } from '../../../../shared/native-chat/native-chat-types'
import { createNativeChatStreamedTranscript } from './conversation/slots/native-chat-transcript-streamed-slots'

type StreamedTranscript = ReturnType<typeof createNativeChatStreamedTranscript>
type BuildInput = Parameters<StreamedTranscript>[0]

/** The streamed transcript, with the thoughts folded into the one before them left out. */
export function useNativeChatThoughtTranscript(
  {
    messages,
    mergedThoughtIds
  }: Pick<BuildInput, 'mergedThoughtIds'> & {
    messages: readonly NativeChatMessage[]
  },
  buildInput: Omit<BuildInput, 'mergedThoughtIds'>,
  saved: readonly NativeChatMessage[]
): ReturnType<StreamedTranscript> {
  const [streamedTranscript] = useState(createNativeChatStreamedTranscript)
  const input = useMemo(() => ({ ...buildInput, mergedThoughtIds }), [buildInput, mergedThoughtIds])
  return useMemo(
    () => streamedTranscript(input, saved, messages),
    [streamedTranscript, input, saved, messages]
  )
}
