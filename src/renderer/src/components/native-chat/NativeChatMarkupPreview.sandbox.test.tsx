// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { NativeChatFencePreviewContext } from './native-chat-fence-preview'
import { NativeChatCodeBlock } from './markdown/code/NativeChatCodeBlock'

const REPLY = { markupPreviews: true, openFenceBody: null }

afterEach(cleanup)

it.each([
  ['html', '<p>Diagram</p>'],
  ['svg', '<svg><circle r="4"/></svg>'],
  ['widget', '<div class="card">Hi</div>']
])('draws agent-written %s in a sandboxed, network-free frame', (language, source) => {
  render(
    <NativeChatFencePreviewContext.Provider value={REPLY}>
      <NativeChatCodeBlock language={language}>
        <code className={`language-${language}`}>{source}</code>
      </NativeChatCodeBlock>
    </NativeChatFencePreviewContext.Provider>
  )
  const frame = document.querySelector('iframe')
  expect(frame?.getAttribute('sandbox')).toBe('allow-scripts')
  expect(frame?.getAttribute('referrerpolicy')).toBe('no-referrer')
  expect(frame?.getAttribute('srcdoc')).toContain("default-src 'none'")
})
