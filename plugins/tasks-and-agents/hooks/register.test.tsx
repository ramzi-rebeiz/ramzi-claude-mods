import { expect, mock, test } from 'claude-code/testing'
import { PANE_START_DELAY_MS } from './platform'

/** The `on` a test body is handed. */
type On = Parameters<NonNullable<Parameters<typeof test>[2]>>[1]

type Agent = { id: string; description: string; type: string; status: string }

/** The file `path` names: exact, or a key led by a star that any home can end with. */
const keyOf = (files: Record<string, string>, path: string) =>
  path in files ? path : Object.keys(files).find(k => k.startsWith('*') && path.endsWith(k.slice(1)))

/** Each tool spec the mod registered, newest test only. */
let specs: { isDeferred?: boolean }[] = []

/** Mocks every $ call the mod makes; `files` stands in for the disk. */
// Ramzi's patch: a chat this mod has started in before, unless newChat: a chat's first start switches
// the mod off (offAtStart).
const STARTED = '*/.claude/mods/.started-tasks-and-agents-sess1'
function rig(on: On, files: Record<string, string>, newChat = false) {
  if (!newChat && !(STARTED in files)) files[STARTED] = ''
  const ids = ['agent-a1', 'agent-a2', 'agent-a3']
  const agents: Agent[] = []
  const statuses: (string | undefined)[] = []
  const opened: string[] = []
  const closed: string[] = []
  const ran: string[][] = []
  const toasts: string[] = []
  // Ramzi's patch: each subagent's brief as the plugin left it.
  const prompts: string[] = []

  on('session.start', async ($, e) => ({ cwd: e.cwd }) as never)
  on('session.id', async () => ({ value: 'sess1' }) as never)
  on('session.usage', async () => ({ value: { startedAt: 0, context: {}, rateLimits: [], cost: { usd: 0.42 } } }) as never)
  on('command.register', async () => ({ value: undefined }) as never)
  on('tool.register', async ($, e) => {
    specs.push(e as { isDeferred?: boolean })
    return { value: { tool: 'mcp__tasks-and-agents__plan' } } as never
  })
  const clock = mock.clock(on, { now: 1_000_000 })
  on('agent.spawn', async ($, e) => {
    const { description, subagentType, prompt } = e as { description: string; subagentType: string; prompt: string }
    prompts.push(prompt)
    const id = ids[agents.length]!
    agents.push({ id, description, type: subagentType, status: 'running' })
    return { model: 'claude-opus-5-5', agentId: id } as never
  })
  on('agent.list', async () => ({ value: agents.map(a => ({ ...a })) }) as never)
  // Ramzi's patch: the engine's record of open panes, which a test empties as the tab's ✕ does.
  const up = new Set<string>()
  on('ui.open', async ($, e) => {
    opened.push((e as { id: string }).id)
    up.add((e as { id: string }).id)
    return { value: { isPlaced: true } } as never
  })
  on('ui.close', async ($, e) => {
    closed.push((e as { id: string }).id)
    up.delete((e as { id: string }).id)
    return { value: undefined } as never
  })
  on('ui.panes', async () => ({ value: [...up].map(id => ({ id, title: id, isShown: true, isFocused: false, isPlaced: true })) }) as never)
  on('ui.status', async ($, e) => {
    statuses.push((e as { text: string | undefined }).text)
    return { value: undefined } as never
  })
  on('ui.toast', async ($, e) => {
    toasts.push((e as { text: string }).text)
    return { value: undefined } as never
  })
  on('tool.call', async () => ({ result: 'ok' }) as never)
  // Beneath the plugins a pane nobody draws is empty.
  on('ui.render', async ($, e) => {
    const { Box } = $.ui.resolve(e)
    return (<Box />) as never
  })
  on('turn.complete', async () => ({ text: '' }) as never)
  on('fs.exists', async ($, e) => ({ value: keyOf(files, (e as { path: string }).path) !== undefined }) as never)
  on('fs.read', async ($, e) => ({ value: files[keyOf(files, (e as { path: string }).path) ?? ''] ?? '' }) as never)
  on('fs.write', async ($, e) => {
    const { path, text } = e as { path: string; text: string }
    files[path] = text
    return { value: undefined } as never
  })
  on('process.run', async ($, e) => {
    const argv = (e as { argv?: string[]; command?: string[] }).argv ?? (e as { command?: string[] }).command ?? []
    ran.push(argv)
    const hit = argv[0] === 'rm' ? keyOf(files, argv[argv.length - 1]!) : undefined
    if (hit) delete files[hit]
    return { value: { exitCode: 0, stdout: '', stderr: '' } } as never
  })
  return { agents, statuses, opened, closed, ran, clock, toasts, prompts, up }
}

/** The band's bar picture: the eye button now draws before it, so it is found by its alt ("…: Tasks n/m, pct"). */
async function planSvg(v: { findAll: (q: object) => Promise<unknown[]> }): Promise<{ props: { alt?: string; source?: string } } | undefined> {
  return ((await v.findAll({ type: 'Svg' })) as { props: { alt?: string; source?: string } }[]).find(s => /Tasks \d+\/\d+/.test(String(s.props.alt)))
}

/** Ramzi's patch: a drawn eye's keyed Box: its plain look in place (moved out of the site under the
 * pointer), its grey look out of the site (moved in under the pointer), its room, then its click layer. */
type Node = { type?: string; props?: Record<string, unknown>; hover?: Record<string, unknown>; children?: unknown[] }
const isNode = (n: unknown): n is Node => !!n && typeof n === 'object'
function nodeOf(tree: unknown, match: (n: Node) => boolean): Node | undefined {
  if (!isNode(tree)) return undefined
  if (match(tree)) return tree
  for (const c of tree.children ?? []) {
    const hit = nodeOf(c, match)
    if (hit) return hit
  }
  return undefined
}
// Ramzi's patch: on the desktop a card's arrow is a chevron picture inside the bar's click layer, and the
// whole bar is the control; on the terminal the arrow is a Button keyed steps-<id>.
async function toggleSteps(v: { press: (q: { key: string }) => Promise<unknown>; post: (d: { press: true }, w: { in: string }) => Promise<unknown> }, surface: string, id: string) {
  if (surface === 'desktop') await v.post({ press: true }, { in: `bar-steps-${id}` })
  else await v.press({ key: `steps-${id}` })
}
// '▸' closed, '▾' open, '' no arrow: the terminal Button's text, or the desktop chevron's alt in the card's bar.
async function arrowOf(v: { find: (q: { key: string }) => Promise<{ text?: string } | undefined>; drawn: () => Promise<unknown> }, surface: string, id: string): Promise<string> {
  if (surface !== 'desktop') return (await v.find({ key: `steps-${id}` }))?.text ?? ''
  const bar = nodeOf(await v.drawn(), n => n.props?.key === `bar-box-${id}`)
  const alt = String(nodeOf(bar, n => n.type === 'Svg' && /steps$/.test(String(n.props?.alt)))?.props?.alt ?? '')
  return alt === 'show steps' ? '▸' : alt === 'hide steps' ? '▾' : ''
}
async function expectTwoLooks(v: { drawn: () => Promise<unknown> }, key: string) {
  const box = nodeOf(await v.drawn(), n => n.props?.key === key)
  expect(box?.hover, 'no square hover background').toBeUndefined()
  const kids = (box?.children ?? []).filter(isNode)
  const source = (n: Node | undefined) => String(nodeOf(n, k => k.type === 'Svg')?.props?.source ?? '')
  expect(kids.map(k => k.type), 'plain, grey, room, click layer').toEqual(['Box', 'Box', 'Svg', 'Box'])
  const [plain, lit] = kids
  expect([plain?.props?.top, plain?.props?.bottom, plain?.hover], 'the plain look in place, away under the pointer').toEqual([0, 0, { top: -999, bottom: 999 }])
  expect([lit?.props?.top, lit?.props?.bottom, lit?.hover], 'the grey look away, in place under the pointer').toEqual([-999, 999, { top: 0, bottom: 0 }])
  expect(source(plain), 'the plain look has no grey').not.toMatch(/rx="6" fill="#8080802e"/)
  expect(source(lit), 'the grey look fills its own rounded outline').toMatch(/rx="6" fill="#8080802e"/)
  return source(plain)
}

/** What the band says: the drawing's alt text on desktop, every text in the terminal. */
async function bandSays(v: { find: (q: object) => Promise<unknown>; findAll: (q: object) => Promise<unknown[]> }, surface: 'desktop' | 'terminal') {
  if (surface === 'desktop') {
    const svg = await planSvg(v)
    return svg ? String(svg.props.alt) : ''
  }
  return ((await v.findAll({ type: 'Text' })) as { text: string }[]).map(t => t.text).join(' ')
}

/** Ramzi's patch: a terminal card bar's glyphs: the longest match, the Text that holds every run. */
const barText = async (v: { findAll: (q: object) => Promise<unknown[]> }) =>
  ((await v.findAll({ type: 'Text', text: /^[█▓▒░]+$/ })) as { text: string }[]).reduce((a, t) => (t.text.length > a.length ? t.text : a), '')

const bandProps = (bodyColumns = 40) => ({ isWorking: true, hasSurvey: false, maxRows: 20, bodyColumns, scroll: {}, view: {} }) as never

/** Ramzi's patch: whether this chat's marker for the switchboard's eye is on the disk. */
const shown = (files: Record<string, string>) => Object.keys(files).some(k => k.endsWith('/.claude/mods/.shown-tasks-and-agents-sess1'))
const ask = (kind: 'open' | 'close') => `*/.claude/mods/.${kind}-tasks-and-agents-sess1`

/** The plan file this chat writes, whatever the home. */
const planFile = (files: Record<string, string>) => Object.keys(files).find(k => k.endsWith('/.claude/mods-state/plan-sess1.json'))

const steps4 = (done: number, live: boolean) =>
  ['Read the brief', 'Draft the outline', 'Build the slides', 'Check the deck'].map((text, i) => ({
    text,
    status: i < done ? 'completed' : i === done && live ? 'in_progress' : 'pending',
  }))

const props = (bodyColumns = 60) =>
  ({ title: 'Helpers', isFocused: false, bodyColumns, placement: 'dock', scroll: {}, view: {} }) as never

// The card's text column in a 60-column pane: the pane's width, less the card's 4 columns and the
// pet's 8. The bar fills that column but for the arrow's 2 columns and the n/n beside it (its
// length and a gap); the desktop draws 8.6 px a column.
const CW = 60 - 4 - 8
const nnCols = (nn: string) => (nn ? nn.length + 1 : 0) + 2
const barCols = (nn: string, cw = CW) => Math.max(6, cw - nnCols(nn))
const barPx = (nn: string, cw = CW) => Math.max(60, Math.floor((cw - nnCols(nn) - 1) * 8.6))
// A silent card has no n/n; the plan-driven ones in these tests read 1/4, 3/4 or 2/5.
const BAR_PX = barPx('')
const BAR_PX_NN = barPx('1/4')
const CW_NN = barCols('1/4')

