import type { ClientModule } from 'claude-code'

// `count` is set on the probe laid over the tree's rows, so the hooks can tell how tall one row is;
// the window's own probe leaves it out.
export type FitProps = { count?: number }
type Local = { ref: { sent: string } }

// Ramzi's patch: the desktop tree scrolls its own window of rows, so it must know how many rows fit
// under the fixed search bar. Only the surface knows a region's height, so this reports it, and only
// when the height changes: a new `count` arrives before the layout it belongs to, and posting it with
// the old height would report a wrong row height for one frame.
const Fit: ClientModule<FitProps, Local> = (props, surface) => {
  const { Box } = surface.elements
  let state = surface.state
  if (state === undefined) {
    state = { ref: { sent: '' } }
    surface.setState(state)
  }
  const ref = state.ref
  const sent = String(surface.rows)
  if (surface.rows > 0 && sent !== ref.sent) {
    ref.sent = sent
    surface.post(props.count === undefined ? { rows: surface.rows } : { rows: surface.rows, count: props.count })
  }
  return <Box width="100%" height="100%" />
}

export default Fit
