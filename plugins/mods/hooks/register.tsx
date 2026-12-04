import type { EngineInterface, Register } from 'claude-code'
import { BUTTON_PX, COL_PX, EYE_OFF, EYE_ON, EYE_PX, eyeSvg, HOVER_FILL, withTip } from './drawn'
import { appendLog, claudeDirOf, clientOf, expandHome, findPaths, homeOf, inVsCode, isWin, loadCloud, logPath, MODS_FRONT_MS, PANE_ORDER, paneFile, paneRows, readSwitches as readFile, removeIfThere, switchesText, writeEmpty, writeSwitches } from './platform'

// The Mods pane: one row per knowledge-work mod, with an On/Off switch that works
// in every chat (switches.json). Mods that draw something also get Shown/Hidden,
// kept as "<name>:hidden": true in the same file. Showing a side pane, or the
// Refresh panel, also leaves an open request for this chat. Ramzi's patch: a pane mod's eye
// (PANE_MODS) opens and closes its pane in this chat instead, through paneFile in platform.ts.
// The list is found on disk, not typed in: every folder under <config>/mods with a
// plugin.json and a hooks.json that has "modules", every CLAUDE_CODE_PLUGIN_DIRS
// folder, every plugin in <config>/plugins/installed_plugins.json, and this chat's own
// <config>/dev-mods/<session id>/ mods. <config> is CLAUDE_CONFIG_DIR, else ~/.claude.

const PANE = 'mods'
const TITLE = 'Mods'
const NOTE = { plugin: 'mods', key: 'note' } as const
const POLL_MS = 3000
const SCAN_MS = 10_000
// The terminal's controls sit in fixed slots, so every On/Off lines up: a Button is drawn
// `[ label ]`, so the eye slot fits `[ Hidden ]` (10) and the switch slot `[ Off ]` (7).
const EYE_COLS = 10
const SWITCH_COLS = 7
// The slots, the gap between them and the gap before them.
const BUTTONS_COLS = EYE_COLS + 1 + SWITCH_COLS + 1

const GOOD = '#16a34a'

// Ramzi's patch: on the desktop app each row draws an icon, an eye and a switch, as in Ben AI's
// newer pane. The pictures are SVG in CSS pixels, the slots that hold them are cells: the
// desktop app draws a cell as about COL_PX pixels (drawn.ts, as every mod sizes its pictures),
// so the 26-pixel eye gets 4 and the 36-pixel switch 5. Each picture sits at its slot's right
// edge, with no gap between the slots, so the eye sits beside the switch and every row's
// pictures line up; the cells left over go to the title.
const SWITCH_PX = 36
const DRAWN_EYE_COLS = Math.ceil(EYE_PX / COL_PX)
const DRAWN_SWITCH_COLS = Math.ceil(SWITCH_PX / COL_PX)
// Ramzi's patch: a cloud session's eye and switch are Buttons that say what a press does: a state word
// there ("Open", "On") read as a state, where the desktop shows an icon (first cloud test, 2026-11-30).
// `on`: the pane is open in this chat, the mod is shown, or it is switched on. The one wording for both.
type Control = 'pane' | 'hide' | 'switch'
function actionWord(control: Control, on: boolean): string {
  if (control === 'pane') return on ? 'Hide pane' : 'Show pane'
  if (control === 'hide') return on ? 'Hide' : 'Show'
  return on ? 'Turn off' : 'Turn on'
}
// Each slot holds its longest word and the Button's `[ ` and ` ]`, so every row's Buttons line up.
const wordCols = (controls: Control[]) => Math.max(...controls.flatMap(c => [actionWord(c, true), actionWord(c, false)]).map(w => w.length)) + 4
const CLOUD_EYE_COLS = wordCols(['pane', 'hide'])
const CLOUD_SWITCH_COLS = wordCols(['switch'])
// The icon (2) and the gaps either side of the text (2), before the controls.
const DRAWN_ICON_COLS = 2 + 2
const INK = '#9ca3af'
const DIM = '#6b7280'
const SWITCH_ON = '#34c759'
const SWITCH_OFF = '#4b5563'
// Lucide icon bodies (lucide.dev, ISC licence), drawn in a 24-unit box.
const ICONS: Record<string, string> = {
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  arrow: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  pencil: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
  sliders: '<line x1="4" x2="4" y1="21" y2="14"/><line x1="4" x2="4" y1="10" y2="3"/><line x1="12" x2="12" y1="21" y2="12"/><line x1="12" x2="12" y1="8" y2="3"/><line x1="20" x2="20" y1="21" y2="16"/><line x1="20" x2="20" y1="12" y2="3"/><line x1="2" x2="6" y1="14" y2="14"/><line x1="10" x2="14" y1="8" y2="8"/><line x1="18" x2="22" y1="16" y2="16"/>',
  clipboard: '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>',
  tree: '<path d="M20 10a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-2.5a1 1 0 0 1-.8-.4l-.9-1.2A1 1 0 0 0 15 3h-2a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1Z"/><path d="M20 21a1 1 0 0 0 1-1v-3a1 1 0 0 0-1-1h-2.9a1 1 0 0 1-.88-.55l-.42-.85a1 1 0 0 0-.92-.6H13a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1Z"/><path d="M3 5a2 2 0 0 0 2 2h3"/><path d="M3 3v13a2 2 0 0 0 2 2h3"/>',
  gauge: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  inbox: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  // Ramzi's patch: Lucide's git-branch, for the Git mod.
  git: '<line x1="6" x2="6" y1="3" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/>',
  box: '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
  eye: EYE_ON,
  eyeOff: EYE_OFF,
}
// A mod's icon by name; a mod it does not know gets a box.
const ICON_OF: Record<string, string> = {
  'cache-clock': 'clock',
  handoff: 'arrow',
  'screen-share': 'shield',
  'brain-dump': 'pencil',
  'tasks-and-agents': 'sliders',
  'context-inventory': 'clipboard',
  'file-tree': 'tree',
  git: 'git',
  'context-gauge': 'gauge',
  'output-tray': 'inbox',
}
const iconOf = (name: string) => ICON_OF[name] ?? 'box'
// Ramzi's patch: these mods own a pane the switchboard cannot see ($.ui.panes() lists only this
// plugin's panes), so each keeps a marker file while its pane is open in a chat (paneFile). Their eye
// reads it and writes an open or close request; it never writes "<id>:hidden", which is left to a
// mod with no pane. The eye said shown for a pane that started closed, so the first press hid nothing.
const PANE_MODS = new Set(['tasks-and-agents', 'context-inventory', 'file-tree', 'git'])
// How long after a start the Mods pane keeps coming back to the front, and how often it looks.
const FRONT_WATCH_MS = 15_000
const FRONT_POLL_MS = 500
// A press shows its outcome at once and holds it while its request waits this long for the mod;
// after that, or once the mod took the request, the marker says.
// The pane's footer, one sentence a line.
const FOOTER = [
  'Off means off in every chat.',
  "An eye opens or closes its mod's pane in this chat.",
  'Changes apply within 3 seconds.',
  'New mods appear here by themselves.',
]
const ASK_MS = 10_000
function iconSvg(icon: string, color: string, size: number) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[icon] ?? ICONS.box}</svg>`
}
// A blank picture that holds a drawn control's room in the flow.
const roomSvg = (width: number, height: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"/>`
// A layer laid out as the control's room is (placed at 0/0/0/0, its picture centred), so the plain look
// and the grey one line up with the room and with each other; AWAY moves a layer out of the site, since
// a hover may move a placed Box but never hide one.
const LAYER = { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'center' } as const
const HERE = { top: 0, bottom: 0 }
const AWAY = { top: -999, bottom: 999 }
function toggleSvg(on: boolean, over = false) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SWITCH_PX}" height="${BUTTON_PX}" viewBox="0 0 ${SWITCH_PX} ${BUTTON_PX}"><rect x="1" y="1" width="34" height="18" rx="9" fill="${on ? SWITCH_ON : SWITCH_OFF}"/><circle cx="${on ? 26 : 10}" cy="10" r="7" fill="#ffffff"/>${over ? `<rect x="1" y="1" width="34" height="18" rx="9" fill="${HOVER_FILL}"/>` : ''}</svg>`
}
// Ramzi's patch: the eye button is drawn.ts's eyeSvg, the same file the Tasks band and File Tree's
// strip draw theirs with, so every eye looks alike.

