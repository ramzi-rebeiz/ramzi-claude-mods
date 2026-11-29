# ramzi-claude-mods

The Claude Code mods Ramzi runs on every machine, as one plugin marketplace. His settings
(`claude-user/ramzi.settings.json` in his config repo) name this marketplace once and enable
each mod from it, so a machine with those settings installs all of them.

## The mods

| Mod | Opens | What it does | Source |
| --- | --- | --- | --- |
| `filetree` (shown as File Tree) | a side pane, *File Tree*; `/filetree` | an IDE-style tree of the session's folder: git status and line counts, a shimmer on what Claude touches and on every closed folder above it, and marks on what Claude changed | [data-goblin/claude-code-filetree](https://github.com/data-goblin/claude-code-filetree), by Kurt Buhler, MIT; copied in `plugins/`, patched (0.12.0) |
| `helper-desk` (shown as Tasks and Agents) | a side pane, *Tasks*; `/helpers`; a band above the prompt | Claude's task list with a progress bar that fills as it ticks steps off, in the pane and above the chat (hidden or shown from the pane), and a live card per subagent | Ben AI ([benai.co](https://www.benai.co)); copied in `plugins/`, patched (0.6.6) |
| `chat-inventory` (shown as Context Inventory) | a side pane, *Context*; `/inventory` | the connectors, context files and skills this chat used | Ben AI; copied in `plugins/`, patched (0.4.2) |
| `mods` | `/mods` | a pane that lists every installed mod, with an icon, an eye and an on/off switch for each | Ben AI; copied in `plugins/`, patched (0.5.9) |

## Where each one comes from

- **filetree** is copied from its author's repository at `3dadea6` (upstream 0.9.1), without
  its docs, media and CI, and patched; each change is marked "Ramzi's patch" in its file. Take
  an update by reading the new upstream code, copying it over `plugins/filetree`, and applying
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
- **Copied mods** are Ben AI's, from the `benai-mods` bundle of 2026-11-13 (the free
  [Claude Code Mods Pack](https://benai.kit.com/claude-code-mods-pack)), which has no public
  repository and ships no licence; this repository is private for that reason. Take
  an update by copying the new bundle's folder over the old one, then applying these patches
  again; each is marked "Ramzi's patch" in its file:
  - `mods` 0.5.9 draws a row for a mod it knows by name only when that mod is installed (Ben
    AI's 0.4.0 draws all seven of his, installed or not). Every installed plugin gets a switch:
    a mod that reads `switches.json` keeps that one (it acts within 3 seconds); any other is
    switched by `claude plugin enable|disable` from the next chat, so a new mod needs no
    change to join. It is the one pane that opens by itself at a session's start; the other
    mods' panes open from its eyes or their own commands (helper-desk and chat-inventory no
    longer open themselves, and Ramzi's settings set filetree's `start` to `off`). On the desktop app each row draws an icon, an eye and an on/off switch,
    as in Ben AI's newer pane, through `hooks/hit.tsx`, a click layer over each picture; the
    switches and eyes sit in fixed columns. Ben AI's Open button is gone: the eye already opens
    a side pane when it shows it. A mod with a panel of its own but no `switches.json`
    (filetree) gets an eye that runs its own command (`PANE_COMMAND`). The eye sits right
    beside the switch, and the text runs to them before the app cuts it.
  - All three of Ben AI's mods share one `hooks/platform.ts`, cut to Windows and Linux: Ramzi
    works only on PCs, so the third system's branches (and the `uname` probe that chose it) are
    gone. Keep the three copies identical.
  - `chat-inventory` 0.4.2 is shown as Context Inventory, its tab Context, and has no To-do
    section: the task list lives in helper-desk's pane.
  - `helper-desk` 0.6.6 is shown as Tasks and Agents, its tab Tasks. It follows the Claude
    desktop app's own task list (`mcp__ccd_turn__update_plan`, closed by
    `mcp__ccd_turn__wrap_up`), which Ben AI's 0.5.0 never sees. Once the engine describes that
    tool, before the first answer, it neither nudges Claude to keep a second list nor adds its
    own plan prompt. Its pane shows the task list and the bar, with a Hide in chat / Show in
    chat button for the bar above the chat (`"helper-desk:band": false` in
    `switches.json`). Every id, class and animation name in its SVGs is scoped to its drawing,
    so several drawings on screen cannot borrow each other's clips (stray sparkles).
    A working subagent's card bar breathes in place instead of sweeping, since each step's
    redraw restarted the sweep and it read as progress jumping back to zero.
    Every animation in its pictures starts at the phase the engine's clock says it has reached,
    since the 300 ms card clock redraws them and each redraw restarted them all, in sync; and
    the terminal-only shimmer tick no longer writes while only the desktop draws. The bar
    above the chat still jittered, since the app redraws everything above the prompt on its
    own schedule, so that bar is drawn still; the Tasks pane's bar keeps its animation.

## Install

On a machine without Ramzi's settings, from a shell:

```
claude plugin marketplace add ramzi-rebeiz/ramzi-claude-mods
claude plugin install filetree@ramzi-claude-mods
claude plugin install helper-desk@ramzi-claude-mods
claude plugin install chat-inventory@ramzi-claude-mods
claude plugin install mods@ramzi-claude-mods
```

The repository is private, so the machine needs git access to Ramzi's GitHub account.

## Checking a change

`claude plugin validate .` reads the marketplace; `claude plugin validate plugins/<mod>` and
`claude plugin test plugins/<mod>` read and test a copied mod against the engine.
