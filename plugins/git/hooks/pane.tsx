// The Git pane as drawn: the tab strip, the Graph tab (headline, repo picker, lanes, commit rows with
// their hover card and menu), the diff view and the PRs tab, for the desktop app, a cloud session (no
// Client) and the terminal; and the strip above the prompt naming the picked commit. It reads $.state
// (state.ts) and draws; every press it draws comes back through register.tsx's hooks to press.ts.
import type { Elements, EngineInterface, RenderElement, RenderInputOf } from 'claude-code'
import type { Ci, GraphRow, GraphView, LaneView, Picked, PrRow, RepoChoice, Review } from '../types'
import { BUTTON_PX } from './drawn'
import { branchUrl, commitUrl, compareUrl, repoUrl } from './git'
import { chipSvg, chipWidth, ROW_PX, rowGlyphs, rowSvg, sliceWidth } from './picture'
import { clientOf, tildePath } from './platform'
import { ago, aheadBehindText, CIS, COLUMNS, REVIEWS, tableRows } from './prs'
import { get, run } from './state'
import type { ColumnId } from '../types'

export type PaneEvent = RenderInputOf<'Pane', 'terminal'> | RenderInputOf<'Pane', 'desktop'>
export type BandEvent = RenderInputOf<'AbovePrompt', 'terminal'> | RenderInputOf<'AbovePrompt', 'desktop'>
type Els = Elements['desktop']

export const OFF_LINE = 'Turned off. Open /mods to turn it on.'
// Colours that read in light and dark mode alike.
const GOOD = '#3fb950'
const BAD = '#f85149'
const BUSY = '#d29922'
const MERGED = '#a371f7'
const ACCENT = '#d97757'
const HOVER_TINT = '#8080801f'
const PICK_TINT = '#d977572e'
const LANE_TINT = '#8080802e'
const TIP_BG = 'text'
const TIP_INK = 'inverseText'

// The hover card's limits: lines of the message body and files listed.
const CARD_BODY = 8
const CARD_FILES = 10
// Below this many columns the PRs table draws each PR on two lines.
const WIDE_TABLE = 100

