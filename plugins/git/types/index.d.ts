// The Git mod's contract: the values its pane draws from, kept per chat in $.state, and the shapes
// its modules pass between them.

export type Kind = 'main' | 'mine' | 'view' | 'other'
export type AheadBehind = { ahead: number; behind: number }
export type FileStat = { path: string; add: number; del: number }

export type PrState = 'OPEN' | 'MERGED' | 'CLOSED'
export type Review = 'approved' | 'changes asked' | 're-review' | 'waiting' | 'draft'
export type Ci = 'passing' | 'failing' | 'running' | 'none'
export type Pr = {
  /** owner/repo. */
  slug: string
  repo: string
  number: number
  title: string
  url: string
  head: string
  base: string
  state: PrState
  review: Review
  ci: Ci
  created: number
  updated: number
  /** Commits on the PR, GitHub's count: the ahead figure where the repo is not cloned here. */
  commits: number
}
/** A row of the PRs tab: the PR, how far its branch is ahead of and behind main, and whether it is cloned here. */
/** `session`: the name of the Claude session that opened it, '' when no transcript here says (sessions.ts). */
export type PrRow = Pr & { ahead: number | null; behind: number | null; cloned: boolean; session: string }

/**
 * A piece of one graph row's slice: a vertical run in a column (0 top, 1 middle, 2 bottom), a curve
 * from one column to another in the upper half (into a node) or the lower half (out of one), or a node.
 */
export type Seg =
  | { t: 'v'; c: number; from: 0 | 1; to: 1 | 2; color: string; dash?: true; dim?: true }
  | { t: 'cu'; a: number; b: number; upper: boolean; color: string; dash?: true; dim?: true }
  | { t: 'n'; c: number; color: string; merge?: true; head?: true; dim?: true }
/** A branch name on the commit it points at; `origin` for origin's copy where it differs. */
export type Tip = { label: string; lane: number; origin: boolean; head: boolean }
export type LaneView = {
  name: string
  kind: Kind
  color: string
  col: number
  /** Where it left from: 'main', another lane's name, or '' for main itself. */
  from: string
  pr: { number: number; state: PrState; url: string; review: Review; title: string } | null
  /** Its PR merged or closed, or nothing of its own off main: read as done. */
  done: boolean
  ahead: number
  /** Older commits of the lane not drawn. */
  older: number
  shown: boolean
}
export type GraphRow = {
  hash: string
  lane: number
  segs: Seg[]
  tips: Tip[]
  subject: string
  body: string
  author: string
  coAuthors: string[]
  time: number
  files: FileStat[]
  dim: boolean
}
export type GraphView = {
  repo: string
  slug: string
  copy: string
  branch: string
  base: string
  baseRef: string
  headline: AheadBehind | null
  cols: number
  lanes: LaneView[]
  rows: GraphRow[]
  /** Others' branches left out while only Ramzi's show. */
  others: number
}

/** A repo the picker offers: its id (the git common dir), name, GitHub slug and working copies. */
export type RepoChoice = { id: string; name: string; slug: string; copies: { path: string; branch: string }[] }
/** The working copy the Graph tab shows. */
export type ViewAt = { repo: string; copy: string }
/** The commit the next message names: its hash, its repo's name, the working copy it was picked in, its subject. */
export type Picked = { hash: string; repo: string; copy: string; subject: string }
/**
 * The commit the Commit tab shows, as it was when double-clicked: the row, and what of its graph the tab
 * draws (its repo, the base its Compare link names, its branch chips' colours, its lane's PR).
 */
export type CommitView = {
  hash: string
  repo: string
  slug: string
  copy: string
  base: string
  row: GraphRow
  tips: { label: string; color: string; head: boolean }[]
  pr: { number: number; state: PrState; url: string } | null
}
/** A commit's patch, one entry a file, for the Commit tab's diff; `cut` when files or lines past the cap were left out. */
export type DiffView = { hash: string; subject: string; files: { path: string; add: number; del: number; patch: string }[]; cut: boolean }

export type ColumnId = 'session' | 'repo' | 'branch' | 'pr' | 'about' | 'review' | 'ci' | 'age' | 'activity' | 'main'
export type Sort = { col: ColumnId; desc: boolean }
export type Filters = { repo: string; review: string; ci: string }

declare module 'claude-code' {
  interface PluginState {
    git: {
      /** True when switches.json turns the mod off, or the session is VS Code's. */
      off: boolean
      tab: 'graph' | 'prs' | 'commit'
      view: ViewAt | null
      repos: RepoChoice[]
      /** Follow the repo most recently edited in this chat. */
      follow: boolean
      /** Others' branches drawn too. */
      showAll: boolean
      /** Merged branches unfolded. */
      showDone: boolean
      graph: GraphView | null
      prs: PrRow[]
      /** What is under way, or what went wrong; '' for nothing. */
      note: string
      /** When the graph and the PRs were last read, ms; 0 for never. */
      graphAt: number
      prsAt: number
      picked: Picked | null
      /** The commit whose menu is open; '' for none. */
      menu: string
      /** The Commit tab's commit, filled by a double-click on a row; null before any. */
      commit: CommitView | null
      /** Its diff, shown under it once asked for. */
      diff: DiffView | null
      /** Fills of the Commit tab so far, and whether the last one's flash is still playing. */
      flash: { n: number; live: boolean }
      /** The terminal's Commit chip, inverted while it blinks. */
      blink: boolean
      sort: Sort
      query: string
      filters: Filters
      /** The lane the PRs tab jumped to; '' for none. */
      lane: string
    }
  }
}
