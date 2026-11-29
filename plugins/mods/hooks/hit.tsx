import type { ClientModule } from 'claude-code'

// Ramzi's patch: a transparent layer over a drawn switch or eye on the desktop app. A left
// click posts { press: true } to the pane, which handles it as a press of the same key.
const Hit: ClientModule<{ id: string }> = (_props, surface) => {
  const { Box } = surface.elements
  surface.onPointer(e => {
    if (e.type === 'up' && (e.button ?? 'left') === 'left') surface.post({ press: true })
  })
  return <Box width="100%" height="100%" />
}

export default Hit
