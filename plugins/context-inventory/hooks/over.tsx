import type { ClientModule } from 'claude-code'

// Ramzi's patch: laid over the Context files window, it tells the hooks whether the pointer is over
// it, so a wheel tick there moves the window and one anywhere else scrolls the pane. A Client hears
// no wheel itself, and the pane's ui.scroll pointer counts code-font cells while the rows above
// (40 px logo tiles, 24 px rows) do not, so the window's place in the body cannot be worked out.
type Local = { ref: { over: boolean; unpoint?: () => void } }

const Over: ClientModule<Record<string, never>, Local> = (_props, surface) => {
  const { Box } = surface.elements
  let state = surface.state
  if (state === undefined) {
    state = { ref: { over: false } }
    surface.setState(state)
  }
  const ref = state.ref
  ref.unpoint ??= surface.onPointer(e => {
    // A held button's moves reach the region past its edges; those are not over it.
    const inside = e.type !== 'leave' && e.x >= 0 && e.y >= 0 && (!surface.columns || e.x < surface.columns) && (!surface.rows || e.y < surface.rows)
    if (inside === ref.over) return
    ref.over = inside
    surface.post({ over: inside })
  })
  return <Box width="100%" height="100%" />
}

export default Over
