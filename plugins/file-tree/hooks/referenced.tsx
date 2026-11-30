import type { EngineInterface, RenderElement, RenderInputOf } from 'claude-code'
import type { FileNode, FileTree } from '../types'
import { dropPick, picks } from './select'
import { exists, has } from './util'
import { settings, machine, strip } from './state'
import { DESK, iconSvg, lighten, nodeIcon } from './svg'
import { fileIcon } from './icons'
import { relative } from './tree'
import type { ButtonProps } from './button'

export type BandEvent = RenderInputOf<'AbovePrompt', 'terminal'> | RenderInputOf<'AbovePrompt', 'desktop'>

// Ramzi's patch: what the next message's note names, read once for the note (prompt.submit) and the
// strip above the prompt alike, so the strip never shows an entry the note leaves out: the marked
// rows, or else the one selected row, less any that are gone from disk.
export async function referenced($: EngineInterface, t: FileTree): Promise<{ ids: string[]; marked: boolean }> {
  const picked = picks(t)
  const live = (await Promise.all(picked.ids.map(async p => ((await exists($, p)) ? p : '')))).filter(Boolean)
  return { ids: picked.marked ? live : live.slice(0, 1), marked: picked.marked }
}

// The root alone is the whole tree rather than a pick from it: neither the note nor the strip names it.
const named = (ids: string[], root: string) => (ids.length === 1 && ids[0] === root ? [] : ids)

// The note rides on every message sent while something is selected, so it is as short as Claude still
// reads without doubt (Mods-3): who chose these entries, where, and which words of the prompt mean them.
export function noteOf(ids: string[], root: string): string {
  const shown = named(ids, root)
  if (!shown.length) return ''
  return shown.length === 1 ? `The user's file tree selection (what "this"/"it" means): ${shown[0]}` : `The user's file tree selection (what "these"/"them" means):\n${shown.join('\n')}`
}

const STRIP = { plugin: 'file-tree', key: 'strip' } as const

// Read while the band draws, which subscribes it to a later write; the pane's header eye reads the
// mirror, so a change the band sees first redraws the pane too.
async function readHidden($: EngineInterface): Promise<boolean> {
  const hidden = (await $.state.get(STRIP).catch(() => ({ value: undefined }))).value?.hidden === true
  if (hidden !== strip.hidden) {
    strip.hidden = hidden
    void $.ui.invalidate('ui.render')
  }
  return hidden
}

// Hiding hides only the strip: the note still goes with each message.
export async function setStripHidden($: EngineInterface, hidden: boolean): Promise<void> {
  strip.hidden = hidden
  strip.open = false
  await $.state.set(STRIP, { hidden }).catch(() => undefined)
  void $.ui.invalidate('ui.render')
}

