export type FileNode = {
  id: string
  parent: string
  name: string
  kind: 'dir' | 'file' | 'link'
  hidden: boolean
  mtime: number
  size: number
  loaded: boolean
  /** Ramzi's patch: a folder holding a `.git` (a repository's root, a submodule's or a worktree's). */
  repo?: true
}

export type Branch = {
  head: string
  upstream: string
  ahead: number
  behind: number
}

export type Activity = {
  id: number
  kind: string
  label: string
  state: 'running' | 'done' | 'failed'
  detail: string
  at: number
  tone: string
  nerd: string
  plain: string
}

// Ramzi's patch: what Claude did to a file this session, kept apart from git's own letters: modified, added (created) or deleted.
export type Edit = 'M' | 'A' | 'D'

export type FileTree = {
  root: string
  nodes: FileNode[]
  expanded: string[]
  cursor: string
  selected: string
  query: string
  searchCase: boolean
  searchRegex: boolean
  searchContent: boolean
  searchScope: string
  sortCol: '' | 'name' | 'git' | 'metric'
  sortDir: 'desc' | 'asc'
  showHidden: boolean
  column: 'date' | 'size' | 'loc' | 'files'
  dirSizes: Record<string, number>
  git: Record<string, string>
  diff: Record<string, [number, number]>
  ignored: string[]
  untrackedDirs: string[]
  top: string
  prefix: string
  branch: Branch | null
  counts: Record<string, [number, number, number]>
  flash: string[]
  flashDim: string[]
  flashOn: boolean
  flashTones: Record<string, string>
  scroll: number | null
  preview: string
  previewTop: number
  split: boolean
  // Ramzi's patch: the files Claude wrote, created or deleted this session, by path, so their dots outlive the shimmer and a reload.
  edits: Record<string, Edit>
}

export type Theme = {
  fg: string
  accent: string
  muted: string
  urgent: string
  selection: string
  bg: string
}

declare module 'claude-code' {
  interface PluginState {
    'file-tree': {
      tree: FileTree
      theme: Theme
      activity: Activity[]
      visits: Record<string, { n: number; at: number }>
      // Ramzi's patch: whether the person hid the strip above the prompt, for the rest of the chat.
      strip: { hidden: boolean }
    }
  }
}
