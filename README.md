# ramzi-claude-mods

The Claude Code mods Ramzi runs on every machine, as one plugin marketplace. His settings
(`claude-user/ramzi.settings.json` in his config repo) name this marketplace once and enable
each mod from it, so a machine with those settings installs all of them.

Every mod keeps the contract in `CLAUDE.md` (switching off stops it at once, switching on opens
its pane, its token cost is audited, one version in three places), which `scripts/check-mods.py`
checks before each push; `CLAUDE.md` also holds Ramzi's standing style preferences.

## The mods

| Mod | Opens | What it does | Source |
| --- | --- | --- | --- |
| `file-tree` (shown as File Tree) | a side pane, *File Tree*; `/filetree` | an IDE-style tree of the session's folder: git status and line counts, a shimmer on what Claude touches and on every closed folder above it, and marks on what Claude changed | [data-goblin/claude-code-filetree](https://github.com/data-goblin/claude-code-filetree), by Kurt Buhler, MIT; copied in `plugins/`, patched (0.20.0) |
| `tasks-and-agents` (shown as Tasks and Agents) | a side pane, *Tasks*; `/tasks-agents`; a band above the prompt | Claude's task list with a progress bar that fills as it ticks steps off, in the pane and above the chat (hidden or shown from the pane), and a live card per subagent | Ben AI ([benai.co](https://www.benai.co)); copied in `plugins/`, patched (0.16.0) |
| `context-inventory` (shown as Context Inventory) | a side pane, *Context*; `/context-inventory` | the connectors, context files and skills this chat used | Ben AI; copied in `plugins/`, patched (0.7.0) |
| `mods` | `/mods` | a pane that lists every installed mod, with an icon, an eye and an on/off switch for each | Ben AI; copied in `plugins/`, patched (0.7.0) |

## Renamed ids

On 2026-11-29 three ids changed: `filetree` became `file-tree`, `helper-desk` became
`tasks-and-agents` and `chat-inventory` became `context-inventory`; `mods` kept its id. Their
commands `/helpers` and `/inventory` became `/tasks-agents` and `/context-inventory`, while
`/filetree` and `/mods` stayed. The `switches.json` keys follow the ids (`tasks-and-agents`,
`tasks-and-agents:band`, `context-inventory`), and so does the plan tool, now `mcp__tasks-and-agents__plan`. A
machine that installed the old ids must uninstall them and install the new ones.

## Where each one comes from

