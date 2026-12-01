// What the Git pane reads and when: the repos under home, the Graph tab's graph and the PRs tab's rows,
// each written to $.state (state.ts) so the pane redraws. Both tabs reach git and GitHub through
// git.ts alone (Mods-8); this module hands it an Io over $.process and $.fs. It reads, and `git fetch`
// on the refresh button; it never checks out, rebases, pushes or deletes.
import type { EngineInterface } from 'claude-code'
import type { PrRow, RepoChoice, ViewAt } from '../types'
import { aheadBehind, copyOfPath, fetchMyPrs, fetchOrigin, fetchRepoPrs, findRepos, type Io, readPatch, type Repo } from './git'
import { readGraph } from './graph'
import { get, run, set } from './state'

// Every read leaves git's credential prompt off: a fetch that would ask fails at once instead of waiting
// out its timeout.
const QUIET = { GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' }
export function ioOf($: EngineInterface): Io {
  return {
    run: (argv, cwd, timeoutMs = 30_000) => $.process.run(argv, { cwd, timeoutMs, env: QUIET }),
    list: async dir => (await $.fs.list(dir)).map(e => ({ name: e.name, kind: e.kind })),
    mtime: path => $.fs.stat(path).then(s => s.mtimeMs, () => 0),
  }
}

async function note($: EngineInterface, text: string) {
  if ((await get($, 'note')) !== text) await set($, 'note', text)
}

// ---- The repos ----

let scanning: Promise<void> | null = null
let scannedAt = 0
// Every repo under home and its working copies, for the picker and for following edits. One scan at a
// time; a call during a scan waits for it.
export function loadRepos($: EngineInterface): Promise<void> {
  scanning ??= (async () => {
    try {
      const repos = await findRepos(ioOf($), run.home)
      run.repos = repos
      scannedAt = await $.clock.now()
      const choices: RepoChoice[] = repos.map(r => ({ id: r.id, name: r.name, slug: r.slug, copies: r.copies.map(c => ({ path: c.path, branch: c.branch })) }))
      await set($, 'repos', choices)
    } finally {
      scanning = null
    }
  })()
  return scanning
}
// A path edited outside every known working copy (a worktree made since the scan) asks for a new scan,
// at most this often.
const RESCAN_MS = 30_000
export async function rescanFor($: EngineInterface, path: string): Promise<void> {
  if (copyOfPath(run.repos, path) || (await $.clock.now()) - scannedAt < RESCAN_MS) return
  await loadRepos($)
}

// ---- What the Graph tab shows ----

const isView = (v: ViewAt | null): v is ViewAt => Boolean(v && run.repos.some(r => r.id === v.repo && r.copies.some(c => c.path === v.copy)))
// The working copy the Graph tab shows: the one picked or followed; else the one the session started in;
// else the repo touched last.
export async function currentView($: EngineInterface): Promise<{ repo: Repo; copy: Repo['copies'][number] } | null> {
  const v = await get($, 'view')
  if (isView(v)) {
    const repo = run.repos.find(r => r.id === v.repo)!
    return { repo, copy: repo.copies.find(c => c.path === v.copy)! }
  }
  const here = copyOfPath(run.repos, run.cwd)
  if (here) return here
  const first = run.repos[0]
  return first?.copies[0] ? { repo: first, copy: first.copies[0] } : null
}

export async function setView($: EngineInterface, at: ViewAt | null): Promise<void> {
  const cur = await get($, 'view')
  if (cur?.repo === at?.repo && cur?.copy === at?.copy) return
  await set($, 'view', at)
  await set($, 'diff', null)
}

// An edit landed in a working copy: it is the one most recently edited, and the graph follows it while
// the follow toggle is on, even after another repo was picked by hand.
export async function noteEdit($: EngineInterface, path: string): Promise<boolean> {
  await rescanFor($, path)
  const hit = copyOfPath(run.repos, path)
  if (!hit) return false
  run.edited = { repo: hit.repo.id, copy: hit.copy.path }
  if (!(await get($, 'follow'))) return false
  const cur = await get($, 'view')
  if (cur?.repo === run.edited.repo && cur.copy === run.edited.copy) return false
  await setView($, run.edited)
  return true
}

let graphBusy = false
let graphAgain = false
// Reads the shown working copy's graph. `fresh` asks GitHub again for the repo's PRs (the tip badges);
// otherwise they are the ones read last for that repo. A call during a read runs once more after it.
export async function loadGraph($: EngineInterface, fresh = false): Promise<void> {
  if (graphBusy) {
    graphAgain = true
    return
  }
  graphBusy = true
  try {
    do {
      graphAgain = false
      if (!run.repos.length) await loadRepos($)
      const at = await currentView($)
      if (!at) {
        await set($, 'graph', null)
        const now = await $.clock.now()
        await set($, 'graphAt', now)
        break
      }
      const io = ioOf($)
      const branch = (await io.run(['git', 'symbolic-ref', '-q', '--short', 'HEAD'], at.copy.path, 10_000).catch(() => ({ stdout: '' }))).stdout.trim() || 'HEAD'
      at.copy.branch = branch
      let prs = run.repoPrs.get(at.repo.slug)
      if (at.repo.slug && (!prs || fresh)) {
        prs = await fetchRepoPrs(io, at.copy.path, at.repo.slug)
        run.repoPrs.set(at.repo.slug, prs)
      }
      const graph = await readGraph(io, { repo: at.repo.name, slug: at.repo.slug, copy: at.copy.path, branch, prs: prs ?? [], showAll: await get($, 'showAll'), showDone: await get($, 'showDone') })
      await set($, 'graph', graph)
      const now = await $.clock.now()
      await set($, 'graphAt', now)
    } while (graphAgain)
  } finally {
    graphBusy = false
  }
}

// ---- What the PRs tab shows ----

let prsBusy = false
// Every open PR of Ramzi's from GitHub, each with how far its branch is ahead of and behind its base,
// counted in the clone here when there is one (as fetched last), else GitHub's commit count alone.
export async function loadPrs($: EngineInterface): Promise<void> {
  if (prsBusy) return
  prsBusy = true
  try {
    if (!run.repos.length) await loadRepos($)
    const io = ioOf($)
    const mine = await fetchMyPrs(io, run.home || run.cwd)
    if (typeof mine === 'string') {
      await note($, `Could not read your PRs from GitHub: ${mine}`)
      return
    }
    const rows: PrRow[] = []
    for (const pr of mine) {
      const local = run.repos.find(r => r.slug.toLowerCase() === pr.slug.toLowerCase())
      const cwd = local?.copies[0]?.path
      const ab = cwd ? await aheadBehind(io, cwd, `origin/${pr.base}`, `origin/${pr.head}`) : null
      rows.push({ ...pr, ahead: ab?.ahead ?? (local ? null : pr.commits), behind: ab?.behind ?? null, cloned: Boolean(local) })
    }
    await set($, 'prs', rows)
    const now = await $.clock.now()
    await set($, 'prsAt', now)
    if ((await get($, 'note')).startsWith('Could not read your PRs')) await note($, '')
  } finally {
    prsBusy = false
  }
}

// ---- The refresh button ----

// `git fetch` first, so ahead and behind are current: on the Graph tab the shown repo, on the PRs tab
// every cloned repo with an open PR of Ramzi's. Then everything is read again.
export async function refresh($: EngineInterface, tab: 'graph' | 'prs'): Promise<void> {
  const io = ioOf($)
  await loadRepos($)
  const where: string[] = []
  if (tab === 'graph') {
    const at = await currentView($)
    if (at) where.push(at.copy.path)
  } else {
    const slugs = new Set((await get($, 'prs')).map(p => p.slug.toLowerCase()))
    for (const r of run.repos) if (slugs.has(r.slug.toLowerCase()) && r.copies[0]) where.push(r.copies[0].path)
  }
  const failed: string[] = []
  for (const [i, cwd] of where.entries()) {
    await note($, `Fetching ${i + 1} of ${where.length}…`)
    const err = await fetchOrigin(io, cwd)
    if (err) failed.push(`${cwd.split('/').pop()}: ${err}`)
  }
  await note($, failed.length ? `git fetch failed: ${failed.join('; ')}` : '')
  await Promise.all([loadGraph($, true), loadPrs($)])
}

// ---- The diff view ----

// A drawing holds 100,000 characters at most (the Code element's limit), so the diff stops short of it.
const DIFF_CAP = 90_000
const DIFF_FILES = 60
export function splitPatch(text: string): { files: { path: string; add: number; del: number; patch: string }[]; cut: boolean } {
  const files: { path: string; add: number; del: number; patch: string }[] = []
  let used = 0
  let cut = false
  const parts = text.split(/^(?=diff --git )/m).filter(p => p.startsWith('diff --git '))
  for (const part of parts) {
    const path = /^diff --git a\/.+? b\/(.+)$/m.exec(part)?.[1] ?? '?'
    const lines = part.split('\n')
    const at = lines.findIndex(l => l.startsWith('@@') || l.startsWith('Binary files'))
    const body = (at === -1 ? '' : lines.slice(at).join('\n')).replace(/\n+$/, '')
    let add = 0
    let del = 0
    for (const l of lines.slice(Math.max(0, at))) {
      if (l.startsWith('+') && !l.startsWith('+++')) add += 1
      else if (l.startsWith('-') && !l.startsWith('---')) del += 1
    }
    if (files.length >= DIFF_FILES || used + body.length > DIFF_CAP) {
      cut = true
      continue
    }
    used += body.length
    files.push({ path, add, del, patch: body })
  }
  return { files, cut }
}

export async function openDiff($: EngineInterface, hash: string): Promise<void> {
  const at = await currentView($)
  const graph = await get($, 'graph')
  if (!at) return
  await note($, 'Reading the diff…')
  const { files, cut } = splitPatch(await readPatch(ioOf($), at.copy.path, hash))
  const subject = graph?.rows.find(r => r.hash === hash)?.subject ?? ''
  await set($, 'diff', ({ hash, subject, files, cut }))
  await note($, '')
}
