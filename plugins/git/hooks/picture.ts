// The pictures the Git pane draws: one row's slice of the graph (an SVG on the desktop, glyphs on the
// terminal), from the segments graph.ts lays out, the rounded chip buttons (drawn.ts's outline), and the
// pills that mark a PR's review state and a commit's branches.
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
// `flash` lays the accent over it twice in FLASH_S and leaves the plain look: the Commit tab's chip as a
// double-click fills it. The Svg's key carries the fill's count, so each fill draws a new picture and the
// animation starts again.
export const FLASH_S = 1.2
const flashRect = (w: number) => `<rect x="0.5" y="0.5" width="${w - 1}" height="${BUTTON_PX - 1}" rx="6" fill="#d97757" opacity="0"><animate attributeName="opacity" values="0;0.6;0;0.6;0" keyTimes="0;0.25;0.5;0.75;1" dur="${FLASH_S}s" begin="0s" fill="freeze"/></rect>`
export function chipSvg(label: string, lit: boolean, over: boolean, flash = false): string {
  const w = chipWidth(label)
  const text = textPx(label, 12)
  const fill = lit ? `<rect x="0.5" y="0.5" width="${w - 1}" height="${BUTTON_PX - 1}" rx="6" fill="#8080803d"/>` : ''
  const glow = flash ? flashRect(w) : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${BUTTON_PX}" viewBox="0 0 ${w} ${BUTTON_PX}"><style>.t{fill:#3a3a3c}@media (prefers-color-scheme: dark){.t{fill:#d4d4d8}}</style>${fill}${glow}${outline(w, over)}<text class="t" x="${CHIP_PAD}" y="14" font-family="${FONT}" font-size="12"${lit ? ' font-weight="600"' : ''} textLength="${text.toFixed(1)}" lengthAdjust="spacing">${esc(label)}</text></svg>`
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')

// A pill's colour: its ink in light mode and in dark mode (the tint behind is the same ink, faint), and
// `faint` for one that reads as set aside (a draft).
export type Tone = { light: string; dark: string; faint?: true }
export const PILL_PX = 18
const PILL_PAD = 7
export const pillWidth = (label: string) => Math.ceil(textPx(label, 11)) + PILL_PAD * 2
// A small rounded pill, filled faintly in its colour, its word in the colour: a PR's review state, a
// commit's branch.
// Ramzi's patch: a count (↑2, ↓67 behind main) as text in a picture with its own <title>, drawn
// interactive, so the app shows the title as the browser's own tooltip: it floats over the page,
// moves nothing and covers nothing clickable (Build-13 in building.md). A clear rect under the text
// takes the pointer over the whole count, not only its glyphs.
export function countSvg(text: string, tone: Tone, tip: string, size: number): { source: string; w: number; h: number } {
  const w = Math.ceil(textPx(text, size)) + 2
  const h = Math.round(size * 1.5)
  const source = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><style>.t{fill:${tone.light}}@media (prefers-color-scheme: dark){.t{fill:${tone.dark}}}</style><g><title>${esc(tip)}</title><rect x="0" y="0" width="${w}" height="${h}" fill="#000" fill-opacity="0"/><text class="t" x="1" y="${(h * 0.72).toFixed(1)}" font-family="${FONT}" font-size="${size}" textLength="${(w - 2).toFixed(1)}" lengthAdjust="spacing">${esc(text)}</text></g></svg>`
  return { source, w, h }
}

export function pillSvg(label: string, tone: Tone): string {
  const w = pillWidth(label)
  const text = textPx(label, 11)
  const op = tone.faint ? ' opacity="0.6"' : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${PILL_PX}" viewBox="0 0 ${w} ${PILL_PX}"><style>.p{fill:${tone.light}}.t{fill:${tone.light}}@media (prefers-color-scheme: dark){.p{fill:${tone.dark}}.t{fill:${tone.dark}}}</style><g${op}><rect class="p" x="0" y="0" width="${w}" height="${PILL_PX}" rx="${PILL_PX / 2}" fill-opacity="0.16"/><text class="t" x="${PILL_PAD}" y="12.5" font-family="${FONT}" font-size="11" font-weight="600" textLength="${text.toFixed(1)}" lengthAdjust="spacing">${esc(label)}</text></g></svg>`
}
