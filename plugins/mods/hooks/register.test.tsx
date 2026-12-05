import { expect, mock, test } from 'claude-code/testing'
import { FRONT_POLL_MS, FRONT_WATCH_MS } from './platform'

const props = { title: 'Mods', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} } as never

// Ramzi's patch: on the desktop app the switch and the eye are drawn, and a Client layer over
// each takes the click; the terminal keeps its buttons.
type View = { press: (q: { key: string }) => Promise<unknown>; post: (data: { press: true }, scope?: { in?: string }) => Promise<void> }
// A cloud session ('cloud', the desktop surface with CLAUDE_CODE_REMOTE_ENVIRONMENT_TYPE set) has no
// Client, so there the switch and the eye are Buttons, pressed as the terminal's are.
const CLOUD = { CLAUDE_CODE_REMOTE_ENVIRONMENT_TYPE: 'cloud_default' }
async function hit(v: View, surface: string, key: string) {
  if (surface === 'desktop') await v.post({ press: true }, { in: key })
  else await v.press({ key })
}

// Ramzi's patch: a drawn control's plain look in place (moved out of the site under the
// pointer), its grey look out of the site (moved in under the pointer), its room, then its click layer.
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
function expectTwoLooks(box: Node | undefined, grey: RegExp) {
  const kids = (box?.children ?? []).filter(isNode)
  const source = (n: Node | undefined) => String(nodeOf(n, k => k.type === 'Svg')?.props?.source ?? '')
  expect(kids.map(k => k.type), 'plain, grey, room, click layer').toEqual(['Box', 'Box', 'Svg', 'Box'])
  const [plain, lit] = kids
  expect([plain?.props?.top, plain?.props?.bottom, plain?.hover], 'the plain look in place, away under the pointer').toEqual([0, 0, { top: -999, bottom: 999 }])
  expect([lit?.props?.top, lit?.props?.bottom, lit?.hover], 'the grey look away, in place under the pointer').toEqual([-999, 999, { top: 0, bottom: 0 }])
  expect(source(plain), 'the plain look has no grey').not.toMatch(grey)
  expect(source(lit), 'the grey look fills its own rounded shape').toMatch(grey)
}

// Ramzi's patch: what a pane mod's eye reads: the drawn eye's alt on the desktop app, the button's
// word in the terminal, and in a cloud session the action its Button names (Hide pane while open).
type Found = { text?: string; props: Record<string, unknown> }
type Finder = { find: (q: object) => Promise<unknown>; findAll: (q: object) => Promise<unknown[]> }
async function eyeSays(v: Finder, surface: string, title: string, name: string) {
  if (surface === 'desktop') {
    const pics = (await v.findAll({ type: 'Svg' })) as Found[]
    const alt = String(pics.find(p => String(p.props.alt).startsWith(`${title} pane`))?.props.alt ?? '')
    return alt.endsWith('open') ? 'open' : alt.endsWith('closed') ? 'closed' : ''
  }
  const text = ((await v.find({ key: `show-${name}` })) as Found | undefined)?.text ?? ''
  if (surface === 'cloud') return text === 'Hide pane' ? 'open' : text === 'Show pane' ? 'closed' : ''
  return /Open/.test(text) ? 'open' : /Closed/.test(text) ? 'closed' : ''
}

// The seven mods the pane knows by name, installed in a mods folder and each reading
// switches.json: the pane draws a known mod's row only when it finds that mod installed.
const KNOWN = ['cache-clock', 'handoff', 'screen-share', 'brain-dump', 'tasks-and-agents', 'context-inventory']
function knownFile(path: string): string | undefined {
  const m = /\/mods\/([^/]+)\/(\.claude-plugin\/plugin\.json|hooks\/hooks\.json|hooks\/register\.tsx)$/.exec(path)
  if (!m || !KNOWN.includes(m[1] ?? '')) return undefined
  if (m[2] === '.claude-plugin/plugin.json') return JSON.stringify({ name: m[1] })
  if (m[2] === 'hooks/hooks.json') return JSON.stringify({ modules: ['./register.tsx'] })
  return "readSwitch('switches.json')"
}
function knownList(path: string) {
  const p = path.replace(/\/+$/, '')
  if (p.endsWith('/mods')) return KNOWN.map(name => ({ name, kind: 'dir', size: 0, mtimeMs: 0, isLink: false }))
  const m = /\/mods\/([^/]+)\/hooks$/.exec(p)
  if (m && KNOWN.includes(m[1] ?? '')) return [{ name: 'register.tsx', kind: 'file', size: 30, mtimeMs: 0, isLink: false }]
  return []
}

