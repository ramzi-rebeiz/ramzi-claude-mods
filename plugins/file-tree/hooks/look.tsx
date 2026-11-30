import type { Elements, RenderElement, RenderInputOf, EngineInterface } from 'claude-code'
import { settings, machine, guarding, ui, clicksOf } from './state'
import type { HitProps } from './hit'
import { get } from './store'
import type { Theme } from '../types'
import { DARK_TERMINAL_THEME, DEFAULT_THEME } from './tree'
import { LIGHT_TONES, TONES } from './git'
import { DESK_GIT_TEXT, ink, DESK_GIT, DESK, selectionOn, lighten, iconSvg, type IconName, toolSvg } from './svg'
import { GIT_COLOR } from './icons'
import { ADD_COLOR, DEL_COLOR } from './palette'
import { loadGuards, allGuards } from './guard'
import { faint, toHex } from './util'
import { rgbOf, over } from './pixmap'
import type { ButtonProps } from './button'
import { searchFlag } from './search'
import { SPIN_MS, PRESS } from './consts'

// Ramzi's patch: a tooltip is the theme's text colour with its inverse on top, so it stands out from
// the pane and reads in light and dark mode alike (theme keys, never a fixed hex: see test #53).
const TIP_BG = 'text'
const TIP_INK = 'inverseText'

export type PaneEvent = RenderInputOf<'Pane', 'terminal'> | RenderInputOf<'Pane', 'desktop'>

// Ramzi's patch: a drawn control's look on the desktop, plain and under the pointer (lit, grey, a chip's
// ✕), for every drawn button in the pane and the strip above the prompt. Both looks are drawn at once,
// the second moved out of the site, and the surface's own hover swaps them in place, so the change
// comes the moment the pointer does: no hook runs and nothing redraws (a redraw on button.tsx's report
// came a beat late). A blank picture holds the room and each look lies in a layer laid out as the room
// is (placed at 0/0/0/0, its picture centred), so the two never drift apart (a copy laid over the
// in-flow picture drew offset in the band). A hover may move a placed Box but never hide one, hence
// AWAY. Draw it inside the control's keyed Box, whose hover it follows, with the click layer after it.
export type Pic = { source: string; alt: string }
const LAYER = { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'center' } as const
const HERE = { top: 0, bottom: 0 }
const AWAY = { top: -999, bottom: 999 }
export function twoLooks(els: Pick<Elements['desktop'], 'Box' | 'Svg'>, key: string, plain: Pic, lit: Pic, width: number, height: number): RenderElement {
  const { Box, Svg } = els
  return (
    <Box position="relative" flexShrink={0} flexDirection="row" alignItems="center">
      <Box {...LAYER} {...HERE} hover={AWAY}>
        <Svg key={`${key}-pic`} source={plain.source} alt={plain.alt} width={width} height={height} />
      </Box>
      <Box {...LAYER} {...AWAY} hover={HERE}>
        <Svg key={`${key}-lit`} source={lit.source} alt={lit.alt} width={width} height={height} />
      </Box>
      <Svg key={`${key}-room`} source={`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"/>`} alt={plain.alt} width={width} height={height} />
    </Box>
  )
}

const SHIMMER = Object.fromEntries(Object.entries(TONES).map(([k, v]) => [k, { bright: v.bright, dim: v.dim }]))
const LIGHT_SHIMMER = Object.fromEntries(Object.entries(LIGHT_TONES).map(([k, v]) => [k, { bright: v.bright, dim: v.dim }]))
export const DESK_ICON_COLS = 3
const TOGGLES = ['cwd', 'hidden', 'size', 'split', 'autocollapse', 'shimmer']
// Ramzi's patch: edits is the button that clears the dots on Claude's changes; its desktop icon carries their count, as the outside badge does.
export const WORDS: Record<string, string> = { up: 'up', cwd: 'cwd', refresh: 'sync', hidden: 'dots', size: 'size', collapse: 'fold', autocollapse: 'auto', split: 'split', unselect: 'clear', edits: 'changed' }

