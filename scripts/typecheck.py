#!/usr/bin/env python3
"""Type-check mods against the engine's types, as Mods-6 asks (CLAUDE.md).

Usage, from the repository's root: python3 scripts/typecheck.py [<mod> ...]   (no mod: every mod)
A mod with its own tsconfig.json (file-tree) is checked in place. One without is checked in a fresh
temporary copy of its own hooks/ and types/, with file-tree's tsconfig.json and types/engine added
and nothing else of file-tree's (Build-9 in building.md). Unused-variable warnings (TS6133) are not
counted. Exits 1 when any mod has an error.
"""
import os
import shutil
import subprocess
import sys
import tempfile

TSC = ['npx', '-y', '-p', 'typescript@5.6.3', 'tsc', '-p', '.']


def errors(cwd: str) -> list[str]:
    r = subprocess.run(TSC, cwd=cwd, capture_output=True, text=True)
    return [line for line in (r.stdout + r.stderr).splitlines() if 'error TS' in line and 'TS6133' not in line]


def check(mod: str) -> list[str]:
    here = f'plugins/{mod}'
    if os.path.exists(f'{here}/tsconfig.json'):
        return errors(here)
    with tempfile.TemporaryDirectory() as scratch:
        shutil.copytree(f'{here}/hooks', f'{scratch}/hooks')
        os.makedirs(f'{scratch}/types')
        if os.path.isdir(f'{here}/types'):
            shutil.copytree(f'{here}/types', f'{scratch}/types', dirs_exist_ok=True)
        shutil.copytree('plugins/file-tree/types/engine', f'{scratch}/types/engine', dirs_exist_ok=True)
        shutil.copy('plugins/file-tree/tsconfig.json', scratch)
        return errors(scratch)


def main(mods: list[str]) -> int:
    mods = mods or sorted(m for m in os.listdir('plugins') if os.path.isdir(f'plugins/{m}/hooks'))
    bad = 0
    for mod in mods:
        found = check(mod)
        print(f'{mod}: {"ok" if not found else f"{len(found)} errors"}')
        for line in found[:20]:
            print(f'  {line}')
        bad += bool(found)
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
