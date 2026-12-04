import type { EngineInterface, Register, Timer } from 'claude-code'
import { bindKeys } from './keybind'
import { CLEAN } from './peek'
import { gitActions, readOnly, readTargets, resolve } from './git'
import { jumpKey, jumpClose } from './jump'
import { shellPaths, shellWrites, noteWork, considerWork } from './work'
import { narrowEmoji, finePointerOk, cellPixels, ghosttyColors, fontState, NERD_PROBE } from './term'
import { fileRefs, refHref, refsIn, openRef } from './refs'
import { allGuards, GUARD_TOOLS, guardIn, loadGuards, noteOutside, guardFor } from './guard'
import { emptyTree, inside, posix, relative, useDrives } from './tree'
import { scrollShortcuts } from './keys'
import { settings, machine, tree, vcs, ui, previewing, pics, working, guarding, grep, zjump, strip, tab } from './state'
import { exists, shortPath, cwdOf, has, strings, openPane, startOf } from './util'
import { get, patch, setActivities, activities } from './store'
import { readConfig, isButtonKey, syncAgeTick } from './buttons'
import { watchTree, sinceNow } from './listing'
import { type Job, gitChanged, headOf, type Pending, startGit, finishGit, failAll, bashOutputOf, outcomes, proven, sync, settleBackground } from './gitstate'
import { scheduleScan, touched, reveal } from './activity'
import { reset, followCwd, settleRoot, applyStart } from './root'
import { PRESS } from './consts'
import { loadCloud, paneStartDelay } from './platform'
import { bandMessage, noteOf, referenced, referencedBand, setStripHidden } from './referenced'
import { grepMove, grepOn } from './grep'
import { scrollSplit, scrollPreview } from './preview'
import { canClearPane, CLEAR_PANE_VERSION, clearPane, readOptions } from './options'
import { onMessage, pressButton, pressRow } from './messages'
import { renderPane } from './pane'
import { closeTree, endAsks, markShown, openBare, serveAsks, startAsks } from './asks'
import { power, readOff } from './switch'
import { closeTab, renderTab, tabMessage, tabPress } from './previewtab'

// Ramzi's patch: the plugin id is file-tree; the command stays /filetree.
const PANE = 'file-tree'
// Ramzi's patch: the Preview tab's pane id, a literal here as PANE is (Build-1 in building.md): an id
// imported from consts.ts read as unknown to `claude plugin validate`. consts.ts keeps the same id for
// the other modules; the tests mount and open the tab by that one id.
const PREVIEW = 'file-preview'
const TREE = { plugin: 'file-tree', key: 'tree' } as const
const GIT_POLL_MS = 2000
// Ramzi's patch: the switchboard's open and close requests are read this often (asks.ts); the 2 s
// git poll is faster than a request needs.
const ASK_POLL_MS = 3000

let gitPoll: Timer | null = null
let askPoll: Timer | null = null
// Ramzi's patch: whether this session's start has run its work; a start while the mod is off
// leaves it for the switch going on (switch.ts).
let booted = false
// The start option, kept for a start that runs later, when the switch goes on.
let startOff = false

function startTimers($: EngineInterface): void {
  syncAgeTick($)
  gitPoll?.cancel()
  vcs.gitStamp = null
  gitPoll = $.clock.every(GIT_POLL_MS, () => void followCwd($).then(moved => (moved ? undefined : gitChanged($))).then(() => watchTree($)))
}

function stopTimers($: EngineInterface): void {
  gitPoll?.cancel()
  gitPoll = null
  // buttons.ts keeps the age tick to itself; with Age off for the call, syncAgeTick cancels it and starts none.
  const age = settings.showAge
  settings.showAge = false
  syncAgeTick($)
  settings.showAge = age
  tree.watcher?.stop()
  tree.watcher = null
}

// Ramzi's patch: off closes the pane and stops the timers here, as its own close request does;
// on resumes them, and the pane stays closed until the person opens it.
async function goOff($: EngineInterface): Promise<void> {
  stopTimers($)
  await closeTree($)
  // The Preview tab is the mod's pane too.
  await closeTab($)
  await markShown($, false).catch(() => undefined)
}