for (const surface of ['desktop', 'terminal', 'cloud'] as const) {
  test(`switches a mod off, and the eye opens and closes a side pane in this chat (${surface})`, { timeoutMs: 20000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const opened: string[] = []
    const find = (end: string) => Object.keys(files).find(k => k.endsWith(end))

    on('session.start', async ($, e) => ({ cwd: e.cwd }) as never)
    on('session.id', async () => ({ value: 'sid-123' }) as never)
    on('command.register', async () => ({ value: undefined }) as never)
    const clock = mock.clock(on, { now: new Date(2026, 9, 15, 21, 0).getTime() })
    on('ui.open', async ($, e) => {
      opened.push((e as { id: string }).id)
      return { value: { isPlaced: true } } as never
    })
    // Ramzi's patch: rm removes the file, as the eye drops a request the other way before asking.
    on('process.run', async (_$, e) => {
      const argv = (e as { argv: string[] }).argv
      if (argv[0] === 'rm') delete files[argv[argv.length - 1] ?? '']
      return { value: { exitCode: 0, stdout: '', stderr: '' } } as never
    })
    on('fs.exists', async ($, e) => ({ value: (e as { path: string }).path in files || knownFile((e as { path: string }).path) !== undefined }) as never)
    on('fs.read', async ($, e) => {
      const path = (e as { path: string }).path
      const text = path in files ? files[path] : knownFile(path)
      if (text === undefined) throw new Error(`ENOENT ${path}`)
      return { value: text } as never
    })
    on('fs.write', async ($, e) => {
      const { path, text } = e as { path: string; text: string }
      files[path] = text
      return { value: undefined } as never
    })
    on('fs.list', async ($, e) => ({ value: knownList((e as { path?: string }).path ?? '') }) as never)
    mock.env(on, surface === 'cloud' ? CLOUD : {})

    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface: surface === 'cloud' ? 'desktop' : surface, isInteractive: true } as never)
    await clock.settle()
    // Ramzi's patch: the switchboard opens by itself at a session's start.
    expect(opened, 'opens at session start').toContain('mods')
    await $.command.run({ command: 'mods', args: '' } as never)
    await clock.settle()
    expect(opened, '/mods opens the pane').toContain('mods')

    const v = await $.ui.mount({ plugin: 'mods', surface: surface === 'cloud' ? 'desktop' : surface, component: 'Pane', requestId: 'mods', props })
    expect(await v.find({ text: 'Cache Clock' }), 'first row').toBeDefined()
    if (surface === 'cloud') {
      expect(await v.findAll({ type: 'Client' }), 'a cloud session draws no Client').toEqual([])
      expect(((await v.findAll({ type: 'Svg' })) as Found[]).some(p => p.props.alt === 'Cache Clock icon'), 'it still draws the pictures').toBe(true)
      for (const key of ['toggle-cache-clock', 'show-tasks-and-agents', 'toggle-tasks-and-agents']) expect(await v.find({ key, type: 'Button' }), `${key} is a Button`).toBeDefined()
      // Ramzi's patch: each Button says what its press does, never a state word.
      const says = async (key: string) => ((await v.find({ key, type: 'Button' })) as Found | undefined)?.text
      expect(await says('show-tasks-and-agents'), 'a closed pane: Show pane').toBe('Show pane')
      expect(await says('show-cache-clock'), 'a shown band mod: Hide').toBe('Hide')
      expect(await says('toggle-cache-clock'), 'a mod switched on: Turn off').toBe('Turn off')
    }
    expect(await v.find({ text: 'Context Inventory' }), 'last row').toBeDefined()
    // Ramzi's patch: one sentence a line, each a bullet.
    for (const line of ['Off means off in every chat.', "An eye opens or closes its mod's pane in this chat.", 'Changes apply within 3 seconds.', 'New mods appear here by themselves.']) expect(await v.find({ text: `• ${line}` }), `footer bullet: ${line}`).toBeDefined()
    // Ramzi's patch: tasks-and-agents is shown as Tasks and Agents.
    expect(await v.find({ text: 'Tasks and Agents' }), 'tasks-and-agents shows as Tasks and Agents').toBeDefined()
    expect(await v.find({ key: 'show-brain-dump' }), 'no Shown/Hidden on brain-dump').toBeUndefined()
    expect(await v.find({ text: '/cacheclock to show or hide' }), 'tip under Cache Clock').toBeDefined()
    expect(await v.find({ text: '/screen-share to hide private data' }), 'tip under Screen-Share').toBeDefined()

    // Cache Clock: On to Off writes the whole file with its key set to false.
    await hit(v as never, surface, 'toggle-cache-clock')
    const sw = find('/.claude/mods/switches.json') ?? ''
    expect(sw, 'switches.json written under the home folder').not.toBe('')
    expect(JSON.parse(files[sw] ?? '{}'), 'cache-clock off').toEqual({ 'cache-clock': false })
    expect(await v.find({ text: 'Cache Clock is off in every chat.' }), 'note after the press').toBeDefined()
    if (surface === 'cloud') expect(((await v.find({ key: 'toggle-cache-clock', type: 'Button' })) as Found | undefined)?.text, 'switched off: Turn on').toBe('Turn on')

    // Ramzi's patch: this part pressed Hide, then Show, on the global "tasks-and-agents:hidden" flag.
    // The eye now means "its pane is open in this chat": closed at the start, a press asks to open,
    // the mod's marker keeps it open, and the next press asks to close. No hidden flag is written.
    expect(await eyeSays(v as never, surface, 'Tasks and Agents', 'tasks-and-agents'), 'closed at the start').toBe('closed')
    await hit(v as never, surface, 'show-tasks-and-agents')
    const ask = find('/.claude/mods/.open-tasks-and-agents-sid-123') ?? ''
    expect(ask, 'open request for this chat').not.toBe('')
    expect(files[ask], 'request file is empty').toBe('')
    expect(JSON.parse(files[sw] ?? '{}'), 'no hidden flag').toEqual({ 'cache-clock': false })
    expect(await eyeSays(v as never, surface, 'Tasks and Agents', 'tasks-and-agents'), 'open at once').toBe('open')
    // The mod answers: the request goes, its marker comes; the next poll reads the marker.
    delete files[ask]
    files[ask.replace('/.open-', '/.shown-')] = ''
    await clock.advance(3_100)
    expect(await eyeSays(v as never, surface, 'Tasks and Agents', 'tasks-and-agents'), 'open from the marker').toBe('open')
    await hit(v as never, surface, 'show-tasks-and-agents')
    expect(find('/.claude/mods/.close-tasks-and-agents-sid-123'), 'close request for this chat').toBeDefined()
    expect(await eyeSays(v as never, surface, 'Tasks and Agents', 'tasks-and-agents'), 'closed at once').toBe('closed')
    // The mod closes it and drops the marker.
    delete files[find('/.claude/mods/.close-tasks-and-agents-sid-123') ?? '']
    delete files[ask.replace('/.open-', '/.shown-')]
    await clock.advance(3_100)
    expect(await eyeSays(v as never, surface, 'Tasks and Agents', 'tasks-and-agents'), 'closed from the marker').toBe('closed')

    // A request no mod answers holds the eye 10 s; the poll after that reads the marker.
    await hit(v as never, surface, 'show-context-inventory')
    expect(await eyeSays(v as never, surface, 'Context Inventory', 'context-inventory'), 'open while it waits').toBe('open')
    await clock.advance(13_100)
    expect(await eyeSays(v as never, surface, 'Context Inventory', 'context-inventory'), 'unanswered, the marker says closed').toBe('closed')
    expect(JSON.parse(files[sw] ?? '{}'), 'still no hidden flag').toEqual({ 'cache-clock': false })

    // Off: Shown/Hidden cannot be pressed for that mod, and On brings the key back out.
    await hit(v as never, surface, 'toggle-tasks-and-agents')
    expect(find('/.claude/mods/.open-tasks-and-agents-sid-123'), 'switching a pane mod off writes no open request').toBeUndefined()
    expect(await v.find({ key: 'show-tasks-and-agents' }), 'no Shown/Hidden button while off').toBeUndefined()
    expect(await v.find({ key: 'show-cache-clock' }), 'nor for Cache Clock, which is off').toBeUndefined()
    expect(JSON.parse(files[sw] ?? '{}'), 'both off').toEqual({ 'cache-clock': false, 'tasks-and-agents': false })
    await hit(v as never, surface, 'toggle-cache-clock')
    expect(JSON.parse(files[sw] ?? '{}'), 'cache-clock back on: key removed').toEqual({ 'tasks-and-agents': false })
    expect(find('/.claude/mods/.open-cache-clock-sid-123'), 'a non-pane mod switched on leaves no open request').toBeUndefined()
    // Ramzi's patch: switching a pane mod on also asks its pane to open in this chat.
    await hit(v as never, surface, 'toggle-tasks-and-agents')
    expect(find('/.claude/mods/.open-tasks-and-agents-sid-123'), 'switching a pane mod on writes its open request').toBeDefined()
  })
}

