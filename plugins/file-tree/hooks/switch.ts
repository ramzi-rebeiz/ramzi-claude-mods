import type { EngineInterface } from 'claude-code'
import { PANE } from './consts'
import { inVsCode, readSwitches } from './platform'

// Ramzi's patch: the switchboard (/mods) turns this mod off and on in the chat that is open, as it
// does Context Inventory and Tasks and Agents, by writing "file-tree": false into switches.json in
// <config>/mods; `claude plugin disable` would only take effect in the next chat. The mod reads the
// key at the start and on its 3 s ask poll, and while it is off every hook passes its event on
// untouched (register.tsx).
export const power = { off: false }

// A missing or broken file, or a missing key, means on: only an explicit false turns the mod off.
export async function readOff($: EngineInterface): Promise<boolean> {
  return (await inVsCode($)) || (await readSwitches($))?.[PANE] === false
}