for (const surface of ['desktop', 'terminal'] as const) {
  test(`two helpers get live cards, then both are done (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { agents, statuses, opened, clock } = rig(on, {})
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    // The pane opens at its place in PANE_ORDER after the start, behind the Mods pane.
    await clock.advance(2000)
    // A plain signature: the connector-typed one is too deep for tsc.
    const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>

    const spawn = (description: string, subagentType: string, model: string, n: number) =>
      $.agent.spawn({ tool_use_id: `spawn${n}`, prompt: 'Do the job.', description, subagentType, model } as never)
    await spawn('Read the research notes', 'Explore', 'haiku', 1)
    await spawn('Find invoice threads', 'general-purpose', 'opus', 2)
    await clock.settle()
    // Ramzi's patch: the pane opens once, at the session's start; helpers starting open nothing more.
    expect(opened.filter(id => id === 'tasks-agents').length, 'opened at the start, not again by the helpers').toBe(1)

    await callTool({ tool: 'Read', tool_use_id: 'c1', file_path: '/Users/test/vault/research.md', agentId: 'agent-a1' } as never)
    await callTool({ tool: 'mcp__00000000-0000-0000-0000-00000000000a__search_threads', tool_use_id: 'c2', query: 'invoice', agentId: 'agent-a2' } as never)
    await clock.advance(5_000)

    const v = await $.ui.mount({ plugin: 'tasks-and-agents', surface, component: 'Pane', requestId: 'tasks-agents', props: props() })

    expect(await v.find({ text: /Read the research notes/ }), 'first description').toBeDefined()
    expect(await v.find({ text: /Find invoice threads/ }), 'second description').toBeDefined()
    expect(await v.find({ text: /Reading research\.md/ }), 'the live call is not a line of the card').toBeUndefined()
    expect(await v.find({ text: /Gmail: search threads/ }), 'nor is the Gmail one').toBeUndefined()
    expect((await v.find({ key: 'group-running' }))?.text ?? '', 'Running heading with its count').toBe('▾ Running · 2')
    expect((await v.find({ key: 'group-running' }))?.props.backgroundColor, 'a quiet button, not a filled bar').toBeUndefined()
    expect(await v.find({ text: /Haiku/ }), 'the model line').toBeDefined()
    expect(await v.find({ text: /Explore/ }), 'the model line adds no type').toBeUndefined()
    expect(await v.find({ text: /^Time$/ }), 'time tile').toBeDefined()
    expect(await v.find({ type: 'Text', text: /^Total chat cost$/ }), 'Total chat cost label').toBeDefined()
    expect(await v.find({ text: /\$0\.42/ }), 'chat cost from the engine').toBeDefined()
    expect(await v.find({ text: /^Subagent tokens$/ }), 'no tokens tile before any usage').toBeUndefined()
    expect(statuses.every(t => t === undefined), 'no footer status line').toBe(true)

    const usage = { input_tokens: 1000, output_tokens: 500, cache_read_input_tokens: 30000, cache_creation_input_tokens: 2000, model: 'claude-opus-5-5' }
    await $.turn.complete({ answer: 'Found it.', agentId: 'agent-a1', reason: 'answer', durationMs: 4000, isAborted: false, turnId: 't1', usage } as never)
    await clock.settle()
    expect((await v.find({ key: 'group-finished' }))?.text ?? '', 'Finished heading with its count').toBe('▾ Finished · 1')
    // Ramzi's patch: a thin line right above the Finished heading parts those cards from the ones above.
    if (surface === 'desktop') {
      const grp = nodeOf(await v.drawn(), n => n.props?.key === 'grp-finished')
      const kids = (grp?.children ?? []).filter(isNode)
      expect(kids[0]?.type, 'a line first').toBe('Svg')
      expect(kids[0]?.props?.height, 'one pixel tall').toBe(1)
      expect(kids[1]?.props?.key, 'then the heading').toBe('group-finished')
    }
    expect(await v.find({ text: /^Subagent tokens$/ }), 'subagent tokens tile from usage').toBeDefined()
    expect(await v.find({ text: /34k · ≈\$[\d.]+ · \d+:\d\d/ }), 'card numbers: tokens, cost, time').toBeDefined()
    expect(await v.find({ text: /ctx/ }), 'no ctx % before a request reports its context').toBeUndefined()
    expect(await v.find({ type: 'Text', text: /^✓$/ }), 'a finished card carries the ✓ mark').toBeDefined()
    expect(await v.find({ text: /Reading research\.md/ }), 'a finished card draws no tool calls').toBeUndefined()
    expect(statuses[statuses.length - 1], 'still no footer status').toBeUndefined()

    // The 2 s poll sees the second helper finish from $.agent.list().
    agents[1]!.status = 'completed'
    await clock.advance(2_100)
    expect((await v.find({ key: 'group-finished' }))?.text ?? '', 'both finished from the poll').toBe('▾ Finished · 2')
    expect(await v.find({ key: 'group-running' }), 'running group gone').toBeUndefined()
    expect(statuses[statuses.length - 1], 'status cleared').toBeUndefined()
  })

  test(`two helpers get two body colours, and only running pets move (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock } = rig(on, {})
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Build the landing page', subagentType: 'general-purpose' } as never)
    await $.agent.spawn({ tool_use_id: 's2', prompt: 'x', description: 'Design the graphics', subagentType: 'general-purpose' } as never)
    await clock.settle()
    const v = await $.ui.mount({ plugin: 'tasks-and-agents', surface, component: 'Pane', requestId: 'tasks-agents', props: props() })
    if (surface === 'terminal') {
      const tops = await v.findAll({ type: 'Text', text: /^ (▟█▙|▜█▛)$/ })
      expect(tops, 'two glyph pets').toHaveLength(2)
      expect(tops[0]!.props.color !== tops[1]!.props.color, 'pets in different colours').toBe(true)
      expect(await v.findAll({ type: 'Svg' }), 'no Svg on the terminal').toHaveLength(0)
      const before = tops[0]!.text
      await clock.advance(600)
      const after = (await v.findAll({ type: 'Text', text: /^ (▟█▙|▜█▛)$/ }))[0]!.text
      expect(after !== before, 'a running glyph pet moves').toBe(true)
      return
    }
    const pets = (await v.findAll({ type: 'Svg' })).filter(p => String(p.props.alt).startsWith('Claude crab'))
    expect(pets, 'two pets').toHaveLength(2)
    const a = String(pets[0]!.props.source)
    const b = String(pets[1]!.props.source)
    expect(a.startsWith('<svg'), 'an svg document').toBe(true)
    expect(a.includes('#d97757') && b.includes('#d97757'), 'every crab body is Claude orange').toBe(true)
    expect(a.includes('#2b1d16') && b.includes('#2b1d16'), 'same eyes and outline').toBe(true)
    expect(a.length < 131072, 'under the Svg limit').toBe(true)
    expect(String(pets[0]!.props.alt), 'alt names the costume and prop').toBe('Claude crab, the chef, holding a frying pan with an egg')
    expect(String(pets[1]!.props.alt), 'each helper has its own costume').toBe('Claude crab, the wizard, holding a magic wand')
    expect(a.includes('#4b5563'), 'the chef draws its frying pan').toBe(true)
    expect(b.includes('#7c3aed'), 'the wizard draws its hat').toBe(true)
    expect(Number(pets[0]!.props.width), 'the compact pet width').toBe(52)
    expect(Number(pets[0]!.props.height), 'the compact pet height').toBe(27)

    // Ramzi's patch: a running pet on the desktop holds its four frames and steps through them in
    // CSS, phase-locked; no clock tick redraws it (it used to change source every 600 ms).
    expect(a, 'four frames in one drawing').toMatch(/class="hd[0-9a-z]+-f0"[\s\S]*class="hd[0-9a-z]+-f3"/)
    expect(a, 'stepped in CSS').toMatch(/@keyframes hd[0-9a-z]+-k0\{/)
    // Ramzi's patch: the pose loop ends on the beat before its start, so it flows round with no jump.
    expect(a, 'pose loop closes on its first pose').toMatch(/@keyframes hd[0-9a-z]+-k0\{0\.00%\{opacity:1\}[^}]*\}(?:[^}]*\})*?100%\{opacity:1\}\}/)
    expect(a, 'phase-locked start').toMatch(/step-end -[0-9]+\.[0-9]{2}s infinite/)
    // Ramzi's patch: a working pet also walks back and forth across its lane.
    expect(a, 'walks across its lane and back, ending where it starts').toMatch(/@keyframes hd[0-9a-z]+-wk\{0%,100%\{transform:translateX\(0\)\}50%\{transform:translateX\(4px\)\}\}/)
    expect(a, 'no reliance on alternate').not.toMatch(/alternate/)

    // Finished: it stands still.
    await $.turn.complete({ answer: 'ok', agentId: 'agent-a1', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't1' } as never)
    await clock.settle()
    const still = async () => String((await v.findAll({ type: 'Svg' })).find(p => String(p.props.alt).includes('the chef'))?.props.source)
    const first = await still()
    expect(first, 'a finished pet does not walk').not.toMatch(/translateX/)
    await clock.advance(600)
    expect(await still(), 'a finished pet is still').toBe(first)
    await clock.advance(600)
    expect(await still(), 'still after another tick').toBe(first)
  })

  test(`a new helper never takes a running helper's colour (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock, agents } = rig(on, {})
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'One', subagentType: 'general-purpose' } as never)
    await $.agent.spawn({ tool_use_id: 's2', prompt: 'x', description: 'Two', subagentType: 'general-purpose' } as never)
    await clock.settle()
    expect(agents, 'two spawned').toHaveLength(2)
    const v = await $.ui.mount({ plugin: 'tasks-and-agents', surface, component: 'Pane', requestId: 'tasks-agents', props: props() })
    const colours = async () =>
      surface === 'terminal'
        ? (await v.findAll({ type: 'Text', text: /^ (▟█▙|▜█▛)$/ })).map(t => String(t.props.color))
        : (await v.findAll({ type: 'Svg' })).filter(p => String(p.props.alt).startsWith('Claude crab')).map(p => /the ([^,]+),/.exec(String(p.props.alt))![1]!)
    const got = await colours()
    expect(new Set(got).size, 'two different colours').toBe(2)
    if (surface === 'desktop') expect(got, 'first chef, second wizard').toEqual(['chef', 'wizard'])

    // One finishes, a third starts: it takes the next colour in order, never the running one's.
    await $.turn.complete({ answer: 'ok', agentId: 'agent-a1', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't1' } as never)
    await $.agent.spawn({ tool_use_id: 's3', prompt: 'x', description: 'Three', subagentType: 'general-purpose' } as never)
    await clock.settle()
    const all = await colours()
    expect(all, 'three pets').toHaveLength(3)
    expect(new Set(all).size, 'three different colours').toBe(3)
    if (surface === 'desktop') expect(all, 'third is the builder').toContain('builder')
  })

  test(`connector steps are named from the server or the tool names, never a raw id (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock } = rig(on, {})
    // The helpers' state as the plugin last wrote it, which is where each call's name is kept.
    let helpersState: { id: string; steps: unknown[] }[] = []
    on('state.set', async (_$, e, next) => {
      const w = e as { key?: unknown; value?: unknown }
      if (w.key === 'helpers') helpersState = w.value as typeof helpersState
      return next(e)
    })
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Check the tools', subagentType: 'general-purpose' } as never)
    await clock.settle()
    // Made-up ids: on a real account each claude.ai connector has its own random id.
    const kit = 'mcp__00000000-0000-0000-0000-0000000000c1__'
    const calls = [
      { tool: `${kit}list_landing_pages` },
      // list_posts alone could be Kit or Circle; this server already showed it is Kit.
      { tool: `${kit}list_posts` },
      { tool: 'mcp__00000000-0000-0000-0000-0000000000c2__list_spaces' },
      { tool: 'mcp__00000000-0000-0000-0000-0000000000c3__notion-search', query: 'roadmap' },
      { tool: 'mcp__plugin_demo_fireflies__fireflies_search', query: 'kickoff' },
      { tool: 'mcp__claude_ai_Slack__slack_search_public', query: 'launch' },
      { tool: 'mcp__00000000-0000-0000-0000-0000000000c5__do_something_new' },
    ]
    let n = 0
    for (const c of calls) await callTool({ ...c, tool_use_id: `c${(n += 1)}`, agentId: 'agent-a1' } as never)
    await clock.advance(1_000)

    // Tool calls are drawn nowhere now, so the names are checked where they are kept: the steps
    // the helper's state records for each call.
    const recorded = (helpersState.find(h => h.id === 'agent-a1')?.steps ?? []) as { label: string; live: string }[]
    const labels = recorded.map(st => st.label)
    expect(labels, 'every call recorded, with its friendly name').toEqual([
      'Kit · list landing pages',
      'Kit · list posts',
      'Circle · list spaces',
      'Notion · search',
      'Fireflies · search',
      'Slack · search public',
      'Connector · do something new',
    ])
    expect(JSON.stringify(recorded), 'no raw server id in a recorded step').not.toMatch(/00000000/)
    // And none of them is drawn on the card, its steps open or not.
    const v = await $.ui.mount({ plugin: 'tasks-and-agents', surface, component: 'Pane', requestId: 'tasks-agents', props: props(70) })
    expect(await v.find({ text: /Kit · /i }), 'no call name on a card').toBeUndefined()
    expect(await v.find({ text: /00000000/ }), 'no raw server id on screen').toBeUndefined()
  })

  test(`a card's arrow lists its steps (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock } = rig(on, {})
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Prep the video', subagentType: 'general-purpose' } as never)
    await $.agent.spawn({ tool_use_id: 's2', prompt: 'x', description: 'Write the script', subagentType: 'general-purpose' } as never)
    await clock.settle()
    // The first keeps a TodoWrite list; the second only reports steps.
    const todos = [
      { content: 'Read the outline', status: 'completed', activeForm: 'Reading' },
      { content: 'Pull the clips', status: 'in_progress', activeForm: 'Pulling' },
      { content: 'Cut the intro', status: 'pending', activeForm: 'Cutting' },
    ]
    await callTool({ tool: 'TodoWrite', tool_use_id: 't1', todos, agentId: 'agent-a1' })
    await callTool({ tool: 'Read', tool_use_id: 'c1', file_path: '/Users/test/vault/pre-outline.md', agentId: 'agent-a1' })
    await callTool({ tool: 'mcp__tasks-and-agents__step', tool_use_id: 'st1', done: 1, total: 4, note: 'Drafting the hook', agentId: 'agent-a2' })
    await clock.advance(1_000)

    const v = await $.ui.mount({ plugin: 'tasks-and-agents', surface, component: 'Pane', requestId: 'tasks-agents', props: props(70) })
    const row = async (key: string) => (await v.find({ key }))?.props
    const marks = async (id: string) => {
      const out: string[] = []
      for (let i = 0; ; i += 1) {
        const r = await v.find({ key: `s-${id}-${i}` })
        if (!r) return out
        out.push(String(r.text).trim())
      }
    }
    expect(await row('s-agent-a1-0'), 'closed lists no steps').toBeUndefined()
    expect(await row('s-agent-a2-0'), 'closed lists no steps, step reports either').toBeUndefined()

    await toggleSteps(v, surface, 'agent-a1')
    await toggleSteps(v, surface, 'agent-a2')
    expect(await v.find({ text: /Reading pre-outline\.md/ }), 'no live tool call').toBeUndefined()
    expect(await v.find({ text: /pre-outline\.md/ }), 'no tool call at all').toBeUndefined()
    expect(await v.find({ text: /^File read$/ }), 'no kind tag').toBeUndefined()
    // TodoWrite list: one row per item, with its mark.
    expect(await marks('agent-a1'), 'rows and marks match the list').toEqual(['✓Read the outline', '●Pull the clips', '○Cut the intro'])
    // Step reports only: four steps, the note names the one under way, the rest read Step N.
    expect(await marks('agent-a2'), 'names from the notes, an unreached step reads Step N').toEqual(['✓Step 1', '●Drafting the hook', '○Step 3', '○Step 4'])

    await toggleSteps(v, surface, 'agent-a1')
    await toggleSteps(v, surface, 'agent-a2')
    expect(await row('s-agent-a1-0'), 'closed again, no steps').toBeUndefined()
    expect(await row('s-agent-a2-0'), 'closed again, no steps').toBeUndefined()
  })

  // A subagent's model request, with the usage the engine reports for it: the bottom of the chain.
  test(`a subagent's card shows cost and context once usage arrives; a Fable model is marked (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock } = rig(on, {})
    const usage = { input_tokens: 2000, output_tokens: 1000, cache_read_input_tokens: 60000, cache_creation_input_tokens: 7000, model: 'claude-fable-5-1' }
    on('turn.step', async function* () {
      return { turnId: 't1', index: 0, answer: '', toolUses: [], usage } as never
    })
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Review the engine', subagentType: 'general-purpose' } as never)
    await clock.settle()
    const v = await $.ui.mount({ plugin: 'tasks-and-agents', surface, component: 'Pane', requestId: 'tasks-agents', props: props() })
    expect(await v.find({ text: /ctx|≈\$/ }), 'before any usage: the time alone').toBeUndefined()
    expect(await v.find({ type: 'Text', text: /^ {3}\d+:\d\d$/ }), 'just the time after the model').toBeDefined()

    const stream = $.turn.step({ turnId: 't1', index: 0, model: 'claude-fable-5-1', effort: 'high', messageCount: 3, agentId: 'agent-a1' } as never)
    for await (const chunk of stream) void chunk
    await clock.settle()
    const nums = await v.find({ type: 'Text', text: /≈\$/ })
    expect(nums?.text ?? '', 'model, effort, then context, tokens, estimated cost and time on one line').toMatch(/✦ Fable 5\.1 · high {3}ctx \d+% · 70k · ≈\$\d+\.\d+ · \d+:\d\d$/)
    expect(await v.find({ type: 'Text', text: /^✦ Fable/ }), 'a Fable model is drawn with its star').toBeDefined()
  })

  test(`the Subagent tokens tile shows the Fable share (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock } = rig(on, {})
    const usage = { input_tokens: 2000, output_tokens: 1000, cache_read_input_tokens: 60000, cache_creation_input_tokens: 7000, model: 'claude-fable-5-1' }
    on('turn.step', async function* () {
      return { turnId: 't1', index: 0, answer: '', toolUses: [], usage } as never
    })
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Review the engine', subagentType: 'general-purpose' } as never)
    await clock.settle()
    const v = await $.ui.mount({ plugin: 'tasks-and-agents', surface, component: 'Pane', requestId: 'tasks-agents', props: props() })
    expect(await v.find({ text: /^Subagent tokens$/ }), 'no tile before usage').toBeUndefined()
    const stream = $.turn.step({ turnId: 't1', index: 0, model: 'claude-fable-5-1', messageCount: 3, agentId: 'agent-a1' } as never)
    for await (const chunk of stream) void chunk
    await clock.settle()
    expect(await v.find({ text: /^Subagent tokens$/ }), 'the tile').toBeDefined()
    expect(await v.find({ type: 'Text', text: /^✦ Fable 70k \/ 70k$/ }), 'Fable share of the total').toBeDefined()
  })

  // Ramzi's patch: the tile's figure and its Fable line are both usage.ts's fmtTokens, so they read
  // alike at a unit's edge (the tile once had its own formatter, which said 1000k there).
  test(`the Subagent tokens tile and its Fable line count tokens alike at the edge of a million (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock } = rig(on, {})
    const usage = { input_tokens: 600, output_tokens: 0, cache_read_input_tokens: 999_000, cache_creation_input_tokens: 0, model: 'claude-fable-5-1' }
    on('turn.step', async function* () {
      return { turnId: 't1', index: 0, answer: '', toolUses: [], usage } as never
    })
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Review the engine', subagentType: 'general-purpose' } as never)
    await clock.settle()
    const v = await $.ui.mount({ plugin: 'tasks-and-agents', surface, component: 'Pane', requestId: 'tasks-agents', props: props() })
    const stream = $.turn.step({ turnId: 't1', index: 0, model: 'claude-fable-5-1', messageCount: 3, agentId: 'agent-a1' } as never)
    for await (const chunk of stream) void chunk
    await clock.settle()
    expect(await v.find({ type: 'Text', text: /^✦ Fable 1\.0M \/ 1\.0M$/ }), 'the Fable line').toBeDefined()
    expect(await v.find({ type: 'Text', text: /^1\.0M$/ }), 'the tile says the same').toBeDefined()
    expect(await v.find({ type: 'Text', text: /1000k/ }), 'never 1000k').toBeUndefined()
  })

  test(`switches.json false: the pane draws nothing of its own (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const { opened, closed, clock } = rig(on, files)
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Build the landing page', subagentType: 'general-purpose' } as never)
    await clock.settle()
    const v = await $.ui.mount({ plugin: 'tasks-and-agents', surface, component: 'Pane', requestId: 'tasks-agents', props: props() })
    expect(await v.find({ text: /Build the landing page/ }), 'drawn while on').toBeDefined()

    // The switchboard writes the file; the 3 s poll reads it.
    files['*/.claude/mods/switches.json'] = JSON.stringify({ 'tasks-and-agents': false })
    await clock.advance(3_100)
    expect(closed, 'pane closed').toContain('tasks-agents')
    expect(await v.find({ text: /Build the landing page/ }), 'no card').toBeUndefined()
    expect(await v.find({ text: /helper/i }), 'nothing of its own').toBeUndefined()
    const r = await $.command.run({ command: 'tasks-agents', args: '' } as never)
    // Ramzi's patch: the replies name Tasks and Agents.
    expect(String((r as { text?: string }).text), 'command says off').toContain('Tasks and Agents is off')

    // An open request is used up but opens nothing while off; on again, it opens.
    const before = opened.length
    files['*/.claude/mods/.open-tasks-and-agents-sess1'] = ''
    await clock.advance(3_100)
    expect(opened.length, 'no open while off').toBe(before)
    expect('*/.claude/mods/.open-tasks-and-agents-sess1' in files, 'request used up while off').toBe(false)
    files['*/.claude/mods/switches.json'] = '{}'
    files['*/.claude/mods/.open-tasks-and-agents-sess1'] = ''
    await clock.advance(3_100)
    expect(opened.length, 'open request answered').toBe(before + 1)
    expect('*/.claude/mods/.open-tasks-and-agents-sess1' in files, 'request file removed').toBe(false)
  })

  // Ramzi's patch: this test said a silent card's bar was a full, breathing strip, which read as
  // "about 75%, forever"; a subagent that reported nothing now gets an indeterminate bar.
  test(`a silent subagent's card bar is indeterminate, done is full (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock } = rig(on, {})
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Build the landing page', subagentType: 'general-purpose' } as never)
    await clock.settle()
    const v = await $.ui.mount({ plugin: 'tasks-and-agents', surface, component: 'Pane', requestId: 'tasks-agents', props: props() })
    expect(await v.find({ text: /[─━]/ }), 'no thin two-line bar').toBeUndefined()
    if (surface === 'desktop') {
      const bars = (await v.findAll({ type: 'Svg' })).filter(b => String(b.props.alt).startsWith('Working'))
      expect(bars, 'one bar for the card').toHaveLength(1)
      expect(bars[0]!.props.alt, 'says it has no progress').toBe('Working, no progress reported yet')
      expect(bars[0]!.props.height, 'thick box').toBe(10)
      const src = String(bars[0]!.props.source)
      expect(src, 'a thin track').toMatch(/height="2" rx="1"/)
      expect(src, 'a small pulse glides').toMatch(/@keyframes hd[0-9a-z]+-go\{/)
      expect(src, 'no fill, so no percentage').not.toMatch(/fill="url\(#hd[0-9a-z]+-g\)"/)
      expect(src, 'no sparkles on an empty bar').not.toMatch(/width="1\.6"/)
      // Each animation starts at the wall clock's phase, so a redraw does not restart it.
      expect(src, 'phase-locked start').toMatch(/ease-in-out -[0-9]+\.[0-9]{2}s infinite/)
    } else {
      const bar = await barText(v)
      expect(bar, 'a sliding shaded piece').toMatch(/▒/)
      expect(bar, 'no solid block').not.toMatch(/█/)
    }
    await $.turn.complete({ answer: 'ok', agentId: 'agent-a1', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't1' } as never)
    await clock.settle()
    if (surface === 'desktop') {
      const done = (await v.findAll({ type: 'Svg' })).find(b => b.props.alt === 'Done')
      expect(String(done?.props.source), 'done is a full bar').toMatch(new RegExp(`clipPath id="hd[0-9a-z]+-f"><rect width="${BAR_PX}"`))
    } else {
      expect(await barText(v), 'done is a full bar').toMatch(/^█{20,}$/)
    }
  })

  // Ramzi's patch: a subagent's own task list fills its card's bar, never the band above the chat.
  test(`a subagent's TodoWrite and update_plan fill its card bar (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const { clock } = rig(on, files)
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Build the landing page', subagentType: 'general-purpose' } as never)
    await clock.settle()
    const todos = [
      { content: 'Read the brief', status: 'completed', activeForm: 'Reading' },
      { content: 'Draft the page', status: 'in_progress', activeForm: 'Drafting' },
      { content: 'Check links', status: 'pending', activeForm: 'Checking' },
      { content: 'Report back', status: 'pending', activeForm: 'Reporting' },
    ]
    await callTool({ tool: 'TodoWrite', tool_use_id: 't1', todos, agentId: 'agent-a1' })
    await clock.settle()
    const v = await $.ui.mount({ plugin: 'tasks-and-agents', surface, component: 'Pane', requestId: 'tasks-agents', props: props() })
    expect(await v.find({ text: /Draft the page/ }), 'the step under way is not drawn while the arrow is closed').toBeUndefined()
    await toggleSteps(v, surface, 'agent-a1')
    expect(await v.find({ type: 'Text', text: /^1\/4$/ }), 'n/n alone beside the bar').toBeDefined()
    expect(await v.find({ text: /Draft the page/ }), 'the step under way is a step row when the arrow is open').toBeDefined()
    expect(planFile(files), 'the main chat has no plan from it').toBeUndefined()
    // The bar is as wide as the card's text column: 1 of 4 fills a quarter, the step under way glows to a half.
    const bar = async () => (await v.findAll({ type: 'Svg' })).find(b => String(b.props.alt).startsWith('Working'))
    if (surface === 'desktop') {
      expect((await bar())?.props.alt, 'alt').toBe('Working: 1 of 4 steps done')
      const src = String((await bar())?.props.source)
      const q = Math.round(BAR_PX_NN / 4)
      expect(src, 'fills a quarter').toMatch(new RegExp(`clipPath id="hd[0-9a-z]+-f"><rect width="${q}"`))
      expect(src, 'the step under way glows').toMatch(new RegExp(`class="hd[0-9a-z]+-lv" x="${q}" width="${Math.round(BAR_PX_NN / 2) - q}"`))
    } else {
      const t = await barText(v)
      expect(t.match(/█/g)?.length, 'a quarter of the cells').toBe(Math.round(CW_NN / 4))
      expect(t.match(/▓/g)?.length, 'the step under way').toBe(Math.round(CW_NN / 2) - Math.round(CW_NN / 4))
    }

    const items = [
      { content: 'Read the brief', status: 'completed' },
      { content: 'Draft the page', status: 'completed' },
      { content: 'Check links', status: 'in_progress' },
      { content: 'Report back', status: 'pending' },
    ]
    await callTool({ tool: 'mcp__ccd_turn__update_plan', tool_use_id: 'u1', items, agentId: 'agent-a1' })
    await clock.settle()
    await callTool({ tool: 'mcp__ccd_turn__update_plan', tool_use_id: 'u2', advance: true, agentId: 'agent-a1' })
    await clock.settle()
    expect(await v.find({ type: 'Text', text: /^3\/4$/ }), 'advance moves it on').toBeDefined()
    if (surface === 'desktop') {
      expect((await bar())?.props.alt, 'three of four').toBe('Working: 3 of 4 steps done')
      expect(String((await bar())?.props.source), 'fills three quarters').toMatch(new RegExp(`clipPath id="hd[0-9a-z]+-f"><rect width="${Math.round((BAR_PX_NN * 3) / 4)}"`))
    } else {
      expect((await barText(v)).match(/█/g)?.length, 'three quarters').toBe(Math.round((CW_NN * 3) / 4))
    }
    // The subagent then finishes, skipping its last reports: its n/n reads the full count, in green.
    await $.turn.complete({ answer: 'ok', agentId: 'agent-a1', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't1' } as never)
    await clock.settle()
    const full = await v.find({ type: 'Text', text: /^4\/4$/ })
    expect(full, 'a finished subagent reads total/total').toBeDefined()
    expect(full?.props.color, 'in green').toBeDefined()
    expect(await v.find({ type: 'Text', text: /^3\/4$/ }), 'no longer the running count').toBeUndefined()
    const band = await $.ui.mount({ plugin: 'tasks-and-agents', surface, component: 'AbovePrompt', props: bandProps() })
    expect(await band.find({ key: 'plan-band' }), 'no band from a subagent').toBeUndefined()
  })

  // Ramzi's patch: the step tool, which every subagent's brief asks it to call.
  test(`the step tool updates a subagent's card, and every brief asks for it (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock, prompts } = rig(on, {})
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    const callTool = $.tool.call as unknown as (input: unknown) => Promise<{ result?: unknown }>
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'Do the job.', description: 'Build the landing page', subagentType: 'general-purpose' } as never)
    await clock.settle()
    expect(prompts[0], 'the brief is kept').toMatch(/^Do the job\./)
    expect(prompts[0], 'and asks for step reports').toContain('mcp__tasks-and-agents__step')

    const said = await callTool({ tool: 'mcp__tasks-and-agents__step', tool_use_id: 'st1', done: 2, total: 5, note: 'Writing the hero', agentId: 'agent-a1' })
    await clock.settle()
    expect(String(said.result), 'answered').toBe('Noted: 2 of 5 steps done.')
    const v = await $.ui.mount({ plugin: 'tasks-and-agents', surface, component: 'Pane', requestId: 'tasks-agents', props: props() })
    expect(await v.find({ text: /Writing the hero/ }), 'the note is not drawn while the arrow is closed').toBeUndefined()
    await toggleSteps(v, surface, 'agent-a1')
    expect(await v.find({ type: 'Text', text: /^2\/5$/ }), 'n/n alone beside the bar').toBeDefined()
    expect(await v.find({ text: /Writing the hero/ }), 'the note is a step row when the arrow is open').toBeDefined()
    expect(await arrowOf(v, surface, 'agent-a1'), 'a step report gives the card its arrow').not.toBe('')
    if (surface === 'desktop') {
      const bar = (await v.findAll({ type: 'Svg' })).find(b => String(b.props.alt).startsWith('Working'))
      expect(bar?.props.alt, 'alt').toBe('Working: 2 of 5 steps done')
      // 2 of 5 of the bar.
      expect(String(bar?.props.source), 'fills two fifths').toMatch(new RegExp(`clipPath id="hd[0-9a-z]+-f"><rect width="${Math.round((BAR_PX_NN * 2) / 5)}"`))
    } else {
      expect((await barText(v)).match(/█/g)?.length, 'two fifths of the cells').toBe(Math.round((CW_NN * 2) / 5))
    }
    const main = await callTool({ tool: 'mcp__tasks-and-agents__step', tool_use_id: 'st2', done: 1, total: 2 })
    expect(String(main.result), 'the main chat is told it is for subagents').toContain('Only subagents')
    const bad = await callTool({ tool: 'mcp__tasks-and-agents__step', tool_use_id: 'st3', done: 'two', total: 5, agentId: 'agent-a1' })
    expect(String(bad.result), 'bad input refused').toContain('Not noted')
  })

  // Ramzi's patch: the header has no Hide (the tab's ✕ closes the pane) and no pane-wide density
  // button; every card is the compact one, and its own arrow opens the card's steps.
  test(`each card's arrow opens and closes its own steps (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock } = rig(on, {})
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Build the landing page', subagentType: 'general-purpose' } as never)
    await $.agent.spawn({ tool_use_id: 's2', prompt: 'x', description: 'Write the script', subagentType: 'general-purpose' } as never)
    await $.agent.spawn({ tool_use_id: 's3', prompt: 'x', description: 'Read the notes', subagentType: 'general-purpose' } as never)
    await clock.settle()
    // The first keeps a TodoWrite list, the second reports steps, the third has no steps at all.
    const todos = [
      { content: 'Read the brief', status: 'completed', activeForm: 'Reading' },
      { content: 'Draft the page', status: 'in_progress', activeForm: 'Drafting' },
    ]
    await callTool({ tool: 'TodoWrite', tool_use_id: 't1', todos, agentId: 'agent-a1' })
    await callTool({ tool: 'mcp__tasks-and-agents__step', tool_use_id: 'st1', done: 1, total: 3, note: 'Drafting the hook', agentId: 'agent-a2' })
    await callTool({ tool: 'Read', tool_use_id: 'c1', file_path: '/Users/test/vault/a.md', agentId: 'agent-a3' })
    await clock.advance(1_000)

    const v = await $.ui.mount({ plugin: 'tasks-and-agents', surface, component: 'Pane', requestId: 'tasks-agents', props: props(70) })
    const has = async (id: string) => (await v.find({ key: `s-${id}-0` })) !== undefined
    expect(await v.find({ key: 'hide' }), 'no Hide button').toBeUndefined()
    expect(await v.find({ key: 'density' }), 'no pane-wide Expand / Compact button').toBeUndefined()
    expect(await v.find({ text: /Build the landing page/ }), 'a card keeps what it does').toBeDefined()
    expect(await v.find({ text: /general-purpose/ }), 'no subagent type on the model line').toBeUndefined()

    expect(await arrowOf(v, surface, 'agent-a1'), 'a card with a task list has its arrow, closed').toBe('▸')
    expect(await arrowOf(v, surface, 'agent-a2'), 'a card with reported steps has its arrow').not.toBe('')
    expect(await arrowOf(v, surface, 'agent-a3'), 'a card with no steps has no arrow').toBe('')
    expect(await has('agent-a1'), 'closed lists no steps').toBe(false)
    expect(await has('agent-a2'), 'closed lists no steps').toBe(false)

    await toggleSteps(v, surface, 'agent-a1')
    expect(await arrowOf(v, surface, 'agent-a1'), 'open shows the down arrow').toBe('▾')
    expect(await has('agent-a1'), 'its steps show').toBe(true)
    // Ramzi's patch: the crab keeps to the card's top line, so opening the steps never moves it.
    expect(nodeOf(await v.drawn(), n => n.props?.key === 'pet-agent-a1')?.props?.alignSelf, 'the pet stays at the top of its open card').toBe('flex-start')
    expect(String((await v.find({ key: 's-agent-a1-0' }))?.text).trim(), 'the first row is a done step').toBe('✓Read the brief')
    expect(await v.find({ text: /Draft the page/ }), 'the step under way shows').toBeDefined()
    expect(await has('agent-a2'), 'another card stays closed').toBe(false)
    expect(await has('agent-a3'), 'a card with no steps lists none').toBe(false)

    await toggleSteps(v, surface, 'agent-a1')
    expect(await arrowOf(v, surface, 'agent-a1'), 'closed again').toBe('▸')
    expect(await has('agent-a1'), 'pressing again hides them').toBe(false)

    // Ramzi's patch: on the desktop a click anywhere on the bar does what the arrow does.
    if (surface === 'desktop') {
      // The arrow is a chevron picture in the bar's own keyed Box, so a pointer anywhere on the bar swaps
      // in its grey look, as the bar greys; its plain look is bold in the card's colour.
      const bar = nodeOf(await v.drawn(), n => n.props?.key === 'bar-box-agent-a2')
      const looks = (bar ? [bar, ...(bar.children ?? [])] : []).flatMap(n => (isNode(n) ? [n, ...((n.children ?? []).filter(isNode))] : [])).filter(n => n.hover && 'top' in (n.hover as object))
      expect(looks.map(n => n.hover), 'the arrow swaps to its grey look under the bar\'s hover').toEqual([{ top: -999, bottom: 999 }, { top: 0, bottom: 0 }])
      expect(String(nodeOf(looks[1], n => n.type === 'Svg')?.props?.source), 'the grey look is grey').toContain('#8a8a8f')
      expect(await v.find({ key: 'bar-steps-agent-a2' }), 'the bar has a click layer').toBeDefined()
      expect(await v.find({ key: 'bar-steps-agent-a3' }), 'a card with no steps has none').toBeUndefined()
      await v.post({ press: true }, { in: 'bar-steps-agent-a2' })
      expect(await has('agent-a2'), 'a click on the bar opens its steps').toBe(true)
      await v.post({ press: true }, { in: 'bar-steps-agent-a2' })
      expect(await has('agent-a2'), 'and another closes them').toBe(false)
    }
  })

  // Ramzi's patch: the Mods pane's tab is the left-most, so this pane opens only PANE_START_DELAY_MS
  // after the start.
  test(`its pane is not open right after the start, and is once PANE_START_DELAY_MS has passed (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const { opened, clock } = rig(on, files)
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    expect(opened, 'not open right after the start').not.toContain('tasks-agents')
    expect(shown(files), 'and no marker').toBe(false)
    await clock.advance(PANE_START_DELAY_MS - 1)
    expect(opened, 'still shut just before the delay').not.toContain('tasks-agents')
    await clock.advance(1)
    expect(opened.filter(id => id === 'tasks-agents').length, 'open once the delay has passed').toBe(1)
    expect(shown(files), 'and marked').toBe(true)
  })

  // Ramzi's patch: a chat's first start switches this mod off and keeps every other switch; a later
  // start of the same chat (a reload, a resume) finds its marker and leaves the switch as it is.
  for (const again of [false, true]) {
    test(`a chat's ${again ? 'later start leaves its switch alone' : 'first start switches it off: no pane'} (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
      const files: Record<string, string> = { '*/.claude/mods/switches.json': JSON.stringify({ 'tasks-and-agents': true, git: false }) }
      const { opened, clock } = rig(on, files, !again)
      await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
      await clock.advance(PANE_START_DELAY_MS + 1000)
      const written = Object.keys(files).find(k => !k.startsWith('*') && k.endsWith('/.claude/mods/switches.json'))
      const json = JSON.parse(files[written ?? '*/.claude/mods/switches.json'] ?? '{}') as Record<string, unknown>
      expect(json, 'the switch, the others kept').toEqual({ 'tasks-and-agents': again, git: false })
      expect(opened.includes('tasks-agents'), 'its pane').toBe(again)
      expect(Object.keys(files).some(k => k.endsWith('/.started-tasks-and-agents-sess1')), 'the marker is left').toBe(true)
    })
  }

  test(`in a VS Code session it reads as off: no pane at the start (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const { opened, clock } = rig(on, files)
    mock.env(on, { CLAUDE_CODE_ENTRYPOINT: 'claude-vscode' })
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.advance(PANE_START_DELAY_MS + 1000)
    expect(opened, 'no pane in VS Code').not.toContain('tasks-agents')
    expect(shown(files), 'and no marker').toBe(false)
  })

  // Ramzi's patch: the pane opens at a session's start, as every mod's pane does; nothing else opens it
  // by itself, and a request left from before the start opens nothing more.
  test(`it opens at the start and nothing else opens it by itself; the switchboard's requests open and close it, and ✕ drops the marker (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    // A hidden flag from before, which nothing reads any more, and a request left from before the start.
    const files: Record<string, string> = { '*/.claude/mods/switches.json': JSON.stringify({ 'tasks-and-agents:hidden': true }), [ask('open')]: '' }
    const { opened, closed, clock, up } = rig(on, files)
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Build the landing page', subagentType: 'general-purpose' } as never)
    await clock.advance(3_100)
    expect(opened.filter(id => id === 'tasks-agents').length, 'opened at the start; a request from before it opens nothing more').toBe(1)
    expect(ask('open') in files, 'and is dropped').toBe(false)
    files[ask('close')] = ''
    await clock.advance(3_100)
    expect(shown(files), 'a close request closes it').toBe(false)

    files[ask('open')] = ''
    await clock.advance(3_100)
    expect(opened, 'an open request opens the pane').toContain('tasks-agents')
    expect(shown(files), 'and writes the marker').toBe(true)
    expect(ask('open') in files, 'the request is used up').toBe(false)
    const v = await $.ui.mount({ plugin: 'tasks-and-agents', surface, component: 'Pane', requestId: 'tasks-agents', props: props() })
    expect(await v.find({ text: /Build the landing page/ }), 'the card draws').toBeDefined()

    files[ask('close')] = ''
    await clock.advance(3_100)
    expect(closed, 'a close request closes it').toContain('tasks-agents')
    expect(shown(files), 'and drops the marker').toBe(false)
    expect(ask('close') in files, 'the request is used up').toBe(false)

    await $.command.run({ command: 'tasks-agents', args: '' } as never)
    expect(shown(files), 'open again').toBe(true)
    // The tab's ✕: the engine drops the pane (a test cannot raise ui.close, whose hook drops the
    // marker at once); the next poll reads the engine's record.
    up.delete('tasks-agents')
    await clock.advance(3_100)
    expect(shown(files), 'the ✕ drops the marker').toBe(false)
    expect(opened.filter(id => id === 'tasks-agents').length, 'and nothing reopens it').toBe(3)
  })

  test(`the plan tool writes the plan file and draws "2 of 4" (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const { clock, ran } = rig(on, files)
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    const callTool = $.tool.call as unknown as (input: unknown) => Promise<{ result?: unknown }>
    const said = await callTool({ tool: 'mcp__tasks-and-agents__plan', tool_use_id: 'p1', title: 'Make the deck', steps: steps4(2, true) })
    await clock.settle()
    expect(String(said.result), 'tool answer').toBe('Plan saved: 2 of 4 steps done.')
    const path = planFile(files)
    expect(path, 'plan file written').toBeDefined()
    expect(ran.some(a => a[0] === 'mkdir' && String(a[a.length - 1]).endsWith('/.claude/mods-state')), 'state folder made').toBe(true)
    const saved = JSON.parse(files[path!]!) as { title: string; steps: { text: string; status: string; doneAt?: string }[]; updatedAt: string }
    expect(saved.title, 'title saved').toBe('Make the deck')
    expect(saved.steps.map(st => st.status), 'statuses saved').toEqual(['completed', 'completed', 'in_progress', 'pending'])
    expect(typeof saved.steps[0]!.doneAt, 'done steps carry a time').toBe('string')
    expect(typeof saved.updatedAt, 'updatedAt').toBe('string')

    const v = await $.ui.mount({ plugin: 'tasks-and-agents', surface, component: 'AbovePrompt', props: bandProps(80) })
    const says = await bandSays(v, surface)
    expect(says, 'plan title').toContain('Make the deck')
    expect(says, 'count').toContain('Tasks 2/4')
    expect(says, 'percent').toContain('50%')
    expect(await v.find({ type: 'Text', text: /^Now: Build the slides$/ }), 'current step under the bar').toBeDefined()
    if (surface === 'desktop') {
      const svg = String((await planSvg(v))!.props.source)
      expect(svg, 'purple gradient').toContain('#6d28d9')
      // Ramzi's patch: the band draws sparkle squares and their twinkle, like a card bar. Names are scoped per drawing.
      expect(svg, 'sparkles twinkle above the chat').toMatch(/@keyframes hd[0-9a-z]+-tw\{/)
      expect(svg, 'the step in progress glows').toMatch(/class="hd[0-9a-z]+-lv"/)
    } else {
      const cells = await v.findAll({ text: /^█$/ })
      expect(cells, 'half the bar is filled').toHaveLength(23)
      expect(cells[0]!.props.color, 'light purple at the start').toBe('#c4b5fd')
      expect(cells[22]!.props.color, 'deep purple at the head').toBe('#6d28d9')
      const live1 = String((await v.find({ text: /^▓+$/ }))!.props.color)
      await clock.advance(360)
      const live2 = String((await v.find({ text: /^▓+$/ }))!.props.color)
      expect(live1 !== live2, 'the step in progress shimmers').toBe(true)
    }

    // The bar follows the plan, not subagents: a running subagent adds nothing to it.
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Build the slides', subagentType: 'general-purpose' } as never)
    await clock.settle()
    expect(await v.find({ text: /subagent/i }), 'no subagent line').toBeUndefined()

    // The eye hides the bar from the chat and writes the switches key; the pane's eye-and-chat button brings it back.
    if (surface === 'desktop') await v.post({ press: true }, { in: 'band-hide' })
    else await v.press({ key: 'band-hide' })
    expect(await v.find({ key: 'plan-band' }), 'hidden by the eye').toBeUndefined()
    const sw = Object.keys(files).find(k => k.endsWith('/.claude/mods/switches.json')) ?? ''
    expect(JSON.parse(files[sw] ?? '{}'), 'the switches key written').toEqual({ 'tasks-and-agents:band': false })
    const pane = await $.ui.mount({ plugin: 'tasks-and-agents', surface, component: 'Pane', requestId: 'tasks-agents', props: props() })
    if (surface === 'desktop') await pane.post({ press: true }, { in: 'band-toggle' })
    else await pane.press({ key: 'band-toggle' })
    await callTool({ tool: 'mcp__tasks-and-agents__plan', tool_use_id: 'p2', title: 'Make the deck', steps: steps4(3, true) })
    await clock.settle()
    expect(await bandSays(v, surface), 'back from the pane button').toContain('Tasks 3/4')
  })

  test(`a TodoWrite call on the main chat is mirrored into the plan (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const { clock } = rig(on, files)
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
    const todos = [
      { content: 'Pull the numbers', status: 'completed', activeForm: 'Pulling the numbers' },
      { content: 'Write the summary', status: 'in_progress', activeForm: 'Writing the summary' },
      { content: 'Send the link', status: 'pending', activeForm: 'Sending the link' },
    ]
    // A subagent's list is its own: it stays out of the plan.
    await callTool({ tool: 'TodoWrite', tool_use_id: 't0', todos, agentId: 'agent-x' })
    await clock.settle()
    expect(planFile(files), 'no plan from a subagent').toBeUndefined()

    await callTool({ tool: 'TodoWrite', tool_use_id: 't1', todos })
    await clock.settle()
    const saved = JSON.parse(files[planFile(files)!]!) as { steps: { text: string; status: string }[] }
    expect(saved.steps.map(st => st.text), 'todos mirrored').toEqual(['Pull the numbers', 'Write the summary', 'Send the link'])
    const v = await $.ui.mount({ plugin: 'tasks-and-agents', surface, component: 'AbovePrompt', props: bandProps() })
    expect(await bandSays(v, surface), 'band from TodoWrite').toContain('Tasks 1/3')
    expect(await v.find({ type: 'Text', text: /^Now: Write the summary$/ }), 'current todo').toBeDefined()
  })

  test(`a step finishing raises a toast, and a finished plan holds 20 s then hides (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock, toasts } = rig(on, {})
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
    const plan = (steps: unknown, n: number) => callTool({ tool: 'mcp__tasks-and-agents__plan', tool_use_id: `p${n}`, title: 'Make the deck', steps })
    await plan(steps4(1, true), 1)
    await clock.settle()
    expect(toasts, 'no toast for steps already done in a new plan').toHaveLength(0)
    await plan(steps4(2, true), 2)
    await clock.settle()
    expect(toasts, 'the step that finished').toEqual(['Done: Draft the outline'])

    await plan(steps4(4, false), 3)
    await clock.settle()
    expect(toasts[toasts.length - 1], 'whole plan done').toBe('All 4 steps done.')
    const v = await $.ui.mount({ plugin: 'tasks-and-agents', surface, component: 'AbovePrompt', props: bandProps() })
    expect(await bandSays(v, surface), 'held at 100%').toContain('100%')
    await clock.advance(19_000)
    expect(await v.find({ key: 'plan-band' }), 'still there before 20 s').toBeDefined()
    await clock.advance(1_500)
    expect(await v.find({ key: 'plan-band' }), 'gone after 20 s').toBeUndefined()

    // A new plan brings the band back.
    await plan(steps4(0, true), 4)
    await clock.settle()
    expect(await bandSays(v, surface), 'new plan shows').toContain('Tasks 0/4')
  })

  test(`off: the band draws nothing of its own (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const { clock } = rig(on, files)
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    const callTool = $.tool.call as unknown as (input: unknown) => Promise<{ result?: unknown }>
    await callTool({ tool: 'mcp__tasks-and-agents__plan', tool_use_id: 'p1', steps: steps4(1, true) })
    await clock.settle()
    const v = await $.ui.mount({ plugin: 'tasks-and-agents', surface, component: 'AbovePrompt', props: bandProps() })
    expect(await v.find({ key: 'plan-band' }), 'drawn while on').toBeDefined()

    // Ramzi's patch: this said the global hidden flag hid the band; nothing reads that flag any more.
    files['*/.claude/mods/switches.json'] = JSON.stringify({ 'tasks-and-agents:hidden': true })
    await clock.advance(3_100)
    expect(await v.find({ key: 'plan-band' }), 'the old hidden flag hides nothing').toBeDefined()

    files['*/.claude/mods/switches.json'] = JSON.stringify({ 'tasks-and-agents': false })
    await clock.advance(3_100)
    expect(await v.find({ key: 'plan-band' }), 'off: no band').toBeUndefined()
    expect(await v.find({ text: /Tasks|steps/ }), 'off: nothing of its own').toBeUndefined()
    const said = await callTool({ tool: 'mcp__tasks-and-agents__plan', tool_use_id: 'p2', steps: steps4(2, true) })
    expect(String(said.result), 'the tool says it is off').toContain('off')
  })
}

test('the plan tool sits in front, and work without a plan gets one nudge', { timeoutMs: 30000 }, async ($, on) => {
  specs = []
  const files: Record<string, string> = {}
  const { clock } = rig(on, files)
  await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  expect(specs[0]?.isDeferred, 'not behind ToolSearch').toBe(false)

  const callTool = $.tool.call as unknown as (input: unknown) => Promise<{ result?: unknown; context?: string[] }>
  const first = await callTool({ tool: 'Bash', tool_use_id: 'b1', command: 'ls' })
  expect((first.context ?? []).join(' '), 'no plan yet: nudge').toContain('mcp__tasks-and-agents__plan')
  const second = await callTool({ tool: 'Bash', tool_use_id: 'b2', command: 'ls' })
  expect(second.context ?? [], 'only once a turn').toHaveLength(0)

  await callTool({ tool: 'mcp__tasks-and-agents__plan', tool_use_id: 'p1', steps: steps4(0, true) })
  const after = await callTool({ tool: 'Read', tool_use_id: 'r1', file_path: '/x' })
  expect(after.context ?? [], 'plan made: quiet').toHaveLength(0)
  // Ramzi's patch: the file now serves a reload; context-inventory no longer reads it.
  expect(planFile(files), 'plan file written').toBeDefined()
})

// Ramzi's patch: the Claude desktop app's own task-list tools feed the bar and quiet the nudges.
test('the desktop app task list feeds the bar, moves it on, and stops the nudges', { timeoutMs: 30000 }, async ($, on) => {
  specs = []
  const files: Record<string, string> = {}
  const { clock } = rig(on, files)
  await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const callTool = $.tool.call as unknown as (input: unknown) => Promise<{ result?: unknown; context?: string[] }>
  const items = [
    { content: 'Read the brief', status: 'in_progress' },
    { content: 'Write the code', status: 'pending' },
    { content: 'Run the checks', status: 'pending' },
  ]
  await callTool({ tool: 'mcp__ccd_turn__update_plan', tool_use_id: 'u1', items, scope: 'continuation' })
  await clock.settle()
  const saved = () => JSON.parse(files[planFile(files)!]!) as { steps: { text: string; status: string }[] }
  expect(saved().steps.map(st => st.text), 'items mirrored').toEqual(['Read the brief', 'Write the code', 'Run the checks'])
  const v = await $.ui.mount({ plugin: 'tasks-and-agents', surface: 'desktop', component: 'AbovePrompt', props: bandProps() })
  expect(await bandSays(v, 'desktop'), 'band from the app list').toContain('Tasks 0/3')

  await callTool({ tool: 'mcp__ccd_turn__update_plan', tool_use_id: 'u2', advance: true })
  await clock.settle()
  expect(saved().steps.map(st => st.status), 'advance').toEqual(['completed', 'in_progress', 'pending'])

  await callTool({ tool: 'mcp__ccd_turn__update_plan', tool_use_id: 'u3', done: [2], start: 3 })
  await clock.settle()
  expect(saved().steps.map(st => st.status), 'done and start').toEqual(['completed', 'completed', 'in_progress'])

  const quiet = await callTool({ tool: 'Bash', tool_use_id: 'b1', command: 'ls' })
  expect(quiet.context ?? [], 'the app keeps the list: no nudge').toHaveLength(0)

  await callTool({ tool: 'mcp__ccd_turn__wrap_up', tool_use_id: 'w1', recap: 'Done.' })
  await clock.settle()
  expect(saved().steps.every(st => st.status === 'completed'), 'wrap_up closes the list').toBe(true)

  // Ramzi's patch: a turn that ends with steps still pending (work left to subagents or sessions) keeps
  // the list as the app shows it, never a false 100%.
  await callTool({ tool: 'mcp__ccd_turn__update_plan', tool_use_id: 'u4', items: [{ content: 'Release', status: 'completed' }, { content: 'Wait on the sessions', status: 'in_progress' }, { content: 'Release again', status: 'pending' }] })
  await clock.settle()
  await callTool({ tool: 'mcp__ccd_turn__wrap_up', tool_use_id: 'w2', recap: 'Waiting on the sessions.' })
  await clock.settle()
  expect(saved().steps.map(st => st.status), 'wrap_up with steps pending changes nothing').toEqual(['completed', 'in_progress', 'pending'])
})

// Ramzi's patch: the task list moved into the Tasks pane, above the subagent cards.
for (const surface of ['desktop', 'terminal'] as const) {
  test(`the pane draws the bar and the step list from an update_plan call (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock } = rig(on, {})
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    const v = await $.ui.mount({ plugin: 'tasks-and-agents', surface, component: 'Pane', requestId: 'tasks-agents', props: props() })
    const empty = await v.find({ type: 'Text', text: /^No task list yet\.$/ })
    expect(empty, 'one line before any plan').toBeDefined()
    expect(empty?.props.dimColor, 'dim').toBe(true)

    const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
    const items = [
      { content: 'Read the brief', status: 'completed' },
      { content: 'Write the code', status: 'in_progress' },
      { content: 'Run the checks', status: 'pending' },
    ]
    await callTool({ tool: 'mcp__ccd_turn__update_plan', tool_use_id: 'u1', items, scope: 'continuation' })
    await clock.settle()
    expect(await v.find({ text: /^No task list yet/ }), 'no empty line').toBeUndefined()
    if (surface === 'desktop') {
      const bar = (await v.findAll({ type: 'Svg' })).find(b => String(b.props.alt).includes('Tasks 1/3'))
      expect(bar, 'the bar, as the band draws it').toBeDefined()
      expect(String(bar!.props.alt), 'percent').toContain('33%')
      expect(String(bar!.props.source), 'purple gradient').toContain('#6d28d9')
    } else {
      expect(await v.find({ type: 'Text', text: /^Tasks 1\/3$/ }), 'count').toBeDefined()
      expect(await v.find({ type: 'Text', text: /^33%$/ }), 'percent').toBeDefined()
    }
    expect(await v.find({ key: 'tasks-now' }), 'the pane draws no Now line; the step list marks the step').toBeUndefined()
    expect((await v.findAll({ type: 'Text', text: /^✓$/ })).length, 'one done mark').toBe(1)
    // The terminal bar opens with its own purple ● dot; the step mark is the orange one.
    expect((await v.findAll({ type: 'Text', text: /^●$/ })).filter(t => t.props.color === '#d97757').length, 'one in-progress mark').toBe(1)
    expect((await v.findAll({ type: 'Text', text: /^○$/ })).length, 'one empty circle').toBe(1)
    const done = await v.find({ type: 'Text', text: /^Read the brief$/ })
    expect(done?.props.strikethrough, 'done text struck through').toBe(true)
    expect(done?.props.dimColor, 'done text dim').toBe(true)
    expect((await v.find({ type: 'Text', text: /^Write the code$/ }))?.props.bold, 'in-progress bold').toBe(true)
    expect(await v.find({ type: 'Text', text: /^Run the checks$/ }), 'pending step').toBeDefined()

    // The list stays in the pane after the band's eye hides the band from the chat.
    const band = await $.ui.mount({ plugin: 'tasks-and-agents', surface, component: 'AbovePrompt', props: bandProps() })
    if (surface === 'desktop') await band.post({ press: true }, { in: 'band-hide' })
    else await band.press({ key: 'band-hide' })
    expect(await band.find({ key: 'plan-band' }), 'band hidden').toBeUndefined()
    expect(await v.find({ type: 'Text', text: /^Run the checks$/ }), 'still listed after a hide').toBeDefined()
  })

  test(`the eye-and-chat button writes the switches key and the band draws nothing, the pane still does (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const { clock } = rig(on, files)
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
    await callTool({ tool: 'mcp__tasks-and-agents__plan', tool_use_id: 'p1', title: 'Make the deck', steps: steps4(1, true) })
    await clock.settle()
    const band = await $.ui.mount({ plugin: 'tasks-and-agents', surface, component: 'AbovePrompt', props: bandProps(80) })
    const pane = await $.ui.mount({ plugin: 'tasks-and-agents', surface, component: 'Pane', requestId: 'tasks-agents', props: props() })
    expect(await band.find({ key: 'plan-band' }), 'band drawn').toBeDefined()
    // The desktop draws an eye picture and " chat" under a click layer; the terminal a button.
    const eye = async () =>
      surface === 'desktop'
        ? String((await pane.findAll({ type: 'Svg' })).find(p => String(p.props.alt).endsWith('in chat') || String(p.props.alt).endsWith('from chat'))?.props.alt)
        : ((await pane.find({ key: 'band-toggle' }))?.text ?? '')
    const flip = async () => {
      if (surface === 'desktop') await pane.post({ press: true }, { in: 'band-toggle' })
      else await pane.press({ key: 'band-toggle' })
    }
    if (surface === 'desktop') {
      expect((await pane.find({ key: 'band-toggle-box' }))?.props.position, 'a Box holds the eye and the word').toBe('relative')
      expect(await pane.find({ key: 'band-toggle' }), 'the click layer').toBeDefined()
      // A Box's hover grey has square corners past the rounded outline, and a redraw on the pointer's
      // report came a beat late: both looks are drawn and the keyed Box's own hover swaps them.
      expect(await expectTwoLooks(pane, 'band-toggle-box'), 'the word chat inside the eye button').toMatch(/>chat</)
      expect(await expectTwoLooks(band, 'band-hide-box'), 'the band eye has no word').not.toMatch(/>chat</)
    }
    expect(await eye(), 'shown: open eye / ◉ chat').toBe(surface === 'desktop' ? 'bar shown in chat' : '◉ chat')

    await flip()
    const sw = Object.keys(files).find(k => k.endsWith('/.claude/mods/switches.json')) ?? ''
    expect(JSON.parse(files[sw] ?? '{}'), 'the key, beside the switchboard ones').toEqual({ 'tasks-and-agents:band': false })
    expect(await band.find({ key: 'plan-band' }), 'band hidden').toBeUndefined()
    expect(await band.find({ text: /Tasks|Now:/ }), 'nothing of its own above the prompt').toBeUndefined()
    expect(await pane.find({ type: 'Text', text: /^Draft the outline$/ }), 'the pane still lists the steps').toBeDefined()
    expect(await eye(), 'the eye flips: crossed out / ◌ chat').toBe(surface === 'desktop' ? 'bar hidden from chat' : '◌ chat')
    // The switchboard's eye is a different thing: no "hidden" is written.
    expect(files[sw] ?? '', 'hidden untouched').not.toContain('tasks-and-agents:hidden')

    // Another chat's choice reaches this one through the 3 s poll.
    files[sw] = JSON.stringify({ 'cache-clock': false })
    await clock.advance(3_100)
    expect(await band.find({ key: 'plan-band' }), 'shown again from the file').toBeDefined()
    files[sw] = JSON.stringify({ 'cache-clock': false, 'tasks-and-agents:band': false })
    await clock.advance(3_100)
    expect(await band.find({ key: 'plan-band' }), 'hidden again from the file').toBeUndefined()

    await flip()
    expect(JSON.parse(files[sw] ?? '{}'), 'Show deletes the key, keeps the others').toEqual({ 'cache-clock': false })
    expect(await band.find({ key: 'plan-band' }), 'band back').toBeDefined()
  })
}

// Ramzi's patch: drawings share one page on the desktop app, so no two may share an id or class name.
test('two drawings never share an SVG id, and every url(#…) points into its own drawing', { timeoutMs: 30000 }, async ($, on) => {
  const { clock } = rig(on, {})
  await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface: 'desktop', isInteractive: true } as never)
  const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
  await callTool({ tool: 'mcp__tasks-and-agents__plan', tool_use_id: 'p1', title: 'Make the deck', steps: steps4(2, true) })
  await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'One', subagentType: 'general-purpose' } as never)
  await $.agent.spawn({ tool_use_id: 's2', prompt: 'x', description: 'Two', subagentType: 'general-purpose' } as never)
  await clock.settle()
  const band = await $.ui.mount({ plugin: 'tasks-and-agents', surface: 'desktop', component: 'AbovePrompt', props: bandProps(60) })
  const pane = await $.ui.mount({ plugin: 'tasks-and-agents', surface: 'desktop', component: 'Pane', requestId: 'tasks-agents', props: props(60) })
  const sources = [
    String((await planSvg(band))!.props.source),
    ...(await pane.findAll({ type: 'Svg' })).map(s => String(s.props.source)).filter(src => src.includes('<defs>')),
  ]
  expect(sources.length, 'the band, the pane bar and two card bars').toBe(4)
  const seen = new Map<string, number>()
  sources.forEach((src, i) => {
    const ids = [...src.matchAll(/id="([^"]+)"/g)].map(m => m[1]!)
    expect(ids.length > 0, `drawing ${i} has ids`).toBe(true)
    for (const id of ids) {
      expect(seen.has(id), `id ${id} is only in one drawing`).toBe(false)
      seen.set(id, i)
    }
    for (const m of src.matchAll(/url\(#([^)]+)\)/g)) expect(ids, `url(#${m[1]}) is defined in drawing ${i}`).toContain(m[1]!)
    const classes = new Set([...src.matchAll(/class="([^"]+)"/g)].map(m => m[1]!))
    for (const c of classes) expect(/^hd[0-9a-z]+-/.test(c), `class ${c} is scoped`).toBe(true)
    for (const k of src.matchAll(/@keyframes ([\w-]+)/g)) expect(/^hd[0-9a-z]+-/.test(k[1]!), `keyframes ${k[1]} scoped`).toBe(true)
    expect(src.includes('overflow="hidden"'), `drawing ${i} clips to its box`).toBe(true)
  })
  const prefixes = new Set(sources.map(src => /id="(hd[0-9a-z]+-)/.exec(src)![1]))
  expect(prefixes.size, 'four different prefixes').toBe(4)
})

// Ramzi's patch: seeing the app's own list tool described is enough; no nudge before the first list.
test('in the desktop app, where the engine describes its task-list tool, nothing nudges', { timeoutMs: 30000 }, async ($, on) => {
  specs = []
  const files: Record<string, string> = {}
  const { clock } = rig(on, files)
  // The engine's own answer: the description as given.
  on('tool.describe', ($, e) => ({ description: (e as { description: string }).description }) as never)
  await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  await $.tool.describe({ tool: 'mcp__ccd_turn__update_plan', description: 'Keep the task list the app shows.' } as never)
  const callTool = $.tool.call as unknown as (input: unknown) => Promise<{ result?: unknown; context?: string[] }>
  const first = await callTool({ tool: 'Bash', tool_use_id: 'b1', command: 'ls' })
  expect(first.context ?? [], 'no nudge on a first command').toHaveLength(0)
})

// Ramzi's patch: the band above the chat animates as the pane's bar does: sweep, sparkles and the step glow.
// Ramzi's patch: the hide eye leads the band's bar row, and the bar fills the rest of the row so its %
// sits at the right edge (about 8.6 px a column, less the 26 px eye, a gap and the % margin).
test('the band draws its hide eye first and stretches the bar to the right edge', { timeoutMs: 30000 }, async ($, on) => {
  const files: Record<string, string> = {}
  const { clock } = rig(on, files)
  await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
  await callTool({ tool: 'mcp__ccd_turn__update_plan', tool_use_id: 'u1', items: [{ content: 'Draft', status: 'completed' }, { content: 'Ship', status: 'pending' }] })
  await clock.settle()
  const band = await $.ui.mount({ plugin: 'tasks-and-agents', surface: 'desktop', component: 'AbovePrompt', props: bandProps(100) })
  const svgs = (await band.findAll({ type: 'Svg' })).map(s => ({ alt: String(s.props.alt), width: Number(s.props.width) }))
  const eye = svgs.findIndex(s => s.alt === 'hide this bar from the chat')
  const bar = svgs.findIndex(s => /Tasks \d+\/\d+/.test(s.alt))
  expect(eye, 'the eye is drawn').toBeGreaterThanOrEqual(0)
  expect(eye < bar, 'the eye comes before the bar').toBe(true)
  expect(svgs[bar]!.width, 'the bar fills the row').toBe(Math.floor(100 * 8.6) - 26 - 12 - 12)
})

test('the bar above the chat sweeps, sparkles and glows, as the pane bar does', { timeoutMs: 30000 }, async ($, on) => {
  const files: Record<string, string> = {}
  const { clock } = rig(on, files)
  await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
  await callTool({ tool: 'mcp__ccd_turn__update_plan', tool_use_id: 'u1', items: [{ content: 'Draft', status: 'completed' }, { content: 'Review', status: 'in_progress' }, { content: 'Ship', status: 'pending' }] })
  await clock.settle()
  const band = await $.ui.mount({ plugin: 'tasks-and-agents', surface: 'desktop', component: 'AbovePrompt', props: bandProps() })
  const bandSrc = String((await planSvg(band))?.props.source ?? '')
  expect(bandSrc, 'band drawn').toMatch(/<svg/)
  const bandLive = bandSrc.replace(/@media[^}]*\}\}/g, '')
  expect(bandLive, 'band draws the sweep').toMatch(/-sh\{animation:/)
  expect(bandLive, 'band step glow animates').toMatch(/-lv\{animation:/)
  const pane = await $.ui.mount({ plugin: 'tasks-and-agents', surface: 'desktop', component: 'Pane', requestId: 'tasks-agents', props: props() })
  const paneSrc = (await pane.findAll({ type: 'Svg' })).map(x => String(x.props.source)).find(x => x.includes('Tasks 1/3')) ?? ''
  expect(paneSrc, 'pane bar drawn').toMatch(/<svg/)
  expect(paneSrc.replace(/@media[^}]*\}\}/g, ''), 'pane bar animates').not.toMatch(/\{animation:none\}/)
})