for (const surface of ['desktop', 'terminal', 'cloud'] as const) {
  test(`Shown/Hidden on Cache Clock flips its hidden key (${surface})`, { timeoutMs: 20000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const find = (end: string) => Object.keys(files).find(k => k.endsWith(end))
    on('session.start', async ($, e) => ({ cwd: e.cwd }) as never)
    on('session.id', async () => ({ value: 'sid-123' }) as never)
    on('command.register', async () => ({ value: undefined }) as never)
    mock.clock(on, { now: new Date(2026, 9, 15, 21, 0).getTime() })
    on('process.run', async () => ({ value: { exitCode: 0, stdout: '', stderr: '' } }) as never)
    on('fs.exists', async ($, e) => ({ value: (e as { path: string }).path in files || knownFile((e as { path: string }).path) !== undefined }) as never)
    on('fs.read', async ($, e) => {
      const path = (e as { path: string }).path
      const text = path in files ? files[path] : knownFile(path)
      if (text === undefined) throw new Error(`ENOENT ${path}`)
      return { value: text } as never
    })
    on('fs.write', async ($, e) => {
      const { path, text } = e as { path: string; text: string }
      files[path] = text
      return { value: undefined } as never
    })
    on('fs.list', async ($, e) => ({ value: knownList((e as { path?: string }).path ?? '') }) as never)
    mock.env(on, surface === 'cloud' ? CLOUD : {})

    const drawnOn = surface === 'cloud' ? 'desktop' : surface
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface: drawnOn, isInteractive: true } as never)
    const v = await $.ui.mount({ plugin: 'mods', surface: drawnOn, component: 'Pane', requestId: 'mods', props })
    const says = async () => ((await v.find({ key: 'show-cache-clock', type: 'Button' })) as Found | undefined)?.text
    if (surface === 'cloud') expect(await says(), 'shown: the Button says Hide').toBe('Hide')
    await hit(v as never, surface, 'show-cache-clock')
    const sw = find('/.claude/mods/switches.json') ?? ''
    expect(JSON.parse(files[sw] ?? '{}'), 'hidden key set').toEqual({ 'cache-clock:hidden': true })
    expect(await v.find({ text: 'Cache Clock is hidden in every chat.' }), 'note says hidden').toBeDefined()
    // Ramzi's patch: on the desktop app this check found "Hidden" in the old footer; the row's word is
    // the drawn eye's alt there.
    if (surface === 'desktop') {
      expect((await v.findAll({ type: 'Svg' })).some(p => String((p as Found).props.alt) === 'Cache Clock hidden'), 'the eye reads hidden').toBe(true)
      // A Box's hover grey has square corners past the rounded outline, and a redraw on the pointer's
      // report came a beat late: both looks are drawn and the keyed Box's own hover swaps them.
      for (const key of ['show-cache-clock', 'toggle-cache-clock']) {
        const box = nodeOf(await (v as unknown as { drawn: () => Promise<unknown> }).drawn(), n => n.props?.key === `box-${key}`)
        expect(box?.hover, 'no square hover background').toBeUndefined()
        expectTwoLooks(box, key === 'show-cache-clock' ? /rx="6" fill="#8080802e"/ : /rx="9" fill="#8080802e"/)
      }
    } else if (surface === 'cloud') expect(await says(), 'hidden: the Button says Show').toBe('Show')
    else expect(await v.find({ text: 'Hidden' }), 'the row reads Hidden').toBeDefined()
    expect(find('/.claude/mods/.open-cache-clock-sid-123'), 'a band mod needs no open request').toBeUndefined()

    await hit(v as never, surface, 'show-cache-clock')
    expect(JSON.parse(files[sw] ?? '{}'), 'hidden key removed').toEqual({})
    expect(await v.find({ text: 'Cache Clock is shown in every chat.' }), 'note says shown').toBeDefined()
  })
}

