import type { ClientModule } from 'claude-code'

// A commit row's click layer on the desktop (the shared hit.tsx takes only a left click): a left click
// posts { press: <hash> }, which picks the commit for the next message (two within the double-click
// time fill the Commit tab, press.ts), and a right click posts { menu: <hash> }, which opens its menu
// under the row. The hooks answer both in ui.message.
type Local = { ref: { id: string; off?: () => void } }
const RowHit: ClientModule<{ id: string }, Local> = (props, surface) => {
  const { Box } = surface.elements
  let state = surface.state
  if (state === undefined) {
    state = { ref: { id: props.id } }
    surface.setState(state)
  }
  const ref = state.ref
  ref.id = props.id
  ref.off ??= surface.onPointer(e => {
    if (e.type === 'down' && e.button === 'right') surface.post({ menu: ref.id })
    else if (e.type === 'up' && (e.button ?? 'left') === 'left') surface.post({ press: ref.id })
  })
  return <Box width="100%" height="100%" />
}

export default RowHit
