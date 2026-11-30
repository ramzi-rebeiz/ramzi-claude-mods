import { expect, mock, test } from 'claude-code/testing'

type On = Parameters<NonNullable<Parameters<typeof test>[2]>>[1]

const MEMORY = [
  { path: '/Users/test/vault/CLAUDE.md', type: 'Project', tokens: 500 },
  { path: '/Users/test/dev/browser-harness/SKILL.md', type: 'User', tokens: 300 },
]

/**
 * The fake disk's key for a path. The mod finds the home folder as the part of its own folder before
 * /.claude/ (the whole folder when run from anywhere else), so everything under home/.claude/ is keyed
 * as ~/.claude/... and the tests pass wherever the package sits.
 */
const disk = (p: string) => {
  const at = p.indexOf('/.claude/')
  return at === -1 ? p : `~${p.slice(at)}`
}

/** Mocks every $ call the mod makes. `files` is the fake disk. */
// Ramzi's patch: up is the engine's record of open panes, which a test empties as the tab's ✕ does.
function setup(on: On, files: Record<string, string>, opened: string[], runs: string[][], up = new Set<string>()) {
  on('session.start', async ($, e) => ({ cwd: e.cwd }) as never)
  on('command.register', async () => ({ value: undefined }) as never)
  on('command.list', async () => ({ value: [] }) as never)
  const clock = mock.clock(on, { now: 1_000_000 })
  on('session.id', async () => ({ value: 'sid' }) as never)
  on('session.cwd', async () => ({ value: '/Users/test/vault' }) as never)
  on('session.messages', async () => ({ value: [] }) as never)
  on('session.usage', async () =>
    ({
      value: {
        context: {
          tokens: 1000,
          window: 1_000_000,
          breakdown: {
            memoryFiles: MEMORY,
            skills: { totalSkills: 1, includedSkills: 1, tokens: 10, skillFrontmatter: [{ name: 'video-prep', source: 'userSettings', tokens: 10 }] },
          },
        },
      },
    }) as never,
  )
  on('fs.exists', async ($, e) => ({ value: disk((e as { path: string }).path) in files }) as never)
  on('fs.read', async ($, e) => ({ value: files[disk((e as { path: string }).path)] ?? '' }) as never)
  on('fs.write', async ($, e) => {
    const { path, text } = e as { path: string; text: string }
    files[disk(path)] = text
    return { value: undefined } as never
  })
  on('process.run', async ($, e) => {
    const argv = [...(e as { argv: readonly string[] }).argv]
    runs.push(argv)
    if (argv[0] === 'rm') delete files[disk(argv[2]!)]
    return { value: { exitCode: 0, stdout: '', stderr: '' } } as never
  })
  on('ui.invalidate', async () => ({ value: undefined }) as never)
  on('ui.open', async ($, e) => {
    opened.push((e as { id: string }).id)
    up.add((e as { id: string }).id)
    return { value: { id: (e as { id: string }).id } } as never
  })
  on('ui.close', async ($, e) => {
    opened.push(`closed:${(e as { id: string }).id}`)
    up.delete((e as { id: string }).id)
    return { value: undefined } as never
  })
  on('ui.panes', async () => ({ value: [...up].map(id => ({ id, title: id, isShown: true, isFocused: false, isPlaced: true })) }) as never)
  on('ui.toast', async () => ({ value: undefined }) as never)
  on('tool.call', async () => ({ result: 'ok' }) as never)
  return clock
}

const paneProps = { title: 'Context', isFocused: false, bodyColumns: 48, placement: 'dock' } as never

