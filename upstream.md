# Where each mod comes from

Whose each mod in `plugins/` is, under what terms, and how to take its author's next release.

| Mod | Upstream id and command | Copied from | Terms |
| --- | --- | --- | --- |
| `file-tree` | `filetree`, `/filetree` | [data-goblin/claude-code-filetree](https://github.com/data-goblin/claude-code-filetree) by Kurt Buhler, at `3dadea6` (upstream 0.9.1), in commit `71f3376` | MIT: [plugins/file-tree/LICENSE](plugins/file-tree/LICENSE) |
| `tasks-and-agents` | `helper-desk`, `/helpers` | Ben AI's `benai-mods` bundle of 2026-11-13, the free [Claude Code Mods Pack](https://benai.kit.com/claude-code-mods-pack), in commit `b7dd405` | none shipped |
| `context-inventory` | `chat-inventory`, `/inventory` | the same bundle, in commit `be03c73` | none shipped |
| `mods` | `mods`, `/mods` | the same bundle, in commit `be03c73` | none shipped |
| `git` | none: `git`, `/git` | written here for Ramzi (Git 0.1.0), no upstream | Ramzi's own |

**Upstream-1. Keep this repository private.** Ben AI's bundle has no public repository and ships
no licence, so his code is not ours to publish.

**Upstream-2. Keep file-tree's `LICENSE`, and its author, homepage and licence in
`.claude-plugin/marketplace.json`.** MIT asks that its copyright and permission notice go with
every copy. `ACKNOWLEDGEMENTS.md` beside it is upstream's file: leave it as upstream wrote it.

**Upstream-3. Mark every change to a copied mod "Ramzi's patch" in a comment where it is made.**
The markers are how the next upstream release gets the same changes.

**Upstream-4. Take an upstream release by copying it over the mod's folder and applying every
patch again.** Before the copy, list the patches: `grep -rn "Ramzi's patch" plugins/<mod>` and
`git log -p -- plugins/<mod>`. After it, apply each, which includes keeping this repository's id,
command and switch key in place of the upstream ones and cutting every branch for a system other
than Windows and Linux. Then run Mods-6 in [CLAUDE.md](CLAUDE.md).

**Upstream-5. Never treat file-tree's `scripts/ci/greps.sh` as this repository's check.** It is
upstream's, it forbids code comments, and so it fails on every patch marker.
