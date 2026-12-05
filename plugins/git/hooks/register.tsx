// The Git mod: one pane, "Git", with a Graph tab (how far the checked-out branch is ahead of and behind
// main, Ramzi's branches in coloured lanes with their PRs), a PRs tab (his open PRs across every repo,
// filtered and sorted) and a Commit tab (the commit double-clicked last, with its diff). It reads git and GitHub through git.ts alone, and writes nothing but a
// `git fetch` from its refresh button. A commit picked in the graph is named in the next message, as
// File Tree's selection is: the one thing it adds to what Claude reads.
import type { EngineInterface, Register, Timer } from 'claude-code'
import { loadGraph, loadPrs, loadRepos, noteEdit } from './load'
import { OFF_LINE, renderBand, renderPane } from './pane'
import { appendLog, endPane, findPaths, frontWatch, inVsCode, loadCloud, markPane, paneTurn, readSwitches, servePane, startPane } from './platform'
import { pick, pickCommit, press, toggleMenu } from './press'
import { TITLE, get, run, set } from './state'

const NAME = 'git'
// The switchboard's file and this chat's open and close requests are read this often.
const SWITCH_POLL_MS = 3000
// While the pane is open, the graph and the PRs are read again this often: two `gh` calls, well within
// GitHub's hourly limit. The refresh button reads at once, and fetches first.
export const REFRESH_MS = 5 * 60_000
// An edit or a git command waits this long for others before the graph is read again.
const SETTLE_MS = 1500

let off = false
let switchTimer: Timer | null = null
let refreshTimer: Timer | null = null
let settleTimer: Timer | null = null
let starting = false

async function log($: EngineInterface, where: string, err: unknown) {
  await appendLog($, NAME, `${where}: ${err instanceof Error ? err.message : String(err)}`)
}

const paneUp = ($: EngineInterface) => $.ui.panes().then(ps => ps.some(p => p.id === 'git'), () => false)

// The first drawing after an open reads everything; later ones draw what was read.
async function ensureLoaded($: EngineInterface): Promise<void> {
  if (starting || off) return
  starting = true
  try {
    if (!run.repos.length) await loadRepos($)
    const graphAt = await get($, 'graphAt')
    const prsAt = await get($, 'prsAt')
    await Promise.all([graphAt ? null : loadGraph($), prsAt ? null : loadPrs($)])
  } catch (err) {
    await log($, 'load', err)
  } finally {
    starting = false
  }
}

// An open writes the marker the Mods pane's eye reads, since a ui.open hook does not hear an open its
// own timer makes.
async function openPane($: EngineInterface) {
  await $.ui.open({ id: 'git', title: TITLE })
  run.shown = true
  await markPane($, NAME, true).catch(err => log($, 'pane mark', err))
  void ensureLoaded($)
}

async function closePane($: EngineInterface) {
  await $.ui.close({ id: 'git' }).catch(() => undefined)
  run.shown = false
  await markPane($, NAME, false).catch(err => log($, 'pane mark', err))
}

// Reads the switch (Mods-1) and serves this chat's open or close request (Mods-2). Never throws.
async function readSwitch($: EngineInterface) {
  try {
    // A broken file (null) reads as on; a VS Code session reads as off.
    const next = (await inVsCode($)) || (await readSwitches($))?.[NAME] === false
    if (next !== off) {
      off = next
      run.off = next
      await set($, 'off', next)
      $.ui.invalidate('ui.render')
      if (next) {
        settleTimer?.cancel()
        settleTimer = null
        await closePane($)
      }
    }
    await servePane(
      $,
      NAME,
      'git',
      () => (off ? Promise.resolve() : openPane($)),
      () => closePane($),
    )
  } catch (err) {
    await log($, 'switch', err)
  }
}

// The graph is read again once edits and git commands settle, while the pane is open.
function settleGraph($: EngineInterface) {
  settleTimer?.cancel()
  settleTimer = $.clock.after(SETTLE_MS, () => {
    settleTimer = null
    if (!off && run.shown) void loadGraph($).catch(err => log($, 'graph', err))
  })
}

// Every few minutes while the pane is open: the repos, the graph with its PR badges, and the PRs.
async function refreshPoll($: EngineInterface) {
  if (off || !(await paneUp($))) return
  try {
    await loadRepos($)
    await Promise.all([loadGraph($, true), loadPrs($)])
  } catch (err) {
    await log($, 'refresh', err)
  }
}

