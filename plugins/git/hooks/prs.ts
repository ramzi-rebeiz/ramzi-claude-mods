// The PRs tab's table as data: its columns, what each cell says, and how the rows filter and sort.
// Every column sorts from its header, and every column filters: the Search box matches every column's
// text, `column:text` narrows to one (`branch:dc-`, `review:changes`), and a figure column takes
// `<` or `>` (`age:>7`, `behind:>0`); the Repo, Review and CI pickers are the same filter as a list.
import type { Ci, ColumnId, Filters, PrRow, Review, Sort } from '../types'

export type Column = { id: ColumnId; label: string; width: number; numeric: boolean }
export const COLUMNS: readonly Column[] = [
  { id: 'repo', label: 'Repo', width: 18, numeric: false },
  { id: 'branch', label: 'Branch', width: 16, numeric: false },
  { id: 'pr', label: 'PR', width: 6, numeric: true },
  { id: 'about', label: 'About', width: 40, numeric: false },
  { id: 'review', label: 'Review', width: 14, numeric: false },
  { id: 'ci', label: 'CI', width: 9, numeric: false },
  { id: 'age', label: 'Age', width: 6, numeric: true },
  { id: 'activity', label: 'Active', width: 8, numeric: true },
  { id: 'main', label: 'vs main', width: 10, numeric: true },
]

const DAY = 86_400_000
// "3d", "5h", "12m": how long ago, in the largest whole unit.
export function ago(ms: number, now: number): string {
  const d = Math.max(0, now - ms)
  if (d >= DAY) return `${Math.floor(d / DAY)}d`
  if (d >= 3_600_000) return `${Math.floor(d / 3_600_000)}h`
  return `${Math.max(0, Math.floor(d / 60_000))}m`
}
export const aheadBehindText = (ahead: number | null, behind: number | null) => (ahead === null ? '—' : behind === null ? `${ahead}↑ ?↓` : `${ahead}↑ ${behind}↓`)

// What a cell says, as the table draws it and as the search reads it.
export function cellText(row: PrRow, id: ColumnId, now: number): string {
  switch (id) {
    case 'repo':
      return row.repo
    case 'branch':
      return row.head
    case 'pr':
      return `#${row.number}`
    case 'about':
      return row.title
    case 'review':
      return row.review
    case 'ci':
      return row.ci === 'none' ? '—' : row.ci
    case 'age':
      return ago(row.created, now)
    case 'activity':
      return ago(row.updated, now)
    case 'main':
      return aheadBehindText(row.ahead, row.behind)
  }
}
// What a figure column compares and sorts by: days for the two ages, behind for vs main.
function figure(row: PrRow, id: ColumnId, now: number, sub = ''): number {
  if (id === 'pr') return row.number
  if (id === 'age') return (now - row.created) / DAY
  if (id === 'activity') return (now - row.updated) / DAY
  if (id === 'main') return sub === 'ahead' ? (row.ahead ?? -1) : (row.behind ?? -1)
  return 0
}
const sortKey = (row: PrRow, id: ColumnId, now: number): string | number => {
  const col = COLUMNS.find(c => c.id === id)
  return col?.numeric ? figure(row, id, now) : cellText(row, id, now).toLowerCase()
}

export const ALL = ''
export const REVIEWS: readonly Review[] = ['approved', 'changes asked', 'waiting', 'draft']
export const CIS: readonly Ci[] = ['passing', 'failing', 'running', 'none']

// One term of the search: `col:text`, `col:>n`, or plain text matched against every column.
type Term = { col: ColumnId | 'ahead' | 'behind' | null; op: '' | '<' | '>'; text: string }
const ALIASES: Record<string, ColumnId | 'ahead' | 'behind'> = { title: 'about', active: 'activity', vs: 'main', ahead: 'ahead', behind: 'behind', number: 'pr' }
export function parseQuery(query: string): Term[] {
  return query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(word => {
      const m = /^([a-z]+):(.*)$/i.exec(word)
      const name = m?.[1]?.toLowerCase() ?? ''
      const col = (COLUMNS.find(c => c.id === name || c.label.toLowerCase() === name)?.id ?? ALIASES[name] ?? null) as Term['col']
      if (!m || !col) return { col: null, op: '' as const, text: word.toLowerCase() }
      const rest = m[2] ?? ''
      const op = rest.startsWith('>') ? '>' : rest.startsWith('<') ? '<' : ''
      return { col, op, text: (op ? rest.slice(1) : rest).toLowerCase() }
    })
}
function matches(row: PrRow, term: Term, now: number): boolean {
  if (!term.col) return COLUMNS.some(c => cellText(row, c.id, now).toLowerCase().includes(term.text))
  if (term.op) {
    const n = Number(term.text.replace(/[a-z]+$/, ''))
    if (!Number.isFinite(n)) return true
    const v = term.col === 'ahead' || term.col === 'behind' ? figure(row, 'main', now, term.col) : figure(row, term.col, now)
    return term.op === '>' ? v > n : v < n
  }
  if (term.col === 'ahead' || term.col === 'behind') return String(figure(row, 'main', now, term.col)) === term.text
  return cellText(row, term.col, now).toLowerCase().includes(term.text)
}

export function tableRows(rows: readonly PrRow[], o: { query: string; filters: Filters; sort: Sort; now: number }): PrRow[] {
  const terms = parseQuery(o.query)
  const kept = rows.filter(
    r =>
      (!o.filters.repo || r.slug === o.filters.repo) &&
      (!o.filters.review || r.review === o.filters.review) &&
      (!o.filters.ci || r.ci === o.filters.ci) &&
      terms.every(t => matches(r, t, o.now)),
  )
  const dir = o.sort.desc ? -1 : 1
  return kept.sort((a, b) => {
    const ka = sortKey(a, o.sort.col, o.now)
    const kb = sortKey(b, o.sort.col, o.now)
    return (ka < kb ? -1 : ka > kb ? 1 : 0) * dir || b.updated - a.updated
  })
}
// A header press: the column it names sorts, a second press turns it round.
export function nextSort(sort: Sort, col: ColumnId): Sort {
  return sort.col === col ? { col, desc: !sort.desc } : { col, desc: col === 'activity' || col === 'age' ? false : col === 'pr' }
}
export const DEFAULT_SORT: Sort = { col: 'activity', desc: false }
