# Style guide for the mods

How every mod here looks and behaves, from Ramzi's feedback, with the patterns that build it.
Mods-7 in [CLAUDE.md](CLAUDE.md) says when to read it and when to add to it.

## Controls

- **Buttons** are a rounded outline with no fill, 20 px tall (one text row), that greys under the
  pointer. Draw the outline in the picture: on the desktop a Box border takes a row above and
  below, and a Box cannot round its corners. The outline is
  `<rect x="0.5" y="0.5" width="W-1" height="19" rx="6" fill="none" stroke="#80808080"/>`.
  Sizes in use: an eye 26×20, an icon button 24×20 (a 14 px icon), a chip as wide as its text.
  Every mod that draws one takes the outline, its grey, the eye, a text's estimated width and the
  px a column from its copy of `hooks/drawn.ts` (one byte-identical file, Mods-8).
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
- **A cloud session draws no Client.** A claude.ai cloud session's page loads no surface module, so
  a Client there prints the app's error over the rows. Where `CLAUDE_CODE_REMOTE_ENVIRONMENT_TYPE` is
  set, draw every control a click layer would take as a Button (its glyph or word, the pictures
  around it kept), pressed by its key through the same function the layer's message calls, and let
  its look under the pointer fall back to the Button's own. An eye or a switch drawn so names what
  its press does ("Show pane", "Hide bar", "Turn off"), never a state ("Open", "◉", "On"), which reads
  as a label rather than a control. A Button's press carries no modifier keys, so anything a
  ctrl- or shift-click does needs a toggle of its own there (File Tree's "Select several" /
  "Done selecting"). One helper per mod decides: `clientOf`
  in `platform.ts`, File Tree's `clicksOf` in `state.ts`. Keep a click layer spelled
  `<Client module="./x.tsx">`: the engine finds the surface modules by reading that off the source.
- **Paint order is the order drawn** (there is no z-index; a later absolute Box paints over an
  earlier one). Draw the picture first, then its click layer.
- **Eyes** show or hide something: Lucide's eye, open while shown and crossed out while hidden, in
  the 26×20 outline, the eye stroked `#85858c`. Every eye is that one picture. An eye that hides a
  band row (the File Tree strip, the Tasks bar) leads its row, on the left. An eye has no tooltip:
  its grey under the pointer is the whole cue.
