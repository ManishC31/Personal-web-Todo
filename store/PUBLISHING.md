# Publishing Local Todo on the Chrome Web Store

Everything below is ready to copy. The upload zip is built by `tools/build-store-zip.py`; the images are in this
folder.

## 1. Build the zip

```bash
cd ~/workspace/todo-extension && python3 tools/build-store-zip.py
```

This writes `dist/local-todo-<version>.zip` (without the manifest `key`, which the store doesn't allow, and without
your `my-shortcuts.json`).

## 2. Upload

1. Open the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).
2. Click **New item** (or **Add new item**) and upload the zip from `dist/`.

## 3. Store listing tab

**Description** (paste as is):

```
Local Todo turns your new tab page into a simple, calm to-do board.

• Tasks by day: the last 10 days side by side, like a calendar, with Older and Later columns for everything else. Move back or ahead 10 days, or scroll sideways.
• Write freely: each task is a note. The first line is the heading, the rest is the description. Press Enter to save.
• Plan ahead: "Add future task" puts a task on any date, or use the + on any day.
• Quick add: press Cmd+K (Ctrl+K on Windows) for a new task today, click the toolbar button, or right-click selected text, a link or a page.
• Done with one click: hover a task and click the tick.
• Shortcuts: your favourite sites on the new tab, in the order you like.
• Bookmarks bar: show your bookmarks on one line and pick which ones appear. Right-click a bookmark to open, edit, copy or hide it, just like Chrome's bookmarks bar.
• Light, dark or system theme, with a clean glass look.
• Tidy up: delete finished tasks in one go.
• Syncs with your Chrome profile: tasks, shortcuts and settings follow you to every device signed in to Chrome. No extra account.

Private by design: no account, no servers, no analytics, no ads. Your data stays in Chrome.
```

- **Category:** Productivity → Workflow & Planning (or "Productivity" if that's the only choice).
- **Language:** English.
- **Store icon:** `icons/icon128.png`.
- **Screenshots** (1280×800, the store takes up to 5). Upload in this order:
  1. `store/screenshot-1-week-dark.png`: the week board (shown first, so it's the main image).
  2. `store/screenshot-2-week-light.png`: light theme.
  3. `store/screenshot-3-task.png`: the task box.
  4. `store/screenshot-4-bookmarks.png`: choosing bookmarks.
  5. `store/screenshot-6-settings.png`: settings and privacy.

  Spare: `store/screenshot-5-bookmark-menu.png` (the bookmark right-click menu); swap it in for 4 or 5 if you prefer.
- **Small promo tile** (440×280): `store/promo-small-440x280.png`.
- **Marquee promo tile** (1400×560, optional): `store/promo-marquee-1400x560.png`.

All images are PNG at the exact size, with no transparency. They are made from `store/art.html` (open it with
`#shot-1` … `#shot-6`, `#small` or `#marquee`), using the raw app captures in `store/source/`. The sample sites
use `example.com` addresses and letter icons, so no real brand appears.
- **Homepage URL** (optional): `https://github.com/ManishC31/Personal-web-Todo`
- **Support URL** (optional): `https://github.com/ManishC31/Personal-web-Todo/issues`

## 4. Privacy practices tab

**Single purpose:**

```
A to-do list on Chrome's new tab page: plan and track your tasks by day, with quick add and site shortcuts.
```

**Permission justifications:**

| Permission | Justification |
| --- | --- |
| storage | Saves the user's tasks, projects, shortcuts and settings in chrome.storage (synced with the user's Chrome profile). |
| sidePanel | Shows the task list in Chrome's side panel. |
| contextMenus | Adds right-click entries to save selected text, a link or the current page as a task. |
| tabs | Reads the active tab's title and URL only when the user saves the current page as a task from the side panel. |
| favicon | Shows site icons next to saved links and new tab shortcuts. |
| bookmarks | Used only when the user turns on "Show bookmarks" in settings, to show a line of their bookmarks-bar bookmarks on the new tab and let them pick which ones. The right-click menu on a bookmark offers the same Edit and Delete as Chrome's bookmarks bar; bookmarks are changed only when the user picks one of those. |
| New tab override | The extension's main page is the to-do board shown on the new tab page. |

**Remote code:** No, I am not using remote code. (All scripts are in the package.)

**Data usage:** tick nothing in "What user data do you plan to collect". The extension doesn't collect or send any
user data; it only stores it in the user's own Chrome storage. Then tick all three certifications (not sold, not used
for unrelated purposes, not used for creditworthiness).

**Privacy policy URL:** `https://github.com/ManishC31/Personal-web-Todo/blob/main/PRIVACY.md`

## 5. Distribution tab

- **Visibility: Unlisted** (only people with the link can find it). Choose *Public* if you want it searchable.
- **Regions:** all regions.
- **Payment:** free.

## 6. Submit for review

Click **Submit for review**. Review usually takes a few days; you'll get an email. Every later update: bump
`version` in `manifest.json`, rebuild the zip, then **Package → Upload new package** in the dashboard and submit again.

## 7. Switching from the unpacked copy

The store gives the extension a new ID, so it starts empty:

1. In the unpacked copy: side panel → ⚙ → **Export backup**.
2. Remove the unpacked Local Todo at `chrome://extensions`.
3. Install from your store link, open a new tab and click **Keep it**.
4. Side panel → ⚙ → **Import backup**.

On your other devices, Chrome Sync installs store extensions automatically; otherwise open the store link there.
