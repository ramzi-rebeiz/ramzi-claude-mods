import { type Job, detectRepo, refreshGit, gitPaths } from './gitstate'
import type { Edit, FileTree } from '../types'
import { settings, ui, flashing, vcs, tree, previewing } from './state'
import type { EngineInterface } from 'claude-code'
import { get, patch } from './store'
import { BRANCH_ROW } from './consts'
import { ancestorsOf, join, inside, underAny, dirname, posix, type Change } from './tree'
import { exists } from './util'
import { staleSizes } from './sizes'
import { changedInRepo, changedSince, isIgnored, revealPaths, openDirs, loadDirs } from './listing'
import { followCwd } from './root'
import { anchorAt } from './select'
import { SEARCH_REVEAL_LIMIT } from './search'
import { staleGrep } from './grep'
import { rowsOf } from './order'
import { markStale } from './scans'

const FLASH_MS = 2700
const NO_REPO_DEPTH = 4
const FIND_LIMIT = 200
const READ_REVEAL_LIMIT = 12
let scanning: Promise<void> | null = null
let scanJobs: Job[] = []

function keepTop(cur: FileTree, expanded: string[]): Partial<FileTree> {
  if (settings.followClaude) return { scroll: null }
  const top = rowsOf(cur)[cur.scroll ?? ui.view.from]?.node.id
  const at = top ? rowsOf({ ...cur, expanded }).findIndex(r => r.node.id === top) : -1
  return at < 0 ? {} : { scroll: at }
}

async function flash($: EngineInterface, tones: Record<string, string>): Promise<void> {
  const unique = Object.keys(tones)
  if (unique.length === 0) return
  const mine = ++flashing.generation
  const root = (await get($)).root
  flashing.blink?.cancel()
  flashing.blink = null
  await patch($, cur => {
    if (cur.root !== root) return {}
    const open = new Set(cur.expanded)
    const bright = new Set([...(cur.flashOn ? cur.flash.filter(id => !unique.includes(id)) : []), ...unique])
    const dim = new Set<string>()
    const all: Record<string, string> = cur.flashOn ? { ...cur.flashTones } : {}
    if (cur.flashOn) {
      for (const id of cur.flashDim) dim.add(id)
    }
    const toned = new Set<string>()
    for (const id of unique) {
      const tone = tones[id] ?? 'orange'
      all[id] = tone
      if (id === BRANCH_ROW) continue
      // Ramzi's patch: the person opens folders, never Claude; every collapsed folder above the path shimmers in its tone instead, the hint to drill in, and a read never repaints a folder a write or a commit lit in the same pass.
      for (const a of ancestorsOf(id, cur.root)) {
        if (open.has(a)) continue
        dim.add(a)
        if (!toned.has(a) || tone !== 'purple') all[a] = tone
        toned.add(a)
      }
    }
    for (const id of bright) dim.delete(id)
    return {
      flash: [...bright],
      flashDim: [...dim],
      flashOn: true,
      flashTones: all,
      ...keepTop(cur, cur.expanded),
    }
  })
  if (flashing.generation !== mine) return
  flashing.blink = $.clock.after(FLASH_MS, () => {
    if (flashing.generation !== mine) return
    flashing.blink = null
    void patch($, () => (flashing.generation === mine ? { flash: [], flashDim: [], flashOn: false, flashTones: {} } : {}))
  })
}

