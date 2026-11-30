import type { FileNode } from '../types'
import type { IconName } from './svg'

const cp = (n: number) => String.fromCodePoint(n)

export const CHEVRON_OPEN = '▾'
export const CHEVRON_CLOSED = '▸'

const BRAIN_CP = 0xf09d1
export const BRAIN = { nerd: cp(BRAIN_CP), plain: '§' }
export const GUARD = { nerd: cp(0xea76), plain: '×' }

const MEMORY = new Set(['agents.md', 'claude.md', 'agents.local.md', 'claude.local.md'])

export function isMemory(n: FileNode): boolean {
  if (n.kind !== 'file') return false
  const lower = n.name.toLowerCase()
  return MEMORY.has(lower) || (lower.endsWith('.md') && n.id.replace(/\\/g, '/').includes('/.claude/rules/'))
}

// Ramzi's patch: one table names a file's icon for both surfaces: the desktop's picture (an svg.ts
// IconName) and the terminal's Nerd Font codepoint, so a name or extension added for one is added for
// the other. A whole file name is looked up first, then its extension.
type Icon = readonly [IconName, number]
const DEFAULT: Icon = ['file', 0xf0214]

const NAMES: Record<string, Icon> = {
  'agents.md': ['file-text', 0xf0354],
  'changelog.md': ['file-text', 0xf0354],
  'contributing.md': ['file-text', 0xf0354],
  'readme.md': ['file-text', 0xf0354],
  'todo.md': ['file-text', 0xf0354],
  license: ['file-lock', 0xe60a],
  'license.md': ['file-lock', 0xf0354],
  'license.txt': ['file-lock', 0xf09aa],
  dockerfile: ['file-config', 0xf0868],
  makefile: ['file-config', 0xf1064],
  'cmakelists.txt': ['file-config', 0xf1064],
  justfile: ['file-config', 0xf05b7],
  gemfile: ['file-package', 0xf0d2d],
  rakefile: ['file-code', 0xf0d2d],
  'cargo.toml': ['file-package', 0xe6b2],
  'cargo.lock': ['file-lock', 0xe6b2],
  'pyproject.toml': ['file-package', 0xe6b2],
  'requirements.txt': ['file-package', 0xf160e],
  'go.mod': ['file-package', 0xf0afa],
  'go.sum': ['file-lock', 0xf07d3],
  'package.json': ['file-package', 0xf0626],
  'package-lock.json': ['file-lock', 0xf0626],
  'tsconfig.json': ['file-config', 0xf0626],
  'pnpm-lock.yaml': ['file-lock', 0xe6a8],
  'yarn.lock': ['file-lock', 0xe6a8],
  'bun.lock': ['file-lock', 0xf0214],
  'uv.lock': ['file-lock', 0xf0214],
  '.gitignore': ['file-git', 0xf02a2],
  '.gitmodules': ['file-git', 0xf0493],
  '.gitattributes': ['file-git', 0xf0214],
  '.editorconfig': ['file-config', 0xe652],
  '.prettierrc': ['file-config', 0xf0626],
  '.eslintrc': ['file-config', 0xf0626],
}

