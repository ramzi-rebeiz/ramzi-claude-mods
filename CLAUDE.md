# CLAUDE.md — ramzi-claude-mods

Ramzi's private marketplace of Claude Code mods, each copied in from its author and patched.
`README.md` says which mods there are, where each comes from and what was patched. This file
holds the rules every mod here keeps, so a change to one mod, to the Mods pane, or a new mod stays
consistent with the rest; `style-guide.md` holds how they look and behave.

## The mod contract

`scripts/check-mods.py` checks the parts of this a script can check, before every push (the
`.githooks/pre-push` hook runs it; `git config core.hooksPath .githooks` once per clone turns
the hook on).

**Mods-1. Switch off means off, at once, in the open chat.** Every mod but `mods` itself reads its
own key in `~/.claude/mods/switches.json` (its plugin name, e.g. `"file-tree": false`) every few
seconds. Off, every hook passes through untouched, timers stop, nothing is added to what Claude
reads (tools it registers go behind ToolSearch through a `tool.describe` hook), and its pane
closes. Never rely on `claude plugin disable`, which applies only from the next chat.

**Mods-2. Open every mod's pane at a session's start, and again when it is switched on.** At the
start each pane mod opens its own pane unless it is switched off (Mods-1). Switched on later, the
Mods pane leaves the same open request its eye leaves, and the mod serves it on its next poll.
Nothing else opens a pane by itself: no subagent, tool call or selection.

**Mods-3. Audit a mod's token cost before it ships.** Every mod but `mods` has an entry in the
`AI` table of `plugins/mods/hooks/register.tsx`: whether it makes Claude spend tokens (the crab
mark) or is 100% deterministic (the abacus), and a tip saying what costs tokens, on what event
and how often. Re-audit whenever a mod adds or changes text Claude reads: a tool, a prompt
note, a brief line, a prompt section. Prefer the cheapest wording Claude still reads without
doubt.

**Mods-4. One version, written in three places, raised together.** A release raises the version
in the mod's `.claude-plugin/plugin.json`, its entry in `.claude-plugin/marketplace.json` and
its row in `README.md` (`patched (x.y.z)`), with a dated note in the README's section for it.

**Mods-5. Release in this order, and check every copy.** Commit, push (the hook checks first),
then `claude plugin marketplace update ramzi-claude-mods` and `claude plugin update
<mod>@ramzi-claude-mods`, then `python3 scripts/check-mods.py --installed`, which checks that
the three copies on the host agree: this clone, its `origin/main` on GitHub, Claude Code's
marketplace clone under `~/.claude/plugins/marketplaces/`, and the installed versions. Other
machines pick a release up on their next `claude plugin update`.

**Mods-6. Test what a change draws, and say what was not seen.** Run the mod's suite
(`claude plugin test plugins/<mod>`) and type-check against the engine types. A session cannot
see the desktop app: render a new picture (an SVG) in headless Chrome to check it, and say in
the report which behaviour was not checked in the app.

## Look and feel

**Mods-7. Build every control, layout and picture as [style-guide.md](style-guide.md) says, and add
a pattern there once Ramzi settles on it.** It holds his preferences and the patterns that meet
them: buttons drawn as rounded outlines, hover grey by redraw inside the outline, tooltips that
wrap within the pane, controls that fold behind ⋯ instead of vanishing. Read it before drawing
anything, so a new mod looks and behaves like the others.

## One logic per feature

**Mods-8. Give every feature that must behave the same in two places one code path, and hunt for
the copies whenever you touch one.** Two controls that do one thing call one function (File Tree's
folder name and its rows both run `clickEntry`); two places that draw one thing ask one function
how (a tree row and a chip both take their icon from `entry.ts`). Before finishing a change, grep
for the decision it changed (an icon choice, a colour, what counts as selected, an SVG, a constant)
and fold any other copy into the one you changed. A file that several mods need lives as a copy in
each, since no mod can import another's, and stays byte-identical: change one copy, copy it to the
others, and `scripts/check-mods.py` fails the push when they differ (its `SHARED` list names them).