// Ramzi's patch: every state write redraws the whole desktop app, so no timer may write on a
// desktop-only session while a subagent works, except the 10 s clock for elapsed times.
test('no timer writes state on a desktop-only session while a subagent works', { timeoutMs: 30000 }, async ($, on) => {
  const { clock } = rig(on, {})
  const writes: string[] = []
  let clockValue: { tick: number; now: number } | undefined
  on('state.set', async (_$, e, next) => {
    const w = e as { key?: unknown; value?: unknown }
    writes.push(String(w.key))
    if (w.key === 'clock') clockValue = w.value as { tick: number; now: number }
    return next(e)
  })
  await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface: 'desktop', isInteractive: true } as never)
  const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
  await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Build the landing page', subagentType: 'general-purpose' } as never)
  await clock.settle()
  const pane = await $.ui.mount({ plugin: 'tasks-and-agents', surface: 'desktop', component: 'Pane', requestId: 'tasks-agents', props: props() })
  const band = await $.ui.mount({ plugin: 'tasks-and-agents', surface: 'desktop', component: 'AbovePrompt', props: bandProps() })
  expect(await pane.find({ text: /Build the landing page/ }), 'the card draws').toBeDefined()
  void band
  const before = clockValue
  expect(before, 'the spawn wrote the clock').toBeDefined()
  writes.length = 0

  // Under 10 s from the spawn: the 300 ms tick, the 2 s poll and the 3 s switch poll all run, and none writes.
  await clock.advance(9_000)
  expect(writes, 'no write in 9 s').toEqual([])
  expect(clockValue, 'the clock state is unchanged').toEqual(before)

  // The slow clock moves elapsed times once at 10 s, and nothing else writes.
  await clock.advance(1_500)
  expect(writes, 'one clock write at 10 s').toEqual(['clock'])
  expect(clockValue?.tick, 'the tick does not move on the desktop').toBe(before?.tick)
  expect((clockValue?.now ?? 0) > (before?.now ?? 0), 'the elapsed time moves').toBe(true)

  // A subagent event writes its card and the clock at once.
  writes.length = 0
  await callTool({ tool: 'Read', tool_use_id: 'c1', file_path: '/Users/test/vault/a.md', agentId: 'agent-a1' })
  await clock.settle()
  expect(writes, 'the event writes the cards and the clock').toEqual(['helpers', 'clock'])
  writes.length = 0
  await clock.advance(5_000)
  expect(writes, 'quiet again after the event').toEqual([])
})

