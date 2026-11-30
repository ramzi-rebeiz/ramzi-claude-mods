import type { EngineInterface, RenderElement } from 'claude-code'
import type { FileTree } from '../types'
import { type PaneEvent, lookOf, twoLooks } from './look'
import { tab, ui, previewing, settings, metrics } from './state'
import { PREVIEW, OUTSIDE } from './consts'
import { get } from './store'
import { readPreview, diffPreview, type Preview } from './preview'
import { diffWindow, diffCounts, GROUP } from './diff'
import { inside, relative, formatSize } from './tree'
import { shortPath, has } from './util'
import { iconSvg, DESK, type IconName } from './svg'
import { iconButtonSvg, ICON_BTN_PX } from './referenced'
import { pngSize, extension, isMarkdown } from './peek'
import { BUTTON_PX, COL_PX } from './drawn'
import { markdownSplit } from './refs'
import { rowsOf } from './order'
import { openFile } from './editor'
import { wantCounts } from './sizes'
import { goTo } from './nav'
import { appendLog } from './platform'
import type { ButtonProps } from './button'

// Ramzi's patch: the desktop's Preview tab, a pane of its own (PREVIEW) beside the tree. It shows the
// tree's selection, follows it as it moves, and is the only preview the desktop has: a double-click or
// space on a file, d, a search hit, a reply's reference and w all open it (showTab), so there is one
// path to it. It never opens by itself (Mods-2's exception), and it adds nothing to what Claude reads.

// The desktop is the surface the tree last drew on, as the native scroll is.
export const deskPreview = () => ui.nativeScroll

// SvgProps' cap on `source`; a picture drawn whole must fit under it, its bytes as base64 and the
// wrapper around them.
const SVG_MAX = 131_072
const IMAGE_BYTES = 96_000
const CHANGED_MAX = 50

const selectionOf = (t: FileTree) => t.selected || t.cursor
const isDir = (t: FileTree, p: string) => p === t.root || t.nodes.find(n => n.id === p)?.kind === 'dir'
// A file Claude changed (its dot) or git deleted opens on its diff.
const dotted = (t: FileTree, p: string) => Boolean(t.edits?.[p]) || t.git[p] === 'D'
const changedBelow = (t: FileTree, dir: string) => (t.counts[dir] ?? [0, 0, 0]).some(n => n > 0) || Object.keys(t.edits ?? {}).some(p => p !== dir && inside(dir, p))
const changed = (t: FileTree, p: string) => p !== OUTSIDE && (isDir(t, p) ? changedBelow(t, p) : Boolean(t.edits?.[p] || t.git[p]))
const nameOf = (p: string) => (p === OUTSIDE ? 'outside writes' : p.split('/').filter(Boolean).pop() || p)
const titleOf = (p: string) => `Preview · ${nameOf(p)}`
const keyOf = (p: string, diff: boolean) => `${p}\0${diff}`

// Opens the tab on `path` (or retitles it when open), `diff` saying whether it shows the changes.
// `loaded` is the preview its opener already read, so it is not read twice. The target holds until the
// tree's selection moves.
export async function showTab($: EngineInterface, path: string, o: { diff: boolean; loaded?: Preview }): Promise<void> {
  tab.path = path
  tab.seen = selectionOf(await get($))
  tab.diff = o.diff
  tab.key = o.loaded ? keyOf(path, o.diff) : ''
  if (o.loaded) previewing.previewed = o.loaded
  if (previewing.deskLine && previewing.deskLine.path !== path) previewing.deskLine = null
  tab.title = titleOf(path)
  // A refused open is logged, never swallowed: 0.25.0's tab failed to open in the app and said nothing.
  await $.ui.open({ id: PREVIEW, title: tab.title }).catch(err => appendLog($, 'file-tree', `preview open: ${String(err instanceof Error ? err.message : err)}`))
  tab.open = true
  void $.ui.invalidate('ui.render')
}

export async function closeTab($: EngineInterface): Promise<void> {
  tab.open = false
  await $.ui.close({ id: PREVIEW }).catch(() => undefined)
}

// The next file in the tree's visible order from the one shown, '' at an end.
function neighbour(t: FileTree, by: 1 | -1): string {
  const rows = rowsOf(t).map(r => r.node)
  let at = rows.findIndex(n => n.id === tab.path)
  if (at < 0) at = rows.findIndex(n => n.id === t.cursor)
  for (let k = at + by; k >= 0 && k < rows.length; k += by) if (rows[k]?.kind !== 'dir') return rows[k]?.id ?? ''
  return ''
}

