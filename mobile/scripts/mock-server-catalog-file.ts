import { readFileSync } from 'node:fs'
import type { RuntimeWorktreePsSummary } from '../../src/shared/worktree/catalog/runtime-worktree-contracts'
import type { MockRepo } from './mobile-lag-scenario'

// A captured `orca repo list --json` / `orca worktree ps --json` replays a real catalog.
function readCatalogFile<T>(variable: string, key: string): T[] | null {
  const file = process.env[variable]
  if (!file) {
    return null
  }
  const parsed: unknown = JSON.parse(readFileSync(file, 'utf-8'))
  const result =
    typeof parsed === 'object' && parsed !== null && 'result' in parsed ? parsed.result : parsed
  const rows =
    typeof result === 'object' && result !== null
      ? new Map<string, unknown>(Object.entries(result)).get(key)
      : null
  return Array.isArray(rows) ? rows : null
}

export function readMockCatalogRepos(): MockRepo[] | null {
  return readCatalogFile<MockRepo>('MOCK_REPOS_FILE', 'repos')
}

export function readMockCatalogWorktrees(): RuntimeWorktreePsSummary[] | null {
  return readCatalogFile<RuntimeWorktreePsSummary>('MOCK_WORKTREES_FILE', 'worktrees')
}
