import type { EngineInterface, UiScrollInput, UiScrollResult } from 'claude-code'
import { ui } from './state'
import { get, patch } from './store'
import { PANE } from './consts'

// Ramzi's patch: the desktop tree scrolls its own window of rows under a search bar and headings that
// never move. The pane is one row taller than its body at each end and held on the row above the top
// (offset DESK_SLACK), so the app, which sends the wheel only where the pane itself could move, sends it
// both ways; the hook moves the tree's window instead and puts the pane back.
export const DESK_SLACK = 1
// A wheel tick moves this many rows, as the app's own scroll does.
const ROWS_A_TICK = 3

// When the last hold was asked: a render that finds the pane off its offset asks again only after a
// moment, so a burst of renders asks once, and a hold lost to a closed pane never blocks the next.
let heldAt = 0

// Brings the pane onto its held offset when it is anywhere else (a new pane starts at 0, showing the
// spare row above the top), after the render that found it there.
export function holdPane($: EngineInterface, offset: number): void {
  if (offset === DESK_SLACK || Date.now() - heldAt < 300) return
  heldAt = Date.now()
  $.clock.after(0, () => {
    void $.ui.scroll({ to: { key: 'head' }, in: PANE, block: 'start' }).catch(() => undefined)
  })
}

export async function deskScroll($: EngineInterface, e: UiScrollInput, next: (e: UiScrollInput) => Promise<UiScrollResult>): Promise<UiScrollResult> {
  // The plugin's own move (holdPane) lands the pane on its held offset.
  if (e.origin.kind !== 'person') return next({ ...e, offset: DESK_SLACK })
  const rows = e.by === 0 ? 0 : Math.sign(e.by) * Math.max(1, Math.round(Math.abs(e.by) * ROWS_A_TICK))
  const t = await get($)
  const to = Math.max(0, Math.min(ui.view.max, (t.scroll ?? ui.view.from) + rows))
  if (to !== t.scroll) await patch($, () => ({ scroll: to }))
  return next({ ...e, offset: DESK_SLACK })
}
