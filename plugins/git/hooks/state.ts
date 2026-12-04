// What the Git pane draws from, kept per chat in $.state (types/index.d.ts), and what the hooks keep
// for themselves between events (reset by a reload, which reads it all again).
import { atom, read, update } from 'claude-code'
import type { EngineInterface, PluginState } from 'claude-code'
import type { CommitView, DiffView, Filters, GraphView, Picked, Pr, PrRow, RepoChoice, Sort, ViewAt } from '../types'
import type { Io, Repo } from './git'
import { DEFAULT_SORT } from './prs'

export const NAME = 'git'
export const PANE = 'git'
export const TITLE = 'Git'

const offA = atom({ plugin: 'git', key: 'off' } as const, false)
const tabA = atom({ plugin: 'git', key: 'tab' } as const, 'prs' as 'graph' | 'prs' | 'commit')
const viewA = atom({ plugin: 'git', key: 'view' } as const, null as ViewAt | null)
const reposA = atom({ plugin: 'git', key: 'repos' } as const, [] as RepoChoice[])
const followA = atom({ plugin: 'git', key: 'follow' } as const, true)
const showAllA = atom({ plugin: 'git', key: 'showAll' } as const, false)
const showDoneA = atom({ plugin: 'git', key: 'showDone' } as const, false)
const graphA = atom({ plugin: 'git', key: 'graph' } as const, null as GraphView | null)
const prsA = atom({ plugin: 'git', key: 'prs' } as const, [] as PrRow[])
const noteA = atom({ plugin: 'git', key: 'note' } as const, '')
const graphAtA = atom({ plugin: 'git', key: 'graphAt' } as const, 0)
const prsAtA = atom({ plugin: 'git', key: 'prsAt' } as const, 0)
const pickedA = atom({ plugin: 'git', key: 'picked' } as const, null as Picked | null)
const menuA = atom({ plugin: 'git', key: 'menu' } as const, '')
const commitA = atom({ plugin: 'git', key: 'commit' } as const, null as CommitView | null)
const diffA = atom({ plugin: 'git', key: 'diff' } as const, null as DiffView | null)
const flashA = atom({ plugin: 'git', key: 'flash' } as const, { n: 0, live: false })
const blinkA = atom({ plugin: 'git', key: 'blink' } as const, false)
const sortA = atom({ plugin: 'git', key: 'sort' } as const, DEFAULT_SORT as Sort)
const queryA = atom({ plugin: 'git', key: 'query' } as const, '')
const filtersA = atom({ plugin: 'git', key: 'filters' } as const, { repo: '', review: '', ci: '' } as Filters)
const laneA = atom({ plugin: 'git', key: 'lane' } as const, '')

// Every read and write of the pane's values goes through get and set, so each value has one atom,
// declared above as the engine's scan requires (a const of the file that reads it).
type S = PluginState['git']
export async function get<K extends keyof S>($: EngineInterface, key: K): Promise<S[K]> {
  switch (key) {
    case 'off':
      return (await read($, offA)) as S[K]
    case 'tab':
      return (await read($, tabA)) as S[K]
    case 'view':
      return (await read($, viewA)) as S[K]
    case 'repos':
      return (await read($, reposA)) as S[K]
    case 'follow':
      return (await read($, followA)) as S[K]
    case 'showAll':
      return (await read($, showAllA)) as S[K]
    case 'showDone':
      return (await read($, showDoneA)) as S[K]
    case 'graph':
      return (await read($, graphA)) as S[K]
    case 'prs':
      return (await read($, prsA)) as S[K]
    case 'note':
      return (await read($, noteA)) as S[K]
    case 'graphAt':
      return (await read($, graphAtA)) as S[K]
    case 'prsAt':
      return (await read($, prsAtA)) as S[K]
    case 'picked':
      return (await read($, pickedA)) as S[K]
    case 'menu':
      return (await read($, menuA)) as S[K]
    case 'commit':
      return (await read($, commitA)) as S[K]
    case 'diff':
      return (await read($, diffA)) as S[K]
    case 'flash':
      return (await read($, flashA)) as S[K]
    case 'blink':
      return (await read($, blinkA)) as S[K]
    case 'sort':
      return (await read($, sortA)) as S[K]
    case 'query':
      return (await read($, queryA)) as S[K]
    case 'filters':
      return (await read($, filtersA)) as S[K]
    case 'lane':
      return (await read($, laneA)) as S[K]
  }
  throw new Error(`git: no state value ${String(key)}`)
}
export async function set<K extends keyof S>($: EngineInterface, key: K, value: S[K]): Promise<void> {
  switch (key) {
    case 'off':
      await update($, offA, () => value as S['off'])
      return
    case 'tab':
      await update($, tabA, () => value as S['tab'])
      return
    case 'view':
      await update($, viewA, () => value as S['view'])
      return
    case 'repos':
      await update($, reposA, () => value as S['repos'])
      return
    case 'follow':
      await update($, followA, () => value as S['follow'])
      return
    case 'showAll':
      await update($, showAllA, () => value as S['showAll'])
      return
    case 'showDone':
      await update($, showDoneA, () => value as S['showDone'])
      return
    case 'graph':
      await update($, graphA, () => value as S['graph'])
      return
    case 'prs':
      await update($, prsA, () => value as S['prs'])
      return
    case 'note':
      await update($, noteA, () => value as S['note'])
      return
    case 'graphAt':
      await update($, graphAtA, () => value as S['graphAt'])
      return
    case 'prsAt':
      await update($, prsAtA, () => value as S['prsAt'])
      return
    case 'picked':
      await update($, pickedA, () => value as S['picked'])
      return
    case 'menu':
      await update($, menuA, () => value as S['menu'])
      return
    case 'commit':
      await update($, commitA, () => value as S['commit'])
      return
    case 'diff':
      await update($, diffA, () => value as S['diff'])
      return
    case 'flash':
      await update($, flashA, () => value as S['flash'])
      return
    case 'blink':
      await update($, blinkA, () => value as S['blink'])
      return
    case 'sort':
      await update($, sortA, () => value as S['sort'])
      return
    case 'query':
      await update($, queryA, () => value as S['query'])
      return
    case 'filters':
      await update($, filtersA, () => value as S['filters'])
      return
    case 'lane':
      await update($, laneA, () => value as S['lane'])
      return
  }
}

// The hooks' own: the engine's io, home and the session's folder, every repo found, each repo's PRs
// (for the tip badges), the working copy last edited in this chat, whether the pane is open, and the
// last press on a commit row (a second on the same row within DOUBLE_MS is a double-click).
export const run = {
  io: null as Io | null,
  home: '',
  cwd: '',
  off: false,
  shown: false,
  repos: [] as Repo[],
  repoPrs: new Map<string, Pr[]>(),
  edited: null as ViewAt | null,
  lastPress: { hash: '', at: 0 },
  // The chip under the pointer, by key, and each chip's hint as last drawn (the tab strip shows it).
  hovered: '',
  hints: new Map<string, string>(),
}
