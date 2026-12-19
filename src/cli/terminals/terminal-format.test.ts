import { expect, it } from 'vitest'
import { formatTerminalClose, formatTerminalRead } from './terminal-format'

it.each([
  [{ ptyKilled: true }, 'Closed terminal tab tab-1 (term_1). PTY killed.'],
  [
    { ptyKilled: false, ptyStopVerdict: 'live' as const },
    'Closed terminal tab tab-1 (term_1). The PTY is live.'
  ],
  [
    { ptyKilled: false, ptyStopVerdict: 'unverifiable' as const, ptyStopReason: 'host offline' },
    'Closed terminal tab tab-1 (term_1). The PTY was not confirmed stopped: host offline.'
  ]
])('describes the PTY stop for a tab close %#', (stop, expected) => {
  expect(
    formatTerminalClose({ close: { handle: 'term_1', tabId: 'tab-1', closeMode: 'tab', ...stop } })
  ).toBe(expected)
})

it('labels an agent suggestion apart from a typed draft', () => {
  const output = formatTerminalRead({
    terminal: {
      handle: 'term_1',
      status: 'running',
      tail: ['Build passed', '❯'],
      truncated: false,
      nextCursor: null,
      source: 'screen',
      suggestion: 'now write the full README'
    }
  })
  expect(output).toContain('suggestion: "now write the full README"')
  expect(output).not.toContain('draft:')
})