const LAYER = { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'center' } as const
const HERE = { top: 0, bottom: 0 }
const AWAY = { top: -999, bottom: 999 }
const room = (w: number, ht: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${ht}" viewBox="0 0 ${w} ${ht}"/>`
const dotSvg = (color: string, dim: boolean) => `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 14 14"><circle cx="7" cy="7" r="5" fill="${color}"${dim ? ' opacity="0.32"' : ''}/></svg>`

export const short = (hash: string) => hash.slice(0, 8)
const pad2 = (n: number) => String(n).padStart(2, '0')
export function when(ms: number, now: number): string {
  if (!ms) return ''
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())} · ${ago(ms, now)} ago`
}
export const headlineText = (g: GraphView) => (g.headline ? `${g.headline.ahead} ahead · ${g.headline.behind} behind ${g.base}` : g.branch === 'HEAD' ? 'detached HEAD' : `no ${g.baseRef} to compare with`)
// How a lane reads: "from main" or "on <branch>", the word the default branch goes by in this repo.
export const laneLabel = (l: LaneView, base: string) => (l.kind === 'main' ? '' : l.from === 'main' || l.from === base ? `from ${base}` : `on ${l.from}`)
export const prColor = (state: string) => (state === 'OPEN' ? GOOD : state === 'MERGED' ? MERGED : BAD)
const reviewColor = (r: Review) => (r === 'approved' ? GOOD : r === 'changes asked' ? BUSY : undefined)
const ciColor = (c: Ci) => (c === 'passing' ? GOOD : c === 'failing' ? BAD : c === 'running' ? BUSY : undefined)
const ciGlyph = (c: Ci) => (c === 'passing' ? '✓ passing' : c === 'failing' ? '✗ failing' : c === 'running' ? '● running' : '—')
const doneWord = (l: LaneView) => (l.pr?.state === 'MERGED' ? 'merged' : l.pr?.state === 'CLOSED' ? 'closed' : 'in main')

// What one drawing needs: the elements, the surface, the width and the clock.
type Ctx = {
  els: Els
  desk: boolean
  Svg: Els['Svg'] | undefined
  Client: Els['Client'] | undefined
  cols: number
  now: number
}

// A control: on the desktop a drawn chip (style-guide.md, Buttons) with its two looks and a click layer
// (hit.tsx posts { press: true }, which press.ts runs by this key) and a tooltip; in a cloud session,
// which draws no Client, and on the terminal, a Button pressed by the same key. `word` is what a cloud
// Button says a press does; the terminal shows the label, bracketed while lit.
function control(c: Ctx, key: string, label: string, o: { lit?: boolean; word?: string; tip?: string; right?: boolean } = {}): RenderElement {
  const { Box, Text, Button } = c.els
  const { Svg, Client } = c
  if (c.desk && Svg && Client) {
    const w = chipWidth(label)
    const sig = `${o.lit ? 'on' : 'off'}-${label}`
    return (
      <Box key={`box-${key}`} position="relative" flexShrink={0} flexDirection="row" alignItems="center">
        <Box {...LAYER} {...HERE} hover={AWAY}>
          <Svg key={`${key}-pic-${sig}`} source={chipSvg(label, Boolean(o.lit), false)} alt={label} width={w} height={BUTTON_PX} />
        </Box>
        <Box {...LAYER} {...AWAY} hover={HERE}>
          <Svg key={`${key}-lit-${sig}`} source={chipSvg(label, Boolean(o.lit), true)} alt={label} width={w} height={BUTTON_PX} />
        </Box>
        <Svg key={`${key}-room`} source={room(w, BUTTON_PX)} alt={label} width={w} height={BUTTON_PX} />
        <Box position="absolute" top={0} left={0} right={0} bottom={0}>
          <Client key={key} module="./hit.tsx" props={{ id: key }} width="100%" height="100%" />
        </Box>
        {o.tip ? (
          <Box display="none" hover={{ display: 'flex' }} position="absolute" top={1} {...(o.right ? { right: 0 } : { left: 0 })} width={Math.max(16, Math.min(36, c.cols - 2))} backgroundColor={TIP_BG} paddingX={1}>
            <Text color={TIP_INK} wrap="wrap">
              {o.tip}
            </Text>
          </Box>
        ) : null}
      </Box>
    )
  }
  if (c.desk) return <Button key={key} label={o.word ?? label} onPress={() => undefined} />
  return (
    <Button key={key} plain dimColor={!o.lit} onPress={() => undefined}>
      {o.lit ? `[${label}]` : ` ${label} `}
    </Button>
  )
}

// A link out to GitHub, in a colour of its own where one is given.
function link(c: Ctx, key: string, href: string, text: string, color?: string): RenderElement {
  const { Text, Link } = c.els
  return (
    <Text key={key} color={color} wrap="truncate-end">
      <Link href={href}>{text}</Link>
    </Text>
  )
}

// ---- The tab strip, shared by both tabs ----

async function tabStrip($: EngineInterface, c: Ctx, tab: 'graph' | 'prs'): Promise<RenderElement> {
  const { Box, Text } = c.els
  const note = await get($, 'note')
  return (
    <Box key="strip" flexDirection="column" width={c.cols}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" width={c.cols}>
        <Box flexDirection="row" gap={1} flexShrink={0}>
          {control(c, 'tab-graph', 'Graph', { lit: tab === 'graph', word: 'Show the graph' })}
          {control(c, 'tab-prs', 'PRs', { lit: tab === 'prs', word: 'Show the PRs' })}
        </Box>
        {control(c, 'refresh', '↻ Refresh', { word: 'Refresh', tip: 'git fetch, then read the graph and the PRs again', right: true })}
      </Box>
      {note ? (
        <Text dimColor wrap="wrap">
          {note}
        </Text>
      ) : null}
    </Box>
  )
}

// ---- The Graph tab ----

function repoPicker(c: Ctx, choices: readonly RepoChoice[], at: string, follow: boolean): RenderElement {
  const { Box, Text, Select } = c.els
  const options = choices.flatMap(r =>
    r.copies.map(cp => ({ value: cp.path, label: r.copies.length > 1 || cp.path !== `${run.home}/${r.name}` ? `${r.name} · ${tildePath(cp.path, run.home)} [${cp.branch}]` : `${r.name} [${cp.branch}]` })),
  )
  return (
    <Box key="picker" flexDirection="row" alignItems="center" gap={1} width={c.cols} flexWrap="wrap">
      {options.length && Select ? (
        <Box flexGrow={1} flexShrink={1}>
          <Select key="repo" label="Repo" options={options} value={options.some(o => o.value === at) ? at : (options[0]?.value ?? '')} onSelect={() => undefined} />
        </Box>
      ) : (
        <Text dimColor>{options.length ? '' : 'Looking for git repos under ~…'}</Text>
      )}
      {control(c, 'follow', 'Follow edits', { lit: follow, word: follow ? 'Stop following edits' : 'Follow edits', tip: 'On: the graph shows the repo last edited in this chat, and comes back to it when edits land' })}
    </Box>
  )
}

function laneRow(c: Ctx, g: GraphView, l: LaneView, lit: boolean): RenderElement {
  const { Box, Text } = c.els
  const label = laneLabel(l, g.base)
  const head = l.name === g.branch
  return (
    <Box key={`lane:${l.name}`} flexDirection="row" alignItems="center" gap={1} width={c.cols} backgroundColor={lit ? LANE_TINT : undefined} height={1}>
      {c.desk && c.Svg ? <c.Svg key={`dot:${l.name}:${l.color}:${l.done}`} source={dotSvg(l.color, l.done)} alt={l.name} width={14} height={14} /> : <Text color={l.color}>{l.done ? '○' : '●'}</Text>}
      <Box flexShrink={1} overflow="hidden" height={1}>
        <Text bold={!l.done} dimColor={l.done} color={l.done ? undefined : l.color} wrap="truncate-end">
          {`${l.name}${head ? ' (checked out)' : ''}`}
        </Text>
      </Box>
      {label ? <Text dimColor>{label}</Text> : null}
      {l.kind !== 'main' ? <Text dimColor>{l.done ? doneWord(l) : `${l.ahead} ahead${l.older ? ` · ${l.older} older not drawn` : ''}`}</Text> : null}
      {l.pr ? link(c, `lane-pr:${l.name}`, l.pr.url, `#${l.pr.number} ${l.pr.state.toLowerCase()}${l.pr.state === 'OPEN' ? ` · ${l.pr.review}` : ''}`, prColor(l.pr.state)) : null}
    </Box>
  )
}

