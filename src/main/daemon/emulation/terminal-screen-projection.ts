import {
  detectTerminalComposerPrompt,
  type TerminalComposerDraft,
  type TerminalComposerPrompt
} from '../../../shared/terminal/input/terminal-composer-draft'
import type { HeadlessEmulator } from './headless-emulator'
import type { HeadlessTerminalRow } from './headless-terminal-rows'
import type { RuntimeTerminalRowMetadata } from '../../../shared/terminal/runtime/runtime-terminal-contracts'
import type { TerminalGridReadOptions } from '../../../shared/terminal/viewport/terminal-line-applied-columns'

// Why local: importing orca-runtime-core would pull the main process into the CLI's type graph.
type ComposerProjectionFields = { draft?: string; suggestion?: string }

type ProjectedTerminalRows = ComposerProjectionFields & {
  lines: string[]
  tailRows: RuntimeTerminalRowMetadata[]
}

type TerminalProjectionEmulator = Pick<
  HeadlessEmulator,
  'getBufferTailRows' | 'getVisibleRows' | 'getVisibleBufferRange' | 'getCursorLineContext'
>

export function projectTerminalRows(
  rows: HeadlessTerminalRow[],
  limit = rows.length
): {
  lines: string[]
  tailRows: RuntimeTerminalRowMetadata[]
} {
  const projected: HeadlessTerminalRow[] = []
  let previous = -2
  rows.forEach((row, index) => {
    const text = row.text && row.text.trimEnd()
    if (!text) {
      return
    }
    projected.push({
      text,
      metadata: {
        ...row.metadata,
        trailingSpaces: row.metadata.trailingSpaces + row.text.length - text.length,
        wrapped: index === previous + 1 && row.metadata.wrapped
      }
    })
    previous = index
  })
  const kept = projected.length <= limit ? projected : projected.slice(-limit)
  if (kept.length > 0) {
    kept[0].metadata.wrapped = false
  }
  return {
    lines: kept.map((row) => row.text),
    tailRows: kept.map((row) => row.metadata)
  }
}

/** The prompt box the projection masks out of the screen: typed or holding a dim suggestion.
 *  A stock placeholder stays in place, as it always has. */
function maskedComposerPrompt(
  emulator: TerminalProjectionEmulator,
  options?: TerminalGridReadOptions
): TerminalComposerPrompt | null {
  const prompt = detectTerminalComposerPrompt(emulator.getCursorLineContext(undefined, options))
  return prompt && !prompt.stockPlaceholder ? prompt : null
}

/** `draft` is only what was typed; a dim suggestion Claude paints into an empty prompt is
 *  reported as `suggestion`, and neither one reaches `lines`. */
function composerFields(prompt: TerminalComposerPrompt | null): ComposerProjectionFields {
  if (!prompt) {
    return {}
  }
  return prompt.placeholder ? { suggestion: prompt.suggestion } : { draft: prompt.text }
}

export function projectTerminalTailLines(
  emulator: TerminalProjectionEmulator,
  limit: number
): ProjectedTerminalRows {
  const draft = maskedComposerPrompt(emulator)
  const range = draft ? emulator.getVisibleBufferRange() : null
  const visibleCount =
    range && range.endExclusive === range.totalLength ? range.endExclusive - range.start : 0
  // At the bottom the viewport is already the tail's suffix. Include it all before filtering blanks.
  const tail = emulator.getBufferTailRows(limit >= visibleCount ? limit : visibleCount)
  if (draft && visibleCount > 0) {
    blankComposerRows(tail, draft, tail.length - visibleCount)
  }
  return {
    ...projectTerminalRows(tail, limit),
    ...composerFields(draft)
  }
}

export function projectTerminalVisibleLines(
  emulator: TerminalProjectionEmulator,
  options?: TerminalGridReadOptions
): ProjectedTerminalRows {
  const visible = emulator.getVisibleRows(options)
  const draft = maskedComposerPrompt(emulator, options)
  if (draft) {
    blankComposerRows(visible, draft)
  }
  return {
    ...projectTerminalRows(visible),
    ...composerFields(draft)
  }
}

function blankComposerRows(
  rows: HeadlessTerminalRow[],
  draft: TerminalComposerDraft,
  start = 0
): void {
  rows[start + draft.promptRow] = {
    text: draft.promptGlyph,
    metadata: { wrapped: false, trailingSpaces: 0 }
  }
  for (let row = draft.promptRow + 1; row <= draft.endRow; row += 1) {
    rows[start + row] = { text: '', metadata: { wrapped: false, trailingSpaces: 0 } }
  }
}

const PROJECTED_PROMPT_GLYPHS: ReadonlySet<string> = new Set(['❯', '›', '»'])

/** Restore blanked drafts before rules inspect what the TUI painted. */
export function restoreProjectedComposerDraft(
  lines: readonly string[],
  draft: string | undefined
): string[] {
  const promptRow = draft ? lines.findLastIndex((line) => PROJECTED_PROMPT_GLYPHS.has(line)) : -1
  if (draft === undefined || promptRow === -1) {
    return [...lines]
  }
  const [first = '', ...rest] = draft.split('\n')
  return [
    ...lines.slice(0, promptRow),
    `${lines[promptRow]} ${first}`,
    ...rest,
    ...lines.slice(promptRow + 1)
  ]
}