async function afterBash($: EngineInterface, jobs: Job[]): Promise<void> {
  const reads = vcs.queuedReads
  vcs.queuedReads = []
  if (jobs.some(j => !j.readOnly)) staleGrep($)
  if (await followCwd($)) return
  const t = await get($)
  if (!t.root) return
  const actions = jobs.flatMap(j => j.actions)
  const writers = jobs.filter(j => !j.readOnly)
  const since = (writers.length ? writers : jobs).reduce((a, j) => (j.since.ms < a.ms ? j.since : a), (writers[0] ?? jobs[0])?.since ?? { ms: 0, mark: '', os: 'linux' as const })
  const writes = !jobs.every(j => j.readOnly)
  const based = vcs.dirty.root === t.root
  const before = based ? vcs.dirty.files : {}
  // Ramzi's patch: what the tree held before the command, to tell a created or deleted file from a modified one afterwards.
  const known = new Map(t.nodes.map(n => [n.id, n.kind]))
  const had = new Set([t.root, ...t.nodes.filter(n => n.kind === 'dir' && n.loaded).map(n => n.id)])
  if (jobs.some(j => j.initRepo)) await detectRepo($)
  else if (!t.top && (await exists($, join(t.root, '.git')))) await detectRepo($)
  const probed = await get($)
  if (probed.top && (writes || probed.top !== t.top)) await refreshGit($)
  if (writes) {
    tree.searchIndex = null
    await staleSizes($)
  }
  const fresh = await get($)
  const ignored = new Set(fresh.ignored)
  const tones: Record<string, string> = {}
  if (writes) {
    const found = fresh.top
      ? await changedInRepo($, t.root, since, before, fresh.ignored)
      : { hits: since.os === 'win32' ? [] : await changedSince($, t.root, since, NO_REPO_DEPTH), gone: [] }
    const hits = found.hits.filter(x => inside(t.root, x) && !underAny(x, ignored, t.root) && !isIgnored(t.root, x)).slice(0, FIND_LIMIT)
    const loaded = await get($)
    // Ramzi's patch: list again only folders already listed, so new and gone files show where the person can see them; a folder Claude wrote into stays as the person left it.
    const dirs = [...new Set([loaded.root, ...openDirs(loaded), ...[...hits, ...found.gone].map(x => nearestListed(loaded, x))])].filter(d => inside(loaded.root, d))
    const listed = await loadDirs($, dirs)
    if (!fresh.top && since.os === 'win32')
      for (const kids of listed.values()) for (const n of kids) if (n.mtime > since.ms && hits.length < FIND_LIMIT) hits.push(n.id)
    await patch($, cur => {
      const ids = new Set(cur.nodes.map(n => n.id))
      return { expanded: cur.expanded.filter(id => ids.has(id)) }
    })
    const after = await get($)
    const touchTone = actions.find(a => !['commit', 'push', 'add'].includes(a.verb))?.tone ?? 'orange'
    // Ramzi's patch: every changed path takes the tone whether or not its folder is listed; the tree lights its collapsed folders rather than opening them.
    if (settings.showWrites) for (const id of hits) tones[id] = touchTone
    await noteEdits($, await bashEdits($, { root: t.root, hits, gone: found.gone, before, based, known, had, after, listed: [...listed.keys()], ignored }))
  }
  if (settings.showReads) {
    const found: string[] = []
    for (const r of reads) {
      if (found.length >= READ_REVEAL_LIMIT) break
      if (r !== t.root && inside(t.root, r) && !underAny(r, ignored, t.root) && !isIgnored(t.root, r) && (await exists($, r))) found.push(r)
    }
    // Ramzi's patch: a read lights its file without listing or opening the folders above it.
    for (const r of found) if (!tones[r]) tones[r] = 'purple'
  }
  if (settings.showWrites && actions.length) {
    const final = await get($)
    const committed = actions.some(a => a.verb === 'commit')
    if ((committed || actions.some(a => a.verb === 'add')) && final.top) {
      const paths = (await gitPaths($, final.root, final.prefix, committed)).filter(x => !underAny(x, ignored, final.root) && !isIgnored(final.root, x)).slice(0, READ_REVEAL_LIMIT)
      // Ramzi's patch: a commit lights its files without listing or opening the folders above them.
      for (const x of paths) tones[x] = 'green'
    }
    const pushLike = actions.find(a => ['push', 'pull', 'fetch', 'checkout', 'switch', 'branch', 'merge', 'rebase', 'tag'].includes(a.verb) || a.kind.startsWith('gh '))
    if (pushLike) tones[BRANCH_ROW] = pushLike.tone
    else if (committed) tones[BRANCH_ROW] = 'green'
  }
  await flash($, tones)
}

