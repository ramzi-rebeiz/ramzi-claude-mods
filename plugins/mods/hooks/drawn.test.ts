import { expect, test } from 'claude-code/testing'
import { BUTTON_PX, COL_PX, EYE_OFF, EYE_ON, EYE_PX, eyeSvg, HOVER_FILL, OUTLINE, outline, textPx } from './drawn'

// Ramzi's patch: drawn.ts is the one copy of the drawn controls that the Mods pane, the Tasks band and
// File Tree's strip carry (scripts/check-mods.py SHARED), so their look is tested here once.

test('a button outline is the style guide\'s rounded rect, grey only under the pointer', () => {
  expect(outline(26, false)).toBe(`<rect x="0.5" y="0.5" width="25" height="19" rx="6" fill="none" stroke="${OUTLINE}"/>`)
  expect(outline(24, true)).toBe(`<rect x="0.5" y="0.5" width="23" height="19" rx="6" fill="${HOVER_FILL}" stroke="${OUTLINE}"/>`)
  expect([OUTLINE, HOVER_FILL, BUTTON_PX, EYE_PX, COL_PX]).toEqual(['#80808080', '#8080802e', 20, 26, 8.6])
})

test('an eye button is 26 by 20, open while shown, crossed out while hidden, and wider with its extra', () => {
  const shown = eyeSvg(true, false)
  expect(shown).toContain('width="26" height="20" viewBox="0 0 26 20"')
  expect(shown).toContain(EYE_ON)
  expect(shown).not.toContain(HOVER_FILL)
  const hidden = eyeSvg(false, true)
  expect(hidden).toContain(EYE_OFF)
  expect(hidden).toContain(`fill="${HOVER_FILL}"`)
  const wide = eyeSvg(true, false, 56, '<text>chat</text>')
  expect(wide).toContain('width="56" height="20"')
  expect(wide).toContain('width="55" height="19"')
  expect(wide.endsWith('<text>chat</text></svg>')).toBe(true)
})

test('a text\'s estimated width takes each letter\'s own width, a little wider than Helvetica', () => {
  expect(textPx('', 12)).toBe(0)
  expect(Math.round(textPx('il', 10) * 10)).toBe(47)
  expect(Math.round(textPx('ab', 10) * 10)).toBe(117)
  expect(Math.round(textPx('MW', 10) * 10)).toBe(187)
  // A file name's estimate sits just over its width in Liberation Sans at 12 px as Chrome measured it
  // (58.0 px), never a quarter over as the three-width guess was (74.4 px), which stretched the chips.
  expect(textPx('register.tsx', 12)).toBeGreaterThan(58)
  expect(textPx('register.tsx', 12)).toBeLessThan(58 * 1.08)
  expect(textPx('é', 10)).toBe(textPx('0', 10))
})
