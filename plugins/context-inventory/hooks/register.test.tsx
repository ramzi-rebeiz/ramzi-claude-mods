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
    await clock.settle()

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
    await clock.settle()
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

  // Ramzi's patch: past 15 files Context files is a window of its own, with a scroll bar, that the
  // wheel over it moves; the pane scrolls everywhere else. No Up or Down buttons.
  test(`20 read files draw a 15-row window with a scroll bar, auto files first (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { ui } = await withFiles($, on, surface, 20)
    // CLAUDE.md, loaded at start, then the 20 read, newest first.
    expect(await fileRows(ui), 'the first 15 of 21').toEqual(['CLAUDE.md', ...notes(20, 7)])
    expect(await ui.find({ key: 'files-bar' }), 'a scroll bar').toBeDefined()
    expect(await ui.find({ key: 'files-over' }), 'a hover layer over the window').toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^Files read$/ }), 'the Files read line stays above').toBeDefined()
    if (surface === 'desktop') {
      const pic = (await ui.findAll({ type: 'Svg' })).find(s => String(s.props.alt).startsWith('Scroll bar'))
      expect(String(pic?.props.alt), 'the bar says where the window is').toBe('Scroll bar: files 1 to 15 of 21')
      expect(String(pic?.props.source), 'a rounded thumb').toMatch(/<rect[^>]*rx="2\.5"/)
    } else {
      expect((await ui.findAll({ type: 'Text', text: /^┃$/ })).length, 'a thumb in the bar').toBeGreaterThan(0)
    }
    expect(await ui.find({ text: /▴ Up|▾ Down/ }), 'no paging controls').toBeUndefined()
    expect(await ui.find({ key: 'files-down' }), 'no Down button').toBeUndefined()
  })

  // Ramzi's patch: the app sends the wheel only where the pane itself could move, so while the window
  // shows the pane has a spare row above the top and one past the end, and is held between them.
  test(`while the window shows, the pane has a spare row at each end and is held off the top one (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { ui, clock, passed } = await withFiles($, on, surface, 20, 0)
    const tree = (await ui.drawn()) as Node
    const keys = keysOf(tree)
    expect(keys[0], 'the spare row above comes first').toBe('scroll-slack-top')
    expect(keys[keys.length - 1], 'the spare row past the end comes last').toBe('scroll-slack')
    expect(tree.props?.minHeight, 'two rows taller than the body').toBe(22)
    // The hold's own $.ui.scroll has no implementation under test (File Tree's neither); the move the
    // engine raises for it, a plugin's, lands on the row under the spare one whatever it resolved to.
    await clock.settle()
    await $.ui.scroll({ ...wheel(0), offset: 0, origin: { kind: 'plugin', name: 'context-inventory' }, pointer: undefined })
    expect(passed, 'the hold lands under the spare row').toEqual([{ by: 0, offset: 1, origin: 'plugin' }])
    // Held, the wheel over the window arrives both ways and is the window's.
    await ui.pointer({ type: 'enter', x: 3, y: 2, in: 'files-over' })
    await clock.settle()
    expect(await $.ui.scroll({ ...wheel(-1), offset: 0 }), 'up from the held pane').toEqual({})
    expect(await $.ui.scroll({ ...wheel(1), offset: 2 }), 'down from the held pane').toEqual({})
    await clock.settle()
    expect((await fileRows(ui))[0], 'the window moved down three rows (up was clamped at the top)').toBe('note18.md')
    expect(passed.length, 'the pane itself never moved').toBe(1)
  })

  test(`a wheel over the files window moves it three rows a tick, both ways, clamped, and keeps the pane (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { ui, clock, passed } = await withFiles($, on, surface, 20)
    await ui.pointer({ type: 'enter', x: 3, y: 2, in: 'files-over' })
    await clock.settle()
    expect(await $.ui.scroll(wheel(1)), 'the plugin took it').toEqual({})
    await clock.settle()
    expect((await fileRows(ui))[0], 'down three rows').toBe('note18.md')
    expect(await $.ui.scroll(wheel(-1)), 'and up').toEqual({})
    await clock.settle()
    expect((await fileRows(ui))[0], 'back up three rows').toBe('CLAUDE.md')
    await $.ui.scroll(wheel(-1))
    await clock.settle()
    expect((await fileRows(ui))[0], 'stops at the top').toBe('CLAUDE.md')
    await $.ui.scroll(wheel(1))
    await $.ui.scroll(wheel(1))
    await $.ui.scroll(wheel(1))
    await clock.settle()
    expect(await fileRows(ui), 'stops at the end').toEqual(notes(15, 1))
    if (surface === 'desktop') {
      const pic = (await ui.findAll({ type: 'Svg' })).find(s => String(s.props.alt).startsWith('Scroll bar'))
      expect(String(pic?.props.alt), 'the bar follows').toBe('Scroll bar: files 7 to 21 of 21')
    }
    expect(passed, 'the pane never moved').toEqual([])
  })

  test(`a wheel or key off the files window scrolls the pane, never onto a spare row (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { ui, clock, passed } = await withFiles($, on, surface, 20)
    await $.ui.scroll(wheel(2))
    expect(passed.map(p => p.by), 'never over it: passed on').toEqual([2])
    await ui.pointer({ type: 'enter', x: 3, y: 2, in: 'files-over' })
    await ui.pointer({ type: 'leave', x: 3, y: 2, in: 'files-over' })
    await clock.settle()
    await $.ui.scroll({ ...wheel(-1), offset: 0 })
    await $.ui.scroll({ ...wheel(1), offset: 40 })
    await $.ui.scroll({ ...wheel(3), pointer: undefined })
    expect(passed.map(p => p.offset), 'left it: passed on, kept off the spare rows at 0 and 40').toEqual([2, 1, 39, 3])
    expect((await fileRows(ui))[0], 'the window stayed').toBe('CLAUDE.md')
  })

  test(`a press on the scroll bar's track moves the window there, and a drag moves it with the pointer (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { ui, clock, passed } = await withFiles($, on, surface, 20)
    await ui.resize({ columns: 44, rows: 15, in: 'files-over' })
    await clock.settle()
    const bar = 43
    // A press on the rows is no bar press.
    await ui.pointer({ type: 'down', x: 3, y: 14, button: 'left', in: 'files-over' })
    await ui.pointer({ type: 'up', x: 3, y: 14, button: 'left', in: 'files-over' })
    await clock.settle()
    expect((await fileRows(ui))[0], 'a press on the rows leaves the window').toBe('CLAUDE.md')
    // Down on the track below the thumb: the thumb centres there, at the end.
    await ui.pointer({ type: 'down', x: bar, y: 14, button: 'left', in: 'files-over' })
    await clock.settle()
    expect(await fileRows(ui), 'the track press pages to the end').toEqual(notes(15, 1))
    // Dragged to the top, then let go halfway.
    await ui.pointer({ type: 'move', x: bar, y: 0, button: 'left', in: 'files-over' })
    await clock.settle()
    expect((await fileRows(ui))[0], 'dragged to the top').toBe('CLAUDE.md')
    await ui.pointer({ type: 'up', x: bar, y: 7, button: 'left', in: 'files-over' })
    await clock.settle()
    expect((await fileRows(ui))[0], 'let go halfway').toBe('note18.md')
    // Down on the thumb itself: it holds that spot, so nothing jumps; a drag down moves to the end.
    await ui.pointer({ type: 'down', x: bar, y: 7, button: 'left', in: 'files-over' })
    await clock.settle()
    expect((await fileRows(ui))[0], 'a press on the thumb does not jump').toBe('note18.md')
    await ui.pointer({ type: 'move', x: bar, y: 30, button: 'left', in: 'files-over' })
    await ui.pointer({ type: 'up', x: bar, y: 30, button: 'left', in: 'files-over' })
    await clock.settle()
    expect(await fileRows(ui), 'dragged past the bottom, stops at the end').toEqual(notes(15, 1))
    if (surface === 'desktop') {
      const pic = (await ui.findAll({ type: 'Svg' })).find(s => String(s.props.alt).startsWith('Scroll bar'))
      expect(String(pic?.props.alt), 'the bar follows').toBe('Scroll bar: files 7 to 21 of 21')
    }
    expect(passed, 'the pane never moved').toEqual([])
  })

  test(`15 files or fewer are drawn whole, with no window, no bar and no spare rows (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { ui, clock, passed } = await withFiles($, on, surface, 14, 0)
    expect(await fileRows(ui), 'all 15').toEqual(['CLAUDE.md', ...notes(14, 1)])
    expect(await ui.find({ key: 'files-bar' }), 'no scroll bar').toBeUndefined()
    expect(await ui.find({ key: 'files-over' }), 'no window').toBeUndefined()
    expect(await ui.find({ key: 'scroll-slack-top' }), 'no spare row').toBeUndefined()
    await clock.settle()
    await $.ui.scroll({ ...wheel(1), offset: 0 })
    expect(passed, 'no hold, and the wheel passes on as asked').toEqual([{ by: 1, offset: 0, origin: 'person' }])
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
const wheel = (by: number) =>
  ({ component: 'Pane', requestId: 'context-inventory', by, offset: Math.max(0, by), bodyRows: 20, contentRows: 60, origin: { kind: 'person' }, pointer: { row: 12, column: 6 } }) as const

/**
 * A chat that read `count` files, its pane mounted at `offset` (held, 1, unless a test says); `passed`
 * hears every move the plugin passes on.
 */
async function withFiles($: Parameters<NonNullable<Parameters<typeof test>[2]>>[0], on: On, surface: 'desktop' | 'terminal', count: number, offset = 1) {
  const clock = setup(on, {}, [], [])
  const passed: { by: number; offset: number; origin: string }[] = []
  on('ui.scroll', async (_$, e) => (passed.push({ by: e.by, offset: e.offset, origin: e.origin.kind }), {}) as never)
  await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
  await clock.settle()
  const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
  for (let i = 1; i <= count; i += 1) await call({ tool: 'Read', tool_use_id: `r${i}`, file_path: `/Users/test/x/note${i}.md` })
  await clock.settle()
  const props = { ...(paneProps as object), scroll: { offset, bodyRows: 20 } } as never
  const ui = await $.ui.mount({ plugin: 'context-inventory', surface, component: 'Pane', requestId: 'context-inventory', props })
  return { ui, clock, passed }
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