export function scheduleScan($: EngineInterface, job: Job): void {
  scanJobs.push(job)
  if (scanning) return
  scanning = (async () => {
    while (scanJobs.length) {
      const jobs = scanJobs
      scanJobs = []
      try {
        await afterBash($, jobs)
      } finally {
        const marks = jobs.map(j => j.since.mark).filter(Boolean)
        if (marks.length) await $.process.run(['rm', '-f', ...marks], { timeoutMs: 3_000 }).catch(() => undefined)
      }
    }
  })().finally(() => {
    scanning = null
  })
}

export function dropPreviews(paths: string[]): void {
  const changed = new Set(paths.map(posix))
  if (previewing.previewed && changed.has(previewing.previewed.path)) previewing.previewed = null
  if (previewing.peeked && changed.has(previewing.peeked.path)) previewing.peeked = null
}

export async function touched($: EngineInterface, paths: string[], tone: string, show: boolean, edit?: Edit): Promise<void> {
  if (tone !== 'purple') dropPreviews(paths)
  if (tone !== 'purple') markStale($, paths)
  if (tone !== 'purple') staleGrep($)
  if (await followCwd($)) return
  const t = await get($)
  if (!t.root) return
  const within = paths.map(posix).filter(p => inside(t.root, p) && !isIgnored(t.root, p)).slice(0, SEARCH_REVEAL_LIMIT)
  if (within.length === 0) return
  if (tone !== 'purple') {
    tree.searchIndex = null
    await staleSizes($, within)
    // Ramzi's patch: list again only the nearest folder already listed, so a new file shows where the person can see it; never list or open a folder for Claude.
    await loadDirs($, [...new Set(within.map(p => nearestListed(t, p)))].filter(d => inside(t.root, d)))
    await refreshGit($)
  }
  if (edit) await noteEdits($, Object.fromEntries(within.map(p => [p, edit])))
  if (!show) return
  const tones: Record<string, string> = {}
  for (const p of within) tones[p] = tone
  await flash($, tones)
}

export async function reveal($: EngineInterface, paths: string[]): Promise<void> {
  if (await followCwd($)) return
  await revealPaths($, paths)
  const to = paths[paths.length - 1]
  if (to) anchorAt(to)
  // Ramzi's patch: the person asked for these paths, so their folders open and stay open; auto-collapse is left with nothing to close.
  await patch($, cur => {
    const open = new Set(cur.expanded)
    for (const p of paths) for (const a of ancestorsOf(p, cur.root)) open.add(a)
    return { expanded: [...open], ...(to ? { cursor: to, selected: to } : {}), scroll: null }
  })
}

// Ramzi's patch: the closest folder at or above a path whose listing the tree already holds, the root at the least.
function nearestListed(t: FileTree, path: string): string {
  const listed = new Set(t.nodes.filter(n => n.kind === 'dir' && n.loaded).map(n => n.id))
  return [path, dirname(path), ...ancestorsOf(dirname(path), t.root)].find(d => listed.has(d)) ?? t.root
}

type Scan = { root: string; hits: string[]; gone: string[]; before: Record<string, Change>; based: boolean; known: Map<string, string>; had: Set<string>; after: FileTree; listed: string[]; ignored: Set<string> }

