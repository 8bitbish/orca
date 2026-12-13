import { readFileSync } from 'node:fs'
import type { WebSocket } from 'ws'
import type { NativeChatMessage } from '../../src/shared/native-chat/native-chat-types'
import { proofScrollTranscript } from './mock-server-proof-scroll-transcript'
import { startProofScrollStream } from './mock-server-proof-scroll-stream'
import type { RpcResponse } from './mock-server-rpc-handlers'

const PROOF_SCROLL = process.env.MOCK_CHAT_SCENARIO === 'proof-scroll'

// Personal mock-server additions, kept out of the upstream scenario file.
export const personalChat = {
  /** MOCK_CHAT_SCENARIO=proof-scroll turns the native chat mock on by itself. */
  proofScroll: PROOF_SCROLL,

  /** Whether a fixture file or the proof-scroll chat replaces the built-in transcript. */
  replacesTranscript(): boolean {
    return Boolean(process.env.MOCK_CHAT_TRANSCRIPT_FILE) || PROOF_SCROLL
  },

  transcript(transcriptStart: number): NativeChatMessage[] | null {
    const fixtureFile = process.env.MOCK_CHAT_TRANSCRIPT_FILE
    if (fixtureFile) {
      // Read per request, so a fixture can be edited without a restart (and re-pair).
      const parsed: unknown = JSON.parse(readFileSync(fixtureFile, 'utf-8'))
      return Array.isArray(parsed) ? parsed : []
    }
    return PROOF_SCROLL ? proofScrollTranscript(transcriptStart - 1000 * 60 * 60) : null
  },

  /** Streams the proof-scroll appends into a subscription until its socket closes; true = handled. */
  streamAppends(
    ws: WebSocket,
    id: string,
    respond: (response: RpcResponse) => void,
    success: (id: string, result: unknown, streaming?: boolean) => RpcResponse
  ): true {
    const stop = startProofScrollStream((messages) =>
      respond(success(id, { type: 'appended', messages }, true))
    )
    ws.once('close', stop)
    return true
  }
}
