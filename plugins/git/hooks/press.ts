// What every press in the Git pane does, by the key its control was drawn with. A desktop chip's click
// layer (hit.tsx), a row's (rowhit.tsx), a cloud session's Button and a terminal Button all come here,
// so a control does one thing on every surface (Mods-8).
import type { EngineInterface, RenderSurface, Timer } from 'claude-code'
import type { ColumnId } from '../types'
import { loadGraph, openDiff, refresh, setView } from './load'
import { FLASH_S } from './picture'
import { sortBy, turnSort } from './prs'
import { get, run, set } from './state'

// Two presses on one commit row within this long are a double-click (File Tree's DOUBLE_MS).
export const DOUBLE_MS = 450
// The terminal's Commit chip blinks twice as a fill lands: on, off, on, off, this far apart.
const BLINK_MS = 250
let blinks: Timer[] = []

// Fills the Commit tab with a commit of the shown graph, without moving to it: its chip flashes (the
// desktop's SMIL picture, keyed by the fill count, drawn until the flash has played; the terminal's
// inverse blink), both run from timers, since a drawing writes nothing (Build-11).
export async function showCommit($: EngineInterface, hash: string): Promise<boolean> {
  const g = await get($, 'graph')
  const row = g?.rows.find(r => r.hash === hash)
  if (!g || !row) return false
  const pr = g.lanes[row.lane]?.pr
  await set($, 'commit', {
    hash,
    repo: g.repo,
    slug: g.slug,
    copy: g.copy,
    base: g.base,
    row,
    tips: row.tips.filter(t => !t.origin).map(t => ({ label: t.label, color: g.lanes[t.lane]?.color ?? '#8b949e', head: t.head })),
    pr: pr ? { number: pr.number, state: pr.state, url: pr.url } : null,
  })
  await set($, 'diff', null)
  const n = (await get($, 'flash')).n + 1
  await set($, 'flash', { n, live: true })
  for (const t of blinks) t.cancel()
  await set($, 'blink', true)
  blinks = [1, 2, 3].map(k => $.clock.after(k * BLINK_MS, () => void set($, 'blink', k === 2).catch(() => undefined)))
  blinks.push($.clock.after(FLASH_S * 1000 + 200, () => void set($, 'flash', { n, live: false }).catch(() => undefined)))
  return true
}

// A left click on a commit picks it for the next message, or unpicks it; on a surface without a right
// click (`withMenu`) the pick also opens the row's actions, and the unpick closes them. A second press
// on the same row within DOUBLE_MS is a double-click: it keeps the commit picked and fills the Commit tab.
export async function pickCommit($: EngineInterface, hash: string, withMenu: boolean): Promise<void> {
  const graph = await get($, 'graph')
  const row = graph?.rows.find(r => r.hash === hash)
  if (!graph || !row) return
  const now = await $.clock.now()
  const double = run.lastPress.hash === hash && now - run.lastPress.at < DOUBLE_MS
  run.lastPress = { hash: double ? '' : hash, at: now }
  if (double) {
    await set($, 'picked', { hash, repo: graph.repo, copy: graph.copy, subject: row.subject })
    if (withMenu) await set($, 'menu', hash)
    await showCommit($, hash)
    return
  }
  const cur = await get($, 'picked')
  const same = cur?.hash === hash && cur.copy === graph.copy
  await set($, 'picked', (same ? null : { hash, repo: graph.repo, copy: graph.copy, subject: row.subject }))
  if (withMenu) await set($, 'menu', (same ? '' : hash))
}

// A right click opens the commit's menu under its row, or closes it.
export async function toggleMenu($: EngineInterface, hash: string): Promise<void> {
  await set($, 'menu', (cur => (cur === hash ? '' : hash))(await get($, 'menu')))
}

async function copy($: EngineInterface, text: string, surface?: RenderSurface) {
  const done = await $.ui.copy({ text, ...(surface ? { surface } : {}) }).catch(() => ({ isCopied: false as const }))
  void $.ui.toast(done.isCopied ? `Copied ${text.slice(0, 12)}` : 'Could not copy: no clipboard here')
}

