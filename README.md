# ramzi-claude-mods

The Claude Code mods Ramzi runs on every machine, as one plugin marketplace. His settings
(`claude-user/ramzi.settings.json` in his config repo) name this marketplace once and enable
each mod from it, so a machine with those settings installs all of them.

## The mods

| Mod | Opens | What it does | Source |
| --- | --- | --- | --- |
| `filetree` | `/filetree` | an IDE-style tree of the session's folder with git status, line counts and a shimmer on the files Claude touches | [data-goblin/claude-code-filetree](https://github.com/data-goblin/claude-code-filetree), by Kurt Buhler, MIT; linked, pinned to a commit |
| `savvy-progress` | `/agents-info` | a progress bar above the prompt and a panel of running, finished and planned subagents | [JohnnyVizz/claude-kit, `plugins/savvy-progress`](https://github.com/JohnnyVizz/claude-kit/tree/main/plugins/savvy-progress), by johnnyvizz, MIT; linked, pinned to a commit |
| `helper-desk` | a band above the prompt; `/helpers` for its pane | a progress bar that fills as Claude ticks off its task list, and a live card per subagent | Ben AI ([benai.co](https://www.benai.co)); copied in `plugins/`, patched (0.5.1) |
| `chat-inventory` | a side pane, *In this chat* | the to-do list, connectors, context files and skills this chat used | Ben AI; copied in `plugins/`, patched (0.3.1) |
| `reflect` | by itself, after a correction | offers to save a correction as a rule in `~/.claude/CLAUDE.md` or a rules folder | Ben AI; copied in `plugins/` |
| `mods` | `/mods` | a pane that lists every installed mod, with an icon, an eye and an on/off switch for each | Ben AI; copied in `plugins/`, patched (0.5.1) |

## Where each one comes from

- **Linked mods** install from their authors' repositories at the commit in
  `.claude-plugin/marketplace.json`. Take an update by reading the new commit's code, then
  replacing that `sha`.
- **Copied mods** are Ben AI's, from the `benai-mods` bundle of 2026-11-13 (the free
  [Claude Code Mods Pack](https://benai.kit.com/claude-code-mods-pack)), which has no public
  repository and ships no licence; this repository is private for that reason. Take
  an update by copying the new bundle's folder over the old one, then applying these patches
  again; each is marked "Ramzi's patch" in its file:
  - `mods` 0.5.1 draws a row for a mod it knows by name only when that mod is installed (Ben
    AI's 0.4.0 draws all seven of his, installed or not). Every installed plugin gets a switch:
    a mod that reads `switches.json` keeps that one (it acts within 3 seconds); any other is
    switched by `claude plugin enable|disable` from the next chat, so a new mod needs no
    change to join. On the desktop app each row draws an icon, an eye and an on/off switch,
    as in Ben AI's newer pane, through `hooks/hit.tsx`, a click layer over each picture; the
    switches and eyes sit in fixed columns. Ben AI's Open button is gone: the eye already opens
    a side pane when it shows it. A mod with a panel of its own but no `switches.json`
    (savvy-progress, filetree) gets an eye that runs its own command (`PANE_COMMAND`).
  - `helper-desk` 0.5.1 and `chat-inventory` 0.3.1 follow the Claude desktop app's own task
    list (`mcp__ccd_turn__update_plan`, closed by `mcp__ccd_turn__wrap_up`), which their
    0.5.0 and 0.3.0 never see, so the bar and the To-do section stayed empty there; once
    helper-desk sees that list, it stops nudging Claude to keep a second one.
- On Linux, `reflect` opens files through `xdg-open`, `wslview` or `gio`.

## Install

On a machine without Ramzi's settings, from a shell:

```
claude plugin marketplace add ramzi-rebeiz/ramzi-claude-mods
claude plugin install filetree@ramzi-claude-mods
claude plugin install savvy-progress@ramzi-claude-mods
claude plugin install helper-desk@ramzi-claude-mods
claude plugin install chat-inventory@ramzi-claude-mods
claude plugin install reflect@ramzi-claude-mods
claude plugin install mods@ramzi-claude-mods
```

The repository is private, so the machine needs git access to Ramzi's GitHub account.

## Checking a change

`claude plugin validate .` reads the marketplace; `claude plugin validate plugins/<mod>` and
`claude plugin test plugins/<mod>` read and test a copied mod against the engine.
