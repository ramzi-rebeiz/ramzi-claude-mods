import type { EngineInterface } from 'claude-code'
import { settings, tree, zjump } from './state'
import { PANE } from './consts'
import { osName, startOf } from './util'
import { reset } from './root'
import { jumpClose } from './jump'

// Ramzi's patch: the switchboard's eye (/mods) opens and closes this pane in one chat, as it does
// Ben AI's pane mods (markPane in their platform.ts). It asks with an empty .open-file-tree-<sid> or
// .close-file-tree-<sid> in <config>/mods, the folder of its switches.json; this mod answers on its
// 3 s poll and keeps .shown-file-tree-<sid> there exactly while the pane is open, which the eye reads.

let sid = ''
let base = ''
let marked: boolean | null = null

// <config> as the switchboard finds it: CLAUDE_CONFIG_DIR (a leading ~ is the home folder), else
// <home>/.claude, with forward slashes.
async function configDir($: EngineInterface): Promise<string> {
  const windows = (await osName($)) === 'win32'
  const clean = (v: string | undefined) => (v ?? '').trim()
  const fwd = (p: string) => {
    const s = p.replace(/\\/g, '/').replace(/\/+$/, '')
    return windows ? s.replace(/^\/([a-zA-Z])\//, (_, d: string) => `${d.toUpperCase()}:/`).replace(/^([a-z]):\//, (_, d: string) => `${d.toUpperCase()}:/`) : s
  }
  const profile = clean(await $.env.get('USERPROFILE').catch(() => undefined))
  const unix = clean(await $.env.get('HOME').catch(() => undefined))
  const home = fwd(windows ? profile || unix : unix || profile)
  const set = clean(await $.env.get('CLAUDE_CONFIG_DIR').catch(() => undefined))
  const full = set === '~' ? home : set.startsWith('~/') || set.startsWith('~\\') ? `${home}${set.slice(1)}` : set
  return full ? fwd(full) : `${home}/.claude`
}

// The switchboard's folder, empty until the start has found it.
export const modsDir = () => (base ? `${base}/mods` : '')

const fileOf = (kind: 'open' | 'close' | 'shown') => `${modsDir()}/.${kind}-${PANE}-${sid}`

async function there($: EngineInterface, path: string): Promise<boolean> {
  return $.fs.exists(path).catch(() => false)
}

// Windows has no rm: PowerShell removes it, the path going in through the environment.
async function remove($: EngineInterface, path: string): Promise<void> {
  if (!(await there($, path))) return
  if ((await osName($)) === 'win32') await $.process.run(['powershell', '-NoProfile', '-NonInteractive', '-Command', 'Remove-Item -LiteralPath $env:FILE_TREE_PATH -Force -ErrorAction SilentlyContinue'], { env: { FILE_TREE_PATH: path }, timeoutMs: 10_000 })
  else await $.process.run(['rm', '-f', '--', path], { timeoutMs: 10_000 })
}

// Writes or removes the marker only when it changes: every write a poll made redrew the desktop app.
export async function markShown($: EngineInterface, up: boolean): Promise<void> {
  if (!sid || !base || marked === up) return
  if (up) await $.fs.write(fileOf('shown'), '')
  else await remove($, fileOf('shown'))
  marked = up
}

// A session's start or a reload: a request left from before is dropped, so nothing opens by itself,
// and the marker says what the engine's record of this plugin's open panes says.
export async function startAsks($: EngineInterface): Promise<void> {
  sid = await $.session.id().catch(() => '')
  base = await configDir($)
  marked = null
  await remove($, fileOf('open'))
  await remove($, fileOf('close'))
  await markShown($, await $.ui.panes().then(ps => ps.some(p => p.id === PANE), () => false))
}

export async function endAsks($: EngineInterface): Promise<void> {
  await markShown($, false)
  sid = ''
  marked = null
}

// Opens the tree as a bare /filetree does: on the session's folder, following it.
// Ramzi's patch: opened from the switchboard's eye (fromEye), it never takes focus, so the person
// stays on the Mods tab, as Ben AI's panes do when their eye opens them; Focus on open is for
// /filetree only.
export async function openBare($: EngineInterface, focus: boolean, fromEye = false): Promise<string> {
  settings.noDock = false
  const root = await startOf($)
  tree.follow = true
  await reset($, root, !fromEye && (settings.focusOnOpen || focus))
  return root
}

// Closes it as /filetree does: it stays closed until asked again.
export async function closeTree($: EngineInterface): Promise<void> {
  settings.noDock = true
  if (zjump.on) jumpClose($)
  await $.ui.close({ id: PANE }).catch(() => undefined)
}

// One poll: answer this chat's request, then drop it, answered or not; then the marker follows the
// engine's record of open panes, since the ui.open and ui.close hooks do not hear what a timer opens
// and closes, the start's open among them. While the mod is off (switch.ts) an open request is used
// up and opens nothing, as the other switchable mods do.
export async function serveAsks($: EngineInterface, off = false): Promise<void> {
  if (!sid || !base) return
  if (await there($, fileOf('open'))) {
    try {
      if (!off) {
        await openBare($, false, true)
        await markShown($, true)
      }
    } finally {
      await remove($, fileOf('open'))
    }
  }
  if (await there($, fileOf('close'))) {
    try {
      await closeTree($)
      await markShown($, false)
    } finally {
      await remove($, fileOf('close'))
    }
  }
  const up = await $.ui.panes().then(ps => ps.some(p => p.id === PANE), () => null)
  if (up !== null) await markShown($, up)
}