for (const surface of ['desktop', 'terminal'] as const) {
  test(`lists connectors, files and skills in the pane (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const opened: string[] = []
    const clock = setup(on, {}, opened, [])
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    // The pane opens PANE_START_DELAY_MS after the start, behind the Mods pane.
    await clock.advance(1000)

    // A loose signature: the full tool-input union is too heavy for tsc here.
    const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
    await call({ tool: 'mcp__00000000-0000-0000-0000-00000000000a__search_threads', tool_use_id: 't1', query: 'offer' })
    await call({ tool: 'mcp__00000000-0000-0000-0000-00000000000a__search_threads', tool_use_id: 't2', query: 'offer 2' })
    await call({ tool: 'mcp__00000000-0000-0000-0000-00000000000b__fireflies_get_transcript', tool_use_id: 't3', transcriptId: 'x' })
    await call({ tool: 'Read', tool_use_id: 't4', file_path: '/Users/test/x/offer.md' })
    await call({ tool: 'Skill', tool_use_id: 't5', skill: 'video-prep' })
    await clock.settle()

    // Ramzi's patch: the pane opens at a session's start while the mod is on.
    expect(opened, 'the pane opened at start').toContain('context-inventory')

    const ui = await $.ui.mount({ plugin: 'context-inventory', surface, component: 'Pane', requestId: 'context-inventory', props: paneProps })
    for (const text of ['Gmail', 'Fireflies', 'offer.md', 'video-prep', 'CLAUDE.md', 'auto', 'browser-harness', 'always loaded']) {
      expect(await ui.find({ text: new RegExp(text) }), `${text} shows`).toBeDefined()
    }
    expect(await ui.find({ text: /SKILL\.md/ }), 'a SKILL.md is not a context file').toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /None used yet/ }), 'no empty box').toBeUndefined()
    expect(await ui.find({ text: /Slack/ }), 'an unused connector does not show').toBeUndefined()
    if (surface === 'desktop') {
      const logos = await ui.findAll({ type: 'Svg' })
      expect(logos.length, 'one logo per connector').toBe(2)
      expect(String(logos.find(l => String(l.props.alt).startsWith('Gmail'))?.props.alt), 'Gmail badge').toContain('2 calls')
      expect(String(logos.find(l => String(l.props.alt).startsWith('Fireflies'))?.props.source), 'a real logo').toContain('<svg')
    } else {
      expect(await ui.find({ type: 'Text', text: /^2 calls$/ }), 'Gmail has two calls').toBeDefined()
      expect(await ui.find({ type: 'Text', text: /^1 call$/ }), 'Fireflies has one call').toBeDefined()
    }
  })

  test(`a gws Bash call is a CLI connector; a SKILL.md read is a skill (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const clock = setup(on, {}, [], [])
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
    await call({ tool: 'Bash', tool_use_id: 'b1', command: `cd ~; gws gmail users messages list --params '{"userId":"me","q":"from:sam"}'` })
    await call({ tool: 'Bash', tool_use_id: 'b2', command: `cd ~ && gws calendar events list --params '{"calendarId":"primary"}'` })
    await call({ tool: 'Bash', tool_use_id: 'b3', command: 'echo gwsx; ls ~/gws' })
    await call({ tool: 'Read', tool_use_id: 'r1', file_path: '/Users/test/.claude/skills/foo/SKILL.md' })
    await clock.settle()

    const ui = await $.ui.mount({ plugin: 'context-inventory', surface, component: 'Pane', requestId: 'context-inventory', props: paneProps })
    expect(await ui.find({ text: /Gmail/ }), 'gws gmail is Gmail').toBeDefined()
    expect(await ui.find({ text: /Google Calendar/ }), 'gws calendar is Google Calendar').toBeDefined()
    expect(await ui.find({ text: /via CLI/ }), 'tagged via CLI').toBeDefined()
    expect(await ui.find({ text: /Google Workspace/ }), 'gwsx is not gws').toBeUndefined()
    expect(await ui.find({ text: /^\/?foo$|foo/ }), 'the skill is named for its folder').toBeDefined()
    expect(await ui.find({ text: /SKILL\.md/ }), 'not a context file').toBeUndefined()
  })

  test(`pressing a connector shows its calls; pressing again hides them (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const clock = setup(on, {}, [], [])
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
    await call({ tool: 'mcp__00000000-0000-0000-0000-00000000000a__search_threads', tool_use_id: 't1', query: 'offer from Sam' })
    await call({ tool: 'mcp__00000000-0000-0000-0000-00000000000b__fireflies_get_transcript', tool_use_id: 't2', transcriptId: '01M46QSH' })
    await clock.settle()

    const ui = await $.ui.mount({ plugin: 'context-inventory', surface, component: 'Pane', requestId: 'context-inventory', props: paneProps })
    expect(await ui.find({ text: /search threads/ }), 'closed at first').toBeUndefined()
    await ui.press({ key: 'c:gmail' })
    expect(await ui.find({ text: /search threads/ }), 'the call shows').toBeDefined()
    expect(await ui.find({ text: /offer from Sam/ }), 'its query shows').toBeDefined()
    expect(await ui.find({ text: /get transcript/ }), 'only one list open').toBeUndefined()

    await ui.press({ key: 'c:fireflies' })
    expect(await ui.find({ text: /get transcript/ }), 'Fireflies list open').toBeDefined()
    expect(await ui.find({ text: /search threads/ }), 'Gmail list closed').toBeUndefined()

    await ui.press({ key: 'c:fireflies' })
    expect(await ui.find({ text: /get transcript/ }), 'second press closes it').toBeUndefined()
  })

  test(`switched off in switches.json, the pane draws nothing of its own (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = { '~/.claude/mods/switches.json': JSON.stringify({ 'context-inventory': false }) }
    const opened: string[] = []
    const runs: string[][] = []
    const clock = setup(on, files, opened, runs)
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
    await call({ tool: 'mcp__00000000-0000-0000-0000-00000000000a__search_threads', tool_use_id: 't1', query: 'offer' })
    await clock.settle()

    expect(opened, 'no pane pops open while off').not.toContain('context-inventory')
    const ran = (await $.command.run({ command: 'context-inventory', args: '' } as never)) as { text?: string }
    expect(ran.text ?? '', 'the command says it is off').toContain('Context Inventory is off')

    const ui = await $.ui.mount({ plugin: 'context-inventory', surface, component: 'Pane', requestId: 'context-inventory', props: paneProps })
    expect(await ui.find({ text: /Connectors|Gmail|Skills/ }), 'nothing of its own').toBeUndefined()
    expect(await ui.find({ text: /Turned off/ }), 'one off line').toBeDefined()

    // Turned back on, an open request from /mods opens the pane and is removed.
    files['~/.claude/mods/switches.json'] = '{}'
    files['~/.claude/mods/.open-context-inventory-sid'] = ''
    await clock.advance(3500)
    expect(opened, 'the open request opened the pane').toContain('context-inventory')
    expect(runs.some(r => r[0] === 'rm'), 'the request file was removed').toBe(true)
  })
}

