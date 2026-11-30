import type { FileNode, FileTree, Theme } from '../types'
import { underAny, dirname, DARK_TERMINAL_THEME, DEFAULT_THEME } from './tree'
import { nodeIcon, ink, DESK, DESK_GIT_TEXT, type IconName } from './svg'
import { settings, guarding, machine } from './state'
import { BRAIN, GIT_COLOR, GUARD, fileIcon, isMemory } from './icons'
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

// Ramzi's patch: which glyphs a terminal-drawn entry gets, decided once for the tree's rows, the chips
// and every glyph the pane writes. text is plain with words for buttons; plain is Unicode only; nerd is
// Nerd Font icons. auto is nerd where a Nerd Font 3.2 or newer is installed, never on the desktop.
export type GlyphMode = 'nerd' | 'plain' | 'text'
export function glyphMode(desktop: boolean): GlyphMode {
  const g = settings.glyphSetting
  return g === 'text' ? 'text' : g === 'plain' || (g === 'auto' && (machine.noNerd || desktop)) ? 'plain' : 'nerd'
}

// The terminal's glyph for an entry, wherever it is drawn: a guarded entry's ✕, else Unicode's folder
// square, memory file mark and dot, or the Nerd icon (a repo's GitHub logo, an open folder's own).
export function entryGlyph(n: FileNode, s: Pick<EntryState, 'isGuard' | 'isRepo'>, unicode: boolean, open = false): string {
  if (s.isGuard) return unicode ? GUARD.plain : GUARD.nerd
  if (unicode) return n.kind === 'dir' ? '■' : isMemory(n) ? BRAIN.plain : '∙'
  return fileIcon(n, open, s.isRepo)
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

// Ramzi's patch: the theme and the git colours a surface draws with, the person's palette over the
// defaults, for the pane (look.tsx's lookOf) and a chip drawn outside it (deskEntryLook) alike.
export function themeOf(darkTerminal: boolean): Theme {
  return { ...(darkTerminal ? DARK_TERMINAL_THEME : DEFAULT_THEME), ...settings.palette.theme }
}
export function gitColorsOf(desk: boolean) {
  return { ...(desk ? DESK_GIT_TEXT : GIT_COLOR), ...settings.palette.git }
}
export function deskPalette() {
  return { theme: themeOf(false), gitColors: gitColorsOf(true) }
}

// A chip's icon and its colour, as the desktop tree draws that entry (outside the pane's own render).
export function deskEntryLook(t: FileTree, n: FileNode): { icon: IconName; color: string } {
  const { theme, gitColors } = deskPalette()
  const s = entryState(t, n)
  return { icon: entryIcon(n, s), color: deskIconInk(n, entryIconColor(n, s, theme, gitColors), theme) }
}