// The chips on a row for the branches pointing at it, each with its PR's number linked to GitHub.
function tipChips(c: Ctx, g: GraphView, row: GraphRow): RenderElement[] {
  const { Text } = c.els
  const out: RenderElement[] = []
  for (const t of row.tips) {
    const lane = g.lanes[t.lane]
    out.push(
      <Text key={`tip:${row.hash}:${t.label}`} color={lane?.color} bold={t.head} dimColor={t.origin || row.dim}>
        {` ${t.head ? '◉ ' : ''}${t.label}`}
      </Text>,
    )
    if (!t.origin && lane?.pr && t.lane > 0) out.push(link(c, `tip-pr:${row.hash}:${t.label}`, lane.pr.url, ` #${lane.pr.number}`, prColor(lane.pr.state)))
  }
  return out
}

// What a commit says beyond its subject: who, when, the message, the files, the branches, the hash.
// The desktop draws it as the row's hover card; the terminal and a cloud session draw it under the
// picked row.
function cardLines(c: Ctx, g: GraphView, row: GraphRow, ink: string | undefined): RenderElement[] {
  const { Box, Text } = c.els
  const who = row.coAuthors.length ? `${row.author} with ${row.coAuthors.join(', ')}` : row.author
  const body = row.body ? row.body.split('\n').filter(l => !/^Co-Authored-By:/i.test(l)) : []
  const shownBody = body.slice(0, CARD_BODY)
  const files = row.files.slice(0, CARD_FILES)
  const add = row.files.reduce((n, f) => n + f.add, 0)
  const del = row.files.reduce((n, f) => n + f.del, 0)
  const lines: RenderElement[] = [
    <Text key="who" color={ink} wrap="truncate-end">
      <Text bold color={ink}>{who}</Text>
      {`  ${when(row.time, c.now)}`}
    </Text>,
    <Text key="subject" bold color={ink} wrap="wrap">
      {row.subject}
    </Text>,
    ...shownBody.map((l, i) => (
      <Text key={`body${i}`} color={ink} wrap="truncate-end">
        {l || ' '}
      </Text>
    )),
  ]
  if (body.length > shownBody.length) lines.push(<Text key="more-body" color={ink} dimColor>{`… ${body.length - shownBody.length} more lines`}</Text>)
  lines.push(
    <Text key="files-head" color={ink}>
      {`${row.files.length} file${row.files.length === 1 ? '' : 's'} changed `}
      <Text color={GOOD}>{`+${add}`}</Text>
      <Text color={BAD}>{` −${del}`}</Text>
    </Text>,
  )
  for (const f of files)
    lines.push(
      <Box key={`file:${f.path}`} flexDirection="row" gap={1} height={1}>
        <Box flexShrink={1} overflow="hidden" height={1}>
          <Text color={ink} wrap="truncate-start">
            {f.path}
          </Text>
        </Box>
        <Text color={GOOD}>{`+${f.add}`}</Text>
        <Text color={BAD}>{`−${f.del}`}</Text>
      </Box>,
    )
  if (row.files.length > files.length) lines.push(<Text key="more-files" color={ink} dimColor>{`… ${row.files.length - files.length} more files`}</Text>)
  if (row.tips.length)
    lines.push(
      <Text key="chips" wrap="wrap">
        {row.tips.map(t => (
          <Text key={`chip:${t.label}`} color={g.lanes[t.lane]?.color}>{`[${t.label}] `}</Text>
        ))}
      </Text>,
    )
  return lines
}

