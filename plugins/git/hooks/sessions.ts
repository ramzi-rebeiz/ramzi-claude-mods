// Ramzi's patch: which Claude session opened each PR, read from the sessions' own transcripts on this
// host (<config>/projects), so a PR card can say what project it belongs to. No model, no tokens.
//
// Claude Code writes a record when a session's `gh pr create` opens a PR:
//   {"sessionId": "...", "timestamp": "...", "toolUseResult": {"gitOperation": {"pr": {"url": ..., "action": "created"}}}}
// A fork's transcript copies its parent's records, so one PR can show up in several files; the
// earliest record names the session that made it. Its name is the one Ramzi gave it
// (<project>/<id>/custom-title.json, or a customTitle record) or else the app's own (aiTitle).
import type { Io } from './git'

type Made = { url: string; sid: string; at: string }
const PR_URL = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+/g

// The PR-creation records among grep's whole lines, the earliest per PR.
export function parseCreated(text: string): Map<string, { sid: string; at: string }> {
  const out = new Map<string, { sid: string; at: string }>()
  for (const line of text.split('\n')) {
    if (!line.includes('"action":"created"')) continue
    let r: unknown
    try {
      r = JSON.parse(line)
    } catch {
      continue
    }
    const o = r as { sessionId?: unknown; timestamp?: unknown; toolUseResult?: { stdout?: unknown; gitOperation?: { pr?: { url?: unknown; action?: unknown } } } }
    const pr = o.toolUseResult?.gitOperation?.pr
    if (!pr || pr.action !== 'created' || typeof pr.url !== 'string' || typeof o.sessionId !== 'string') continue
    // One command can open several PRs (two `gh pr create` in one Bash call), and the record names only
    // the last; every PR link the command printed is one it opened (docker-containers #168).
    const printed = typeof o.toolUseResult?.stdout === 'string' ? o.toolUseResult.stdout.match(PR_URL) ?? [] : []
    for (const url of new Set([pr.url, ...printed])) {
      const made: Made = { url, sid: o.sessionId, at: typeof o.timestamp === 'string' ? o.timestamp : '' }
      const had = out.get(made.url)
      if (!had || (made.at && (!had.at || made.at < had.at))) out.set(made.url, { sid: made.sid, at: made.at })
    }
  }
  return out
}

// The name as the sidebar shows it, less its environment prefix ("SSH - ", "Remote - ", "R/S - "), named
// one by one so a title that merely has a dash in it keeps its words.
export const sessionName = (title: string) => title.replace(/^(?:SSH|R\/S|Remote|Local|Cloud)\s*-\s*/i, '').trim()

// The last customTitle, else the last aiTitle, among grep's matches in a transcript.
export function titleIn(text: string): string {
  let custom = ''
  let ai = ''
  for (const m of text.matchAll(/"(customTitle|aiTitle)":("(?:[^"\\]|\\.)*")/g)) {
    let v = ''
    try {
      v = JSON.parse(m[2] ?? '""') as string
    } catch {
      continue
    }
    if (m[1] === 'customTitle') custom = v
    else ai = v
  }
  return custom || ai
}

async function titleOf(io: Io, projects: string, dirs: readonly string[], sid: string): Promise<string> {
  for (const dir of dirs) {
    const base = `${projects}/${dir}`
    const named = `${base}/${sid}/custom-title.json`
    if ((await io.mtime(named)) > 0) {
      const r = await io.run(['cat', named], base, 5_000)
      const t = titleIn(r.stdout)
      if (t) return t
    }
    const main = `${base}/${sid}.jsonl`
    if ((await io.mtime(main)) > 0) {
      const r = await io.run(['grep', '-oE', '"(customTitle|aiTitle)":"([^"\\\\]|\\\\.)*"', main], base, 10_000)
      return titleIn(r.stdout)
    }
  }
  return ''
}

// PR url → the name of the session that opened it, for every PR a transcript here records.
// The session that first worked in a branch's worktree (~/worktrees/<branch>/, RR-Claude-40's place
// for it): the earliest record of any tool call naming that path. The fallback for a PR whose
// opening no transcript here records (dev-standards #39, opened from a session whose record of it
// is gone). The slashes keep `mods-ramzi-18` from matching `ds-ramzi-18`.
export function parseFirstWorker(text: string, branch: string): { sid: string; at: string } | null {
  const path = `/worktrees/${branch}/`
  let first: { sid: string; at: string } | null = null
  for (const line of text.split('\n')) {
    if (!line.includes(path)) continue
    let r: { sessionId?: unknown; timestamp?: unknown }
    try {
      r = JSON.parse(line) as typeof r
    } catch {
      continue
    }
    if (typeof r.sessionId !== 'string' || typeof r.timestamp !== 'string') continue
    if (!first || r.timestamp < first.at) first = { sid: r.sessionId, at: r.timestamp }
  }
  return first
}

// PR url → the name of the session that opened it: the one whose record says it opened it, else
// (for a PR in `branches`) the one that first worked in its branch's worktree.
export async function prSessions(io: Io, projects: string, branches: readonly { url: string; head: string }[] = []): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const r = await io.run(['grep', '-rhF', '--include=*.jsonl', '"action":"created"', projects], projects, 20_000)
  if (r.exitCode > 1) return out
  const made = parseCreated(r.stdout)
  for (const b of branches) {
    if (made.has(b.url) || !/^[\w.-]+$/.test(b.head)) continue
    const w = await io.run(['grep', '-rhF', '--include=*.jsonl', `/worktrees/${b.head}/`, projects], projects, 20_000)
    const first = w.exitCode === 0 ? parseFirstWorker(w.stdout, b.head) : null
    if (first) made.set(b.url, first)
  }
  if (!made.size) return out
  const dirs = (await io.list(projects)).filter(e => e.kind === 'dir').map(e => e.name)
  const names = new Map<string, string>()
  for (const [url, m] of made) {
    if (!names.has(m.sid)) names.set(m.sid, sessionName(await titleOf(io, projects, dirs, m.sid)))
    const name = names.get(m.sid)
    if (name) out.set(url, name)
  }
  return out
}
