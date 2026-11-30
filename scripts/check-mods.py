#!/usr/bin/env python3
"""Check every mod in this marketplace against the contract in CLAUDE.md (Mods-1 to Mods-4, and Mods-8's shared files).

    python3 scripts/check-mods.py              before a push (the .githooks/pre-push hook runs it)
    python3 scripts/check-mods.py --installed  after a release, also checks the copies agree (Mods-5)

Exits 1 and lists every failure; prints "ok" otherwise.
"""
import json
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
MARKET = 'ramzi-claude-mods'
failures: list[str] = []


def fail(msg: str) -> None:
    failures.append(msg)


def hooks_source(plugin: pathlib.Path) -> str:
    """Every hook module but the tests, as the Mods pane reads them to pick a switch."""
    out = []
    for f in sorted((plugin / 'hooks').glob('*')):
        if f.suffix in ('.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs') and '.test.' not in f.name:
            out.append(f.read_text())
    return '\n'.join(out)


def git(*args: str, cwd: pathlib.Path = ROOT) -> str:
    return subprocess.run(['git', '-C', str(cwd), *args], capture_output=True, text=True).stdout.strip()


market = json.loads((ROOT / '.claude-plugin/marketplace.json').read_text())
mods_src = hooks_source(ROOT / 'plugins/mods')
ai_table = mods_src[mods_src.find('const AI: Record'):]
ai_table = ai_table[: ai_table.find('\n}\n')]

for entry in market['plugins']:
    name, version = entry['name'], entry['version']
    plugin = ROOT / entry['source']
    manifest = json.loads((plugin / '.claude-plugin/plugin.json').read_text())

    # Mods-4: one version in two places.
    if manifest.get('version') != version:
        fail(f'{name}: plugin.json says {manifest.get("version")}, marketplace.json says {version}')

    if name == 'mods':
        continue
    src = hooks_source(plugin)
    # Mods-1: it reads its own switch and closes its pane when off.
    if 'switches.json' not in src:
        fail(f'{name}: its hooks never read switches.json, so the Mods pane cannot switch it in the open chat')
    if f"'{name}'" not in src and f'"{name}"' not in src:
        fail(f'{name}: its hooks never name its own key "{name}"')
    has_pane = "component: 'Pane'" in src or 'component: "Pane"' in src
    if has_pane and 'ui.close' not in src:
        fail(f'{name}: it draws a pane but never closes it (ui.close), so switching off leaves the tab open')
    if '$.tool.register' in src and 'isDeferred: true' not in src:
        fail(f'{name}: it registers a tool but never defers it, so switched off its definition still rides in every request')
    # Mods-3: its token cost is audited in the Mods pane.
    if f"'{name}'" not in ai_table:
        fail(f'{name}: no entry in the AI table of plugins/mods/hooks/register.tsx (Mods-3)')
    # Mods-6: it has tests.
    if not list(plugin.glob('hooks/*.test.*')) and not list(plugin.glob('tests/*.test.*')):
        fail(f'{name}: no tests')

# Mods-8: a file copied into several mods (each mod installs on its own, so none can import another's)
# is held by every mod named here and stays byte-identical in each. File Tree's hit.tsx is its own, a
# row's click layer, so it is not named for hit.tsx.
ALL = tuple(e['name'] for e in market['plugins'])
SHARED = {
    'hooks/platform.ts': ALL,
    'hooks/connectors.ts': ('tasks-and-agents', 'context-inventory'),
    'hooks/hit.tsx': ('mods', 'tasks-and-agents'),
    'hooks/drawn.ts': ('mods', 'tasks-and-agents', 'file-tree'),
}
for rel, holders in SHARED.items():
    copies = {}
    for name in holders:
        path = ROOT / 'plugins' / name / rel
        if path.exists():
            copies[name] = path.read_bytes()
        else:
            fail(f'{name}: has no {rel}, the copy every mod in SHARED shares (copy it from {next(iter(copies), "another holder")})')
    if len(set(copies.values())) > 1:
        fail(f'{rel} differs between {", ".join(copies)}: change one copy, then copy it to the others')

# The app picks which hook draws a pane, and which pane a message or press goes to, from each hook's
# matcher as it reads it off the source, the reading `claude plugin validate` prints. A ui.render
# matcher or a requestId it cannot read prints as `=?` and never draws in the app, though the test
# engine still routes it: File Tree 0.25.0's Preview tab, its id imported from another module, never
# opened. Matchers built in a loop (`element: \`c:${key}\``) also print `=?` and do work, so only these fail.
for entry in market['plugins']:
    out = subprocess.run(['claude', 'plugin', 'validate', str(ROOT / entry['source'])], capture_output=True, text=True)
    for m in sorted(set(re.findall(r'[\w.]+\{[^}]*\}', out.stdout + out.stderr))):
        if 'requestId=?' in m or (m.startswith('ui.render{') and '=?' in m):
            fail(f'{entry["name"]}: claude plugin validate reads the hook {m} as unknown, so the app never routes it: write the id as a literal in the file that registers the hook')

if '--installed' in sys.argv:
    # Mods-5: this clone, GitHub, Claude Code's marketplace clone and the installed versions agree.
    if git('status', '--porcelain'):
        fail('this clone has uncommitted changes')
    git('fetch', '-q', 'origin')
    head, remote = git('rev-parse', 'HEAD'), git('rev-parse', 'origin/main')
    if head != remote:
        fail(f'this clone is at {head[:7]}, GitHub origin/main at {remote[:7]}: push or pull')
    clone = pathlib.Path.home() / '.claude/plugins/marketplaces' / MARKET
    if not clone.exists():
        fail(f'no marketplace clone at {clone}')
    elif git('rev-parse', 'HEAD', cwd=clone) != head:
        fail(f'Claude Code\'s marketplace clone is at {git("rev-parse", "HEAD", cwd=clone)[:7]}, this clone at {head[:7]}: run claude plugin marketplace update {MARKET}')
    listing = subprocess.run(['claude', 'plugin', 'list'], capture_output=True, text=True).stdout
    for entry in market['plugins']:
        hit = re.search(rf'{re.escape(entry["name"])}@{MARKET}\s*\n\s*Version:\s*(\S+)', listing)
        if not hit:
            fail(f'{entry["name"]}: not installed from {MARKET}')
        elif hit.group(1) != entry['version']:
            fail(f'{entry["name"]}: installed {hit.group(1)}, released {entry["version"]}: run claude plugin update {entry["name"]}@{MARKET}')

if failures:
    print('check-mods: the contract in CLAUDE.md is not met:', file=sys.stderr)
    for f in failures:
        print(f'  - {f}', file=sys.stderr)
    sys.exit(1)
print('ok')
