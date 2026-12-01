# The Git mod: what Ramzi asked for

The brief for a mod not built yet, from Ramzi's answers on 2026-11-30. It is tracked as T-27 in
the config repo's `TASKS.md`. Read this, the mod contract in [CLAUDE.md](CLAUDE.md),
[building.md](building.md) and [style-guide.md](style-guide.md) before building it. Delete this
file in the release that ships the mod, once each answer below lives in the code, its tests or
the style guide.

## Shape

- **One mod, named "Git", with tabs** in one pane: **Graph** and **PRs**. Shared logic (repo
  discovery, `gh` and `git` calls, branch to PR matching, ahead/behind) has one code path, used by
  both tabs (Mods-8).
- **No AI tokens.** Everything comes from `git` and `gh`; nothing is added to what Claude reads,
  so its Mods-3 entry is the abacus.
- **It reads, and fetches.** A refresh button runs `git fetch` so ahead/behind is current. It
  never checks out, rebases, pushes or deletes.
- **Off in VS Code**, as every mod is (Mods-1).

## Graph tab

- **Headline: how far the current branch is ahead of and behind `origin/main`** (the repo's
  default branch on GitHub), e.g. "3 ahead · 12 behind main". This is the thing Ramzi values most
  in VS Code's graph.
- **Repo picker** listing every git repo under `~`. A toggle, on by default, makes it follow the
  repo most recently edited in this session. Ramzi can pick another repo to look at any time, and
  it switches back to the most recent one as soon as edits land again.
- **Branches drawn: main, Ramzi's own branches (`<repo>-ramzi-<n>`, the view branches) and their
  origins.** Others' branches are hidden, with a switch to show all.
- **Lanes plus labels for stacking**: each branch has its own coloured lane from where it left
  main, labelled "from main" or "on dc-ramzi-40", so whether branches are stacked or parallel
  reads at a glance. In VS Code Ramzi could not tell.
- **PR badges on branch tips**: each tip carries its PR number and state, linked to GitHub, so
  he can tell which dots belong to a PR.
- **Seeing the graph get cleaned up**: what Ramzi most wants beyond the headline is to see old
  branches go away once their PRs merge. A merged branch should read as done or drop off, never
  linger as a live lane.
- **Commits:**
  - **Hover:** a card like VS Code's, with author and co-author, date, full message, files
    changed with +/−, branch chips, and the hash with a copy control and "Open on GitHub".
  - **Click:** references the commit in the next message, as File Tree's selection does.
  - **Right-click menu:** copy hash, open on GitHub, open the PR, compare with main, and open
    the diff in File Tree's Preview tab.

## PRs tab

- **Only open PRs authored by Ramzi, across every repo he can see**: a `gh search prs` with
  author set to him, not just the cloned repos.
- **Columns:**
  - repo, branch and PR number, each linked to GitHub;
  - About: the PR title as written;
  - review state (approved, changes asked, waiting);
  - CI (passing, failing, running);
  - age and last activity;
  - how far the PR's branch is ahead of and behind main.
- **Every column filters and sorts.** The search box says "Search" and matches every column
  (memory: search boxes say "Search").
- A row's branch should link to the Graph tab on that branch, through the shared branch-to-PR
  match.

## Left to settle at build time (Ramzi did not decide these)

Take these defaults unless he says otherwise when the build starts:

- How often it refreshes: on pane open, on the refresh button, and every few minutes while
  open, within `gh`'s rate limit.
- What the terminal draws: the PRs table and the headline at least; the drawn graph may be
  desktop only.
- What "done" looks like for a merged branch: dimmed and folded, or dropped.
