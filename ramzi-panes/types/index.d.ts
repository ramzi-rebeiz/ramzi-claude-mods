// The values ramzi-panes keeps in $.state: the engine holds them across a hot
// reload, so the pane survives an edit to the mod's code.

export type Verdict = 'default' | 'ff' | 'behind' | 'diverged' | 'merged'

export type BranchInfo = {
  name: string
  upstream: string | null
  isCurrent: boolean
  /** Commits on the branch that origin's default branch lacks. */
  ahead: number
  /** Commits on origin's default branch that the branch lacks. */
  behind: number
  /** Commits not yet on the branch's upstream; null without an upstream. */
  unpushed: number | null
  /** Commits on the upstream the local branch lacks; 0 without an upstream. */
  remoteAhead: number
  verdict: Verdict
}

export type RepoBranches = {
  root: string
  label: string
  defaultRef: string
  branches: BranchInfo[]
  fetchedAt: number | null
  error?: string
}

export type BranchesView = {
  collapsed: boolean
  graphs: string[]
  busy: boolean
  at: number | null
}

declare module 'claude-code' {
  interface PluginState {
    'ramzi-panes': {
      repos: string[]
      branches: RepoBranches[]
      branchesView: BranchesView
    }
  }
}
