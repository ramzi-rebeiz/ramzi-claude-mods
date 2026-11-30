# Style guide for the mods

How every mod here looks and behaves, from Ramzi's feedback, with the patterns that build it.
Mods-7 in [CLAUDE.md](CLAUDE.md) says when to read it and when to add to it.

## Controls

- **Buttons** are a rounded outline with no fill, 20 px tall (one text row), that greys under the
  pointer. Draw the outline in the picture: on the desktop a Box border takes a row above and
  below, and a Box cannot round its corners. The outline is
  `<rect x="0.5" y="0.5" width="W-1" height="19" rx="6" fill="none" stroke="#80808080"/>`.
  Sizes in use: an eye 26×20, an icon button 24×20 (a 14 px icon), a chip as wide as its text.
- **Hover grey stays inside the outline, and shows at once.** Draw both looks in the control's keyed
  Box: a blank picture in the flow holding the room, then the plain look and the hover look (the
  outline filled `#8080802e`) each in an unkeyed absolute layer at 0/0/0/0 that centres its picture.
  The plain layer has `hover={{ top: -999, bottom: 999 }}`; the hover layer starts there and has
  `hover={{ top: 0, bottom: 0 }}`. The surface swaps them with no hook (a hover may move an absolute
  Box, never hide one). One helper per mod draws it: Mods' `hitBox`, Tasks' `eyeChip`, File Tree's
  `twoLooks`. Never use `hover={{ backgroundColor }}` around a rounded control (square corners
  stick out), a hover `scope` group (showed nothing), a copy laid over an in-flow picture (drew
  offset, an oval above the band's eye), or a redraw on the click layer's pointer report (came a
  beat late).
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
  text. Anywhere on the chip, the pointer greys the whole chip with an ✕ for the icon, and a click
  unselects the entry.
- **No redundant controls**: no Hide button in a pane (its tab's ✕ closes it), no line that repeats
  what a list already marks, no pane-wide expand where a per-item arrow will do.

## Tooltips

- A button in a pane has one, shown only while the pointer is on the control itself (a hidden Box
  under the control's keyed Box, revealed by `hover={{ display: 'flex' }}`; no hook runs).
- Not in the band above the prompt: there the app drew tooltips offset above the band. A band
  control's look under the pointer is its cue.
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
- **A list scrolls in its own window of rows**, moved by the plugin, so a header above it stays put
  and a section can scroll apart from the pane. The app sends the wheel to `ui.scroll` only in a
  direction the pane itself could move (exactly the body's height got no wheel, File Tree 0.19.0;
  one spare row at the end got it downward only, 0.20.0). So draw a blank row above the top and
  one past the end, hold the pane on the row under the top blank one (`$.ui.scroll` to the first
  row's key once it is elsewhere, and every tick handed on with that offset), and move the window
  three rows a tick. Never lay a copy of the header over the scrolled pane (File Tree 0.17's stuck
  copy trailed the scroll). File Tree's `deskscroll.ts` and Context Inventory's Context files are
  the two that do it.
- **A section's window** (Context files, 15 rows) draws a thin rounded scroll bar at its right that
  a press or a drag moves. A Client never hears the wheel, so a hover Client over the section
  reports enter, leave and presses on the bar, and the pane's `ui.scroll` moves the window only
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