// Ramzi's patch: the band above the chat draws sparkle squares and their twinkle, like the Tasks
// pane's bar and the cards.
test('the band SVG, the pane bar and a card bar all hold sparkle rects', { timeoutMs: 30000 }, async ($, on) => {
  const { clock } = rig(on, {})
  await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface: 'desktop', isInteractive: true } as never)
  const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
  await callTool({ tool: 'mcp__tasks-and-agents__plan', tool_use_id: 'p1', title: 'Make the deck', steps: steps4(3, true) })
  await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'One', subagentType: 'general-purpose' } as never)
  await callTool({ tool: 'mcp__tasks-and-agents__step', tool_use_id: 'st1', done: 3, total: 4, agentId: 'agent-a1' })
  await clock.settle()
  const sparkle = /<rect class="hd[0-9a-z]+-s[0-3]"[^>]*width="1\.6"/
  const band = await $.ui.mount({ plugin: 'tasks-and-agents', surface: 'desktop', component: 'AbovePrompt', props: bandProps(80) })
  const bandSrc = String((await planSvg(band))!.props.source)
  expect(bandSrc, 'sparkle squares above the chat').toMatch(sparkle)
  expect(bandSrc, 'the twinkle keyframes').toMatch(/@keyframes hd[0-9a-z]+-tw\{/)
  expect(bandSrc, 'the step glow animates').toMatch(/\.hd[0-9a-z]+-lv\{animation:/)
  expect(bandSrc, 'the gradient stays').toMatch(/fill="url\(#hd[0-9a-z]+-g\)"/)
  expect(bandSrc, 'the step glow class stays').toMatch(/class="hd[0-9a-z]+-lv"/)
  expect(bandSrc, 'the pill stays').toContain('Tasks 3/4')
  const pane = await $.ui.mount({ plugin: 'tasks-and-agents', surface: 'desktop', component: 'Pane', requestId: 'tasks-agents', props: props() })
  const svgs = (await pane.findAll({ type: 'Svg' })).map(s => ({ alt: String(s.props.alt), src: String(s.props.source) }))
  expect(svgs.find(s => s.alt.includes('Tasks 3/4'))?.src ?? '', 'the pane bar sparkles').toMatch(sparkle)
  expect(svgs.find(s => s.alt.startsWith('Working'))?.src ?? '', 'the card bar sparkles').toMatch(sparkle)
})

