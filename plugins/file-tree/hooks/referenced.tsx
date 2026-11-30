import type { EngineInterface, RenderElement, RenderInputOf } from 'claude-code'
import type { FileNode, FileTree } from '../types'
import { picks } from './select'
import { exists } from './util'
import { settings, machine } from './state'
import { DESK, iconSvg, nodeIcon } from './svg'
import { fileIcon } from './icons'

export type BandEvent = RenderInputOf<'AbovePrompt', 'terminal'> | RenderInputOf<'AbovePrompt', 'desktop'>

// Ramzi's patch: what the next message's note names, read once for the note (prompt.submit) and the
// strip above the prompt alike, so the strip never shows an entry the note leaves out: the marked
// rows, or else the one selected row, less any that are gone from disk.
export async function referenced($: EngineInterface, t: FileTree): Promise<{ ids: string[]; marked: boolean }> {
  const picked = picks(t)
  const live = (await Promise.all(picked.ids.map(async p => ((await exists($, p)) ? p : '')))).filter(Boolean)
  return { ids: picked.marked ? live : live.slice(0, 1), marked: picked.marked }
}

const LABEL = 'Will be referenced:'
// The desktop wraps its chips; past this many the band would grow taller than the prompt it sits on.
const DESK_CHIPS = 12
const NAME_MAX = 32
// Lucide's paperclip, on the 24 grid the icons in svg.ts use.
const CLIP = 'm21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48'

function clipSvg(color: string, size = 14): string {
  const k = +(size / 24).toFixed(4)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path transform="scale(${k})" fill="none" stroke="${color}" d="${CLIP}"/></svg>`
}

const nameOf = (id: string) => id.slice(id.lastIndexOf('/') + 1) || id

function cut(name: string): string {
  const chars = [...name]
  if (chars.length <= NAME_MAX) return name
  const half = Math.floor((NAME_MAX - 1) / 2)
  return `${chars.slice(0, half).join('')}…${chars.slice(chars.length - (NAME_MAX - 1 - half)).join('')}`
}

const more = (n: number) => `+${n} more`

// The strip, or null when there is nothing to show: nothing selected, or the root alone, which is the
// whole tree rather than a pick from it.
export async function referencedBand($: EngineInterface, e: BandEvent, t: FileTree): Promise<RenderElement | null> {
  const { ids } = await referenced($, t)
  if (!ids.length || (ids.length === 1 && ids[0] === t.root)) return null
  const els = $.ui.resolve(e)
  const { Box, Text } = els
  const Svg = e.surface === 'desktop' && 'Svg' in els ? els.Svg : null
  const node = (id: string): FileNode => t.nodes.find(n => n.id === id) ?? { id, parent: '', name: nameOf(id), kind: id === t.root ? 'dir' : 'file', hidden: false, mtime: 0, size: 0, loaded: false }
  if (Svg) {
    const shown = ids.slice(0, ids.length > DESK_CHIPS ? DESK_CHIPS - 1 : DESK_CHIPS)
    return (
      <Box key="file-tree-referenced" flexDirection="row" flexWrap="wrap" alignItems="center" columnGap={1} rowGap={0}>
        <Svg key="referenced-clip" source={clipSvg(DESK.muted)} alt="the file tree's selection" width={14} height={14} />
        <Text key="referenced-label" dimColor size="footnote">{LABEL}</Text>
        {shown.map(id => {
          const n = node(id)
          const dir = n.kind === 'dir'
          return (
            <Box key={`referenced:${id}`} flexDirection="row" alignItems="center" columnGap={1} paddingX={1} backgroundColor={DESK.field} borderStyle="round" borderColor={DESK.edge}>
              <Svg key={`referenced-icon:${id}`} source={iconSvg(nodeIcon(n, false), dir ? DESK.accent : DESK.muted, 12)} alt={`${dir ? 'folder' : 'file'} ${id}`} width={12} height={12} />
              <Text key={`referenced-name:${id}`} size="footnote">{cut(n.name)}</Text>
            </Box>
          )
        })}
        {ids.length > shown.length ? <Text key="referenced-more" dimColor size="footnote">{more(ids.length - shown.length)}</Text> : null}
      </Box>
    )
  }
  // The terminal: one row, cut to the band's width with the count of what did not fit.
  const text = settings.glyphSetting === 'text'
  const unicode = text || settings.glyphSetting === 'plain' || (settings.glyphSetting === 'auto' && machine.noNerd)
  const glyph = (n: FileNode) => (text ? '' : unicode ? (n.kind === 'dir' ? '■ ' : '∙ ') : `${fileIcon(n, false, false)} `)
  const head = `${text ? '' : unicode ? '@ ' : '\u{f0c6} '}${LABEL}`
  const cols = typeof e.props.bodyColumns === 'number' && e.props.bodyColumns > 0 ? Math.floor(e.props.bodyColumns) : 80
  const chips: { id: string; icon: string; name: string }[] = []
  let used = [...head].length
  for (const [i, id] of ids.entries()) {
    const n = node(id)
    const chip = { id, icon: glyph(n), name: `${cut(n.name)}${text && n.kind === 'dir' ? '/' : ''}` }
    const w = 2 + [...chip.icon].length + [...chip.name].length
    const left = ids.length - i - 1
    if (used + w + (left ? 2 + more(left).length : 0) > cols && chips.length) break
    chips.push(chip)
    used += w
  }
  const rest = ids.length - chips.length
  return (
    <Box key="file-tree-referenced" flexDirection="row" height={1} overflow="hidden">
      <Text dimColor>{head}</Text>
      {chips.map(c => (
        <Box key={`referenced:${c.id}`} flexShrink={0}>
          <Text wrap="truncate-end">
            {'  '}
            <Text dimColor>{c.icon}</Text>
            {c.name}
          </Text>
        </Box>
      ))}
      {rest ? <Text dimColor>{`  ${more(rest)}`}</Text> : null}
    </Box>
  )
}
