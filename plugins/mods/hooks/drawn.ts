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

// A rough width in px of `s` in the system sans at `size` px: narrow punctuation, wide capitals.
export function textPx(s: string, size: number): number {
  return [...s].reduce((n, ch) => n + (/[\s.,:;'|!il1()[\]]/.test(ch) ? 0.3 : /[A-Zmw@%]/.test(ch) ? 0.72 : 0.56) * size, 0)
}
