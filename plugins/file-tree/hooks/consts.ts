// Ramzi's patch: the plugin id is file-tree (filetree until 2026-11-29); its command stays /filetree.
export const PANE = 'file-tree'
export const BRANCH_ROW = '#branch'
export const DOUBLE_MS = 450
export const SPIN_MS = 400
export const OUTSIDE = 'writes outside the repo'
export const ROOT_PRESS = '\u0000root'
// The key prefix of a row's Button in a cloud session, which has no click layer for the row (look.tsx).
export const PRESS = 'press:'

// The same delay as the other mods' platform.ts PANE_START_DELAY_MS: File Tree opens its pane at a
// session's start this long after the Mods pane, whose tab is then the left-most.
export const PANE_START_DELAY_MS = 800
