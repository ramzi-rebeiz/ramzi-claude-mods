import type { EngineInterface, RenderElement } from 'claude-code'
import type { Look } from './look'
import { previewing, settings, machine } from './state'
import { loadPreview, previewLines, jumpDiff, scrollPreview, diffFile, editPreview, parkPreview, closePreview } from './preview'
import { diffWindow } from './diff'
import { inside, relative } from './tree'
import { shortPath } from './util'
import { OUTSIDE } from './consts'
import { isMarkdown } from './peek'
import type { RowsProps } from './rows'

// Ramzi's patch: the terminal's preview, drawn in place of the tree. On the desktop the preview is a
// tab of its own beside the tree (previewtab.tsx), so this draws for the terminal alone.
export async function previewPane($: EngineInterface, v: Look): Promise<RenderElement> {
  const { e, t, unicode, Box, Text, Button, Client, theme, ground, mutedText, rowColors, button, hint } = v
  if (previewing.previewed?.path !== t.preview) await loadPreview($, t.preview)
  const p = previewing.previewed
  const first = p?.diff ? 0 : (p?.first ?? 0)
  const markdown = isMarkdown(t.preview)
  const all = p?.diff?.length ?? (p?.text ?? '').split('\n').length
  previewing.previewRows = Math.max(4, (e.props.scroll?.bodyRows ?? 40) - (p?.note ? 3 : 2))
  const start = p?.diff ? Math.min(t.previewTop, Math.max(0, all - 1)) : Math.min(t.previewTop, Math.max(0, all - previewing.previewRows))
  const win = p?.diff ? diffWindow(p.diff, start, previewing.previewRows) : previewLines(p?.text ?? '', start, previewing.previewRows, markdown)
  previewing.previewLine = first + win.top + 1
  const name = t.preview !== t.root && inside(t.root, t.preview) ? relative(t.root, t.preview) : shortPath(t.preview)
  const listing = t.preview === OUTSIDE
  const external = { id: 'external', label: settings.glyphSetting === 'text' ? 'open' : unicode ? '↗' : '\u{eb14}', dim: true, hint: 'open in default app' }
  return (
    <Box flexDirection="column" minHeight={Math.max(1, e.props.scroll?.bodyRows ?? 1)} backgroundColor={ground}>
      <Box flexDirection="row">
        <Button key="back" plain hotkey="h" autoFocus={settings.editWithSetting || machine.inTmux || machine.inHerdr ? undefined : true} label={unicode ? '← files' : '\u{ea9b} files'} onPress={() => void closePreview($)} />
        <Text> </Text>
        <Box flexShrink={1} flexGrow={1}>
          <Text bold wrap="truncate-start">{name}</Text>
        </Box>
        {listing ? null : hint([external], 8 + name.length)}
        {listing ? null : button(external)}
      </Box>
      <Box flexDirection="row" gap={2}>
        {([['j', '↓', '\u{ea9a}', 1], ['k', '↑', '\u{eaa1}', -1], ['f', 'page ↓', '\u{ea9a} page', previewing.previewRows - 2], ['b', 'page ↑', '\u{eaa1} page', 2 - previewing.previewRows]] as const).map(([k, plain, nerd, by]) => {
          const step = p?.diff && (k === 'j' || k === 'k') ? (p.diff.some(l => l.kind === '@') ? 'file' : 'hunk') : ''
          const label = step ? `${unicode ? plain : nerd} ${step}` : unicode ? plain : nerd
          return <Button key={`pv-${k}`} plain dimColor hotkey={k} label={label} onPress={() => void (step ? jumpDiff($, by > 0 ? 1 : -1) : scrollPreview($, by)).then(() => parkPreview($))} />
        })}
        {listing ? null : <Button key="pv-d" plain dimColor hotkey="d" label={p?.diff ? (t.nodes.find(n => n.id === t.preview)?.kind === 'dir' ? 'tree' : 'file') : 'diff'} onPress={() => void diffFile($, t.preview)} />}
        {!listing && (settings.editWithSetting || machine.inTmux || machine.inHerdr) ? <Button key="edit" plain dimColor autoFocus hotkey="e" label={`${unicode ? 'edit' : '\u{ea73} edit'} :${previewing.previewLine}`} onPress={() => void editPreview($, t.preview)} /> : null}
      </Box>
      {p?.note ? <Text {...mutedText}>{p.note}</Text> : null}
      <Client
        key="rows"
        module="./rows.tsx"
        props={{ rows: [], active: '', ...rowColors, pointer: false, preview: 'segments' in win ? { text: '', path: t.preview, startLine: win.top + 1, markdown: false, segments: win.segments, titleColor: theme.accent } : { text: win.text, path: t.preview, startLine: first + win.top + 1, markdown } } satisfies RowsProps}
      />
    </Box>
  )
}