// hide: has a Shown/Hidden switch. ask: Show also leaves an open request. tip: the slash command.
type Mod = { name: string; title: string; what: string; hide: boolean; ask: boolean; tip: string }
// A row in the pane: a known mod or one found on disk. switchable: it has an On/Off switch.
// Ramzi's patch: via says whose switch it is. file: the mod reads switches.json, so the switch
// works within 3 seconds. plugin: Claude Code's own (`claude plugin enable|disable`, kept in
// settings.json enabledPlugins), which works for any installed plugin from the next chat.
// plugin: its "<name>@<marketplace>" id when it is installed as a plugin.
type Row = Mod & { switchable: boolean; chatOnly: boolean; via: 'file' | 'plugin' | 'none'; plugin?: string }

// Ramzi's patch: whether a mod makes Claude spend tokens, from an audit of each mod's hooks on
// 2026-11-29. None calls a model itself ($.model.*); a mod spends tokens only by adding text Claude
// reads (a tool's definition, a note on the prompt, a line in a subagent's brief) or by asking it
// to call a tool. A mod not listed shows no mark: nobody has audited it.
// Ramzi's patch: `crabs` draws that many crabs for a mod that spends a lot (Tasks and Agents, three);
// one when absent.
const AI: Record<string, { uses: boolean; tip: string; crabs?: number }> = {
  'tasks-and-agents': {
    uses: true,
    crabs: 3,
    tip: 'Uses AI tokens. Its step tool (~175 tokens of definition; ~345 with its plan tool outside the desktop app) goes with every request Claude makes: each step of a reply, in the main chat and in each subagent; mostly cached, billed at a tenth. Each subagent gets a ~55-token line asking it to report progress and name its steps, then ~50 tokens per report. Off: none of this.',
  },
  'file-tree': {
    uses: true,
    tip: 'Uses AI tokens. While a file or folder is selected, each message you send carries a ~20-40-token note naming it; once sent, it stays in the chat and is re-read (cached) on later requests. Off: none of this.',
  },
  'context-inventory': { uses: false, tip: '100% deterministic: it calls no model and adds nothing to what Claude reads.' },
  // Ramzi's patch: audited 2026-11-30 at 0.1.0. Everything else it shows comes from git and gh.
  'git': {
    uses: true,
    tip: 'Uses AI tokens. While a commit is picked in its graph, each message you send carries a ~40-token note naming it (hash, subject, repo); once sent, it stays in the chat and is re-read (cached) on later requests. Nothing picked, or off: none of this.',
  },
}
// The Claude crab (solid) for a mod that spends tokens; an abacus, plain arithmetic, for one
// that is pure machinery (a cog reads as a settings button).
const CRAB_PATH = 'M20.998 10.949H24v3.102h-3v3.028h-1.487V20H18v-2.921h-1.487V20H15v-2.921H9V20H7.488v-2.921H6V20H4.487v-2.921H3V14.05H0V10.95h3V5h17.998v5.949zM6 10.949h1.488V8.102H6v2.847zm10.51 0H18V8.102h-1.49v2.847z'
const ABACUS = '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18"/><circle cx="8" cy="9" r="1.35" fill="currentColor"/><circle cx="12" cy="9" r="1.35" fill="currentColor"/><circle cx="15" cy="15" r="1.35" fill="currentColor"/><circle cx="7" cy="15" r="1.35" fill="currentColor"/><circle cx="17" cy="9" r="1.35" fill="currentColor"/>'
// Ramzi's patch: the mark carries what it costs as its tooltip (withTip, drawn.ts).
// The crabs sit side by side in one picture, so the whole set carries one tooltip.
const CRAB_PX = 16
const CRAB_GAP = 2
const aiWidth = (uses: boolean, crabs = 1) => (uses ? crabs * CRAB_PX + (crabs - 1) * CRAB_GAP : CRAB_PX)
const aiSvg = (uses: boolean, tip: string, crabs = 1) => {
  const w = aiWidth(uses, crabs)
  const crab = (i: number) => `<svg x="${i * (CRAB_PX + CRAB_GAP)}" y="0" width="${CRAB_PX}" height="${CRAB_PX}" viewBox="0 0 24 24"><path fill="#d97757" fill-rule="evenodd" d="${CRAB_PATH}"/></svg>`
  return withTip(
    uses
      ? `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${CRAB_PX}" viewBox="0 0 ${w} ${CRAB_PX}">${Array.from({ length: crabs }, (_, i) => crab(i)).join('')}</svg>`
      : `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="${INK}" color="${INK}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ABACUS}</svg>`,
    tip,
  )
}