// The actions on a commit: the right-click menu on the desktop, the row's own actions elsewhere.
function actions(c: Ctx, g: GraphView, row: GraphRow, prefix: string): RenderElement {
  const { Box, Text } = c.els
  const lane = g.lanes[row.lane]
  const pr = lane?.pr
  return (
    <Box key={`${prefix}:${row.hash}`} flexDirection="row" alignItems="center" gap={1} flexWrap="wrap">
      <Text dimColor>{short(row.hash)}</Text>
      {control(c, `${prefix === 'menu' ? 'copy' : 'cardcopy'}:${row.hash}`, 'Copy hash', { word: 'Copy hash' })}
      {g.slug ? link(c, `${prefix}-gh:${row.hash}`, commitUrl(g.slug, row.hash), '↗ Open on GitHub', ACCENT) : null}
      {prefix === 'menu' && pr ? link(c, `${prefix}-pr:${row.hash}`, pr.url, `↗ PR #${pr.number}`, prColor(pr.state)) : null}
      {prefix === 'menu' && g.slug ? link(c, `${prefix}-cmp:${row.hash}`, compareUrl(g.slug, g.base, row.hash), `↗ Compare with ${g.base}`, ACCENT) : null}
      {prefix === 'menu' ? control(c, `diff:${row.hash}`, 'Open the diff', { word: 'Open the diff' }) : null}
      {prefix === 'menu' ? control(c, 'menu-close', '✕', { word: 'Close' }) : null}
    </Box>
  )
}

