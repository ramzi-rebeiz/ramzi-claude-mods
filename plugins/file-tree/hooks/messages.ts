import type { EngineInterface, Hook, RenderSurface } from 'claude-code'
import { has, focusPane } from './util'
import { PANE, ROOT_PRESS, OUTSIDE, ARROW } from './consts'
import { pressHeader, selectRoot, press, navigate, toggleOnly } from './nav'
import { ui, settings, previewing, zjump, grep, flashing } from './state'
import { scrollSplit, toggleSplit, turnPage, diffFile, closePreview, editPreview, jumpDiff, scrollPreview } from './preview'
import { pickTile, mapKey } from './scans'
import { sync } from './gitstate'
import { get, patch } from './store'
import { copyPath, pickOnly, markRange, pickRow } from './select'
import { jumpTo } from './jump'
import { grepId, openHit } from './grep'
import { ghostsOf } from './order'
import { claimMarks } from './activity'
import { closeMenu, toggleMenu } from './github'

function headerMessage(data: unknown): { over: unknown; press: unknown } {
  return { over: has(data, 'over') ? data.over : undefined, press: has(data, 'press') ? data.press : undefined }
}

function peekMessage(data: unknown): { key: unknown; over: unknown; scrollTo: unknown } {
  return { key: has(data, 'key') ? data.key : undefined, over: has(data, 'over') ? data.over : undefined, scrollTo: has(data, 'scrollTo') ? data.scrollTo : undefined }
}

function rowsMessage(data: unknown): { press: unknown; key: unknown; ctrl: unknown; alt: unknown; shift: unknown; scrollTo: unknown; copy: unknown; menu: unknown } {
  const at = <K extends string>(key: K): unknown => (has(data, key) ? data[key] : undefined)
  return { press: at('press'), key: at('key'), ctrl: at('ctrl'), alt: at('alt'), shift: at('shift'), scrollTo: at('scrollTo'), copy: at('copy'), menu: at('menu') }
}

// A click on a row of the tree, or on the folder name above it (ROOT_PRESS), on either surface: the one
// path every such click takes, so what selecting does (the next message's reference) cannot drift.
export async function clickEntry($: EngineInterface, pressed: string, mods: { ctrl?: boolean; shift?: boolean } = {}): Promise<void> {
  const t = await get($)
  // Ramzi's patch: the folder name above the tree is the root's own row, so a click on it takes the
  // rows' path below (a plain click selects it as the next message's reference; ctrl or shift adds it),
  // never a path of its own that can drift from theirs. Only a range needs rows on both ends.
  const id = pressed === ROOT_PRESS ? t.root : pressed
  const isRoot = id === t.root
  const ghost = ghostsOf(t).find(x => x.id === id)
  const n = t.nodes.find(x => x.id === id)
  if (!isRoot && !ghost && !n) return
  // Ramzi's patch: ctrl+click alone adds or drops a row; alt stood in for it on a system Ramzi does not run.
  // A plain press does the same while a cloud session's "Select several" is on (ui.several).
  const flip = mods.ctrl === true || ui.several
  if (mods.shift === true || flip) {
    if (t.scroll === null) await patch($, () => ({ scroll: ui.view.from }))
    await (mods.shift === true && !isRoot ? markRange($, id) : pickRow($, id))
    if (flashing.autoOpened.size) claimMarks((await get($)).cursor)
    return
  }
  pickOnly(id)
  if (isRoot) {
    await selectRoot($)
    focusPane($, (await get($)).root, 'hk-tree')
    return
  }
  if (ghost) {
    await patch($, () => ({ cursor: ghost.id, selected: ghost.id }))
    await diffFile($, ghost.id)
    return
  }
  if (!n) return
  if (t.scroll === null) await patch($, () => ({ scroll: ui.view.from }))
  await press($, n)
  if (flashing.autoOpened.size) claimMarks((await get($)).cursor)
}

// A press of a pane button (`id` without its `button-` prefix): from its click layer, or from the
// Button drawn in a cloud session in its place. Ramzi's patch: it closes the GitHub menu as a click on a
// row does.
export async function pressButton($: EngineInterface, id: string): Promise<void> {
  closeMenu($)
  await pressHeader($, id)
}

// A left click on a row: a folder in the jump list, a grep hit, or an entry of the tree. From a row's
// click layer (hit.tsx), or from the Button drawn in a cloud session in its place. A click closes the
// GitHub menu; a press with no id (a note's row) does only that.
export async function pressRow($: EngineInterface, id: string, mods: { ctrl?: boolean; shift?: boolean }, surface: RenderSurface): Promise<void> {
  void sync($)
  closeMenu($)
  if (zjump.on) {
    if (zjump.rows.includes(id)) await jumpTo($, id)
    return
  }
  if (id.startsWith('grep:')) {
    const at = grep.rows.findIndex(h => grepId(h) === id)
    const hit = grep.rows[at]
    if (hit) {
      grep.sel = at
      await openHit($, hit, surface)
    }
    return
  }
  await clickEntry($, id, mods)
}

