// The pictures the Git pane draws: one row's slice of the graph (an SVG on the desktop, glyphs on the
// terminal), from the segments graph.ts lays out, and the rounded chip buttons (drawn.ts's outline).
import { BUTTON_PX, outline, textPx } from './drawn'
import type { Seg } from '../types'

// A lane's column is this wide and a row this tall, in CSS px: the desktop draws a row 24 px tall.
export const LANE_PX = 14
export const ROW_PX = 24
const MID = ROW_PX / 2
const NODE_R = 4
const DIM = 0.32

const x = (col: number) => col * LANE_PX + LANE_PX / 2
const yOf = (at: 0 | 1 | 2) => (at === 0 ? 0 : at === 1 ? MID : ROW_PX)

export const sliceWidth = (cols: number) => Math.max(1, cols) * LANE_PX

// One row's slice: the lines passing through, the curves into and out of its node, and the node.
// `picked`: the commit the next message names, ringed.
export function rowSvg(cols: number, segs: readonly Seg[], picked = false): string {
  const w = sliceWidth(cols)
  const body: string[] = []
  const style = (s: { color: string; dash?: true; dim?: true }) => `stroke="${s.color}" stroke-width="2" fill="none"${s.dash ? ' stroke-dasharray="3 3"' : ''}${s.dim ? ` opacity="${DIM}"` : ''}`
  for (const s of segs) {
    if (s.t === 'v') body.push(`<line x1="${x(s.c)}" y1="${yOf(s.from)}" x2="${x(s.c)}" y2="${yOf(s.to)}" ${style(s)}/>`)
    else if (s.t === 'cu') {
      const [y1, y2] = s.upper ? [0, MID] : [MID, ROW_PX]
      body.push(`<path d="M${x(s.a)} ${y1} C${x(s.a)} ${y1 + (y2 - y1) * 0.6} ${x(s.b)} ${y1 + (y2 - y1) * 0.4} ${x(s.b)} ${y2}" ${style(s)}/>`)
    }
  }
  for (const s of segs) {
    if (s.t !== 'n') continue
    const op = s.dim ? ` opacity="${DIM}"` : ''
    if (s.head) body.push(`<circle cx="${x(s.c)}" cy="${MID}" r="${NODE_R + 2.5}" fill="none" stroke="${s.color}" stroke-width="1.5"${op}/>`)
    body.push(s.merge ? `<circle cx="${x(s.c)}" cy="${MID}" r="${NODE_R - 0.5}" fill="#ffffff" stroke="${s.color}" stroke-width="2"${op}/>` : `<circle cx="${x(s.c)}" cy="${MID}" r="${NODE_R}" fill="${s.color}"${op}/>`)
    if (picked) body.push(`<circle cx="${x(s.c)}" cy="${MID}" r="${NODE_R + 5}" fill="none" stroke="#d97757" stroke-width="2"/>`)
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${ROW_PX}" viewBox="0 0 ${w} ${ROW_PX}">${body.join('')}</svg>`
}

// The same row in glyphs, two cells a column, for the terminal.
export function rowGlyphs(cols: number, segs: readonly Seg[]): string {
  const cells = Array.from({ length: Math.max(1, cols) * 2 }, () => ' ')
  const put = (col: number, ch: string) => {
    if (col * 2 < cells.length) cells[col * 2] = ch
  }
  for (const s of segs) {
    if (s.t === 'v') put(s.c, s.dash ? '┊' : '│')
    else if (s.t === 'cu') {
      const [lo, hi] = s.a < s.b ? [s.a, s.b] : [s.b, s.a]
      for (let k = lo * 2 + 1; k < hi * 2; k++) if (cells[k] === ' ') cells[k] = '─'
      // Into a node from the right (╯) or left (╰); out of one to the right (╮) or left (╭).
      const far = s.upper ? s.a : s.b
      put(far, s.upper ? (s.a > s.b ? '╯' : '╰') : s.b > s.a ? '╮' : '╭')
    }
  }
  for (const s of segs) if (s.t === 'n') put(s.c, s.merge ? '◎' : s.head ? '◉' : '●')
  return cells.join('').replace(/\s+$/, '')
}

const FONT = "-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',sans-serif"
const CHIP_PAD = 8
// A chip button's width for its text at 12 px.
export const chipWidth = (label: string) => Math.ceil(textPx(label, 12)) + CHIP_PAD * 2
// A chip: the rounded outline around its text, the text sized to the measured width (style-guide.md,
// Chips). `lit` fills it, the look of a tab or a toggle that is on; `over` is its look under the pointer.
export function chipSvg(label: string, lit: boolean, over: boolean): string {
  const w = chipWidth(label)
  const text = textPx(label, 12)
  const fill = lit ? `<rect x="0.5" y="0.5" width="${w - 1}" height="${BUTTON_PX - 1}" rx="6" fill="#8080803d"/>` : ''
  const esc = label.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${BUTTON_PX}" viewBox="0 0 ${w} ${BUTTON_PX}"><style>.t{fill:#3a3a3c}@media (prefers-color-scheme: dark){.t{fill:#d4d4d8}}</style>${fill}${outline(w, over)}<text class="t" x="${CHIP_PAD}" y="14" font-family="${FONT}" font-size="12"${lit ? ' font-weight="600"' : ''} textLength="${text.toFixed(1)}" lengthAdjust="spacing">${esc}</text></svg>`
}