// One commit row. Desktop: the row's slice of the graph, the subject, the branch chips and the age; a
// click layer (rowhit.tsx) over the row picks it (a left click) or opens its menu (a right click), and
// a card under the pointer says the rest. Elsewhere the row is a Button whose press picks it and opens
// its details and actions under it.
function commitRow(c: Ctx, g: GraphView, row: GraphRow, picked: boolean, menu: boolean): RenderElement[] {
  const { Box, Text, Button } = c.els
  const { Svg, Client } = c
  const lane = g.lanes[row.lane]
  const out: RenderElement[] = []
  if (c.desk && Svg) {
    const card = Client ? (
      <Box display="none" hover={{ display: 'flex' }} position="absolute" top={1} left={0} width={c.cols} flexDirection="column" backgroundColor={TIP_BG} paddingX={1}>
        {cardLines(c, g, row, TIP_INK)}
        {actions(c, g, row, 'card')}
      </Box>
    ) : null
    out.push(
      <Box key={`row:${row.hash}`} position="relative" flexDirection="row" alignItems="center" width={c.cols} height={1} backgroundColor={picked ? PICK_TINT : undefined} hover={{ backgroundColor: picked ? PICK_TINT : HOVER_TINT }}>
        <Svg key={`g:${row.hash}:${g.cols}:${picked}:${row.segs.length}`} source={rowSvg(g.cols, row.segs, picked)} alt="" width={sliceWidth(g.cols)} height={ROW_PX} />
        <Box flexGrow={1} flexShrink={1} overflow="hidden" height={1} marginLeft={1}>
          <Text dimColor={row.dim} bold={picked} wrap="truncate-end">
            {row.subject}
          </Text>
        </Box>
        {Client ? (
          <Box position="absolute" top={0} left={0} right={0} bottom={0}>
            <Client key={`c:${row.hash}`} module="./rowhit.tsx" props={{ id: row.hash }} width="100%" height="100%" />
          </Box>
        ) : null}
        <Box flexDirection="row" flexShrink={0}>
          {tipChips(c, g, row)}
        </Box>
        {Client ? null : <Button key={`c:${row.hash}`} plain label={picked ? ' ◂' : ' ▸'} onPress={() => undefined} />}
        <Text dimColor>{` ${ago(row.time, c.now)}`}</Text>
        {card}
      </Box>,
    )
    if (menu || (!Client && picked)) out.push(actions(c, g, row, 'menu'))
    if (!Client && picked)
      out.push(
        <Box key={`detail:${row.hash}`} flexDirection="column" paddingLeft={2} width={c.cols}>
          {cardLines(c, g, row, undefined)}
        </Box>,
      )
    return out
  }
  out.push(
    <Box key={`row:${row.hash}`} flexDirection="row" width={c.cols} height={1}>
      <Button key={`c:${row.hash}`} plain dimColor={row.dim} onPress={() => undefined}>
        <Text color={lane?.color}>{rowGlyphs(g.cols, row.segs).padEnd(g.cols * 2)}</Text>
        <Text bold={picked} dimColor={row.dim}>{` ${row.subject}`}</Text>
      </Button>
      <Box flexDirection="row" flexShrink={0}>
        {tipChips(c, g, row)}
      </Box>
    </Box>,
  )
  if (picked) {
    out.push(
      <Box key={`detail:${row.hash}`} flexDirection="column" paddingLeft={2} width={c.cols}>
        {cardLines(c, g, row, undefined)}
      </Box>,
    )
    out.push(actions(c, g, row, 'menu'))
  }
  return out
}

