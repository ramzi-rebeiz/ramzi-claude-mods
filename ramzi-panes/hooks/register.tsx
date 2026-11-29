import type { Register } from 'claude-code'

import { registerBranches, startBranches } from './branches'
import { scheduleRefresh } from './refresh'
import { touchesGit } from './shared'

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await startBranches($)
    return next(e)
  })

  registerBranches(on)

  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const ran = await next(e)
    if (touchesGit(e.command)) scheduleRefresh($)
    return ran
  })
}
