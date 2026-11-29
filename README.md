# ramzi-claude-mods

Ramzi Rebeiz's mods for Claude Code: plugins of function hooks that change what the Claude
app shows while a session runs. Each mod is a folder here, and this repository is the
marketplace they install from.

## ramzi-panes

One compact pane, Branches, with a collapse control (▾/▸) in its header and the engine's own
close mark. The desktop app and the phone draw it.

| Pane | Opens | Shows |
| --- | --- | --- |
| Branches | `/branches` | every git checkout the session can see, each local branch against origin's default branch: green fast-forward, amber behind (sync owed), red diverged from its upstream, grey merged. Press a repo for the lane graph. |

The pane reads the repos again a moment after any Bash command that names git. ↻ rediscovers
the repos.

## Mods by others, installed beside it

Ramzi's settings install these from their own authors' marketplaces, not from copies here, so
each update comes from its author.

| Mod | Source | Replaced |
| --- | --- | --- |
| `filetree` | [data-goblin/claude-code-filetree](https://github.com/data-goblin/claude-code-filetree), by Kurt Buhler, MIT | the Files pane (ramzi-panes 0.1.x) |
| `savvy-progress` | [JohnnyVizz/claude-kit, `plugins/savvy-progress`](https://github.com/JohnnyVizz/claude-kit/tree/main/plugins/savvy-progress), by johnnyvizz, MIT | the Activity pane (ramzi-panes 0.1.x) |

## Install

At the prompt of a terminal session:

```
/plugin install ramzi-panes --marketplace ramzi-rebeiz/ramzi-claude-mods
```

From a shell (a cloud environment's setup script, say):

```
claude plugin marketplace add ramzi-rebeiz/ramzi-claude-mods
claude plugin install ramzi-panes@ramzi-claude-mods
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins,
Add marketplace with `ramzi-rebeiz/ramzi-claude-mods`, then Add plugin.

## Working on a mod

`claude plugin validate <mod>` reads the manifest and the hooks module the way the engine
will; `claude plugin test <mod>` runs its `tests/*.test.tsx` against the engine itself.