const noteOf = (p: { hash: string; repo: string; copy: string; subject: string }) => `The user's Git pane pick (what "this"/"it" means): commit ${p.hash} "${p.subject}" in ${p.repo} (${p.copy})`

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    try {
      run.home = (await findPaths($)).home
      // Build-3: the session's own folder, never the working directory a later cd moved.
      run.cwd = e.cwd || run.home
      await loadCloud($)
      await $.command.register({ name: 'git', description: 'Open the Git pane: the branch graph and your open PRs', immediate: true })
      await startPane($, NAME, 'git', await $.session.id().catch(() => '')).catch(err => log($, 'pane start', err))
      await readSwitch($)
      // After the Mods pane, whose tab is the left-most, at its turn in PANE_ORDER (Mods-2); then it
      // keeps the front while the later panes open (frontWatch, FRONT_ORDER).
      const sid = await $.session.id().catch(() => '')
      void paneTurn($, NAME).then(async () => {
        if (off) return
        await openPane($).catch(err => log($, 'open at start', err))
        frontWatch($, NAME, 'git', sid, () => $.ui.open({ id: 'git', title: TITLE, focus: true }))
      })
      switchTimer?.cancel()
      switchTimer = $.clock.every(SWITCH_POLL_MS, () => void readSwitch($))
      refreshTimer?.cancel()
      refreshTimer = $.clock.every(REFRESH_MS, () => void refreshPoll($))
      if (!off) void loadRepos($).catch(err => log($, 'repos', err))
    } catch (err) {
      await log($, 'start', err)
    }
    return next(e)
  })

  on('command.run', { command: 'git' }, async $ => {
    if (off) return { text: 'Git is off. Turn it on with /mods.' }
    await openPane($)
    return { text: 'Opened the Git pane.' }
  })

  // Follows the repo last edited in this chat, and reads the graph again after a git command.
  on('tool.call', async ($, e, next) => {
    if (off) return next(e)
    const result = await next(e)
    try {
      if (result.deny || result.isError) return result
      const input = e as unknown as { tool: string; file_path?: unknown; notebook_path?: unknown; command?: unknown }
      const path = typeof input.file_path === 'string' ? input.file_path : typeof input.notebook_path === 'string' ? input.notebook_path : ''
      if ((input.tool === 'Edit' || input.tool === 'Write' || input.tool === 'NotebookEdit') && path) {
        if (await noteEdit($, path)) settleGraph($)
      } else if (input.tool === 'Bash' && typeof input.command === 'string' && /\bgit\s/.test(input.command)) settleGraph($)
    } catch (err) {
      await log($, 'tool.call', err)
    }
    return result
  }).catch((_$, e, next) => next(e))

  // The picked commit rides with each message, as File Tree's selection does.
  on('prompt.submit', async ($, e, next) => {
    if (off) return next(e)
    const picked = await get($, 'picked')
    if (!picked) return next(e)
    return next({ ...e, context: [...(e.context ?? []), noteOf(picked)] })
  }).catch((_$, e, next) => next(e))

  // The desktop's click layers: a chip's (hit.tsx) posts { press: true }; a commit row's (rowhit.tsx)
  // posts { press: <hash> } for a left click and { menu: <hash> } for a right click.
  on('ui.message', { requestId: 'git' }, async ($, e, next) => {
    if (off) return next(e)
    const data = (e.data && typeof e.data === 'object' ? e.data : {}) as { press?: unknown; menu?: unknown; over?: unknown }
    if (typeof data.over === 'boolean') {
      // A chip's hint, shown in the tab strip's spare room while the pointer is on the chip.
      const now = data.over ? e.element : run.hovered === e.element ? '' : run.hovered
      if (now !== run.hovered) {
        run.hovered = now
        $.ui.invalidate('ui.render')
      }
    } else if (data.press === true) await press($, e.element, e.surface)
    else if (typeof data.press === 'string') await pickCommit($, data.press, false)
    else if (typeof data.menu === 'string') await toggleMenu($, data.menu)
    else return next(e)
    return {}
  })

  // A Button's press: the terminal's, a cloud session's (no Client), and the strip's ✕.
  on('ui.press', { plugin: 'git' }, async ($, e, next) => {
    if (off) return next(e)
    return (await press($, e.element, e.surface)) ? { element: e.element } : next(e)
  })

  on('ui.input', { plugin: 'git', element: 'q' }, async ($, e, next) => {
    if (off) return next(e)
    await set($, 'query', e.value)
    return { element: e.element, value: e.value }
  })

  on('ui.select', { plugin: 'git' }, async ($, e, next) => {
    if (off) return next(e)
    return (await pick($, e.element, e.value)) ? { element: e.element, value: e.value } : next(e)
  })

  // The eye's marker follows an open or a close these hooks hear (/git, the tab's ✕).
  on('ui.open', async ($, e, next) => {
    const result = await next(e)
    if (e.id === 'git') {
      run.shown = true
      await markPane($, NAME, true).catch(err => log($, 'pane mark', err))
    }
    return result
  }).catch((_$, e, next) => next(e))
  on('ui.close', async ($, e, next) => {
    const result = await next(e)
    if (e.id === 'git') {
      run.shown = false
      await set($, 'menu', '')
      await markPane($, NAME, false).catch(err => log($, 'pane mark', err))
    }
    return result
  }).catch((_$, e, next) => next(e))

  on('session.end', async ($, e, next) => {
    await endPane($, NAME).catch(err => log($, 'pane end', err))
    return next(e)
  })

  // The strip above the prompt naming the picked commit, under any other mod's strip.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (off || e.component !== 'AbovePrompt' || e.props.hasSurvey || (e.surface !== 'terminal' && e.surface !== 'desktop')) return next(e)
    const picked = await get($, 'picked')
    if (!picked) return next(e)
    const row = await renderBand($, e, picked)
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

  on('ui.render', { component: 'Pane', requestId: 'git' }, async ($, e, next) => {
    if (e.surface !== 'terminal' && e.surface !== 'desktop') return next(e)
    if (await get($, 'off')) {
      const { Text } = $.ui.resolve(e)
      return <Text dimColor>{OFF_LINE}</Text>
    }
    // A drawing writes nothing (the engine refuses it), so a first read it finds missing is started
    // from a timer, as another event.
    if (!starting && (!(await get($, 'graphAt')) || !(await get($, 'prsAt')))) $.clock.after(0, () => void ensureLoaded($))
    return renderPane($, e)
  })
}