// A message from a header button's click layer (button.tsx posts { press: true }).
export async function tabMessage($: EngineInterface, element: string, data: unknown): Promise<void> {
  if (has(data, 'press') && data.press === true) await tabPress($, element)
}

// A press of a header button (`element` is its key, button-pv-<id>): from its click layer's message, or
// in a cloud session from the Button drawn in its place (register.tsx's ui.press hook): one path.
export async function tabPress($: EngineInterface, element: string): Promise<void> {
  const t = await get($)
  if (element === 'button-pv-prev' || element === 'button-pv-next') {
    const id = neighbour(t, element === 'button-pv-prev' ? -1 : 1)
    if (id) await goTo($, id)
  } else if (element === 'button-pv-diff') {
    tab.diff = !tab.diff
    tab.key = ''
    void $.ui.invalidate('ui.render')
  } else if (element === 'button-pv-open' && tab.path) await openFile($, tab.path, settings.openWithSetting === 'preview' ? { mode: '' } : {})
}

// An SVG's own size: its width and height, else its viewBox, else the browser's default of 300 by 150.
function svgSize(text: string): { width: number; height: number } | null {
  const tag = /<svg\b[^>]*>/i.exec(text)?.[0]
  if (!tag) return null
  const num = (name: string) => Number(new RegExp(`\\s${name}\\s*=\\s*["']\\s*([\\d.]+)(?:px)?\\s*["']`, 'i').exec(tag)?.[1] ?? 0)
  const box = /\sviewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(tag)
  const vw = Number(box?.[1] ?? 0)
  const vh = Number(box?.[2] ?? 0)
  let w = num('width')
  let h = num('height')
  if (!w || !h) {
    if (vw && vh) [w, h] = w ? [w, (w * vh) / vw] : h ? [(h * vw) / vh, h] : [vw, vh]
    else [w, h] = [300, 150]
  }
  return { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) }
}

// A PNG or SVG drawn whole, embedded in an Svg while it fits the Svg's cap; past it, a line saying so.
async function picturePreview($: EngineInterface, path: string): Promise<Preview | null> {
  const ext = extension(path)
  if (ext !== 'png' && ext !== 'svg') return null
  const stat = await $.fs.stat(path).catch(() => null)
  if (!stat || stat.kind !== 'file') return null
  const type = `${ext.toUpperCase()} image`
  const big = { path, text: '', note: `${type}, ${formatSize(stat.size)}, too large to show here` }
  if (stat.size > IMAGE_BYTES) return big
  const { base64 } = await $.fs.read(path, { as: 'bytes' }).catch(() => ({ base64: '' }))
  const size = ext === 'png' ? pngSize(Uint8Array.from(atob(base64.slice(0, 32)), c => c.charCodeAt(0))) : svgSize(String(await $.fs.read(path).catch(() => '')))
  if (!base64 || !size) return { path, text: '', note: `${type}, ${formatSize(stat.size)}, could not read it` }
  const source = `<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}" viewBox="0 0 ${size.width} ${size.height}"><image width="${size.width}" height="${size.height}" href="data:image/${ext === 'png' ? 'png' : 'svg+xml'};base64,${base64}"/></svg>`
  if (source.length > SVG_MAX) return big
  return { path, text: '', note: `${type}, ${size.width}×${size.height}, ${formatSize(stat.size)}`, picture: { source, ...size } }
}

// What the tab shows of its target, read once per target and mode; a folder's summary is drawn live
// from the tree instead (null).
async function loaded($: EngineInterface, t: FileTree): Promise<Preview | null> {
  const path = tab.path
  if (tab.key === keyOf(path, tab.diff) && previewing.previewed?.path === path) return previewing.previewed
  let p: Preview | null = null
  if (tab.diff) {
    p = await diffPreview($, path, isDir(t, path))
    if (!p) tab.diff = false
  }
  if (!p && isDir(t, path)) return null
  if (!p) p = (await picturePreview($, path)) ?? (await readPreview($, path, 1, previewing.deskLine?.path === path ? previewing.deskLine.line : undefined))
  previewing.previewed = p
  tab.key = keyOf(path, tab.diff)
  return p
}

