import type { AheadBehind, Ci, FileStat, Kind, Pr, PrState, Review } from '../types'

// The one code path both tabs read git and GitHub through (Mods-8): finding the repos under home,
// reading a repo's branches and commits, ahead/behind against the default branch, the PRs from `gh`,
// and matching a branch to its PR. It reads and fetches; nothing here checks out, rebases, pushes or
// deletes. It never touches `$`: the hooks hand it an Io over $.process and $.fs, and
// scripts/real-data.mts hands it one over Node's, so the check against real repos runs this same code.

export type Ran = { exitCode: number; stdout: string; stderr: string }
export type Io = {
  run: (argv: string[], cwd: string, timeoutMs?: number) => Promise<Ran>
  list: (dir: string) => Promise<{ name: string; kind: 'file' | 'dir' | 'other' }[]>
  // Last modification in ms, 0 when the path is missing.
  mtime: (path: string) => Promise<number>
}

// Ramzi's own branches are `<repo>-ramzi-<n>`, and the view branch each repo's dev stack runs from
// ends in `-view` (`dc-view`).
export const OWNER = 'ramzi'
const MINE = new RegExp(`-${OWNER}-\\d+$`)
const VIEW = /(?:^|-)view$/
export function kindOf(branch: string, base: string): Kind {
  if (branch === base) return 'main'
  if (MINE.test(branch)) return 'mine'
  if (VIEW.test(branch)) return 'view'
  return 'other'
}

async function out(io: Io, cwd: string, args: string[], timeoutMs = 15_000): Promise<string> {
  try {
    const r = await io.run(['git', ...args], cwd, timeoutMs)
    return r.exitCode === 0 ? r.stdout : ''
  } catch {
    return ''
  }
}

const base = (p: string) => p.replace(/\/+$/, '').split('/').pop() ?? p
const parent = (p: string) => p.replace(/\/+$/, '').replace(/\/[^/]*$/, '') || '/'

// ---- The repos under home ----

// A working copy: the main clone or one of its worktrees, with its checked-out branch.
export type Copy = { path: string; branch: string; touched: number }
// A repo, its id the git common dir every one of its working copies shares.
export type Repo = { id: string; name: string; root: string; slug: string; copies: Copy[] }

// Folders never walked: what tools install or build, never a repo of Ramzi's own.
const SKIP = new Set(['node_modules', 'vendor', 'venv', '__pycache__', 'dist', 'build', 'target', 'Library', 'AppData', 'snap', 'go'])
const MAX_DEPTH = 4
const MAX_DIRS = 4000

// Every folder under home holding a `.git` (a folder, or a worktree's file), down to MAX_DEPTH, past
// dot folders and SKIP; a working copy is not walked into.
export async function findCopies(io: Io, home: string): Promise<string[]> {
  const found: string[] = []
  let seen = 0
  const walk = async (dir: string, depth: number) => {
    if (seen++ > MAX_DIRS) return
    const entries = await io.list(dir).catch(() => [])
    if (entries.some(e => e.name === '.git')) {
      found.push(dir)
      if (depth > 0) return
    }
    if (depth >= MAX_DEPTH) return
    for (const e of entries) if (e.kind === 'dir' && !e.name.startsWith('.') && !SKIP.has(e.name)) await walk(`${dir}/${e.name}`, depth + 1)
  }
  await walk(home.replace(/\/+$/, ''), 0)
  return found
}