// A fake machine: the files sit under any home folder, matched by the end of the path.
const disk: Record<string, string> = {
  '/.claude/mods/zeta-notes/.claude-plugin/plugin.json': JSON.stringify({ name: 'zeta-notes', description: 'Keeps short notes beside the chat' }),
  '/.claude/mods/zeta-notes/hooks/hooks.json': JSON.stringify({ modules: ['./register.tsx'] }),
  '/.claude/mods/zeta-notes/hooks/register.tsx': "const f = 'switches.json'\nawait $.command.register({ name: 'zeta', description: 'x' })",
  '/.claude/mods/plain-tool/.claude-plugin/plugin.json': JSON.stringify({ name: 'plain-tool', description: 'Does one plain thing' }),
  '/.claude/mods/plain-tool/hooks/hooks.json': JSON.stringify({ modules: ['./register.ts'] }),
  '/.claude/mods/plain-tool/hooks/register.ts': "await $.command.register({ name: 'plain' })",
  '/.claude/mods/not-a-mod/.claude-plugin/plugin.json': JSON.stringify({ name: 'not-a-mod' }),
  '/.claude/mods/not-a-mod/hooks/hooks.json': JSON.stringify({ hooks: {} }),
  '/.claude/mods/mods/.claude-plugin/plugin.json': JSON.stringify({ name: 'mods' }),
  '/.claude/mods/mods/hooks/hooks.json': JSON.stringify({ modules: ['./register.tsx'] }),
  '/.claude/mods/tasks-and-agents/.claude-plugin/plugin.json': JSON.stringify({ name: 'tasks-and-agents', description: 'long text' }),
  '/.claude/mods/tasks-and-agents/hooks/hooks.json': JSON.stringify({ modules: ['./register.tsx'] }),
  '/.claude/mods/tasks-and-agents/hooks/register.tsx': "readSwitch('switches.json')",
  '/opt/extra/alpha-env/.claude-plugin/plugin.json': JSON.stringify({ name: 'alpha-env', description: 'Found through the env list' }),
  '/opt/extra/alpha-env/hooks/hooks.json': JSON.stringify({ modules: ['./register.tsx'] }),
  '/opt/extra/alpha-env/hooks/register.tsx': "'switches.json'",
  '/.claude/plugins/cache/anthropic/replay-theater/0.1.0/.claude-plugin/plugin.json': JSON.stringify({ name: 'replay-theater', description: 'Replays each edit' }),
  '/.claude/plugins/cache/anthropic/replay-theater/0.1.0/hooks/hooks.json': JSON.stringify({ modules: ['./register.tsx'] }),
  '/.claude/plugins/cache/anthropic/replay-theater/0.1.0/hooks/register.tsx': "await $.command.register({ name: 'replay' })",
  '/.claude/dev-mods/sid-123/brand-new/.claude-plugin/plugin.json': JSON.stringify({ name: 'brand-new', description: 'Made in this chat' }),
  '/.claude/dev-mods/sid-123/brand-new/hooks/hooks.json': JSON.stringify({ modules: ['./register.tsx'] }),
  '/.claude/dev-mods/sid-123/brand-new/hooks/register.tsx': "'switches.json'",
}
const dirs: Record<string, string[]> = {
  '/.claude/mods': ['zeta-notes', 'plain-tool', 'not-a-mod', 'mods', 'tasks-and-agents'],
  '/.claude/dev-mods/sid-123': ['brand-new'],
  '/.claude/plugins/cache': ['anthropic'],
  '/.claude/plugins/cache/anthropic': ['replay-theater'],
  '/.claude/plugins/cache/anthropic/replay-theater': ['0.1.0'],
}
const onDisk = (path: string) => Object.keys(disk).find(k => path.endsWith(k))