async function graphTab($: EngineInterface, c: Ctx): Promise<RenderElement[]> {
  const { els } = c
  const { Box, Text, Code } = els
  const g = await get($, 'graph')
  const repos = await get($, 'repos')
  const follow = await get($, 'follow')
  const view = await get($, 'view')
  const diff = await get($, 'diff')
  const out: RenderElement[] = []

  if (diff) {
    out.push(
      <Box key="diff-head" flexDirection="row" alignItems="center" gap={1} width={c.cols}>
        {control(c, 'diff-back', '← Graph', { word: 'Back to the graph' })}
        <Box flexShrink={1} overflow="hidden" height={1}>
          <Text bold wrap="truncate-end">{`${short(diff.hash)} ${diff.subject}`}</Text>
        </Box>
      </Box>,
    )
    if (!diff.files.length) out.push(<Text key="diff-none" dimColor>No changes to show (a merge, or an empty commit).</Text>)
    for (const f of diff.files)
      out.push(
        <Box key={`diff:${f.path}`} flexDirection="column" width={c.cols} marginTop={1}>
          <Text wrap="truncate-start">
            <Text bold>{f.path}</Text>
            <Text color={GOOD}>{`  +${f.add}`}</Text>
            <Text color={BAD}>{` −${f.del}`}</Text>
          </Text>
          {f.patch ? <Code source={f.patch} path={f.path} format="diff" wrap="truncate-end" /> : <Text dimColor>binary or mode change only</Text>}
        </Box>,
      )
    if (diff.cut) out.push(<Text key="diff-cut" dimColor>{'… the rest is too long to draw here; Open on GitHub shows all of it.'}</Text>)
    return out
  }

  if (!g) {
    out.push(repoPicker(c, repos, view?.copy ?? '', follow))
    out.push(<Text key="loading" dimColor>{repos.length ? 'Reading the graph…' : 'Looking for git repos under ~…'}</Text>)
    return out
  }
  const lane = await get($, 'lane')
  const picked = await get($, 'picked')
  const menu = await get($, 'menu')
  const at = await get($, 'graphAt')
  const headPr = g.lanes.find(l => l.name === g.branch)?.pr

  out.push(
    <Box key="headline" flexDirection="column" width={c.cols} marginTop={c.desk ? 1 : 0}>
      <Text bold color={g.headline && g.headline.behind > 0 ? BUSY : undefined} wrap="wrap">
        {headlineText(g)}
      </Text>
      <Text dimColor wrap="truncate-end">
        {`${g.branch === 'HEAD' ? 'detached' : g.branch} in ${g.repo} · ${tildePath(g.copy, run.home)}`}
        {headPr ? <Text color={prColor(headPr.state)}>{`  #${headPr.number} ${headPr.state.toLowerCase()}`}</Text> : null}
      </Text>
    </Box>,
  )
  out.push(repoPicker(c, repos, g.copy, follow))

  const folded = g.lanes.filter(l => l.done && !l.shown).length
  const showAll = await get($, 'showAll')
  const showDone = await get($, 'showDone')
  out.push(
    <Box key="switches" flexDirection="row" alignItems="center" gap={1} flexWrap="wrap" width={c.cols}>
      {g.others || showAll ? control(c, 'show-all', showAll ? 'All branches' : `Others' · ${g.others}`, { lit: showAll, word: showAll ? 'Show only mine' : `Show others' branches (${g.others})`, tip: showAll ? 'Showing every branch; press to show only yours, main and the view branches' : `${g.others} branches of others are hidden; press to show them` }) : null}
      {folded || showDone ? control(c, 'show-done', showDone ? 'Merged shown' : `Merged · ${folded}`, { lit: showDone, word: showDone ? 'Fold merged branches' : `Show merged branches (${folded})`, tip: showDone ? 'Merged and closed branches are drawn dimmed; press to fold them' : `${folded} merged or closed branches are folded away; press to draw them dimmed` }) : null}
      <Text dimColor>{at ? `read ${ago(at, c.now)} ago` : ''}</Text>
    </Box>,
  )

  // The lanes, each in its colour with where it left from and its PR.
  out.push(
    <Box key="lanes" flexDirection="column" width={c.cols} marginTop={1}>
      {g.lanes.filter(l => l.shown).map(l => laneRow(c, g, l, l.name === lane))}
    </Box>,
  )

  const rows = g.rows.flatMap(r => commitRow(c, g, r, picked?.hash === r.hash && picked.copy === g.copy, menu === r.hash))
  // On the desktop each row's card opens downward over the rows below it, and a later drawing paints
  // over an earlier one, so the rows are drawn bottom first and laid out top first (column-reverse).
  out.push(
    c.desk && c.Client ? (
      <Box key="rows" flexDirection="column-reverse" width={c.cols} marginTop={1}>
        {rows.reverse()}
      </Box>
    ) : (
      <Box key="rows" flexDirection="column" width={c.cols} marginTop={1}>
        {rows}
      </Box>
    ),
  )
  if (!g.rows.length) out.push(<Text key="no-rows" dimColor>No commits to draw.</Text>)
  return out
}

// ---- The PRs tab ----

const widthOf = (id: ColumnId) => COLUMNS.find(col => col.id === id)?.width ?? 8