for (const surface of ['desktop', 'terminal'] as const) {
  test(`switches.json turning false closes an open pane within the poll and drops its marker (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const opened: string[] = []
    const clock = setup(on, files, opened, [])
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()

    // The switchboard's eye opens the pane.
    files['~/.claude/mods/.open-context-inventory-sid'] = ''
    await clock.advance(3500)
    expect(opened, 'pane opened').toContain('context-inventory')
    const marker = () => Object.keys(files).filter(k => k.includes('.shown-context-inventory'))
    expect(marker(), 'open marker written').not.toHaveLength(0)

    files['~/.claude/mods/switches.json'] = JSON.stringify({ 'context-inventory': false })
    await clock.advance(3500)
    expect(opened, 'pane closed once switched off').toContain('closed:context-inventory')
    expect(marker(), 'open marker dropped').toHaveLength(0)
  })
}

for (const surface of ['desktop', 'terminal'] as const) {
  test(`connectors are named from the server name or the tool names, never a raw id (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const clock = setup(on, {}, [], [])
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
    // Made-up ids: on a real account each claude.ai connector has its own random id.
    const kit = 'mcp__00000000-0000-0000-0000-0000000000c1__'
    await call({ tool: `${kit}list_landing_pages`, tool_use_id: 'k1' })
    // list_posts alone could be Kit or Circle; this server already showed it is Kit.
    await call({ tool: `${kit}list_posts`, tool_use_id: 'k2' })
    await call({ tool: 'mcp__00000000-0000-0000-0000-0000000000c2__list_spaces', tool_use_id: 'c1' })
    await call({ tool: 'mcp__00000000-0000-0000-0000-0000000000c3__call-actor', tool_use_id: 'a1', actor: 'demo/scraper' })
    await call({ tool: 'mcp__00000000-0000-0000-0000-0000000000c4__notion-search', tool_use_id: 'n1', query: 'roadmap' })
    await call({ tool: 'mcp__plugin_demo_fireflies__fireflies_search', tool_use_id: 'f1', query: 'kickoff' })
    await call({ tool: 'mcp__claude_ai_Slack__slack_search_public', tool_use_id: 's1', query: 'launch' })
    await call({ tool: 'mcp__00000000-0000-0000-0000-0000000000c5__do_something_new', tool_use_id: 'x1' })
    await clock.settle()

    const ui = await $.ui.mount({ plugin: 'context-inventory', surface, component: 'Pane', requestId: 'context-inventory', props: paneProps })
    for (const key of ['kit', 'circle', 'apify', 'notion', 'fireflies', 'slack', 'connector']) {
      expect(await ui.find({ key: `c:${key}` }), `${key} row`).toBeDefined()
    }
    expect(await ui.find({ text: /00000000|c5\b/ }), 'no raw server id').toBeUndefined()
    await ui.press({ key: 'c:kit' })
    expect(await ui.find({ text: /list landing pages/ }), 'Kit call').toBeDefined()
    expect(await ui.find({ text: /list posts/ }), 'the ambiguous call joined Kit').toBeDefined()
  })
}

