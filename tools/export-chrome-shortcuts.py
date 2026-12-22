#!/usr/bin/env python3
"""Copy the shortcuts from Chrome's own New Tab page into Local Todo.

Chrome gives extensions no way to read those shortcuts, so this script reads
them from your Chrome profile on disk and writes my-shortcuts.json next to the
extension. Reload the extension and open a new tab: they're added (once; ones
you already have are skipped). The file is git-ignored.

    python3 tools/export-chrome-shortcuts.py            # Default profile
    python3 tools/export-chrome-shortcuts.py "Profile 1"
"""
import json
import os
import sys

profile = sys.argv[1] if len(sys.argv) > 1 else 'Default'
chrome = os.path.expanduser('~/Library/Application Support/Google/Chrome')
if sys.platform.startswith('linux'):
    chrome = os.path.expanduser('~/.config/google-chrome')
elif sys.platform == 'win32':
    chrome = os.path.join(os.environ.get('LOCALAPPDATA', ''), 'Google', 'Chrome', 'User Data')

prefs_path = os.path.join(chrome, profile, 'Preferences')
with open(prefs_path, encoding='utf-8') as f:
    prefs = json.load(f)

links = (prefs.get('custom_links') or {}).get('list') or []
shortcuts = [{'name': l.get('title') or '', 'url': l['url']} for l in links if l.get('url')]

out = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'my-shortcuts.json')
with open(out, 'w', encoding='utf-8') as f:
    json.dump({'source': 'chrome-ntp', 'shortcuts': shortcuts}, f, indent=2)

print(f'{len(shortcuts)} shortcuts from "{profile}" written to {out}')
for s in shortcuts:
    print(f'  {s["name"] or "(no name)"}  {s["url"]}')
if not shortcuts:
    print('None found. If you use another Chrome profile, pass its folder name, e.g. "Profile 1".')