for (const surface of ['desktop', 'terminal'] as const) {
  test(`finds new mods by itself, and a mod without the switch gets a note (${surface})`, { timeoutMs: 20000 }, async ($, on) => {
    const files: Record<string, string> = {}
    on('session.start', async ($, e) => ({ cwd: e.cwd }) as never)
    on('session.id', async () => ({ value: 'sid-123' }) as never)
    on('command.register', async () => ({ value: undefined }) as never)
    mock.clock(on, { now: new Date(2026, 9, 16, 9, 0).getTime() })
    on('ui.open', async () => ({ value: { isPlaced: true } }) as never)
    on('process.run', async () => ({ value: { exitCode: 0, stdout: '', stderr: '' } }) as never)
    on('fs.exists', async ($, e) => {
      const path = (e as { path: string }).path
      return { value: path in files || onDisk(path) !== undefined } as never
    })
    on('fs.read', async ($, e) => {
      const path = (e as { path: string }).path
      if (path in files) return { value: files[path] } as never
      const k = onDisk(path)
      if (k === undefined) throw new Error(`ENOENT ${path}`)
      return { value: disk[k] } as never
    })
    on('fs.write', async ($, e) => {
      const { path, text } = e as { path: string; text: string }
      files[path] = text
      return { value: undefined } as never
    })
    on('fs.list', async ($, e) => {
      const path = ((e as { path?: string }).path ?? '').replace(/\/+$/, '')
      const dir = Object.keys(dirs).find(k => path.endsWith(k))
      if (dir) return { value: (dirs[dir] ?? []).map(name => ({ name, kind: 'dir', size: 0, mtimeMs: 0, isLink: false })) } as never
      const names = [...new Set(Object.keys(disk).filter(k => path.endsWith(k.slice(0, k.lastIndexOf('/')))).map(k => k.slice(k.lastIndexOf('/') + 1)))]
      if (!names.length) throw new Error(`ENOENT ${path}`)
      return { value: names.map(name => ({ name, kind: 'file', size: 10, mtimeMs: 0, isLink: false })) } as never
    })
    mock.env(on, { CLAUDE_CODE_PLUGIN_DIRS: '~/.claude/mods/context-meter:/opt/extra/alpha-env/' })

    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await $.command.run({ command: 'mods', args: '' } as never)
    const v = await $.ui.mount({ plugin: 'mods', surface, component: 'Pane', requestId: 'mods', props })

    // New mods appear, named from plugin.json, with the description and the slash command.
    expect(await v.find({ text: 'Zeta Notes' }), 'new mod in ~/.claude/mods').toBeDefined()
    expect(await v.find({ text: 'Keeps short notes beside the chat' }), 'its description').toBeDefined()
    expect(await v.find({ text: '/zeta' }), 'its slash command').toBeDefined()
    expect(await v.find({ key: 'toggle-zeta-notes' }), 'it reads switches.json, so it has On/Off').toBeDefined()
    expect(await v.find({ text: 'Alpha Env' }), 'mod from CLAUDE_CODE_PLUGIN_DIRS').toBeDefined()
    expect(await v.find({ text: 'Replay Theater' }), 'mod installed from a marketplace').toBeDefined()
    expect(await v.find({ text: 'Brand New' }), "this chat's own new mod").toBeDefined()
    expect(await v.find({ text: 'This chat only' }), 'labelled This chat only').toBeDefined()

    // No switch in its source: a note and no toggle.
    expect(await v.find({ text: 'Plain Tool' }), 'plain-tool is listed').toBeDefined()
    expect(await v.find({ key: 'toggle-plain-tool' }), 'no toggle for plain-tool').toBeUndefined()
    expect(await v.find({ text: 'Not switchable: it is not installed as a plugin, so only removing its folder turns it off.' }), 'the note').toBeDefined()

    // Not mods: a plain plugin, and the switchboard itself.
    expect(await v.find({ text: 'Not A Mod' }), 'no modules key, not a mod').toBeUndefined()
    expect(await v.find({ key: 'toggle-mods' }), 'the switchboard skips itself').toBeUndefined()

    // Known ones keep their rows, names and extras.
    // Ramzi's patch: its known name is Tasks and Agents.
    expect(await v.find({ text: 'Tasks and Agents' }), 'tasks-and-agents keeps its known name').toBeDefined()
    expect(await v.find({ text: 'long text' }), 'and its known description').toBeUndefined()
    expect(await v.find({ key: 'show-tasks-and-agents' }), 'and its eye').toBeDefined()
    expect(await v.find({ text: 'Cache Clock' }), 'a known mod that is not installed gets no row').toBeUndefined()
    expect(await v.find({ key: 'toggle-brain-dump' }), 'nor does Brain-Dump').toBeUndefined()
    expect(await v.find({ key: 'show-zeta-notes' }), 'a new mod has no Shown/Hidden').toBeUndefined()

    // Order: the old table, then new ones A to Z, then this chat's own.
    const order = (await v.findAll({ type: 'Box' })).map(b => b.key ?? '').filter(k => k.startsWith('row-')).map(k => k.slice(4))
    expect(order[0], 'the one installed known mod first').toBe('tasks-and-agents')
    expect(order.slice(1), 'then A to Z, then this chat only').toEqual(['alpha-env', 'plain-tool', 'replay-theater', 'zeta-notes', 'brand-new'])

    // A found mod switches like a known one.
    await hit(v as never, surface, 'toggle-zeta-notes')
    const sw = Object.keys(files).find(k => k.endsWith('/.claude/mods/switches.json')) ?? ''
    expect(JSON.parse(files[sw] ?? '{}'), 'zeta-notes off').toEqual({ 'zeta-notes': false })
    expect(await v.find({ text: 'Zeta Notes is off in every chat.' }), 'note').toBeDefined()
  })
}

// Windows with the config folder on another drive (Nigel's setup), and Linux with CLAUDE_CONFIG_DIR=~/cc.
const setups = [
  { name: 'Windows, config on D:', env: { OS: 'Windows_NT', USERPROFILE: 'C:\\Users\\nigel', CLAUDE_CONFIG_DIR: 'D:\\MyApps\\Claude_Config' }, uname: '', want: 'D:/MyApps/Claude_Config/mods/switches.json' },
  { name: 'Linux, config in ~/cc', env: { HOME: '/home/tom', CLAUDE_CONFIG_DIR: '~/cc' }, uname: 'Linux\n', want: '/home/tom/cc/mods/switches.json' },
] as const
for (const s of setups) {
  test(`switches save in CLAUDE_CONFIG_DIR (${s.name})`, { timeoutMs: 20000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const ran: string[][] = []
    on('session.start', async ($, e) => ({ cwd: e.cwd }) as never)
    on('session.id', async () => ({ value: 'sid-9' }) as never)
    on('command.register', async () => ({ value: undefined }) as never)
    const clock = mock.clock(on, { now: new Date(2026, 10, 13, 12, 0).getTime() })
    on('ui.open', async () => ({ value: { isPlaced: true } }) as never)
    on('process.run', async ($, e) => {
      const argv = (e as { argv: string[] }).argv
      ran.push(argv)
      return { value: { exitCode: 0, stdout: argv[0] === 'uname' ? s.uname : '', stderr: '' } } as never
    })
    on('fs.exists', async ($, e) => ({ value: (e as { path: string }).path in files || knownFile((e as { path: string }).path) !== undefined }) as never)
    on('fs.read', async ($, e) => {
      const path = (e as { path: string }).path
      const text = path in files ? files[path] : knownFile(path)
      if (text === undefined) throw new Error(`ENOENT ${path}`)
      return { value: text } as never
    })
    on('fs.write', async ($, e) => {
      const { path, text } = e as { path: string; text: string }
      files[path] = text
      return { value: undefined } as never
    })
    on('fs.list', async ($, e) => ({ value: knownList((e as { path?: string }).path ?? '') }) as never)
    mock.env(on, { ...s.env })

    await $.session.start({ source: 'startup', cwd: '/work', surface: 'terminal', isInteractive: true } as never)
    await $.command.run({ command: 'mods', args: '' } as never)
    await clock.settle()
    const v = await $.ui.mount({ plugin: 'mods', surface: 'terminal', component: 'Pane', requestId: 'mods', props })
    await hit(v as never, 'terminal', 'toggle-cache-clock')
    // The test host is not Windows, where a D:/ path is read against the plugin folder; on Windows it is the D: drive.
    const at = Object.keys(files).find(k => k === s.want || k.endsWith(`/${s.want}`)) ?? ''
    expect(JSON.parse(files[at] ?? '{}'), `switches.json at ${s.want}; written: ${Object.keys(files).join(', ')}`).toEqual({ 'cache-clock': false })
    expect(await v.find({ text: 'Cache Clock is off in every chat.' }), 'no error note').toBeDefined()
    if ('OS' in s.env) expect(ran.some(a => a[0] === 'mkdir'), 'no mkdir on Windows').toBe(false)
  })
}