// A GitHub remote's owner/repo, '' for any other remote.
const GITHUB_REMOTE = /^(?:(?:https?|ssh|git|git\+ssh):\/\/(?:[^@/]+@)?(?:www\.)?github\.com(?::\d+)?\/|(?:[^@/:]+@)?github\.com:\/?)([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i
export function slugOf(remote: string): string {
  const m = GITHUB_REMOTE.exec(remote.trim())
  return m?.[1] && m[2] ? `${m[1]}/${m[2]}` : ''
}

// The repos under home, each with its working copies, the most recently touched (its HEAD's reflog or
// its index changed last) first.
export async function findRepos(io: Io, home: string): Promise<Repo[]> {
  const repos = new Map<string, Repo>()
  for (const path of await findCopies(io, home)) {
    const [common = '', gitDir = '', top = ''] = (await out(io, path, ['rev-parse', '--path-format=absolute', '--git-common-dir', '--git-dir', '--show-toplevel'])).split('\n').map(s => s.trim())
    if (!common || !top) continue
    const branch = (await out(io, path, ['symbolic-ref', '-q', '--short', 'HEAD'])).trim() || 'HEAD'
    const touched = Math.max(await io.mtime(`${gitDir}/logs/HEAD`), await io.mtime(`${gitDir}/index`))
    let repo = repos.get(common)
    if (!repo) {
      const root = base(common) === '.git' ? parent(common) : common.replace(/\.git$/, '')
      repo = { id: common, name: base(root), root, slug: '', copies: [] }
      repos.set(common, repo)
    }
    if (!repo.copies.some(c => c.path === top)) repo.copies.push({ path: top, branch, touched })
  }
  for (const repo of repos.values()) {
    repo.copies.sort((a, b) => b.touched - a.touched)
    repo.slug = slugOf(await out(io, repo.copies[0]?.path ?? repo.root, ['config', '--get', 'remote.origin.url']))
    // A clone in a folder named for something else (console_4's in src) goes by its GitHub name.
    if (repo.slug) repo.name = repo.slug.split('/')[1] ?? repo.name
  }
  return [...repos.values()].sort((a, b) => (b.copies[0]?.touched ?? 0) - (a.copies[0]?.touched ?? 0))
}

// The working copy a path lies in: the longest copy path it starts with.
export function copyOfPath(repos: readonly Repo[], path: string): { repo: Repo; copy: Copy } | null {
  let best: { repo: Repo; copy: Copy } | null = null
  for (const repo of repos)
    for (const copy of repo.copies)
      if ((path === copy.path || path.startsWith(`${copy.path}/`)) && (!best || copy.path.length > best.copy.path.length)) best = { repo, copy }
  return best
}

// ---- One repo's branches ----

// The default branch as origin names it (`master`) and the ref to compare with (`origin/master`);
// a repo with no origin compares with its own main or master.
export async function defaultBranch(io: Io, cwd: string): Promise<{ base: string; ref: string }> {
  const head = (await out(io, cwd, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'])).trim()
  if (head.startsWith('origin/')) return { base: head.slice(7), ref: head }
  for (const ref of ['origin/main', 'origin/master', 'main', 'master'])
    if ((await out(io, cwd, ['rev-parse', '--verify', '-q', ref])).trim()) return { base: ref.replace(/^origin\//, ''), ref }
  return { base: 'main', ref: 'HEAD' }
}

// A branch and where it points, here and on origin.
export type Ref = { name: string; local: string; remote: string; time: number }
export function parseRefs(text: string): Ref[] {
  const refs = new Map<string, Ref>()
  for (const line of text.split('\n')) {
    const [full = '', hash = '', time = '0'] = line.split('\t')
    const local = full.startsWith('refs/heads/')
    if (!local && !full.startsWith('refs/remotes/origin/')) continue
    const name = full.slice(local ? 11 : 20)
    if (!name || name === 'HEAD') continue
    const ref = refs.get(name) ?? { name, local: '', remote: '', time: 0 }
    if (local) ref.local = hash
    else ref.remote = hash
    ref.time = Math.max(ref.time, Number(time) * 1000 || 0)
    refs.set(name, ref)
  }
  return [...refs.values()]
}
export async function readRefs(io: Io, cwd: string): Promise<Ref[]> {
  return parseRefs(await out(io, cwd, ['for-each-ref', '--format=%(refname)%09%(objectname)%09%(committerdate:unix)', 'refs/heads', 'refs/remotes/origin']))
}

export type Commit = {
  hash: string
  parents: string[]
  author: string
  email: string
  coAuthors: string[]
  time: number
  subject: string
  body: string
  files: FileStat[]
}

// The record git log writes for each commit, its numstat after it.
export const LOG_FORMAT = '--format=%x1e%H%x1f%P%x1f%an%x1f%ae%x1f%ct%x1f%B%x1f'
const MAX_FILES = 40
export function parseLog(text: string): Commit[] {
  const commits: Commit[] = []
  for (const rec of text.split('\x1e')) {
    const parts = rec.split('\x1f')
    if (parts.length < 7) continue
    const [hash = '', parents = '', author = '', email = '', time = '0', message = '', stat = ''] = parts
    const lines = message.replace(/\r/g, '').trim().split('\n')
    const subject = lines[0] ?? ''
    const body = lines.slice(1).join('\n').trim()
    const coAuthors = [...message.matchAll(/^Co-Authored-By:\s*(.+?)\s*(?:<[^>]*>)?\s*$/gim)].map(m => m[1] ?? '').filter(Boolean)
    const files: FileStat[] = []
    for (const line of stat.split('\n')) {
      const m = /^(-|\d+)\t(-|\d+)\t(.+)$/.exec(line.trim())
      if (m && files.length < MAX_FILES) files.push({ path: m[3] ?? '', add: m[1] === '-' ? 0 : Number(m[1]), del: m[2] === '-' ? 0 : Number(m[2]) })
    }
    commits.push({ hash: hash.trim(), parents: parents.trim() ? parents.trim().split(' ') : [], author, email, coAuthors, time: Number(time) * 1000 || 0, subject, body, files })
  }
  return commits
}
export async function readLog(io: Io, cwd: string, args: string[]): Promise<Commit[]> {
  return parseLog(await out(io, cwd, ['log', '--no-color', '--numstat', LOG_FORMAT, ...args], 30_000))
}

// How far `tip` is ahead of and behind `against`: the headline, every lane and every PR row ask here.
export async function aheadBehind(io: Io, cwd: string, against: string, tip: string): Promise<AheadBehind | null> {
  const [behind, ahead] = (await out(io, cwd, ['rev-list', '--left-right', '--count', `${against}...${tip}`])).trim().split(/\s+/).map(Number)
  return Number.isFinite(behind) && Number.isFinite(ahead) ? { ahead: ahead ?? 0, behind: behind ?? 0 } : null
}

export async function mergeBase(io: Io, cwd: string, a: string, b: string): Promise<string> {
  return (await out(io, cwd, ['merge-base', a, b])).trim()
}

// `git fetch` for the refresh button: the one write, to origin's refs here only.
export async function fetchOrigin(io: Io, cwd: string): Promise<string> {
  try {
    const r = await io.run(['git', 'fetch', '--prune', '--quiet', 'origin'], cwd, 120_000)
    return r.exitCode === 0 ? '' : r.stderr.trim().split('\n').pop() || `git fetch exited ${r.exitCode}`
  } catch (err) {
    return err instanceof Error ? err.message : String(err)
  }
}

// One commit's patch against its first parent, for the Commit tab's diff.
export async function readPatch(io: Io, cwd: string, hash: string): Promise<string> {
  return out(io, cwd, ['show', '--no-color', '--format=', '--diff-merges=first-parent', hash], 30_000)
}

// The Commit tab's diff files, cut short of what one drawing holds.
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

// ---- PRs ----

// Ramzi's patch: GitHub keeps CHANGES_REQUESTED until the reviewer reviews again, even once the author
// has asked them to (a review request is pending), so that case reads as its own state, 're-review':
// the reviewer's move, not the author's.
export function reviewOf(decision: unknown, draft: unknown, requested = 0): Review {
  if (draft === true) return 'draft'
  if (decision === 'APPROVED') return 'approved'
  if (decision === 'CHANGES_REQUESTED') return requested > 0 ? 're-review' : 'changes asked'
  return 'waiting'
}
// How many reviews a PR has pending: the GraphQL count, or gh pr list's array.
const requestsOf = (v: unknown): number => (Array.isArray(v) ? v.length : Number(obj(v).totalCount ?? 0))
export function ciOf(state: unknown): Ci {
  if (state === 'SUCCESS') return 'passing'
  if (state === 'FAILURE' || state === 'ERROR') return 'failing'
  if (state === 'PENDING' || state === 'EXPECTED') return 'running'
  return 'none'
}
const ms = (s: unknown) => (typeof s === 'string' ? Date.parse(s) || 0 : 0)
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})

// Every open PR authored by the person signed in to gh, across every repo they can see: GitHub's PR
// search (what `gh search prs --author @me --state open` asks), in one GraphQL call so the review
// state, CI and branch come with it.
export const MY_PRS_QUERY = `query { search(query: "is:pr is:open author:@me archived:false", type: ISSUE, first: 100) { nodes { ... on PullRequest { number title url state createdAt updatedAt isDraft headRefName baseRefName reviewDecision reviewRequests(first: 1) { totalCount } repository { nameWithOwner name } commits(last: 1) { totalCount nodes { commit { statusCheckRollup { state } } } } } } } }`
export function parseMyPrs(text: string): Pr[] {
  const nodes = obj(obj(obj(JSON.parse(text)).data).search).nodes
  if (!Array.isArray(nodes)) return []
  return nodes.map(obj).filter(n => typeof n.number === 'number').map(n => {
    const repo = obj(n.repository)
    const commits = obj(n.commits)
    const last = obj(obj((commits.nodes as unknown[] | undefined)?.[0]).commit)
    return {
      slug: String(repo.nameWithOwner ?? ''),
      repo: String(repo.name ?? ''),
      number: Number(n.number),
      title: String(n.title ?? ''),
      url: String(n.url ?? ''),
      head: String(n.headRefName ?? ''),
      base: String(n.baseRefName ?? ''),
      state: (n.state as PrState) ?? 'OPEN',
      review: reviewOf(n.reviewDecision, n.isDraft, requestsOf(n.reviewRequests)),
      ci: ciOf(obj(last.statusCheckRollup).state),
      created: ms(n.createdAt),
      updated: ms(n.updatedAt),
      commits: Number(commits.totalCount ?? 0),
    }
  })
}
export async function fetchMyPrs(io: Io, cwd: string): Promise<Pr[] | string> {
  try {
    const r = await io.run(['gh', 'api', 'graphql', '-f', `query=${MY_PRS_QUERY}`], cwd, 30_000)
    if (r.exitCode !== 0) return r.stderr.trim().split('\n')[0] || `gh exited ${r.exitCode}`
    return parseMyPrs(r.stdout)
  } catch (err) {
    return `gh: ${err instanceof Error ? err.message : String(err)}`
  }
}

// Every PR of one repo, any author and state, for the badges on the graph's branch tips.
export function parseRepoPrs(text: string, slug: string): Pr[] {
  const rows = JSON.parse(text) as unknown
  if (!Array.isArray(rows)) return []
  return rows.map(obj).map(n => ({
    slug,
    repo: slug.split('/')[1] ?? slug,
    number: Number(n.number),
    title: String(n.title ?? ''),
    url: String(n.url ?? ''),
    head: String(n.headRefName ?? ''),
    base: String(n.baseRefName ?? ''),
    state: (n.state as PrState) ?? 'OPEN',
    review: reviewOf(n.reviewDecision, n.isDraft, requestsOf(n.reviewRequests)),
    ci: 'none' as Ci,
    created: ms(n.createdAt),
    updated: ms(n.updatedAt),
    commits: 0,
  }))
}
export async function fetchRepoPrs(io: Io, cwd: string, slug: string): Promise<Pr[]> {
  if (!slug) return []
  try {
    const r = await io.run(['gh', 'pr', 'list', '-R', slug, '--state', 'all', '--limit', '100', '--json', 'number,title,url,state,headRefName,baseRefName,isDraft,reviewDecision,reviewRequests,createdAt,updatedAt'], cwd, 30_000)
    return r.exitCode === 0 ? parseRepoPrs(r.stdout, slug) : []
  } catch {
    return []
  }
}

// The PR a branch belongs to: the open one if there is one, else the newest. The graph's tip badges and
// the PRs tab's jump to a lane both match through here.
const RANK: Record<PrState, number> = { OPEN: 0, MERGED: 1, CLOSED: 2 }
export function prFor(prs: readonly Pr[], slug: string, branch: string): Pr | undefined {
  return prs.filter(p => p.slug === slug && p.head === branch).sort((a, b) => RANK[a.state] - RANK[b.state] || b.updated - a.updated)[0]
}

export const commitUrl = (slug: string, hash: string) => `https://github.com/${slug}/commit/${hash}`
export const compareUrl = (slug: string, against: string, hash: string) => `https://github.com/${slug}/compare/${against}...${hash}`
export const branchUrl = (slug: string, branch: string) => `https://github.com/${slug}/tree/${branch.split('/').map(encodeURIComponent).join('/')}`
export const repoUrl = (slug: string) => `https://github.com/${slug}`