for (const surface of ['desktop', 'terminal'] as const) {
  for (const isOn of [true, false]) {
    test(`the pane ${isOn ? 'opens' : 'stays shut'} at session start while the mod is ${isOn ? 'on' : 'off'} (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
      const files: Record<string, string> = isOn ? {} : { '~/.claude/mods/switches.json': JSON.stringify({ 'context-inventory': false }) }
      const opened: string[] = []
      const clock = setup(on, files, opened, [])
      await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
      await clock.advance(3500)
      expect(opened.filter(x => x === 'context-inventory').length).toBe(isOn ? 1 : 0)
    })
  }
}

const SW = '~/.claude/mods/switches.json'
const MARK = '~/.claude/mods/.shown-context-inventory-sid'
const ASK = (kind: 'open' | 'close') => `~/.claude/mods/.${kind}-context-inventory-sid`

for (const surface of ['desktop', 'terminal'] as const) {
  // Ramzi's patch: these two tests said Hide wrote the global "context-inventory:hidden" flag and that
  // the flag kept the pane from opening. The pane now opens and closes in one chat, and keeps the
  // marker the switchboard's eye reads.
  test(`no Hide button: the pane opens with its command and writes its marker (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const opened: string[] = []
    const up = new Set<string>()
    const clock = setup(on, files, opened, [], up)
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    // The pane opens PANE_START_DELAY_MS after the start, behind the Mods pane.
    await clock.advance(1000)
    expect(MARK in files, 'open at start, marked').toBe(true)
    // The tab's ✕, then the next poll.
    up.delete('context-inventory')
    await clock.advance(3500)
    expect(MARK in files, 'no marker while closed').toBe(false)
    await $.command.run({ command: 'context-inventory', args: '' } as never)
    expect(MARK in files, 'the marker says open').toBe(true)
    const ui = await $.ui.mount({ plugin: 'context-inventory', surface, component: 'Pane', requestId: 'context-inventory', props: paneProps })
    // Ramzi's patch: no Hide button; the tab's ✕ closes the pane (the next test covers it).
    expect(await ui.find({ key: 'hide' }), 'no Hide button').toBeUndefined()
    expect(SW in files, 'no flag written').toBe(false)
  })

  test(`it opens at start; the switchboard's requests close and open it, and ✕ drops the marker (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    // A hidden flag from before, which nothing reads any more, and a request left from before the start.
    const files: Record<string, string> = { [SW]: JSON.stringify({ 'context-inventory:hidden': true }), [ASK('open')]: '' }
    const opened: string[] = []
    const up = new Set<string>()
    const clock = setup(on, files, opened, [], up)
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
    await call({ tool: 'mcp__00000000-0000-0000-0000-00000000000a__search_threads', tool_use_id: 't1', query: 'offer' })
    await clock.advance(3500)
    const opens = () => opened.filter(x => x === 'context-inventory').length
    expect(opens(), 'opened once, at start; a request from before the start opens nothing more').toBe(1)
    expect(ASK('open') in files, 'and is dropped').toBe(false)
    expect(MARK in files, 'the marker says open').toBe(true)

    files[ASK('close')] = ''
    await clock.advance(3500)
    expect(opened, 'a close request closes it').toContain('closed:context-inventory')
    expect(MARK in files, 'and drops the marker').toBe(false)
    expect(ASK('close') in files, 'the request is used up').toBe(false)

    files[ASK('open')] = ''
    await clock.advance(3500)
    expect(opens(), 'an open request opens the pane').toBe(2)
    expect(MARK in files, 'and writes the marker').toBe(true)
    expect(ASK('open') in files, 'the request is used up').toBe(false)

    await $.command.run({ command: 'context-inventory', args: '' } as never)
    expect(MARK in files, 'open again').toBe(true)
    // The tab's ✕: the engine drops the pane (a test cannot raise ui.close, whose hook drops the
    // marker at once); the next poll reads the engine's record.
    up.delete('context-inventory')
    await clock.advance(3500)
    expect(MARK in files, 'the ✕ drops the marker').toBe(false)
  })
}

for (const surface of ['desktop', 'terminal'] as const) {
  test(`a section header arrow closes and opens it (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const clock = setup(on, {}, [], [])
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
    await call({ tool: 'Read', tool_use_id: 'r1', file_path: '/Users/test/x/offer.md' })
    await call({ tool: 'Skill', tool_use_id: 's1', skill: 'video-prep' })
    await clock.settle()

    const ui = await $.ui.mount({ plugin: 'context-inventory', surface, component: 'Pane', requestId: 'context-inventory', props: paneProps })
    for (const id of ['connectors', 'files', 'skills']) {
      expect((await ui.find({ key: `sec-${id}` }))?.text ?? '', `${id} open by default`).toMatch(/^▾ /)
    }
    expect(await ui.find({ text: /offer\.md/ }), 'file listed').toBeDefined()

    await ui.press({ key: 'sec-files' })
    expect((await ui.find({ key: 'sec-files' }))?.text ?? '', 'arrow turns').toMatch(/^▸ Context files/)
    expect(await ui.find({ text: /offer\.md/ }), 'files hidden').toBeUndefined()
    expect(await ui.find({ text: /video-prep/ }), 'other sections stay open').toBeDefined()

    await ui.press({ key: 'sec-files' })
    expect(await ui.find({ text: /offer\.md/ }), 'open again').toBeDefined()
  })

  // Ramzi's patch: past 15 files Context files show 15 rows at a time, paged by Up and Down (10 in
  // 0.6.2), auto-loaded files first; nothing in the pane scrolls by itself.
  test(`context files show 15 rows at a time with Up and Down, auto files first (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { ui } = await withFiles($, on, surface, 20)
    // CLAUDE.md, loaded at start, then the 20 read, newest first: 21 in all, 15 shown.
    expect(await fileRows(ui), 'the first 15 of 21').toEqual(['CLAUDE.md', ...notes(20, 7)])
    expect(await ui.find({ type: 'Text', text: /^Files read$/ }), 'the Files read line stays above').toBeDefined()
    expect(await ui.find({ text: /^1 to 15 of 21$/ }), 'where the window is').toBeDefined()
    expect(await ui.find({ key: 'files-up' }), 'no Up at the top').toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /^▴ Up$/ }), 'a dimmed Up instead').toBeDefined()

    await ui.press({ key: 'files-down' })
    expect(await ui.find({ text: /^6 to 20 of 21$/ }), 'down five').toBeDefined()
    expect(await fileRows(ui), 'the rows moved').toEqual(notes(16, 2))

    await ui.press({ key: 'files-down' })
    expect(await ui.find({ text: /^7 to 21 of 21$/ }), 'clamped at the end').toBeDefined()
    expect(await fileRows(ui), 'the oldest in view').toEqual(notes(15, 1))
    expect(await ui.find({ key: 'files-down' }), 'no Down at the end').toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /^▾ Down$/ }), 'a dimmed Down instead').toBeDefined()

    await ui.press({ key: 'files-up' })
    expect(await ui.find({ text: /^2 to 16 of 21$/ }), 'up five').toBeDefined()
    await ui.press({ key: 'files-up' })
    expect(await ui.find({ text: /^1 to 15 of 21$/ }), 'back at the top').toBeDefined()
    expect(await fileRows(ui), 'auto file first again').toEqual(['CLAUDE.md', ...notes(20, 7)])
  })

  test(`15 files or fewer are drawn whole, with no Up or Down (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { ui } = await withFiles($, on, surface, 14)
    expect(await fileRows(ui), 'all 15').toEqual(['CLAUDE.md', ...notes(14, 1)])
    expect(await ui.find({ key: 'fnav' }), 'no nav row').toBeUndefined()
    expect(await ui.find({ text: /▴ Up|▾ Down/ }), 'no paging controls').toBeUndefined()
  })

  // Ramzi's patch: a pane has one scroll, the app's, so the pane is exactly as tall as its sections:
  // no spare rows, no minimum height, no scroll bar or hover layer of its own.
  test(`the pane's root holds only its sections, with no spare rows (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { ui } = await withFiles($, on, surface, 20)
    const tree = (await ui.drawn()) as Node
    expect(keysOf(tree), 'the three sections and nothing above or below').toEqual(['connectors', 'files', 'skills'])
    expect(tree.props?.minHeight, 'no minimum height').toBeUndefined()
    expect(tree.props?.height, 'no fixed height').toBeUndefined()
    expect(await ui.find({ key: 'files-bar' }), 'no drawn scroll bar').toBeUndefined()
    expect(await ui.find({ key: 'files-over' }), 'no hover layer').toBeUndefined()
    expect((await ui.findAll({ type: 'Svg' })).some(s => String(s.props.alt).startsWith('Scroll bar')), 'no scroll bar picture').toBe(false)
  })
}

type Node = { type?: unknown; props?: Record<string, unknown>; children?: unknown }
/** The file rows drawn, by name, top to bottom. */
async function fileRows(ui: { drawn: () => Promise<unknown> }): Promise<string[]> {
  const out: string[] = []
  const walk = (n: unknown) => {
    if (!n || typeof n !== 'object') return
    const key = (n as Node).props?.key
    if (typeof key === 'string' && key.startsWith('f:')) out.push(key.slice(key.lastIndexOf('/') + 1))
    for (const c of [(n as Node).children ?? []].flat()) walk(c)
  }
  walk(await ui.drawn())
  return out
}
/** The keys of the pane's own children, top to bottom. */
const keysOf = (tree: Node) => [tree.children ?? []].flat().map(c => String((c as Node)?.props?.key ?? ''))
/** note<from>.md down to note<to>.md. */
const notes = (from: number, to: number) => Array.from({ length: from - to + 1 }, (_, i) => `note${from - i}.md`)

/** A chat that read `count` files, its pane mounted at the top of a 20-row body. */
async function withFiles($: Parameters<NonNullable<Parameters<typeof test>[2]>>[0], on: On, surface: 'desktop' | 'terminal', count: number) {
  const clock = setup(on, {}, [], [])
  await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
  await clock.settle()
  const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
  for (let i = 1; i <= count; i += 1) await call({ tool: 'Read', tool_use_id: `r${i}`, file_path: `/Users/test/x/note${i}.md` })
  await clock.settle()
  const props = { ...(paneProps as object), scroll: { offset: 0, bodyRows: 20 } } as never
  const ui = await $.ui.mount({ plugin: 'context-inventory', surface, component: 'Pane', requestId: 'context-inventory', props })
  return { ui, clock }
}

// Ramzi's patch: the To-do section moved to tasks-and-agents' Tasks pane; plan calls draw nothing here.
for (const surface of ['desktop', 'terminal'] as const) {
  test(`plan calls add no To-do section and no connector; context files count the files read (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const clock = setup(on, {}, [], [])
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
    await call({ tool: 'mcp__tasks-and-agents__plan', tool_use_id: 'p1', title: 'Make the deck', steps: [{ text: 'Read the brief', status: 'in_progress' }] })
    await call({ tool: 'mcp__ccd_turn__update_plan', tool_use_id: 'u1', items: [{ content: 'Write the code', status: 'pending' }] })
    await call({ tool: 'TodoWrite', tool_use_id: 'w1', todos: [{ content: 'Run the checks', status: 'pending', activeForm: 'Running the checks' }] })
    await clock.settle()
    await call({ tool: 'Read', tool_use_id: 'r1', file_path: '/Users/test/x/offer.md' })
    await clock.settle()

    const ui = await $.ui.mount({ plugin: 'context-inventory', surface, component: 'Pane', requestId: 'context-inventory', props: paneProps })
    expect(await ui.find({ key: 'sec-todo' }), 'no To-do section').toBeUndefined()
    expect(await ui.find({ text: /To-do|No to-do list/ }), 'no To-do text').toBeUndefined()
    expect(await ui.find({ text: /Read the brief|Write the code|Run the checks|Make the deck/ }), 'no plan steps').toBeUndefined()
    expect(await ui.find({ text: /Tasks And Agents|tasks-and-agents/i }), 'the plan tool is not a connector').toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /^Files read$/ }), 'Files read line').toBeDefined()
  })
}