// The PRs tab's way to the Graph tab: the PR's repo, in its clone here, with the PR's lane marked.
async function showBranch($: EngineInterface, key: string) {
  const [slug = '', number = ''] = key.split('#')
  const row = (await get($, 'prs')).find(r => r.slug === slug && String(r.number) === number)
  const repo = row && run.repos.find(r => r.slug.toLowerCase() === row.slug.toLowerCase())
  const copy = repo && (repo.copies.find(c => c.branch === row.head) ?? repo.copies.find(c => c.path === repo.root) ?? repo.copies[0])
  if (!row || !repo || !copy) return
  await setView($, { repo: repo.id, copy: copy.path })
  await set($, 'lane', row.head)
  // Another's branch, or one on a lane past the default view, still gets drawn.
  if (!/-ramzi-\d+$/.test(row.head)) await set($, 'showAll', true)
  await set($, 'tab', 'graph')
  await loadGraph($)
}

export async function press($: EngineInterface, key: string, surface?: RenderSurface): Promise<boolean> {
  const [kind, ...rest] = key.split(':')
  const arg = rest.join(':')
  switch (kind) {
    case 'tab-graph':
      await set($, 'tab', 'graph')
      return true
    case 'tab-prs':
      await set($, 'tab', 'prs')
      return true
    case 'tab-commit':
      await set($, 'tab', 'commit')
      return true
    case 'refresh':
      void refresh($, await get($, 'tab'))
      return true
    case 'follow': {
      const on = !(await get($, 'follow'))
      await set($, 'follow', on)
      if (on && run.edited) {
        await setView($, run.edited)
        void loadGraph($)
      }
      return true
    }
    case 'show-all':
      await set($, 'showAll', (cur => !cur)(await get($, 'showAll')))
      void loadGraph($)
      return true
    case 'show-done':
      await set($, 'showDone', (cur => !cur)(await get($, 'showDone')))
      void loadGraph($)
      return true
    case 'unpick':
      await set($, 'picked', null)
      await set($, 'menu', '')
      return true
    case 'menu-close':
      await set($, 'menu', '')
      return true
    case 'copy':
      await copy($, arg, surface)
      return true
    // The menu's Open the diff: the commit fills the Commit tab, which shows, with its diff.
    case 'diff':
      await set($, 'menu', '')
      if (!(await showCommit($, arg))) return true
      await set($, 'tab', 'commit')
      await openDiff($)
      return true
    // The Commit tab's own: its diff under its details, or gone again.
    case 'commit-diff':
      await openDiff($)
      return true
    case 'commit-diff-hide':
      await set($, 'diff', null)
      return true
    case 'c':
      await pickCommit($, arg, true)
      return true
    case 'sort-dir':
      await set($, 'sort', turnSort(await get($, 'sort')))
      return true
    case 'br':
      await showBranch($, arg)
      return true
    case 'clear':
      await set($, 'query', '')
      await set($, 'filters', ({ repo: '', review: '', ci: '' }))
      return true
  }
  return false
}

// A pick in one of the pane's Selects: the repo the Graph tab shows, a PRs filter, or what they sort by.
export async function pick($: EngineInterface, key: string, value: string): Promise<boolean> {
  if (key === 'repo') {
    const repo = run.repos.find(r => r.copies.some(c => c.path === value))
    if (!repo) return false
    await setView($, { repo: repo.id, copy: value })
    await set($, 'lane', '')
    void loadGraph($)
    return true
  }
  if (key === 'sort-by') {
    await set($, 'sort', sortBy(await get($, 'sort'), value as ColumnId))
    return true
  }
  const field = key === 'f-repo' ? 'repo' : key === 'f-review' ? 'review' : key === 'f-ci' ? 'ci' : ''
  if (!field) return false
  await set($, 'filters', (cur => ({ ...cur, [field]: value }))(await get($, 'filters')))
  return true
}

