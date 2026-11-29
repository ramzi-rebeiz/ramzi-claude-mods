# ramzi-claude-mods

The Claude Code mods Ramzi runs on every machine, as one plugin marketplace. His settings
(`claude-user/ramzi.settings.json` in his config repo) name this marketplace once and enable
each mod from it, so a machine with those settings installs all of them.

## The mods

| Mod | Opens | What it does | Source |
| --- | --- | --- | --- |
| `filetree` | `/filetree` | an IDE-style tree of the session's folder with git status, line counts and a shimmer on the files Claude touches | [data-goblin/claude-code-filetree](https://github.com/data-goblin/claude-code-filetree), by Kurt Buhler, MIT; linked, pinned to a commit |
| `savvy-progress` | `/agents-info` | a progress bar above the prompt and a panel of running, finished and planned subagents | [JohnnyVizz/claude-kit, `plugins/savvy-progress`](https://github.com/JohnnyVizz/claude-kit/tree/main/plugins/savvy-progress), by johnnyvizz, MIT; linked, pinned to a commit |
| `chat-inventory` | a side pane, *In this chat* | the to-do list, connectors, context files and skills this chat used | Ben AI ([benai.co](https://www.benai.co)); copied in `plugins/` |
| `reflect` | by itself, after a correction | offers to save a correction as a rule in `~/.claude/CLAUDE.md` or a rules folder | Ben AI; copied in `plugins/` |
| `mods` | `/mods` | a pane that lists every installed mod and turns each on or off | Ben AI; copied in `plugins/`, patched (0.4.1) to list only installed mods |

## Where each one comes from

- **Linked mods** install from their authors' repositories at the commit in
  `.claude-plugin/marketplace.json`. Take an update by reading the new commit's code, then
  replacing that `sha`.
- **Copied mods** are Ben AI's, from the `benai-mods` bundle of 2026-11-13, which has
  no public repository and ships no licence; this repository is private for that reason. Take
  an update by copying the new bundle's folder over the old one, then applying the one patch
  again: `mods` 0.4.1 draws a row for a mod it knows by name only when that mod is installed
  (Ben AI's 0.4.0 draws all seven of his, installed or not), marked "Ramzi's patch" in
  `plugins/mods/hooks/register.tsx`. On Linux, `reflect` opens files
  through `xdg-open`, `wslview` or `gio`.

## Install

On a machine without Ramzi's settings, from a shell:

```
claude plugin marketplace add ramzi-rebeiz/ramzi-claude-mods
claude plugin install filetree@ramzi-claude-mods
claude plugin install savvy-progress@ramzi-claude-mods
claude plugin install chat-inventory@ramzi-claude-mods
claude plugin install reflect@ramzi-claude-mods
claude plugin install mods@ramzi-claude-mods
```

The repository is private, so the machine needs git access to Ramzi's GitHub account.

## Checking a change

`claude plugin validate .` reads the marketplace; `claude plugin validate plugins/<mod>` and
`claude plugin test plugins/<mod>` read and test a copied mod against the engine.
