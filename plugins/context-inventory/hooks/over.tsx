import type { ClientModule } from 'claude-code'

// Ramzi's patch: laid over the Context files window, it tells the hooks whether the pointer is over
// it, so a wheel tick there moves the window and one anywhere else scrolls the pane. A Client hears
// no wheel itself, and the pane's ui.scroll pointer counts code-font cells while the rows above
// (40 px logo tiles, 24 px rows) do not, so the window's place in the body cannot be worked out.
// It also takes the scroll bar's presses: a button down over the window's last BAR_COLS columns (the
// bar and the gap before it) reports where it went down and where the pointer is, as fractions of the
// window's height, until the button comes up; the hooks move the window there.
const BAR_COLS = 2

type Press = { n: number; from: number; at: number; done?: true }
type Local = { ref: { over: boolean; n: number; press?: Press; unpoint?: () => void } }

const Over: ClientModule<Record<string, never>, Local> = (_props, surface) => {
  const { Box } = surface.elements
  let state = surface.state
  if (state === undefined) {
    state = { ref: { over: false, n: 0 } }
    surface.setState(state)
  }
  const ref = state.ref
  ref.unpoint ??= surface.onPointer(e => {
    const rows = surface.rows || 1
    // Where the pointer is down the window, 0 at its top and 1 at its bottom.
    const at = Math.max(0, Math.min(1, (e.fine?.y ?? e.y + 0.5) / rows))
    // A held button's moves reach the region past its edges; those are not over it.
    const inside = e.type !== 'leave' && e.x >= 0 && e.y >= 0 && (!surface.columns || e.x < surface.columns) && (!surface.rows || e.y < surface.rows)
    let press: Press | undefined
    if (e.type === 'down' && (e.button ?? 'left') === 'left' && surface.columns && e.x >= surface.columns - BAR_COLS) {
      ref.n += 1
      ref.press = { n: ref.n, from: at, at }
      press = ref.press
    } else if (ref.press && e.type === 'move') {
      press = ref.press = { ...ref.press, at }
    } else if (ref.press && e.type === 'up') {
      press = { ...ref.press, at, done: true }
      ref.press = undefined
    }
    if (!press && inside === ref.over) return
    ref.over = inside
    // One post a frame at most, a later one replacing an earlier: each carries the whole state.
    surface.post(press ? { over: inside, bar: press } : { over: inside })
  })
  return <Box width="100%" height="100%" />
}

export default Over
