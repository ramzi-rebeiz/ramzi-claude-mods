import type { EngineInterface } from 'claude-code'
import { settings, tree, zjump } from './state'
import { PANE } from './consts'
import { startOf } from './util'
import { reset } from './root'
import { jumpClose } from './jump'
import { endPane, findPaths, markPane, servePane, startPane } from './platform'

// Ramzi's patch: the switchboard's eye (/mods) opens and closes this pane in one chat, as it does
// Ben AI's pane mods, through the same code: platform.ts's startPane, servePane and markPane, which
// every mod carries as one byte-identical file (scripts/check-mods.py SHARED). This file only says
// what opening and closing the tree means.

// Writes or removes the marker only when it changes: every write a poll made redrew the desktop app.
export async function markShown($: EngineInterface, up: boolean): Promise<void> {
  await markPane($, PANE, up)
}

// A session's start or a reload: a request left from before is dropped, so nothing opens by itself,
// and the marker says what the engine's record of this plugin's open panes says.
export async function startAsks($: EngineInterface): Promise<void> {
  await findPaths($)
  await startPane($, PANE, PANE, await $.session.id().catch(() => ''))
}

export async function endAsks($: EngineInterface): Promise<void> {
  await endPane($, PANE)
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
// and closes, the start's open among them. While the mod is off (register.tsx) an open request is used
// up and opens nothing, as the other switchable mods do.
export async function serveAsks($: EngineInterface, off = false): Promise<void> {
  await servePane(
    $,
    PANE,
    PANE,
    async () => {
      if (off) return
      await openBare($, false, true)
      await markShown($, true)
    },
    async () => {
      await closeTree($)
      await markShown($, false)
    },
  )
}
