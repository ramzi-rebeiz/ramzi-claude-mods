import type { Look } from './look'
import { type Layout, DESK_ROWS } from './layout'
import type { Grid } from './cells'
import type { Columns } from './columns'
import { type Specs, ROWS_BUDGET } from './specs'
import { nodeIcon, ink, DESK, DESK_GIT, barSvg, ROW_PX, rowSvg, STEP_PX, GAP_PX, iconSvg, dotSvg, DOT_PX, guidesSvg, arrowSvg, iconSlotSvg } from './svg'
import { clean, weigh, shortPath } from './util'
import type { RowsProps } from './rows'
import { zjump, grep, ui, settings } from './state'
import { type GrepHit, grepId } from './grep'
import { dirname } from './tree'
import { entryIcon, deskIconInk } from './entry'
import type { RenderElement } from 'claude-code'
import type { Edit } from '../types'
import { ROOT_PRESS } from './consts'

const EDIT_WORDS: Record<Edit, string> = { M: 'modified', A: 'created', D: 'deleted' }

const DESK_PAGE_CHARS = 200_000
const DESK_ROW_PAGE = 1_000
const DESK_TREE_CHARS = 180_000
const DESK_TREE_NODES = 1_400
const DESK_SHIMMER_MAX = 4
const DESK_ROW_CHARS = 40