// Ramzi's patch: the mod's own tools move behind ToolSearch (isDeferred) while it is off, and its
// plan tool also once the desktop app's own task-list tool has been described.
const PLAN = 'mcp__tasks-and-agents__plan'
const STEP = 'mcp__tasks-and-agents__step'
const APP_LIST = 'mcp__ccd_turn__update_plan'

/** The engine's own answer to a describe: the description as given, nothing deferred. */
const engineDescribes = (on: On) =>
  on('tool.describe', ($, e) => ({ description: (e as { description: string }).description }) as never)

/** The isDeferred answer for each of the mod's two tools. */
async function deferred($: Parameters<NonNullable<Parameters<typeof test>[2]>>[0]) {
  const ask = async (tool: string) =>
    ((await $.tool.describe({ tool, description: 'x' } as never)) as { isDeferred?: unknown }).isDeferred
  return { plan: await ask(PLAN), step: await ask(STEP) }
}

test('tool.describe: on and no app task list, neither tool is deferred', { timeoutMs: 30000 }, async ($, on) => {
  const { clock } = rig(on, {})
  engineDescribes(on)
  await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const d = await deferred($)
  expect(d.plan, 'plan tool in front').toBeFalsy()
  expect(d.step, 'step tool in front').toBeFalsy()
})

