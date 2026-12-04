#!/usr/bin/env python3
"""Raise mods' versions in both places Mods-4 (CLAUDE.md) names, together.

Usage, from the repository's root: python3 scripts/bump-version.py <mod>:<new> [<mod>:<new> ...]
e.g. python3 scripts/bump-version.py git:0.13.0 mods:0.24.0
Each mod's .claude-plugin/plugin.json and its entry in .claude-plugin/marketplace.json move from
the version they hold to <new>; it stops, changing nothing, if a mod is missing or they disagree.
"""
import json
import re
import sys

MARKET = '.claude-plugin/marketplace.json'


def main(args: list[str]) -> int:
    if not args:
        print(__doc__)
        return 2
    market = open(MARKET).read()
    plugins = {e['name']: e for e in json.loads(market)['plugins']}
    edits: dict[str, str] = {}
    for arg in args:
        name, _, new = arg.partition(':')
        if not re.fullmatch(r'\d+\.\d+\.\d+', new):
            print(f'{arg}: give <mod>:<x.y.z>')
            return 2
        path = f'plugins/{name}/.claude-plugin/plugin.json'
        try:
            text = open(path).read()
        except FileNotFoundError:
            print(f'{name}: no {path}')
            return 2
        old = json.loads(text)['version']
        if plugins.get(name, {}).get('version') != old:
            print(f'{name}: plugin.json says {old}, marketplace.json says {plugins.get(name, {}).get("version")}')
            return 2
        edits[path] = text.replace(f'"version": "{old}"', f'"version": "{new}"', 1)
        market, n = re.subn(r'("name": "%s".*?"version": ")%s"' % (re.escape(name), re.escape(old)), r'\g<1>%s"' % new, market, count=1, flags=re.S)
        if n != 1:
            print(f'{name}: its marketplace.json entry was not found')
            return 2
        print(f'{name}: {old} -> {new}')
    for path, text in edits.items():
        open(path, 'w').write(text)
    open(MARKET, 'w').write(market)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
