import { atom, read, update } from 'claude-code'
import { claudeDirOf, endPane, findPaths, markPane, mkdirs, servePane, startPane } from './platform'
import type { EngineInterface, Register, SessionMessage } from 'claude-code'

import type { CallRow, ConnectorRow, FileRow, Inventory, SkillRow } from '../types'
import { CONNECTOR_NAMES, connectorName as nameOf, splitTool } from './connectors'
import { LOGOS } from './logos'

const PLUGIN = 'context-inventory'
const NAME = 'context-inventory'
const PANE = 'context-inventory'
// Ramzi's patch: shown as Context Inventory, its tab Context; the id, pane and command are context-inventory
// (context-inventory and /inventory until 2026-11-29).
const TITLE = 'Context'
const MAX_ROWS = 40
const MAX_CALLS = 60
// Ramzi's patch: Context files is a window this many rows tall, moved by the wheel over it.
const FILE_ROWS = 15
// The desktop draws a row 24 CSS px tall; the scroll bar's picture is sized from it.
const ROW_PX = 24
// The scroll bar's track in the picture's px, which the bar's presses are measured against too.
const TRACK_PX = FILE_ROWS * ROW_PX
// A wheel tick moves the files window this many rows, as the app's own scroll does (File Tree's too).
const ROWS_A_TICK = 3
// The element the pane is held by: the first section's top lands on the row under the spare one.
const HOLD_KEY = 'connectors'
// Ramzi's patch: the To-do section moved to tasks-and-agents' Tasks pane, so it is gone from here.
const SECTIONS = ['connectors', 'files', 'skills'] as const
const OFF_LINE = 'Turned off. Open /mods to turn it on.'
// The plan tool tasks-and-agents registers: Claude's to-do list, never a connector.
const PLAN_TOOL = 'mcp__tasks-and-agents__plan'

const ACCENT = '#d97757'
const INFO = '#2563eb'

const EMPTY: Inventory = { connectors: [], files: [], skills: [] }
const inv = atom({ plugin: 'context-inventory', key: 'inv' } as const, EMPTY)
const openKey = atom({ plugin: 'context-inventory', key: 'open' } as const, '')
const offAtom = atom({ plugin: 'context-inventory', key: 'off' } as const, false)
// Sections the person closed. Kept per chat in $.state.
const foldedAtom = atom({ plugin: 'context-inventory', key: 'folded' } as const, [] as string[])
// The first file row the Context files window shows. Kept per chat in $.state.
const fileTopAtom = atom({ plugin: 'context-inventory', key: 'fileTop' } as const, 0)

// Logo keys whose slug differs from the name.
const ALIAS: Record<string, string> = { googleworkspace: 'google', metaads: 'meta' }

// CLI tools in Bash that count as connectors. Matched as a command word.
const CLI_RE = /(?:^|[;&|(\n`]|\bdo\b|\bthen\b|\$\()\s*(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)*(gws|firecrawl|youtube-pp-cli|browser-harness|agent-browser)\b([^;&|\n`)]*)/g
const GWS: Record<string, string> = {
  gmail: 'Gmail',
  calendar: 'Google Calendar',
  drive: 'Google Drive',
  sheets: 'Google Sheets',
  docs: 'Google Docs',
}
const CLI_NAME: Record<string, string> = {
  firecrawl: 'Firecrawl',
  'youtube-pp-cli': 'YouTube',
  'browser-harness': 'Browser',
  'agent-browser': 'Browser',
}

// Input keys worth showing, best first.
const ARG_KEYS = [
  'query', 'q', 'search', 'searchQuery', 'keyword', 'keywords', 'url', 'file_path', 'path', 'filename', 'fileName',
  'name', 'title', 'subject', 'transcriptId', 'threadId', 'messageId', 'documentId', 'spreadsheetId', 'fileId',
  'pageId', 'eventId', 'calendarId', 'id', 'email', 'channel', 'prompt', 'skill', 'command',
]
const NOT_ARGS = new Set(['tool', 'tool_use_id', 'agentId', 'hook_event_name', 'session_id', 'transcript_path', 'cwd', 'permission_mode', 'surface'])

// Module variables reset on a reload; the lists live in $.state.
let home = ''
let claudeDir = ''
let seq = 0
// Ramzi's patch: the pane opens at a session's start while the mod is on (Ben AI's opened it the
// first time the chat used something), and from /mods or /context-inventory.
let off = false
// Whether the pointer is over the Context files window, as over.tsx reports it.
let overFiles = false
// The scroll bar press under way, by the number over.tsx gave it, and where on the thumb it holds
// (a fraction of the track); null between presses.
let drag: { n: number; grab: number } | null = null
// When the pane was last asked onto its held offset: a burst of renders asks once.
let heldAt = 0
// Ramzi's patch: Ben AI's "context-inventory:hidden" (in every chat) is gone; the pane opens and
// closes per chat, and the switchboard's eye follows its marker (markPane in platform.ts).
let switchTimer: unknown
const seen = new Set<string>()
let skillNames = new Set<string>()

const slug = (name: string) => {
  const s = name.toLowerCase().replace(/[^a-z0-9]/g, '')
  return ALIAS[s] ?? s
}