test('tool.describe: once the app task list is described, plan is deferred and step stays in front', { timeoutMs: 30000 }, async ($, on) => {
  const invalidated: unknown[] = []
  const { clock } = rig(on, {})
  engineDescribes(on)
  on('ui.invalidate', async ($, e) => {
    invalidated.push((e as { event?: unknown }).event ?? e)
    return { value: undefined } as never
  })
  await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  // The plan tool is described first, so its schema may already be out in front.
  expect((await deferred($)).plan, 'plan in front before the app list is seen').toBeFalsy()
  const before = invalidated.length
  await $.tool.describe({ tool: APP_LIST, description: 'Keep the task list the app shows.' } as never)
  expect(invalidated.length, 'seeing the app list asks for tool.describe again').toBeGreaterThan(before)
  expect(JSON.stringify(invalidated.slice(before)), 'the invalidated event is tool.describe').toContain('tool.describe')
  const d = await deferred($)
  expect(d.plan, 'plan tool deferred').toBe(true)
  expect(d.step, 'step tool stays in front').toBeFalsy()
})

test('tool.describe: switched off, both tools are deferred; switching off or on invalidates', { timeoutMs: 30000 }, async ($, on) => {
  const files: Record<string, string> = {}
  const invalidated: string[] = []
  const { clock } = rig(on, files)
  engineDescribes(on)
  on('ui.invalidate', async ($, e) => {
    invalidated.push(JSON.stringify(e))
    return { value: undefined } as never
  })
  await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const on0 = await deferred($)
  expect(on0.plan, 'plan in front while on').toBeFalsy()
  expect(on0.step, 'step in front while on').toBeFalsy()

  const n0 = invalidated.filter(s => s.includes('tool.describe')).length
  files['*/.claude/mods/switches.json'] = JSON.stringify({ 'tasks-and-agents': false })
  await clock.advance(3_100)
  expect(invalidated.filter(s => s.includes('tool.describe')).length, 'switching off invalidates tool.describe').toBeGreaterThan(n0)
  const d = await deferred($)
  expect(d.plan, 'plan deferred while off').toBe(true)
  expect(d.step, 'step deferred while off').toBe(true)

  const n1 = invalidated.filter(s => s.includes('tool.describe')).length
  files['*/.claude/mods/switches.json'] = '{}'
  await clock.advance(3_100)
  expect(invalidated.filter(s => s.includes('tool.describe')).length, 'switching on invalidates tool.describe').toBeGreaterThan(n1)
  const back = await deferred($)
  expect(back.plan, 'plan back in front').toBeFalsy()
  expect(back.step, 'step back in front').toBeFalsy()
})

