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
• Write freely: each task is a text box. The first line is the heading, the rest is the description.
• Quick add: add a task from any day, from the toolbar button (Cmd/Ctrl+Shift+K), or by right-clicking selected text, a link or a page.
• Done with one click: hover a task and click the tick.
• Reminders: give a task a time to get a Chrome notification.
• Shortcuts: your favourite sites on the new tab, in the order you like. Show or hide them.
• Your background: pick any image, with dim and blur.
• Light and dark: follows your system.
• Syncs with your Chrome profile: tasks, shortcuts and settings follow you to every device signed in to Chrome. No extra account.

Private by design: no account, no servers, no analytics, no ads. Your data stays in Chrome.
```

- **Category:** Productivity → Workflow & Planning (or "Productivity" if that's the only choice).
- **Language:** English.
- **Store icon:** `icons/icon128.png`.
- **Screenshots** (1280×800): `store/screenshot-board-light.png`, `store/screenshot-board-dark.png`,
  `store/screenshot-add-task.png`.
- **Small promo tile** (440×280): `store/promo-small-440x280.png`.
- **Marquee promo tile** (1400×560, optional): `store/promo-marquee-1400x560.png`.
- **Homepage URL** (optional): `https://github.com/ManishC31/Personal-web-Todo`
- **Support URL** (optional): `https://github.com/ManishC31/Personal-web-Todo/issues`

## 4. Privacy practices tab

**Single purpose:**

```
A to-do list on Chrome's new tab page: plan and track your tasks by day, with quick add, reminders and site shortcuts.
```

**Permission justifications:**

| Permission | Justification |
| --- | --- |
| storage | Saves the user's tasks, projects, shortcuts and settings in chrome.storage (synced with the user's Chrome profile). |
| sidePanel | Shows the task list in Chrome's side panel. |
| contextMenus | Adds right-click entries to save selected text, a link or the current page as a task. |
| alarms | Schedules reminders for tasks that have a date and time, and refreshes the toolbar badge count. |
| notifications | Shows the reminder for a task when its time comes, with a "Mark done" button. |
| tabs | Reads the active tab's title and URL only when the user saves the current page as a task from the side panel. |
| favicon | Shows site icons next to saved links and new tab shortcuts. |
| topSites (optional) | Requested only when the user clicks "Add my most visited sites", to add them as shortcuts. |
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
4. Side panel → ⚙ → **Import backup**. Pick the background image again.

On your other devices, Chrome Sync installs store extensions automatically; otherwise open the store link there.
