import type { EngineInterface } from 'claude-code'
import { git } from './gitstate'
import { dirname } from './tree'
import { ui } from './state'

// Ramzi's patch: a right-click offers the entry on GitHub. A mod cannot open a browser, and on a remote dev host nothing can be copied, but a Link opens in the person's own browser on every surface.

export type GithubRepo = { owner: string; repo: string }
export type GithubLink = { href: string } | { reason: string }
type Remote = { repo: GithubRepo; ref: string } | { reason: string }

const GITHUB_REMOTE = /^(?:(?:https?|ssh|git|git\+ssh):\/\/(?:[^@/]+@)?(?:www\.)?github\.com(?::\d+)?\/|(?:[^@/:]+@)?github\.com:\/?)([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i
const FINDING = 'Finding the GitHub link…'

const remotes = new Map<string, Promise<Remote>>()

export function githubRepo(remote: string): GithubRepo | null {
  const m = GITHUB_REMOTE.exec(remote.trim())
  return m?.[1] && m[2] ? { owner: m[1], repo: m[2] } : null
}

const encoded = (path: string) => path.split('/').filter(Boolean).map(encodeURIComponent).join('/')

export function githubUrl(repo: GithubRepo, ref: string, rel: string, dir: boolean): string {
  const path = encoded(rel)
  return `https://github.com/${repo.owner}/${repo.repo}/${dir || !path ? 'tree' : 'blob'}/${encoded(ref)}${path ? `/${path}` : ''}`
}

async function out($: EngineInterface, cwd: string, args: string[]): Promise<string> {
  try {
    const run = await git($, cwd, args, 5_000)
    return run.exitCode === 0 ? run.stdout.trim() : ''
  } catch {
    return ''
  }
}

// The branch as origin knows it when it tracks one there, else what origin calls its default, else the commit itself.
async function refOf($: EngineInterface, top: string): Promise<string> {
  const upstream = await out($, top, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'])
  if (upstream.startsWith('origin/')) return upstream.slice('origin/'.length)
  const head = await out($, top, ['symbolic-ref', 'refs/remotes/origin/HEAD'])
  if (head.startsWith('refs/remotes/origin/')) return head.slice('refs/remotes/origin/'.length)
  return out($, top, ['rev-parse', 'HEAD'])
}

async function readRemote($: EngineInterface, top: string): Promise<Remote> {
  const url = await out($, top, ['remote', 'get-url', 'origin'])
  if (!url) return { reason: 'No origin remote' }
  const repo = githubRepo(url)
  if (!repo) return { reason: 'origin is not on GitHub' }
  const ref = await refOf($, top)
  return ref ? { repo, ref } : { reason: 'Nothing committed yet' }
}

function remoteOf($: EngineInterface, top: string): Promise<Remote> {
  let known = remotes.get(top)
  if (!known) {
    known = readRemote($, top)
    remotes.set(top, known)
  }
  return known
}

async function isDir($: EngineInterface, path: string): Promise<boolean> {
  try {
    return (await $.fs.stat(path)).kind === 'dir'
  } catch {
    return false
  }
}

// git answers for a folder that exists outside .git; a deleted entry asks from the nearest folder still there, and its name rides along. The prefix git gives keeps a symlinked root right.
async function placeOf($: EngineInterface, path: string, dir: boolean): Promise<{ top: string; rel: string } | null> {
  const dot = /\/\.git(?:\/|$)/.exec(path)
  let base = dot ? path.slice(0, dot.index) : dir ? path : dirname(path)
  let tail = dot ? path.slice(dot.index + 1) : dir ? '' : path.slice(path.lastIndexOf('/') + 1)
  for (let i = 0; !(await isDir($, base)); i++) {
    const up = dirname(base)
    if (up === base || i >= 64) return null
    const name = base.slice(base.lastIndexOf('/') + 1)
    tail = tail ? `${name}/${tail}` : name
    base = up
  }
  try {
    const run = await git($, base, ['rev-parse', '--show-prefix', '--show-toplevel'], 5_000)
    if (run.exitCode !== 0) return null
    const [prefix = '', top = ''] = run.stdout.split('\n').map(s => s.trim())
    return top ? { top, rel: `${prefix}${tail}`.replace(/\/+$/, '') } : null
  } catch {
    return null
  }
}

export async function githubLink($: EngineInterface, path: string, dir: boolean): Promise<GithubLink> {
  const place = await placeOf($, path, dir)
  if (!place) return { reason: 'Not in a git repo' }
  const remote = await remoteOf($, place.top)
  return 'reason' in remote ? remote : { href: githubUrl(remote.repo, remote.ref, place.rel, dir) }
}

export function closeMenu($: EngineInterface): boolean {
  if (!ui.menu) return false
  ui.menu = null
  ui.menuHeld = false
  void $.ui.invalidate('ui.render')
  return true
}

// id is the row's own id, the one the menu is drawn under; path is the entry it names.
export async function toggleMenu($: EngineInterface, id: string, path: string, dir: boolean): Promise<void> {
  if (ui.menu?.id === id) {
    closeMenu($)
    return
  }
  const mine = { id, href: '', note: FINDING }
  ui.menu = mine
  ui.menuHeld = false
  void $.ui.invalidate('ui.render')
  const link = await githubLink($, path, dir).catch((): GithubLink => ({ reason: 'Could not read git' }))
  if (ui.menu !== mine) return
  ui.menu = 'href' in link ? { id, href: link.href, note: '' } : { id, href: '', note: link.reason }
  void $.ui.invalidate('ui.render')
}
