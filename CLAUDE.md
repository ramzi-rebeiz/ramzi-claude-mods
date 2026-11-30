# CLAUDE.md — ramzi-claude-mods

Ramzi's private marketplace of Claude Code mods, each copied in from its author and patched.
`README.md` says which mods there are, where each comes from and what was patched. This file
holds the rules every mod here keeps, and Ramzi's standing preferences for how they look and
behave, so a change to one mod, to the Mods pane, or a new mod stays consistent with the rest.

## The mod contract

`scripts/check-mods.py` checks the parts of this a script can check, before every push (the
`.githooks/pre-push` hook runs it; `git config core.hooksPath .githooks` once per clone turns
the hook on).

**Mods-1. Switch off means off, at once, in the open chat.** Every mod but `mods` itself reads its
own key in `~/.claude/mods/switches.json` (its plugin name, e.g. `"file-tree": false`) every few
seconds. Off, every hook passes through untouched, timers stop, nothing is added to what Claude
reads (tools it registers go behind ToolSearch through a `tool.describe` hook), and its pane
closes. Never rely on `claude plugin disable`, which applies only from the next chat.

**Mods-2. Switch on opens the pane.** The Mods pane leaves the same open request its eye
leaves when it switches a pane mod on; the mod serves it on its next poll. Nothing else opens a
pane by itself, except the Mods pane at a session's start.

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

## Ramzi's style, from his feedback

- **Buttons** are a rounded outline with no fill, one row tall, that greys slightly under the
  pointer. An icon where one is conventional (an eye for show/hide: open while shown, crossed out
  while hidden). On the desktop a Box border takes a row above and below, so draw the outline in
  the picture itself, as the Mods pane's eyes and the Tasks eye buttons do.
- **Tooltips** on every button, shown only while the pointer is on the control itself, drawn over
  everything around it, never pushing rows down and never covered by another control.
- **Compact rows**, with breathing room from spacing, not borders or rules: chips one text row
  tall with about 2 px between wrapped rows; cards three lines and a blank one.
- **Quiet headings** ("Running · 1", "▾ Finished · 3"), never bright full-width bars.
- **No redundant controls**: no Hide button in a pane (its tab's ✕ closes it), no line that
  repeats what a list already marks, no pane-wide expand where a per-item arrow will do.
- **Colours**: theme keys or translucent backgrounds, so a pane reads in light and dark mode;
  a Fable model in purple (`✦ Fable`); every crab Claude's orange, told apart by costume.
- **Motion**: every loop ends where it starts; keep the sparkles, the glow on the step under
  way and the sweep on progress bars.
- **Words**: steps, not tool calls; no figure he did not ask for (no ctx %).
