import { expect, test } from 'claude-code/testing'
import type { FileNode } from '../types'
import { fileIcon, iconOf } from '../hooks/icons'
import { nodeIcon } from '../hooks/svg'

// Ramzi's patch: one table names a file's icon for the desktop picture and the terminal's Nerd glyph
// (icons.ts iconOf), so neither surface can know a name or an extension the other does not.
const file = (name: string, kind: FileNode['kind'] = 'file', hidden = false): FileNode => ({ id: `/r/${name}`, parent: '/r', name, kind, hidden, mtime: 0, size: 0, loaded: false })

test('the desktop icon and the Nerd glyph of an entry come from the same iconOf entry', () => {
  const names = ['package.json', 'Cargo.lock', 'README.md', 'LICENSE', 'license.md', 'main.py', 'app.tsx', 'notes.txt', 'photo.JPG', 'clip.mov', 'data.csv', 'deploy.sh', 'archive.tar', 'cert.pem', 'Makefile', '.gitignore', 'CLAUDE.md', 'noext', 'odd.zzz']
  for (const name of names) {
    const n = file(name)
    const [icon, code] = iconOf(n, false, false)
    expect(nodeIcon(n, false), `${name} on the desktop`).toBe(icon)
    expect(fileIcon(n, false, false), `${name} in the terminal`).toBe(String.fromCodePoint(code))
  }
  for (const [n, repo, open] of [[file('src', 'dir'), false, true], [file('.cache', 'dir', true), false, false], [file('proj', 'dir'), true, false], [file('ln', 'link'), false, false]] as const) {
    const [icon, code] = iconOf(n, repo, open)
    expect(nodeIcon(n, repo), `${n.name} on the desktop`).toBe(icon)
    expect(fileIcon(n, open, repo), `${n.name} in the terminal`).toBe(String.fromCodePoint(code))
  }
})

test('a whole name wins over its extension, an unknown one falls back to the plain file', () => {
  expect(iconOf(file('package.json'), false, false)).toEqual(['file-package', 0xf0626])
  expect(iconOf(file('tsconfig.json'), false, false)).toEqual(['file-config', 0xf0626])
  expect(iconOf(file('x.json'), false, false)).toEqual(['file-json', 0xe60b])
  expect(iconOf(file('odd.zzz'), false, false)).toEqual(['file', 0xf0214])
  expect(iconOf(file('CLAUDE.md'), false, false), 'a memory file').toEqual(['brain', 0xf09d1])
})