function prCell(c: Ctx, row: PrRow, id: ColumnId): RenderElement {
  const { Text } = c.els
  switch (id) {
    case 'repo':
      return link(c, `repo:${row.slug}#${row.number}`, repoUrl(row.slug), row.repo)
    case 'branch':
      return link(c, `branch:${row.slug}#${row.number}`, branchUrl(row.slug, row.head), row.head)
    case 'pr':
      return link(c, `pr:${row.slug}#${row.number}`, row.url, `#${row.number}`, GOOD)
    case 'about':
      return <Text wrap="truncate-end">{row.title}</Text>
    case 'review':
      return (
        <Text color={reviewColor(row.review)} dimColor={!reviewColor(row.review)} wrap="truncate-end">
          {row.review}
        </Text>
      )
    case 'ci':
      return (
        <Text color={ciColor(row.ci)} dimColor={row.ci === 'none'} wrap="truncate-end">
          {ciGlyph(row.ci)}
        </Text>
      )
    case 'age':
      return <Text dimColor>{ago(row.created, c.now)}</Text>
    case 'activity':
      return <Text>{ago(row.updated, c.now)}</Text>
    case 'main':
      return (
        <Text color={row.behind ? BUSY : undefined} dimColor={row.ahead === null}>
          {aheadBehindText(row.ahead, row.behind)}
        </Text>
      )
  }
}

// The branch's way to the Graph tab: shows that repo's graph with its lane marked.
const graphKey = (row: PrRow) => `br:${row.slug}#${row.number}`

async function prsTab($: EngineInterface, c: Ctx): Promise<RenderElement[]> {
  const { els } = c
  const { Box, Text, Button, Input, Select } = els
  const rows = await get($, 'prs')
  const at = await get($, 'prsAt')
  const query = await get($, 'query')
  const filters = await get($, 'filters')
  const sort = await get($, 'sort')
  const shown = tableRows(rows, { query, filters, sort, now: c.now })
  const out: RenderElement[] = []

  out.push(
    <Text key="count" bold wrap="truncate-end">
      {at ? `${rows.length} open PR${rows.length === 1 ? '' : 's'} of yours${shown.length !== rows.length ? ` · ${shown.length} shown` : ''}` : 'Reading your PRs from GitHub…'}
      <Text dimColor>{at ? `  read ${ago(at, c.now)} ago` : ''}</Text>
    </Text>,
  )
  if (Input)
    out.push(
      <Box key="search" flexDirection="row" alignItems="center" gap={1} width={c.cols}>
        <Box flexGrow={1} flexShrink={1}>
          <Input key="q" placeholder="Search" value={query} onSubmit={() => undefined} />
        </Box>
        {query || filters.repo || filters.review || filters.ci ? control(c, 'clear', 'Clear', { word: 'Clear the search', tip: 'Clear the search and every filter', right: true }) : null}
      </Box>,
    )
  const repoNames = [...new Set(rows.map(r => r.slug))].sort()
  if (Select)
    out.push(
      <Box key="filters" flexDirection="row" alignItems="center" gap={2} flexWrap="wrap" width={c.cols}>
        <Select key="f-repo" label="Repo" options={[{ value: '', label: 'All' }, ...repoNames.map(s => ({ value: s, label: s.split('/')[1] ?? s }))]} value={filters.repo} onSelect={() => undefined} />
        <Select key="f-review" label="Review" options={[{ value: '', label: 'All' }, ...REVIEWS.map(r => ({ value: r, label: r }))]} value={filters.review} onSelect={() => undefined} />
        <Select key="f-ci" label="CI" options={[{ value: '', label: 'All' }, ...CIS.map(s => ({ value: s, label: s === 'none' ? 'no checks' : s }))]} value={filters.ci} onSelect={() => undefined} />
      </Box>,
    )
  out.push(
    <Text key="hint" dimColor wrap="wrap">
      {'Search matches every column; column:text narrows one (branch:dc- review:changes), and age:>7 or behind:>0 compare.'}
    </Text>,
  )

  const wide = c.cols >= WIDE_TABLE
  const fixed = COLUMNS.filter(col => col.id !== 'about').reduce((n, col) => n + widthOf(col.id) + 1, 0)
  const aboutW = Math.max(12, c.cols - fixed - 1)
  const cellW = (id: ColumnId) => (id === 'about' ? aboutW : widthOf(id))
  const arrow = (id: ColumnId) => (sort.col === id ? (sort.desc ? ' ▼' : ' ▲') : '')
  // The header: every column sorts from its name; a second press turns it round.
  out.push(
    <Box key="head" flexDirection="row" flexWrap={wide ? 'nowrap' : 'wrap'} gap={1} width={c.cols} marginTop={1}>
      {COLUMNS.map(col => (
        <Box key={`h:${col.id}`} width={wide ? cellW(col.id) : undefined} flexShrink={0} height={1} overflow="hidden">
          <Button key={`sort:${col.id}`} plain dimColor={sort.col !== col.id} onPress={() => undefined}>
            {`${col.label}${arrow(col.id)}`}
          </Button>
        </Box>
      ))}
    </Box>,
  )
  if (at && !shown.length) out.push(<Text key="none" dimColor>{rows.length ? 'No PR matches the search.' : 'No open PRs of yours.'}</Text>)
  for (const row of shown) {
    const toGraph = row.cloned ? (
      <Button key={graphKey(row)} plain dimColor onPress={() => undefined}>
        ⎇
      </Button>
    ) : null
    if (wide)
      out.push(
        <Box key={`pr:${row.slug}#${row.number}`} flexDirection="row" gap={1} width={c.cols} height={1}>
          {COLUMNS.map(col => (
            <Box key={`${col.id}:${row.slug}#${row.number}`} flexDirection="row" width={cellW(col.id)} flexShrink={0} height={1} overflow="hidden">
              {col.id === 'branch' ? toGraph : null}
              {prCell(c, row, col.id)}
            </Box>
          ))}
        </Box>,
      )
    else
      out.push(
        <Box key={`pr:${row.slug}#${row.number}`} flexDirection="column" width={c.cols} marginTop={1}>
          <Box flexDirection="row" gap={1} height={1} width={c.cols} overflow="hidden">
            {prCell(c, row, 'pr')}
            {prCell(c, row, 'repo')}
            {toGraph}
            {prCell(c, row, 'branch')}
          </Box>
          <Box flexDirection="row" height={1} width={c.cols} overflow="hidden">
            {prCell(c, row, 'about')}
          </Box>
          <Box flexDirection="row" gap={2} height={1} width={c.cols} overflow="hidden">
            {prCell(c, row, 'review')}
            {prCell(c, row, 'ci')}
            <Text dimColor>{`${ago(row.created, c.now)} old · active ${ago(row.updated, c.now)} ago`}</Text>
            <Text dimColor>vs main</Text>
            {prCell(c, row, 'main')}
          </Box>
        </Box>,
      )
  }
  return out
}