// Ramzi's patch: a claude.ai cloud session's page loads no surface module, so a Client there prints an
// error over the rows. Its container sets CLAUDE_CODE_REMOTE_ENVIRONMENT_TYPE; there the desktop draws
// no Client, and every control a click layer would take is a Button pressed by its key.
test('a cloud session draws no Client, and the arrow, the pane eye and the band eye still press', { timeoutMs: 30000 }, async ($, on) => {
  const files: Record<string, string> = {}
  const { clock } = rig(on, files)
  mock.env(on, { CLAUDE_CODE_REMOTE_ENVIRONMENT_TYPE: 'cloud_default' })
  await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface: 'desktop', isInteractive: true } as never)
  const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
  await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Build the landing page', subagentType: 'general-purpose' } as never)
  await clock.settle()
  await callTool({ tool: 'TodoWrite', tool_use_id: 't1', todos: [{ content: 'Read the brief', status: 'completed', activeForm: 'Reading' }, { content: 'Draft the page', status: 'in_progress', activeForm: 'Drafting' }], agentId: 'agent-a1' })
  await callTool({ tool: 'mcp__tasks-and-agents__plan', tool_use_id: 'p1', title: 'Make the deck', steps: steps4(1, true) })
  await clock.advance(1_000)
  const pane = await $.ui.mount({ plugin: 'tasks-and-agents', surface: 'desktop', component: 'Pane', requestId: 'tasks-agents', props: props(70) })
  const band = await $.ui.mount({ plugin: 'tasks-and-agents', surface: 'desktop', component: 'AbovePrompt', props: bandProps(80) })
  expect(await pane.findAll({ type: 'Client' }), 'the pane draws no Client').toEqual([])
  expect(await band.findAll({ type: 'Client' }), 'the band draws no Client').toEqual([])
  expect(await planSvg(band), 'the bar is still a picture').toBeDefined()

  // The card's arrow is a Button, before its bar picture.
  expect((await pane.find({ key: 'steps-agent-a1', type: 'Button' }))?.text, 'a closed arrow').toBe('▸')
  expect(await pane.find({ key: 's-agent-a1-0' }), 'closed lists no steps').toBeUndefined()
  await pane.press({ key: 'steps-agent-a1' })
  expect((await pane.find({ key: 'steps-agent-a1' }))?.text, 'open').toBe('▾')
  expect(await pane.find({ key: 's-agent-a1-0' }), 'its steps show').toBeDefined()

  // The band's eye hides the band; the pane's eye-and-chat Button brings it back. Ramzi's patch: each
  // Button says what its press does (bandWord), never a state glyph.
  expect((await band.find({ key: 'band-hide', type: 'Button' }))?.text, 'the band eye is a Hide bar Button').toBe('Hide bar')
  expect((await pane.find({ key: 'band-toggle', type: 'Button' }))?.text, 'shown: the pane eye offers to hide it').toBe('Hide from chat')
  await band.press({ key: 'band-hide' })
  expect(await band.find({ key: 'plan-band' }), 'band hidden').toBeUndefined()
  expect((await pane.find({ key: 'band-toggle', type: 'Button' }))?.text, 'hidden: the pane eye offers to show it').toBe('Show in chat')
  await pane.press({ key: 'band-toggle' })
  expect(await band.find({ key: 'plan-band' }), 'band back').toBeDefined()
  expect((await pane.find({ key: 'band-toggle', type: 'Button' }))?.text, 'shown again').toBe('Hide from chat')
  await pane.press({ key: 'band-toggle' })
  expect(await band.find({ key: 'plan-band' }), 'the pane eye hides it too').toBeUndefined()
  await pane.press({ key: 'band-toggle' })
  expect(await band.find({ key: 'plan-band' }), 'and brings it back').toBeDefined()
})