const clip = (s: string, n = 60) => {
  const flat = s.replace(/\s+/g, ' ').trim()
  return flat.length > n ? `${flat.slice(0, n - 1)}…` : flat
}

const base = (p: string) => (/^[~/.]/.test(p) && p.includes('/') ? p.slice(p.replace(/\/+$/, '').lastIndexOf('/') + 1) : p)

/** The friendly connector name for an MCP tool, or '' when the tool is not a connector's. */
function connectorName(tool: string): string {
  if (!tool.startsWith('mcp__')) return ''
  const { server, name } = splitTool(tool)
  if (!server || server.startsWith('ccd_')) return ''
  return nameOf(server, name)
}

/** "fireflies_get_transcripts" for Fireflies becomes "get transcripts". */
function humanTool(tool: string, name: string): string {
  const raw = tool.split('__').slice(2).join('__') || tool
  const words = raw.split(/[-_\s]+/).filter(Boolean).map(w => w.toLowerCase())
  const own = new Set([slug(name), ...name.toLowerCase().split(/\s+/)])
  while (words.length > 1 && (own.has(words[0]!) || /^s\d+$/.test(words[0]!))) words.shift()
  return words.join(' ')
}

/** The main argument of a call, short. */
function summaryOf(input: Record<string, unknown>): string {
  for (const k of ARG_KEYS) {
    const v = input[k]
    if (typeof v === 'string' && v.trim()) return clip(base(v))
    if (typeof v === 'number') return String(v)
  }
  for (const [k, v] of Object.entries(input)) {
    if (NOT_ARGS.has(k)) continue
    if (typeof v === 'string' && v.trim()) return clip(base(v))
  }
  for (const [k, v] of Object.entries(input)) {
    if (NOT_ARGS.has(k)) continue
    if (typeof v === 'number' || typeof v === 'boolean') return clip(`${k} ${v}`)
  }
  return ''
}

/** The main argument of a CLI line: a query or id in --params, else the rest of the line. */
function cliSummary(rest: string): string {
  const m = /\\?"(q|query|id|fileId|spreadsheetId|documentId|calendarId|url)\\?"\s*:\s*\\?"([^"\\]+)/.exec(rest)
  if (m) return clip(m[2]!)
  const url = /https?:\/\/\S+/.exec(rest)
  if (url) return clip(url[0])
  return clip(rest.replace(/<<-?\s*'?\w+'?/, '').replace(/^\s*(?:[a-z][a-zA-Z-]*\s*)+/, ''))
}

type CallHit = { kind: 'connector'; name: string; call: Omit<CallRow, 'at'> }
type Hit = CallHit | { kind: 'file' | 'skill'; name: string; always?: boolean }

/** Connector calls inside one Bash command line. */
function cliHits(command: string): CallHit[] {
  const out: CallHit[] = []
  const done = new Set<string>()
  for (const m of command.matchAll(CLI_RE)) {
    const cmd = m[1]!
    const rest = m[2] ?? ''
    let name = CLI_NAME[cmd] ?? ''
    let tool = ''
    if (cmd === 'gws') {
      const svc = /^\s*([a-z]+)/.exec(rest)?.[1] ?? ''
      name = GWS[svc] ?? 'Google Workspace'
      const words = rest
        .trim()
        .split(/\s+/)
        .filter(w => /^[a-z][a-zA-Z]*$/.test(w))
      tool = (GWS[svc] ? words.slice(1) : words).slice(0, 3).join(' ') || svc || 'run'
    } else if (cmd === 'firecrawl' || cmd === 'youtube-pp-cli') {
      tool = /^\s*([a-z][a-z-]*)/.exec(rest)?.[1]?.replace(/-/g, ' ') ?? 'run'
    } else {
      tool = 'run script'
    }
    const summary = cmd === 'browser-harness' || cmd === 'agent-browser' ? '' : cliSummary(rest)
    const id = `${name}|${tool}|${summary}`
    if (done.has(id)) continue
    done.add(id)
    out.push({ kind: 'connector', name, call: { tool, summary, cli: true } })
  }
  return out
}

