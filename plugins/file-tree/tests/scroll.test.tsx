import { type Engine, expect, mock, test } from 'claude-code/testing'
import type { On, RenderPropsOf, UiScrollInput } from 'claude-code'

// The desktop tree is a window of rows the plugin moves itself (layout.ts, register.tsx's ui.scroll),
// under a search bar and column headings that never move. fit.tsx measures the window and one row.

const ROOT = '/home/k/big'
const FILES = 60
// What the desktop would measure: a 12-cell window, and a 24 px row 1.5 code-font cells tall.
const WINDOW_CELLS = 12
const ROW_CELLS = 1.5
const FITS = WINDOW_CELLS / ROW_CELLS

const name = (i: number) => `${ROOT}/f${String(i).padStart(2, '0')}.txt`

function world(on: On) {
  mock.env(on, { HOME: '/home/k', TMPDIR: '/tmp/' })
  const clock = mock.clock(on, { now: 1_800_000_000_000 })
  mock.store(on)
  const kids = Array.from({ length: FILES }, (_, i) => name(i).slice(ROOT.length + 1))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('session.cwd', () => ({ value: ROOT }))
  on('session.id', () => ({ value: 'test-session' }))
  on('command.list', () => ({ value: [] }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.toast', () => ({ value: undefined }))
  on('fs.read', (_$, e) => {
    throw new Error(`ENOENT ${e.path}`)
  })
  on('fs.exists', (_$, e) => ({ value: e.path === ROOT }))
  on('fs.write', () => ({ value: undefined }))
  on('fs.list', (_$, e) => {
    if (e.path !== ROOT) throw new Error(`ENOENT ${e.path}`)
    return { value: kids.map(n => ({ name: n, kind: 'file' as const, size: 1, mtimeMs: 1_700_000_000_000, isLink: false })) }
  })
  on('fs.stat', (_$, e) => {
    if (e.path !== ROOT && !kids.some(n => `${ROOT}/${n}` === e.path)) throw new Error(`ENOENT ${e.path}`)
    return { value: { kind: e.path === ROOT ? ('dir' as const) : ('file' as const), size: 1, mtimeMs: 1_700_000_000_000, isLink: false } }
  })
  on('process.run', () => ({ value: { exitCode: 128, stdout: '', stderr: 'not a git repository', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('process.spawn', async function* () {
    yield* []
    return { value: { code: 0, signal: null } }
  })
  on('tool.call', () => ({ result: { stdout: '', stderr: '' } }))
  return clock
}

const props = { title: 'File Tree', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} } satisfies RenderPropsOf['Pane']
const tick = (by: number) => ({ component: 'Pane', requestId: 'file-tree', by, offset: Math.max(0, by), bodyRows: 20, contentRows: 20, origin: { kind: 'person' } }) satisfies UiScrollInput

type Node = { type?: unknown; props?: Record<string, unknown>; children?: unknown }
const kidsOf = (n: unknown): unknown[] => (n && typeof n === 'object' && 'children' in n ? [(n as Node).children ?? []].flat() : [])
const keyOf = (n: unknown): string => (n && typeof n === 'object' && typeof (n as Node).props?.key === 'string' ? ((n as Node).props?.key as string) : '')
function all(n: unknown, hit: (n: Node) => boolean, out: Node[] = []): Node[] {
  if (!n || typeof n !== 'object') return out
  if (hit(n as Node)) out.push(n as Node)
  for (const c of kidsOf(n)) all(c, hit, out)
  return out
}
const keyed = (tree: unknown, key: string) => all(tree, n => keyOf(n) === key)[0]
const rowsIn = (tree: unknown) => all(tree, n => n.type === 'Box' && keyOf(n).startsWith('row:')).map(n => keyOf(n).slice(4))
// Keys in drawing order, to tell what is drawn above what.
const order = (tree: unknown) => all(tree, n => keyOf(n) !== '').map(keyOf)

async function mounted($: Engine, on: On) {
  const clock = world(on)
  // After the plugin's hook in the chain: the offsets the plugin hands on, which hold the pane on the
  // spare row above the top (DESK_SLACK), whatever the tick asked.
  const appScrolls: number[] = []
  on('ui.scroll', (_$, e) => (appScrolls.push(e.offset), {}))
  await $.session.start({ cwd: ROOT, surface: 'desktop', isInteractive: true })
  await clock.settle()
  const ui = await $.ui.mount({ plugin: 'file-tree', surface: 'desktop', component: 'Pane', requestId: 'file-tree', props })
  await clock.settle()
  await ui.resize({ columns: 60, rows: WINDOW_CELLS, in: 'fit' })
  await clock.settle()
  const count = keyed(await ui.drawn(), 'fit-rows')?.props?.props
  const n = count && typeof count === 'object' && 'count' in count && typeof count.count === 'number' ? count.count : 0
  expect(n).toBeGreaterThan(0)
  await ui.resize({ columns: 60, rows: n * ROW_CELLS, in: 'fit-rows' })
  await clock.settle()
  return { ui, clock, appScrolls }
}

test('desktop: the search bar and the column headings are drawn above a window of rows that fits the measured room, with a spare row above the top and past the end, so the app gives the wheel both ways', { timeoutMs: 20_000 }, async ($, on) => {
  const { ui } = await mounted($, on)
  const tree = await ui.drawn()
  expect(rowsIn(tree)).toEqual(Array.from({ length: FITS + 1 }, (_, i) => name(i)))
  expect((tree as Node).props?.height, 'a spare row above the top and past the end').toBe(22)
  expect(order(tree)[0], 'the spare row above comes first').toBe('scroll-slack-top')
  const keys = order(tree)
  expect(keys.indexOf('search-bar')).toBeGreaterThanOrEqual(0)
  expect(keys.indexOf('sort-header')).toBeGreaterThan(keys.indexOf('search-bar'))
  expect(keys.indexOf('tree-window')).toBeGreaterThan(keys.indexOf('sort-header'))
  expect(all(keyed(tree, 'tree-window'), n => keyOf(n) === 'search-bar')).toEqual([])
  expect(keyed(tree, 'tree-window')?.props?.overflow).toBe('hidden')
  await ui.unmount()
})

// Ramzi's patch: a tick moves three rows, as the app's own scroll does, and the pane stays held.
test('desktop: a wheel tick moves the window three rows a tick, both ways, the pane stays held, and the bar and headings stay at the top', { timeoutMs: 20_000 }, async ($, on) => {
  const { ui, clock, appScrolls } = await mounted($, on)
  appScrolls.length = 0
  expect(await $.ui.scroll(tick(1))).toEqual({})
  await clock.settle()
  let tree = await ui.drawn()
  expect(rowsIn(tree)[0]).toBe(name(3))
  expect(await $.ui.scroll(tick(3))).toEqual({})
  await clock.settle()
  tree = await ui.drawn()
  expect(rowsIn(tree)[0]).toBe(name(12))
  expect(rowsIn(tree)).toHaveLength(FITS + 1)
  expect(await $.ui.scroll(tick(-2))).toEqual({})
  await clock.settle()
  tree = await ui.drawn()
  expect(rowsIn(tree)[0]).toBe(name(6))
  expect(appScrolls, 'every tick hands on the held offset, never its own').toEqual([1, 1, 1])
  const keys = order(tree)
  expect(keys.indexOf('search-bar')).toBeLessThan(keys.indexOf('tree-window'))
  expect(keys.indexOf('sort-header')).toBeLessThan(keys.indexOf('tree-window'))
  await ui.unmount()
})

test('desktop: the window stops at the top and at the end, where the last row sits on its bottom edge', { timeoutMs: 20_000 }, async ($, on) => {
  const { ui, clock } = await mounted($, on)
  expect(await $.ui.scroll(tick(-5))).toEqual({})
  await clock.settle()
  let tree = await ui.drawn()
  expect(rowsIn(tree)[0]).toBe(name(0))
  expect(keyed(tree, 'tree-window')?.props?.justifyContent).toBe('flex-start')
  expect(await $.ui.scroll(tick(1_000))).toEqual({})
  await clock.settle()
  tree = await ui.drawn()
  const end = rowsIn(tree)
  expect(end.at(-1)).toBe(name(FILES - 1))
  expect(end).toHaveLength(FITS + 1)
  expect(end[1]).toBe(name(FILES - FITS))
  expect(keyed(tree, 'tree-window')?.props?.justifyContent).toBe('flex-end')
  expect(await $.ui.scroll(tick(1))).toEqual({})
  await clock.settle()
  expect(rowsIn(await ui.drawn())).toEqual(end)
  await ui.unmount()
})

test('desktop: the cursor walking past the window\'s edge moves it a row at a time instead of re-centring', { timeoutMs: 20_000 }, async ($, on) => {
  const { ui, clock } = await mounted($, on)
  await ui.pointer({ type: 'down', x: 0, y: 0, button: 'left', in: `hit:${name(FITS - 1)}` })
  await ui.pointer({ type: 'up', x: 0, y: 0, button: 'left', in: `hit:${name(FITS - 1)}` })
  await clock.settle()
  expect(rowsIn(await ui.drawn())[0]).toBe(name(0))
  await ui.key({ key: 'j', in: `hit:${name(FITS - 1)}` })
  await clock.settle()
  expect(rowsIn(await ui.drawn())[0]).toBe(name(1))
  await ui.unmount()
})

test('desktop: no stuck copy of the search bar and no backdrop strip are drawn, at any scroll', { timeoutMs: 20_000 }, async ($, on) => {
  const { ui, clock } = await mounted($, on)
  for (const by of [0, 5, 30]) {
    if (by) await $.ui.scroll(tick(by))
    await ui.redraw({ ...props, scroll: { offset: by, bodyRows: 20 } })
    await clock.settle()
    const tree = await ui.drawn()
    const keys = order(tree)
    expect(keys.filter(k => k.startsWith('search-stuck') || k === 'search-slot')).toEqual([])
    expect(keys.filter(k => k === 'search-bar')).toHaveLength(1)
    expect(JSON.stringify(tree)).not.toContain('search bar background')
  }
  await ui.unmount()
})