// Past this many chips the rest wait behind "+N more", in a popup paged PAGE entries at a time: a Box
// has no scroll of its own, and the band's own window would scroll the chips away with the list.
const CHIPS = 5
const PAGE = 6
const NAME_MAX = 32
// Ramzi's patch: a chip is a button, a rounded outline with no fill, as tall as the eye buttons (20
// px). A Box border takes a row above and below on the desktop and a Box cannot round its corners, so
// the whole chip (outline, the tree's icon, the name) is one picture. Its width comes from the name's
// estimated width, and `textLength` fits the name to it exactly, so the outline always hugs the text.
const CHIP_PX = 20
const ICON_PX = 20
const svg = (w: number, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${CHIP_PX}" viewBox="0 0 ${w} ${CHIP_PX}">${body}</svg>`
const blankSvg = (w: number) => svg(w, '')
const OUTLINE = '#80808080'
// The grey a button takes under the pointer, inside its rounded outline (never a Box's square one).
const HOVER_FILL = '#8080802e'
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif"
const FONT_PX = 12
// The same rough widths the Tasks band uses for its title.
const textPx = (s: string) => [...s].reduce((n, ch) => n + (/[\s.,:;'|!il1()[\]]/.test(ch) ? 0.3 : /[A-Zmw@%]/.test(ch) ? 0.72 : 0.56) * FONT_PX, 0)
const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const inner = (source: string) => source.replace(/^<svg[^>]*>|<\/svg>$/g, '')
// A chip: an optional 12 px icon, then the label, in a rounded outline; `over` fills it grey.
function chipSvg(label: string, icon: string | null, over: boolean): { source: string; width: number } {
  const tw = Math.max(4, Math.ceil(textPx(label)))
  const x = icon ? 24 : 9
  const width = x + tw + 9
  const pic = icon ? `<g transform="translate(7 4)" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${inner(icon)}</g>` : ''
  const source = svg(
    width,
    `<style>.t{fill:#3f3f46}@media (prefers-color-scheme: dark){.t{fill:#d4d4d8}}</style><rect x="0.5" y="0.5" width="${width - 1}" height="${CHIP_PX - 1}" rx="6" fill="${over ? HOVER_FILL : 'none'}" stroke="${OUTLINE}"/>${pic}<text class="t" x="${x}" y="14" font-family="${FONT}" font-size="${FONT_PX}" textLength="${tw}" lengthAdjust="spacingAndGlyphs">${xml(label)}</text>`,
  )
  return { source, width }
}
// An icon button: a 14 px icon in a 24 px rounded outline.
const ICON_BTN_PX = 24
const iconButtonSvg = (icon: string, over: boolean) =>
  svg(ICON_BTN_PX, `<rect x="0.5" y="0.5" width="${ICON_BTN_PX - 1}" height="${CHIP_PX - 1}" rx="6" fill="${over ? HOVER_FILL : 'none'}" stroke="${OUTLINE}"/><g transform="translate(5 3)" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${inner(icon)}</g>`)
// The eye the Tasks band hides its bar with (Lucide's eye in a 26 px rounded outline), so both of the
// band's hide buttons look alike; `over` is its grey under the pointer.
const EYE_PX = 26
const EYE_ON = '<path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/>'
const eyeSvg = (over: boolean) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${EYE_PX}" height="${CHIP_PX}" viewBox="0 0 ${EYE_PX} ${CHIP_PX}"><rect x="0.5" y="0.5" width="${EYE_PX - 1}" height="${CHIP_PX - 1}" rx="6" fill="${over ? HOVER_FILL : 'none'}" stroke="${OUTLINE}"/><g transform="translate(6 3) scale(0.5833)" fill="none" stroke="#85858c" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${EYE_ON}</g></svg>`
// An icon of `size` (an svg.ts picture, whose strokes take their width from its frame) centred in a
// picture as tall as a chip.
const centred = (source: string, w: number, size: number) =>
  svg(w, `<g transform="translate(${(w - size) / 2} ${(CHIP_PX - size) / 2})" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${source.replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g>`)
// Lucide's paperclip and chevron-up, on the 24 grid the icons in svg.ts use.
const CLIP = 'm21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48'
const CHEVRON_UP = 'm18 15-6-6-6 6'

function lucide(d: string, color: string, size = 14): string {
  const k = +(size / 24).toFixed(4)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path transform="scale(${k})" fill="none" stroke="${color}" d="${d}"/></svg>`
}

const nameOf = (id: string) => id.slice(id.lastIndexOf('/') + 1) || id

function cut(name: string): string {
  const chars = [...name]
  if (chars.length <= NAME_MAX) return name
  const half = Math.floor((NAME_MAX - 1) / 2)
  return `${chars.slice(0, half).join('')}…${chars.slice(chars.length - (NAME_MAX - 1 - half)).join('')}`
}

const more = (n: number) => `+${n} more`

// The keys of the band's controls: each desktop click layer posts under its key (bandMessage), and each
// terminal Button is pressed by it.
export const DROP = 'ref-drop:'
const MORE = 'ref-more'
const HIDE = 'ref-hide'
const CLOSE = 'ref-close'
const UP = 'ref-up'
const DOWN = 'ref-down'

// How many entries the popup lists, as last drawn: what a page turn is clamped to.
let listed = 0

function page($: EngineInterface, by: number): void {
  strip.top = Math.max(0, Math.min(Math.max(0, listed - PAGE), strip.top + by * PAGE))
  void $.ui.invalidate('ui.render')
}

function toggleMore($: EngineInterface): void {
  strip.open = !strip.open
  strip.top = 0
  void $.ui.invalidate('ui.render')
}

// A press on one of the strip's desktop click layers (button.tsx posts { press: true } on a click and
// { over } as the pointer comes and goes, which the keyed Boxes' hovers already show). True when the
// message was the strip's.
export async function bandMessage($: EngineInterface, element: string, data: unknown): Promise<boolean> {
  if (!element.startsWith('ref-')) return false
  if (!has(data, 'press') || data.press !== true) return true
  if (element.startsWith(DROP)) await dropPick($, element.slice(DROP.length))
  else if (element === MORE) toggleMore($)
  else if (element === CLOSE) {
    strip.open = false
    void $.ui.invalidate('ui.render')
  } else if (element === UP || element === DOWN) page($, element === UP ? -1 : 1)
  else if (element === HIDE) await setStripHidden($, true)
  return true
}

// The strip, or null when there is nothing to show: nothing selected, the root alone, or the person
// hid it.
export async function referencedBand($: EngineInterface, e: BandEvent, t: FileTree): Promise<RenderElement | null> {
  const ids = named((await referenced($, t)).ids, t.root)
  if ((await readHidden($)) || !ids.length) return null
  const shown = ids.slice(0, CHIPS)
  // Clamped to the list as it stands, which a ✕ shortens; emptied, the popup closes.
  const fit = (list: string[]) => {
    listed = list.length
    if (!list.length) strip.open = false
    strip.top = Math.max(0, Math.min(strip.top, Math.max(0, list.length - PAGE)))
    return list.slice(strip.top, strip.top + PAGE)
  }
  const els = $.ui.resolve(e)
  const { Box, Text, Button, Client } = els
  const Svg = e.surface === 'desktop' && 'Svg' in els ? els.Svg : null
  const node = (id: string): FileNode => t.nodes.find(n => n.id === id) ?? { id, parent: '', name: nameOf(id), kind: id === t.root ? 'dir' : 'file', hidden: false, mtime: 0, size: 0, loaded: false }
  const where = (id: string) => {
    const dir = relative(t.root, id.slice(0, id.lastIndexOf('/')))
    return id.startsWith(`${t.root}/`) ? (dir ? `${dir}/` : '') : id.slice(0, id.lastIndexOf('/') + 1)
  }
  if (Svg) {
    const rest = ids.slice(shown.length)
    const rows = fit(rest)
    const layer = (key: string) => (
      <Box position="absolute" top={0} left={0} right={0} bottom={0}>
        <Client key={key} module="./button.tsx" props={{ id: key, label: '', dim: false } satisfies ButtonProps} width="100%" height="100%" />
      </Box>
    )
    // A tooltip in the theme's inverse colours, over what sits beside the control on its own row: the
    // band clips anything drawn above or below it.
    const tip = (text: string, side: { left: number } | { right: number }, scope?: string) => (
      <Box position="absolute" top={0} {...side} width={[...text].length + 2} display="none" hover={scope ? { display: 'flex', scope } : { display: 'flex' }} backgroundColor="text" paddingX={1}>
        <Text color="inverseText" size="footnote" wrap="truncate-end">{text}</Text>
      </Box>
    )
    // The icon, swapped for an ✕ while the pointer is on it: the icon moves out of the band (a hover may
    // move an absolute Box but never hide it), the ✕ is revealed in its place, and a click unselects.
    const unselect = (id: string, n: FileNode) => {
      const dir = n.kind === 'dir'
      return (
        <Box key={`referenced-icon:${id}`} position="relative" flexShrink={0}>
          <Svg key={`referenced-room:${id}`} source={blankSvg(ICON_PX)} alt="" width={ICON_PX} height={CHIP_PX} />
          <Box position="absolute" top={0} left={0} hover={{ top: -999 }}>
            <Svg key={`referenced-pic:${id}`} source={centred(iconSvg(nodeIcon(n, false), dir ? DESK.accent : DESK.muted, 12), ICON_PX, 12)} alt={`${dir ? 'folder' : 'file'} ${id}`} width={ICON_PX} height={CHIP_PX} />
          </Box>
          <Box position="absolute" top={0} left={0} display="none" hover={{ display: 'flex' }}>
            <Svg key={`referenced-x:${id}`} source={centred(iconSvg('x', lighten(DESK.muted, 0.15), 12), ICON_PX, 12)} alt={`unselect ${id}`} width={ICON_PX} height={CHIP_PX} />
          </Box>
          {layer(`${DROP}${id}`)}
          {tip('unselect', { left: 3 })}
        </Box>
      )
    }
    // A drawn button: its picture, the same picture filled grey revealed under the pointer (hidden and
    // unkeyed, as a hover reveal must be), then its click layer, which paints over both.
    const drawnButton = (key: string, source: string, over: string, alt: string, width: number, hint: string, side: { left: number } | { right: number }) => (
      <Box key={`referenced-${key}`} position="relative" flexShrink={0} flexDirection="row" alignItems="center">
        <Svg key={`referenced-${key}-pic`} source={source} alt={alt} width={width} height={CHIP_PX} />
        <Box position="absolute" top={0} left={0} display="none" hover={{ display: 'flex' }}>
          <Svg source={over} alt="" width={width} height={CHIP_PX} />
        </Box>
        {layer(key)}
        {tip(hint, side)}
      </Box>
    )
    // A chip: the tree's icon and the name in one outlined picture. Under the pointer the icon's spot
    // (a hover group, scoped per chip) reveals the chip filled grey with an ✕ for its icon; a click
    // there unselects the entry in the tree and drops it from the strip.
    const chip = (id: string, i: number) => {
      const n = node(id)
      const name = cut(n.name)
      const dir = n.kind === 'dir'
      const plain = chipSvg(name, iconSvg(nodeIcon(n, false), dir ? DESK.accent : DESK.muted, 12), false)
      const over = chipSvg(name, iconSvg('x', lighten(DESK.muted, 0.15), 12), true)
      const scope = `ref-chip-${i}`
      return (
        <Box key={`referenced:${id}`} position="relative" flexShrink={0} flexDirection="row" alignItems="center">
          <Svg key={`referenced-chip:${id}`} source={plain.source} alt={`${dir ? 'folder' : 'file'} ${id}`} width={plain.width} height={CHIP_PX} />
          <Box position="absolute" top={0} left={0} display="none" hover={{ display: 'flex', scope }}>
            <Svg source={over.source} alt={`unselect ${id}`} width={over.width} height={CHIP_PX} />
          </Box>
          <Box key={`referenced-icon:${id}`} position="absolute" top={0} left={0} bottom={0} width={3} hover={{ scope }}>
            <Client key={`${DROP}${id}`} module="./button.tsx" props={{ id: `${DROP}${id}`, label: '', dim: false } satisfies ButtonProps} width="100%" height="100%" />
          </Box>
          {tip('unselect', { left: 3 }, scope)}
        </Box>
      )
    }
    const word = (text: string) => <Text dimColor size="footnote">{text}</Text>
    const iconButton = (key: string, icon: string, alt: string, hint: string) => drawnButton(key, iconButtonSvg(icon, false), iconButtonSvg(icon, true), alt, ICON_BTN_PX, hint, { right: 3 })
    const popup = strip.open && rest.length ? (
      <Box key="referenced-popup" flexDirection="column" backgroundColor={DESK.field} paddingX={1}>
        <Box flexDirection="row" alignItems="center" columnGap={1}>
          {word(rest.length > PAGE ? `${strip.top + 1}–${strip.top + rows.length} of ${rest.length} more` : `${rest.length} more`)}
          <Box flexGrow={1} />
          {rest.length > PAGE ? iconButton(UP, lucide(CHEVRON_UP, strip.top ? DESK.muted : DESK.edge), 'previous entries', 'previous') : null}
          {rest.length > PAGE ? iconButton(DOWN, iconSvg('chevron-down', strip.top + PAGE < rest.length ? DESK.muted : DESK.edge, 14), 'next entries', 'next') : null}
          {iconButton(CLOSE, iconSvg('x', DESK.muted, 14), 'close the list', 'close')}
        </Box>
        {rows.map(id => (
          <Box key={`referenced-row:${id}`} flexDirection="row" alignItems="center">
            {unselect(id, node(id))}
            <Text size="footnote">{cut(node(id).name)}</Text>
            {where(id) ? <Text dimColor size="footnote">{`  ${where(id)}`}</Text> : null}
          </Box>
        ))}
        {/* The list keeps its height from page to page. */}
        {rest.length > PAGE ? Array.from({ length: PAGE - rows.length }, (_, i) => <Svg key={`referenced-pad:${i}`} source={blankSvg(1)} alt="" width={1} height={CHIP_PX} />) : null}
      </Box>
    ) : null
    return (
      <Box key="file-tree-referenced" flexDirection="column" rowGap="xs">
        {/* Ramzi's patch: the hide eye leads the strip, as it leads the Tasks bar below it. */}
        <Box flexDirection="row" alignItems="flex-start" columnGap={1}>
          {drawnButton(HIDE, eyeSvg(false), eyeSvg(true), 'hide this strip', EYE_PX, 'hide this strip; the eye left of Name in the file tree shows it again', { left: 0 })}
          <Box flexDirection="row" flexWrap="wrap" alignItems="center" columnGap={1} rowGap="xs" flexGrow={1} flexShrink={1}>
            <Svg key="referenced-clip" source={centred(lucide(CLIP, DESK.muted), 14, 14)} alt="the file tree's selection" width={14} height={CHIP_PX} />
            {shown.map(chip)}
            {rest.length
              ? (({ source, width }) => drawnButton(MORE, source, chipSvg(more(rest.length), null, true).source, more(rest.length), width, strip.open ? 'hide the list' : `list the other ${rest.length}`, { left: 0 }))(chipSvg(more(rest.length), null, false))
              : null}
          </Box>
        </Box>
        {popup}
      </Box>
    )
  }
  // The terminal: one row of chips, each with a × that unselects it, cut to the band's width with the
  // count of what did not fit; the popup lists the rest below it.
  const text = settings.glyphSetting === 'text'
  const unicode = text || settings.glyphSetting === 'plain' || (settings.glyphSetting === 'auto' && machine.noNerd)
  const glyph = (n: FileNode) => (text ? '' : unicode ? (n.kind === 'dir' ? '■ ' : '∙ ') : `${fileIcon(n, false, false)} `)
  // The paperclip alone heads the row; with words for glyphs, an @.
  const head = unicode ? '@' : '\u{f0c6}'
  const eye = text ? 'hide' : unicode ? '⊙' : '\u{ea70}'
  const cols = typeof e.props.bodyColumns === 'number' && e.props.bodyColumns > 0 ? Math.floor(e.props.bodyColumns) : 80
  const label = (n: FileNode) => `${cut(n.name)}${text && n.kind === 'dir' ? '/' : ''}`
  const chips: { id: string; icon: string; name: string }[] = []
  let used = [...head].length + 2 + [...eye].length
  for (const [i, id] of shown.entries()) {
    const n = node(id)
    const chip = { id, icon: glyph(n), name: label(n) }
    const w = 4 + [...chip.icon].length + [...chip.name].length
    const left = ids.length - i - 1
    if (used + w + (left ? 2 + more(left).length : 0) > cols && chips.length) break
    chips.push(chip)
    used += w
  }
  const hidden = ids.length - chips.length
  const x = (id: string) => <Button key={`${DROP}${id}`} plain label="×" onPress={() => void dropPick($, id)} />
  const list = ids.slice(chips.length)
  const rows = fit(list)
  return (
    <Box key="file-tree-referenced" flexDirection="column">
      <Box flexDirection="row" height={1} overflow="hidden">
        <Button key={HIDE} plain label={eye} onPress={() => void setStripHidden($, true)} />
        <Text>{'  '}</Text>
        <Text dimColor>{head}</Text>
        {chips.map(c => (
          <Box key={`referenced:${c.id}`} flexShrink={0} flexDirection="row">
            <Text>{'  '}</Text>
            {x(c.id)}
            <Text wrap="truncate-end">
              {' '}
              <Text dimColor>{c.icon}</Text>
              {c.name}
            </Text>
          </Box>
        ))}
        {hidden ? <Text>{'  '}</Text> : null}
        {hidden ? <Button key={MORE} plain label={more(hidden)} onPress={() => toggleMore($)} /> : null}
      </Box>
      {strip.open && list.length ? (
        <Box key="referenced-popup" flexDirection="column">
          <Box flexDirection="row" height={1}>
            <Text dimColor>{`  ${list.length > PAGE ? `${strip.top + 1}-${strip.top + rows.length} of ${list.length}` : list.length} more  `}</Text>
            {list.length > PAGE ? <Button key={UP} plain label="▲" onPress={() => page($, -1)} /> : null}
            {list.length > PAGE ? <Text> </Text> : null}
            {list.length > PAGE ? <Button key={DOWN} plain label="▼" onPress={() => page($, 1)} /> : null}
            {list.length > PAGE ? <Text>{'  '}</Text> : null}
            <Button key={CLOSE} plain label="close" onPress={() => { strip.open = false; void $.ui.invalidate('ui.render') }} />
          </Box>
          {rows.map(id => (
            <Box key={`referenced-row:${id}`} flexDirection="row" height={1}>
              <Text>{'  '}</Text>
              {x(id)}
              <Text wrap="truncate-end">
                {' '}
                <Text dimColor>{glyph(node(id))}</Text>
                {label(node(id))}
                <Text dimColor>{where(id) ? `  ${where(id)}` : ''}</Text>
              </Text>
            </Box>
          ))}
          {list.length > PAGE ? Array.from({ length: PAGE - rows.length }, (_, i) => <Text key={`referenced-pad:${i}`}> </Text>) : null}
        </Box>
      ) : null}
    </Box>
  )
}
