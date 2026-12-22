#!/usr/bin/env python3
"""Builds the zip to upload to the Chrome Web Store.

    python3 tools/build-store-zip.py

Writes dist/local-todo-<version>.zip with only the files the extension needs.
The manifest's "key" is left out: the Web Store assigns the ID and refuses a
manifest that has one. Your personal my-shortcuts.json is never included.
"""
import json
import os
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INCLUDE_EXT = {'.html', '.js', '.css', '.png'}
SKIP_DIRS = {'.git', 'tools', 'dist', 'store', 'node_modules'}

manifest = json.load(open(os.path.join(ROOT, 'manifest.json'), encoding='utf-8'))
manifest.pop('key', None)
version = manifest['version']

out_dir = os.path.join(ROOT, 'dist')
os.makedirs(out_dir, exist_ok=True)
out = os.path.join(out_dir, f'local-todo-{version}.zip')

files = []
for dirpath, dirnames, filenames in os.walk(ROOT):
    dirnames[:] = sorted(d for d in dirnames if d not in SKIP_DIRS and not d.startswith('.'))
    for name in sorted(filenames):
        if os.path.splitext(name)[1] in INCLUDE_EXT:
            files.append(os.path.relpath(os.path.join(dirpath, name), ROOT))

with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    z.writestr('manifest.json', json.dumps(manifest, indent=2, ensure_ascii=False) + '\n')
    for rel in files:
        z.write(os.path.join(ROOT, rel), rel)

print(f'{out}\n  manifest.json (without "key"), version {version}')
for rel in files:
    print(f'  {rel}')