// Ramzi's patch: the start's own work, run when the mod is on; a start while it is off runs it
// when the switch goes on (opening false), and then the pane stays closed until asked for.
async function boot($: EngineInterface, opening: boolean): Promise<void> {
  booted = true
  settings.noDock = !opening || startOff
  guarding.outside = []
  working.workTouches = []
  working.workLast = 0
  guarding.guardsLoaded = null
  void loadGuards($)
  tree.cached ??= { ...emptyTree(''), ...(await $.state.get(TREE)).value }
  if (settings.transparentAsked) {
    const version = await $.session.version().then(v => v.version, () => '')
    if (canClearPane(version)) clearPane()
    else void $.ui.toast(`File Tree: Transparent background needs Claude Code ${CLEAR_PANE_VERSION} or newer`)
  }
  if (settings.palette.unknown.length) void $.ui.toast(`File Tree palette: ignored ${settings.palette.unknown.join(' ')}; use key=#hex with fg, bg, accent, muted, urgent, selection, hover, jump, added, modified, renamed, add or del`)
  const windows = (await $.env.get('OS')) === 'Windows_NT'
  useDrives(windows)
  machine.inTmux = !windows && Boolean(await $.env.get('TMUX'))
  machine.inHerdr = !windows && Boolean(await $.env.get('HERDR_ENV'))
  await loadCloud($)
  pics.pictureSession = (await $.session.id()).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64) || 'session'
  pics.pictureBase = ((await $.env.get('XDG_RUNTIME_DIR')) || (await $.env.get('TMPDIR')) || '/tmp').replace(/\/+$/, '') || '/'
  machine.home = posix(((await $.env.get('HOME')) || (await $.env.get('USERPROFILE')) || '').replace(/[\\/]+$/, ''))
  vcs.activityId = Math.max(vcs.activityId, ...(await activities($)).map(a => a.id))
  void (async () => {
    const ready = (async () => {
      machine.pointer = await finePointerOk($)
      const termProgram = await $.env.get('TERM_PROGRAM')
      machine.kittyTerm = !windows && !machine.inTmux && !machine.inHerdr && (termProgram === 'ghostty' || Boolean(await $.env.get('KITTY_WINDOW_ID')) || /kitty|ghostty/.test((await $.env.get('TERM')) ?? ''))
      if (settings.treemapSetting === 'image' || (settings.treemapSetting === 'auto' && machine.kittyTerm)) {
        machine.cellPx = await cellPixels($)
        if (termProgram === 'ghostty') machine.termColors = await ghosttyColors($)
      }
      try {
        const remote = Boolean((await $.env.get('SSH_CONNECTION')) || (await $.env.get('SSH_TTY')))
        machine.noNerd = !remote && (windows || (await fontState($, NERD_PROBE)) !== 'ok')
      } catch {
        machine.noNerd = true
      }
      await readConfig($).catch(() => undefined)
    })()
    const t = await get($)
    if (t.flashOn) await patch($, () => ({ flash: [], flashDim: [], flashOn: false, flashTones: {} }))
    if (t.preview) await patch($, () => ({ preview: '', previewTop: 0 }))
    await setActivities($, cur => cur.map(a => (a.state === 'running' ? { ...a, state: 'failed', label: `${a.kind} interrupted` } : a)))
    if (!machine.startCwd) machine.startCwd = await cwdOf($)
    const cwd = await startOf($)
    // Ramzi's patch: the pane opens after the Mods pane, whose tab is the left-most, at its place in
    // PANE_ORDER (paneStartDelay, platform.ts).
    const opening = Promise.all([ready, new Promise<void>(r => $.clock.after(paneStartDelay(PANE), () => r()))]).then(() => undefined)
    const shown = !t.root || t.nodes.length === 0 || (tree.follow && t.root !== cwd) ? reset($, cwd, false, opening) : opening.then(() => (settings.noDock ? undefined : openPane($, t.root)))
    await ready
    if (!power.off) startTimers($)
    await shown
    // Switched off while the start was still opening the tree.
    if (power.off) await goOff($)
  })()
}

async function setOff($: EngineInterface, value: boolean): Promise<void> {
  if (value === power.off) return
  power.off = value
  // The strip above the prompt reads the switch; it redraws only on an invalidate.
  void $.ui.invalidate('ui.render')
  if (value) await goOff($)
  else if (booted) startTimers($)
  else await boot($, false)
}

async function switchPoll($: EngineInterface): Promise<void> {
  await setOff($, await readOff($))
  await serveAsks($, power.off)
}

