#!/usr/bin/env python3
"""Install a pushed release on this host and check every copy, Mods-5's steps after the push.

Usage, from the repository's root, once `git push origin HEAD:main` has gone through on its own line:
  python3 scripts/install-release.py <mod> [<mod> ...]
It updates the marketplace clone, then each mod (installing one not yet installed), then runs
`scripts/check-mods.py --installed`. It never pushes. Exits 1 when a step fails.
"""
import subprocess
import sys

MARKET = 'ramzi-claude-mods'


def run(argv: list[str]) -> subprocess.CompletedProcess[str]:
    r = subprocess.run(argv, capture_output=True, text=True)
    out = (r.stdout + r.stderr).strip().splitlines()
    print(f'$ {" ".join(argv)}\n  {out[-1] if out else ""}')
    return r


def main(mods: list[str]) -> int:
    if not mods:
        print(__doc__)
        return 2
    if run(['claude', 'plugin', 'marketplace', 'update', MARKET]).returncode:
        return 1
    for mod in mods:
        r = run(['claude', 'plugin', 'update', f'{mod}@{MARKET}'])
        if r.returncode and 'not installed' in (r.stdout + r.stderr).lower():
            r = run(['claude', 'plugin', 'install', f'{mod}@{MARKET}'])
        if r.returncode:
            return 1
    return 1 if run(['python3', 'scripts/check-mods.py', '--installed']).returncode else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
