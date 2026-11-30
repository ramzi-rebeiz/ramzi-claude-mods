import type { FileNode, FileTree, Theme } from '../types'
import { underAny, dirname, DEFAULT_THEME } from './tree'
import { nodeIcon, ink, DESK, DESK_GIT_TEXT, type IconName } from './svg'
import { settings, guarding } from './state'
import { allGuards } from './guard'

// Ramzi's patch: what a tree entry looks like wherever it is drawn: a row of the tree (either surface)
// and a chip in the strip above the prompt. One source, so a GitHub repo's logo or a git colour cannot
// show in one place and not in the other (the chips once drew every folder as a plain folder).

export type EntryState = { status: string | undefined; isIgnored: boolean; isGuard: boolean; isRepo: boolean }

// `sets` are the tree's untracked folders and ignored paths; the tree passes the ones it already built
// for every row, and a lone caller (a chip) lets them be built here.
export function entryState(
  t: FileTree,
  n: FileNode,
  guarded: ReadonlySet<string> = new Set(allGuards(guarding.guards)),
  sets: { untracked: Set<string>; ignored: Set<string> } = { untracked: new Set(t.untrackedDirs), ignored: new Set(t.ignored) },
): EntryState {
  const status = t.git[n.id] ?? (underAny(dirname(n.id), sets.untracked, t.root) ? '?' : undefined)
  return {
    status,
    isIgnored: !status && underAny(n.id, sets.ignored, t.root),
    isGuard: guarded.has(n.id),
    isRepo: n.kind === 'dir' && (n.id === t.top || n.repo === true),
  }
}

// The desktop picture's icon: a guarded entry's ✕, a repo's GitHub logo, else the file's or folder's.
export function entryIcon(n: FileNode, s: Pick<EntryState, 'isGuard' | 'isRepo'>): IconName {
  return s.isGuard ? 'x' : nodeIcon(n, s.isRepo)
}

// The colour its status gives an entry's name and icon, when it has one.
export function entryGitColor(s: EntryState, theme: Theme, gitColors: Record<string, string | undefined>): string | undefined {
  return s.status === 'D' || s.status === 'U' ? theme.urgent : s.status ? (gitColors[s.status] ?? theme.muted) : undefined
}

// The icon's colour, in the theme's terms (an ansi256() or a #hex); `deskIconInk` turns it into the
// desktop's.
export function entryIconColor(n: FileNode, s: EntryState, theme: Theme, gitColors: Record<string, string | undefined>): string {
  return s.isGuard ? theme.urgent : s.isIgnored ? theme.muted : (entryGitColor(s, theme, gitColors) ?? (n.hidden ? theme.muted : n.kind === 'dir' ? theme.accent : theme.muted))
}

export function deskIconInk(n: FileNode, color: string, theme: Theme): string {
  return ink(color, n.kind === 'dir' ? ink(theme.accent, DESK.accent) : ink(theme.muted, DESK.muted))
}

// A chip's icon and its colour, as the desktop tree draws that entry (outside the pane's own render).
export function deskEntryLook(t: FileTree, n: FileNode): { icon: IconName; color: string } {
  const theme: Theme = { ...DEFAULT_THEME, ...settings.palette.theme }
  const gitColors = { ...DESK_GIT_TEXT, ...settings.palette.git }
  const s = entryState(t, n)
  return { icon: entryIcon(n, s), color: deskIconInk(n, entryIconColor(n, s, theme, gitColors), theme) }
}
