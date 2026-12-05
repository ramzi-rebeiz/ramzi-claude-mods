import { type Engine, expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'
import { LOG_FORMAT, MY_PRS_QUERY, parseLog, slugOf, splitPatch } from './git'
import { cellText, DEFAULT_SORT, parseQuery, sortBy, tableRows, turnSort } from './prs'
import { rowGlyphs, rowSvg } from './picture'
import type { PrRow } from '../types'

// ---- A fake home: two repos, proj (a GitHub clone with Ramzi's branches) and other ----
//
// main:        m1 ← m2 ← m3                    (origin/main at m3)
// dc-ramzi-1:        m2 ← a1 ← a2               PR #5, open, approved
// dc-ramzi-2:                   a2 ← b1         checked out, PR #6, open, changes asked (stacked)
// dc-ramzi-0:  m1 ← z1                          PR #3, merged: done, folded
// feature-x:              m3 ← f1               someone else's: hidden until "show all"

const HOME = '/home/k'
const PROJ = `${HOME}/proj`
const OTHER = `${HOME}/other`
const T = 1_800_000_000 // seconds
type C = { hash: string; parents: string[]; subject: string; body?: string; author?: string; files?: string }
const C_: Record<string, C> = {
  m1: { hash: 'm1'.padEnd(40, '1'), parents: [], subject: 'Start' },
  m2: { hash: 'm2'.padEnd(40, '2'), parents: ['m1'], subject: 'Main two' },
  m3: { hash: 'm3'.padEnd(40, '3'), parents: ['m2'], subject: 'Main three' },
  a1: { hash: 'a1'.padEnd(40, 'a'), parents: ['m2'], subject: 'Lane one first' },
  a2: { hash: 'a2'.padEnd(40, 'a'), parents: ['a1'], subject: 'Lane one second' },
  b1: { hash: 'b1'.padEnd(40, 'b'), parents: ['a2'], subject: 'Stacked work', body: 'Why it was done.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>', author: 'Ramzi Rebeiz', files: '12\t3\tsrc/app.ts\n1\t0\tREADME.md' },
  z1: { hash: 'z1'.padEnd(40, 'z'), parents: ['m1'], subject: 'Merged long ago' },
  f1: { hash: 'f1'.padEnd(40, 'f'), parents: ['m3'], subject: 'Someone else' },
}
const H = (k: string) => C_[k]!.hash
const AGE: Record<string, number> = { m1: 9, m2: 8, m3: 2, a1: 7, a2: 6, b1: 1, z1: 10, f1: 3 }
function record(k: string): string {
  const c = C_[k]!
  const time = T - (AGE[k] ?? 0) * 3600
  return `\x1e${c.hash}\x1f${c.parents.map(H).join(' ')}\x1f${c.author ?? 'Daniel'}\x1f${c.author ? 'ramzi@x' : 'd@x'}\x1f${time}\x1f${c.subject}\n${c.body ?? ''}\n\x1f\n${c.files ?? '1\t1\tx.txt'}\n`
}
const REFS = [
  ['refs/heads/main', 'm3'],
  ['refs/remotes/origin/main', 'm3'],
  ['refs/heads/dc-ramzi-1', 'a2'],
  ['refs/remotes/origin/dc-ramzi-1', 'a2'],
  ['refs/heads/dc-ramzi-2', 'b1'],
  ['refs/heads/dc-ramzi-0', 'z1'],
  ['refs/remotes/origin/feature-x', 'f1'],
]
  .map(([ref, k]) => `${ref}\t${H(k!)}\t${T}`)
  .join('\n')
const PATCH = `diff --git a/src/app.ts b/src/app.ts\nindex 1..2 100644\n--- a/src/app.ts\n+++ b/src/app.ts\n@@ -1,2 +1,3 @@\n keep\n-old line\n+new line\n+another\n`

const REPO_PRS = JSON.stringify([
  { number: 5, title: 'Lane one', url: 'https://github.com/ramzi/proj/pull/5', state: 'OPEN', headRefName: 'dc-ramzi-1', baseRefName: 'main', isDraft: false, reviewDecision: 'APPROVED', createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-02T00:00:00Z' },
  { number: 6, title: 'Stacked', url: 'https://github.com/ramzi/proj/pull/6', state: 'OPEN', headRefName: 'dc-ramzi-2', baseRefName: 'main', isDraft: false, reviewDecision: 'CHANGES_REQUESTED', createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-03T00:00:00Z' },
  { number: 3, title: 'Old', url: 'https://github.com/ramzi/proj/pull/3', state: 'MERGED', headRefName: 'dc-ramzi-0', baseRefName: 'main', isDraft: false, reviewDecision: 'APPROVED', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-02T00:00:00Z' },
])
const NOW_MS = T * 1000
const iso = (hoursAgo: number) => new Date(NOW_MS - hoursAgo * 3_600_000).toISOString()
const MY_PRS = JSON.stringify({
  data: {
    search: {
      nodes: [
        { number: 6, title: 'Stacked work for the reports', url: 'https://github.com/ramzi/proj/pull/6', state: 'OPEN', createdAt: iso(72), updatedAt: iso(2), isDraft: false, headRefName: 'dc-ramzi-2', baseRefName: 'main', reviewDecision: 'CHANGES_REQUESTED', repository: { nameWithOwner: 'ramzi/proj', name: 'proj' }, commits: { totalCount: 3, nodes: [{ commit: { statusCheckRollup: { state: 'FAILURE' } } }] } },
        { number: 9, title: 'A library change', url: 'https://github.com/ramzi/lib/pull/9', state: 'OPEN', createdAt: iso(240), updatedAt: iso(30), isDraft: false, headRefName: 'lib-ramzi-1', baseRefName: 'main', reviewDecision: 'APPROVED', repository: { nameWithOwner: 'ramzi/lib', name: 'lib' }, commits: { totalCount: 4, nodes: [{ commit: { statusCheckRollup: { state: 'SUCCESS' } } }] } },
      ],
    },
  },
})

type World = { env?: Record<string, string>; files: Record<string, string>; ran: string[][]; opened: string[]; up: Set<string>; copied: string[]; toasts: string[]; branch?: string }

function world(on: On, w: World) {
  mock.env(on, { HOME, ...(w.env ?? {}) })
  const clock = mock.clock(on, { now: NOW_MS })
  mock.store(on)
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 'sid' }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.open', (_$, e) => {
    w.opened.push(e.focus ? `front:${e.id}` : e.id)
    w.up.add(e.id)
    return { value: { isPlaced: true } }
  })
  on('ui.close', (_$, e) => {
    w.opened.push(`closed:${e.id}`)
    w.up.delete(e.id)
    return { value: undefined }
  })
  on('ui.panes', () => ({ value: [...w.up].map(id => ({ id, title: id, isShown: true, isFocused: false, isPlaced: true })) }))
  on('ui.toast', (_$, e) => {
    w.toasts.push(e.text)
    return { value: undefined }
  })
  on('ui.copy', (_$, e) => {
    w.copied.push(e.text)
    return { value: { isCopied: true } }
  })
  on('ui.invalidate', () => ({ value: undefined }))
  const dirs: Record<string, [string, 'file' | 'dir'][]> = {
    [HOME]: [['proj', 'dir'], ['other', 'dir'], ['.cache', 'dir'], ['node_modules', 'dir']],
    [PROJ]: [['.git', 'dir'], ['src', 'dir']],
    [OTHER]: [['.git', 'dir']],
  }
  on('fs.list', (_$, e) => {
    const kids = dirs[e.path]
    if (!kids) throw new Error(`ENOENT ${e.path}`)
    return { value: kids.map(([name, kind]) => ({ name, kind, size: 1, mtimeMs: 0, isLink: false })) }
  })
  on('fs.stat', (_$, e) => ({ value: { kind: 'file', size: 1, mtimeMs: e.path.startsWith(PROJ) ? 2000 : 1000, isLink: false } }))
  on('fs.exists', (_$, e) => ({ value: e.path in w.files }))
  on('fs.read', (_$, e) => {
    if (e.path in w.files) return { value: w.files[e.path]! }
    throw new Error(`ENOENT ${e.path}`)
  })
  on('fs.write', (_$, e) => {
    w.files[e.path] = e.text
    return { value: undefined }
  })
  on('process.run', (_$, e) => {
    const argv = [...e.argv]
    w.ran.push(argv)
    const cwd = e.init?.cwd ?? ''
    const ok = (stdout: string) => ({ value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })
    const no = { value: { exitCode: 1, stdout: '', stderr: 'no', isStdoutTruncated: false, isStderrTruncated: false } }
    if (argv[0] === 'rm') {
      delete w.files[argv[2]!]
      return ok('')
    }
    if (argv[0] === 'gh') {
      if (argv[1] === 'api') return ok(MY_PRS)
      if (argv[1] === 'pr') return ok(argv[4] === 'ramzi/proj' ? REPO_PRS : '[]')
      return no
    }
    if (argv[0] !== 'git') return ok('')
    const a = argv.slice(1)
    const inProj = cwd.startsWith(PROJ)
    if (a[0] === 'rev-parse' && a.includes('--git-common-dir')) return ok(`${cwd}/.git\n${cwd}/.git\n${cwd}\n`)
    if (a[0] === 'symbolic-ref' && a.includes('HEAD')) return ok(inProj ? `${w.branch ?? 'dc-ramzi-2'}\n` : 'main\n')
    if (a[0] === 'symbolic-ref') return ok('origin/main\n')
    if (a[0] === 'config') return ok(inProj ? 'git@github.com:ramzi/proj.git\n' : 'https://github.com/ramzi/other.git\n')
    if (a[0] === 'rev-parse' && a[1] === 'HEAD') return ok(`${inProj ? H('b1') : H('m3')}\n`)
    if (a[0] === 'for-each-ref') return ok(inProj ? REFS : `refs/heads/main\t${H('m3')}\t${T}\nrefs/remotes/origin/main\t${H('m3')}\t${T}`)
    if (a[0] === 'rev-list') return ok(a.at(-1) === 'origin/main...origin/dc-ramzi-2' ? '2\t3\n' : a.at(-1)?.endsWith('dc-ramzi-2') ? '0\t3\n' : '0\t0\n')
    if (a[0] === 'fetch') return ok('')
    if (a[0] === 'show') return ok(PATCH)
    if (a[0] === 'log') {
      if (!inProj) return ok(a.includes('--first-parent') ? record('m3') : '')
      if (a.includes('--no-walk=unsorted')) return ok(Object.keys(C_).filter(k => a.includes(H(k))).map(record).join(''))
      if (a.includes('--first-parent')) return ok(['m3', 'm2', 'm1'].map(record).join(''))
      if (a.includes('--not')) {
        const keys = ['b1', 'a2', 'a1', ...(a.includes(H('f1')) ? ['f1'] : []), ...(a.includes(H('z1')) ? ['z1'] : [])]
        return ok(keys.map(record).join(''))
      }
    }
    return ok('')
  })
  on('tool.call', () => ({ result: 'ok' }))
  on('prompt.submit', (_$, e) => ({ text: e.text, context: e.context }))
  return clock
}

const fresh = (o: Partial<World> = {}): World => ({ files: {}, ran: [], opened: [], up: new Set(), copied: [], toasts: [], ...o })
const props = (bodyColumns: number) => ({ title: 'Git', isFocused: false, bodyColumns, placement: 'dock', scroll: { offset: 0, bodyRows: 60 }, view: {} }) as never
const has = (text: string, part: string) => text.includes(part)
const drawn = async (ui: { drawn: () => Promise<unknown> }) => JSON.stringify(await ui.drawn())
// The repo the Graph tab shows: its picker's value.
const repoShown = async (ui: { find: (q: { key: string }) => Promise<{ props?: Record<string, unknown> } | undefined> }) => String((await ui.find({ key: 'repo' }))?.props?.value ?? '')

async function start($: Engine, on: On, w: World, surface: 'desktop' | 'terminal', cols = 120) {
  const clock = world(on, w)
  await $.session.start({ source: 'startup', cwd: HOME, surface, isInteractive: true } as never)
  await clock.advance(1000)
  await clock.settle()
  const ui = await $.ui.mount({ plugin: 'git', surface, component: 'Pane', requestId: 'git', props: props(cols) })
  await clock.settle()
  // PRs is the first and default tab; most tests here are about the graph. A cloud session has no
  // click layer, so its tab is a Button.
  if (surface === 'desktop') await ui.post({ press: true }, { in: 'tab-graph' }).catch(() => ui.press({ key: 'tab-graph' }))
  else await ui.press({ key: 'tab-graph' })
  await clock.settle()
  return { clock, ui }
}
// A control pressed as the person presses it there: the desktop's click layer, the terminal's Button.
type Ui = Awaited<ReturnType<typeof start>>['ui']
async function press(ui: Ui, surface: 'desktop' | 'terminal', key: string) {
  if (surface === 'desktop') await ui.post({ press: true }, { in: key })
  else await ui.press({ key })
}

// ---- The pure parts ----

test('the log parser reads a commit, its co-author and its files', async () => {
  const [c] = parseLog(record('b1'))
  expect(c?.hash, 'the hash').toBe(H('b1'))
  expect(c?.parents, 'its parent').toEqual([H('a2')])
  expect(c?.subject, 'the subject').toBe('Stacked work')
  expect(c?.coAuthors, 'the co-author from its trailer').toEqual(['Claude Opus 5.5'])
  expect(c?.files, 'the files with + and −').toEqual([
    { path: 'src/app.ts', add: 12, del: 3 },
    { path: 'README.md', add: 1, del: 0 },
  ])
  expect(LOG_FORMAT.startsWith('--format=%x1e'), 'one record a commit').toBe(true)
})

test('a GitHub remote reads as owner/repo in every spelling, any other remote as nothing', async () => {
  expect(slugOf('git@github.com:alyrica/docker-containers.git'), 'scp style').toBe('alyrica/docker-containers')
  expect(slugOf('https://github.com/alyrica/console_4'), 'https').toBe('alyrica/console_4')
  expect(slugOf('ssh://git@github.com/a/b.git'), 'ssh url').toBe('a/b')
  expect(slugOf('https://gitlab.com/a/b.git'), 'not GitHub').toBe('')
  expect(MY_PRS_QUERY, 'only open PRs authored by the person signed in to gh').toContain('is:pr is:open author:@me')
})

test('a patch splits by file with its counts, and a long one is cut', async () => {
  const { files, cut } = splitPatch(PATCH)
  expect(files.map(f => [f.path, f.add, f.del]), 'one file, +2 −1').toEqual([['src/app.ts', 2, 1]])
  expect(files[0]?.patch.startsWith('@@'), 'the hunk, past the header').toBe(true)
  expect(cut, 'nothing cut').toBe(false)
  const long = Array.from({ length: 80 }, (_, i) => PATCH.replace(/src\/app\.ts/g, `f${i}.ts`)).join('')
  expect(splitPatch(long).cut, 'past 60 files the rest is cut').toBe(true)
})

test('the PRs list filters on every column and sorts by any, either way', async () => {
  const now = NOW_MS
  const row = (n: number, o: Partial<PrRow>): PrRow => ({ slug: 'a/x', repo: 'x', number: n, title: `t${n}`, url: '', head: `x-ramzi-${n}`, base: 'main', state: 'OPEN', review: 'waiting', ci: 'none', created: now - n * 86_400_000, updated: now - n * 3_600_000, commits: 1, ahead: n, behind: 0, cloned: true, session: '', ...o })
  const rows = [row(1, { review: 'approved', ci: 'passing' }), row(2, { review: 'changes asked', ci: 'failing', behind: 4 }), row(9, { slug: 'b/y', repo: 'y', title: 'Billing timeline' })]
  const q = (query: string) => tableRows(rows, { query, filters: { repo: '', review: '', ci: '' }, sort: DEFAULT_SORT, now }).map(r => r.number)
  expect(q('billing'), 'plain text matches the About column').toEqual([9])
  expect(q('x-ramzi-2'), 'and the branch').toEqual([2])
  expect(q('review:requested'), 'column:text narrows one column').toEqual([2])
  expect(q('ci:pass'), 'the CI column').toEqual([1])
  expect(q('age:>5'), 'a figure column compares').toEqual([9])
  expect(q('behind:>0'), 'behind main').toEqual([2])
  expect(q('repo:y'), 'the repo').toEqual([9])
  expect(tableRows(rows, { query: '', filters: { repo: 'b/y', review: '', ci: '' }, sort: DEFAULT_SORT, now }).map(r => r.number), 'the Repo picker').toEqual([9])
  expect(tableRows(rows, { query: '', filters: { repo: '', review: '', ci: 'failing' }, sort: DEFAULT_SORT, now }).map(r => r.number), 'the CI picker').toEqual([2])
  const byPr = sortBy(DEFAULT_SORT, 'pr')
  expect(tableRows(rows, { query: '', filters: { repo: '', review: '', ci: '' }, sort: byPr, now }).map(r => r.number), 'PR sorts newest first').toEqual([9, 2, 1])
  expect(tableRows(rows, { query: '', filters: { repo: '', review: '', ci: '' }, sort: turnSort(byPr), now }).map(r => r.number), 'the order toggle turns it round').toEqual([1, 2, 9])
  expect(sortBy(turnSort(byPr), 'pr'), 'picking the same column keeps the order').toEqual({ col: 'pr', desc: false })
  expect(cellText(rows[1]!, 'main', now), 'ahead and behind main').toBe('2↑ 4↓')
  expect(parseQuery('title:bill').map(t => t.col), 'aliases name columns').toEqual(['about'])
})

test('a row of the graph draws its lines and node as an SVG and as glyphs', async () => {
  const segs = [
    { t: 'v' as const, c: 0, from: 0 as const, to: 2 as const, color: '#4a90d9' },
    { t: 'cu' as const, a: 1, b: 0, upper: false, color: '#e5534b' },
    { t: 'n' as const, c: 1, color: '#e5534b', head: true as const },
  ]
  const svg = rowSvg(2, segs, true)
  expect(svg.startsWith('<svg'), 'an SVG').toBe(true)
  expect(has(svg, '#e5534b'), 'the lane colour').toBe(true)
  expect(has(svg, '#d97757'), 'a picked commit is ringed in the accent').toBe(true)
  expect(rowGlyphs(2, segs), 'the terminal glyphs').toBe('╭─◉')
})

// ---- The pane ----

for (const surface of ['desktop', 'terminal'] as const) {
  test(`opens at start and draws the headline, the lanes and the commits (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const w = fresh()
    const { ui } = await start($, on, w, surface)
    expect(w.opened, 'the pane opened at the start, after the Mods pane').toContain('git')
    expect(w.files[`${HOME}/.claude/mods-logs/git.log`] ?? '', 'nothing failed on the way').toBe('')
    const text = await drawn(ui)
    expect(has(text, '↑3 ahead') && has(text, '↓0 behind main'), 'the headline: ahead of and behind main').toBe(true)
    expect(has(text, 'dc-ramzi-2') && (await repoShown(ui)) === PROJ, 'the checked-out branch and its repo').toBe(true)
    expect(has(text, 'from main'), "a branch that left main says so").toBe(true)
    expect(has(text, 'on dc-ramzi-1'), 'a stacked branch names the one under it').toBe(true)
    expect(has(text, 'https://github.com/ramzi/proj/pull/5'), 'its PR, linked to GitHub').toBe(true)
    expect(has(text, 'Lane one second'), 'a commit of a lane').toBe(true)
    expect(has(text, 'Main three'), "main's own commits").toBe(true)
    expect(has(text, 'Merged long ago'), 'the merged branch is folded away').toBe(false)
    expect(has(text, 'Someone else'), "others' branches are hidden").toBe(false)
    expect(has(text, 'other [main]'), 'the repo picker lists every repo under home').toBe(true)
    if (surface === 'desktop') {
      expect(has(text, '<svg'), 'each row draws its slice of the graph').toBe(true)
      expect(has(text, 'rowhit.tsx'), 'a row takes clicks through its layer').toBe(true)
      expect(has(text, 'Ramzi Rebeiz with'), 'a row carries no hover card').toBe(false)
    }
  })

  test(`merged branches unfold dimmed, and others' branches show on the switch (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const w = fresh()
    const { ui, clock } = await start($, on, w, surface)
    expect(has(await drawn(ui), 'Merged · 1'), 'the switch counts what is folded').toBe(true)
    await press(ui, surface, 'show-done')
    await clock.settle()
    let text = await drawn(ui)
    expect(has(text, 'Merged long ago'), 'the merged branch is drawn').toBe(true)
    expect(has(text, 'merged'), 'read as done').toBe(true)
    await press(ui, surface, 'show-all')
    await clock.settle()
    text = await drawn(ui)
    expect(has(text, 'Someone else'), "another's branch is drawn on the switch").toBe(true)
    expect(w.ran.some(a => a[0] === 'git' && (a.includes('checkout') || a.includes('rebase') || a.includes('push'))), 'it never checks out, rebases or pushes').toBe(false)
  })

  test(`a pick names the commit in the next message and in the strip; a second unpicks it (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const w = fresh()
    const { ui, clock } = await start($, on, w, surface)
    if (surface === 'desktop') await ui.post({ press: H('b1') }, { in: `c:${H('b1')}` })
    else await ui.press({ key: `c:${H('b1')}` })
    await clock.settle()
    const sent = JSON.stringify(await $.prompt.submit({ text: 'what is this?', wait: false, origin: { kind: 'composer' } } as never))
    expect(has(sent, H('b1')), 'the note names the commit').toBe(true)
    expect(has(sent, 'Stacked work'), 'with its subject and repo').toBe(true)
    const band = await $.ui.mount({ plugin: 'git', surface, component: 'AbovePrompt', requestId: 'band', props: { bodyColumns: 80, maxRows: 5, hasSurvey: false, scroll: { offset: 0, bodyRows: 5 }, view: {} } as never })
    expect(has(await drawn(band), 'Git: this message names'), 'the strip above the prompt names it').toBe(true)
    if (surface === 'terminal') expect(has(await drawn(ui), 'Open the diff'), 'the terminal opens its actions under the row').toBe(true)
    await band.press({ key: 'unpick' })
    await clock.settle()
    const after = JSON.stringify(await $.prompt.submit({ text: 'and now?', wait: false, origin: { kind: 'composer' } } as never))
    expect(has(after, H('b1')), 'unpicked, no note').toBe(false)
  })

  test(`the commit's menu copies its hash, links to GitHub and opens its diff (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const w = fresh()
    const { ui, clock } = await start($, on, w, surface)
    if (surface === 'desktop') await ui.post({ menu: H('b1') }, { in: `c:${H('b1')}` })
    else await ui.press({ key: `c:${H('b1')}` })
    await clock.settle()
    const text = await drawn(ui)
    expect(has(text, `https://github.com/ramzi/proj/commit/${H('b1')}`), 'Open on GitHub').toBe(true)
    expect(has(text, `https://github.com/ramzi/proj/compare/main...${H('b1')}`), 'compare with main').toBe(true)
    expect(has(text, 'https://github.com/ramzi/proj/pull/6'), 'open the PR').toBe(true)
    await press(ui, surface, `copy:${H('b1')}`)
    expect(w.copied, 'the hash is copied').toEqual([H('b1')])
    await press(ui, surface, `diff:${H('b1')}`)
    await clock.settle()
    const diff = await drawn(ui)
    expect(has(diff, '+new line'), 'Open the diff shows the patch in the Commit tab').toBe(true)
    expect(has(diff, 'Why it was done.'), 'under the commit itself').toBe(true)
    await press(ui, surface, 'commit-diff-hide')
    await clock.settle()
    expect(has(await drawn(ui), '+new line'), 'Hide the diff takes it away').toBe(false)
    await press(ui, surface, 'tab-graph')
    await clock.settle()
    expect(has(await drawn(ui), '↓0 behind main'), 'back to the graph').toBe(true)
  })

  test(`the PRs tab lists open PRs across repos, searches, filters, sorts and jumps to the graph (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const w = fresh()
    const { ui, clock } = await start($, on, w, surface, surface === 'desktop' ? 140 : 70)
    await press(ui, surface, 'tab-prs')
    await clock.settle()
    let text = await drawn(ui)
    expect(has(text, '2 open PRs of yours'), 'the count').toBe(true)
    expect(has(text, 'Stacked work for the reports'), 'a PR of a cloned repo').toBe(true)
    expect(has(text, 'A library change'), 'a PR of a repo not cloned here').toBe(true)
    expect(has(text, 'https://github.com/ramzi/lib/pull/9'), 'the PR linked to GitHub').toBe(true)
    expect(has(text, 'https://github.com/ramzi/proj/tree/dc-ramzi-2'), 'the branch linked to GitHub').toBe(true)
    expect(has(text, 'Changes requested'), 'the review state, in the sidebar\'s words').toBe(true)
    expect(has(text, '✗'), 'the CI mark').toBe(true)
    expect(has(text, '2 behind main') || has(text, '↓2'), 'behind main, counted in the clone').toBe(true)
    expect(has(text, '3 ahead') || has(text, '↑3'), 'and ahead').toBe(true)
    expect(has(text, '"placeholder":"Search'), 'the search box says Search').toBe(true)
    expect(has(text, 'column:text narrows'), 'no help line under the filters').toBe(false)
    await ui.input({ key: 'q', text: 'library', kind: 'change' })
    text = await drawn(ui)
    expect(has(text, 'A library change'), 'the search keeps a match').toBe(true)
    expect(has(text, 'Stacked work for the reports'), 'and drops the rest').toBe(false)
    await ui.input({ key: 'q', text: '', kind: 'change' })
    await ui.select({ key: 'f-ci', value: 'failing' })
    text = await drawn(ui)
    expect(has(text, 'Stacked work for the reports'), 'the CI filter keeps the failing one').toBe(true)
    expect(has(text, 'A library change'), 'and drops the passing one').toBe(false)
    await ui.select({ key: 'f-ci', value: '' })
    await ui.select({ key: 'sort-by', value: 'pr' })
    text = await drawn(ui)
    expect(text.indexOf('A library change') < text.indexOf('Stacked work for the reports'), 'sorted by PR number, highest first').toBe(true)
    expect(has(text, '↓ Descending'), 'the toggle says which way').toBe(true)
    await press(ui, surface, 'sort-dir')
    text = await drawn(ui)
    expect(text.indexOf('A library change') > text.indexOf('Stacked work for the reports'), 'the toggle turns it round').toBe(true)
    expect(has(text, '↑ Ascending'), 'and says so').toBe(true)
    await ui.press({ key: 'br:ramzi/proj#6' })
    await clock.settle()
    text = await drawn(ui)
    expect(has(text, '↓0'), 'the branch opens the Graph tab on its repo').toBe(true)
  })

  test(`a double-click fills the Commit tab without moving to it, and its chip flashes (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const w = fresh()
    const { ui, clock } = await start($, on, w, surface)
    const rowPress = () => (surface === 'desktop' ? ui.post({ press: H('b1') }, { in: `c:${H('b1')}` }) : ui.press({ key: `c:${H('b1')}` }))
    await press(ui, surface, 'tab-commit')
    await clock.settle()
    expect(has(await drawn(ui), 'Double-click a commit in Graph to see it here.'), 'empty until a double-click').toBe(true)
    await press(ui, surface, 'tab-graph')
    await rowPress()
    await clock.advance(1000)
    await rowPress()
    await clock.settle()
    expect(has(await drawn(ui), 'Why it was done.'), 'two slow presses pick and unpick, and fill nothing').toBe(false)
    await clock.advance(1000)
    await rowPress()
    await rowPress()
    await clock.settle()
    let text = await drawn(ui)
    expect(has(text, '↓0 behind main'), 'the Graph tab stays shown').toBe(true)
    if (surface === 'desktop') expect(has(text, '<animate'), "the Commit chip's picture flashes").toBe(true)
    else expect(has(text, '"inverse":true'), 'the Commit chip blinks').toBe(true)
    const sent = JSON.stringify(await $.prompt.submit({ text: 'x', wait: false, origin: { kind: 'composer' } } as never))
    expect(has(sent, H('b1')), 'the commit stays picked').toBe(true)
    await clock.advance(2000)
    await clock.settle()
    text = await drawn(ui)
    expect(has(text, '<animate') || has(text, '"inverse":true'), 'the flash ends').toBe(false)
    await press(ui, surface, 'tab-commit')
    await clock.settle()
    text = await drawn(ui)
    expect(has(text, 'Stacked work'), 'the subject').toBe(true)
    expect(has(text, 'Ramzi Rebeiz with Claude Opus 5.5'), 'the author with the co-author').toBe(true)
    expect(has(text, 'Why it was done.'), 'the message').toBe(true)
    expect(has(text, 'Co-Authored-By'), 'without its trailer').toBe(false)
    expect(has(text, 'src/app.ts'), 'the files').toBe(true)
    expect(has(text, `https://github.com/ramzi/proj/commit/${H('b1')}`), 'Open on GitHub').toBe(true)
    expect(has(text, 'https://github.com/ramzi/proj/pull/6'), 'its PR').toBe(true)
    expect(has(text, `https://github.com/ramzi/proj/compare/main...${H('b1')}`), 'Compare with main').toBe(true)
    await press(ui, surface, 'commit-diff')
    await clock.settle()
    expect(has(await drawn(ui), '+new line'), 'Open the diff draws it under the details').toBe(true)
  })

  test(`the graph follows the repo last edited, snaps back after a pick, and stays put with follow off (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const w = fresh()
    const { ui, clock } = await start($, on, w, surface)
    const edit = (path: string) => ($.tool.call as unknown as (i: Record<string, unknown>) => Promise<unknown>)({ tool: 'Edit', tool_use_id: path, file_path: path, old_string: 'a', new_string: 'b' })
    await edit(`${OTHER}/x.ts`)
    await clock.advance(2000)
    await clock.settle()
    expect(await repoShown(ui), 'an edit in another repo moves the graph there').toBe(OTHER)
    await ui.select({ key: 'repo', value: PROJ })
    await clock.settle()
    expect(await repoShown(ui), 'a pick shows the repo picked').toBe(PROJ)
    await edit(`${OTHER}/y.ts`)
    await clock.advance(2000)
    await clock.settle()
    expect(await repoShown(ui), 'the next edit brings it back').toBe(OTHER)
    await press(ui, surface, 'follow')
    await ui.select({ key: 'repo', value: PROJ })
    await edit(`${OTHER}/z.ts`)
    await clock.advance(2000)
    await clock.settle()
    expect(await repoShown(ui), 'with follow off it stays').toBe(PROJ)
  })

  test(`refresh fetches the shown repo, then reads again (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const w = fresh()
    const { ui, clock } = await start($, on, w, surface)
    await press(ui, surface, 'refresh')
    await clock.settle()
    expect(w.ran.some(a => a[0] === 'git' && a[1] === 'fetch'), 'a git fetch ran').toBe(true)
    expect(has(await drawn(ui), '↓0 behind main'), 'the graph is drawn again').toBe(true)
  })

  test(`switched off, the pane closes, says so, and nothing rides with a message (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const w = fresh()
    const { ui, clock } = await start($, on, w, surface)
    if (surface === 'desktop') await ui.post({ press: H('b1') }, { in: `c:${H('b1')}` })
    else await ui.press({ key: `c:${H('b1')}` })
    await clock.settle()
    w.files[`${HOME}/.claude/mods/switches.json`] = '{"git": false}'
    await clock.advance(3500)
    await clock.settle()
    expect(w.opened, 'the pane closed').toContain('closed:git')
    expect(has(await drawn(ui), 'Turned off'), 'it says it is off').toBe(true)
    const sent = JSON.stringify(await $.prompt.submit({ text: 'x', wait: false, origin: { kind: 'composer' } } as never))
    expect(has(sent, H('b1')), 'no note while off').toBe(false)
  })
}

test('a cloud session draws no Client: every control is a Button saying what it does', { timeoutMs: 30000 }, async ($, on) => {
  const w = fresh({ env: { CLAUDE_CODE_REMOTE_ENVIRONMENT_TYPE: 'cloud' } })
  const { ui, clock } = await start($, on, w, 'desktop')
  const text = await drawn(ui)
  expect(has(text, 'hit.tsx'), 'no click layer').toBe(false)
  expect(has(text, 'rowhit.tsx'), 'no row layer').toBe(false)
  expect(has(text, 'Show the PRs'), 'the tab is a Button naming its press').toBe(true)
  await ui.press({ key: 'tab-prs' })
  await clock.settle()
  expect(has(await drawn(ui), '2 open PRs of yours'), 'and it works').toBe(true)
})

// Ramzi's patch: Git's pane is the one in front once a session's panes are open (FRONT_ORDER): it takes
// the front after its own open, and takes it back each time a later mod's pane opens (its marker),
// until every enabled pane is open.
test('at the start the Git pane keeps the front while the later panes open', { timeoutMs: 30000 }, async ($, on) => {
  const w = fresh()
  w.files[`${HOME}/.claude/settings.json`] = JSON.stringify({ enabledPlugins: { 'mods@m': true, 'git@m': true, 'file-tree@m': true, 'context-inventory@m': true } })
  const clock = world(on, w)
  await $.session.start({ source: 'startup', cwd: HOME, surface: 'desktop', isInteractive: true } as never)
  await clock.advance(1000)
  await clock.settle()
  const fronts = () => w.opened.filter(o => o === 'front:git').length
  expect(w.opened.slice(0, 2), 'opened, then brought to the front').toEqual(['git', 'front:git'])
  w.files[`${HOME}/.claude/mods/.shown-file-tree-sid`] = ''
  await clock.advance(500)
  expect(fronts(), 'back in front after File Tree opened').toBe(2)
  await clock.advance(2000)
  expect(fronts(), 'no new pane: it leaves the front alone').toBe(2)
  w.files[`${HOME}/.claude/mods/.shown-context-inventory-sid`] = ''
  await clock.advance(500)
  expect(fronts(), 'back in front after the last pane opened').toBe(3)
  await clock.advance(20_000)
  expect(fronts(), 'every pane is open: the watch is over').toBe(3)
})

test('in VS Code the mod is off and its pane never opens', { timeoutMs: 30000 }, async ($, on) => {
  const w = fresh({ env: { CLAUDE_CODE_ENTRYPOINT: 'claude-vscode' } })
  const clock = world(on, w)
  await $.session.start({ source: 'startup', cwd: HOME, surface: 'desktop', isInteractive: true } as never)
  await clock.advance(2000)
  await clock.settle()
  expect(w.opened, 'no pane').not.toContain('git')
})
