// What every press in the Git pane does, by the key its control was drawn with. A desktop chip's click
// layer (hit.tsx), a row's (rowhit.tsx), a cloud session's Button and a terminal Button all come here,
// so a control does one thing on every surface (Mods-8).
import type { EngineInterface, RenderSurface } from 'claude-code'
import type { ColumnId } from '../types'
import { loadGraph, openDiff, refresh, setView } from './load'
import { nextSort } from './prs'
import { get, run, set } from './state'

// A left click on a commit picks it for the next message, or unpicks it; on a surface without a right
// click (`withMenu`) the pick also opens the row's actions, and the unpick closes them.
export async function pickCommit($: EngineInterface, hash: string, withMenu: boolean): Promise<void> {
  const graph = await get($, 'graph')
  const row = graph?.rows.find(r => r.hash === hash)
  if (!graph || !row) return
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
    case 'diff-back':
      await set($, 'diff', null)
      return true
    case 'unpick':
      await set($, 'picked', null)
      await set($, 'menu', '')
      return true
    case 'menu-close':
      await set($, 'menu', '')
      return true
    case 'copy':
    case 'cardcopy':
      await copy($, arg, surface)
      return true
    case 'diff':
      await set($, 'menu', '')
      await openDiff($, arg)
      return true
    case 'c':
      await pickCommit($, arg, true)
      return true
    case 'sort':
      await set($, 'sort', (cur => nextSort(cur, arg as ColumnId))(await get($, 'sort')))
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

// A pick in one of the pane's Selects: the repo the Graph tab shows, or a PRs filter.
export async function pick($: EngineInterface, key: string, value: string): Promise<boolean> {
  if (key === 'repo') {
    const repo = run.repos.find(r => r.copies.some(c => c.path === value))
    if (!repo) return false
    await setView($, { repo: repo.id, copy: value })
    await set($, 'lane', '')
    void loadGraph($)
    return true
  }
  const field = key === 'f-repo' ? 'repo' : key === 'f-review' ? 'review' : key === 'f-ci' ? 'ci' : ''
  if (!field) return false
  await set($, 'filters', (cur => ({ ...cur, [field]: value }))(await get($, 'filters')))
  return true
}