export async function renderTab($: EngineInterface, e: PaneEvent): Promise<RenderElement> {
  const v = await lookOf($, e)
  const { t, unicode, Box, Text, Client, clicks, Svg, elements, ground, mutedText, accentText, addColor, delColor, dc, tip, labelButton } = v
  const { Code, Markdown } = elements
  if (!Svg) return <Box><Text {...mutedText}>The preview draws in the desktop app.</Text></Box>
  const sel = selectionOf(t)
  if (sel && sel !== tab.seen) {
    tab.seen = sel
    tab.path = sel
    tab.diff = dotted(t, sel)
    tab.key = ''
    if (previewing.deskLine?.path !== sel) previewing.deskLine = null
  }
  const title = titleOf(tab.path)
  if (tab.open && tab.path && title !== tab.title) {
    tab.title = title
    void $.ui.open({ id: PREVIEW, title }).catch(() => undefined)
  }
  const path = tab.path
  const bodyRows = Math.max(1, e.props.scroll?.bodyRows ?? 1)
  if (!path) return <Box flexDirection="column" minHeight={bodyRows} backgroundColor={ground}><Text {...mutedText}>Select a file in the tree to preview it.</Text></Box>
  const dir = isDir(t, path)
  const p = await loaded($, t)
  const name = path === OUTSIDE ? OUTSIDE : path !== t.root && inside(t.root, path) ? relative(t.root, path) : shortPath(path)
  const prev = neighbour(t, -1)
  const next = neighbour(t, 1)
  const open = settings.openWithSetting
  const openHint = !open || open === 'preview' ? 'open in the default app' : open === 'editor' ? 'open in the editor' : `open with ${open.split(/\s+/)[0]}`
  // label is the glyph or word a cloud session's Button shows in place of the drawn icon, as the
  // terminal's preview names the same acts.
  const words = settings.glyphSetting === 'text'
  const buttons: { id: string; icon: IconName; label: string; hint: string; off?: boolean }[] = [
    { id: 'prev', icon: 'arrow-up', label: words ? 'prev' : unicode ? '↑' : '\u{eaa1}', hint: 'previous file', off: !prev },
    { id: 'next', icon: 'arrow-down', label: words ? 'next' : unicode ? '↓' : '\u{ea9a}', hint: 'next file', off: !next },
    ...(changed(t, path) ? [{ id: 'diff', icon: (tab.diff ? (dir ? 'folder' : 'file-text') : 'diff') as IconName, label: tab.diff ? (dir ? 'folder' : 'file') : 'diff', hint: tab.diff ? (dir ? 'show the folder' : 'show the file') : 'show the changes' }] : []),
    ...(!dir && path !== OUTSIDE ? [{ id: 'open', icon: 'external-link' as const, label: words ? 'open' : unicode ? '↗' : '\u{eb14}', hint: openHint }] : []),
  ]
  const button = (b: (typeof buttons)[number], i: number) => {
    // A cloud session draws no Client (style-guide.md, Controls): the button is a Button by its glyph,
    // keyed button-pv-<id> as the click layer is, so its press takes the layer's path (tabPress).
    if (!clicks) return labelButton({ id: `pv-${b.id}`, label: b.label, dim: Boolean(b.off) })
    const pic = (over: boolean) => iconButtonSvg(iconSvg(b.icon, b.off ? DESK.edge : DESK.muted, 14), over && !b.off)
    return (
      <Box key={`pv-${b.id}`} position="relative" flexShrink={0} flexDirection="row" alignItems="center">
        {twoLooks({ Box, Svg }, `pv-${b.id}-icon`, { source: pic(false), alt: b.hint }, { source: pic(true), alt: b.hint }, ICON_BTN_PX, BUTTON_PX)}
        <Box position="absolute" top={0} left={0} right={0} bottom={0}>
          <Client key={`button-pv-${b.id}`} module="./button.tsx" props={{ id: `pv-${b.id}`, label: '', dim: false } satisfies ButtonProps} width="100%" height="100%" />
        </Box>
        {tip(`pv-${b.id}`, b.hint, { room: e.props.bodyColumns - 3 * (buttons.length - 1 - i) })}
      </Box>
    )
  }
  const markdown = isMarkdown(path)
  const code = (key: string, source: string, startLine?: number) =>
    markdown ? <Markdown key={key} text={source} /> : <Code key={key} source={source} path={path} {...(startLine ? { startLine } : {})} wrap="truncate-end" />
  let body: RenderElement
  if (!p) body = folderSummary($, v, path)
  else if (p.picture) {
    const width = Math.min(p.picture.width, Math.max(40, Math.floor(e.props.bodyColumns * COL_PX) - 16))
    body = <Svg key="pv-picture" source={p.picture.source} alt={nameOf(path)} width={width} height={Math.max(1, Math.round((p.picture.height * width) / p.picture.width))} />
  } else if (p.diff) {
    body = (
      <Box key="pv-diff" flexDirection="column">
        {diffWindow(p.diff, 0, p.diff.length).segments.map((g, i) => {
          const [add, del] = diffCounts(g.source)
          return (
            <Box key={`pv-seg-${i}`} flexDirection="column" marginBottom={1}>
              {g.title ? (
                <Box flexDirection="row" alignItems="center">
                  <Box flexGrow={1} flexShrink={1} overflow="hidden"><Text weight="semibold" color={g.title.startsWith(GROUP) ? accentText : undefined} wrap="truncate-start">{g.title}</Text></Box>
                  {add ? <Text color={dc(addColor)} tabular>{` +${add}`}</Text> : null}
                  {del ? <Text color={dc(delColor)} tabular>{` -${del}`}</Text> : null}
                </Box>
              ) : null}
              {g.source ? <Code source={g.source} path={g.title || path} format="diff" wrap="truncate-end" /> : null}
            </Box>
          )
        })}
      </Box>
    )
  } else if (p.text && previewing.deskLine?.path === path && previewing.deskLine.top > 0) {
    // A search hit or a reply's reference: the file split at its line, which the pane scrolls to.
    const first = p.first ?? 0
    const lines = p.text.split('\n')
    const at = Math.max(0, Math.min(previewing.deskLine.top - first, lines.length - 1))
    if (!previewing.deskLine.scrolled) {
      previewing.deskLine.scrolled = true
      $.clock.after(50, () => void $.ui.scroll({ to: { key: 'pv-line' }, in: PREVIEW, block: 'start' }).catch(() => undefined))
    }
    const [above, below] = markdown ? markdownSplit(p.text, at) : [lines.slice(0, at).join('\n'), lines.slice(at).join('\n')]
    body = (
      <Box key="pv-split" flexDirection="column">
        {code('pv-above', above, first + 1)}
        {code('pv-line', below, first + at + 1)}
      </Box>
    )
  } else if (p.text) body = code('pv-text', p.text, path === OUTSIDE ? undefined : (p.first ?? 0) + 1)
  else body = <Text key="pv-empty" {...mutedText}>{p.note || 'empty file'}</Text>
  return (
    <Box flexDirection="column" minHeight={bodyRows} backgroundColor={ground}>
      <Box key="pv-head" flexDirection="row" alignItems="center" columnGap={1}>
        <Box flexGrow={1} flexShrink={1} overflow="hidden"><Text weight="semibold" wrap="truncate-end">{name}</Text></Box>
        {buttons.map(button)}
      </Box>
      {p?.note && (p.text || p.diff || p.picture) ? <Text key="pv-note" {...mutedText} size="footnote">{p.note}</Text> : null}
      {body}
    </Box>
  )
}