- **Chips** (File Tree's referenced files) are buttons too: one picture with the outline, the tree's
  own icon and colour for the entry (`entry.ts`), and the name as SVG text. Size the picture from
  the name's width as `drawn.ts`'s `textPx` measures it (each letter's own width) and set
  `textLength` to it with `lengthAdjust="spacing"`, so the outline always hugs the text and only the
  gaps between letters give. Never `spacingAndGlyphs`, which widened the letters themselves: a
  rough width guess overshot lowercase names by a quarter and the chips read stretched. Anywhere
  on the chip, the pointer greys the whole chip with an ✕ for the icon, and a click unselects the
  entry.
- **Expand arrows** are a real chevron, drawn as a picture in the bold colour of what they open
  (the card's colour), greying with the bar they sit in under the pointer; never a text glyph,
  which the desktop drew as a sliver a pixel wide.
- **No redundant controls**: no Hide button in a pane (its tab's ✕ closes it), no line that repeats
  what a list already marks, no pane-wide expand where a per-item arrow will do.

## Tooltips

- **Tooltips are welcome, on controls and marks alike. A tooltip is a pop-up and nothing more**
  (Ramzi, 2026-12-03):
  1. **It never moves anything.** It is drawn over the pane, or in room already there; never put
     into the flow, where it pushes the content around.
  2. **It never traps the pointer.** It shows only while the pointer is on what it explains, goes
     the moment the pointer leaves, and the pointer always reaches whatever is under or beside it.
- **How, in this engine** (Build-13 in [building.md](building.md) says why):
  - **The one tooltip, for anything not clickable:** `withTip` in `drawn.ts`, every mod's copy
    the same. It gives a picture the browser's own tooltip, drawn `isInteractive`: Ramzi's
    choice for its colour, its quiet look and its reach past a skinny pane (Git's counts, the
    Mods pane's token mark). The browser waits about half a second before showing it; no mod
    can make it instant.
  - A clickable control, whose click layer takes the pointer before any `<title>`: a hint in room
    already there, shown while the pointer is on the control (File Tree's header row; Git's tab
    strip, through `hit.tsx`'s `{ over }`).
  - Never a Box revealed on hover over other rows: it traps the pointer.
- If no way meets both points, ask Ramzi; never drop the tooltip.
- Not in the band above the prompt: there the app drew tooltips offset above the band. A band
  control's look under the pointer is its cue.
- **Kept by Ramzi's word (2026-12-03): File Tree's icon-only header buttons keep their hover
  tips** (`tip` in its `look.tsx`), though they are boxes over the tree's first rows; leave them
  unless he asks.

## Lists and records

- **A record's details open in a tab of their own, filled by a double-click** (Git's Commit tab),
  never in a hover card, which Ramzi rejected. The double-click leaves the shown tab where it is, and
  the filled tab's chip flashes twice instead: on the desktop its picture lays the accent over it twice
  in about 1.2 s with SMIL and ends on the plain look, keyed by the fill count so each fill starts it
  again, and drawn only until a timer says it has played; on the terminal two inverse blinks, also from
  timers (Build-11 in [building.md](building.md)). Until the first fill the tab says in one quiet line
  how to fill it.
- **A record is a card of two lines, a blank line between cards, never a row of a table** (Git's PRs
  tab; the table read as a wall of text). Line 1: its state as a pill, its title in normal weight and
  full brightness cut with …, its number at the right, dim and linked. Line 2, dim and at `footnote`
  size on the desktop: the Claude session that opened it, in Claude's orange (Git's `sessions.ts`), then
  where it lives (repo › branch, each a link), a mark only where it says
  something (a CI mark; "61 behind main" in amber, only above 0), and its age at the right. The whole
  card tints under the pointer.
- **A pill marks a state**: a small rounded picture filled faintly in its colour, its word in the
  colour, with an ink for light mode and one for dark (Git's `pillSvg`). Git's commit branches take
  it too. A PR's state takes GitHub's own merge-box words, and its colour says whose move it is:
  red yours (Changes requested), amber the reviewer's (Approval required in GitHub's attention amber;
  Re-review requested in its orange-amber, where GitHub still says Changes requested though a
  review is requested again), green nobody's
  (Changes approved), Draft grey.
- **Search, filters and sort sit above the list, never on column headers.** The Search box has a row
  of its own and matches every column; `column:text` narrows to one and a figure column takes `<` or
  `>` (`age:>7`), said briefly in its placeholder and nowhere else. Under it, one row of controls
  spaced apart: a picker for each column with few values (repo, review, CI), then "Sort by" with one
  picker of every column and a toggle reading "↓ Descending" or "↑ Ascending". Each group keeps its
  width (`flexShrink={0}` in a wrapping row), so a narrow pane puts the sort group on a second row
  rather than squashing either.

## Layout

- **Compact rows.** Breathing room comes from spacing, not borders or rules: chips one text row tall
  with about 2 px between wrapped rows; cards three lines and a blank one. The one rule is a thin
  1 px line over Tasks' Finished group, setting finished helpers apart from running ones.
- **A picture beside content that grows keeps to its top** (`alignSelf="flex-start"` on its Box):
  the app centres it in a taller row otherwise, and the Tasks crab jumped down whenever a card's
  steps opened.
- **One tint for a selected entry.** A tree row and the folder name above the tree take their
  background from one function (File Tree's `rowTint` in `look.tsx`): the cursor's tint, the
  selection's grey once picked, the hover grey under the pointer.
- **Controls never vanish when a pane narrows.** Fit them in pixels on the desktop (a 24 px icon,
  about 7 px a name letter), not whole columns, which overstate both. Cut a long folder name at
  its end with an ellipsis past 14 characters (room for `ramzi_rebeiz` and two more), and fold the
  controls that do not fit, least needed first, behind a ⋯ button whose list shows each one with what it does and acts as it would (File Tree's
  `toolbar.tsx`).
- **A bar fills its row.** A progress bar runs nearly to the row's right edge, with its % at the far
  right, kept off the edge by about the gap between the bar and the %. It reads 100% only once no
  step is pending: a wrap-up that ticks the list is not the work being done.
- **Sizes.** The desktop draws about 8.6 CSS px a column and 24 px a row. `bodyColumns`,
  `bodyRows` and scroll offsets count code-font cells (a 24 px row is about 1.4 of them). Size a
  picture from the columns at 8.6 px.
- **A pane has one scroll, the app's own**, and nothing inside a pane scrolls by itself. So a long
  section pages with Up and Down buttons (Context Inventory's Context files, 15 rows a page), and a
  pane never draws spare rows or a scroll bar of its own: its root fills the body (`paneRows` in
  `platform.ts`, as `minHeight`), so its scroll region reaches the pane's bottom and the app's scroll
  bar shows only when the content overflows it. File Tree scrolls the whole
  pane natively, header included: a window of rows moved by the plugin on `ui.scroll` redraws the
  pane on every tick and was never smooth (File Tree 0.19 to 0.21), and a header pinned over its own
  scroll region cannot be built (Build-4 in [building.md](building.md)).
- **Quiet headings** ("Running · 1", "▾ Finished · 3"), never bright full-width bars.

## Colour, motion and words

- **Colours**: theme keys or translucent colours, so a pane reads in light and dark mode. Inside a
  picture, use a `prefers-color-scheme` style for text. A Fable model is purple (`✦ Fable`); every
  crab is Claude's orange, told apart by costume.
- **Motion**: every loop ends where it starts. Keep the sparkles, the glow on the step under way and
  the sweep on progress bars.
- **Words**: steps, not tool calls; no figure Ramzi did not ask for. A card's numbers are ctx %,
  tokens, ≈cost and time, in that order.

## Behaviour

- **Shortcuts are the mouse's first.** On the desktop Ramzi uses a click, a double-click, Space and
  the right-click menu; a key that only the terminal needs (File Tree's `t`) stays off the desktop's
  shortcut list, and a shortcut that no longer works is cut, not rebuilt.
- **The Mods pane's footer** is one bulleted line per sentence. Each mod's installed version sits
  under its switch, and the Mods mod's own at the pane's bottom right (Install-7 in
  [install.md](install.md)).
- **Selecting is referencing.** What is selected in File Tree is what the next message's note names
  and what the strip above the prompt shows. Anything that selects must keep the three in step.
