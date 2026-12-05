# Building and testing a mod

What the engine, the app and the test engine do that their types and the plugin-authoring skill
do not say, each learned from a release that broke or a fix that took several tries. Mods-6 in
[CLAUDE.md](CLAUDE.md) is what to run before a release; how a mod looks is
[style-guide.md](style-guide.md).

## The app

**Build-1. Write a pane hook's `requestId`, and every `ui.render` matcher, as a literal in the file
that registers the hook.** `claude plugin validate` reads each hook's matcher off the source and
prints one it cannot read as `=?`; an id imported from another module reads so. Whether the app
then routes the hook was never proven: File Tree 0.25.0's Preview tab had its id imported, Ramzi
saw no tab, and 0.26.0's literal id opened one, but he may have missed the 0.25.0 tab beside the
tree. A literal costs nothing, so `scripts/check-mods.py` fails the push on `requestId=?` or a
`ui.render` matcher with `=?`. A matcher built in a loop (`element: \`c:${key}\``) also prints `=?`
and does work in the app, so the guard lets it through.

**Build-2. Change a `userConfig` option's default in the mod's `plugin.json`, not only in the
code.** The manifest's default is what the engine hands the code, so it overrides the code's own:
File Tree's right column stayed on date after the code chose age, until `plugin.json` said `age`.

**Build-3. Take the session's own folder from `session.start`, never from the current working
directory.** Every Bash `cd` Claude runs moves the working directory, so File Tree opened in
`plugins/context-inventory` for a session started in `~`. It now opens on the folder the session
started in.

**Build-4. A pane has no pinned header and no second scroll region.** The app sends the wheel only
where the pane itself can still move, and a Client never gets it, so a frozen header above a tree
that scrolls on its own cannot be built (File Tree 0.19 to 0.21 tried). The style guide's "one
scroll" bullet is what to build instead.

**Build-5. Never drive Claude Code's built-in Files pane from a mod.** No hook reaches it, and it
hides dotfiles; File Tree is the replacement.

**Build-6. Never name a parameter or a variable `h` in a `.tsx` file.** `h` is the JSX factory
(`jsxFactory` in file-tree's `tsconfig.json`), so a local `h` turns every JSX element below it into a
call of that value; Tasks' `twoPics` broke this way until its height became `tall`.

## The tests

**Build-7. Read a failed test by giving each `expect` a message.** `claude plugin test <dir>` runs
the whole suite (`-t <name>` filtered nothing) and prints the failing test's name and the
assertion, with no line number: `expect(x, 'what this checks')` names the one that failed.

**Build-8. Never take a passing test for proof the app routes or draws something.** The test
engine routes a hook by the id a test mounts with, even where `validate` prints `=?` (Build-1),
and its `$.ui.scroll` hold never fired. Its worlds are fakes too: File Tree's `TAB_WORLD` answers
every `git diff` with c.ts's one patch, so a path for a file with no changes needs a world of its
own (`patch: ''`). What only the app shows, Mods-6 says to name in the report as unchecked.

**Build-9. Type-check every mod with `scripts/typecheck.py`.** A mod without a `tsconfig.json`
is checked in a temporary copy of its own `hooks/` and `types/`, with file-tree's `tsconfig.json` and
`types/engine` added and nothing else of file-tree's: File Tree's `types/index.d.ts` declares File
Tree's own state, and in another mod it turns every state read into a type error. The script skips
unused-variable warnings (TS6133), which the Mods and Tasks tests held before 2026-11-30.

**Build-10. Size and place a Box in columns and lines, never pixels, and give a click layer a Box
of its own to fill.** A Box's `width`, `height`, `left` and `top` count text columns and lines; only
an Svg's `width` and `height` are pixels (convert with `COL_PX`, `drawn.ts`). File Tree 0.27.0 and
0.28.0 placed a row's click layers at `left={16}` meaning pixels; in the app it landed about 16
columns in, so a click on a top folder's name hit no layer and a click on the arrow hit the row's.
The test engine lays nothing out, so no test caught it: put each part of a row that clicks
differently in its own Box in the row's flow, with a layer at `left={0} right={0}` inside it.
0.29.0 did that, and the app then drew no indent, its own Svg perhaps dropped for its empty `alt`.
0.30.0 went back to 0.26.0's one Svg per row, where an arrow press selects the row; a split row
must show its indent in the app before it ships again.

**Build-11. Never write `$.state` from a `ui.render` hook, nor from work it starts and leaves
running.** The engine refuses a write made while `ui.render` is being dispatched ("drawing is
pure"): Git's first drawing started its load, and every write of that load was denied. Start such
work from the open, or from a `$.clock.after(0, ...)` timer, which runs as another event.

**Build-12. Declare every atom a module reads or updates as a const of that module.** `claude plugin
validate` refuses `read($, x)` and `update($, x, ...)` on an atom imported from another module. Git
keeps its atoms in `state.ts` behind its `get` and `set`.

**Build-13. Build a tooltip that neither moves anything nor traps the pointer** (style-guide.md's
Tooltips). A Box revealed in the flow reflows the pane. One drawn `position="absolute"` is, under the
pointer, its parent's (the engine's `position` doc), so it keeps its control hovered and blocks hover
and clicks on whatever it covers: Git's hover cards and chip tips did both. An Svg drawn
`isInteractive` renders in a sandboxed frame whose `<title>` the browser shows as its own tooltip,
over everything and moving nothing: `withTip` (`drawn.ts`) builds it, with a clear rect so the
whole picture takes the pointer. A Client click layer over a picture takes the pointer before that title, and the layer
cannot hold the tooltip itself: a Client draws only `ClientElements` (Box, Text, Button, Link; no
Svg), none of which takes a title, and an interactive Svg laid over it would take the clicks too
(checked 2026-12-04). So a clickable control's tip goes in room already there, on the layer's
report of the pointer (`hit.tsx`'s `{ over }`, File Tree's `button.tsx`); Ramzi likes Git's
tab-strip hint for this.

**Build-14. Never read a mod's `session.start` as a new chat.** The engine's event carries only
`cwd`, `surface` and `isInteractive`, no `source` (that is the settings hooks' `SessionStart`),
and it fires again at a mod's reload and at a resume. A chat's first start is the one that finds no
marker of its own for that session id and leaves one (Tasks and Agents' `offAtStart`); a fork has a
new session id. And never read another mod's pane from `$.ui.panes()`, which lists only the asking
plugin's own: read the `.shown-` markers (`paneTurn`, `frontWatch` in `platform.ts`).