export function deskRowsOf(c: Look & Layout & Grid & Columns & Specs) {
  const { e, t, Box, Text, Client, clicks, Svg, desk, theme, tones, rowColors, accentInk, accentText, mutedInk, rowTint, rowLayer, arrowLayer, rowPress, tint, at, from, grepping, drawn, deskFrom, rowParts, tailCols, grepNote } = c
  const editInk = (k: Edit) => (k === 'D' ? ink(theme.urgent, DESK.urgent) : ink(settings.palette.git[k], DESK_GIT[k] ?? DESK.accent))
  const deskRow = (p: ReturnType<typeof rowParts>, deskShimmer: boolean) => {
    const r = p.r
    const n = p.n
    const icon = entryIcon(n, p)
    const tone = tones[p.tone]
    const iconInk = p.lit ? (tone?.solid ?? accentInk) : p.isGuard ? ink(theme.urgent, DESK.urgent) : deskIconInk(n, p.iconColor, theme)
    const strike = p.status === 'D' && n.kind !== 'dir'
    const name = p.lit && deskShimmer && clicks
      ? <Client key={`lit:${n.id}`} module="./rows.tsx" props={{ rows: [{ id: '', left: clean([{ t: n.name, sh: p.tone, b: p.isBright }]), right: [] }], active: '', activeBg: '', hoverBg: '', tones: rowColors.tones, pointer: false } satisfies RowsProps} />
      : p.lit
      ? <Text color={tone?.solid ?? accentText} bold={p.isBright || undefined} strikethrough={strike || undefined} wrap="truncate-end">{n.name}</Text>
      : <Text {...tint(p.nameColor)} strikethrough={strike || undefined} wrap="truncate-end">{p.parts.some(x => x.hit) ? p.parts.map((x, i) => (x.hit ? <Text key={`hl-${i}`} color={accentText} weight="semibold">{x.t}</Text> : x.t)) : n.name}</Text>
    // Ramzi's patch: the change dot sits right after the name, the folder's count beside its dot, so the eye reads name and mark together as on the terminal.
    const kind = p.edit ?? p.held?.kind
    const mark = kind ? (
      <Box key={`edit:${n.id}`} flexShrink={0} flexDirection="row" alignItems="center">
        {Svg ? <Svg key={`edit-dot:${n.id}`} source={dotSvg(editInk(kind), Boolean(p.edit))} alt={p.edit ? `${EDIT_WORDS[kind]} by Claude` : `${p.held?.n ?? 0} changed by Claude below, the boldest ${EDIT_WORDS[kind]}`} width={DOT_PX} height={ROW_PX} /> : <Text color={editInk(kind)}>{p.edit ? ' ●' : ' •'}</Text>}
        {!p.edit && (p.held?.n ?? 0) > 1 ? <Text key={`edit-n:${n.id}`} dimColor tabular size="footnote">{String(p.held?.n)}</Text> : null}
      </Box>
    ) : null
    const tight = p.isLink || Boolean(mark)
    return (
      <Box key={`row:${n.id}`} position="relative" flexDirection="row" alignItems="center" {...rowTint(n.id === t.cursor, p.isPicked)}>
        {n.id === t.cursor && (e.props.isFocused || !p.isPicked) && Svg ? <Box key={`bar:${n.id}`} position="absolute" top={0} left={0} bottom={0}><Svg key={`bar-svg:${n.id}`} source={barSvg(accentInk)} alt="cursor" width={2} height={ROW_PX} /></Box> : null}
        {/* Ramzi's patch: the indent, the expand arrow and the rest of the row are three Boxes side by
            side, each with a click layer that fills only its own Box. A Box's left and width count
            columns, not pixels, so no layer is placed by an offset. The arrow's layer (arrowLayer) only
            opens or closes the folder; the indent's and the rest's are the row's, so a press on the
            arrow selects nothing, and one anywhere else selects the row. */}
        {r.depth ? (
          <Box key={`indent:${n.id}`} position="relative" flexShrink={0} flexDirection="row">
            {Svg ? <Svg key={`indent-svg:${n.id}`} source={guidesSvg(r.depth)} alt="" width={r.depth * STEP_PX} height={ROW_PX} /> : null}
            {rowLayer(`hit:indent:${n.id}`, n.id, false)}
          </Box>
        ) : null}
        <Box key={`arrow:${n.id}`} position="relative" flexShrink={0} flexDirection="row">
          {Svg ? <Svg key={`arrow-svg:${n.id}-${n.kind !== 'dir' ? 'none' : r.open ? 'open' : 'closed'}`} source={arrowSvg(n.kind === 'dir' ? Boolean(r.open) : null)} alt={n.kind !== 'dir' ? '' : r.open ? `collapse ${n.name}` : `expand ${n.name}`} width={STEP_PX} height={ROW_PX} /> : null}
          {n.kind === 'dir' ? arrowLayer(n.id) : rowLayer(`hit:slot:${n.id}`, n.id, false)}
        </Box>
        <Box key={`rest:${n.id}`} position="relative" flexGrow={1} flexShrink={1} flexDirection="row" alignItems="center">
          {Svg ? <Svg key={`icon:${n.id}`} source={iconSlotSvg(icon, iconInk)} alt={`${p.isGuard ? 'guarded ' : ''}${n.kind === 'dir' ? 'folder' : n.kind === 'link' ? 'link' : 'file'} ${n.name}`} width={STEP_PX + GAP_PX} height={ROW_PX} /> : null}
          <Box flexGrow={tight ? 0 : 1} flexShrink={1} overflow="hidden">{rowPress(n.id, n.name, name)}</Box>
          {p.isLink ? <Text key={`link:${n.id}`} {...tint(p.linkColor)}>{` → `}</Text> : null}
          {mark}
          {tight ? <Box flexGrow={1} /> : null}
          {tailCols(p.cells, `tail:${n.id}`)}
          <Box width={2} flexShrink={0} flexDirection="row" justifyContent="flex-end" alignItems="center">
            {p.status ? <Text {...tint(p.gitColor)} bold>{p.status}</Text> : p.isIgnored && Svg ? <Svg key={`ignored:${n.id}`} source={iconSvg('ban', mutedInk, 12)} alt="ignored by git" width={12} height={12} /> : null}
          </Box>
          {rowLayer(`hit:${n.id}`, n.id)}
        </Box>
      </Box>
    )
  }

  const deskParts: ReturnType<typeof rowParts>[] = []
  let deskStart = deskFrom
  if (desk && !grepping && !zjump.on && drawn.length) {
    const parts = new Map<number, ReturnType<typeof rowParts>>()
    const part = (k: number) => {
      const known = parts.get(k)
      if (known) return known
      const made = rowParts(drawn[k] as (typeof drawn)[number])
      parts.set(k, made)
      return made
    }
    let chars = 0
    let nodes = 0
    const fits = (k: number) => {
      const [c, n] = weigh(deskRow(part(k), true))
      if (chars + c > DESK_TREE_CHARS || nodes + n > DESK_TREE_NODES) return false
      chars += c
      nodes += n
      return true
    }
    // A long tree drawn whole grows around the cursor.
    const focusAt = Math.min(drawn.length - 1, Math.max(0, at - from - deskFrom))
    let lo = focusAt
    let hi = focusAt - 1
    let down = true
    let up = true
    while (hi - lo + 1 < DESK_ROWS && (down || up)) {
      if (down) down = hi + 1 < drawn.length && fits(hi + 1) ? (hi++, true) : false
      if (up && hi - lo + 1 < DESK_ROWS && hi >= lo) up = lo - 1 >= 0 && fits(lo - 1) ? (lo--, true) : false
      if (hi < lo) break
    }
    for (let k = lo; k <= hi; k++) deskParts.push(part(k))
    deskStart = deskFrom + lo
  }
  const deskShimmer = deskParts.filter(x => x.lit).length <= DESK_SHIMMER_MAX
  const deskGrep: GrepHit[] = []
  if (desk && grepping) {
    let size = 0
    let page = 0
    for (const g of grep.rows) {
      size += DESK_ROW_CHARS + 7 * grepId(g).length + g.text.length
      page += DESK_ROW_PAGE + 5 * grepId(g).length + g.text.length
      if (size > ROWS_BUDGET || page > DESK_PAGE_CHARS || deskGrep.length >= DESK_ROWS) break
      deskGrep.push(g)
    }
  }
  if (desk && grepping) ui.deskGrepShown = deskGrep.length
  const deskGrepNote = deskGrep.length < grep.rows.length ? `first ${deskGrep.length} of ${grep.rows.length} rows; keep typing to narrow` : grepNote
  return { deskRow, deskParts, deskStart, deskShimmer, deskGrep, deskGrepNote }
}