const EXTS: Record<string, Icon> = {
  lua: ['file-code', 0xe620],
  py: ['file-code', 0xe606],
  pyi: ['file-code', 0xe606],
  js: ['file-code', 0xe60c],
  mjs: ['file-code', 0xe60c],
  cjs: ['file-code', 0xe60c],
  ts: ['file-code', 0xe628],
  mts: ['file-code', 0xf0214],
  cts: ['file-code', 0xf0214],
  jsx: ['file-code', 0xe625],
  tsx: ['file-code', 0xe7ba],
  go: ['file-code', 0xe627],
  rs: ['file-code', 0xe68b],
  rb: ['file-code', 0xe791],
  php: ['file-code', 0xe608],
  java: ['file-code', 0xe738],
  kt: ['file-code', 0xf0214],
  swift: ['file-code', 0xf0214],
  cs: ['file-code', 0xf031b],
  c: ['file-code', 0xe61e],
  h: ['file-code', 0xf0af5],
  cpp: ['file-code', 0xe61d],
  cc: ['file-code', 0xe61d],
  cxx: ['file-code', 0xe61d],
  hpp: ['file-code', 0xf0af5],
  vue: ['file-code', 0xe6a0],
  svelte: ['file-code', 0xe697],
  qml: ['file-code', 0xf375],
  html: ['file-code', 0xe736],
  htm: ['file-code', 0xe736],
  css: ['file-code', 0xe6b8],
  scss: ['file-code', 0xf031c],
  graphql: ['file-code', 0xf20e],
  gql: ['file-code', 0xf20e],
  xml: ['file-code', 0xf05c0],
  json: ['file-json', 0xe60b],
  jsonc: ['file-json', 0xe60b],
  json5: ['file-json', 0xf0214],
  yaml: ['file-config', 0xe6a8],
  yml: ['file-config', 0xe6a8],
  toml: ['file-config', 0xe6b2],
  ini: ['file-config', 0xf0bc2],
  conf: ['file-config', 0xf0493],
  cfg: ['file-config', 0xf0214],
  env: ['file-config', 0xf0214],
  sh: ['file-terminal', 0xe795],
  bash: ['file-terminal', 0xe795],
  zsh: ['file-terminal', 0xe795],
  fish: ['file-terminal', 0xe795],
  ps1: ['file-terminal', 0xf0214],
  md: ['file-text', 0xf0354],
  markdown: ['file-text', 0xf0354],
  mdx: ['file-text', 0xf0214],
  txt: ['file-text', 0xf09aa],
  rst: ['file-text', 0xf0214],
  pdf: ['file-text', 0xeaeb],
  doc: ['file-text', 0xf0214],
  docx: ['file-text', 0xf0214],
  odt: ['file-text', 0xf0214],
  rtf: ['file-text', 0xf0214],
  sql: ['file-data', 0xe706],
  csv: ['file-data', 0xe64a],
  tsv: ['file-data', 0xf0214],
  parquet: ['file-data', 0xf0214],
  db: ['file-data', 0xf0214],
  sqlite: ['file-data', 0xf0214],
  xlsx: ['file-data', 0xf0214],
  svg: ['file-image', 0xf0721],
  jpg: ['file-image', 0xf0225],
  jpeg: ['file-image', 0xf0225],
  png: ['file-image', 0xe60d],
  gif: ['file-image', 0xf0d78],
  webp: ['file-image', 0xf021f],
  ico: ['file-image', 0xf0214],
  bmp: ['file-image', 0xf0214],
  avif: ['file-image', 0xf0214],
  mp4: ['file-video', 0xf022b],
  mkv: ['file-video', 0xf022b],
  mov: ['file-video', 0xf022b],
  webm: ['file-video', 0xf0214],
  avi: ['file-video', 0xf0214],
  mp3: ['file-audio', 0xf0223],
  wav: ['file-audio', 0xf0223],
  flac: ['file-audio', 0xf0223],
  ogg: ['file-audio', 0xf0214],
  m4a: ['file-audio', 0xf0214],
  zip: ['file-archive', 0xf05c4],
  gz: ['file-archive', 0xf05c4],
  xz: ['file-archive', 0xf05c4],
  tar: ['file-archive', 0xf05c4],
  tgz: ['file-archive', 0xf0214],
  bz2: ['file-archive', 0xf0214],
  '7z': ['file-archive', 0xf0214],
  rar: ['file-archive', 0xf0214],
  lock: ['file-lock', 0xf0214],
  pem: ['file-lock', 0xf0214],
  key: ['file-lock', 0xf0214],
  crt: ['file-lock', 0xf0214],
}

// An entry's icon on either surface: a link's, a folder's (a repo's GitHub logo; a hidden folder's
// outline on the desktop, an open folder's own Nerd glyph), a memory file's brain, else its name's or
// extension's.
export function iconOf(n: FileNode, isRepo: boolean, open: boolean): Icon {
  if (n.kind === 'link') return ['file-link', 0xf481]
  if (n.kind === 'dir') return isRepo ? ['github', 0xf09b] : [n.hidden ? 'folder-line' : 'folder', open ? 0xe5fe : 0xe5ff]
  if (isMemory(n)) return ['brain', BRAIN_CP]
  const lower = n.name.toLowerCase()
  const named = NAMES[lower]
  if (named) return named
  const dot = lower.lastIndexOf('.')
  return (dot >= 0 ? EXTS[lower.slice(dot + 1)] : undefined) ?? DEFAULT
}

export function fileIcon(n: FileNode, open: boolean, isRepo: boolean): string {
  return cp(iconOf(n, isRepo, open)[1])
}

export const GIT_COLOR: Record<string, string> = {
  A: 'ansi256(2)',
  '?': 'ansi256(2)',
  R: 'ansi256(4)',
  C: 'ansi256(4)',
  M: 'ansi256(3)',
  T: 'ansi256(3)',
}

const PRIORITY = ['U', 'D', 'M', 'T', 'R', 'C', 'A', '?']

export function stronger(a: string | undefined, b: string): string {
  if (!a) return b
  return PRIORITY.indexOf(b) < PRIORITY.indexOf(a) ? b : a
}
