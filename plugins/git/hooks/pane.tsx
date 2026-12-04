// The Git pane as drawn: the tab strip, the Graph tab (headline, repo picker, lanes, commit rows with
// their menu), the Commit tab (the commit double-clicked last, with its diff) and the PRs tab (a card a
// PR), for the desktop app, a cloud session (no Client) and the terminal; and the strip above the prompt
// naming the picked commit. It reads $.state (state.ts) and draws; every press it draws comes back
// through register.tsx's hooks to press.ts.
import type { Elements, EngineInterface, RenderElement, RenderInputOf } from 'claude-code'
import type { Ci, CommitView, GraphRow, GraphView, LaneView, Picked, PrRow, PrState, RepoChoice, Review } from '../types'
import { BUTTON_PX } from './drawn'
import { branchUrl, commitUrl, compareUrl, repoUrl } from './git'
import { headlineText, laneLabel } from './graph'
import { countSvg, chipSvg, chipWidth, PILL_PX, pillSvg, pillWidth, ROW_PX, rowGlyphs, rowSvg, sliceWidth, type Tone } from './picture'
import { clientOf, paneRows, tildePath } from './platform'
import { agesText, ago, aheadText, behindText, ciMark, CIS, COLUMNS, REVIEW_LABEL, REVIEWS, tableRows } from './prs'
import { get, run } from './state'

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

// The Commit tab lists at most this many files; the diff under it has them all.
const COMMIT_FILES = 40
// The search terms, said once, in the box itself.
const SEARCH_HINT = 'Search   (column:text, age:>7)'
// A review state's pill; its colour says whose move it is: red yours (Changes requested), amber the
// reviewer's (Approval required, Re-review requested), green nobody's (Changes approved), Draft grey.
const GREY: Tone = { light: '#59636e', dark: '#9198a1' }
const GREEN: Tone = { light: '#1a7f37', dark: '#3fb950' }
const REVIEW_TONE: Record<Review, Tone> = {
  approved: GREEN,
  'changes asked': { light: '#cf222e', dark: '#f85149' },
  // Two of GitHub's warm colours, told apart: its orange-amber for a PR sent back to the reviewer, its
  // attention amber for one waiting on a first review.
  're-review': { light: '#bc4c00', dark: '#db6d28' },
  waiting: { light: '#9a6700', dark: '#d29922' },
  draft: { ...GREY, faint: true },
}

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
export const prColor = (state: string) => (state === 'OPEN' ? GOOD : state === 'MERGED' ? MERGED : BAD)
const ciColor = (c: Ci) => (c === 'passing' ? GOOD : c === 'failing' ? BAD : c === 'running' ? BUSY : undefined)
// Ramzi's patch: below this many columns a lane, the headline and a PR card drop their longer words
// for compact ones (↑2 ↓67, #160, 4m), so nothing wraps inside a one-line row.
const TIGHT_COLS = 72
const tight = (c: { cols: number }) => c.cols < TIGHT_COLS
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
// (hit.tsx posts { press: true }, which press.ts runs by this key); a `tip` shows as the tab strip's
// hint while the pointer is on it (hit.tsx's { over }), never as a box over other rows (Build-13); in a cloud session,
// which draws no Client, and on the terminal, a Button pressed by the same key. `word` is what a cloud
// Button says a press does; the terminal shows the label, bracketed while lit. `flash` (a fill count) draws
// the desktop chip's two pulses, new with each count; `blink` inverts the terminal's label (a cloud
// Button's word takes a dot) while the timers in press.ts hold it on.
function control(c: Ctx, key: string, label: string, o: { lit?: boolean; word?: string; tip?: string; flash?: number; blink?: boolean } = {}): RenderElement {
  const { Box, Text, Button } = c.els
  const { Svg, Client } = c
  if (c.desk && Svg && Client) {
    if (o.tip) run.hints.set(key, o.tip)
    else run.hints.delete(key)
    const w = chipWidth(label)
    const sig = `${o.lit ? 'on' : 'off'}-${label}${o.flash ? `-f${o.flash}` : ''}`
    return (
      <Box key={`box-${key}`} position="relative" flexShrink={0} flexDirection="row" alignItems="center">
        <Box {...LAYER} {...HERE} hover={AWAY}>
          <Svg key={`${key}-pic-${sig}`} source={chipSvg(label, Boolean(o.lit), false, Boolean(o.flash))} alt={label} width={w} height={BUTTON_PX} />
        </Box>
        <Box {...LAYER} {...AWAY} hover={HERE}>
          <Svg key={`${key}-lit-${sig}`} source={chipSvg(label, Boolean(o.lit), true, Boolean(o.flash))} alt={label} width={w} height={BUTTON_PX} />
        </Box>
        <Svg key={`${key}-room`} source={room(w, BUTTON_PX)} alt={label} width={w} height={BUTTON_PX} />
        <Box position="absolute" top={0} left={0} right={0} bottom={0}>
          <Client key={key} module="./hit.tsx" props={o.tip ? { id: key, over: true } : { id: key }} width="100%" height="100%" />
        </Box>
      </Box>
    )
  }
  if (c.desk) return <Button key={key} label={`${o.blink ? '● ' : ''}${o.word ?? label}`} onPress={() => undefined} />
  if (o.blink)
    return (
      <Button key={key} plain onPress={() => undefined}>
        <Text inverse bold>{o.lit ? `[${label}]` : ` ${label} `}</Text>
      </Button>
    )
  return (
    <Button key={key} plain dimColor={!o.lit} onPress={() => undefined}>
      {o.lit ? `[${label}]` : ` ${label} `}
    </Button>
  )
}

