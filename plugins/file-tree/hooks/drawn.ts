// ---- Drawn controls ----
// Ramzi's patch: every mod that draws a button on the desktop carries this same file
// (scripts/check-mods.py SHARED), so each rounded button, eye and estimated text width is drawn one
// way in every mod (style-guide.md, Controls and Sizes).

// A button is one text row tall; an eye button is this wide.
export const BUTTON_PX = 20
export const EYE_PX = 26
// The outline, its grey fill under the pointer, and the eye's stroke.
export const OUTLINE = '#80808080'
export const HOVER_FILL = '#8080802e'
export const EYE_INK = '#85858c'
// The desktop draws about 8.6 CSS px a column (measured on its pane): a picture sized from columns
// uses it.
export const COL_PX = 8.6

// Lucide's eye and eye-off, on its 24 grid.
export const EYE_ON = '<path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/>'
export const EYE_OFF = '<path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/>'

// A button's rounded outline, `w` by `h`, with no fill; `over` fills it grey, its look under the pointer.
export function outline(w: number, over: boolean, h = BUTTON_PX): string {
  return `<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="6" fill="${over ? HOVER_FILL : 'none'}" stroke="${OUTLINE}"/>`
}

// An eye button as one picture: the outline, the eye (open while shown, crossed out while hidden) at
// its left, and `extra` after it in a wider button (Tasks' "chat").
export function eyeSvg(shown: boolean, over: boolean, w = EYE_PX, extra = ''): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${BUTTON_PX}" viewBox="0 0 ${w} ${BUTTON_PX}">${outline(w, over)}<g transform="translate(6 3) scale(0.5833)" fill="none" stroke="${EYE_INK}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${shown ? EYE_ON : EYE_OFF}</g>${extra}</svg>`
}

// The width of each printable ASCII character, space to ~, in thousandths of an em: Helvetica's, which
// Arial and Liberation Sans share, measured in Chrome. A rough three-width guess overshot lowercase
// names by about a quarter, and the chips' textLength then stretched their letters.
const ASCII_EM = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584]
// The desktop's system sans (San Francisco, Segoe UI) sets a little wider than Helvetica, so the
// estimate errs that way: a picture's spare pixel is invisible, a short one squeezes the letters.
const SYSTEM_SANS = 1.05

// The width in px of `s` in the system sans at `size` px; a character outside ASCII counts as a digit.
// Ramzi's patch: the one tooltip every mod draws (style-guide.md's Tooltips). It wraps a picture's
// markup so the picture carries `tip` as its <title>, over a clear rect so the whole picture takes
// the pointer; draw the Svg with `isInteractive`, and the app shows the title as the browser's own
// tooltip: over everything, cut by no pane, moving nothing, gone when the pointer leaves. The
// browser waits about half a second before showing it; no mod can change that.
export function withTip(svg: string, tip: string): string {
  const title = tip.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  return svg.replace(/^(<svg[^>]*>)/, `$1<g><title>${title}</title><rect width="100%" height="100%" fill="#000" fill-opacity="0"/>`).replace(/<\/svg>\s*$/, '</g></svg>')
}

export function textPx(s: string, size: number): number {
  return [...s].reduce((n, ch) => n + (ASCII_EM[ch.charCodeAt(0) - 32] ?? 556), 0) / 1000 * size * SYSTEM_SANS
}
