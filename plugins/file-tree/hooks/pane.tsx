import type { EngineInterface, RenderElement } from 'claude-code'
import { type PaneEvent, lookOf } from './look'
import { settings, zjump, ui, machine, grep } from './state'
import { PANE } from './consts'
import { jumpBlurCancel, jumpClose } from './jump'
import { previewPane } from './previewpane'
import { layoutOf } from './layout'
import { toolbarOf, headerBar } from './toolbar'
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
import { backdropSvg } from './svg'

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
  const { t, Box, Text, Client, Svg, desk, ground, rowColors, room, grepping, inSet, specs, bar, headerRow, headerRule, overlay, keyRows, deskShortcuts } = f
  // Ramzi's patch: once the tree scrolls past the search bar, the bar is drawn at the top of the
  // window instead, over an opaque strip, and a one-row slot keeps its place so nothing below moves.
  // The engine moves the window and redraws in one step, so the bar never trails the scroll.
  const offset = e.props.scroll?.offset ?? 0
  const above = 1 + (t.top ? (t.branch ? 1 : 0) : settings.showHints ? 1 : 0) + (settings.searchGap ? 1 : 0)
  const stuck = desk && Svg && ui.nativeScroll && offset > above
  // The column headings ride with the bar, so they stay in view too.
  const headers = <>{settings.sortHeader ? headerRow() : null}{settings.sortHeader ? headerRule() : settings.searchGap ? <Text key="gap-below"> </Text> : null}</>
  const stuckRows = 1 + (settings.sortHeader ? 2 : settings.searchGap ? 1 : 0)
  return (
    <Box flexDirection="column" minHeight={Math.max(1, e.props.scroll?.bodyRows ?? 1)} backgroundColor={ground}>
      {headerBar($, f)}
      {settings.splitAt === 'top' ? split : null}
      {branchRow(f)}
      {gitHint(f)}
      {settings.searchGap ? <Text key="gap-above"> </Text> : null}
      {stuck ? <Box key="search-slot" height={stuckRows} /> : searchBar($, f)}
      {stuck ? null : headers}
      {desk ? (overlay ? deskShortcuts() : deskTree(f)) : (
        <Client
          key="rows"
          module="./rows.tsx"
          props={overlay ? { rows: keyRows.slice(ui.shortcutsTop, ui.shortcutsTop + room), active: '', ...rowColors, pointer: machine.pointer } satisfies RowsProps : { rows: specs, active: zjump.on ? (zjump.rows[zjump.sel] ?? "") : grepping ? (grep.rows[grep.sel] ? grepId(grep.rows[grep.sel] as GrepHit) : '') : inSet.has(t.cursor) ? t.cursor : '', ...rowColors, pointer: machine.pointer, ...(bar ? { bar } : {}) } satisfies RowsProps}
        />
      )}
      <Box flexGrow={1} />
      {settings.splitAt === 'bottom' ? split : null}
      {activityRow(f)}
      {footerBar($, f)}
      {hotkeys($, f)}
      {stuck ? (
        <Box key="search-stuck" position="absolute" top={offset} left={0} right={0} height={stuckRows} flexDirection="column">
          <Box key="search-stuck-ground" position="absolute" top={0} left={0} right={0} bottom={0} overflow="hidden">
            <Svg key="search-stuck-strip" source={backdropSvg(96)} alt="search bar background" width={4000} height={96} />
          </Box>
          {/* Absolute too, and after the strip: the engine paints an absolute box over the absolute
              boxes before it, and a box in the flow (or only relative) could draw under the strip,
              which hid the field and its icon while the toggles, each relative, showed. */}
          <Box key="search-stuck-body" position="absolute" top={0} left={0} right={0} flexDirection="column">
            {searchBar($, f)}
            {headers}
          </Box>
        </Box>
      ) : null}
    </Box>
  )
}
