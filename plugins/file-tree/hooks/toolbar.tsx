import type { EngineInterface } from 'claude-code'
import { type Look, WORDS, DESK_ICON_COLS } from './look'
import type { Layout } from './layout'
import type { Seg } from './rows'
import { guarding, tree, ui, settings } from './state'
import { autoCollapseOn } from './activity'
import { ink, toolSvg, iconSvg, ROW_PX, type IconName } from './svg'
import type { ButtonProps } from './button'
import { ROOT_PRESS } from './consts'
import type { HitProps } from './hit'
import { clickEntry } from './messages'
import { inside } from './tree'
import { COL_PX } from './drawn'

const NAME_MIN = 12
// The folder name's icon: 16 px, with a 6 px gap before the name, as the rows draw theirs.
const ROOT_ICON_PX = 22
const rootIconSvg = (icon: IconName, color: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${ROOT_ICON_PX}" height="${ROW_PX}" viewBox="0 0 ${ROOT_ICON_PX} ${ROW_PX}"><g transform="translate(0 ${(ROW_PX - 16) / 2})">${iconSvg(icon, color, 16).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g></svg>`
// Ramzi's patch: on the desktop the fit is worked in pixels, since whole columns overstated both the
// 24 px icons and the proportional name and folded buttons away while there was room. COL_PX
// (drawn.ts) is the desktop's width of a column; NAME_CHAR_PX a bold name letter's, rounded up so the
// name never meets the buttons.
const NAME_CHAR_PX = 8
// Ramzi's patch: the folder name is cut by its own length, never by the buttons beside it: up to
// "ramzi_rebeiz" and two letters more it shows whole, past that it keeps its start, an ellipsis at the end.
// The toolbar yields to it, folding buttons behind ⋯.
const NAME_MAX = 14
const nameShown = (name: string) => ([...name].length > NAME_MAX ? `${[...name].slice(0, NAME_MAX - 1).join("")}…` : name)
const ICON_PX = 24
const GAP_PX_HEAD = 8
// Header buttons folded behind ⋯ first when the pane is narrow, least needed first.
const DROP_ORDER = ['autocollapse', 'size', 'collapse', 'shimmer', 'refresh', 'split', 'hidden', 'cwd', 'up', 'unselect', 'outside', 'edits', 'several']
// Ramzi's patch: a word button's room on the desktop beside its letters: the Button's own padding.
const WORD_PAD_PX = 2 * COL_PX

export function toolbarOf(c: Look & Layout) {
  const { e, t, unicode, desk, theme, gitColors, addColor, accentText, picked, clicks } = c
  const totals: [number, number] = t.top ? (t.diff[t.root] ?? [0, 0]) : [0, 0]
  const countSegs = (c: [number, number, number] | undefined): Seg[] => {
    if (!c) return []
    const out: Seg[] = []
    if (c[0] > 0) out.push({ t: ` ?:${c[0]}`, c: gitColors['?'] ?? addColor })
    if (c[1] > 0) out.push({ t: ` M:${c[1]}`, c: gitColors.M ?? 'ansi256(3)' })
    if (c[2] > 0) out.push({ t: ` D:${c[2]}`, c: theme.urgent })
    return out
  }
  const rootCounts = t.top ? countSegs(t.counts[t.root]) : []
  // Ramzi's patch: the dots on Claude's changes get one clear button, shown only while some are there, with their count beside it.
  const edited = Object.keys(t.edits ?? {}).filter(id => id !== t.root && inside(t.root, id)).length
  // Ramzi's patch: in a cloud session no press carries ctrl or shift, so this word Button turns a plain
  // press on a row into ctrl+click's add or drop (clickEntry) until it is pressed again. It names its
  // action, never a state. `word`: drawn as its word on every surface, so the fit counts its letters.
  const several = clicks ? [] : [{ id: 'several', label: ui.several ? 'Done selecting' : 'Select several', dim: !ui.several, hint: ui.several ? 'a press selects one row again' : 'a press on a row adds or drops it', icon: 'square-plus' as const, word: true }]
  const plainButtons = [
    ...several,
    ...(edited ? [{ id: 'edits', label: `${unicode ? '●' : '\u{ea71}'} ${edited}`, dim: false, hint: `clear the dots on ${edited} file${edited === 1 ? '' : 's'} Claude changed`, icon: 'circle-dot' as const, count: edited }] : []),
    ...(guarding.outside.length ? [{ id: 'outside', label: `${unicode ? '⚠' : '\u{ea6c}'} ${guarding.outside.length}`, dim: false, hint: `${guarding.outside.length} file${guarding.outside.length === 1 ? '' : 's'} written outside the repo`, icon: 'warning' as const }] : []),
    ...(picked.ids.length ? [{ id: 'unselect', label: unicode ? '⊘' : '\u{eabd}', dim: false, hint: 'clear selection', icon: 'ban' as const }] : []),
    { id: 'up', label: unicode ? '↑' : '\u{f19f3}', dim: true, hint: 'parent folder', icon: 'folder-up-line' as const },
    { id: 'cwd', label: unicode ? '⌂' : '\u{eb46}', dim: !tree.follow, hint: 'go to cwd', icon: 'root-folder' as const },
    { id: 'hidden', label: unicode ? (t.showHidden ? '⊙' : '○') : t.showHidden ? '\u{ea70}' : '\u{eae7}', dim: !t.showHidden, hint: t.showHidden ? 'hide hidden files' : 'show hidden files', icon: t.showHidden ? ('eye' as const) : ('eye-off' as const) },
    { id: 'size', label: unicode ? '◫' : '\u{ea90}', dim: t.column === 'date', hint: t.column === 'date' ? (settings.showAge ? 'show sizes' : 'show ages') : t.column === 'size' ? 'show lines of code' : t.column === 'loc' ? 'show file counts' : 'show dates', icon: 'columns' as const },
    { id: 'collapse', label: unicode ? '⊟' : '\u{eac5}', dim: true, hint: t.expanded.length ? 'collapse all' : 'expand all', icon: t.expanded.length ? 'square-minus' as const : 'square-plus' as const },
    { id: 'autocollapse', label: unicode ? '◷' : '\u{ea82}', dim: !autoCollapseOn(), hint: 'auto-collapse opened folders', icon: 'folder-minus' as const },
    ...(ui.nativeScroll ? [] : [{ id: 'split', label: unicode ? '⊡' : '\u{eb57}', dim: !t.split, hint: t.split ? 'hide preview' : 'show preview', icon: 'panel' as const }]),
    ...(desk ? [{ id: 'shimmer', label: '', dim: !settings.shimmerOn, hint: settings.shimmerOn ? 'disable agent activity shimmer effect' : 'enable agent activity shimmer effect', icon: 'clawd' as const }] : []),
    { id: 'refresh', label: unicode ? '↻' : '\u{eb37}', dim: !ui.reloading, hint: 'reload tree and git', icon: 'refresh' as const },
  ]
  const wordButtons = plainButtons.map(b => ({ ...b, label: b.id === 'outside' ? `outside ${guarding.outside.length}` : b.id === 'edits' ? `changed ${edited}` : (WORDS[b.id] ?? b.label) }))
  const wordWidth = wordButtons.reduce((w, b) => w + b.label.length + 1, 1)
  const buttons = settings.glyphSetting === 'text' && e.props.bodyColumns - wordWidth >= 8 ? wordButtons : plainButtons
  const rootGlyph = unicode ? '■' : t.top === t.root ? '\u{f09b}' : '\u{e5fe}'
  const header = t.top ? [t.top.split('/').pop() ?? t.top, t.prefix.replace(/\/$/, '')].filter(Boolean).join('/') : t.root.split('/').pop() || t.root
  // Ramzi's patch: the buttons never all vanish. The folder name keeps NAME_MIN columns (cut at its start
  // past that), and what does not fit goes, least needed first, behind a ⋯ button that lists it below.
  const name = nameShown(header)
  // The name's tint: the icon and the name, with a column's padding at each end (ROOT_ICON_PX wide icon).
  const namePx = 2 * COL_PX + ROOT_ICON_PX + [...name].length * NAME_CHAR_PX
  const toolRoom = desk
    ? e.props.bodyColumns * COL_PX - namePx - GAP_PX_HEAD
    : e.props.bodyColumns - Math.min(header.length, NAME_MIN) - 4
  type ToolButton = { id: string; label: string; dim: boolean; hint: string; icon: IconName; count?: number; word?: boolean }
  // In columns (the terminal, and a tooltip's room); the desktop's fit uses fitWidth, in pixels.
  const toolWidth = (list: ToolButton[], gap: number) => list.reduce((w, b) => w + (desk && !b.word ? DESK_ICON_COLS + (b.count ? String(b.count).length + 1 : 0) : [...b.label].length), 0) + gap * Math.max(0, list.length - 1) + 1
  const fitWidth = (list: ToolButton[]) => (desk ? list.reduce((w, b) => w + (b.word ? [...b.label].length * NAME_CHAR_PX + WORD_PAD_PX : ICON_PX + (b.count ? (String(b.count).length + 1) * NAME_CHAR_PX : 0)), 0) : toolWidth(list, 1))
  const more: ToolButton = { id: 'more', label: unicode ? '⋯' : '\u{ea7c}', dim: !ui.moreOpen, hint: ui.moreOpen ? 'hide the other buttons' : 'more buttons', icon: 'ellipsis' }
  let fitted: ToolButton[] = buttons
  for (const drop of DROP_ORDER) {
    if (fitWidth(fitted.length < buttons.length ? [...fitted, more] : fitted) <= toolRoom) break
    fitted = fitted.filter(b => b.id !== drop)
  }
  const overflow = buttons.filter(b => !fitted.includes(b))
  const shown = overflow.length ? [...fitted, more] : fitted
  // Each tooltip may reach left only as far as the pane's edge, from its button's right edge.
  const toolButtons = shown.map((b, i) => ({ ...b, room: e.props.bodyColumns - toolWidth(shown.slice(i + 1), 0) }))
  const moreOpen = ui.moreOpen && overflow.length > 0
  const toolGap = desk ? 0 : toolWidth(toolButtons, 2) <= toolRoom ? 2 : 1
  const tipButton = buttons.find(b => b.id === ui.hovered)
  const tipText = tipButton?.hint ?? ''
  const tipProps = tipButton && !tipButton.dim ? { color: desk ? accentText : theme.accent } : desk ? { color: theme.fg ? ink(theme.fg, 'text') : 'text' } : theme.fg ? { color: theme.fg } : {}
  return { totals, rootCounts, toolButtons, toolGap, tipText, tipProps, rootGlyph, header, name, overflow, moreOpen }
}

export type Toolbar = ReturnType<typeof toolbarOf>

export function moreList(c: Look & Toolbar) {
  const { Box, Text, Client, clicks, Svg, desk, mutedInk, accentInk, deskHover, overflow, moreOpen, labelButton } = c
  if (!moreOpen) return null
  return (
    <Box key="more-list" flexDirection="column">
      {overflow.map(b =>
        desk && Svg && clicks ? (
          <Box key={`more-${b.id}`} position="relative" flexDirection="row" alignItems="center" hover={{ backgroundColor: deskHover }}>
            <Svg key={`more-icon-${b.id}`} source={toolSvg(b.icon, b.dim ? mutedInk : accentInk)} alt={`${b.id} button`} width={24} height={24} />
            <Text dimColor={b.dim}>{b.hint}</Text>
            <Box position="absolute" top={0} left={0} right={0} bottom={0}>
              <Client key={`button-${b.id}`} module="./button.tsx" props={{ id: b.id, label: '', dim: b.dim } satisfies ButtonProps} width="100%" height="100%" />
            </Box>
          </Box>
        ) : (
          <Box key={`more-${b.id}`} flexDirection="row" gap={1}>
            {labelButton(b)}
            <Text dimColor>{b.hint}</Text>
          </Box>
        ),
      )}
    </Box>
  )
}

export function headerBar($: EngineInterface, c: Look & Layout & Toolbar) {
  const { e, t, Box, Text, Button, Client, clicks, Svg, desk, theme, mutedText, rowColors, accentInk, accentText, mutedInk, button, tip, toolButtons, toolGap, rootGlyph, name, rowTint, inSet } = c
  const rootName = e.props.isFocused ? <Text bold color={accentText} wrap="truncate-end">{name}</Text> : <Text {...mutedText} wrap="truncate-end">{name}</Text>
  return (
    desk && Svg ? (
      <Box key="head" flexDirection="row" alignItems="center">
        {/* Ramzi's patch: hovering the folder's name or icon shows its full path, from the filesystem's root. */}
        {/* The name never shrinks for the buttons: it is cut by its own length (nameShown). Its tint has a
            column's padding at each end and no chevron slot before the icon, so it sits centred. */}
        <Box key="head-name" flexDirection="row" alignItems="center" flexShrink={0} position="relative">
        <Box flexDirection="row" alignItems="center" flexShrink={0} position="relative" paddingX={1} {...rowTint(t.cursor === t.root, inSet.has(t.root))}>
          <Svg key="root-icon" source={rootIconSvg(t.top === t.root ? 'github' : 'folder-open', e.props.isFocused ? accentInk : mutedInk)} alt="root folder" width={ROOT_ICON_PX} height={ROW_PX} />
          {/* In a cloud session, with no click layer, the name is the Button that selects the root. */}
          {clicks ? rootName : <Button key="root" plain label={name} onPress={() => void clickEntry($, ROOT_PRESS)}>{rootName}</Button>}
          {clicks ? (
            <Box position="absolute" top={0} left={0} right={0} bottom={0}>
              <Client key="hit:root" module="./hit.tsx" props={{ id: ROOT_PRESS, keys: false } satisfies HitProps} width="100%" height="100%" />
            </Box>
          ) : null}
        </Box>
        {tip('root-path', t.root, { side: 'left', cut: 'start' })}
        </Box>
        <Box flexGrow={1} />
        <Box flexDirection="row" alignItems="center" flexShrink={0}>
          {toolButtons.map(button)}
        </Box>
      </Box>
    ) : (
      <Box flexDirection="row">
        <Box flexDirection="row" flexShrink={1} overflow="hidden" backgroundColor={t.cursor === t.root ? rowColors.activeBg || undefined : undefined}>
          <Button key="root" plain onPress={() => void clickEntry($, ROOT_PRESS)}>
            <Text color={theme.accent}>{`${rootGlyph} `}</Text>
            <Text bold color={theme.accent} wrap="truncate-end">{name}</Text>
          </Button>
        </Box>
        <Box flexGrow={1} />
        <Box flexDirection="row" gap={toolGap}>
          {toolButtons.map(button)}
          <Text> </Text>
        </Box>
      </Box>
    )
  )
}
