import type { ClientModule } from 'claude-code'

// Ramzi's patch: a transparent layer over a drawn control on the desktop app (an eye, a switch),
// since a Button holds only text. A left click posts { press: true }, which the hooks handle as a
// press of the same key. It reports nothing about the pointer: the grey under it is the surface's own
// hover, which swaps a look drawn beside the plain one without a hook round trip, so it shows at once.
// Kept identical in every mod that has it.
const Hit: ClientModule<{ id: string }> = (_props, surface) => {
  const { Box } = surface.elements
  surface.onPointer(e => {
    if (e.type === 'up' && (e.button ?? 'left') === 'left') surface.post({ press: true })
  })
  return <Box width="100%" height="100%" />
}

export default Hit
