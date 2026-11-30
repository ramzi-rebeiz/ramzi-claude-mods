import type { EngineInterface, RenderElement } from 'claude-code'
import { type PaneEvent, lookOf } from './look'
import { settings, zjump, ui, machine, grep } from './state'
import { PANE } from './consts'
import { jumpBlurCancel, jumpClose } from './jump'
import { previewPane } from './previewpane'
import { layoutOf } from './layout'
import { toolbarOf, headerBar, moreList } from './toolbar'
import { gridOf } from './cells'
import { columnsOf } from './columns'
import { specsOf } from './specs'
import { deskRowsOf, deskTree } from './deskrows'
import { peekPane } from './peekpane'
import { footerOf, activityRow, footerBar, hotkeys } from './footer'
import { branchRow, gitHint } from './branch'
import { searchBar } from './searchbar'
import type { RowsProps } from './rows'
import { grepId, type GrepHit } from './grep'
import type { FitProps } from './fit'
import { DESK_SLACK, holdPane } from './deskscroll'

const JUMP_BLUR_MS = 400

export async function renderPane($: EngineInterface, e: PaneEvent): Promise<RenderElement> {
  if (e.surface === 'terminal' && e.props.placement === 'inline') {
    if (e.viewport?.isFullscreen === false) {
      settings.noDock = true
      void $.ui.close({ id: PANE }).catch(() => undefined)
    }
    const { Box: Empty } = $.ui.resolve(e)
    return <Empty />
  }
  if (zjump.on) {
    zjump.focused = Boolean(e.props.isFocused)
    if (e.props.isFocused) {
      zjump.held = true
      jumpBlurCancel()
    } else if (zjump.held && !ui.jumpBlur) ui.jumpBlur = $.clock.after(JUMP_BLUR_MS, () => {
      ui.jumpBlur = null
      if (zjump.on && zjump.held && !zjump.focused) jumpClose($)
    })
  }
  // Ramzi's patch: the GitHub menu goes when the tree gives the keyboard back, the way Escape closes it in the terminal, where Escape never reaches the rows.
  if (ui.menu && e.props.isFocused) ui.menuHeld = true
  else if (ui.menu && ui.menuHeld) {
    ui.menu = null
    ui.menuHeld = false
  }
  const v = await lookOf($, e)
  if (v.t.preview) return previewPane($, v)
  const l = { ...v, ...(await layoutOf($, v)) }
  const b = { ...l, ...toolbarOf(l) }
  const g = { ...b, ...gridOf($, b) }
  const c = { ...g, ...columnsOf($, g) }
  const s = { ...c, ...specsOf(c) }
  const d = { ...s, ...deskRowsOf(s) }
  const split = await peekPane($, d)
  const f = { ...d, ...footerOf($, d) }
  const { t, Box, Text, Client, desk, ground, rowColors, room, grepping, inSet, specs, bar, headerRow, headerRule, overlay, keyRows, deskShortcuts, flush } = f
  const bodyRows = Math.max(1, e.props.scroll?.bodyRows ?? 1)
  // Ramzi's patch: the app sends the wheel to ui.scroll only while the pane itself could move that way:
  // a pane exactly the body's height got no wheel at all (0.19.0), and one with a spare row only at the
  // end got it downward only, a row a tick (0.20.0). So a spare row sits above the top and another past
  // the end, and the pane is held on the one above (DESK_SLACK, register.tsx), where both ways move.
  if (ui.deskWindow) holdPane($, e.props.scroll?.offset ?? 0)
  // Ramzi's patch: on the desktop the pane is exactly the body's height and the tree a window under the
  // search bar and headings, which the plugin moves itself (register.tsx, ui.scroll), so the bar and
  // headings stay put with nothing laid over them. A probe behind the window measures it (fit.tsx).
  const tree = ui.deskWindow ? (
    <Box key="tree-window" position="relative" flexGrow={1} flexShrink={1} minHeight={0} overflow="hidden" flexDirection="column" justifyContent={flush ? 'flex-end' : 'flex-start'}>
      <Box key="fit-box" position="absolute" top={0} left={0} right={0} bottom={0}>
        <Client key="fit" module="./fit.tsx" props={{} satisfies FitProps} width="100%" height="100%" />
      </Box>
      {deskTree(f)}
    </Box>
  ) : desk ? (overlay ? deskShortcuts() : deskTree(f)) : null
  return (
    <Box flexDirection="column" {...(ui.deskWindow ? { height: bodyRows + 2 * DESK_SLACK } : { minHeight: bodyRows })} backgroundColor={ground}>
      {ui.deskWindow ? <Box key="scroll-slack-top" height={DESK_SLACK} flexShrink={0} /> : null}
      {headerBar($, f)}
      {moreList(f)}
      {settings.splitAt === 'top' ? split : null}
      {branchRow(f)}
      {gitHint(f)}
      {settings.searchGap && !desk ? <Text key="gap-above"> </Text> : null}
      {searchBar($, f)}
      {settings.sortHeader ? headerRow() : null}
      {settings.sortHeader ? headerRule() : settings.searchGap ? <Text key="gap-below"> </Text> : null}
      {desk ? tree : (
        <Client
          key="rows"
          module="./rows.tsx"
          props={overlay ? { rows: keyRows.slice(ui.shortcutsTop, ui.shortcutsTop + room), active: '', ...rowColors, pointer: machine.pointer } satisfies RowsProps : { rows: specs, active: zjump.on ? (zjump.rows[zjump.sel] ?? "") : grepping ? (grep.rows[grep.sel] ? grepId(grep.rows[grep.sel] as GrepHit) : '') : inSet.has(t.cursor) ? t.cursor : '', ...rowColors, pointer: machine.pointer, ...(bar ? { bar } : {}) } satisfies RowsProps}
        />
      )}
      {ui.deskWindow ? null : <Box flexGrow={1} />}
      {settings.splitAt === 'bottom' ? split : null}
      {activityRow(f)}
      {footerBar($, f)}
      {hotkeys($, f)}
      {ui.deskWindow ? <Box key="scroll-slack" height={DESK_SLACK} flexShrink={0} /> : null}
    </Box>
  )
}
