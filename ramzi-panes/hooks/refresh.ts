import type { EngineInterface, Timer } from 'claude-code'

import { BRANCHES, refreshBranches } from './branches'

/**
 * The Branches pane reads the repos again a moment after a Bash command that
 * names git ends; one timer folds a burst of commands into one read. Only an
 * open pane is read.
 */
let pending: Timer | null = null

export function scheduleRefresh($: EngineInterface): void {
  pending?.cancel()
  pending = $.clock.after(1500, () => {
    pending = null
    void (async () => {
      const open = new Set((await $.ui.panes()).map(p => p.id))
      if (open.has(BRANCHES)) await refreshBranches($)
    })()
  })
}
