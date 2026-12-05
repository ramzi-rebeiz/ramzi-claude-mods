import type { Elements, EngineInterface } from 'claude-code'

// ---- Cloud sessions draw no Client ----
// Ramzi's patch: a claude.ai cloud session's page loads no plugin surface module, so a Client there
// prints the app's error string over the rows around it. Its container sets
// CLAUDE_CODE_REMOTE_ENVIRONMENT_TYPE; there every control is drawn as a Button instead, and its
// look under the pointer falls back to the Button's own. loadCloud reads it at a session's start;
// clientOf is what every drawing asks for its Client, absent in a cloud session.
let cloud = false
export async function loadCloud($: EngineInterface) {
  cloud = Boolean(await $.env.get('CLAUDE_CODE_REMOTE_ENVIRONMENT_TYPE').catch(() => undefined))
  return cloud
}
export function clientOf(elements: object): Elements['desktop']['Client'] | undefined {
  return !cloud && 'Client' in elements ? (elements as Elements['desktop']).Client : undefined
}

// ---- A pane fills its body ----
// Ramzi's patch: a pane's root is at least as tall as the rows the app gives its body (minHeight, in
// the same cells), so its scroll region reaches the pane's bottom and the app's scroll bar shows only
// when the content is taller. A pane as short as its content left the rest of the pane dead
// (Git 0.1.0). style-guide.md's "one scroll" bullet.
export function paneRows(e: { props: { scroll?: { bodyRows?: number } } }): number {
  return Math.max(1, e.props.scroll?.bodyRows ?? 1)
}

// ---- Off in VS Code ----
// Ramzi's patch: the mods draw badly in the VS Code extension's chat (2026-11-30), so in a session it
// starts (CLAUDE_CODE_ENTRYPOINT=claude-vscode) every mod reads as switched off (Mods-1) whatever
// switches.json says, and the Mods pane does not open at the start; /mods still opens it there.
// switches.json itself is left as it is, so the desktop app and the terminal keep their switches.
let vscode: boolean | undefined
export async function inVsCode($: EngineInterface): Promise<boolean> {
  vscode ??= (await $.env.get('CLAUDE_CODE_ENTRYPOINT').catch(() => undefined)) === 'claude-vscode'
  return vscode
}

// ---- One build for Windows and Linux (WSL too) ----
// Every mod in the pack carries this same file (scripts/check-mods.py SHARED). Ramzi's patch: Ramzi
// works only on PCs, so Ben AI's third system and its branches are gone. It answers:
//   where is the Claude config folder (CLAUDE_CONFIG_DIR, else <home>/.claude),
//   how to make a folder, delete a file, open a file or link, and copy text,
//   how a pane mod's eye asks it to open or close, and when panes open at a session's start,
//   how switches.json is read and written, and where a mod logs,
// on whichever system the chat runs on.

type System = 'windows' | 'linux'
let system: System | undefined
export async function systemOf($: EngineInterface): Promise<System> {
  if (system) return system
  return (system = (await $.env.get('OS').catch(() => undefined)) === 'Windows_NT' ? 'windows' : 'linux')
}
export async function isWin($: EngineInterface) {
  return (await systemOf($)) === 'windows'
}

