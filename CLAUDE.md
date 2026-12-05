# CLAUDE.md — ramzi-claude-mods

Ramzi's private marketplace of Claude Code mods, each copied in from its author and patched.
Every doc here is written for an agent. This file holds the rules every mod keeps, so a change to
one mod, to the Mods pane, or a new mod stays consistent with the rest; each other fact lives in
one place:

| For | Read |
| --- | --- |
| Which mods there are: ids, versions, descriptions, authors | `.claude-plugin/marketplace.json` |
| Where each comes from, its terms, and how to take an upstream release | [upstream.md](upstream.md) |
| Installing on a machine, and when a chat loads a release | [install.md](install.md) |
| How every mod looks and behaves | [style-guide.md](style-guide.md) (Mods-7) |
| What the engine, the app and the test engine do that the skill and the types do not say | [building.md](building.md) (Mods-6) |
| What each release changed | `git log -- plugins/<mod>` |
| Open work on the mods, and how an item is written and cleared | [TASKS.md](TASKS.md) |

## The mod contract

`scripts/check-mods.py` checks the parts of this a script can check, before every push (the
`.githooks/pre-push` hook runs it; `git config core.hooksPath .githooks` once per clone turns
the hook on).

**Mods-1. Switch off means off, at once, in the open chat.** Every mod but `mods` itself reads its
own key in `~/.claude/mods/switches.json` (its plugin name, e.g. `"file-tree": false`) every few
seconds. Off, every hook passes through untouched, timers stop, nothing is added to what Claude
reads (tools it registers go behind ToolSearch through a `tool.describe` hook), and its pane
closes. Never rely on `claude plugin disable`, which applies only from the next chat. In a VS Code
session (`inVsCode` in `platform.ts`) every mod reads as off whatever the file says, and the Mods
pane does not open at the start.

**Mods-2. Open every mod's pane at a session's start, and again when it is switched on.** At the
start each pane mod opens its own pane unless it is switched off (Mods-1): the Mods pane first, so
its tab is the left-most, the others each at its turn in `PANE_ORDER` (`paneTurn` in `platform.ts`), and the pane
`FRONT_ORDER` names (Git's; the Mods pane when Git is off) takes the front each time another pane
opens, so it is the one shown once all are open (`frontWatch`; Build-14 in
[building.md](building.md) says how a mod sees another's pane). Tasks and Agents is the one mod a new chat switches off (Ramzi, 2026-12-05). Switched on later, the
Mods pane leaves the same open request its eye leaves, and the mod serves it on its next poll.
Nothing else opens a pane by itself: no subagent, tool call or selection. One pane is the exception
and opens only on demand, never at a start: File Tree's Preview tab (`file-preview`, desktop only),
opened only by the person's own press (a double-click or Space on a file, d, a search hit, a reply's
file reference), and closed by its tab's ✕ or by switching File Tree off. It is a tab of its own
beside the tree's, never drawn inside the tree pane: a test prompt for it says to look for the tab.

**Mods-3. Audit a mod's token cost before it ships.** Every mod but `mods` has an entry in the
`AI` table of `plugins/mods/hooks/register.tsx`: whether it makes Claude spend tokens (the crab
mark) or is 100% deterministic (the abacus), and a tip saying what costs tokens, on what event
and how often. Re-audit whenever a mod adds or changes text Claude reads: a tool, a prompt
note, a brief line, a prompt section. Prefer the cheapest wording Claude still reads without
doubt.

**Mods-4. One version, written in two places, raised together.** A release raises the version in
the mod's `.claude-plugin/plugin.json` and its entry in `.claude-plugin/marketplace.json`, and
its commit message names each mod's new version and what changed in it. `scripts/bump-version.py
<mod>:<x.y.z> ...` raises both together.

**Mods-5. Release in this order, and check every copy.** Commit, push (the hook checks first),
then `python3 scripts/install-release.py <mod> ...`: it runs `claude plugin marketplace update
ramzi-claude-mods`, `claude plugin update <mod>@ramzi-claude-mods` for each, and
`scripts/check-mods.py --installed`, which checks that the three copies on the host agree: this
clone, its `origin/main` on GitHub, Claude Code's marketplace clone under
`~/.claude/plugins/marketplaces/`, and the installed versions. Other
machines pick a release up on their next `claude plugin update`; [install.md](install.md) says when
a chat loads it.

**Mods-6. Test what a change draws, and say what was not seen.** Read [building.md](building.md)
before writing a hook or a test: the app and the test engine part ways there. Run `claude plugin validate .`
(the marketplace), `claude plugin validate plugins/<mod>`, the mod's suite
(`claude plugin test plugins/<mod>`), and the type-check against the engine types,
`python3 scripts/typecheck.py [<mod> ...]` (Build-9 in [building.md](building.md) says how it
copies). A session cannot see the desktop app: render a new picture (an SVG) with
`python3 scripts/render-svg.py <out.png> <svg files | ->`, which shows it over a light and a dark
background, look at it, and say in the report which behaviour was not checked in the app.

**Mods-9. Set the mods' order in one place, `PANE_ORDER` in `platform.ts`, and nowhere else.** It is
the order the panes' tabs open in at a session's start (Mods-2) and the order the Mods pane lists
the mods in, so a change to it, or a new pane mod added to it, moves both at once. Ramzi set it
(2026-12-04): Mods, then Git, File Tree, Tasks and Agents, Context Inventory.

**Mods-10. Keep every tool a release or a check runs in this repo, never only in a session's
scratchpad or `/tmp`.** A scratchpad is cleared between sessions, so a helper kept there is lost
and rewritten by hand, a little differently each time (the version bump, 2026-12-04). The second
time a helper is needed, it goes in `scripts/` (one mod's own in `plugins/<mod>/scripts/`) with a
usage line, the rule that needs it names it, and every later run uses it from there. A one-off
(a commit message, a probe of real data that will not recur) may stay in the scratchpad.

## Look and feel

**Mods-7. Build every control, layout and picture as [style-guide.md](style-guide.md) says, and add
a pattern there once Ramzi settles on it.** Read it before drawing anything, so a new mod looks
and behaves like the others.

## One logic per feature

**Mods-8. Give every feature that must behave the same in two places one code path, and hunt for
the copies whenever you touch one.** Two controls that do one thing call one function (File Tree's
folder name and its rows both run `clickEntry`); two places that draw one thing ask one function
how (a tree row and a chip both take their icon from `entry.ts`). Before finishing a change, grep
for the decision it changed (an icon choice, a colour, what counts as selected, an SVG, a constant)
and fold any other copy into the one you changed. A file that several mods need lives as a copy in
each, since no mod can import another's, and stays byte-identical: change one copy, copy it to the
others, and `scripts/check-mods.py` fails the push when they differ (its `SHARED` list names them).