const MODS: readonly Mod[] = [
  { name: 'cache-clock', title: 'Cache Clock', what: 'Counts down until the cache goes cold', hide: true, ask: false, tip: '/cacheclock to show or hide' },
  { name: 'handoff', title: 'Handoff (Refresh)', what: 'Moves a long chat to a fresh one', hide: true, ask: true, tip: '/refresh to show it' },
  { name: 'screen-share', title: 'Screen-Share Mode', what: 'Hides emails, phones and amounts on screen', hide: false, ask: false, tip: '/screen-share to hide private data' },
  { name: 'brain-dump', title: 'Brain-Dump Shaper', what: 'Turns long rambling prompts into clear briefs', hide: false, ask: false, tip: '' },
  // Ramzi's patch: Ben AI's helper-desk and chat-inventory, renamed tasks-and-agents (/tasks-agents) and
  // context-inventory (/context-inventory) on 2026-11-29, with their switches.json keys.
  { name: 'tasks-and-agents', title: 'Tasks and Agents', what: 'Task list and progress bar, plus a card per subagent', hide: false, ask: false, tip: '/tasks-agents to open' },
  { name: 'context-inventory', title: 'Context Inventory', what: 'Connectors, files and skills this chat used', hide: false, ask: false, tip: '/context-inventory to open' },
  { name: 'git', title: 'Git', what: 'Branch graph ahead of and behind main, and your open PRs', hide: false, ask: false, tip: '/git to open' },
]

// Module variables reset on a reload; the switches themselves live in the file.
let sid = ''
let lastRaw = ''
let cache: { at: number; rows: Row[] } | null = null
// Ramzi's patch: the press each pane mod's eye last made in this chat, and the eyes last drawn.
const asked = new Map<string, { open: boolean; at: number }>()
let eyesDrawn = ''

const NOT_SWITCHABLE = 'Not switchable: it is not installed as a plugin, so only removing its folder turns it off.'

// What went wrong, in the pane itself: the reason first, then where the log is.
function failNote($: EngineInterface, what: string, err: unknown) {
  const msg = (err instanceof Error ? err.message : String(err)).replace(/\s+/g, ' ').trim()
  return `${what}: ${msg.slice(0, 160) || 'unknown error'}. Log: ${logPath($, 'mods')}`
}

function cut(s: string, n: number) {
  if (n <= 0) return ''
  return s.length <= n ? s : `${s.slice(0, Math.max(0, n - 1))}…`
}

async function log($: EngineInterface, where: string, err: unknown) {
  await appendLog($, 'mods', `${where}: ${err instanceof Error ? err.message : String(err)}`)
}