// ---- Config folder ----
// Read from the environment, not from the plugin's own path: a pack added from a local
// folder (say ~/Downloads/benai-mods) does not sit under ~/.claude, and on Windows the
// path has backslashes. The plugin path is only the last resort.
let home = ''
let claudeDir = ''
let finding: Promise<{ home: string; claudeDir: string }> | undefined
function fromRoot($: EngineInterface) {
  return $.plugin.root.replace(/\\/g, '/').split('/.claude/')[0] ?? ''
}
function fwd(p: string, windows: boolean) {
  let s = p.trim().replace(/\\/g, '/').replace(/\/+$/, '')
  if (windows) s = s.replace(/^\/([a-zA-Z])\//, (_, d: string) => `${d.toUpperCase()}:/`).replace(/^([a-z]):\//, (_, d: string) => `${d.toUpperCase()}:/`)
  return s
}
async function find($: EngineInterface) {
  const windows = await isWin($)
  const clean = (v: string | undefined) => (v ?? '').trim()
  const profile = clean(await $.env.get('USERPROFILE').catch(() => undefined))
  const unix = clean(await $.env.get('HOME').catch(() => undefined))
  const pick = windows ? profile || unix : unix || profile
  home = pick ? fwd(pick, windows) : fromRoot($)
  const full = expandHome(clean(await $.env.get('CLAUDE_CONFIG_DIR').catch(() => undefined)), home)
  claudeDir = full ? fwd(full, windows) : `${home}/.claude`
  return { home, claudeDir }
}
// The home folder and the Claude config folder, found once per load.
export function findPaths($: EngineInterface): Promise<{ home: string; claudeDir: string }> {
  finding ??= find($).catch(err => {
    finding = undefined
    throw err
  })
  return finding
}
// For code that cannot wait: the found folder, or the old guess until it is found.
export function homeOf($: EngineInterface) {
  return home || fromRoot($)
}
export function claudeDirOf($: EngineInterface) {
  return claudeDir || `${fromRoot($)}/.claude`
}
export async function claudeDirNow($: EngineInterface) {
  return (await findPaths($)).claudeDir
}

// ---- Home-relative paths ----
// A setting's leading ~ (~/ or ~\) is the home folder.
export function expandHome(p: string, home: string): string {
  return p === '~' ? home : p.startsWith('~/') || p.startsWith('~\\') ? `${home}${p.slice(1)}` : p
}
// A path written from ~ when it is the home folder or below it, never a sibling: /home/ramzi2 is not
// under /home/ramzi.
export function tildePath(p: string, home: string): string {
  return home && (p === home || p.startsWith(`${home}/`)) ? `~${p.slice(home.length)}` : p
}

// ---- Windows helpers ----
// Windows has no /bin/sh, mkdir -p, rm or a clipboard command. The same jobs run as PowerShell:
// values go in through env (Windows argv quoting breaks on quotes), text as base64 on stdin.
export function b64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let raw = ''
  for (let i = 0; i < bytes.length; i += 1) raw += String.fromCharCode(bytes[i] ?? 0)
  return btoa(raw)
}
export function ps($: EngineInterface, script: string, env: Record<string, string> = {}, init: { stdin?: string; timeoutMs?: number } = {}) {
  const full = `$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); ${script}`
  let utf16 = ''
  for (let i = 0; i < full.length; i += 1) utf16 += String.fromCharCode(full.charCodeAt(i) & 255, full.charCodeAt(i) >> 8)
  return $.process.run(['powershell.exe', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', btoa(utf16)], { env, ...init })
}

// ---- Files and folders ----
// $.fs.write makes missing folders itself; mkdir -p only runs where it exists.
export async function mkdirs($: EngineInterface, dir: string) {
  if (!(await isWin($))) await $.process.run(['mkdir', '-p', dir])
}
export async function removeFile($: EngineInterface, path: string) {
  if (await isWin($)) await ps($, 'Remove-Item -LiteralPath $env:MODS_PATH -Force -ErrorAction SilentlyContinue', { MODS_PATH: path })
  else await $.process.run(['rm', '-f', path])
}

// ---- The switchboard's file ----
// Ramzi's patch: <config>/mods/switches.json holds every mod's switch: "<mod>": false is off, and
// keys of the form "<mod>:<what>" hold the rest (hidden, a band). Every mod reads and writes it
// here, so a missing or broken file means one thing in every mod.
export type Switches = Record<string, unknown>
export function switchesPath($: EngineInterface) {
  return `${claudeDirOf($)}/mods/switches.json`
}
// Its text as it stands, '' when it is missing or cannot be read: the Mods pane redraws when it changes.
export async function switchesText($: EngineInterface): Promise<string> {
  try {
    const path = switchesPath($)
    if (!(await $.fs.exists(path))) return ''
    return String(await $.fs.read(path))
  } catch {
    return ''
  }
}
// The switches: {} with no file (or JSON that is not an object), null when the file cannot be read
// or is not JSON. Each caller says what a broken file means for it (Tasks and Agents keeps its last
// state; the others read every switch as on).
export async function readSwitches($: EngineInterface): Promise<Switches | null> {
  try {
    const path = switchesPath($)
    if (!(await $.fs.exists(path))) return {}
    const json = JSON.parse(String(await $.fs.read(path))) as unknown
    return json && typeof json === 'object' && !Array.isArray(json) ? (json as Switches) : {}
  } catch {
    return null
  }
}
// Writes the whole file, read and changed by the caller, and returns the text written.
export async function writeSwitches($: EngineInterface, json: Switches): Promise<string> {
  await mkdirs($, `${claudeDirOf($)}/mods`)
  const text = `${JSON.stringify(json, null, 2)}\n`
  await $.fs.write(switchesPath($), text)
  return text
}

// ---- A mod's log ----
// Ramzi's patch: <config>/mods-logs/<mod>.log, one timestamped line a call, kept to its last
// LOG_CAP characters so it never grows without end. Never throws: a log must not break the session.
export const LOG_CAP = 50_000
export function logPath($: EngineInterface, name: string) {
  return `${claudeDirOf($)}/mods-logs/${name}.log`
}
export async function appendLog($: EngineInterface, name: string, line: string) {
  try {
    const path = logPath($, name)
    const old = (await $.fs.exists(path).catch(() => false)) ? String(await $.fs.read(path)) : ''
    if (!old) await mkdirs($, path.slice(0, path.lastIndexOf('/')))
    const when = new Date(await $.clock.now()).toISOString()
    await $.fs.write(path, `${old}${when} ${line}\n`.slice(-LOG_CAP))
  } catch {
    // Nowhere left to report it.
  }
}

// ---- A pane per chat, opened and closed through files ----
// Ramzi's patch: the switchboard's eye means "this mod's pane is open in this chat", the same for
// every pane mod. The eye asks with an empty .open-<id>-<sid> or .close-<id>-<sid> in <config>/mods;
// the mod answers on its next poll and keeps .shown-<id>-<sid> there exactly while its pane is open
// in that chat, which the eye reads.
// Ramzi's patch: the start order of the mods' panes. The Mods pane opens at once, so its tab is the
// left-most; every other mod opens its pane this long after its start; then the front pane
// (FRONT_ORDER) brings itself to the front, so it is the one shown when a session starts.
export const PANE_START_DELAY_MS = 800
// Ramzi's patch: the tabs' order after Mods: Git, File Tree, Tasks and Agents, Context Inventory, each
// by its plugin name and its pane's id. A clock cannot keep it: the mods' session.start hooks run one
// after another, each starting when the one before it is done, so a delay counted from each hook
// lands them in install order (Git 0.7.0 opened after File Tree). So each mod waits its turn instead.
export const PANE_ORDER: readonly { name: string; pane: string }[] = [
  { name: 'git', pane: 'git' },
  { name: 'file-tree', pane: 'file-tree' },
  { name: 'tasks-and-agents', pane: 'tasks-agents' },
  { name: 'context-inventory', pane: 'context-inventory' },
]
export const PANE_TURN_STEP_MS = 100
export const PANE_TURN_CAP_MS = 6000
// The mods this machine's settings.json enables, by plugin name (enabledPlugins' "<name>@<market>").
async function enabledMods($: EngineInterface): Promise<Set<string>> {
  try {
    const on = (JSON.parse(String(await $.fs.read(`${claudeDirOf($)}/settings.json`))) as { enabledPlugins?: Record<string, unknown> }).enabledPlugins ?? {}
    return new Set(Object.keys(on).filter(k => on[k] === true).map(k => k.split('@')[0] ?? k))
  } catch {
    return new Set()
  }
}
// Resolves when it is this mod's turn to open its pane at a session's start: from
// PANE_START_DELAY_MS on, once every mod before it in PANE_ORDER that settings.json enables and
// switches.json does not switch off has marked its pane shown in this session (markPane). It reads
// the markers, not $.ui.panes(), which lists only this plugin's own panes (Git 0.8.0 opened last).
// A mod before it that never opens holds it PANE_TURN_CAP_MS at most; with no session id it does
// not wait.
export function paneTurn($: EngineInterface, name: string): Promise<void> {
  return new Promise<void>(resolve => {
    const at = Math.max(0, PANE_ORDER.findIndex(p => p.name === name))
    let waited = 0
    const ready = async () => {
      if (!paneSid || at === 0) return true
      const enabled = await enabledMods($)
      const off = (await readSwitches($)) ?? {}
      const before = PANE_ORDER.slice(0, at).filter(p => enabled.has(p.name) && off[p.name] !== false)
      for (const p of before) if (!(await $.fs.exists(paneFile($, 'shown', p.name, paneSid)).catch(() => false))) return false
      return true
    }
    const tick = () => {
      void ready().then(
        go => {
          if (go || waited >= PANE_TURN_CAP_MS) return resolve()
          waited += PANE_TURN_STEP_MS
          $.clock.after(PANE_TURN_STEP_MS, tick)
        },
        () => resolve(),
      )
    }
    $.clock.after(PANE_START_DELAY_MS, tick)
  })
}

// Ramzi's patch: the pane shown once a session's panes are open: Git's, its PRs tab the one Ramzi
// reads first (2026-12-05); the Mods pane when Git is not enabled or is switched off. Every open
// takes the front, so the front mod takes it back each time another mod's pane newly opens, for
// FRONT_WATCH_MS or until every enabled pane is open. It reads the markers (markPane), never
// $.ui.panes(), which lists only this plugin's own panes: the Mods pane watched that, saw no other
// pane open, and a late Context Inventory kept the front. A tab the person picks while no pane opens
// stays theirs, and a front pane the person closed is not opened again.
export const FRONT_ORDER: readonly string[] = ['git', 'mods']
export const FRONT_WATCH_MS = 15_000
export const FRONT_POLL_MS = 500
// The pane mods this session opens, in PANE_ORDER: enabled in settings.json, not switched off.
async function liveMods($: EngineInterface): Promise<string[]> {
  const enabled = await enabledMods($)
  const off = (await readSwitches($)) ?? {}
  return PANE_ORDER.map(p => p.name).filter(n => enabled.has(n) && off[n] !== false)
}
// Watches from now as the front mod `name` whose pane is `pane`; `focus` brings that pane to the front.
// Any other mod returns at its first look.
export function frontWatch($: EngineInterface, name: string, pane: string, sid: string, focus: () => Promise<unknown>): void {
  if (!sid) return
  let seen: Set<string> | null = null
  let waited = 0
  const look = async (): Promise<boolean> => {
    const live = await liveMods($)
    if (FRONT_ORDER.find(n => n === 'mods' || live.includes(n)) !== name) return false
    if (!(await $.ui.panes().then(ps => ps.some(p => p.id === pane), () => false))) return false
    const others = live.filter(n => n !== name)
    const shown = new Set<string>()
    for (const n of others) if (await $.fs.exists(paneFile($, 'shown', n, sid)).catch(() => false)) shown.add(n)
    const fresh = seen === null || [...shown].some(n => !seen?.has(n))
    seen = shown
    if (fresh) await focus()
    return shown.size < others.length
  }
  const tick = () => {
    void look().then(
      more => {
        waited += FRONT_POLL_MS
        if (more && waited < FRONT_WATCH_MS) $.clock.after(FRONT_POLL_MS, tick)
      },
      () => undefined,
    )
  }
  tick()
}

export type PaneFile = 'open' | 'close' | 'shown'
export function paneFile($: EngineInterface, kind: PaneFile, id: string, sid: string) {
  return `${claudeDirOf($)}/mods/.${kind}-${id}-${sid}`
}
export async function writeEmpty($: EngineInterface, path: string) {
  await mkdirs($, path.slice(0, path.lastIndexOf('/')))
  await $.fs.write(path, '')
}
export async function removeIfThere($: EngineInterface, path: string) {
  if (await $.fs.exists(path).catch(() => false)) await removeFile($, path)
}
// The pane mod's side, one pane per plugin: its ui.open and ui.close hooks call markPane, which
// writes or removes the marker only when it changes: every state write redraws the desktop app, and
// a poll that wrote each time made it jitter.
let paneSid = ''
let paneMarked: boolean | null = null
export async function markPane($: EngineInterface, id: string, up: boolean) {
  if (!paneSid || paneMarked === up) return
  const path = paneFile($, 'shown', id, paneSid)
  if (up) await writeEmpty($, path)
  else await removeIfThere($, path)
  paneMarked = up
}
// A session's start or a reload: a request left from before is dropped, so nothing opens by itself,
// and the marker says what the engine's record of this plugin's open panes says.
export async function startPane($: EngineInterface, id: string, pane: string, sid: string) {
  paneSid = sid
  paneMarked = null
  if (!sid) return
  await removeIfThere($, paneFile($, 'open', id, sid))
  await removeIfThere($, paneFile($, 'close', id, sid))
  await markPane($, id, await $.ui.panes().then(ps => ps.some(p => p.id === pane), () => false))
}
export async function endPane($: EngineInterface, id: string) {
  await markPane($, id, false)
  paneSid = ''
  paneMarked = null
}
// One poll: answer this chat's request, then drop it, answered or not; then the marker follows the
// engine's record, so a close no hook heard (the tab's ✕ is heard by ui.close) still reaches the eye.
export async function servePane($: EngineInterface, id: string, pane: string, open: () => Promise<unknown>, close: () => Promise<unknown>) {
  if (!paneSid) return
  for (const [kind, act] of [['open', open], ['close', close]] as const) {
    const path = paneFile($, kind, id, paneSid)
    if (!(await $.fs.exists(path).catch(() => false))) continue
    try {
      await act()
    } finally {
      await removeFile($, path)
    }
  }
  const up = await $.ui.panes().then(ps => ps.some(p => p.id === pane), () => null)
  if (up !== null) await markPane($, id, up)
}

// ---- Open a file or a link with its default app ----
// Windows: Start-Process (Explorer wants backslashes in a file path).
// Linux: xdg-open, then wslview (WSL), then gio open. Resolves { exitCode, stderr }.
const LINUX_OPEN = `for c in xdg-open wslview "gio open"; do set -- $c; command -v "$1" >/dev/null 2>&1 || continue; "$@" "$MODS_TARGET" >/dev/null 2>&1 && exit 0; done; echo "no xdg-open, wslview or gio found" >&2; exit 3`
export async function openWith($: EngineInterface, target: string): Promise<{ exitCode: number; stderr: string }> {
  const sys = await systemOf($)
  if (sys === 'linux') return $.process.run(['sh', '-c', LINUX_OPEN], { env: { MODS_TARGET: target }, timeoutMs: 10_000 })
  const isUrl = /^[a-z][a-z0-9+.-]*:\/\//i.test(target)
  return ps($, 'Start-Process -FilePath $env:MODS_PATH', { MODS_PATH: isUrl ? target : target.replace(/\//g, '\\') }, { timeoutMs: 10_000 })
}

// ---- Copy text to the clipboard ----
// Linux tools fork and keep running, so each one writes to /dev/null, not to our pipe.
const LINUX_COPY = `t=$(cat); for c in wl-copy "xclip -selection clipboard" "xsel --clipboard --input" clip.exe; do set -- $c; command -v "$1" >/dev/null 2>&1 || continue; printf '%s' "$t" | "$@" >/dev/null 2>&1 && exit 0; done; echo "no wl-copy, xclip, xsel or clip.exe found" >&2; exit 3`
export async function copyText($: EngineInterface, text: string): Promise<{ exitCode: number; stderr: string }> {
  const sys = await systemOf($)
  if (sys === 'linux') return $.process.run(['sh', '-c', LINUX_COPY], { stdin: text, timeoutMs: 10_000 })
  return ps($, 'Set-Clipboard -Value ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd().Trim())))', {}, { stdin: b64(text) })
}
// The paste keys people know on this system.
export async function pasteKeys(_$: EngineInterface) {
  return 'Ctrl+V'
}