- **file-tree** (upstream's `filetree`) is copied from its author's repository at `3dadea6` (upstream 0.9.1), without
  its docs, media and CI, and patched; each change is marked "Ramzi's patch" in its file. Take
  an update by reading the new upstream code, copying it over `plugins/file-tree`, and applying
  the patches again (upstream's own CI forbids code comments, so its `scripts/ci/greps.sh`
  fails on the patch markers; that check is upstream's, not this repository's):
  - The tab is "File Tree", never "Files: <folder>": the folder is in the tree's header, and
    Claude Code ships its own "Files" pane. The switchboard shows the mod as File Tree too.
  - The tree never moves to the session's working folder during a session; the person moves
    it. An unpinned tree opens on each new session's folder (a start, a `/clear`), and a
    folder pinned with `/filetree <path>` or by navigating stays.
  - Claude's reads, writes and commits never open a folder. Every closed folder above a
    touched path shimmers in the action's colour instead (purple read, orange write, green
    git), and Follow Claude scrolls at most to the nearest visible folder.
  - Files Claude modified, created or deleted this session keep a dot after the name (amber,
    green, red, from the theme's `modified`, `added` and `urgent`), and every folder above
    them a smaller dot in the strongest colour below, with a count when two or more changed.
    A toolbar button, shown while there are marks, or the `e` key clears them; they end with
    the session. Git's letters and line counts are unchanged.
  - Right-click on a file or folder draws a line under it with an "↗ Open on GitHub" link
    (`hooks/github.ts`: `blob` for files, `tree` for folders, on origin's branch when the
    current branch tracks one, else origin's default branch), since a mod cannot open a
    browser itself and the dev host has no clipboard; shift+right-click copies the path.
  - A folder holding a `.git` (a repository's root, or a submodule's or worktree's, where `.git`
    is a file) shows GitHub's mark instead of a folder icon, and so does the header when its
    folder is one; each folder listed costs one `stat` for it (0.15.0).
  - On the desktop every button has a tooltip (the engine's hover reveal: theme colours, no
    hook runs), the header's folder shows its full path on hover, a blank line sits above the
    footer's Shortcuts and selected file, and once the tree scrolls past the search bar the bar
    is drawn at the top of the window over a strip in the pane's background (0.15.0).
  - It reads its own key, `"file-tree"`, in `~/.claude/mods/switches.json` every 3 seconds
    (`hooks/switch.ts`), so the Mods pane switches it by file in the open chat: off stops its
    timers and every hook (the prompt's selection note included), closes its pane and refuses to
    open it; on brings the hooks back with the pane closed until its eye or `/filetree` opens it.
    The sticky search bar carries the column headings and paints over its strip (0.16.0).
  - A strip above the prompt lists what the next message will reference: the marked rows, else
    the one selected (never the root alone), as chips, from the same `hooks/referenced.tsx` the
    prompt's note uses, so the two always agree. The stuck search bar is an absolute box laid
    over its strip, so the field and its icon draw too (0.17.0).
    0.18.0 (2026-11-29): the strip has no label; each chip is one compact row (about 2 px between
    wrapped rows), and a click on its icon, which shows an ✕ under the pointer, unselects it; five
    chips, then "+N more" opens a paged popup with the same unselect. An eye in the strip hides
    it, and an eye left of "Name" shows or hides it. The prompt note is shorter and says plainly
    that "this"/"it" means the selection. The right column shows ages, and the tree starts sorted
    A-Z by name (folders first).
    0.19.0 (2026-11-29): on the desktop the tree draws its own window of rows under a search bar and
    column headings that stay put; a Client (`hooks/fit.tsx`) measures the room, and the wheel moves
    the window by `e.by` (the 0.17.0 stuck copy trailed the scroll and is gone). Each chip in the
    strip is one rounded-outline picture with the tree's icon and the name; hovering the icon greys
    the chip and shows an ✕ that unselects it. The strip's eye is the Tasks bar's eye, on the left.
    The right column defaults to Age (the manifest said `date`). The tree opens on the folder the
    session started in, not on wherever Claude's `cd` moved the cwd. A click on the folder name
    above the tree takes the rows' click path (`clickEntry` in `hooks/messages.ts`), so it selects
    the root as the next message's reference. In a narrow pane the header keeps its buttons: the
    name is cut at its start and what does not fit folds behind ⋯, whose list presses them.
    Tooltips wrap within the pane instead of running past its left edge.
    0.20.0 (2026-11-29): the desktop tree scrolls again: the pane is one row past the body, since
    the app sends no wheel to a pane with nothing to scroll, and the window guesses short until
    `fit.tsx` measures. `hooks/entry.ts` decides an entry's state, icon and colour for tree rows
    and chips alike, so a repo's chip shows the GitHub logo. The strip's controls redraw grey under
    the pointer (and a chip's icon as an ✕), with no tooltip and no laid-over copy, which drew
    offset in the band. The folder name above the tree takes a selected row's tint (`rowTint`).
    The header fits its buttons in pixels, so they fold behind ⋯ only when truly out of room. It
    opens at a session's start (Ramzi's settings no longer turn `start` off).
  - Its id is `file-tree` (upstream's is `filetree`), in its manifest, `$.state` keys, pane id
    and option keys; the command stays `/filetree`.
  - It runs on Windows and Linux only, as Ben AI's mods do (below): the third system's
    opener, Quick Look on Space, alt+click, BSD `stat`/`du`, the `-newer` mark files, its font
    and temp folders and the `uname` probe that chose them are gone, and the texts name Linux
    alone. Upstream's tests for that system are gone; the rest run on Linux.
- **Copied mods** are Ben AI's, from the `benai-mods` bundle of 2026-11-13 (the free
  [Claude Code Mods Pack](https://benai.kit.com/claude-code-mods-pack)), which has no public
  repository and ships no licence; this repository is private for that reason. Take
  an update by copying the new bundle's folder over the old one, then applying these patches
  again; each is marked "Ramzi's patch" in its file:
  - `mods` 0.6.0 puts a mark after each audited mod's name: the Claude crab for a mod that makes
    Claude spend tokens (Tasks and Agents, its tools and step calls; File Tree, its selection
    note), a cog for one that is 100% deterministic (Context Inventory; Mods itself), with what
    it costs on hover. None calls a model itself; the figures are from an audit of the hooks.
    0.6.1: the tip opens as a line under the name (a hover group ties it to the mark), so the
    row's eye and switch never cover it; it says when and how often the tokens go; the
    deterministic mark is an abacus, since a cog reads as a settings button.
    0.6.2: switching a pane mod on also opens its pane in this chat; the token tip is revealed by
    hovering the name or mark (the keyed title box), the pattern that works in the app.
    0.6.3: the token tip shows only while the pointer is on the mark, drawn over the rows below
    and kept out of the eye and switch columns; the eyes and switches grey under the pointer.
    0.6.4 (2026-11-29): File Tree's tip names its shorter prompt note (about 20-40 tokens).
    0.6.5 (2026-11-29): the eyes and switches grey under the pointer inside their rounded shape; a
    Box's hover background had square corners that stuck out past it.
    0.7.0 (2026-11-29): the eyes and switches redraw grey under the pointer (`hit.tsx` reports it,
    the same file as Tasks and Agents'); the eye is the same 26×20 picture as every other mod's.
  - `mods` 0.5.10 draws a row for a mod it knows by name only when that mod is installed (Ben
    AI's 0.4.0 draws all seven of his, installed or not). Every installed plugin gets a switch:
    a mod that reads `switches.json` keeps that one (it acts within 3 seconds); any other is
    switched by `claude plugin enable|disable` from the next chat, so a new mod needs no
    change to join. It is the one pane that opens by itself at a session's start; the other
    mods' panes open from its eyes or their own commands (tasks-and-agents and
    context-inventory no longer open themselves, and Ramzi's settings set file-tree's `start`
    to `off`). On the desktop app each row draws an icon, an eye and an on/off switch,
    as in Ben AI's newer pane, through `hooks/hit.tsx`, a click layer over each picture; the
    switches and eyes sit in fixed columns, the eye right beside the switch, and the text runs
    to them before the app cuts it. Ben AI's Open button is gone.
  - The eye means "this mod's pane is open in this chat", the same for file-tree,
    tasks-and-agents and context-inventory: every pane starts closed with its eye closed, one
    click opens it, the next closes it, and closing it with the tab's ✕ or its Hide button
    moves the eye too. They agree through files in `<config>/mods/`, per chat (session id):
    `.open-<id>-<sid>` and `.close-<id>-<sid>` ask the mod to open or close its pane, and the
    mod keeps `.shown-<id>-<sid>` while its pane is open; each side polls every 3 s and writes
    only on a change. Ben AI's global `<id>:hidden` flag is left only for a mod with no pane.
  - All three of Ben AI's mods share one `hooks/platform.ts`, cut to Windows and Linux: Ramzi
    works only on PCs, so the third system's branches (and the `uname` probe that chose it) are
    gone. Keep the three copies identical.
  - `context-inventory` 0.5.0 (Ben AI's `chat-inventory`, command `/context-inventory`, his
    `/inventory`) is shown as Context Inventory, its tab Context, and has no To-do section: the
    task list lives in tasks-and-agents' pane.
    0.6.1: switched off, its pane closes at once, as Tasks and Agents' does.
    0.6.2: no Hide button; the tab's ✕ closes the pane.
    0.6.3 (2026-11-29): Context files draws every file and the pane's own scroll moves through
    them; the 10-row window and its Up and Down buttons are gone.
    0.7.0 (2026-11-29): Context files scroll in their own 15-row window, with a thin scroll bar at
    its right; a hover Client (`over.tsx`) tells the pane's `ui.scroll` the wheel is over it. The
    auto-loaded files come first. The pane opens at a session's start.
  - `tasks-and-agents` 0.8.0 (Ben AI's `helper-desk`, command `/tasks-agents`, his `/helpers`)
    is shown as Tasks and Agents, its tab Tasks. It follows the Claude
    desktop app's own task list (`mcp__ccd_turn__update_plan`, closed by
    `mcp__ccd_turn__wrap_up`), which Ben AI's 0.5.0 never sees. Once the engine describes that
    tool, before the first answer, it neither nudges Claude to keep a second list nor adds its
    own plan prompt. Its pane shows the task list and the bar, with a Hide in chat / Show in
    chat button for the bar above the chat (`"tasks-and-agents:band": false` in
    `switches.json`). Every id, class and animation name in its SVGs is scoped to its drawing,
    so several drawings on screen cannot borrow each other's clips (stray sparkles).
    A working subagent's card bar breathes in place instead of sweeping, since each step's
    redraw restarted the sweep and it read as progress jumping back to zero.
    Every animation in its pictures starts at the phase the engine's clock says it has reached,
    since the 300 ms card clock redraws them and each redraw restarted them all, in sync; and
    the terminal-only shimmer tick no longer writes while only the desktop draws. The bar
    above the chat still jittered, since the app redraws everything above the prompt on its
    own schedule, so that bar is drawn still; the Tasks pane's bar keeps its animation.
    0.8.0: no constant sub-second state write on the desktop (any such write made the app
    redraw every pane, which jittered the band and other mods' buttons in sync): the 300 ms tick
    runs only while a terminal draws the pane, elapsed times move on each event and every 10 s,
    the pets animate in CSS. Subagent cards show real progress: a subagent's own task list
    (TodoWrite, the Task tools, update_plan) or the new `mcp__tasks-and-agents__step` tool,
    which every subagent's brief asks it to call, fills its bar to done/total; a silent one
    shows a thin pulse, not a fill. The band above the chat has no sparkle squares.
    0.10.0: subagent cards start compact, three lines each (what it does with its tokens, time
    and mark; the live line; the bar), and the pane's header switches every card between Compact
    and Expand, which is the full card with its recent steps and step list. The header's Hide is
    gone; the tab's ✕ closes the pane. A working crab walks back and forth across its picture as
    well as stepping through its frames; a finished one stands still.
    0.11.0: every crab wears a hat by its colour (hard hat, wizard hat, headphones, top hat,
    chef's hat, party hat, crown, propeller beanie), named in its alt text. Both of a working
    crab's loops end where they start: the walk goes across and back in one loop, and the legs
    shuffle stand, step, stand, step before a blink and a wave, so neither jumps as it comes round.
    0.12.0: every crab is Claude's orange, in one of twelve costumes, a hat and something goofy
    in its claw (a chef with a frying pan, a wizard with a wand, a pirate with a parrot, a viking
    with a rubber duck, an angler with a fish on the line...), after Johnny's Savvy Progress pets.
    A card is a row, not a box: what it does and its mark; model and effort, a Fable model in its
    own colour; n/n with its note, then ctx %, tokens, an estimated cost at list prices
    (`hooks/usage.ts`) and its time; the sparkle bar filled to n/n, which lists the subagent's
    steps on hover. Group headings are quiet text, the Subagent tokens tile says how many were
    Fable's, and the bar above the chat is shown or hidden from an eye beside the word "chat".
    0.13.0: a card is three lines and a blank one (what it does and its mark; model, effort,
    tokens, ≈cost and time on one line; the bar the width of the column with n/n beside it, a
    finished one's full); no ctx %, no hover list on the bar; the expanded list says tool calls,
    since n/n counts the subagent's own plan steps, not its calls. Switched off, it moves its two
    tools behind ToolSearch, so only their names stay in what Claude reads; in the desktop app its
    plan tool stays there even when on, since the app keeps its own task list. The eye-and-chat
    button has a border and lights under the pointer. The bar above the chat has an eye in place
    of its ✕, which hides it from the chat as that button does, and its sparkles twinkle and its
    step under way fades in and out again, as a card bar's do.
    0.13.1: the Tasks pane draws no "Now: <step>" line; its list marks the step under way.
    0.13.2: the bar above the chat sweeps, as the pane's does, and the Tasks n/n chip is square on
    its right in both, where it meets the fill's head.
    0.14.0: an expanded card lists the subagent's steps (✓ ● ○), not its tool calls: its own task
    list, else the steps its reports counted, each named by its report's note ("Step 4" before it
    is reached), at no extra token cost. The eye buttons are one row tall, a soft fill that
    brightens under the pointer; a press redraws the bar and the pane at once.
    0.15.0: no pane-wide Expand; an arrow left of each card's bar opens that card's step list.
    0.15.1: the eye buttons are one picture each, a rounded outline with no fill that greys under
    the pointer; the step tool's definition and brief line say the same in fewer words.
    0.15.2 (2026-11-29): the card's arrow is bold, in the card's colour; a click anywhere on the
    bar opens and closes the step list as the arrow does, and the bar greys under the pointer.
    0.15.3 (2026-11-29): the eye buttons grey under the pointer inside their rounded outline; a
    Box's hover background had square corners that stuck out past it.
    0.15.4 (2026-11-29): the bar above the chat leads with its hide eye and stretches to the row's
    right edge, its % at the far right (sized at 8.6 px a column, as the card bars are).
    0.16.0 (2026-11-29): the pane opens at a session's start. The eyes redraw grey under the pointer
    (`hit.tsx` reports it), with no laid-over copy, which drew as an oval above the band's eye. The
    band's % keeps 12 px off the right edge.

## Install

On a machine without Ramzi's settings, from a shell:

```
claude plugin marketplace add ramzi-rebeiz/ramzi-claude-mods
claude plugin install file-tree@ramzi-claude-mods
claude plugin install tasks-and-agents@ramzi-claude-mods
claude plugin install context-inventory@ramzi-claude-mods
claude plugin install mods@ramzi-claude-mods
```

The repository is private, so the machine needs git access to Ramzi's GitHub account.

## Checking a change

`claude plugin validate .` reads the marketplace; `claude plugin validate plugins/<mod>` and
`claude plugin test plugins/<mod>` read and test a copied mod against the engine.