export const onMessage: Hook<'ui.message'> = async ($, e, next) => {
  if (e.requestId === PANE && e.element.startsWith('button-') && e.data && typeof e.data === 'object') {
    const id = e.element.slice('button-'.length)
    const data = headerMessage(e.data)
    if (data.press) await pressButton($, id)
    else if (data.over === true || ui.hovered === id) {
      ui.hovered = data.over === true ? id : ''
      void $.ui.invalidate('ui.render')
    }
    return {}
  }
  if (e.requestId === PANE && e.element === 'peek' && e.data && typeof e.data === 'object') {
    const data = peekMessage(e.data)
    if (typeof data.over === 'boolean') previewing.overPeek = data.over
    else if (typeof data.scrollTo === 'number') {
      const last = Math.max(0, (previewing.peeked?.text.split('\n').length ?? 1) - previewing.peekRows)
      scrollSplit($, Math.round(Math.max(0, Math.min(1, data.scrollTo)) * last))
    } else if (typeof data.key === 'string') {
      const page = Math.max(1, previewing.peekRows - 1)
      const by: Record<string, number> = { up: -1, k: -1, down: 1, j: 1, f: page, b: -page, pageup: -page, pagedown: page, space: page, ' ': page, home: -Infinity, end: Infinity }
      if (data.key === 'p') await toggleSplit($)
      else if (data.key === '[' || data.key === ']') turnPage($, data.key === ']' ? 1 : -1)
      else if (data.key in by) scrollSplit($, previewing.peekTop + (by[data.key] ?? 0))
    }
    return {}
  }
  if (e.requestId === PANE && e.element === 'treemap' && has(e.data, 'tab') && typeof e.data.tab === 'string') {
    await pickTile($, e.data.tab)
    return {}
  }
  if (e.requestId !== PANE || (e.element !== 'rows' && e.element !== 'treemap' && !e.element.startsWith('hit:')) || !e.data || typeof e.data !== 'object') return next(e)
  const data = rowsMessage(e.data)
  // Ramzi's patch: the expand arrow's press goes nowhere near the row's path (clickEntry): no menu to
  // close, no selection, no double-click count. A right-click on it does nothing.
  if (typeof data.press === 'string' && data.press.startsWith(ARROW)) {
    await toggleOnly($, data.press.slice(ARROW.length))
    return {}
  }
  if ((typeof data.menu === 'string' && data.menu.startsWith(ARROW)) || (typeof data.copy === 'string' && data.copy.startsWith(ARROW))) return {}
  if (typeof data.press === 'string') {
    await pressRow($, data.press, { ctrl: data.ctrl === true, shift: data.shift === true }, e.surface)
    return {}
  }
  void sync($)
  const t = await get($)
  // Ramzi's patch: shift+right-click copies the path the copy setting names; a plain right-click opens or closes the GitHub menu, and a click or a key closes it, the key still acting unless it is Escape.
  if (typeof data.copy === 'string') {
    await copyPath($, data.copy === ROOT_PRESS ? t.root : data.copy.replace(/^grep:\d+:/, ''), settings.rightClickAbsolute, e.surface)
    return {}
  }
  if (typeof data.menu === 'string') {
    const path = data.menu === ROOT_PRESS ? t.root : data.menu.replace(/^grep:\d+:/, '')
    const dir = path === t.root || t.nodes.find(x => x.id === path)?.kind === 'dir' || (zjump.on && zjump.rows.includes(path))
    await toggleMenu($, data.menu, path, dir)
    return {}
  }
  if (typeof data.key === 'string' && closeMenu($) && data.key === 'escape') return {}
  if (typeof data.scrollTo === 'number') {
    const to = Math.round(Math.max(0, Math.min(1, data.scrollTo)) * ui.view.max)
    if (to !== t.scroll) await patch($, () => ({ scroll: to }))
    return {}
  }
  if (typeof data.key !== 'string') return {}
  if (t.preview) {
    const page = Math.max(1, previewing.previewRows - 2)
    const by: Record<string, number> = { up: -1, k: -1, down: 1, j: 1, f: page, b: -page, pageup: -page, pagedown: page, home: -Infinity, end: Infinity }
    if (data.key === 'left' || data.key === 'h') await closePreview($)
    else if (t.preview === OUTSIDE && (data.key === 'e' || data.key === 'd')) return {}
    else if (data.key === 'e') await editPreview($, t.preview)
    else if (data.key === 'd') await diffFile($, t.preview)
    else if (previewing.previewed?.diff && (data.key === 'j' || data.key === 'k')) await jumpDiff($, data.key === 'j' ? 1 : -1)
    else if (data.key in by) await scrollPreview($, by[data.key] ?? 0)
    return {}
  }
  if (e.element === 'treemap' && (await mapKey($, data.key))) return {}
  await navigate($, data.key, Boolean(data.shift), e.surface)
  return {}
}
