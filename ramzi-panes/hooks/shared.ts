import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

// The repo list lives in $.state so the engine keeps it across a hot reload;
// the module's own variables (timers, debounces) start over on each reload.
const repos = atom({ plugin: 'ramzi-panes', key: 'repos' } as const, [] as string[])

/** The repo list, discovered on first use and kept for the session; ↻ in a pane rediscovers. */
export async function ensureRepos($: EngineInterface, rediscover = false): Promise<string[]> {
  let roots = await read($, repos)
  if (roots.length === 0 || rediscover) {
    roots = await discoverRepos($)
    await update($, repos, () => roots)
  }
  return roots
}

export function basename(p: string): string {
  const i = p.lastIndexOf('/')
  return i < 0 ? p : p.slice(i + 1)
}

export function dirname(p: string): string {
  const i = p.lastIndexOf('/')
  return i <= 0 ? '/' : p.slice(0, i)
}

/** `~/console/c4/src` reads as `c4/src` and `~/worktrees/x` as `worktrees/x`, so two clones of one repo tell apart. */
export function repoLabel(root: string): string {
  const name = basename(root)
  const parent = basename(dirname(root))
  return name === 'src' || parent === 'worktrees' ? `${parent}/${name}` : name
}

export function cut(text: string, max: number): string {
  const one = text.replace(/\s+/g, ' ').trim()
  return one.length <= max ? one : `${one.slice(0, Math.max(0, max - 1))}…`
}

export function clock(at: number): string {
  const d = new Date(at)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function uniq(list: string[]): string[] {
  return [...new Set(list)]
}

/** Runs git in `cwd`; null on any failure, so a caller never throws over one repo. */
export async function git($: EngineInterface, cwd: string, args: readonly string[]): Promise<string | null> {
  try {
    const ran = await $.process.run(['git', '--no-optional-locks', ...args], { cwd, timeoutMs: 20_000 })
    return ran.exitCode === 0 ? ran.stdout : null
  } catch {
    return null
  }
}

const SKIP_DIRS = new Set(['node_modules', 'venv', '.venv', 'dist', 'build'])

/**
 * Every git checkout the session can see: the session's root and its parent
 * (a cloud container keeps sibling repos there), the home directory, and the
 * dev host's two nests, `~/console/<x>/src` and `~/worktrees/<branch>`.
 * Two levels below each seed is as deep as it looks.
 */
export async function discoverRepos($: EngineInterface): Promise<string[]> {
  const home = (await $.env.get('HOME')) ?? ''
  const root = await $.session.root()
  const seeds = uniq([root, dirname(root), home, `${home}/console`, `${home}/worktrees`].filter(p => p && p !== '/'))
  const found = new Set<string>()
  const isRepo = (p: string) => $.fs.exists(`${p}/.git`)
  const listDirs = async (p: string) => {
    try {
      return (await $.fs.list(p)).filter(e => e.kind === 'dir' && !e.name.startsWith('.') && !SKIP_DIRS.has(e.name))
    } catch {
      return []
    }
  }
  for (const seed of seeds) {
    if (await isRepo(seed)) found.add(seed)
    for (const d of await listDirs(seed)) {
      const p = `${seed}/${d.name}`
      if (found.has(p)) continue
      if (await isRepo(p)) {
        found.add(p)
        continue
      }
      for (const s of await listDirs(p)) {
        const q = `${p}/${s.name}`
        if (await isRepo(q)) found.add(q)
      }
    }
    if (found.size > 40) break
  }
  return [...found].sort()
}

export function touchesGit(command: string): boolean {
  return /\bgit\b/.test(command) || /\bgh\s+pr\s+merge\b/.test(command)
}
