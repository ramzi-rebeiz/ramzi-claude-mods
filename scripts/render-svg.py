#!/usr/bin/env python3
"""Render SVG pictures in headless Chrome, light and dark side by side, to look at them (Mods-6).

Usage: python3 scripts/render-svg.py <out.png> <picture.svg | -> [...] [--scale N]
Each picture is a file holding one SVG's markup, or `-` for one SVG per line on stdin (a mod's
picture functions print them: `npx -y tsx -e "import {...} from './plugins/<mod>/hooks/...'; ..."`).
The page shows every picture at --scale (2 by default) over a light and a dark background, with
`prefers-color-scheme` set for each half, and writes the screenshot to <out.png>.
"""
import shutil
import subprocess
import sys
import tempfile
import urllib.parse


def chrome() -> str:
    for name in ('google-chrome', 'chromium', 'chromium-browser'):
        found = shutil.which(name)
        if found:
            return found
    sys.exit('no Chrome or Chromium on PATH')


def main(args: list[str]) -> int:
    scale = 2
    if '--scale' in args:
        at = args.index('--scale')
        scale = int(args[at + 1])
        del args[at : at + 2]
    if len(args) < 2:
        print(__doc__)
        return 2
    out, sources = args[0], args[1:]
    svgs: list[str] = []
    for src in sources:
        svgs += [line for line in sys.stdin.read().splitlines() if line.strip()] if src == '-' else [open(src).read()]
    img = ''.join(f'<div style="margin:6px 0"><img src="data:image/svg+xml;utf8,{urllib.parse.quote(s)}" style="zoom:{scale}"></div>' for s in svgs)
    page = f'''<html><body style="margin:0;display:flex">
<div style="color-scheme:light;background:#ffffff;padding:12px;flex:1">{img}</div>
<div style="color-scheme:dark;background:#1e1e1e;padding:12px;flex:1">{img}</div>
</body></html>'''
    with tempfile.NamedTemporaryFile('w', suffix='.html', delete=False) as f:
        f.write(page)
    height = 40 + len(svgs) * 30 * scale
    subprocess.run([chrome(), '--headless=new', '--no-sandbox', f'--screenshot={out}', f'--window-size=900,{height}', f'file://{f.name}'], capture_output=True)
    print(out)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
