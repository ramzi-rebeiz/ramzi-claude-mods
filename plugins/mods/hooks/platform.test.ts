import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { appendLog, expandHome, LOG_CAP, logPath, readSwitches, switchesPath, switchesText, tildePath, writeSwitches } from './platform'

// Ramzi's patch: platform.ts is the one copy every mod carries (scripts/check-mods.py SHARED), so its
// switches, log and home-path helpers are tested here once, for all four mods.

// A plugin's engine reduced to what these helpers call: files in a map, a fixed clock.
function disk(files: Record<string, string>, unreadable = new Set<string>()): EngineInterface {
  const fake = {
    plugin: { root: '/home/k/.claude/plugins/cache/ramzi-claude-mods/mods/1.0.0' },
    env: { get: async (name: string) => ({ HOME: '/home/k' })[name] },
    clock: { now: async () => Date.UTC(2026, 10, 29) },
    fs: {
      exists: async (path: string) => path in files,
      read: async (path: string) => {
        if (unreadable.has(path)) throw new Error('EACCES')
        return files[path] ?? ''
      },
      write: async (path: string, text: string) => {
        files[path] = text
      },
    },
    process: { run: async () => ({ exitCode: 0, stdout: '', stderr: '' }) },
  }
  return fake as unknown as EngineInterface
}

test('switches.json: no file is no switches, a broken one is null, JSON that is not an object is none', async () => {
  const files: Record<string, string> = {}
  const $ = disk(files)
  const path = switchesPath($)
  expect(await readSwitches($), 'no file').toEqual({})
  expect(await switchesText($), 'no file, no text').toBe('')
  files[path] = '{"file-tree": false, "tasks-and-agents:band": false}'
  expect(await readSwitches($)).toEqual({ 'file-tree': false, 'tasks-and-agents:band': false })
  files[path] = '{"file-tree": fal'
  expect(await readSwitches($), 'not JSON').toBeNull()
  expect(await switchesText($), 'its text as it stands').toBe('{"file-tree": fal')
  files[path] = ''
  expect(await readSwitches($), 'an empty file is not JSON').toBeNull()
  files[path] = '[false]'
  expect(await readSwitches($), 'JSON, not an object').toEqual({})
})

test('switches.json: a file that cannot be read is null, its text empty', async () => {
  const files: Record<string, string> = {}
  const unreadable = new Set<string>()
  const $ = disk(files, unreadable)
  const path = switchesPath($)
  files[path] = '{}'
  unreadable.add(path)
  expect(await readSwitches($)).toBeNull()
  expect(await switchesText($)).toBe('')
})

test('switches.json is written whole, two-space JSON and a newline, and the text written comes back', async () => {
  const files: Record<string, string> = {}
  const $ = disk(files)
  const text = await writeSwitches($, { 'file-tree': false })
  expect(text).toBe('{\n  "file-tree": false\n}\n')
  expect(files[switchesPath($)]).toBe(text)
  expect(await switchesText($)).toBe(text)
})

test('a mod log gets one timestamped line a call and keeps only its last LOG_CAP characters', async () => {
  const files: Record<string, string> = {}
  const $ = disk(files)
  const path = logPath($, 'mods')
  expect(path.endsWith('/.claude/mods-logs/mods.log')).toBe(true)
  await appendLog($, 'mods', 'poll: boom')
  expect(files[path]).toBe('2026-11-29T00:00:00.000Z poll: boom\n')
  files[path] = 'x'.repeat(LOG_CAP)
  await appendLog($, 'mods', 'last')
  expect(files[path]?.length).toBe(LOG_CAP)
  expect(files[path]?.endsWith(' last\n')).toBe(true)
})

test('a home path: ~ expands only as a whole first part, and only the home folder or below reads from ~', () => {
  expect(expandHome('~', '/home/k')).toBe('/home/k')
  expect(expandHome('~/cfg', '/home/k')).toBe('/home/k/cfg')
  expect(expandHome('~\\cfg', 'C:/Users/k')).toBe('C:/Users/k\\cfg')
  expect(expandHome('~k/cfg', '/home/k'), 'another user’s ~ is left alone').toBe('~k/cfg')
  expect(expandHome('/etc', '/home/k')).toBe('/etc')
  expect(tildePath('/home/k', '/home/k')).toBe('~')
  expect(tildePath('/home/k/proj/a.ts', '/home/k')).toBe('~/proj/a.ts')
  expect(tildePath('/home/k2/proj', '/home/k'), 'a sibling folder is not under home').toBe('/home/k2/proj')
  expect(tildePath('/home/k/proj', ''), 'no home known').toBe('/home/k/proj')
})