// Ramzi's patch: switches.json is read through platform.ts's readSwitches, as every mod reads it; for
// Tasks and Agents a broken file changes nothing, so a half-written file never turns it on or off.
test('a broken switches.json leaves Tasks and Agents as it was, off or on', { timeoutMs: 30000 }, async ($, on) => {
  const files: Record<string, string> = {}
  const { clock } = rig(on, files)
  engineDescribes(on)
  await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  files['*/.claude/mods/switches.json'] = JSON.stringify({ 'tasks-and-agents': false })
  await clock.advance(3_100)
  const off = await $.command.run({ command: 'tasks-agents', args: '' } as never)
  expect(String((off as { text?: string }).text), 'off').toContain('Tasks and Agents is off')
  files['*/.claude/mods/switches.json'] = '{"tasks-and-agents": fal'
  await clock.advance(3_100)
  const still = await $.command.run({ command: 'tasks-agents', args: '' } as never)
  expect(String((still as { text?: string }).text), 'a broken file keeps it off').toContain('Tasks and Agents is off')
  expect((await deferred($)).plan, 'its tools stay deferred').toBe(true)
  files['*/.claude/mods/switches.json'] = '{}'
  await clock.advance(3_100)
  const back = await $.command.run({ command: 'tasks-agents', args: '' } as never)
  expect(String((back as { text?: string }).text), 'a good file turns it on').not.toContain('Tasks and Agents is off')
})