// A folder: how many files it holds, its git counts, and the files changed under it.
function folderSummary($: EngineInterface, v: Awaited<ReturnType<typeof lookOf>>, dir: string): RenderElement {
  const { t, Box, Text, mutedText, tint, gitColors } = v
  const files = metrics.fileCounts.get(dir)
  if (files === undefined) wantCounts($, [dir])
  const here = t.nodes.filter(n => n.parent === dir).length
  const [untracked, modified, deleted] = t.counts[dir] ?? [0, 0, 0]
  const marks = new Map<string, string>()
  for (const [p, status] of Object.entries(t.git)) if (p !== dir && inside(dir, p)) marks.set(p, status)
  for (const p of Object.keys(t.edits ?? {})) if (p !== dir && inside(dir, p) && !marks.has(p)) marks.set(p, '●')
  const list = [...marks.keys()].sort()
  const counts = [untracked ? `${untracked} untracked` : '', modified ? `${modified} modified` : '', deleted ? `${deleted} deleted` : ''].filter(Boolean).join(', ')
  const count = files === undefined ? 'counting files…' : files < 0 ? `${here} entr${here === 1 ? 'y' : 'ies'}` : `${files} file${files === 1 ? '' : 's'}, ${here} entr${here === 1 ? 'y' : 'ies'} at the top`
  return (
    <Box key="pv-folder" flexDirection="column">
      <Text key="pv-count">{count}</Text>
      <Text key="pv-git" {...mutedText}>{counts ? `git: ${counts}` : 'no git changes'}</Text>
      {list.length ? <Text key="pv-changed" weight="semibold">{`${list.length} changed`}</Text> : null}
      {list.slice(0, CHANGED_MAX).map(p => (
        <Box key={`pv-ch:${p}`} flexDirection="row">
          <Box width={2} flexShrink={0}><Text {...tint(gitColors[marks.get(p) ?? ''])} bold>{marks.get(p)}</Text></Box>
          <Box flexShrink={1} overflow="hidden"><Text wrap="truncate-start">{relative(dir, p)}</Text></Box>
        </Box>
      ))}
      {list.length > CHANGED_MAX ? <Text key="pv-more" {...mutedText}>{`… ${list.length - CHANGED_MAX} more`}</Text> : null}
    </Box>
  )
}
