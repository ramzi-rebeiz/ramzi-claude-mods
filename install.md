# Installing the mods on a machine

How the mods get onto a machine and when a chat loads them. A release's order is Mods-5 in
[CLAUDE.md](CLAUDE.md).

**Install-1. Install on every machine that runs a chat.** An install is per machine: a user-scope
install writes that machine's `~/.claude/settings.json` and plugin cache. An install on the
desktop machine does not reach the SSH dev host, and one on the SSH host does not reach the
desktop machine.

**Install-2. On a machine without Ramzi's settings, install with these commands.** The
repository is private, so the machine needs git access to Ramzi's GitHub account.

```
claude plugin marketplace add ramzi-rebeiz/ramzi-claude-mods
claude plugin install file-tree@ramzi-claude-mods --config work=off --config jump=tree
claude plugin install tasks-and-agents@ramzi-claude-mods
claude plugin install context-inventory@ramzi-claude-mods
claude plugin install git@ramzi-claude-mods
claude plugin install mods@ramzi-claude-mods
```

**Install-8. In a cloud environment's setup script, run Install-2's commands, file-tree's `--config`
flags included, then `claude plugin update <mod>@ramzi-claude-mods` for each mod installed.** The
first cloud test (2026-11-30) ran `install` alone and loaded an old snapshot of the mods, and its
script left out the flags, so its log said 31 userConfig options were unset (Install-4).

**Install-3. On Windows, run the desktop app's own CLI when `claude` is not on PATH.** The app
ships it at `%APPDATA%\Claude\claude-code\<version>\<hash>\claude.exe`.

**Install-4. Install file-tree with the `--config` flags Install-2 gives.** Without them,
`claude plugin install file-tree@ramzi-claude-mods` reported "31 userConfig options not yet set",
so the defaults apply. The flags set the two options Ramzi's settings set
(`claude-user/ramzi.settings.json` in his config repo, `pluginConfigs` →
`file-tree@ramzi-claude-mods` → `options`), so a fresh machine matches them.

**Install-5. Uninstall a mod installed here under its upstream id, and install it under this
marketplace's.** The ids changed on 2026-11-29 ([upstream.md](upstream.md) has both), and a
machine that installed a mod under its old id runs that one until it is uninstalled.

**Install-6. Count on an install from a desktop chat on the Windows machine to load into that
chat.** On Ramzi's Windows machine (the Claude desktop app, a "This computer" session,
2026-11-29), the marketplace add and the four installs, run from a desktop chat, loaded the mods
into that same chat with no restart: tasks-and-agents' tools were registered mid-chat. Every new
chat on that machine then loaded all four by itself, with no step per session.

**Install-7. After an update on the SSH dev host, start a new chat to load it.** There (the
desktop app connected over SSH, 2026-11-29), after Mods-5's marketplace update and plugin update,
the CLI printed "Restart to apply changes" and the open chat kept the old versions. Ramzi started
a new chat to load them: he splits the session and archives the original. Archiving a chat and
unarchiving it also loaded them into that same chat (2026-11-29), since it starts its process
again. The Mods pane shows each mod's installed version under its switch, and its own at its bottom
right, to check against.