// Ramzi's patch: a plugin with no switch of its own gets Claude Code's, through `claude plugin`.
for (const surface of ['desktop', 'terminal'] as const) {
  test(`an installed plugin without its own switch is switched by Claude Code (${surface})`, { timeoutMs: 20000 }, async ($, on) => {
    const files: Record<string, string> = {
      '/opt/p/plain-tool/.claude-plugin/plugin.json': JSON.stringify({ name: 'plain-tool', description: 'Does one plain thing' }),
      '/opt/p/plain-tool/hooks/hooks.json': JSON.stringify({ modules: ['./register.ts'] }),
      '/opt/p/plain-tool/hooks/register.ts': "await $.command.register({ name: 'plain' })",
    }
    const at = (end: string) => Object.keys(files).find(k => k === end || k.endsWith(end))
    files['/home/tom/.claude/plugins/installed_plugins.json'] = JSON.stringify({ plugins: { 'plain-tool@market': [{ installPath: '/opt/p/plain-tool' }] } })
    files['/home/tom/.claude/settings.json'] = JSON.stringify({ enabledPlugins: { 'plain-tool@market': true } })
    const ran: string[][] = []
    on('session.start', async ($, e) => ({ cwd: e.cwd }) as never)
    on('session.id', async () => ({ value: 'sid-7' }) as never)
    on('command.register', async () => ({ value: undefined }) as never)
    mock.clock(on, { now: new Date(2026, 10, 29, 12, 0).getTime() })
    on('ui.open', async () => ({ value: { isPlaced: true } }) as never)
    on('process.run', async ($, e) => {
      const argv = (e as { argv: string[] }).argv
      ran.push(argv)
      if (argv[1] === 'plugin') {
        const key = argv[3] ?? ''
        const json = JSON.parse(files['/home/tom/.claude/settings.json'] ?? '{}') as { enabledPlugins: Record<string, boolean> }
        json.enabledPlugins[key] = argv[2] === 'enable'
        files['/home/tom/.claude/settings.json'] = JSON.stringify(json)
      }
      return { value: { exitCode: 0, stdout: argv[0] === 'uname' ? 'Linux\n' : '', stderr: '' } } as never
    })
    on('fs.exists', async ($, e) => ({ value: at((e as { path: string }).path) !== undefined }) as never)
    on('fs.read', async ($, e) => {
      const k = at((e as { path: string }).path)
      if (k === undefined) throw new Error(`ENOENT ${(e as { path: string }).path}`)
      return { value: files[k] } as never
    })
    on('fs.write', async ($, e) => {
      const { path, text } = e as { path: string; text: string }
      files[path] = text
      return { value: undefined } as never
    })
    on('fs.list', async ($, e) => {
      const path = ((e as { path?: string }).path ?? '').replace(/\/+$/, '')
      if (path === '/opt/p/plain-tool/hooks') return { value: [{ name: 'register.ts', kind: 'file', size: 40, mtimeMs: 0, isLink: false }] } as never
      return { value: [] } as never
    })
    mock.env(on, { HOME: '/home/tom' })

    await $.session.start({ source: 'startup', cwd: '/work', surface, isInteractive: true } as never)
    await $.command.run({ command: 'mods', args: '' } as never)
    const v = await $.ui.mount({ plugin: 'mods', surface, component: 'Pane', requestId: 'mods', props })
    expect(await v.find({ text: 'Plain Tool' }), 'listed').toBeDefined()
    expect(await v.find({ text: 'Switches from the next chat' }), 'says when it applies').toBeDefined()
    expect(await v.find({ key: 'toggle-plain-tool' }), 'it has a switch').toBeDefined()
    if (surface === 'desktop') expect(await v.find({ type: 'Svg' }), 'the desktop draws it').toBeDefined()

    await hit(v as never, surface, 'toggle-plain-tool')
    const call = ran.find(a => a[1] === 'plugin')
    expect(call?.slice(1), 'claude plugin disable').toEqual(['plugin', 'disable', 'plain-tool@market'])
    expect(await v.find({ text: 'Plain Tool is off from the next chat.' }), 'note').toBeDefined()

    await hit(v as never, surface, 'toggle-plain-tool')
    expect(ran.filter(a => a[1] === 'plugin').map(a => a[2]), 'then enable').toEqual(['disable', 'enable'])
  })
}

test('in a VS Code session the Mods pane does not open at the start; /mods still opens it', { timeoutMs: 20000 }, async ($, on) => {
  const opened: string[] = []
  on('session.start', async ($, e) => ({ cwd: e.cwd }) as never)
  on('session.id', async () => ({ value: 'sid-vs' }) as never)
  on('command.register', async () => ({ value: undefined }) as never)
  const clock = mock.clock(on, { now: new Date(2026, 10, 30, 12, 0).getTime() })
  on('ui.open', async ($, e) => {
    opened.push((e as { id: string }).id)
    return { value: { isPlaced: true } } as never
  })
  on('fs.exists', async () => ({ value: false }) as never)
  on('fs.list', async () => ({ value: [] }) as never)
  mock.env(on, { CLAUDE_CODE_ENTRYPOINT: 'claude-vscode' })
  await $.session.start({ source: 'startup', cwd: '/work', surface: 'terminal', isInteractive: true } as never)
  await clock.advance(FRONT_WATCH_MS)
  expect(opened, 'no Mods pane at the start in VS Code').not.toContain('mods')
  await $.command.run({ command: 'mods', args: '' } as never)
  await clock.settle()
  expect(opened, '/mods still opens it').toContain('mods')
})