// Ramzi's patch: sort what a shell command changed into created, modified and deleted files; git says which are new or gone when the tree had its status before, and the listings say so outside a repo.
async function bashEdits($: EngineInterface, s: Scan): Promise<Record<string, Edit>> {
  const out: Record<string, Edit> = {}
  const dirty = vcs.dirty.root === s.root ? vcs.dirty.files : {}
  const kinds = await Promise.all(s.hits.map(async x => s.known.get(x) ?? (await $.fs.stat(x).then(st => st.kind, () => ''))))
  const tracked = s.based && Boolean(s.after.top)
  for (const [i, x] of s.hits.entries()) {
    if (kinds[i] === 'dir') continue
    const fresh = (tracked && dirty[x] === 'new' && s.before[x] !== 'new') || (!s.known.has(x) && s.had.has(dirname(x)))
    out[x] = fresh ? 'A' : 'M'
  }
  const gone = new Set(s.gone)
  if (tracked) for (const [p, c] of Object.entries(dirty)) if (c === 'del' && s.before[p] !== 'del') gone.add(p)
  const now = new Set(s.after.nodes.map(n => n.id))
  const relisted = new Set(s.listed)
  for (const [id, kind] of s.known) if (kind !== 'dir' && relisted.has(dirname(id)) && !now.has(id)) gone.add(id)
  for (const p of gone) if (inside(s.root, p) && p !== s.root && !underAny(p, s.ignored, s.root) && !isIgnored(s.root, p)) out[p] = 'D'
  return out
}

// Ramzi's patch: what Claude wrote, created or deleted this session stays dotted until the session ends or the person clears it. A file created then deleted leaves no trace; one deleted then written again reads as modified.
export async function noteEdits($: EngineInterface, found: Record<string, Edit>): Promise<void> {
  if (!settings.showWrites || Object.keys(found).length === 0) return
  await patch($, cur => {
    const edits = { ...cur.edits }
    for (const [id, kind] of Object.entries(found)) {
      const was = edits[id]
      if (was === 'A' && kind === 'D') Reflect.deleteProperty(edits, id)
      else edits[id] = was === 'A' && kind === 'M' ? 'A' : was === 'D' && kind !== 'D' ? 'M' : kind
    }
    return { edits }
  })
}

// Ramzi's patch: the person's way to wipe the dots once they have looked.
export async function clearEdits($: EngineInterface): Promise<void> {
  await patch($, () => ({ edits: {} }))
}

export function armCollapse($: EngineInterface): void {
  if (!flashing.autoOpened.size) return
  const next = Math.min(...flashing.autoOpened.values())
  if (flashing.collapseTimer && flashing.collapseAt <= next) return
  flashing.collapseTimer?.cancel()
  flashing.collapseAt = next
  void $.clock.now().then(now => {
    flashing.collapseTimer = $.clock.after(Math.max(1, next - now + 50), () => {
      flashing.collapseTimer = null
      flashing.collapseAt = 0
      void autoCollapse($)
    })
  })
}

export function clearAutoCollapse(): void {
  flashing.autoOpened.clear()
  flashing.collapseTimer?.cancel()
  flashing.collapseTimer = null
  flashing.collapseAt = 0
}

export function claimMarks(cursor: string): void {
  for (const d of [...flashing.autoOpened.keys()]) if (cursor === d || inside(d, cursor)) flashing.autoOpened.delete(d)
}

export function autoCollapseOn(): boolean {
  return settings.autoCollapseDefault
}

async function autoCollapse($: EngineInterface): Promise<void> {
  const now = await $.clock.now()
  if (!autoCollapseOn()) return
  const shut: string[] = []
  for (const [dir, until] of [...flashing.autoOpened]) {
    if (until > now) continue
    flashing.autoOpened.delete(dir)
    shut.push(dir)
  }
  armCollapse($)
  if (!shut.length) return
  const gone = new Set(shut)
  await patch($, cur => {
    const keep = cur.expanded.filter(d => !gone.has(d))
    const hidden = cur.cursor && shut.some(d => inside(d, cur.cursor) && cur.cursor !== d)
    const top = shut.filter(d => !shut.some(o => o !== d && inside(o, d)))
    const to = hidden ? (top.find(d => inside(d, cur.cursor)) ?? cur.cursor) : cur.cursor
    return { expanded: keep, cursor: to, selected: hidden ? to : cur.selected }
  })
}