type DeskRows = ReturnType<typeof deskRowsOf>

export function deskTree(c: Look & Layout & Columns & Specs & DeskRows) {
  const { Box, Text, Svg, elements, accentText, mutedText, mutedInk, deskSel, deskHover, jumpSel, rows, shown, grepping, metricSpan, metricLabel, jumpWhen, grepDigits, grepNode, grepName, deskGrep, deskGrepNote, deskRow, deskParts, deskStart, deskShimmer, rowLayer, rowPress } = c
  // Ramzi's patch: the GitHub menu is one more row right under the row right-clicked, in line with its name: a Link that opens in the person's own browser, or why there is none.
  const { Link } = elements
  const menuRow = (id: string, depth: number) => {
    const menu = ui.menu
    if (!menu || menu.id !== id) return null
    return (
      <Box key={`menu:${id}`} flexDirection="row" alignItems="center">
        {Svg ? <Svg key={`menu-guide:${id}`} source={rowSvg(depth + 1, null, null, mutedInk)} alt="menu" width={(depth + 1) * STEP_PX + STEP_PX * 2 + GAP_PX} height={ROW_PX} /> : null}
        {menu.href ? <Text key={`menu-link:${id}`} color={accentText}><Link href={menu.href}>↗ Open on GitHub</Link></Text> : <Text key={`menu-note:${id}`} {...mutedText}>{menu.note}</Text>}
      </Box>
    )
  }
  if (grepping) return (
    <Box key="grep-list" flexDirection="column">
      {deskGrep.flatMap((g, k) => [
        <Box key={`grep-row:${grepId(g)}`} position="relative" flexDirection="row" alignItems="center" backgroundColor={k === grep.sel ? deskSel : undefined} hover={{ backgroundColor: k === grep.sel ? deskSel : deskHover }}>
          {g.line ? <Box key={`grep-line:${grepId(g)}`} flexDirection="row" alignItems="center" flexGrow={1} flexShrink={1} overflow="hidden">
            {Svg ? <Svg key={`grep-guide:${grepId(g)}`} source={rowSvg(1, null, null, mutedInk)} alt={`line ${g.line}`} width={STEP_PX * 3 + GAP_PX} height={ROW_PX} /> : null}
            <Text dimColor tabular mono>{`${String(g.line).padStart(grepDigits)} `}</Text>
            <Box flexGrow={1} flexShrink={1} overflow="hidden">{rowPress(grepId(g), g.text, <Text mono wrap="truncate-end">{g.text}</Text>)}</Box>
          </Box> : <Box key={`grep-file:${grepId(g)}`} flexDirection="row" alignItems="center" flexGrow={1} flexShrink={1} overflow="hidden">
            {Svg ? <Svg key={`grep-icon:${grepId(g)}`} source={rowSvg(0, null, nodeIcon(grepNode(g.path), false), mutedInk)} alt={`file ${grepName(g.path)}`} width={STEP_PX * 2 + GAP_PX} height={ROW_PX} /> : null}
            <Box flexGrow={1} flexShrink={1} overflow="hidden">{rowPress(grepId(g), grepName(g.path), <Text weight="semibold" wrap="truncate-start">{grepName(g.path)}</Text>)}</Box>
            <Text dimColor tabular>{g.text}</Text>
            <Box width={2} flexShrink={0} />
          </Box>}
          {rowLayer(`hit:${grepId(g)}`, grepId(g))}
        </Box>,
        menuRow(grepId(g), 0),
      ])}
      {deskGrepNote ? (
        <Box key="grep-note" position="relative" flexDirection="row" alignItems="center">
          <Text {...mutedText}>{deskGrepNote}</Text>
          {rowLayer('hit:grep-note', '')}
        </Box>
      ) : null}
    </Box>
  )
  if (zjump.on) return (
    <Box key="jump-list" flexDirection="column">
      {zjump.rows.length ? zjump.rows.flatMap((dir, k) => [
        <Box key={`jump:${dir}`} position="relative" flexDirection="row" alignItems="center" overflow="hidden" backgroundColor={k === zjump.sel ? jumpSel : undefined} hover={{ backgroundColor: k === zjump.sel ? jumpSel : deskHover }}>
          {Svg ? <Svg key={`jump-icon:${dir}`} source={rowSvg(0, null, 'folder', settings.palette.jump ?? DESK.jump)} alt={`folder ${dir}`} width={STEP_PX * 2 + GAP_PX} height={ROW_PX} /> : null}
          <Box flexShrink={1} overflow="hidden">{rowPress(dir, dir.split('/').filter(Boolean).pop() ?? dir, <Text wrap="truncate-end">{dir.split('/').filter(Boolean).pop() ?? dir}</Text>)}</Box>
          <Box flexGrow={1} flexShrink={3} overflow="hidden" marginLeft={1}><Text {...mutedText} wrap="truncate-start">{shortPath(dirname(dir))}</Text></Box>
          {metricSpan ? <Box width={Math.max(metricSpan, metricLabel.length + 3)} flexShrink={0} flexDirection="row" justifyContent="flex-end"><Text {...mutedText}>{jumpWhen(dir)}</Text></Box> : null}
          <Box width={2} flexShrink={0} />
          {rowLayer(`hit:${dir}`, dir)}
        </Box>,
        menuRow(dir, 0),
      ]) : (
        <Box key="jump-none" position="relative" flexDirection="row" alignItems="center">
          <Text {...mutedText}>no matching folder</Text>
          {rowLayer('hit:jump-none', '')}
        </Box>
      )}
    </Box>
  )
  const out: RenderElement[] = rows.length === 0 ? [<Text key="empty" {...mutedText}>empty</Text>] : []
  for (const p of deskParts) {
    out.push(deskRow(p, deskShimmer))
    const menu = menuRow(p.n.id, p.r.depth)
    if (menu) out.push(menu)
  }
  if (deskStart > 0) out.unshift(<Text key="above" {...mutedText}>{`  … ${deskStart} rows above, collapse folders or use search`}</Text>)
  const rootMenu = menuRow(ROOT_PRESS, -1)
  if (rootMenu) out.unshift(rootMenu)
  const below = shown.length - deskStart - deskParts.length
  if (below > 0) out.push(<Text key="more" {...mutedText}>{`  … ${below} more rows, collapse folders or use search`}</Text>)
  return <Box key="tree" flexDirection="column">{out}</Box>
}