// Ramzi's patch: this test said file-tree's eye ran /filetree (PANE_COMMAND), which only opens, so a
// second press could not close it. Its eye now asks through the request files, as the other pane mods'.
for (const surface of ['desktop', 'terminal'] as const) {
  test(`file-tree's eye asks to open and close its pane in this chat (${surface})`, { timeoutMs: 20000 }, async ($, on) => {
    const files: Record<string, string> = {
      '/opt/p/file-tree/.claude-plugin/plugin.json': JSON.stringify({ name: 'file-tree', description: 'Progress of each agent' }),
      '/opt/p/file-tree/hooks/hooks.json': JSON.stringify({ modules: ['./register.ts'] }),
      '/opt/p/file-tree/hooks/register.ts': "await $.command.register({ name: 'filetree' })",
      '/home/tom/.claude/plugins/installed_plugins.json': JSON.stringify({ plugins: { 'file-tree@market': [{ installPath: '/opt/p/file-tree', version: '0.24.0' }], 'mods@market': [{ installPath: '/opt/p/mods', version: '0.13.0' }] } }),
      '/home/tom/.claude/settings.json': JSON.stringify({ enabledPlugins: { 'file-tree@market': true } }),
    }
    const at = (end: string) => Object.keys(files).find(k => k === end || k.endsWith(end))
    const ran: string[] = []
    on('session.start', async ($, e) => ({ cwd: e.cwd }) as never)
    on('session.id', async () => ({ value: 'sid-8' }) as never)
    on('command.register', async () => ({ value: undefined }) as never)
    on('command.run', { command: 'filetree' }, async ($, e) => {
      ran.push((e as { command: string }).command)
      return {} as never
    })
    mock.clock(on, { now: new Date(2026, 10, 29, 12, 0).getTime() })
    on('ui.open', async () => ({ value: { isPlaced: true } }) as never)
    on('process.run', async ($, e) => {
      const argv = (e as { argv: string[] }).argv
      if (argv[0] === 'rm') delete files[argv[argv.length - 1] ?? '']
      return { value: { exitCode: 0, stdout: '', stderr: '' } } as never
    })
    on('fs.exists', async ($, e) => ({ value: at((e as { path: string }).path) !== undefined }) as never)
    on('fs.read', async ($, e) => {
      const k = at((e as { path: string }).path)
      if (k === undefined) throw new Error(`ENOENT ${(e as { path: string }).path}`)
      return { value: files[k] } as never
    })
    on('fs.write', async ($, e) => {
      const { path, text } = e as { path: string; text: string }
      files[path] = text
      return { value: undefined } as never
    })
    on('fs.list', async ($, e) => {
      const path = ((e as { path?: string }).path ?? '').replace(/\/+$/, '')
      if (path === '/opt/p/file-tree/hooks') return { value: [{ name: 'register.ts', kind: 'file', size: 40, mtimeMs: 0, isLink: false }] } as never
      return { value: [] } as never
    })
    mock.env(on, { HOME: '/home/tom' })

    await $.session.start({ source: 'startup', cwd: '/work', surface, isInteractive: true } as never)
    const v = await $.ui.mount({ plugin: 'mods', surface, component: 'Pane', requestId: 'mods', props })
    expect(await v.find({ text: 'File Tree' }), 'listed as File Tree').toBeDefined()
    // Ramzi's patch: File Tree spends a few AI tokens (its selection note), so it carries the crab.
    if (surface === 'desktop') {
      expect(await v.find({ key: 'ai-file-tree' }), 'a token mark after the name').toBeDefined()
      expect((await v.findAll({ type: 'Svg' })).some(x => String(x.props.alt) === 'uses AI tokens'), 'the crab').toBe(true)
    } else expect(await v.find({ text: /File Tree ✦ AI/ }), 'the token mark in words').toBeDefined()
    expect(await v.find({ key: 'show-file-tree' }), 'it has an eye').toBeDefined()
    expect(await v.find({ key: 'toggle-file-tree' }), 'and its Claude Code switch').toBeDefined()
    // Ramzi's patch: each listed mod's installed version under its switch, and the Mods mod's own at
    // the pane's bottom right, from installed_plugins.json.
    expect((await v.find({ key: 'version-file-tree' }))?.text, 'File Tree version under its switch').toBe('0.24.0')
    expect((await v.find({ key: 'foot-own' }))?.text, 'the Mods version at the bottom right').toBe('Mods 0.13.0')
    expect(await v.find({ text: /^File Tree 0\.24\.0/ }), 'no versions line any more').toBeUndefined()

    expect(await eyeSays(v as never, surface, 'File Tree', 'file-tree'), 'closed at the start').toBe('closed')
    await hit(v as never, surface, 'show-file-tree')
    expect(ran, 'no command runs').toEqual([])
    expect(at('/.claude/mods/.open-file-tree-sid-8'), 'an open request').toBeDefined()
    expect(await v.find({ text: 'Opening File Tree in this chat.' }), 'note').toBeDefined()
    files['/home/tom/.claude/mods/.shown-file-tree-sid-8'] = ''
    delete files[at('/.claude/mods/.open-file-tree-sid-8') ?? '']
    await hit(v as never, surface, 'show-file-tree')
    expect(at('/.claude/mods/.close-file-tree-sid-8'), 'the second press asks to close').toBeDefined()

    // Turned off in Claude Code's settings, it keeps its switch but loses the eye.
    files['/home/tom/.claude/settings.json'] = JSON.stringify({ enabledPlugins: { 'file-tree@market': false } })
    await v.unmount()
    const off = await $.ui.mount({ plugin: 'mods', surface, component: 'Pane', requestId: 'mods', props })
    expect(await off.find({ key: 'toggle-file-tree' }), 'still has its switch').toBeDefined()
    expect(await off.find({ key: 'show-file-tree' }), 'no eye while it is off').toBeUndefined()
  })
}

