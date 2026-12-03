import type { Nodes } from 'mdast'
import { mobileMathMeasureText } from '../math/mobile-markdown-math-nodes'
import { plainText } from '../parsing/mobile-markdown-plain-text'

/** What a cell draws, with each formula as wide as it typesets rather than as its TeX. */
export function cellText(node: Nodes): string {
  if (node.type === 'inlineMath') {
    return mobileMathMeasureText(node.value)
  }
  return 'children' in node ? node.children.map(cellText).join('') : plainText(node)
}