// A pill: on the desktop a picture filled faintly in its colour (picture.ts); elsewhere its word in the
// colour, a faint one dimmed.
// Ramzi's patch: a count with a tooltip saying what it counts. On the desktop a countSvg picture whose
// <title> is the browser's own tooltip, never a Box revealed on hover (Build-13); elsewhere the text.
const AMBER: Tone = { light: '#9a6700', dark: '#d29922' }
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
const aheadTip = (n: number, branch: string, base: string) => `${plural(n, 'commit')} on ${branch} that ${base} doesn't have yet`
const behindTip = (n: number, branch: string, base: string) => `${plural(n, 'commit')} on ${base} that ${branch} doesn't have yet; rebase or merge ${base} to catch up`
function count(c: Ctx, key: string, text: string, tip: string, tone: Tone, small = false): RenderElement {
  const { Text } = c.els
  if (c.desk && c.Svg) {
    const p = countSvg(text, tone, tip, small ? 11.5 : 13)
    return <c.Svg key={`${key}:${text}`} source={p.source} alt={tip} width={p.w} height={p.h} isInteractive />
  }
  return tone === AMBER ? <Text color={BUSY}>{text}</Text> : <Text dimColor>{text}</Text>
}

function pill(c: Ctx, key: string, label: string, tone: Tone): RenderElement {
  const { Box, Text } = c.els
  if (c.desk && c.Svg)
    return (
      <Box key={key} flexShrink={0} flexDirection="row" alignItems="center">
        <c.Svg key={`${key}-${label}-${tone.dark}`} source={pillSvg(label, tone)} alt={label} width={pillWidth(label)} height={PILL_PX} />
      </Box>
    )
  return (
    <Text key={key} color={tone.dark} dimColor={tone.faint} bold>
      {label}
    </Text>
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

// ---- The tab strip, shared by every tab ----

type Tab = 'graph' | 'prs' | 'commit'
async function tabStrip($: EngineInterface, c: Ctx, tab: Tab): Promise<RenderElement> {
  const { Box, Text } = c.els
  const note = await get($, 'note')
  // The Commit chip flashes after each fill until press.ts's timer says it has played.
  const flash = await get($, 'flash')
  return (
    <Box key="strip" flexDirection="column" width={c.cols}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" width={c.cols}>
        <Box flexDirection="row" gap={1} flexShrink={0}>
          {control(c, 'tab-prs', 'PRs', { lit: tab === 'prs', word: 'Show the PRs' })}
          {control(c, 'tab-graph', 'Graph', { lit: tab === 'graph', word: 'Show the graph' })}
          {control(c, 'tab-commit', 'Commit', { lit: tab === 'commit', word: 'Show the commit', flash: flash.live ? flash.n : 0, blink: await get($, 'blink') })}
        </Box>
        <Box flexGrow={1} flexShrink={1} overflow="hidden" height={1} marginX={1}>
          {run.hovered && run.hints.get(run.hovered) ? (
            <Text dimColor wrap="truncate-end">
              {run.hints.get(run.hovered)}
            </Text>
          ) : null}
        </Box>
        {control(c, 'refresh', '↻ Refresh', { word: 'Refresh', tip: 'git fetch, then read the graph and the PRs again' })}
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
    </Box>
  )
}

function laneRow(c: Ctx, g: GraphView, l: LaneView, lit: boolean): RenderElement {
  const { Box, Text } = c.els
  const narrow = tight(c)
  const head = l.name === g.branch
  const label = laneLabel(l, g.base)
  // What the lane says beside its name: wide, "from master · ↑2 ahead"; narrow, "↑2". The count
  // carries its tooltip.
  const live = l.kind !== 'main' && !l.done
  const detail = l.kind === 'main' ? '' : l.done ? doneWord(l) : narrow ? '' : `${label} · `
  const more = live && !narrow && l.older ? ` · ${l.older} older not drawn` : ''
  const pr = l.pr ? (narrow || l.pr.state !== 'OPEN' ? `#${l.pr.number}` : `#${l.pr.number} ${REVIEW_LABEL[l.pr.review].toLowerCase()}`) : ''
  return (
    <Box key={`lane:${l.name}`} flexDirection="row" alignItems="center" gap={1} width={c.cols} backgroundColor={lit ? LANE_TINT : undefined} height={1}>
      {c.desk && c.Svg ? <c.Svg key={`dot:${l.name}:${l.color}:${l.done}`} source={dotSvg(l.color, l.done)} alt={l.name} width={14} height={14} /> : <Text color={l.color}>{l.done ? '○' : '●'}</Text>}
      <Box flexGrow={1} flexShrink={1} overflow="hidden" height={1}>
        <Text bold={!l.done} dimColor={l.done} color={l.done ? undefined : l.color} wrap="truncate-end">
          {l.name}
          {head ? <Text dimColor>{narrow ? ' ◂' : '  ◂ checked out'}</Text> : null}
        </Text>
      </Box>
      {detail || live ? (
        <Box flexShrink={0} flexDirection="row" alignItems="center" height={1}>
          {detail ? <Text dimColor>{detail}</Text> : null}
          {live ? count(c, `lane-ahead:${l.name}`, narrow ? `↑${l.ahead}` : `↑${l.ahead} ahead`, aheadTip(l.ahead, l.name, g.base), GREY) : null}
          {more ? <Text dimColor>{more}</Text> : null}
        </Box>
      ) : null}
      {l.pr ? <Box flexShrink={0} height={1}>{link(c, `lane-pr:${l.name}`, l.pr.url, pr, prColor(l.pr.state))}</Box> : null}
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

// What the actions of a commit link to: its hash, its repo on GitHub, the base it compares with, its PR.
type Acts = { hash: string; slug: string; base: string; pr: { number: number; state: PrState; url: string } | null }

// A commit's actions: the right-click menu's row (with ✕), and in the terminal and a cloud session the
// picked row's; and the Commit tab's row, whose Open the diff draws the diff under it, or hides it.
function actions(c: Ctx, a: Acts, prefix: 'menu' | 'commit', diffShown = false): RenderElement {
  const { Box, Text } = c.els
  const menu = prefix === 'menu'
  return (
    <Box key={`${prefix}:${a.hash}`} flexDirection="row" alignItems="center" gap={1} flexWrap="wrap">
      <Text dimColor>{short(a.hash)}</Text>
      {control(c, `copy:${a.hash}`, 'Copy hash', { word: 'Copy hash' })}
      {a.slug ? link(c, `${prefix}-gh:${a.hash}`, commitUrl(a.slug, a.hash), '↗ Open on GitHub', ACCENT) : null}
      {a.pr ? link(c, `${prefix}-pr:${a.hash}`, a.pr.url, `↗ PR #${a.pr.number}`, prColor(a.pr.state)) : null}
      {a.slug ? link(c, `${prefix}-cmp:${a.hash}`, compareUrl(a.slug, a.base, a.hash), `↗ Compare with ${a.base}`, ACCENT) : null}
      {menu ? control(c, `diff:${a.hash}`, 'Open the diff', { word: 'Open the diff' }) : diffShown ? control(c, 'commit-diff-hide', 'Hide the diff', { word: 'Hide the diff' }) : control(c, 'commit-diff', 'Open the diff', { word: 'Open the diff' })}
      {menu ? control(c, 'menu-close', '✕', { word: 'Close' }) : null}
    </Box>
  )
}
const menuActs = (g: GraphView, row: GraphRow): Acts => {
  const pr = g.lanes[row.lane]?.pr
  return { hash: row.hash, slug: g.slug, base: g.base, pr: pr ? { number: pr.number, state: pr.state, url: pr.url } : null }
}

// One commit row. Desktop: the row's slice of the graph, the subject, the branch chips and the age; a
// click layer (rowhit.tsx) over the row picks it (a left click), fills the Commit tab (a double-click)
// or opens its menu (a right click). Elsewhere the row is a Button whose press picks it and opens its
// actions under it, and whose second press within the double-click time fills the Commit tab.
function commitRow(c: Ctx, g: GraphView, row: GraphRow, picked: boolean, menu: boolean): RenderElement[] {
  const { Box, Text, Button } = c.els
  const { Svg, Client } = c
  const lane = g.lanes[row.lane]
  const out: RenderElement[] = []
  if (c.desk && Svg) {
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
      </Box>,
    )
    if (menu || (!Client && picked)) out.push(actions(c, menuActs(g, row), 'menu'))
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
  if (picked) out.push(actions(c, menuActs(g, row), 'menu'))
  return out
}

// ---- The Commit tab ----

// The message under the subject, without the co-author trailers (named beside the author) and the blank
// lines at its ends.
function messageLines(body: string): string[] {
  const lines = body.split('\n').filter(l => !/^Co-Authored-By:/i.test(l))
  while (lines.length && !lines[0]!.trim()) lines.shift()
  while (lines.length && !lines.at(-1)!.trim()) lines.pop()
  return lines
}

// The commit double-clicked last: its subject, who and when, its message, its branches, its files, its
// actions, and its diff once asked for. Before any double-click, a line saying how to fill it.
async function commitTab($: EngineInterface, c: Ctx): Promise<RenderElement[]> {
  const { Box, Text, Code } = c.els
  const cv: CommitView | null = await get($, 'commit')
  if (!cv)
    return [
      <Text key="commit-none" dimColor wrap="wrap">
        Double-click a commit in Graph to see it here.
      </Text>,
    ]
  const diff = await get($, 'diff')
  const shown = diff && diff.hash === cv.hash ? diff : null
  const row = cv.row
  const who = row.coAuthors.length ? `${row.author} with ${row.coAuthors.join(', ')}` : row.author
  const body = messageLines(row.body)
  const add = row.files.reduce((n, f) => n + f.add, 0)
  const del = row.files.reduce((n, f) => n + f.del, 0)
  const files = row.files.slice(0, COMMIT_FILES)
  const out: RenderElement[] = [
    <Box key="commit-head" flexDirection="column" width={c.cols} marginTop={c.desk ? 1 : 0}>
      <Text size="heading" weight="semibold" wrap="wrap">
        {row.subject}
      </Text>
      <Text dimColor wrap="wrap">
        <Text weight="semibold">{who}</Text>
        {`  ·  ${when(row.time, c.now)}  ·  ${cv.repo}`}
      </Text>
    </Box>,
  ]
  if (body.length)
    out.push(
      <Box key="commit-body" flexDirection="column" width={c.cols} marginTop={1}>
        {body.map((l, i) => (
          <Text key={`body${i}`} wrap="wrap">
            {l || ' '}
          </Text>
        ))}
      </Box>,
    )
  if (cv.tips.length)
    out.push(
      <Box key="commit-tips" flexDirection="row" alignItems="center" gap={1} flexWrap="wrap" width={c.cols} marginTop={1}>
        {cv.tips.map(t => pill(c, `tip:${t.label}`, t.label, { light: t.color, dark: t.color }))}
      </Box>,
    )
  out.push(
    <Box key="commit-files" flexDirection="column" width={c.cols} marginTop={1}>
      <Text dimColor>
        {`${row.files.length} file${row.files.length === 1 ? '' : 's'} changed  `}
        <Text color={GOOD}>{`+${add}`}</Text>
        <Text color={BAD}>{` −${del}`}</Text>
      </Text>
      {files.map(f => (
        <Box key={`file:${f.path}`} flexDirection="row" gap={1} height={1}>
          <Box flexShrink={1} overflow="hidden" height={1}>
            <Text wrap="truncate-start">{f.path}</Text>
          </Box>
          <Text color={GOOD}>{`+${f.add}`}</Text>
          <Text color={BAD}>{`−${f.del}`}</Text>
        </Box>
      ))}
      {row.files.length > files.length ? <Text dimColor>{`… ${row.files.length - files.length} more files; the diff has them all`}</Text> : null}
    </Box>,
  )
  out.push(
    <Box key="commit-acts" width={c.cols} marginTop={1}>
      {actions(c, { hash: cv.hash, slug: cv.slug, base: cv.base, pr: cv.pr }, 'commit', Boolean(shown))}
    </Box>,
  )
  if (shown) {
    if (!shown.files.length) out.push(<Text key="diff-none" dimColor>No changes to show (a merge, or an empty commit).</Text>)
    for (const f of shown.files)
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
    if (shown.cut) out.push(<Text key="diff-cut" dimColor>{'… the rest is too long to draw here; Open on GitHub shows all of it.'}</Text>)
  }
  return out
}

// ---- The Graph tab's rows ----
async function graphTab($: EngineInterface, c: Ctx): Promise<RenderElement[]> {
  const { Box, Text } = c.els
  const g = await get($, 'graph')
  const repos = await get($, 'repos')
  const follow = await get($, 'follow')
  const view = await get($, 'view')
  const out: RenderElement[] = []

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

  // Ramzi's patch: the header is three quiet rows. The checked-out branch in its lane's colour, with how
  // far it is ahead of and behind the default branch (behind in amber) and its PR at the right; the
  // repo picker; then the switches, each saying what it shows, and when the graph was read.
  const narrow = tight(c)
  const headLane = g.lanes.find(l => l.name === g.branch)
  const hl = g.headline
  out.push(
    <Box key="headline" flexDirection="row" alignItems="center" gap={1} width={c.cols} height={1} marginTop={c.desk ? 1 : 0}>
      <Box flexShrink={1} overflow="hidden" height={1}>
        <Text bold color={headLane?.color} wrap="truncate-end">
          {g.branch === 'HEAD' ? 'detached HEAD' : g.branch}
        </Text>
      </Box>
      {hl ? (
        <Box flexShrink={0} flexDirection="row" gap={1} height={1}>
          {count(c, 'head-ahead', narrow ? `↑${hl.ahead}` : `↑${hl.ahead} ahead`, aheadTip(hl.ahead, g.branch, g.base), GREY)}
          {count(c, 'head-behind', narrow ? `↓${hl.behind}` : `↓${hl.behind} behind ${g.base}`, behindTip(hl.behind, g.branch, g.base), hl.behind > 0 ? AMBER : GREY)}
        </Box>
      ) : (
        <Box flexShrink={1} overflow="hidden" height={1}>
          <Text dimColor wrap="truncate-end">{headlineText(g)}</Text>
        </Box>
      )}
      <Box flexGrow={1} />
      {headPr ? <Box flexShrink={0} height={1}>{link(c, 'head-pr', headPr.url, `#${headPr.number}`, prColor(headPr.state))}</Box> : null}
    </Box>,
  )
  out.push(repoPicker(c, repos, g.copy, follow))

  const folded = g.lanes.filter(l => l.done && !l.shown).length
  const showAll = await get($, 'showAll')
  const showDone = await get($, 'showDone')
  // An additive switch carries its count in its label, on or off.
  out.push(
    <Box key="switches" flexDirection="row" alignItems="center" gap={1} flexWrap="wrap" width={c.cols}>
      {control(c, 'follow', 'Follow edits', { lit: follow, word: follow ? 'Stop following edits' : 'Follow edits', tip: follow ? 'On: the graph follows the repo Claude last edited in this chat' : 'Off: the graph stays on the repo you picked' })}
      {g.others || showAll ? control(c, 'show-all', `Others' branches · ${g.others}`, { lit: showAll, word: showAll ? 'Show only mine' : `Show others' branches (${g.others})`, tip: showAll ? "Showing other people's branches too; press to show only yours" : `${g.others} branches of other people are hidden; press to show them` }) : null}
      {folded || showDone ? control(c, 'show-done', `Merged · ${showDone ? g.lanes.filter(l => l.done).length : folded}`, { lit: showDone, word: showDone ? 'Fold merged branches' : `Show merged branches (${folded})`, tip: showDone ? 'Branches whose PR merged or closed are shown dimmed; press to fold them away' : `${folded} branches whose PR merged or closed are folded away; press to show them` }) : null}
      <Box flexGrow={1} />
      <Text dimColor wrap="truncate-end">{at ? `read ${ago(at, c.now)} ago` : ''}</Text>
    </Box>,
  )

  // The lanes, each in its colour with where it left from and its PR. Ramzi's patch: a quiet heading
  // says what the list is and what its ↑ counts, so it reads without a legend.
  const shownLanes = g.lanes.filter(l => l.shown)
  out.push(
    <Box key="lanes" flexDirection="column" width={c.cols} marginTop={1}>
      <Box key="lanes-head" flexDirection="row" alignItems="center" width={c.cols} height={1}>
        <Text dimColor>{`Branches · ${shownLanes.length}`}</Text>
        <Box flexGrow={1} />
        <Box flexShrink={1} overflow="hidden" height={1}>
          <Text dimColor wrap="truncate-end">{narrow ? `↑ not in ${g.base}` : `↑ commits not in ${g.base} yet`}</Text>
        </Box>
      </Box>
      {shownLanes.map(l => laneRow(c, g, l, l.name === lane))}
    </Box>,
  )

  const rows = g.rows.flatMap(r => commitRow(c, g, r, picked?.hash === r.hash && picked.copy === g.copy, menu === r.hash))
  out.push(
    <Box key="rows" flexDirection="column" width={c.cols} marginTop={1}>
      {rows}
    </Box>,
  )
  if (!g.rows.length) out.push(<Text key="no-rows" dimColor>No commits to draw.</Text>)
  return out
}

// ---- The PRs tab ----

// The branch's way to the Graph tab: shows that repo's graph with its lane marked.
const graphKey = (row: PrRow) => `br:${row.slug}#${row.number}`

// One PR as a card of two lines. Line 1: its review state as a pill, its title, its number. Line 2,
// quieter (footnote size on the desktop): repo › branch, the jump to its graph, CI, how far behind and
// ahead of main, and its age. The desktop tints the whole card under the pointer.
function prCard(c: Ctx, row: PrRow): RenderElement {
  const { Box, Text, Button, Link } = c.els
  const id = `${row.slug}#${row.number}`
  const small = c.desk ? ('footnote' as const) : undefined
  const ci = ciMark(row.ci)
  const narrow = tight(c)
  const behind = row.behind ? (narrow ? `↓${row.behind}` : behindText(row)) : ''
  const ahead = row.ahead ? (narrow ? `↑${row.ahead}` : aheadText(row)) : ''
  const ages = narrow ? ago(row.updated, c.now) : agesText(row, c.now)
  return (
    <Box key={`pr:${id}`} flexDirection="column" width={c.cols} paddingX={c.desk ? 1 : 0} marginBottom={1} {...(c.desk ? { hover: { backgroundColor: HOVER_TINT } } : {})}>
      <Box flexDirection="row" alignItems="center" gap={1} height={1}>
        {pill(c, `rv:${id}`, REVIEW_LABEL[row.review], REVIEW_TONE[row.review])}
        <Box flexGrow={1} flexShrink={1} overflow="hidden" height={1}>
          <Text wrap="truncate-end">{row.title}</Text>
        </Box>
        <Text key={`pr:${id}`} dimColor>
          <Link href={row.url}>{`#${row.number}`}</Link>
        </Text>
      </Box>
      <Box flexDirection="row" alignItems="center" gap={2} height={1}>
        <Box flexDirection="row" alignItems="center" gap={1} flexShrink={1} overflow="hidden" height={1}>
          <Box flexShrink={1} overflow="hidden" height={1}>
            <Text size={small} dimColor wrap="truncate-end">
              {/* Ramzi's patch: the session that opened it leads, so the card says what project it is. */}
              {row.session ? <Text color={ACCENT} dimColor={false}>{row.session}</Text> : null}
              {row.session ? ' · ' : null}
              {narrow ? null : <Link href={repoUrl(row.slug)}>{row.repo}</Link>}
              {narrow ? null : ' › '}
              <Link href={branchUrl(row.slug, row.head)}>{row.head}</Link>
            </Text>
          </Box>
          {row.cloned ? (
            <Button key={graphKey(row)} plain dimColor onPress={() => undefined}>
              ⎇
            </Button>
          ) : null}
        </Box>
        {ci ? (
          <Box flexShrink={0} height={1}>
            <Text size={small} color={ciColor(row.ci)}>{ci}</Text>
          </Box>
        ) : null}
        {behind ? (
          <Box flexShrink={0} height={1}>
            {count(c, `pr-behind:${id}`, behind, behindTip(row.behind ?? 0, row.head, row.base), AMBER, true)}
          </Box>
        ) : null}
        {ahead ? (
          <Box flexShrink={0} height={1}>
            {count(c, `pr-ahead:${id}`, ahead, aheadTip(row.ahead ?? 0, row.head, row.base), GREY, true)}
          </Box>
        ) : null}
        <Box flexGrow={1} />
        <Box flexShrink={0} height={1}>
          <Text size={small} dimColor>{ages}</Text>
        </Box>
      </Box>
    </Box>
  )
}

async function prsTab($: EngineInterface, c: Ctx): Promise<RenderElement[]> {
  const { Box, Text, Input, Select } = c.els
  const rows = await get($, 'prs')
  const at = await get($, 'prsAt')
  const query = await get($, 'query')
  const filters = await get($, 'filters')
  const sort = await get($, 'sort')
  const shown = tableRows(rows, { query, filters, sort, now: c.now })
  const out: RenderElement[] = []

  out.push(
    <Text key="count" dimColor wrap="truncate-end">
      {at ? `${rows.length} open PR${rows.length === 1 ? '' : 's'} of yours${shown.length !== rows.length ? ` · ${shown.length} shown` : ''} · read ${ago(at, c.now)} ago` : 'Reading your PRs from GitHub…'}
    </Text>,
  )
  // The Search box, its row its own.
  if (Input)
    out.push(
      <Box key="search" flexDirection="row" width={c.cols} marginTop={c.desk ? 1 : 0}>
        <Box flexGrow={1}>
          <Input key="q" placeholder={SEARCH_HINT} value={query} onSubmit={() => undefined} />
        </Box>
      </Box>,
    )
  // The filters, then what they sort by and which way: one row, or two (filters, then sort) when the pane
  // is too narrow for one, never squashed (each group keeps its width and wraps whole).
  const repoNames = [...new Set(rows.map(r => r.slug))].sort()
  const narrowed = Boolean(query || filters.repo || filters.review || filters.ci)
  out.push(
    <Box key="controls" flexDirection="row" alignItems="center" flexWrap="wrap" columnGap={4} width={c.cols} marginTop={1}>
      {Select ? (
        <Box key="filter-group" flexDirection="row" alignItems="center" gap={2} flexShrink={0}>
          <Select key="f-repo" label="Repo" options={[{ value: '', label: 'All' }, ...repoNames.map(s => ({ value: s, label: s.split('/')[1] ?? s }))]} value={filters.repo} onSelect={() => undefined} />
          <Select key="f-review" label="Review" options={[{ value: '', label: 'All' }, ...REVIEWS.map(r => ({ value: r, label: REVIEW_LABEL[r] }))]} value={filters.review} onSelect={() => undefined} />
          <Select key="f-ci" label="CI" options={[{ value: '', label: 'All' }, ...CIS.map(s => ({ value: s, label: s === 'none' ? 'no checks' : s }))]} value={filters.ci} onSelect={() => undefined} />
          {narrowed ? control(c, 'clear', 'Clear', { word: 'Clear the search', tip: 'Clear the search and every filter' }) : null}
        </Box>
      ) : null}
      <Box key="sort-group" flexDirection="row" alignItems="center" gap={1} flexShrink={0}>
        {Select ? <Select key="sort-by" label="Sort by" options={COLUMNS.map(col => ({ value: col.id, label: col.label }))} value={sort.col} onSelect={() => undefined} /> : null}
        {control(c, 'sort-dir', sort.desc ? '↓ Descending' : '↑ Ascending', { word: sort.desc ? 'Sort ascending' : 'Sort descending' })}
      </Box>
    </Box>,
  )

  if (at && !shown.length) out.push(<Text key="none" dimColor>{rows.length ? 'No PR matches the search.' : 'No open PRs of yours.'}</Text>)
  out.push(
    <Box key="cards" flexDirection="column" width={c.cols} marginTop={1}>
      {shown.map(row => prCard(c, row))}
    </Box>,
  )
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
  const body = tab === 'prs' ? await prsTab($, c) : tab === 'commit' ? await commitTab($, c) : await graphTab($, c)
  return (
    <Box flexDirection="column" width={c.cols} minHeight={paneRows(e)}>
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

