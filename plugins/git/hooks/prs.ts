// The PRs tab's list as data: its columns, what each says, how the cards filter and sort, and the words
// a card draws. Every column sorts from the Sort by picker (its order a toggle beside it), and every
// column filters: the Search box matches every column's text, `column:text` narrows to one
// (`branch:dc-`, `review:required`), and a figure column takes `<` or `>` (`age:>7`, `behind:>0`); the
// Repo, Review and CI pickers are the same filter as a list.
import type { Ci, ColumnId, Filters, PrRow, Review, Sort } from '../types'

export type Column = { id: ColumnId; label: string; numeric: boolean }
export const COLUMNS: readonly Column[] = [
  { id: 'session', label: 'Session', numeric: false },
  { id: 'repo', label: 'Repo', numeric: false },
  { id: 'branch', label: 'Branch', numeric: false },
  { id: 'pr', label: 'PR', numeric: true },
  { id: 'about', label: 'About', numeric: false },
  { id: 'review', label: 'Review', numeric: false },
  { id: 'ci', label: 'CI', numeric: false },
  { id: 'age', label: 'Age', numeric: true },
  { id: 'activity', label: 'Active', numeric: true },
  { id: 'main', label: 'Behind main', numeric: true },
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
    case 'session':
      return row.session || '—'
    case 'repo':
      return row.repo
    case 'branch':
      return row.head
    case 'pr':
      return `#${row.number}`
    case 'about':
      return row.title
    case 'review':
      return REVIEW_LABEL[row.review]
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
// Ramzi's patch: Review sorts by whose move it is, the reds first: Changes requested, Re-review
// requested, Approval required, Changes approved, Draft.
const REVIEW_RANK: Record<Review, number> = { 'changes asked': 0, 're-review': 1, waiting: 2, approved: 3, draft: 4 }
const sortKey = (row: PrRow, id: ColumnId, now: number): string | number => {
  if (id === 'review') return REVIEW_RANK[row.review]
  const col = COLUMNS.find(c => c.id === id)
  return col?.numeric ? figure(row, id, now) : cellText(row, id, now).toLowerCase()
}

export const ALL = ''
export const REVIEWS: readonly Review[] = ['changes asked', 're-review', 'waiting', 'approved', 'draft']
export const CIS: readonly Ci[] = ['passing', 'failing', 'running', 'none']

// One term of the search: `col:text`, `col:>n`, or plain text matched against every column.
type Term = { col: ColumnId | 'ahead' | 'behind' | null; op: '' | '<' | '>'; text: string }
const ALIASES: Record<string, ColumnId | 'ahead' | 'behind'> = { project: 'session', title: 'about', active: 'activity', vs: 'main', ahead: 'ahead', behind: 'behind', number: 'pr' }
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
// A pick in Sort by: the column sorts in its own first order (newest PR first, most recent first); the
// same column again keeps the order the toggle set.
export function sortBy(sort: Sort, col: ColumnId): Sort {
  return sort.col === col ? sort : { col, desc: col === 'pr' }
}
// The order toggle beside it turns the sort round.
export const turnSort = (sort: Sort): Sort => ({ col: sort.col, desc: !sort.desc })

// ---- The words of a PR card, alike on every surface ----

// Ramzi's patch: GitHub's own words for a PR's state, as its merge box shows them, and Re-review
// requested where GitHub still says Changes requested though the PR is back with the reviewer.
export const REVIEW_LABEL: Record<Review, string> = { approved: 'Changes approved', 'changes asked': 'Changes requested', 're-review': 'Re-review requested', waiting: 'Approval required', draft: 'Draft' }
export const ciMark = (c: Ci) => (c === 'passing' ? '✓' : c === 'failing' ? '✗' : c === 'running' ? '●' : '')
export const behindText = (row: PrRow) => (row.behind ? `${row.behind} behind main` : '')
export const aheadText = (row: PrRow) => (row.ahead ? `${row.ahead} ahead` : '')
export const agesText = (row: PrRow, now: number) => `${ago(row.created, now)} old · active ${ago(row.updated, now)} ago`
// Ramzi's patch: by Review, the reds first.
export const DEFAULT_SORT: Sort = { col: 'review', desc: false }
