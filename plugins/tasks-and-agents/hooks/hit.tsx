import type { ClientModule } from 'claude-code'

// Ramzi's patch: a transparent layer over a drawn control on the desktop app (an eye, a switch),
// since a Button holds only text. A left click posts { press: true }, which the hooks handle as a
// press of the same key; the pointer coming and going posts { over }, so the control redraws itself
// grey under the pointer (a revealed copy laid over it drew offset in the band). Kept identical in
// every mod that has it.
const Hit: ClientModule<{ id: string }, { over: boolean }> = (_props, surface) => {
  const { Box } = surface.elements
  surface.onPointer(e => {
    if (e.type === 'up' && (e.button ?? 'left') === 'left') surface.post({ press: true })
    else if (e.type === 'enter' || e.type === 'leave') {
      const over = e.type === 'enter'
      if (over === Boolean(surface.state?.over)) return
      surface.setState({ over })
      surface.post({ over })
    }
  })
  return <Box width="100%" height="100%" />
}

export default Hit