// ---- The pane ----

export async function renderPane($: EngineInterface, e: PaneEvent): Promise<RenderElement> {
  const els = $.ui.resolve(e) as Els
  const { Box } = els
  const desk = e.surface === 'desktop'
  const c: Ctx = {
    els,
    desk,
    Svg: desk && 'Svg' in els ? els.Svg : undefined,
    Client: desk ? clientOf(els) : undefined,
    cols: Math.max(30, e.props.bodyColumns - 1),
    now: await $.clock.now(),
  }
  const tab = await get($, 'tab')
  const body = tab === 'prs' ? await prsTab($, c) : await graphTab($, c)
  return (
    <Box flexDirection="column" width={c.cols}>
      {await tabStrip($, c, tab)}
      {body}
    </Box>
  )
}

// ---- The strip above the prompt ----

// The picked commit, named where the next message is typed: what its note will name (prompt.submit).
export async function renderBand($: EngineInterface, e: BandEvent, picked: Picked): Promise<RenderElement> {
  const { Box, Text, Button } = $.ui.resolve(e) as Els
  return (
    <Box key="git-band" flexDirection="row" alignItems="center" gap={1} width={Math.max(20, e.props.bodyColumns)} height={1}>
      <Text color={ACCENT}>⎇</Text>
      <Box flexShrink={1} overflow="hidden" height={1}>
        <Text wrap="truncate-end">
          <Text dimColor>{'Git: this message names '}</Text>
          <Text bold>{short(picked.hash)}</Text>
          <Text dimColor>{` in ${picked.repo}  `}</Text>
          {picked.subject}
        </Text>
      </Box>
      <Button key="unpick" plain dimColor label="✕" onPress={() => undefined} />
    </Box>
  )
}