/** What one tool call adds to the lists. */
function hitsOf(tool: string, input: Record<string, unknown>): Hit[] {
  // Ramzi's patch: the plan tool is Claude's to-do list (tasks-and-agents' Tasks pane), not a connector.
  if (tool === PLAN_TOOL) return []
  const connector = connectorName(tool)
  if (connector) return [{ kind: 'connector', name: connector, call: { tool: humanTool(tool, connector), summary: summaryOf(input), cli: false } }]
  if (tool === 'Bash' && typeof input.command === 'string') return cliHits(input.command)
  if (tool === 'Read' && typeof input.file_path === 'string') {
    const fp = input.file_path
    // A skill file read on purpose is a skill, named for its folder.
    const skill = /\/([^/]+)\/SKILL\.md$/.exec(fp)
    if (skill) return [{ kind: 'skill', name: skill[1]! }]
    // Claude's own spill files (big tool results, temp copies) are not context the person gave it.
    if (/\/tool-results\/|^\/private\/tmp\/|^\/tmp\/|\/\.claude\/projects\/[^/]+\/[0-9a-f-]{36}\//.test(fp)) return []
    return [{ kind: 'file', name: fp }]
  }
  if (tool === 'Skill' && typeof input.skill === 'string' && input.skill) return [{ kind: 'skill', name: input.skill.replace(/^\//, '') }]
  return []
}

const tilde = (p: string) => (home && p.startsWith(home) ? `~${p.slice(home.length)}` : p)
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
const pad = (n: number) => String(n).padStart(2, '0')
const clockTime = (ms: number) => {
  if (!ms) return ''
  const d = new Date(ms)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

async function logError($: EngineInterface, where: string, err: unknown) {
  try {
    const path = `${claudeDirOf($)}/mods-logs/${PLUGIN}.log`
    let old = ''
    try {
      old = String(await $.fs.read(path))
    } catch {
      await mkdirs($, `${claudeDirOf($)}/mods-logs`)
    }
    const line = `${new Date(await $.clock.now()).toISOString()} ${where}: ${String(err instanceof Error ? err.message : err)}\n`
    await $.fs.write(path, old + line)
  } catch {
    // Nowhere left to report it.
  }
}

function bumpConnector(rows: ConnectorRow[], hit: CallHit, at: number, time: number): ConnectorRow[] {
  const key = slug(hit.name)
  const old = rows.find(r => r.key === key)
  const rest = rows.filter(r => r.key !== key)
  const calls = [...(old?.calls ?? []), { ...hit.call, at: time }].slice(-MAX_CALLS)
  return [
    ...rest,
    {
      key,
      name: hit.name,
      count: (old?.count ?? 0) + 1,
      seq: at,
      cli: (old?.cli ?? false) || hit.call.cli,
      mcp: (old?.mcp ?? false) || !hit.call.cli,
      calls,
    },
  ]
}

function bumpSkill(rows: SkillRow[], name: string, at: number, always: boolean): SkillRow[] {
  const old = rows.find(r => r.name === name)
  const rest = rows.filter(r => r.name !== name)
  if (always) return [...rest, { name, count: old?.count ?? 0, seq: old?.seq ?? at, always: true }]
  return [...rest, { name, count: (old?.count ?? 0) + 1, seq: at, always: old?.always ?? false }]
}

type Stamped = { hit: Hit; at: number; time: number }

function apply(list: Inventory, hits: Stamped[]): Inventory {
  let { connectors, files, skills } = list
  for (const { hit, at, time } of hits) {
    if (hit.kind === 'connector') connectors = bumpConnector(connectors, hit as CallHit, at, time)
    else if (hit.kind === 'skill') skills = bumpSkill(skills, hit.name, at, hit.always === true)
    else files = [...files.filter(f => f.path !== hit.name), { path: hit.name, auto: false, seq: at }]
  }
  return { connectors, files, skills }
}

// Ramzi's patch: an open writes the marker here, since a ui.open hook does not hear an open its own
// timer makes (the switchboard's request).
async function openPane($: EngineInterface) {
  await $.ui.open({ id: PANE, title: TITLE })
  await markPane($, NAME, true).catch(err => logError($, 'pane mark', err))
}

async function record($: EngineInterface, id: string, hits: Hit[]) {
  if (!hits.length) return
  if (id) {
    if (seen.has(id)) return
    seen.add(id)
  }
  const time = await $.clock.now()
  const stamped = hits.map(hit => {
    seq += 1
    return { hit, at: seq, time }
  })
  await update($, inv, list => apply(list, stamped))
}

async function loadSkillNames($: EngineInterface) {
  const names = new Set<string>()
  try {
    const usage = await $.session.usage({ breakdown: 'summary' })
    for (const s of usage.context.breakdown?.skills?.skillFrontmatter ?? []) names.add(s.name)
  } catch {
    // No breakdown: fall back to the command list below.
  }
  if (names.size) skillNames = names
  return names
}

/** True when a typed slash command is a skill. */
async function isSkill($: EngineInterface, name: string) {
  if (!skillNames.size) await loadSkillNames($)
  if (skillNames.has(name)) return true
  if (skillNames.size) return false
  const cmds = await $.command.list()
  return cmds.some(c => c.name === name && c.source === 'user')
}

const skillOfPath = (p: string) => /\/([^/]+)\/SKILL\.md$/.exec(p)?.[1] ?? ''

/** Memory files the chat loaded at start. A SKILL.md among them is a skill, always loaded. */
async function loadMemoryFiles($: EngineInterface) {
  const usage = await $.session.usage({ breakdown: 'summary' })
  const b = usage.context.breakdown
  if (!b) return
  for (const s of b.skills?.skillFrontmatter ?? []) skillNames.add(s.name)
  const all = b.memoryFiles.map(m => m.path).filter(Boolean)
  const skills = all.map(skillOfPath).filter(Boolean)
  const paths = all.filter(p => !skillOfPath(p))
  if (!paths.length && !skills.length) return
  await update($, inv, list => {
    const have = new Set(list.files.map(f => f.path))
    const added: FileRow[] = paths.filter(p => !have.has(p)).map((p, i) => ({ path: p, auto: true, seq: -1000 + i }))
    const files = list.files.filter(f => !skillOfPath(f.path)).map(f => (paths.includes(f.path) ? { ...f, auto: true } : f))
    let rows = list.skills
    skills.forEach((name, i) => {
      rows = bumpSkill(rows, name, -2000 + i, true)
    })
    return { ...list, files: [...files, ...added], skills: rows }
  })
}

/** tool_use id to the time it was written, from this chat's transcript file. */
async function callTimes($: EngineInterface): Promise<Map<string, number>> {
  const times = new Map<string, number>()
  try {
    const sid = await $.session.id()
    const cwd = await $.session.cwd()
    const path = `${claudeDirOf($)}/projects/${cwd.replace(/[^a-zA-Z0-9]/g, '-')}/${sid}.jsonl`
    if (!(await $.fs.exists(path))) return times
    const text = String(await $.fs.read(path))
    for (const line of text.split('\n')) {
      if (!line.includes('"tool_use"')) continue
      const ts = /"timestamp":"([^"]+)"/.exec(line)?.[1]
      const ms = ts ? Date.parse(ts) : NaN
      if (!Number.isFinite(ms)) continue
      for (const m of line.matchAll(/"type":"tool_use","id":"([^"]+)"/g)) times.set(m[1]!, ms)
    }
  } catch {
    // Times stay blank for older calls.
  }
  return times
}

const SLASH_RE = /<command-name>\/?([\w:.-]+)<\/command-name>|^\/([\w:.-]+)/

async function seed($: EngineInterface) {
  const main = await $.session.messages()
  const all: SessionMessage[] = [...main]
  for (const m of main) {
    for (const u of m.toolUses) {
      if (!u.agentId) continue
      const child = await $.session.messages({ agentId: u.agentId })
      if (Array.isArray(child)) all.push(...child)
    }
  }
  const times = all.some(m => m.toolUses.length) ? await callTimes($) : new Map<string, number>()
  const hits: Stamped[] = []
  for (const m of all) {
    if (m.role === 'user' && typeof m.text === 'string') {
      const found = SLASH_RE.exec(m.text.trim())
      const name = found?.[1] ?? found?.[2]
      if (name && (await isSkill($, name))) {
        seq += 1
        hits.push({ hit: { kind: 'skill', name }, at: seq, time: 0 })
      }
    }
    for (const u of m.toolUses) {
      if (seen.has(u.tool_use_id)) continue
      const found = hitsOf(u.tool, u.input)
      if (!found.length) continue
      seen.add(u.tool_use_id)
      for (const hit of found) {
        seq += 1
        hits.push({ hit, at: seq, time: times.get(u.tool_use_id) ?? 0 })
      }
    }
  }
  if (hits.length) await update($, inv, list => apply(list, hits))
}

const switchesPath = () => `${claudeDir}/mods/switches.json`

async function readSwitches($: EngineInterface): Promise<Record<string, unknown>> {
  if (!(await $.fs.exists(switchesPath()))) return {}
  const json = JSON.parse(String(await $.fs.read(switchesPath()))) as unknown
  return json && typeof json === 'object' && !Array.isArray(json) ? (json as Record<string, unknown>) : {}
}

/** Reads the shared switch file and answers this chat's open or close request. Never throws. */
async function readSwitch($: EngineInterface) {
  try {
    let next = false
    try {
      next = (await readSwitches($))[NAME] === false
    } catch {
      next = false
    }
    if (next !== off) {
      off = next
      await update($, offAtom, () => next)
      $.ui.invalidate('ui.render')
      // Ramzi's patch: switched off, its pane closes at once, as Tasks and Agents' does; it reopens
      // from the switchboard's eye or /context-inventory once it is on again.
      if (next) await closePane($)
    }
    // Ramzi's patch: the switchboard's eye asks to open or close the pane in this chat; an open
    // request is used up, and opens nothing, while the mod is off.
    await servePane(
      $,
      NAME,
      PANE,
      () => (off ? Promise.resolve() : openPane($)),
      () => closePane($),
    )
  } catch (err) {
    await logError($, 'switch', err)
  }
}

// Ramzi's patch: the pane's Hide closes it in this chat only.
async function closePane($: EngineInterface) {
  await $.ui.close({ id: PANE }).catch(() => undefined)
  await markPane($, NAME, false).catch(err => logError($, 'pane mark', err))
}

const newest = <T extends { seq: number }>(rows: T[]) => [...rows].sort((a, b) => b.seq - a.seq)

// Ramzi's patch: the memory files the chat loaded at start lead, in the order it loaded them, then
// the files read, newest first.
const fileOrder = (rows: FileRow[]) => [...rows.filter(f => f.auto).sort((a, b) => a.seq - b.seq), ...newest(rows.filter(f => !f.auto))]

/** The Context files window's last top row; 0 when every file fits. */
const fileMax = (count: number) => Math.max(0, count - FILE_ROWS)

/** Where the scroll bar's thumb sits along a track `span` long, and how long it is. */
function thumbOf(span: number, least: number, total: number, top: number) {
  const size = Math.min(span, Math.max(least, Math.round((span * FILE_ROWS) / total)))
  const max = fileMax(total)
  return { start: max ? Math.round(((span - size) * top) / max) : 0, size }
}

/** The window's top row that puts the thumb's top at `start`, a fraction of the track. */
function topAt(start: number, total: number) {
  const free = 1 - thumbOf(TRACK_PX, ROW_PX, total, 0).size / TRACK_PX
  const max = fileMax(total)
  return free > 0 ? Math.round(Math.max(0, Math.min(1, start / free)) * max) : 0
}

/**
 * A scroll bar press, as over.tsx reports it: `from` where it went down and `at` where the pointer is,
 * each a fraction of the track. Down on the thumb, the thumb holds that spot; down on the track, the
 * thumb jumps to centre there. Either way it then follows the pointer until the button comes up.
 */
function barTop(press: { n: number; from: number; at: number; done?: boolean }, total: number, top: number): number {
  if (drag?.n !== press.n) {
    const { start, size } = thumbOf(TRACK_PX, ROW_PX, total, top)
    const [s, z] = [start / TRACK_PX, size / TRACK_PX]
    drag = { n: press.n, grab: press.from >= s && press.from <= s + z ? press.from - s : z / 2 }
  }
  const to = topAt(press.at - drag.grab, total)
  if (press.done) drag = null
  return to
}

/** The rows a wheel tick moves the files window: three a tick, at least one, signed. */
const ticks = (by: number) => (by === 0 ? 0 : Math.sign(by) * Math.max(1, Math.round(Math.abs(by) * ROWS_A_TICK)))

/**
 * Where a move the hook passes on may take the pane while the files window shows: never onto the spare
 * row above the top or the one past the end, so the pane can always move both ways and the app, which
 * sends the wheel to ui.scroll only then, always sends it.
 */
function heldOffset(e: { offset: number; contentRows: number; bodyRows: number }) {
  const end = e.contentRows - e.bodyRows
  return end < 2 ? e.offset : Math.max(1, Math.min(end - 1, e.offset))
}

/** Brings a pane showing its spare top row (a new pane starts at 0) down onto the row under it. */
function holdPane($: EngineInterface) {
  if (Date.now() - heldAt < 300) return
  heldAt = Date.now()
  $.clock.after(0, () => {
    void $.ui.scroll({ to: { key: HOLD_KEY }, in: PANE, block: 'start' }).catch(() => undefined)
  })
}

/** The desktop's scroll bar: a thin rounded grey thumb on a fainter track, as tall as the window. */
function barSvg(total: number, top: number): string {
  const h = TRACK_PX
  const { start, size } = thumbOf(h, ROW_PX, total, top)
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 6 ${h}" width="6" height="${h}">` +
    `<rect x="1" y="0" width="4" height="${h}" rx="2" fill="#8080801f"/>` +
    `<rect x="0.5" y="${start + 1}" width="5" height="${size - 2}" rx="2.5" fill="#80808099"/>` +
    '</svg>'
  )
}

/** A logo tile with its call count in a corner badge. */
function badgeSvg(key: string, name: string, count: number): string {
  const logo = LOGOS[key]
  const tile =
    logo?.svg ??
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32"><rect width="32" height="32" rx="8" fill="${ACCENT}"/><text x="16" y="21.5" text-anchor="middle" font-family="-apple-system, Helvetica, Arial, sans-serif" font-size="16" font-weight="700" fill="#ffffff">${(name[0] ?? '?').toUpperCase()}</text></svg>`
  const inner = tile.replace('<svg ', '<svg x="1" y="7" ')
  const label = count > 99 ? '99+' : String(count)
  const w = label.length > 1 ? 9 + label.length * 4 : 15
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 44 40" width="44" height="40">' +
    inner +
    `<rect x="${42 - w}" y="1" width="${w}" height="15" rx="7.5" fill="${ACCENT}" stroke="#ffffff" stroke-width="1.5"/>` +
    `<text x="${42 - w / 2}" y="12" text-anchor="middle" font-family="-apple-system, Helvetica, Arial, sans-serif" font-size="10" font-weight="700" fill="#ffffff">${label}</text>` +
    '</svg>'
  )
}

async function togglePress($: EngineInterface, element: string) {
  if (!element.startsWith('c:')) return
  const key = element.slice(2)
  await update($, openKey, cur => (cur === key ? '' : key))
}

async function toggleSection($: EngineInterface, id: string) {
  await update($, foldedAtom, cur => (cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id]))
}

