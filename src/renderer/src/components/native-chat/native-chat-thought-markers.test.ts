import { expect, it } from 'vitest'
import type { NativeChatMessage } from '../../../../shared/native-chat/native-chat-types'
import {
  buildNativeChatTranscriptSlots,
  type NativeChatMessageSlot
} from './conversation/slots/native-chat-transcript-slots'
import { nativeChatThoughtTiming } from './native-chat-thought-markers'

const row = (
  id: string,
  role: NativeChatMessage['role'],
  timestamp: number,
  blocks: NativeChatMessage['blocks']
): NativeChatMessage => ({ id, role, source: 'transcript', timestamp, blocks })
const marker = (id: string, timestamp: number) =>
  row(id, 'reasoning', timestamp, [{ type: 'text', text: '' }])

it('draws thoughts with no text and folds back-to-back ones into the first', () => {
  const messages = [
    row('u', 'user', 1_000, [{ type: 'text', text: 'go' }]),
    marker('m1', 3_000),
    marker('m2', 7_500),
    row('t', 'assistant', 8_000, [
      { type: 'tool-call', name: 'Bash', input: { command: 'ls' }, callId: 't', state: 'completed' }
    ]),
    marker('m3', 9_000)
  ]
  const turnKeys = messages.map(() => 'u')
  const timing = nativeChatThoughtTiming(messages, turnKeys, new Map([['m1', 2]]))
  // m2 folds into m1: one line spanning both; m3 follows a call, so it stands alone.
  expect([...timing.merged]).toEqual(['m2'])
  expect(timing.seconds.get('m1')).toBe(6)
  expect(timing.seconds.get('m3')).toBeNull()

  const drawn = buildNativeChatTranscriptSlots({
    messages,
    turnKeys,
    liveTurnKey: undefined,
    receipts: new Map(),
    turnStatuses: { active: null, completedByTurn: {} },
    turnDiffs: new Map(),
    expandedTurnKeys: new Set<string>(),
    isWorking: false,
    lifecycleWorking: false,
    mergedThoughtIds: timing.merged
  }).filter((slot): slot is NativeChatMessageSlot => slot.kind === 'message')
  const ids = drawn.flatMap((slot) => (slot.workRun ?? [slot.message]).map((member) => member.id))
  expect(ids).toEqual(['u', 'm1', 't', 'm3'])
})
