# Style guide for the mods

How every mod here looks and behaves, from Ramzi's feedback, with the patterns that build it.
[CLAUDE.md](CLAUDE.md)'s Mods-7 says to follow it. Read it before drawing a button, a pane, a band
row or a tooltip, and keep a new pattern here once Ramzi settles on it.

## Controls

- **Buttons** are a rounded outline with no fill, 20 px tall (one text row), that greys under the
  pointer. Draw the outline in the picture: on the desktop a Box border takes a row above and
  below, and a Box cannot round its corners. The outline is
  `<rect x="0.5" y="0.5" width="W-1" height="19" rx="6" fill="none" stroke="#80808080"/>`.
  Sizes in use: an eye 26×20, an icon button 24×20 (a 14 px icon), a chip as wide as its text.
- **Hover grey stays inside the outline, and comes from a redraw.** Under the pointer the control
  draws its own picture again with the outline filled `#8080802e`. Its click layer reports the
  pointer: `hit.tsx` (Mods, Tasks and Agents) and File Tree's `button.tsx` post `{ over }` on enter
  and leave, and a `ui.message` hook keeps which control is under the pointer and redraws. Never
  use `hover={{ backgroundColor }}` on a Box around a rounded control (its square corners stick out
  past the outline), and never reveal a grey copy laid over the control, whether by a hidden Box or
  a hover `scope`: in the band above the prompt the app drew such copies offset, as an oval above
  the eye, and a `scope` group showed nothing at all.
- **A picture takes no press on the desktop.** Lay that transparent click layer over it, absolute
  at 0/0/0/0; it posts `{ press: true }`, which a `ui.message` hook handles.
- **Paint order is the order drawn** (there is no z-index; a later absolute Box paints over an
  earlier one). Draw the picture first, then its click layer.
- **Eyes** show or hide something: Lucide's eye, open while shown and crossed out while hidden, in
  the 26×20 outline, the eye stroked `#85858c`. Every eye is that one picture. An eye that hides a
  band row (the File Tree strip, the Tasks bar) leads its row, on the left. An eye has no tooltip:
  its grey under the pointer is the whole cue.
- **Chips** (File Tree's referenced files) are buttons too: one picture with the outline, the tree's
  own icon and colour for the entry (`entry.ts`), and the name as SVG text. Size the picture from
  the name's estimated width and set `textLength` to that width, so the outline always hugs the
  text. While the pointer is on the icon the chip redraws grey with an ✕ for the icon; a click
  there unselects the entry. The click layer covers the icon alone, so the name never unselects.
- **No redundant controls**: no Hide button in a pane (its tab's ✕ closes it), no line that repeats
  what a list already marks, no pane-wide expand where a per-item arrow will do.

## Tooltips

- A button in a pane has one, shown only while the pointer is on the control itself (a hidden Box
  under the control's keyed Box, revealed by `hover={{ display: 'flex' }}`; no hook runs).
- Not in the band above the prompt: there the app drew tooltips offset above the band. A band
  control's look under the pointer is its cue. Eyes have none anywhere.
- Draw it absolute, in the theme's inverse colours (`backgroundColor="text"`, text
  `color="inverseText"`), over the rows around it, never pushing rows down and never covered by
  another control (draw it last).
- It wraps within the room between its control and the pane's edge; it never runs past the edge.
  A path is the one exception: cut it at its start (`truncate-start`) to keep its own name.

## Layout

- **Compact rows.** Breathing room comes from spacing, not borders or rules: chips one text row tall
  with about 2 px between wrapped rows; cards three lines and a blank one.
- **One tint for a selected entry.** A tree row and the folder name above the tree take their
  background from one function (File Tree's `rowTint` in `look.tsx`): the cursor's tint, the
  selection's grey once picked, the hover grey under the pointer.
- **Controls never vanish when a pane narrows.** Fit them in pixels on the desktop (a 24 px icon,
  about 7 px a name letter), not whole columns, which overstate both. Cut a long name at its start,
  keeping at most 70 px for it, and fold the controls that do not fit, least needed first, behind a
  ⋯ button whose list shows each one with what it does and acts as it would (File Tree's
  `toolbar.tsx`).
- **A bar fills its row.** A progress bar runs nearly to the row's right edge, with its % at the far
  right, kept off the edge by about the gap between the bar and the %.
- **Sizes.** The desktop draws about 8.6 CSS px a column and 24 px a row. `bodyColumns`,
  `bodyRows` and scroll offsets count code-font cells. Size a picture from the columns at 8.6 px,
  and measure rows with a Client (File Tree's `fit.tsx`) when they must fit exactly; until it has
  measured, guess short (a row is about 1.4 cells), since an over-count puts the last rows past the
  end of the scroll.
- **A header stays put.** Above a list that scrolls, draw the list's own window of rows and move it
  on `ui.scroll` by `e.by`, returning `{}` so the pane itself never moves. Draw the pane one row
  taller than the body (a spare row at the end): with nothing to scroll, the app sends no wheel to
  `ui.scroll` at all (File Tree 0.19.0 could not scroll). Never lay a copy of the header over the
  scrolled pane (File Tree 0.17's stuck copy trailed the scroll).
- **A section scrolls on its own** (Context Inventory's Context files, 15 rows): a window of rows
  with a thin rounded scroll bar drawn at its right. A Client never hears the wheel, so a hover
  Client over the section reports enter and leave, and the pane's `ui.scroll` moves the window only
  while the pointer is over it.
- **Quiet headings** ("Running · 1", "▾ Finished · 3"), never bright full-width bars.

## Colour, motion and words

- **Colours**: theme keys or translucent colours, so a pane reads in light and dark mode. Inside a
  picture, use a `prefers-color-scheme` style for text. A Fable model is purple (`✦ Fable`); every
  crab is Claude's orange, told apart by costume.
- **Motion**: every loop ends where it starts. Keep the sparkles, the glow on the step under way and
  the sweep on progress bars.
- **Words**: steps, not tool calls; no figure Ramzi did not ask for (no ctx %).

## Behaviour

- **Selecting is referencing.** What is selected in File Tree is what the next message's note names
  and what the strip above the prompt shows. Anything that selects must keep the three in step.