// Every key a connector can carry, so each press has its own handler.
const KNOWN_KEYS = [...new Set([...Object.keys(LOGOS), ...[...CONNECTOR_NAMES, ...Object.values(GWS), ...Object.values(CLI_NAME), 'Google Workspace'].map(slug)])]

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    home = (await findPaths($)).home
    claudeDir = claudeDirOf($)
    await $.command.register({ name: 'context-inventory', description: 'Show the connectors, files and skills this chat used', immediate: true })
    // Ramzi's patch: no request from before a reload is answered, and the marker follows the pane.
    await startPane($, NAME, PANE, await $.session.id().catch(() => '')).catch(err => logError($, 'pane start', err))
    await readSwitch($)
    // Ramzi's patch: every mod's pane opens at a session's start; switched off, this one stays shut.
    if (!off) void openPane($).catch(err => logError($, 'open at start', err))
    if (!switchTimer)
      switchTimer = $.clock.every(3000, () => {
        void readSwitch($)
      })
    void seed($).catch(err => logError($, 'seed', err))
    void loadMemoryFiles($).catch(err => logError($, 'memory', err))
    return next(e)
  })

  on('command.run', { command: 'context-inventory' }, async $ => {
    if (off) return { text: 'Context Inventory is off. Turn it on with /mods.' }
    await openPane($)
    void loadMemoryFiles($).catch(err => logError($, 'memory', err))
    return { text: 'Opened the Context pane.' }
  })

  // A skill the person typed as a slash command.
  on('command.run', async ($, e, next) => {
    const ran = await next(e)
    if (off) return ran
    try {
      if (e.command !== 'context-inventory' && (await isSkill($, e.command))) await record($, '', [{ kind: 'skill', name: e.command }])
    } catch (err) {
      await logError($, 'command', err)
    }
    return ran
  }).catch((_$, e, next) => next(e))

  // Every tool call, in the main chat and in helpers: the call runs first, then it is counted.
  on('tool.call', async ($, e, next) => {
    if (off) return next(e)
    const ran = await next(e)
    try {
      if ((ran as { deny?: unknown }).deny === undefined) {
        const call = e as unknown as Record<string, unknown> & { tool: string; tool_use_id: string }
        await record($, call.tool_use_id, hitsOf(call.tool, call))
      }
    } catch (err) {
      await logError($, 'tool.call', err)
    }
    return ran
  }).catch((_$, e, next) => next(e))

  // A press on a connector logo opens its call list; a second press closes it.
  for (const key of KNOWN_KEYS) {
    on('ui.press', { plugin: 'context-inventory', element: `c:${key}` }, async ($, e) => {
      await togglePress($, e.element)
      return { element: e.element }
    })
  }
  // The arrow on each section header opens or closes it.
  for (const id of SECTIONS) {
    on('ui.press', { plugin: 'context-inventory', element: `sec-${id}` }, async ($, e) => {
      await toggleSection($, id)
      return { element: e.element }
    })
  }

  // Ramzi's patch: the tab's ✕ drops the marker too; openPane and closePane mark every other way.
  on('ui.close', async ($, e, next) => {
    const r = await next(e)
    if (e.id === PANE) await markPane($, NAME, false).catch(err => logError($, 'pane mark', err))
    return r
  })
  on('session.end', async ($, e, next) => {
    await endPane($, NAME).catch(err => logError($, 'pane end', err))
    return next(e)
  })

  // Connectors with no known key (an unmapped server).
  on('ui.press', { plugin: 'context-inventory' }, async ($, e, next) => {
    const key = e.element.slice(2)
    if (!e.element.startsWith('c:') || KNOWN_KEYS.includes(key)) return next(e)
    await togglePress($, e.element)
    return { element: e.element }
  })

  // Ramzi's patch: over.tsx says when the pointer enters or leaves the Context files window, and
  // reports a press on its scroll bar (`bar`), which moves the window to the pointer.
  on('ui.message', { requestId: PANE, element: 'files-over' }, async ($, e, next) => {
    if (off) return next(e)
    const data = (e.data && typeof e.data === 'object' ? e.data : {}) as { over?: unknown; bar?: { n: number; from: number; at: number; done?: boolean } }
    overFiles = data.over === true
    const press = data.bar
    if (press && typeof press.n === 'number' && typeof press.from === 'number' && typeof press.at === 'number') {
      const total = (await read($, inv)).files.length
      const top = Math.min(await read($, fileTopAtom), fileMax(total))
      const to = fileMax(total) ? barTop(press, total, top) : top
      if (to !== top) {
        await update($, fileTopAtom, () => to)
        void $.ui.invalidate('ui.render')
      }
    }
    return {}
  })

  // Ramzi's patch: while the Context files window shows, a wheel tick over it moves the window three
  // rows a tick, clamped at both ends, and keeps the pane where it is; every other move passes on,
  // held off the pane's spare rows (heldOffset). The app sends the wheel here only where the pane
  // itself could move, hence the spare rows (ui.render) and the hold.
  on('ui.scroll', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    if (off) return next(e)
    const max = fileMax((await read($, inv)).files.length)
    if (!max || (await read($, foldedAtom)).includes('files')) return next(e)
    // Over the window it is the window's, whether or not the engine names the cell: the hover layer
    // is the one witness of where the window is (over.tsx), and a scroll key there moves it too.
    if (!overFiles || e.origin.kind !== 'person') return next({ ...e, offset: heldOffset(e) })
    const top = Math.min(await read($, fileTopAtom), max)
    const to = Math.max(0, Math.min(max, top + ticks(e.by)))
    if (to !== top) {
      await update($, fileTopAtom, () => to)
      void $.ui.invalidate('ui.render')
    }
    return {}
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const els = $.ui.resolve(e)
    const { Box, Text, Button } = els
    const width = Math.max(20, e.props.bodyColumns)
    const inner = width - 4
    if (await read($, offAtom)) return <Text dimColor>{OFF_LINE}</Text>
    const list = await read($, inv)
    const open = await read($, openKey)
    const folded = await read($, foldedAtom)
    const Svg = e.surface !== 'terminal' && 'Svg' in els ? els.Svg : undefined

    // The header is the toggle: an arrow, the title, and the count on the right.
    const header = (key: string, title: string, right: string, isOpen: boolean) => (
      <Box key="h" flexDirection="row" justifyContent="space-between" width={inner}>
        <Button key={`sec-${key}`} plain onPress={() => undefined}>
          <Text color={ACCENT}>{isOpen ? '▾ ' : '▸ '}</Text>
          <Text bold>{title}</Text>
        </Button>
        {right ? <Text dimColor>{right}</Text> : null}
      </Box>
    )
    const none = <Text dimColor>None used yet</Text>
    const section = (key: string, title: string, right: string, body: unknown) => {
      const isOpen = !folded.includes(key)
      return (
        <Box key={key} flexDirection="column" borderStyle="round" paddingX={1} width={width} flexShrink={0}>
          {header(key, title, right, isOpen)}
          {isOpen ? (body as never) : null}
        </Box>
      )
    }
    const row = (key: string, left: unknown, right: unknown, w = inner) => (
      <Box key={key} flexDirection="row" justifyContent="space-between" width={w} height={1} gap={1}>
        <Box flexShrink={1} flexGrow={1} height={1} overflow="hidden">
          {left as never}
        </Box>
        {right ? <Box flexShrink={0}>{right as never}</Box> : null}
      </Box>
    )
    const capped = <T,>(rows: T[], draw: (r: T) => unknown) => {
      const shown = rows.slice(0, MAX_ROWS)
      const more = rows.length - shown.length
      return [...shown.map(draw), more > 0 ? <Text key="more" dimColor>{`+${more} more`}</Text> : null] as never
    }

    // Connectors: a grid of logos, then the open one's calls.
    const conns = newest(list.connectors)
    const callList = (c: ConnectorRow) => {
      const calls = [...c.calls].reverse()
      return (
        <Box key={`calls:${c.key}`} flexDirection="column" width={inner} marginTop={1}>
          <Text dimColor wrap="truncate-end">{`${c.name} calls, newest first`}</Text>
          {capped(calls, call => {
            const i = calls.indexOf(call)
            return row(
              `call:${c.key}:${i}`,
              <Text wrap="truncate-end">
                {call.tool}
                {call.summary ? <Text dimColor>{`  ${call.summary}`}</Text> : null}
              </Text>,
              <Text dimColor>{`${call.cli ? 'CLI ' : ''}${clockTime(call.at)}`.trim() || ' '}</Text>,
            )
          })}
        </Box>
      )
    }
    let connectorBody: unknown = none
    if (conns.length && Svg) {
      const tileCols = 12
      const perRow = Math.max(1, Math.floor(inner / tileCols))
      const rows: ConnectorRow[][] = []
      for (let i = 0; i < conns.length; i += perRow) rows.push(conns.slice(i, i + perRow))
      connectorBody = rows.map((r, ri) => (
        <Box key={`row${ri}`} flexDirection="column" width={inner}>
          <Box flexDirection="row" width={inner}>
            {r.map(c => (
              <Box key={`t:${c.key}`} flexDirection="column" alignItems="center" width={tileCols} flexShrink={0}>
                <Svg source={badgeSvg(c.key, c.name, c.count)} alt={`${c.name}, ${plural(c.count, 'call')}`} width={44} height={40} />
                <Button key={`c:${c.key}`} plain dimColor={open !== c.key} onPress={() => undefined}>
                  {c.name}
                </Button>
                <Text dimColor wrap="truncate-end">{c.cli && !c.mcp ? 'via CLI' : c.cli ? 'MCP + CLI' : ' '}</Text>
              </Box>
            ))}
          </Box>
          {r.some(c => c.key === open) ? callList(r.find(c => c.key === open)!) : null}
        </Box>
      ))
    } else if (conns.length) {
      // Terminal: one row per connector, the name pressable.
      connectorBody = conns.map(c => (
        <Box key={`r:${c.key}`} flexDirection="column" width={inner}>
          {row(
            `l:${c.key}`,
            <Button key={`c:${c.key}`} plain onPress={() => undefined}>
              {`${open === c.key ? '▾' : '▸'} ${c.name}`}
              {c.cli && !c.mcp ? <Text dimColor> via CLI</Text> : c.cli ? <Text dimColor> MCP + CLI</Text> : null}
            </Button>,
            <Text color={ACCENT}>{plural(c.count, 'call')}</Text>,
          )}
          {open === c.key ? callList(c) : null}
        </Box>
      ))
    }

    const files = fileOrder(list.files)
    const fileRow = (f: FileRow, w: number) => {
      const cut = f.path.lastIndexOf('/')
      const name = f.path.slice(cut + 1)
      const full = tilde(cut > 0 ? f.path.slice(0, cut) : '/')
      // One line per file: long folders wrapped and drew over the row above on desktop.
      const parts = full.split('/').filter(Boolean)
      const folder = full.length > 28 && parts.length > 1 ? `…/${parts[parts.length - 1]}` : full
      return row(
        `f:${f.path}`,
        <Text wrap="truncate-end">
          {name}
          <Text dimColor>{`  ${folder}`}</Text>
        </Text>,
        f.auto ? <Text color={INFO}>auto</Text> : null,
        w,
      )
    }
    const readCount = files.filter(f => !f.auto).length
    const readLine = row('fread', <Text dimColor>Files read</Text>, <Text dimColor>{String(readCount)}</Text>)
    // Ramzi's patch: past FILE_ROWS files the list is a window of its own, with a scroll bar on its
    // right edge, that the wheel over it (the ui.scroll hook) and a press or drag on the bar (the
    // files-over message) move. A Box cannot scroll inside a pane,
    // so the plugin slices the rows itself; 0.6.2's Up and Down buttons were clumsy, and 0.6.3's whole
    // list made the pane long.
    const fileTop = Math.min(await read($, fileTopAtom), fileMax(files.length))
    const windowed = fileMax(files.length) > 0
    if (!windowed || folded.includes('files')) overFiles = false
    const Client = 'Client' in els ? els.Client : undefined
    const rowsW = inner - 2
    let fileBody: unknown = none
    if (files.length && !windowed) fileBody = [readLine, ...files.map(f => fileRow(f, inner))]
    else if (files.length) {
      const { start, size } = thumbOf(FILE_ROWS, 1, files.length, fileTop)
      const last = Math.min(files.length, fileTop + FILE_ROWS)
      const bar = Svg ? (
        <Svg source={barSvg(files.length, fileTop)} alt={`Scroll bar: files ${fileTop + 1} to ${last} of ${files.length}`} width={6} height={FILE_ROWS * ROW_PX} />
      ) : (
        Array.from({ length: FILE_ROWS }, (_, i) => {
          const lit = i >= start && i < start + size
          return (
            <Text key={`b${i}`} dimColor={!lit}>
              {lit ? '┃' : '│'}
            </Text>
          )
        })
      )
      fileBody = [
        readLine,
        <Box key="files-window" position="relative" flexDirection="row" width={inner} flexShrink={0}>
          <Box key="files-rows" flexDirection="column" width={rowsW} flexShrink={0}>
            {files.slice(fileTop, last).map(f => fileRow(f, rowsW))}
          </Box>
          <Box key="files-bar" flexDirection="column" alignItems="center" width={1} marginLeft={1} flexShrink={0}>
            {bar as never}
          </Box>
          {/* Last, so it paints over the rows and the bar and hears the pointer over all of them:
              the hover that routes the wheel, and the bar's presses and drags (over.tsx). */}
          {Client ? (
            <Box key="files-over-box" position="absolute" top={0} left={0} right={0} bottom={0}>
              <Client key="files-over" module="./over.tsx" width="100%" height="100%" />
            </Box>
          ) : null}
        </Box>,
      ]
    }

    const skills = newest(list.skills)
    const skillBody = skills.length
      ? capped(skills, s =>
          row(
            `s:${s.name}`,
            <Text wrap="truncate-end">
              <Text color={ACCENT}>/</Text>
              {s.name}
            </Text>,
            <Text>
              {s.always ? <Text color={INFO}>always loaded</Text> : null}
              {s.always && s.count ? <Text dimColor>{'  '}</Text> : null}
              {s.count ? <Text dimColor>{plural(s.count, 'use')}</Text> : null}
            </Text>,
          ),
        )
      : none

    // Ramzi's patch: the app sends the wheel to ui.scroll only where the pane itself could move, so
    // while the files window shows, a spare row sits above the top and another past the end, the pane
    // is at least two rows taller than its body, and it is held on the row under the top one (and off
    // the last, heldOffset): it can always move both ways, so the wheel over the window always
    // arrives. File Tree learned it: a pane exactly the body's height got no wheel at all, one with a
    // spare row only at the end got it downward only.
    const spare = windowed && !folded.includes('files')
    const scroll = e.props.scroll
    if (spare && scroll && scroll.offset < 1) holdPane($)
    const tall = spare && scroll && scroll.bodyRows > 0 ? { minHeight: scroll.bodyRows + 2 } : {}
    return (
      <Box flexDirection="column" width={width} {...tall}>
        {spare ? <Box key="scroll-slack-top" height={1} flexShrink={0} /> : null}
        {/* Ramzi's patch: no Hide button; the tab's ✕ closes the pane. */}
        {section('connectors', 'Connectors', String(conns.length), connectorBody)}
        {section('files', 'Context files', String(files.length), fileBody)}
        {section('skills', 'Skills', String(skills.length), skillBody)}
        {spare ? <Box key="scroll-slack-fill" flexGrow={1} /> : null}
        {spare ? <Box key="scroll-slack" height={1} flexShrink={0} /> : null}
      </Box>
    )
  })
}