// Ramzi's patch: a claude.ai cloud session's page loads no surface module, so a Client there prints an
// error over the rows. Its container sets CLAUDE_CODE_REMOTE_ENVIRONMENT_TYPE. The pane draws no Client
// anywhere, so there it still draws its logos, and each control is a Button that presses.
test('a cloud session draws no Client, and the connector, section and page Buttons press', { timeoutMs: 30000 }, async ($, on) => {
  const clock = setup(on, {}, [], [])
  mock.env(on, { CLAUDE_CODE_REMOTE_ENVIRONMENT_TYPE: 'cloud_default' })
  await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
  await call({ tool: 'mcp__00000000-0000-0000-0000-00000000000a__search_threads', tool_use_id: 't1', query: 'offer' })
  for (let i = 1; i <= 20; i += 1) await call({ tool: 'Read', tool_use_id: `r${i}`, file_path: `/Users/test/x/note${i}.md` })
  await clock.settle()
  const ui = await $.ui.mount({ plugin: 'context-inventory', surface: 'desktop', component: 'Pane', requestId: 'context-inventory', props: { ...(paneProps as object), scroll: { offset: 0, bodyRows: 20 } } as never })
  expect(await ui.findAll({ type: 'Client' }), 'no Client').toEqual([])
  expect(String((await ui.findAll({ type: 'Svg' }))[0]?.props.alt), 'the logo is still drawn').toContain('Gmail')
  const gmail = ((await ui.findAll({ type: 'Button' })) as { props: { key?: string } }[]).map(b => String(b.props.key)).find(k => k.startsWith('c:'))
  expect(gmail, 'the connector is a Button').toBeDefined()
  expect(await ui.find({ key: `calls:${gmail?.slice(2)}` }), 'its calls start folded').toBeUndefined()
  await ui.press({ key: gmail! })
  expect(await ui.find({ key: `calls:${gmail?.slice(2)}` }), 'a press lists its calls').toBeDefined()
  expect(await ui.find({ text: /note20\.md/ }), 'the newest file on the first page').toBeDefined()
  await ui.press({ key: 'files-down' })
  expect(await ui.find({ text: /note20\.md/ }), 'Down turns the page').toBeUndefined()
})