function parse(raw: string): Record<string, unknown> {
  try {
    const json = JSON.parse(raw) as unknown
    return json && typeof json === 'object' && !Array.isArray(json) ? (json as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

// Ramzi's patch: switches.json is read and written through platform.ts, as every mod does; here a
// broken file reads as no switches at all.
async function readSwitches($: EngineInterface) {
  return (await readFile($)) ?? {}
}

const isOff = (json: Record<string, unknown>, name: string) => json[name] === false
const isHidden = (json: Record<string, unknown>, name: string) => json[`${name}:hidden`] === true

async function save($: EngineInterface, json: Record<string, unknown>) {
  lastRaw = await writeSwitches($, json)
}

// Read, change, write the whole file. Off is `false`; on deletes the key.
async function flip($: EngineInterface, name: string) {
  const json = await readSwitches($)
  const turnOff = !isOff(json, name)
  if (turnOff) json[name] = false
  else delete json[name]
  await save($, json)
  return turnOff
}

// Hidden is `"<name>:hidden": true`; shown deletes the key.
async function flipHidden($: EngineInterface, name: string) {
  const json = await readSwitches($)
  const key = `${name}:hidden`
  const hide = !isHidden(json, name)
  if (hide) json[key] = true
  else delete json[key]
  await save($, json)
  return hide
}

async function askOpen($: EngineInterface, name: string) {
  if (!sid) throw new Error('no session id')
  await $.fs.write(paneFile($, 'open', name, sid), '')
}

// Ramzi's patch: whether a pane mod's pane is open in this chat: what the last press asked while
// its request still waits, else the mod's own marker.
async function paneOpen($: EngineInterface, name: string) {
  if (!sid) return false
  const ask = asked.get(name)
  const exists = (path: string) => $.fs.exists(path).catch(() => false)
  if (ask && (await $.clock.now()) - ask.at < ASK_MS && (await exists(paneFile($, ask.open ? 'open' : 'close', name, sid)))) return ask.open
  return exists(paneFile($, 'shown', name, sid))
}
async function eyesOf($: EngineInterface, rows: readonly Row[]) {
  const out = new Map<string, boolean>()
  for (const r of rows) if (PANE_MODS.has(r.name)) out.set(r.name, await paneOpen($, r.name))
  return out
}
const eyesSig = (eyes: ReadonlyMap<string, boolean>) => [...eyes].map(([n, up]) => `${n}:${up}`).join(',')

async function readText($: EngineInterface, path: string) {
  try {
    if (!(await $.fs.exists(path))) return ''
    return String(await $.fs.read(path))
  } catch {
    return ''
  }
}

// Folders (or links to folders) directly inside dir. A missing dir is an empty list.
async function listDirs($: EngineInterface, dir: string) {
  try {
    const entries = await $.fs.list(dir)
    return entries.filter(x => !x.name.startsWith('.') && (x.kind === 'dir' || x.isLink)).map(x => `${dir}/${x.name}`)
  } catch {
    return []
  }
}

// Plugins installed from a marketplace: ~/.claude/plugins/cache/<marketplace>/<plugin>/<version>,
// newest version name last, each with its "<plugin>@<marketplace>" id.
async function cacheDirs($: EngineInterface) {
  const out: { dir: string; key: string }[] = []
  for (const market of await listDirs($, `${claudeDirOf($)}/plugins/cache`)) {
    for (const plugin of await listDirs($, market)) {
      const versions = (await listDirs($, plugin)).sort()
      const last = versions[versions.length - 1]
      if (last) out.push({ dir: last, key: `${plugin.split('/').pop()}@${market.split('/').pop()}` })
    }
  }
  return out
}

// CLAUDE_CODE_PLUGIN_DIRS: folders split by ':' (';' on Windows), '~' meaning the home folder.
async function envDirs($: EngineInterface) {
  let raw: string | undefined
  try {
    raw = await $.env.get('CLAUDE_CODE_PLUGIN_DIRS')
  } catch {
    return []
  }
  if (!raw) return []
  const home = homeOf($)
  return raw
    .split((await isWin($)) ? ';' : ':')
    .map(x => x.trim())
    .filter(Boolean)
    .map(x => expandHome(x, home))
    .map(x => x.replace(/\\/g, '/').replace(/\/+$/, ''))
}

// Mods installed with /plugin, from a marketplace or a local folder: the config folder's
// plugins/installed_plugins.json. A plugin from a local-folder marketplace (say
// ~/Downloads/benai-mods) loads straight from that folder, so its source folder is found
// through known_marketplaces.json and the marketplace's own marketplace.json. Any other plugin
// loads from its installPath. Ramzi's patch: a plugin turned off in settings.json
// enabledPlugins stays listed, Off, so it can be turned back on.
// Ramzi's patch: each installed plugin's version, by its "<plugin>@<marketplace>" key, as Claude Code
// records it in installed_plugins.json (the newest entry when a key has several).
async function installedVersions($: EngineInterface): Promise<Record<string, string>> {
  const plugins = parse(await readText($, `${claudeDirOf($)}/plugins/installed_plugins.json`)).plugins
  const out: Record<string, string> = {}
  if (!plugins || typeof plugins !== 'object') return out
  for (const [key, entries] of Object.entries(plugins as Record<string, unknown>)) {
    const last = Array.isArray(entries) ? entries[entries.length - 1] : undefined
    const v = last && typeof last === 'object' ? (last as Record<string, unknown>).version : undefined
    if (typeof v === 'string' && v) out[key] = v
  }
  return out
}

async function installedDirs($: EngineInterface): Promise<{ dir: string; key: string }[]> {
  const base = `${claudeDirOf($)}/plugins`
  const plugins = parse(await readText($, `${base}/installed_plugins.json`)).plugins
  if (!plugins || typeof plugins !== 'object') return []
  const markets = parse(await readText($, `${base}/known_marketplaces.json`))
  const norm = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '')
  const out: { dir: string; key: string }[] = []
  for (const [key, entries] of Object.entries(plugins as Record<string, unknown>)) {
    const at = key.lastIndexOf('@')
    const name = at > 0 ? key.slice(0, at) : key
    const market = at > 0 ? key.slice(at + 1) : ''
    for (const x of Array.isArray(entries) ? entries : []) {
      const p = x && typeof x === 'object' ? (x as Record<string, unknown>).installPath : undefined
      if (typeof p === 'string' && p) out.push({ dir: norm(p), key })
    }
    const m = market ? markets[market] : undefined
    const src = m && typeof m === 'object' ? (m as Record<string, unknown>).source : undefined
    const s = src && typeof src === 'object' ? (src as Record<string, unknown>) : {}
    if (s.source !== 'directory' || typeof s.path !== 'string') continue
    const root = norm(s.path)
    const manifest = parse(await readText($, `${root}/.claude-plugin/marketplace.json`))
    const meta = manifest.metadata && typeof manifest.metadata === 'object' ? (manifest.metadata as Record<string, unknown>) : {}
    const pluginRoot = typeof meta.pluginRoot === 'string' ? meta.pluginRoot.replace(/^\.\//, '').replace(/\/+$/, '') : ''
    for (const p of Array.isArray(manifest.plugins) ? manifest.plugins : []) {
      if (!p || typeof p !== 'object') continue
      const entry = p as Record<string, unknown>
      if (entry.name !== name || typeof entry.source !== 'string') continue
      const rel = entry.source.replace(/^\.\//, '').replace(/\/+$/, '')
      if (entry.source.startsWith('./') || !pluginRoot) out.push({ dir: norm(`${root}/${rel}`), key })
      else out.push({ dir: norm(`${root}/${pluginRoot}/${rel}`), key })
    }
  }
  return out
}

// Claude Code's own switch for a plugin: false in settings.json enabledPlugins is off.
async function readSettings($: EngineInterface) {
  return parse(await readText($, `${claudeDirOf($)}/settings.json`))
}
function pluginOff(settings: Record<string, unknown>, key: string | undefined) {
  const on = settings.enabledPlugins
  return !!key && !!on && typeof on === 'object' && (on as Record<string, unknown>)[key] === false
}

// Turns a plugin on or off through `claude plugin enable|disable`, which writes settings.json
// the way Claude Code does (a settings file that is a link stays a link). It applies from the
// next chat. Returns true when it turned the plugin off.
async function flipPlugin($: EngineInterface, key: string) {
  const turnOff = !pluginOff(await readSettings($), key)
  const args = ['plugin', turnOff ? 'disable' : 'enable', key]
  let why = ''
  for (const bin of ['claude', `${homeOf($)}/.local/bin/claude`]) {
    try {
      const ran = await $.process.run([bin, ...args], { timeoutMs: 60_000 })
      if (ran.exitCode === 0) {
        cache = null
        return turnOff
      }
      why = (ran.stderr || ran.stdout || '').trim()
    } catch (err) {
      why = err instanceof Error ? err.message : String(err)
    }
  }
  throw new Error(why || 'the claude command was not found')
}

function titleCase(name: string) {
  return name
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}

// Every hooks source file, tests and backups left out.
async function hooksSource($: EngineInterface, dir: string) {
  let text = ''
  try {
    const entries = await $.fs.list(`${dir}/hooks`)
    for (const x of entries) {
      if (x.kind !== 'file' || !/\.(tsx?|jsx?|mjs|cjs)$/.test(x.name) || /\.test\./.test(x.name)) continue
      if (x.size > 2_000_000) continue
      text += `${await readText($, `${dir}/hooks/${x.name}`)}\n`
    }
  } catch {
    // An unreadable hooks folder means nothing is found in it.
  }
  return text
}

function commandsIn(source: string) {
  const out: string[] = []
  for (const m of source.matchAll(/command\.register\(\s*\{\s*name:\s*['"`]([^'"`]+)['"`]/g)) {
    const name = m[1] ?? ''
    if (name && !out.includes(name)) out.push(name)
  }
  return out
}

// A mod is a plugin.json plus a hooks.json with "modules". Anything else is not one.
async function inspect($: EngineInterface, dir: string, chatOnly: boolean): Promise<Row | null> {
  const pluginRaw = await readText($, `${dir}/.claude-plugin/plugin.json`)
  if (!pluginRaw) return null
  const hooksJson = parse(await readText($, `${dir}/hooks/hooks.json`))
  if (!('modules' in hooksJson)) return null
  const plugin = parse(pluginRaw)
  const folder = dir.split('/').pop() ?? ''
  const name = typeof plugin.name === 'string' && plugin.name ? plugin.name : folder
  if (!name || name === 'mods') return null
  const source = await hooksSource($, dir)
  const known = MODS.find(m => m.name === name)
  const commands = commandsIn(source).map(c => `/${c}`)
  return {
    name,
    // Ramzi's patch: file-tree title-cases to File Tree by itself, so no table of display names.
    title: known?.title ?? titleCase(name),
    what: known?.what ?? (typeof plugin.description === 'string' ? plugin.description : ''),
    tip: known?.tip ?? commands.join(', '),
    hide: known?.hide ?? false,
    ask: known?.ask ?? false,
    switchable: source.includes('switches.json'),
    via: source.includes('switches.json') ? 'file' : 'none',
    chatOnly,
  }
}

// Known mods first in their old order, then new ones A to Z, then this chat's own.
async function scan($: EngineInterface): Promise<Row[]> {
  const base = claudeDirOf($)
  const found = new Map<string, Row>()
  const installed = await installedDirs($)
  const installedKeys = new Set(installed.map(x => x.key))
  const dirs: { dir: string; chatOnly: boolean; key?: string }[] = []
  for (const d of await listDirs($, `${base}/mods`)) dirs.push({ dir: d, chatOnly: false })
  for (const d of await envDirs($)) dirs.push({ dir: d, chatOnly: false })
  for (const x of installed) dirs.push({ dir: x.dir, chatOnly: false, key: x.key })
  for (const x of await cacheDirs($)) dirs.push({ dir: x.dir, chatOnly: false, key: x.key })
  if (sid) for (const d of await listDirs($, `${base}/dev-mods/${sid}`)) dirs.push({ dir: d, chatOnly: true })
  const seen = new Set<string>()
  for (const { dir, chatOnly, key } of dirs) {
    if (seen.has(dir)) continue
    seen.add(dir)
    const row = await inspect($, dir, chatOnly)
    if (!row) continue
    // Only a plugin Claude Code lists as installed has Claude Code's own switch.
    const plugin = key && installedKeys.has(key) ? key : undefined
    const prior = found.get(row.name)
    if (prior) {
      if (plugin && !prior.plugin) found.set(row.name, withVia({ ...prior, plugin }))
      continue
    }
    found.set(row.name, withVia(plugin ? { ...row, plugin } : row))
  }
  // Ramzi's patch: a known mod gets a row only when it is installed, so the pane lists what
  // this machine runs, not the whole bundle.
  const rows: Row[] = MODS.flatMap(m => {
    const hit = found.get(m.name)
    if (!hit) return []
    found.delete(m.name)
    return [{ ...m, switchable: hit.switchable, chatOnly: hit.chatOnly, via: hit.via, ...(hit.plugin ? { plugin: hit.plugin } : {}) }]
  })
  // Ramzi's patch: the pane mods in the order their tabs open (PANE_ORDER, platform.ts, Mods-9), the
  // others after them in MODS' order.
  const rank = (name: string) => {
    const at = PANE_ORDER.findIndex(p => p.name === name)
    return at < 0 ? PANE_ORDER.length : at
  }
  rows.sort((a, b) => rank(a.name) - rank(b.name))
  const rest = [...found.values()].sort((a, b) => a.title.localeCompare(b.title))
  return [...rows, ...rest.filter(r => !r.chatOnly), ...rest.filter(r => r.chatOnly)]
}

// A mod reading switches.json keeps that switch; any other installed plugin gets Claude Code's.
function withVia(row: Row): Row {
  const via = row.via === 'file' ? 'file' : row.plugin ? 'plugin' : 'none'
  return { ...row, via, switchable: via !== 'none' }
}

// The scan is kept for 10 seconds, so drawing stays fast.
async function getRows($: EngineInterface, force = false) {
  const now = await $.clock.now()
  if (!force && cache && now - cache.at < SCAN_MS) return cache.rows
  const rows = await scan($)
  cache = { at: now, rows }
  return rows
}

const sigOf = (rows: readonly Row[]) => rows.map(r => `${r.name}|${r.title}|${r.what}|${r.tip}|${r.via}|${r.chatOnly}`).join('\n')

// While the pane is open, look again every 10 seconds and redraw when the list changed.
async function scanPoll($: EngineInterface) {
  let open = false
  try {
    open = (await $.ui.panes()).some(p => p.id === PANE)
  } catch {
    open = false
  }
  if (!open) return
  const before = sigOf(cache?.rows ?? [])
  const rows = await getRows($, true)
  if (sigOf(rows) !== before) $.ui.invalidate('ui.render')
}

// Another chat may flip a switch: redraw when the file changes. Ramzi's patch: or when a pane
// mod's pane opened or closed in this chat; nothing is written, only a changed eye redraws.
async function poll($: EngineInterface) {
  const raw = await switchesText($)
  const eyes = cache ? eyesSig(await eyesOf($, cache.rows)) : eyesDrawn
  if (raw === lastRaw && eyes === eyesDrawn) return
  lastRaw = raw
  eyesDrawn = eyes
  $.ui.invalidate('ui.render')
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    try {
      await findPaths($)
      await loadCloud($)
      sid = await $.session.id()
      cache = null
      asked.clear()
      await $.command.register({ name: 'mods', description: 'Open the Mods pane: turn each mod on or off, or show or hide it, in every chat', immediate: true })
      lastRaw = await switchesText($)
      // Ramzi's patch: none of it in VS Code (inVsCode in platform.ts).
      if (await inVsCode($)) return next(e)
      // Ramzi's patch: the Mods pane opens first at a session's start (the left-most tab); the others
      // open PANE_START_DELAY_MS later; then it comes to the front, still open, so it is the one shown.
      void $.ui.open({ id: PANE, title: TITLE }).catch(err => log($, 'open at start', err))
      // Ramzi's patch: another mod's pane can open later than MODS_FRONT_MS (a slow start), and an open
      // takes the front, so until FRONT_WATCH_MS every pane that newly opens brings this one back to the
      // front. A tab the person picks while no pane opens stays theirs; so does File Tree's Preview tab,
      // opened only by the person (Mods-2).
      let seen = new Set<string>()
      const front = async () => {
        const panes = await $.ui.panes().catch(() => [])
        if (!panes.some(p => p.id === PANE)) return
        const fresh = panes.some(p => p.id !== PANE && p.id !== 'file-preview' && !seen.has(p.id))
        const first = seen.size === 0
        seen = new Set(panes.map(p => p.id))
        if (first || fresh) await $.ui.open({ id: PANE, title: TITLE, focus: true })
      }
      $.clock.after(MODS_FRONT_MS, () => {
        void front().catch(err => log($, 'front at start', err))
        const watch = $.clock.every(FRONT_POLL_MS, () => void front().catch(err => log($, 'front at start', err)))
        $.clock.after(FRONT_WATCH_MS - MODS_FRONT_MS, () => watch.cancel())
      })
      $.clock.every(POLL_MS, () => {
        void poll($).catch(err => log($, 'poll', err))
      })
      $.clock.every(SCAN_MS, () => {
        void scanPoll($).catch(err => log($, 'scan', err))
      })
    } catch (err) {
      await log($, 'session start', err)
    }
    return next(e)
  })

  on('command.run', { command: 'mods' }, async $ => {
    try {
      await getRows($)
    } catch (err) {
      await log($, 'scan on open', err)
    }
    await $.ui.open({ id: PANE, title: TITLE })
    return { text: 'Opened the Mods pane.' }
  })

  // Presses come here, not to onPress: a closure lives for one drawing only. On the desktop
  // app the switch and the eye are drawn, and a Client layer over each posts its press instead.
  on('ui.press', { plugin: 'mods', element: /^toggle-.+$/ }, async ($, e) => {
    await pressToggle($, e.element.slice('toggle-'.length))
    return { element: e.element }
  })
  on('ui.press', { plugin: 'mods', element: /^show-.+$/ }, async ($, e) => {
    await pressEye($, e.element.slice('show-'.length))
    return { element: e.element }
  })
  on('ui.message', async ($, e, next) => {
    const data = e.data as { press?: unknown } | null
    if (e.requestId !== PANE || !data || typeof data !== 'object') return next(e)
    const el = e.element
    if (data.press !== true) return next(e)
    if (el.startsWith('toggle-')) await pressToggle($, el.slice('toggle-'.length))
    else if (el.startsWith('show-')) await pressEye($, el.slice('show-'.length))
    else return next(e)
    $.ui.invalidate('ui.render')
    return {}
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const elements = $.ui.resolve(e)
    const { Box, Text, Button } = elements
    const Svg = 'Svg' in elements ? elements.Svg : undefined
    const Client = clientOf(elements)
    // Ramzi's patch: the desktop app draws the pictures; the switch and the eye are drawn too where a
    // Client layer can take their click, and are Buttons in a cloud session, which has none.
    const drawn = e.surface === 'desktop' && !!Svg
    const layered = drawn && !!Client
    const eyeCols = layered ? DRAWN_EYE_COLS : drawn ? CLOUD_EYE_COLS : EYE_COLS
    const switchCols = layered ? DRAWN_SWITCH_COLS : drawn ? CLOUD_SWITCH_COLS : SWITCH_COLS
    const noop = () => undefined
    const note = (await $.state.get(NOTE)).value ?? ''
    const json = await readSwitches($)
    const settings = await readSettings($)
    const cols = Math.max(24, e.props.bodyColumns)
    const left = Math.max(10, cols - (drawn ? DRAWN_ICON_COLS + eyeCols + switchCols : BUTTONS_COLS))

    let list: Row[] = []
    try {
      list = await getRows($)
    } catch (err) {
      await log($, 'scan', err)
      list = []
    }
    const eyes = await eyesOf($, list)
    eyesDrawn = eyesSig(eyes)

    // A drawn control with a Client layer over it: the layer takes the click. `draw(over)` is its
    // picture, plain or grey. Ramzi's patch: both are drawn at once, the grey one moved out of the site,
    // and the keyed Box's own hover swaps them in place, so the grey comes the moment the pointer does:
    // no hook runs and nothing redraws (a redraw on hit.tsx's report came a beat late). A blank picture
    // holds the room and both looks lie in layers laid out as it is, so they never drift apart (a copy
    // laid over the in-flow picture drew as an oval above the band's eye). The keys carry the state, so
    // a flip draws the new pictures.
    // Without a Client layer (a cloud session) it is a Button saying what a press does (actionWord).
    const hitBox = (key: string, state: string, draw: (over: boolean) => string, alt: string, width: number, height: number, word: string) =>
      Svg && Client ? (
        <Box key={`box-${key}`} position="relative" flexShrink={0} flexDirection="row" alignItems="center">
          <Box {...LAYER} {...HERE} hover={AWAY}>
            <Svg key={`${key}-pic-${state}`} source={draw(false)} alt={alt} width={width} height={height} />
          </Box>
          <Box {...LAYER} {...AWAY} hover={HERE}>
            <Svg key={`${key}-lit-${state}`} source={draw(true)} alt={alt} width={width} height={height} />
          </Box>
          <Svg key={`${key}-room`} source={roomSvg(width, height)} alt={alt} width={width} height={height} />
          <Box position="absolute" top={0} left={0} right={0} bottom={0}>
            <Client key={key} module="./hit.tsx" props={{ id: key }} width="100%" height="100%" />
          </Box>
        </Box>
      ) : (
        <Button key={key} label={word} onPress={noop} />
      )

    const versions = await installedVersions($).catch(() => ({}) as Record<string, string>)
    // Ramzi's patch: each mod's installed version sits under its switch; the Mods mod's own, which has
    // no row, sits at the pane's bottom right.
    const ownVersion = Object.entries(versions).find(([k]) => k.split('@')[0] === 'mods')?.[1] ?? ''
    const rows = list.map(m => {
      const off = m.via === 'file' ? isOff(json, m.name) : m.via === 'plugin' ? pluginOff(settings, m.plugin) : false
      const hidden = isHidden(json, m.name)
      const panel = PANE_MODS.has(m.name)
      const canHide = !panel && m.hide && m.via === 'file'
      const up = eyes.get(m.name) === true
      const controls = m.switchable || panel
      const version = m.plugin ? (versions[m.plugin] ?? '') : ''
      const versionText = version ? (
        <Box key={`version-${m.name}`} flexShrink={0}>
          <Text dimColor size="footnote" tabular>
            {version}
          </Text>
        </Box>
      ) : null
      // What the terminal's eye and switch Buttons say.
      const eyeWord = canHide ? hidden ? <Text dimColor>Hidden</Text> : <Text color={GOOD}>Shown</Text> : up ? <Text color={GOOD}>Open</Text> : <Text dimColor>Closed</Text>
      const switchWord = off ? <Text dimColor>Off</Text> : <Text color={GOOD}>On</Text>
      const width = controls ? left : cols - (drawn ? 3 : 0)
      // The desktop app draws proportional text, narrower than a cell per letter, so a cut by
      // letter count stops short; there the box's own truncate-end cuts at its real edge.
      const fit = (text: string) => (drawn ? text : cut(text, width))
      const ai = AI[m.name]
      // Ramzi's patch: after the name, a crab for a mod that spends AI tokens or an abacus for one that is
      // 100% deterministic, with what it costs on hover (the engine's hover reveal, theme colours).
      // Ramzi's patch: what the mark costs is its picture's own tooltip (aiSvg), never a Box revealed on
      // hover over the rows below (Build-13).
      const title =
        drawn && ai ? (
          <Box key={`title-${m.name}`} flexDirection="row" alignItems="center">
            <Text bold dimColor={off} wrap="truncate-end">
              {m.title}
            </Text>
            <Box key={`ai-${m.name}`} position="relative" flexShrink={0} marginLeft={1}>
              <Svg key={`ai-icon-${m.name}`} source={aiSvg(ai.uses, ai.tip, ai.crabs)} alt={ai.uses ? `uses ${(ai.crabs ?? 1) > 1 ? 'a lot of ' : ''}AI tokens` : '100% deterministic'} width={aiWidth(ai.uses, ai.crabs)} height={16} isInteractive />
            </Box>
          </Box>
        ) : (
          <Text bold dimColor={off} wrap="truncate-end">
            {fit(ai ? `${m.title} ${ai.uses ? `${'✦'.repeat(ai.crabs ?? 1)} AI` : '≡ no AI'}` : m.title)}
          </Text>
        )
      const about = (
        <Box flexDirection="column" width={width}>
          {title}
          {m.what ? (
            <Text dimColor wrap="truncate-end">
              {fit(m.what)}
            </Text>
          ) : null}
          {m.tip ? (
            <Text dimColor italic wrap="truncate-end">
              {fit(m.tip)}
            </Text>
          ) : null}
          {m.via === 'plugin' ? (
            <Text dimColor italic wrap="truncate-end">
              {fit('Switches from the next chat')}
            </Text>
          ) : null}
          {m.chatOnly ? (
            <Text dimColor italic wrap="truncate-end">
              This chat only
            </Text>
          ) : null}
          {m.switchable ? null : (
            <Text dimColor wrap="wrap">
              {NOT_SWITCHABLE}
            </Text>
          )}
        </Box>
      )
      if (drawn) {
        return (
          <Box key={`row-${m.name}`} flexDirection="row" gap={1} marginTop={1}>
            <Box flexShrink={0} width={2}>
              {Svg ? <Svg key={`icon-${m.name}-${off ? 'off' : 'on'}`} source={iconSvg(iconOf(m.name), off ? DIM : INK, 16)} alt={`${m.title} icon`} width={16} height={16} /> : null}
            </Box>
            {about}
            {controls ? (
              <Box flexDirection="column" alignItems="flex-end" flexShrink={0} width={eyeCols + switchCols}>
                <Box flexDirection="row" alignItems="center" flexShrink={0} width={eyeCols + switchCols}>
                  <Box flexShrink={0} width={eyeCols} flexDirection="row" justifyContent="flex-end">
                    {canHide && !off ? hitBox(`show-${m.name}`, `${hidden ? 'hidden' : 'shown'}-on`, over => eyeSvg(!hidden, over), hidden ? `${m.title} hidden` : `${m.title} shown`, EYE_PX, BUTTON_PX, actionWord('hide', !hidden)) : null}
                    {panel && !off ? hitBox(`show-${m.name}`, up ? 'open' : 'closed', over => eyeSvg(up, over), `${m.title} pane ${up ? 'open' : 'closed'}`, EYE_PX, BUTTON_PX, actionWord('pane', up)) : null}
                  </Box>
                  <Box flexShrink={0} width={switchCols} flexDirection="row" justifyContent="flex-end">
                    {m.switchable ? hitBox(`toggle-${m.name}`, off ? 'off' : 'on', over => toggleSvg(!off, over), `${m.title} ${off ? 'off' : 'on'}`, SWITCH_PX, BUTTON_PX, actionWord('switch', !off)) : null}
                  </Box>
                </Box>
                {versionText}
              </Box>
            ) : null}
          </Box>
        )
      }

      if (!controls) {
        return (
          <Box key={`row-${m.name}`} flexDirection="row" marginTop={1}>
            {about}
          </Box>
        )
      }
      return (
        <Box key={`row-${m.name}`} flexDirection="row" justifyContent="space-between" gap={1} marginTop={1}>
          {about}
          <Box flexDirection="row" gap={1} flexShrink={0}>
            <Box flexShrink={0} width={EYE_COLS}>
              {canHide ? (
                off ? (
                  <Text dimColor>{hidden ? 'Hidden' : 'Shown'}</Text>
                ) : (
                  <Button key={`show-${m.name}`} onPress={noop}>
                    {eyeWord}
                  </Button>
                )
              ) : panel ? (
                off ? (
                  <Text dimColor>Closed</Text>
                ) : (
                  <Button key={`show-${m.name}`} onPress={noop}>
                    {eyeWord}
                  </Button>
                )
              ) : null}
            </Box>
            <Box flexShrink={0} width={SWITCH_COLS} flexDirection="column">
              {m.switchable ? (
                <Button key={`toggle-${m.name}`} onPress={noop}>
                  {switchWord}
                </Button>
              ) : null}
              {versionText}
            </Box>
          </Box>
        </Box>
      )
    })

    return (
      <Box flexDirection="column" width={cols} minHeight={paneRows(e)}>
        {rows}
        <Box marginTop={1} flexDirection="column">
          {note ? (
            <Text color={note.startsWith('Could not') ? 'red' : GOOD} wrap="wrap">
              {note}
            </Text>
          ) : null}
          {/* Ramzi's patch: one sentence a line, each a bullet. */}
          {FOOTER.map(line => (
            <Text key={`foot-${line}`} dimColor wrap="wrap">
              {`• ${line}`}
            </Text>
          ))}
          {ownVersion ? (
            <Box key="foot-own" flexDirection="row" justifyContent="flex-end">
              <Text dimColor size="footnote" tabular>
                {`Mods ${ownVersion}`}
              </Text>
            </Box>
          ) : null}
        </Box>
      </Box>
    )
  })
}

async function pressToggle($: EngineInterface, name: string) {
  const mod = (await getRows($)).find(m => m.name === name && m.switchable)
  if (!mod) return
  try {
    if (mod.via === 'plugin' && mod.plugin) {
      const nowOff = await flipPlugin($, mod.plugin)
      await $.state.set(NOTE, `${mod.title} is ${nowOff ? 'off' : 'on'} from the next chat.`)
      return
    }
    const nowOff = await flip($, name)
    // Ramzi's patch: switching a pane mod on also opens its pane in this chat, as the eye would; off
    // needs nothing, the mod closes its own pane.
    if (!nowOff && PANE_MODS.has(name)) await askPane($, mod, true)
    await $.state.set(NOTE, `${mod.title} is ${nowOff ? 'off' : 'on'} in every chat.`)
  } catch (err) {
    await log($, `toggle ${name}`, err)
    await $.state.set(NOTE, failNote($, `Could not change ${mod.title}`, err))
  }
}

async function pressShow($: EngineInterface, name: string) {
  const mod = (await getRows($)).find(m => m.name === name && m.hide && m.via === 'file')
  if (!mod) return
  try {
    if (isOff(await readSwitches($), name)) {
      await $.state.set(NOTE, `${mod.title} is off. Turn it on first.`)
      return
    }
    const nowHidden = await flipHidden($, name)
    if (!nowHidden && mod.ask) await askOpen($, name)
    await $.state.set(NOTE, `${mod.title} is ${nowHidden ? 'hidden' : 'shown'} in every chat.`)
  } catch (err) {
    await log($, `show ${name}`, err)
    await $.state.set(NOTE, failNote($, `Could not change ${mod.title}`, err))
  }
}

// The eye: a pane mod's pane in this chat, else Shown/Hidden for a mod that reads switches.json.
async function pressEye($: EngineInterface, name: string) {
  const rows = await getRows($)
  const mod = rows.find(m => m.name === name)
  if (mod && PANE_MODS.has(name)) return pressPane($, mod)
  if (rows.some(m => m.name === name && m.hide && m.via === 'file')) return pressShow($, name)
}

// Leave the request the eye leaves: the other way's request still waiting goes first.
async function askPane($: EngineInterface, mod: Row, open: boolean) {
  if (!sid) throw new Error('no session id')
  await removeIfThere($, paneFile($, open ? 'close' : 'open', mod.name, sid))
  await writeEmpty($, paneFile($, open ? 'open' : 'close', mod.name, sid))
  asked.set(mod.name, { open, at: await $.clock.now() })
}

// Ramzi's patch: open the pane when the eye reads closed, close it when it reads open. A request the
// other way still waiting is dropped first, or the mod would answer both.
async function pressPane($: EngineInterface, mod: Row) {
  try {
    if (!sid) throw new Error('no session id')
    const open = !(await paneOpen($, mod.name))
    await askPane($, mod, open)
    await $.state.set(NOTE, `${open ? 'Opening' : 'Closing'} ${mod.title} in this chat.`)
  } catch (err) {
    await log($, `pane ${mod.name}`, err)
    await $.state.set(NOTE, failNote($, `Could not open or close ${mod.title}`, err))
  }
}