// Ramzi's patch: at a session's start the Mods pane opens at once, so its tab is the left-most. It is
// the pane in front only when Git is not enabled or is switched off (FRONT_ORDER): then it takes the
// front, and takes it back each time another mod's pane newly opens (its marker file), until every
// enabled pane is open. With Git on it never takes the front: Git's pane does.
for (const gitOn of [false, true]) {
  test(`at the start the Mods pane opens at once, and ${gitOn ? 'leaves the front to Git' : 'keeps the front while the others open'}`, { timeoutMs: 20000 }, async ($, on) => {
    const opens: { id: string; focus?: boolean }[] = []
    const up = new Set<string>()
    const shown = new Set<string>()
    on('session.start', async ($, e) => ({ cwd: e.cwd }) as never)
    on('session.id', async () => ({ value: 'sid-9' }) as never)
    on('command.register', async () => ({ value: undefined }) as never)
    const clock = mock.clock(on, { now: new Date(2026, 10, 29, 12, 0).getTime() })
    on('ui.open', async ($, e) => {
      const { id, focus } = e as { id: string; focus?: boolean }
      opens.push({ id, focus })
      up.add(id)
      return { value: { isPlaced: true } } as never
    })
    // As in the app: only this plugin's own panes.
    on('ui.panes', async () => ({ value: [...up].filter(id => id === 'mods').map(id => ({ id, title: id, isShown: true, isFocused: false, isPlaced: true })) }) as never)
    on('process.run', async () => ({ value: { exitCode: 0, stdout: '', stderr: '' } }) as never)
    on('fs.exists', async ($, e) => ({ value: [...shown].some(n => (e as { path: string }).path.endsWith(`/.shown-${n}-sid-9`)) }) as never)
    const plugins = { 'mods@m': true, 'file-tree@m': true, 'context-inventory@m': true, ...(gitOn ? { 'git@m': true } : {}) }
    on('fs.read', async ($, e) => {
      const path = (e as { path: string }).path
      if (path.endsWith('/settings.json')) return { value: JSON.stringify({ enabledPlugins: plugins }) } as never
      throw new Error(`ENOENT ${path}`)
    })
    on('fs.write', async () => ({ value: undefined }) as never)
    on('fs.list', async () => ({ value: [] }) as never)
    mock.env(on, { HOME: '/home/tom' })

    await $.session.start({ source: 'startup', cwd: '/work', surface: 'desktop', isInteractive: true } as never)
    await clock.settle()
    const mods = () => opens.filter(o => o.id === 'mods')
    if (gitOn) {
      shown.add('git')
      shown.add('file-tree')
      await clock.advance(FRONT_WATCH_MS)
      expect(mods(), 'opened once, never brought to the front').toEqual([{ id: 'mods', focus: undefined }])
      return
    }
    expect(mods(), 'opened at once, then brought to the front').toEqual([{ id: 'mods', focus: undefined }, { id: 'mods', focus: true }])
    // Another mod's pane opening takes the front; the Mods pane takes it back.
    shown.add('file-tree')
    await clock.advance(FRONT_POLL_MS)
    expect(mods().length, 'back in front after File Tree opened').toBe(3)
    await clock.advance(FRONT_POLL_MS * 4)
    expect(mods().length, 'no new pane: it leaves the front alone').toBe(3)
    shown.add('context-inventory')
    await clock.advance(FRONT_POLL_MS)
    expect(mods().length, 'back in front after the last pane opened').toBe(4)
    // Every enabled pane is open: the watch is over, and a pane opened again keeps the front.
    shown.delete('file-tree')
    await clock.advance(FRONT_POLL_MS)
    shown.add('file-tree')
    await clock.advance(FRONT_POLL_MS * 2)
    expect(mods().length, 'after the watch ends, a pane keeps the front').toBe(4)
  })
}

test('a Mods pane closed before the others open is not opened again to take the front', { timeoutMs: 20000 }, async ($, on) => {
  const opens: { id: string; focus?: boolean }[] = []
  const up = new Set<string>()
  const shown = new Set<string>()
  on('session.start', async ($, e) => ({ cwd: e.cwd }) as never)
  on('session.id', async () => ({ value: 'sid-9' }) as never)
  on('command.register', async () => ({ value: undefined }) as never)
  const clock = mock.clock(on, { now: new Date(2026, 10, 29, 12, 0).getTime() })
  on('ui.open', async ($, e) => {
    const { id, focus } = e as { id: string; focus?: boolean }
    opens.push({ id, focus })
    up.add(id)
    return { value: { isPlaced: true } } as never
  })
  on('ui.panes', async () => ({ value: [...up].map(id => ({ id, title: id, isShown: true, isFocused: false, isPlaced: true })) }) as never)
  on('process.run', async () => ({ value: { exitCode: 0, stdout: '', stderr: '' } }) as never)
  on('fs.exists', async ($, e) => ({ value: [...shown].some(n => (e as { path: string }).path.endsWith(`/.shown-${n}-sid-9`)) }) as never)
  on('fs.read', async ($, e) => {
    const path = (e as { path: string }).path
    if (path.endsWith('/settings.json')) return { value: JSON.stringify({ enabledPlugins: { 'mods@m': true, 'file-tree@m': true } }) } as never
    throw new Error(`ENOENT ${path}`)
  })
  on('fs.write', async () => ({ value: undefined }) as never)
  on('fs.list', async () => ({ value: [] }) as never)
  mock.env(on, { HOME: '/home/tom' })
  await $.session.start({ source: 'startup', cwd: '/work', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  up.delete('mods')
  shown.add('file-tree')
  await clock.advance(FRONT_WATCH_MS)
  expect(opens.filter(o => o.id === 'mods').length, 'not opened again after its ✕').toBe(2)
})
