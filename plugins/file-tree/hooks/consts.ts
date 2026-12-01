// Ramzi's patch: the plugin id is file-tree (filetree until 2026-11-29); its command stays /filetree.
export const PANE = 'file-tree'
export const BRANCH_ROW = '#branch'
export const DOUBLE_MS = 450
export const SPIN_MS = 400
export const OUTSIDE = 'writes outside the repo'
export const ROOT_PRESS = '\u0000root'
// The key prefix of a row's Button in a cloud session, which has no click layer for the row (look.tsx).
export const PRESS = 'press:'
// Ramzi's patch: the id prefix of a folder's expand arrow press: it opens or closes the folder and
// leaves the cursor and the selection, so the next message's reference, as they were.
export const ARROW = 'arrow:'

// Ramzi's patch: the desktop's Preview tab, a second pane beside the tree that shows the selection's
// file (previewtab.tsx). It opens only on demand, never at a session's start (Mods-2's exception).
export const PREVIEW = 'file-preview'
