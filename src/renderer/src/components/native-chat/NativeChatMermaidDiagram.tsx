import MermaidBlock, {
  type RenderedMermaidDiagram
} from '@/components/editor/diagrams/MermaidBlock'
import { useAppStore } from '@/store'

/** The editor's Mermaid renderer; pele paints it in the app's tokens for the current theme. */
export function NativeChatMermaidDiagram({ source }: { source: string }): React.JSX.Element {
  const openModal = useAppStore((s) => s.openModal)
  const expand = (diagram: RenderedMermaidDiagram): void => openModal('diagram-viewer', diagram)
  return (
    // MermaidBlock falls back to source on a parse error. Edge labels fill with the card behind them.
    <div className="min-w-0 overflow-x-auto p-3 [&_.mermaid-block]:min-w-0 [&_.mermaid-block_pre]:my-0 [&_.mermaid-block_pre]:max-h-80 [&_.mermaid-block_pre]:overflow-x-auto [&_.mermaid-block_pre]:font-mono [&_.mermaid-block_pre]:text-chat-code [&_.mermaid-block_svg]:mx-auto [&_.mermaid-block_svg]:block [&_.pele]:[--pele-bg:var(--card)]">
      <MermaidBlock content={source} onExpand={expand} />
    </div>
  )
}