export async function lookOf($: EngineInterface, e: PaneEvent) {
  const unicode = settings.glyphSetting === 'plain' || settings.glyphSetting === 'text' || (settings.glyphSetting === 'auto' && (machine.noNerd || e.surface === 'desktop'))
  const elements = $.ui.resolve(e)
  const { Box, Text, Button, Input, Client } = elements
  const Svg = 'Svg' in elements ? elements.Svg : undefined
  const desk = e.surface === 'desktop' && Boolean(Svg)
  // Whether the desktop's click layers can run: not in a cloud session, where each control one would
  // lie over is a Button instead (state.ts).
  const clicks = clicksOf(elements)
  const Image = 'Image' in elements ? elements.Image : undefined
  const t = await get($)
  const light = e.surface !== 'desktop' && machine.lightTerminal
  const theme: Theme = { ...(e.surface === 'terminal' && !light ? DARK_TERMINAL_THEME : DEFAULT_THEME), ...settings.palette.theme }
  const tones = light ? LIGHT_TONES : TONES
  const mutedText = theme.muted ? { color: theme.muted } : { dimColor: true }
  const gitColors = { ...(desk ? DESK_GIT_TEXT : GIT_COLOR), ...settings.palette.git }
  const addColor = settings.palette.add ?? ADD_COLOR
  const delColor = settings.palette.del ?? DEL_COLOR
  const warnColor = gitColors.M ?? 'ansi256(3)'
  await loadGuards($)
  const guarded = new Set(allGuards(guarding.guards))
  const deskDiff = (source: string, key: string) => {
    const rows: { kind: ' ' | '+' | '-' | '@'; text: string; old: number; new: number }[] = []
    let old = 0
    let cur = 0
    let inHunk = false
    for (const line of source.split('\n')) {
      const head = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line)
      if (head) {
        old = Number(head[1])
        cur = Number(head[2])
        inHunk = true
        rows.push({ kind: '@', text: line, old, new: cur })
        continue
      }
      if (!inHunk) continue
      const kind = line[0]
      if (kind === '+') rows.push({ kind, text: line.slice(1), old: 0, new: cur++ })
      else if (kind === '-') rows.push({ kind, text: line.slice(1), old: old++, new: 0 })
      else if (kind === ' ') rows.push({ kind, text: line.slice(1), old: old++, new: cur++ })
    }
    const digits = Math.max(2, ...rows.map(r => String(Math.max(r.old, r.new)).length))
    const add = ink(addColor, DESK_GIT.A ?? DESK.accent)
    const del = ink(delColor, DESK.urgent)
    const tintOf = (kind: string) => (kind === '+' ? DESK.addBg : kind === '-' ? DESK.delBg : undefined)
    return (
      <Box key={`${key}-diff`} flexDirection="column">
        {rows.map((r, j) => r.kind === '@' ? (
          <Box key={`${key}-h${j}`} flexDirection="row" alignItems="center" paddingLeft={1} backgroundColor={DESK.hover}>
            <Text dimColor size="footnote" tabular wrap="truncate-end">{r.text}</Text>
          </Box>
        ) : (
          <Box key={`${key}-l${j}`} flexDirection="row" alignItems="center" backgroundColor={tintOf(r.kind)}>
            <Box width={digits + 1} flexShrink={0} flexDirection="row" justifyContent="flex-end"><Text dimColor tabular mono>{r.old ? String(r.old) : ''}</Text></Box>
            <Box width={digits + 1} flexShrink={0} flexDirection="row" justifyContent="flex-end"><Text dimColor tabular mono>{r.new ? String(r.new) : ''}</Text></Box>
            <Box width={2} flexShrink={0} flexDirection="row" justifyContent="center"><Text color={r.kind === '+' ? add : r.kind === '-' ? del : mutedInk} mono>{r.kind === ' ' ? '' : r.kind}</Text></Box>
            <Box flexGrow={1} flexShrink={1} overflow="hidden"><Text mono wrap="truncate-end">{r.text.replace(/\t/g, '  ') || ' '}</Text></Box>
          </Box>
        ))}
      </Box>
    )
  }
  const selBg = selectionOn(theme.selection, theme.bg, light)
  const rowColors = { activeBg: selBg, hoverBg: settings.palette.hover ?? (theme.selection.startsWith('#') ? faint(theme.selection) : ''), tones: light ? LIGHT_SHIMMER : SHIMMER }
  ui.nativeScroll = e.surface === 'desktop'
  const accentInk = ink(theme.accent, DESK.accent)
  const accentText = desk ? 'suggestion' : accentInk
  const mutedInk = ink(theme.muted, DESK.muted)
  const dc = (c: string | undefined) => (desk && c ? ink(c, c) : c)
  const tint = (c: string | undefined) => (c === '' ? { dimColor: true } : c === undefined ? {} : !desk ? { color: c } : c === theme.muted ? { dimColor: true } : c === theme.accent ? { color: 'suggestion' } : c === theme.urgent ? { color: 'error' } : { color: ink(c, c) })
  const bgRgb = rgbOf(theme.bg)
  const clear = e.surface === 'terminal' && Boolean(settings.paneGround.backgroundColor)
  const ground = clear ? undefined : theme.bg || undefined
  const searchBg = clear ? undefined : bgRgb ? toHex(over(bgRgb, rgbOf(theme.fg) ?? (light ? [0, 0, 0] : [255, 255, 255]), 0.07)) : light ? 'ansi256(254)' : 'ansi256(236)'
  // Ramzi's patch: a tooltip for a control on the desktop, drawn in the control's keyed Box and shown
  // only while the pointer is over it (the engine's hover reveal: no hook runs, nothing redraws).
  // `side` is the edge it hangs from, so one near the pane's edge stays inside; `above` for the footer;
  // `cut: 'start'` keeps a path's end (the folder's own name) when the pane is too narrow for all of it;
  // `scope` ties it to a control elsewhere (one in a row that clips), which then carries `hover={{ scope }}`.
  // `room` is how far the tip may reach from the edge it hangs from (a toolbar button's right edge to the
  // pane's left): a longer one wraps onto more rows within it, never past the pane's edge.
  const tip = (key: string, text: string, o: { side?: 'left' | 'right'; above?: boolean; cut?: 'start' | 'end'; scope?: string; room?: number } = {}) =>
    desk && text ? (
      <Box position="absolute" {...(o.above ? { bottom: 1 } : { top: 1 })} {...(o.side === 'left' ? { left: 0 } : { right: 0 })} width={Math.min(Math.max(8, Math.min(e.props.bodyColumns, o.room ?? e.props.bodyColumns) - 2), Math.ceil(text.length * 1.1) + 2)} display="none" hover={o.scope ? { display: 'flex', scope: o.scope } : { display: 'flex' }} backgroundColor={TIP_BG} paddingX={1}>
        <Text key={`tip-${key}`} color={TIP_INK} wrap={o.cut === 'start' ? 'truncate-start' : 'wrap'}>{text}</Text>
      </Box>
    ) : null
  const flagOf = { case: 'searchCase', regex: 'searchRegex', content: 'searchContent' } as const
  const toggleTip = { case: 'match case', regex: 'regular expression', content: 'search file contents' } as const
  const toggle = (id: keyof typeof flagOf, label: string, active: boolean, bad: boolean) => {
    const color = bad ? ink(theme.urgent, DESK.urgent) : active ? accentInk : mutedInk
    return desk && clicks ? (
      <Box key={`tool-${id}`} position="relative" flexShrink={0} flexDirection="row" alignItems="center">
        {id === 'content' && Svg
          ? twoLooks({ Box, Svg }, `search-${id}-icon-${active ? 'on' : 'off'}`, { source: iconSvg('file-text', color, 16), alt: `search file contents ${active ? 'on' : 'off'}` }, { source: iconSvg('file-text', lighten(color), 16), alt: `search file contents ${active ? 'on' : 'off'}` }, 16, 16)
          : <Text color={color} hover={{ color: lighten(color) }} weight={active ? 'semibold' : 'regular'}>{label}</Text>}
        <Box position="absolute" top={0} left={0} right={0} bottom={0}>
          <Client key={`button-${id}`} module="./button.tsx" props={{ id, label: '', dim: !active } satisfies ButtonProps} width="100%" height="100%" />
        </Box>
        {tip(id, `${toggleTip[id]}: ${active ? 'on' : 'off'}`)}
      </Box>
    ) : (
      <Button key={`search-${id}`} plain label={label} onPress={() => void searchFlag($, flagOf[id])}>
        <Text {...(bad ? { color: theme.urgent } : active ? { color: theme.accent } : { dimColor: true })}>{label}</Text>
      </Button>
    )
  }
  const deskSel = settings.palette.theme.selection ?? DESK.selection
  const deskHover = settings.palette.hover ?? DESK.hover
  const deskCur = e.props.isFocused ? deskSel : deskHover
  const deskCursor = settings.palette.theme.accent ? `${accentInk}1f` : DESK.cursor
  const jumpSel = settings.palette.jump ? `${settings.palette.jump}1f` : DESK.jumpSel
  // Ramzi's patch: how a desktop entry is tinted, for a tree row and the folder name above the tree
  // alike, so a click on either greys it the same way: the cursor's tint, the selection's grey once
  // picked, and the hover grey under the pointer.
  const rowTint = (isCursor: boolean, isPicked: boolean) => {
    const on = isCursor && !isPicked ? deskCursor : isPicked ? deskCur : undefined
    return { backgroundColor: on, hover: { backgroundColor: on ?? deskHover } }
  }
  // A toolbar button's icon and count, lit while the pointer is on the button (twoLooks and the Texts'
  // own hover, at once).
  // A button by its label: the terminal's (button.tsx, which reports the pointer for the hint), and in a
  // cloud session, with no Client, a Button drawn the way button.tsx draws its own. Its press reaches
  // register.tsx's ui.press hook by its key, as the layer's message does onMessage: one pressButton.
  const labelButton = (b: ButtonProps) => {
    const color = TOGGLES.includes(b.id) ? theme.accent : b.id === 'outside' ? warnColor : undefined
    if (clicks) return <Client key={`button-${b.id}`} module="./button.tsx" props={{ id: b.id, label: b.label, dim: b.dim, ...(color ? { color } : {}) } satisfies ButtonProps} />
    const press = () => undefined
    if (color && !b.dim) return <Button key={`button-${b.id}`} plain label={b.label} onPress={press}><Text color={color}>{b.label}</Text></Button>
    return <Button key={`button-${b.id}`} plain dimColor={b.dim} label={b.label} onPress={press} />
  }
  const button = (b: ButtonProps & { icon?: IconName; hint?: string; count?: number; room?: number }) => {
    if (!(desk && Svg && b.icon && clicks)) return labelButton(b)
    const warn = ink(warnColor, DESK_GIT.M ?? DESK.accent)
    const color = b.id === 'outside' ? warn : b.dim && !(b.id === 'refresh' && ui.reloading) ? mutedInk : accentInk
    const spin = b.id === 'refresh' && ui.reloading ? SPIN_MS : 0
    const alt = `${WORDS[b.id] ?? b.id} button`
    const lit = (c: string) => ({ color: c, hover: { color: lighten(c) } })
    return (
    <Box key={`tool-${b.id}`} position="relative" flexDirection="row" alignItems="center" flexShrink={0}>
      {twoLooks({ Box, Svg }, `tool-icon-${b.id}${b.id === 'refresh' ? `-${ui.reloading ? 'spin' : ui.reloadSpin}` : ''}`, { source: toolSvg(b.icon, color, spin), alt }, { source: toolSvg(b.icon, lighten(color), spin), alt }, 24, 24)}
      {b.id === 'outside' ? <Text key="outside-count" {...lit(warn)} tabular>{`${guarding.outside.length} `}</Text> : null}
      {b.id === 'edits' && b.count ? <Text key="edits-count" {...lit(accentInk)} tabular>{`${b.count} `}</Text> : null}
      <Box position="absolute" top={0} left={0} right={0} bottom={0}>
        <Client key={`button-${b.id}`} module="./button.tsx" props={{ id: b.id, label: '', dim: b.dim } satisfies ButtonProps} width="100%" height="100%" />
      </Box>
      {tip(b.id, b.hint ?? '', { room: b.room })}
    </Box>
    )
  }
  // A row's click layer (hit.tsx) over the whole row, which also takes its keys and right-click; in a
  // cloud session, with no Client, the row's text is a Button instead, pressed as a click on the row
  // (pressRow), and the row keeps its own tint under the pointer.
  const rowLayer = (key: string, id: string) => clicks ? (
    <Box position="absolute" top={0} left={0} right={0} bottom={0}>
      <Client key={key} module="./hit.tsx" props={{ id } satisfies HitProps} width="100%" height="100%" />
    </Box>
  ) : null
  const rowPress = (id: string, label: string, text: RenderElement) => clicks ? text : (
    <Button key={`${PRESS}${id}`} plain label={label} onPress={() => undefined}>{text}</Button>
  )
  const hint = (buttons: { id: string; label: string; hint: string; dim: boolean }[], title: number) => {
    const over = buttons.find(b => b.id === ui.hovered)
    const text = over?.hint
    if (!text) return null
    const tint = over && !over.dim ? accentInk : theme.fg ? ink(theme.fg, 'text') : 'text'
    const room = e.props.bodyColumns - title - buttons.reduce((w, b) => w + (desk ? DESK_ICON_COLS : b.label.length + 1), 0) - 2
    return text.length <= room ? <Text color={tint} wrap="truncate-end">{`${text} `}</Text> : null
  }
  return { e, unicode, elements, Box, Text, Button, Input, Client, clicks, Svg, desk, Image, t, light, theme, tones, mutedText, gitColors, addColor, delColor, warnColor, guarded, deskDiff, rowColors, accentInk, accentText, mutedInk, dc, tint, ground, searchBg, toggle, deskSel, deskHover, deskCur, deskCursor, jumpSel, rowTint, rowLayer, rowPress, button, labelButton, hint, tip }
}

export type Look = Awaited<ReturnType<typeof lookOf>>