export const register: Register = (on, options) => {
  readOptions(options)
  startOff = options?.start === 'off'
  on('session.start', async ($, e, next) => {
    // Registered while off too, so /filetree can say the mod is off.
    await $.command.register({ name: 'filetree', description: 'Show or hide the file tree; args: [path | open | keys] (no path = cwd, open = never hide, keys = bind alt+l / alt+h to move the keys to and from the tree)', immediate: true })
    // Ramzi's patch: before the tree opens, so its own open writes the marker after this start.
    await startAsks($).catch(() => undefined)
    power.off = await readOff($)
    askPoll?.cancel()
    askPoll = $.clock.every(ASK_POLL_MS, () => void switchPoll($).catch(() => undefined))
    if (power.off) {
      booted = false
      settings.noDock = true
      await goOff($)
    } else await boot($, true)
    return next(e)
  })

  on('config.set', async ($, e, next) => {
    if (power.off) return next(e)
    const result = await next(e)
    if (e.key === 'theme' || isButtonKey(e.key)) await readConfig($).catch(() => undefined)
    return result
  })

  on('command.run', { command: 'filetree' }, async ($, e) => {
    if (power.off) return { text: 'File Tree is off. Turn it on with /mods.' }
    const given = (e.args ?? '').trim()
    if (given === 'keys') return { text: await bindKeys($) }
    const mine = given ? undefined : (await $.ui.panes().catch(() => [])).find(p => p.id === PANE)
    if (mine?.isShown) {
      await closeTree($)
      return { text: 'File tree closed.' }
    }
    const terminal = await $.session.surfaces().then(s => s.includes('terminal'), () => true)
    if (terminal && !e.presentation.isFullscreen) return { text: 'File Tree shows in the sidebar, which needs the fullscreen layout. Run /tui fullscreen, then /filetree.' }
    if (terminal && e.presentation.columns < 110) return { text: 'File Tree shows in the sidebar, which needs a terminal at least 110 columns wide. Widen it, then run /filetree.' }
    const arg = given === 'open' ? '' : given
    // Ramzi's patch: a bare open is openBare, which the switchboard's open request runs too.
    if (!arg) return { text: `File tree on ${shortPath(await openBare($, given !== '' || mine?.isPlaced === true))} (opens on the folder the session started in).` }
    settings.noDock = false
    tree.follow = false
    const root = resolve(await cwdOf($), arg, machine.home)
    await reset($, root, true)
    return { text: `File tree on ${shortPath(root)}.` }
  })

  on('tool.call', async ($, e, next) => {
    if (power.off) return next(e)
    const tool: string = e.tool
    const shell = tool === 'Bash' || tool === 'PowerShell'
    if (e.tool !== 'Edit' && e.tool !== 'Write' && e.tool !== 'NotebookEdit' && !shell) return next(e)
    const command = shell && has(e, 'command') && typeof e.command === 'string' ? e.command : ''
    const cwd = shell ? await cwdOf($) : ''
    const actions = gitActions(command)
    const quiet = !actions.length && readOnly(command)
    const since = await sinceNow($)
    const before = actions.some(a => a.verb === 'commit') ? await get($) : null
    const head = before?.top ? await headOf($, before.root) : ''
    const pending: Pending | null = actions.length ? { actions, ids: await startGit($, actions), command, head } : null
    // Ramzi's patch: a Write to a path that is not there yet creates the file, which its dot shows apart from a modification.
    const made = !shell && 'file_path' in e && typeof e.file_path === 'string' && !(await exists($, posix(e.file_path)))
    let result: Awaited<ReturnType<typeof next>>
    try {
      result = await next(e)
    } catch (err) {
      if (pending) await finishGit($, pending, failAll(pending))
      throw err
    }
    if (pending && result.deny) {
      const ids = pending.ids
      void setActivities($, cur => cur.filter(a => !ids.includes(a.id)))
    }
    if (result.deny || (result.isError && !shell)) {
      return result
    }
    if (shell) {
      const out = bashOutputOf(result.isError ? undefined : result.result)
      const reads = settings.showReads ? readTargets(command, cwd, out.stdout, machine.home) : []
      const job: Job = { actions: [], since, initRepo: actions.some(a => a.init), readOnly: quiet || result.isReadOnly === true }
      if (out.backgroundTaskId) vcs.background.set(out.backgroundTaskId, { p: pending, job, reads })
      else void (async () => {
        const results = pending ? await outcomes($, pending, !result.isError, out.gitOperation) : []
        if (pending) await finishGit($, pending, results)
        vcs.queuedReads.push(...reads)
        scheduleScan($, { ...job, actions: proven(pending, results) })
      })()
      if (tree.follow && /(^|[;&|\s])(cd|pushd|popd)(\s|$)/.test(command)) $.clock.after(400, () => void followCwd($))
      if (!result.isError) void noteWork($, shellPaths(command, cwd, machine.home), shellWrites(command))
    } else {
      const file =
        'file_path' in e && typeof e.file_path === 'string'
          ? e.file_path
          : 'notebook_path' in e && typeof e.notebook_path === 'string'
            ? e.notebook_path
            : ''
      if (file) void touched($, [file], 'orange', settings.showWrites, made ? 'A' : 'M')
      if (file) void noteWork($, [file], true)
      if (file) void noteOutside($, file)
    }
    return result
  })

  on('tool.check', { tool: /^(Edit|Write|NotebookEdit|Bash|PowerShell)$/ }, async ($, e, next) => {
    if (power.off) return next(e)
    await loadGuards($)
    const list = allGuards(guarding.guards)
    if (!list.length) return next(e)
    const input = has(e.input, 'file_path') ? e.input.file_path : has(e.input, 'notebook_path') ? e.input.notebook_path : has(e.input, 'command') ? e.input.command : undefined
    if (typeof input !== 'string' || !input) return next(e)
    const cwd = await cwdOf($)
    if ((GUARD_TOOLS as readonly string[]).includes(e.tool)) {
      const path = resolve(cwd, posix(input), machine.home)
      const hit = await guardFor($, path)
      if (!hit) return next(e)
      return { decision: 'deny', reason: `${shortPath(hit)} is guarded in the file tree, so ${e.tool} on ${shortPath(path)} is refused. Leave it alone, or ask the user to unguard it with x in the tree.` }
    }
    const hit = guardIn(input, list, cwd, machine.home)
    if (!hit) return next(e)
    const verdict = await next(e)
    if (verdict.decision === 'deny') return verdict
    return { decision: 'ask', decider: 'person', reason: `This command names ${shortPath(hit)}, which is guarded in the file tree. The check only reads the command text, so it can be a false alarm and can miss a path the command builds itself.` }
  })

  on('tool.call', { tool: 'Read' }, async ($, e, next) => {
    if (power.off) return next(e)
    const result = await next(e)
    if (result.deny || result.isError || e.tool !== 'Read') return result
    void noteWork($, [posix(e.file_path)], false)
    if (!settings.showReads) return result
    void touched($, [posix(e.file_path)], 'purple', true)
    return result
  })

  for (const tool of [/^Grep$/, /^Glob$/])
    on('tool.call', { tool }, async ($, e, next) => {
      if (power.off) return next(e)
      const result = await next(e)
      if (result.deny || result.isError) return result
      const names = strings(has(result.result, 'filenames') ? result.result.filenames : undefined)
      if (names.length === 0) return result
      const cwd = await cwdOf($)
      void noteWork($, names.slice(0, 40).map(f => resolve(cwd, posix(f), machine.home)), false)
      if (!settings.showReads) return result
      void touched($, names.map(f => resolve(cwd, posix(f), machine.home)), 'purple', true)
      return result
    })

  on('turn.start', async (_$, e, next) => {
    if (power.off) return next(e)
    if (!e.agentId) working.mainBusy = true
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (power.off) return next(e)
    const result = await next(e)
    if (!e.agentId) {
      working.mainBusy = false
      void considerWork($)
    }
    return result
  })

  // It acts only on messages from the tree's own pane, which is closed and refuses to open while the
  // mod is off, so then it passes every message on untouched; the module loader refuses a wrapper,
  // since onMessage is a function expression in another file.
  on('ui.message', onMessage)
  // Ramzi's patch: in a cloud session, which draws no Client, a pane button or a row is a Button, and its
  // press comes here by its key and takes the path its click layer's message takes in onMessage.
  on('ui.press', { requestId: PANE, element: /^(button-|press:)/ }, async ($, e, next) => {
    if (power.off) return next(e)
    if (e.element.startsWith(PRESS)) await pressRow($, e.element.slice(PRESS.length), {}, e.surface)
    else await pressButton($, e.element.slice('button-'.length))
    return { element: e.element }
  })

  on('session.end', async ($, e, next) => {
    await endAsks($).catch(() => undefined)
    // Ramzi's patch: the dots on Claude's changes last as long as the session, so the next one starts clean.
    if (tree.cached && Object.keys(tree.cached.edits ?? {}).length) await $.state.set(TREE, { ...tree.cached, edits: {} }).catch(() => undefined)
    tree.cached = null
    guarding.guards = {}
    guarding.guardsLoaded = null
    tree.watcher?.stop()
    tree.watcher = null
    tree.snapshot?.cancel()
    tree.snapshot = null
    const result = await next(e)
    if (pics.sessionDir) {
      const dir = pics.sessionDir
      pics.sessionDir = ''
      pics.pictures.clear()
      await $.process.run(['sh', '-c', CLEAN, 'sh', dir], { timeoutMs: 10_000 }).catch(() => undefined)
    }
    if (!power.off && (e.reason === 'clear' || e.reason === 'resume' || e.reason === 'other')) {
      settings.noDock = options?.start === 'off'
      $.clock.after(0, () => void settleRoot($).then(() => applyStart($)))
    }
    return result
  })

  // Ramzi's patch: the switchboard's eye follows an open or a close these hooks hear (/filetree, the
  // tab's ✕) at once, and the rest from the 3 s poll (asks.ts). They run while the mod is off too:
  // they only keep the eye's marker true to the pane.
  on('ui.open', async ($, e, next) => {
    const result = await next(e)
    if (e.id === PANE) await markShown($, true).catch(() => undefined)
    return result
  })

  on('ui.close', async ($, e, next) => {
    // Ramzi's patch: the Preview tab's ✕; it opens again only on demand (previewtab.tsx).
    if (e.id === PREVIEW) tab.open = false
    if (e.id === PANE && zjump.on) jumpClose($)
    if (e.id === PANE) {
      ui.shortcutsShown = settings.shortcutsSetting === 'always'
      ui.shortcutsTop = 0
    }
    const result = await next(e)
    if (e.id === PANE) await markShown($, false).catch(() => undefined)
    return result
  })

  on('ui.focus', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    if (power.off) return next(e)
    if (zjump.on && e.origin.kind === 'person' && (e.element === 'jump-up' || e.element === 'jump-down')) {
      await jumpKey($, e.element === 'jump-up' ? 'up' : 'down')
      return {}
    }
    const result = await next(e)
    void sync($)
    return result
  })

  on('ui.scroll', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    if (power.off) return next(e)
    if (ui.nativeScroll) return next(e)
    const t = await get($)
    if (t.preview) {
      await scrollPreview($, Math.sign(e.by) * Math.max(3, Math.abs(e.by)))
      return {}
    }
    if (t.split && previewing.overPeek) {
      scrollSplit($, previewing.peekTop + Math.sign(e.by) * Math.max(3, Math.abs(e.by)))
      return {}
    }
    if (ui.shortcutsShown && !zjump.on) {
      scrollShortcuts($, Math.sign(e.by) * Math.max(3, Math.abs(e.by)))
      return {}
    }
    if (grepOn(t) && grep.rows.length) {
      await grepMove($, Math.sign(e.by) * Math.max(3, Math.abs(e.by)))
      return {}
    }
    const to = Math.max(0, Math.min(ui.view.max, (t.scroll ?? ui.view.from) + Math.sign(e.by) * Math.max(3, Math.abs(e.by))))
    if (to !== t.scroll) await patch($, () => ({ scroll: to }))
    return {}
  })

  on('prompt.submit', async ($, e, next) => {
    if (power.off) return next(e)
    void settleBackground($, e.text)
    if (!(await followCwd($))) void sync($)
    const t = await get($)
    const context = [...(e.context ?? [])]
    // Ramzi's patch: the note names what the strip above the prompt shows, hidden or not (referenced.tsx).
    const note = noteOf((await referenced($, t)).ids)
    if (note) context.push(note)
    const mentions = [...e.text.matchAll(/@([^\s"'`]+)/g)]
      .map(m => (m[1] ?? '').replace(/[.,;:!?)]+$/, ''))
      .filter(Boolean)
      .map(p => resolve(t.root, p, machine.home))
      .filter(p => inside(t.root, p))
    if (mentions.length) {
      void (async () => {
        const found: string[] = []
        for (const p of mentions) {
          try {
            await $.fs.stat(p)
            found.push(p.replace(/\/$/, ''))
          } catch {
            continue
          }
        }
        if (found.length) await reveal($, found)
      })()
    }
    return next(context.length ? { ...e, context } : e)
  })

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    if (power.off) return next(e)
    const narrow = e.component === 'AssistantMessage' && e.surface === 'terminal' ? narrowEmoji(e.props.text) : null
    const drawn = await next(narrow !== null && e.component === 'AssistantMessage' && narrow !== e.props.text ? { ...e, props: { ...e.props, text: narrow } } : e)
    if (e.component !== 'AssistantMessage' || e.props.isSummary || (e.surface !== 'terminal' && e.surface !== 'desktop') || !fileRefs(e.props.text).length) return drawn
    const t = await get($)
    if (!t.root) return drawn
    const refs = await refsIn($, e.props.text, t.root, await cwdOf($))
    if (!refs.length) return drawn
    const { Box, Markdown } = $.ui.resolve(e)
    const links = refs.map(r => ({ href: refHref(r), label: `${relative(t.root, r.path)}:${r.line}${r.end > r.line ? `-${r.end}` : ''}` }))
    return (
      <Box flexDirection="column">
        {drawn}
        <Markdown key="file-tree-refs" dimColor text={`in the file tree: ${links.map(l => `[${l.label.replace(/[[\]]/g, '\\$&')}](${l.href})`).join('  ')}`} pressableLinks={links.map(l => l.href)} onLinkPress={(link, p) => void openRef($, link.href, p.surface)} />
      </Box>
    )
  })

  // Ramzi's patch: a strip above the prompt naming what the prompt.submit note above will name, so the
  // person sees what "this" or "these" will mean before sending. The tree's every selection change is
  // a patch (store.ts), which invalidates ui.render, so the strip follows it.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (power.off || e.component !== 'AbovePrompt' || e.props.hasSurvey || (e.surface !== 'terminal' && e.surface !== 'desktop')) return next(e)
    const row = await referencedBand($, e, await get($))
    if (!row) return next(e)
    // Other mods' bands stay above this one; Claude Code's own placeholder is never nested.
    const drawn = await Promise.resolve(next(e)).catch(() => null)
    const rest = drawn && typeof drawn === 'object' && (drawn as { type?: string }).type !== 'engine' ? drawn : null
    const { Box } = $.ui.resolve(e)
    return (
      <Box flexDirection="column">
        {rest as never}
        {row}
      </Box>
    )
  })

  // The strip's desktop click layers (a chip's ✕, +N more, the popup's controls, its eye) and the eye
  // left of Name in the pane's column header. Registered after onMessage, which passes every message
  // but the pane's rows, hits and header buttons on to here.
  on('ui.message', { element: /^(ref-|strip-eye$)/ }, async ($, e, next) => {
    if (power.off) return next(e)
    if (e.element === 'strip-eye') {
      if (has(e.data, 'press') && e.data.press === true) await setStripHidden($, !strip.hidden)
      return {}
    }
    return (await bandMessage($, e.element, e.data)) ? {} : next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    if (power.off || (e.surface !== 'terminal' && e.surface !== 'desktop')) return next(e)
    return renderPane($, e)
  })

  // Ramzi's patch: the desktop's Preview tab, its own pane beside the tree, and its buttons' presses.
  on('ui.render', { component: 'Pane', requestId: PREVIEW }, async ($, e, next) => {
    if (power.off || (e.surface !== 'terminal' && e.surface !== 'desktop')) return next(e)
    return renderTab($, e)
  })

  on('ui.message', { requestId: PREVIEW }, async ($, e, next) => {
    if (power.off) return next(e)
    await tabMessage($, e.element, e.data)
    return {}
  })

  // In a cloud session, with no Client, a header button of the tab is a Button whose press comes here by
  // its key and takes the path its click layer's message takes.
  on('ui.press', { requestId: PREVIEW, element: /^button-pv-/ }, async ($, e, next) => {
    if (power.off) return next(e)
    await tabPress($, e.element)
    return { element: e.element }
  })
}
