# ramzi-claude-mods — Task Checklist

> **Tasks-1. Keep all tracking in this file.** `CLAUDE.md`, the other docs and `plugins/` carry no
> tracking state; a brief for a task lives in a doc named for its content, linked from the item.
> **Tasks-2. Keep the scope to this repo:** the mods in this marketplace and its docs. Ramzi's
> other Claude Code configuration is tracked in his config repo's `TASKS.md`.

### Task badges

**Tasks-4. Open every task item with the same scannable coding** on its first line,
`<state> <kind> <owner>`, and put the **prose on the line beneath it**.

**State** — ⬜ open. A finished item is cleared, not flipped (Tasks-9).

**Kind** — 🧱 **blocker** (nothing else here can move until it is resolved) · 🔧 **deferrable**
(a decision or piece of work that can happen later without rework).

**Owner** — 🏠 **Ramzi** (with Claude) can resolve it alone · 🤝 **Needs \<who\>** — waits on
someone outside this repo.

**Tasks-5. Give every task item a permanent id, `T-<n>`,** opening its bold title. Give a new
item the next unused number; never renumber, never reuse an id: a deleted item retires its
number, so sweep this file and its git history for the highest id ever issued before adding one.

**Tasks-9. Clear a finished item in the same edit as the work that finishes it**, once what it
decided or produced is written where it persists (the code, its tests, `CLAUDE.md`, the style
guide); never leave it for a "clean up completed tasks" request.

## Open items

- ⬜ 🔧 🏠 **T-1 · Build the Git mod: a Graph tab and a PRs tab**
  *(Ramzi, 2026-11-30; was T-27 in the config repo. The Graph tab draws a graph like VS Code's
  but clearer, headed by how far the current branch is ahead of and behind main. The PRs tab is a
  filterable, sortable table of his open PRs across every repo, with GitHub links. It uses no AI
  tokens. His answers to the design questions are the brief:
  [git-mod-plan.md](git-mod-plan.md). Waits on his go, since it is a large build)*
