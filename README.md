# Local Todo: a Chrome extension

Organize your work and todos inside the browser. No account and no login of its own: tasks, shortcuts and settings
are saved in Chrome's extension sync storage (`chrome.storage.sync`), so Chrome Sync keeps them the same on every
device signed in to your Chrome profile. Without Chrome Sync they simply stay on this computer.

## Install (about 1 minute)

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and select this `todo-extension` folder.
4. Pin **Local Todo** from the puzzle-piece menu so its icon stays in the toolbar.

After you edit any file, click the reload icon on the extension's card in `chrome://extensions`.

### On your other devices

Chrome doesn't install unpacked extensions on other devices for you. On each device, get this folder (for example
`git clone` the repo) and load it as above. The manifest has a fixed `key`, so the extension has the same ID
(`ahfcomncheckmihjjnjnjheejnpadifh`) everywhere, which is what lets the devices share their data. Turn on Chrome Sync
with **Extensions** (or **Sync everything**) in Chrome's settings.

## Chrome Web Store

`store/PUBLISHING.md` has every step and all the text for the store listing. Build the upload zip with
`python3 tools/build-store-zip.py`. The privacy policy is in `PRIVACY.md`.

## Syncing

- **What syncs:** tasks, projects, shortcuts and new tab settings. Changes reach your other devices within seconds,
  and open pages update by themselves.
- **What stays on each device:** the background image (too big to sync), and finished tasks older than 30 days. To
  stay under Chrome Sync's limit of about 100 KB, old finished tasks move into this device's own storage. They still
  show in the Older column. If sync fills up anyway, all finished tasks move to this device; if it's still full, you
  get a message asking you to delete some tasks. ⚙ shows how much you use.
- **Conflicts:** each task syncs on its own, so changes to different tasks on different devices never clash. If the
  same task is changed on two devices at once, the last change wins.
- **Upgrading from 1.x (local only):** 2.0 has a new fixed ID, so Chrome treats it as a new extension and can't see
  the old data. Before reloading: side panel → ⚙ → **Export backup**. Then remove the old Local Todo, load this
  folder again, and use **Import backup**. Pick the background image again.

## Using it

| Where | What it does |
|---|---|
| **Toolbar icon** or `⌘/Ctrl+Shift+K` | Quick add: the same task box as the new tab (text and a date). Enter saves, Shift + Enter adds a new line |
| **Side panel** (Chrome's side panel menu, or right-click → Add to Local Todo) | The main workspace: Today / Upcoming / All views, projects, search, edit, complete |
| **Right-click** on a page | "Add this page to Todo", "Add link to Todo", or select text → "Add "…" to Todo" |
| **Toolbar badge** | Number of tasks due today or overdue (red when something is overdue) |
| **New tab page** | Replaces Chrome's new tab: your shortcuts and a full-width, day-by-day task board. No Google search box |

### New tab page

- **Shortcuts:** click **+ Add shortcut**, or use ⚙ → **Add my most visited sites**. Chrome asks for the optional
  "top sites" permission the first time you use that button. Drag tiles to reorder them. Hover a tile and click ⋯ to edit
  or remove it.
- **Your shortcuts from Chrome's own New Tab page:** Chrome gives extensions no way to read them, so copy them with
  a small script. Run it in Terminal from this folder:

  ```bash
  python3 tools/export-chrome-shortcuts.py
  ```

  It writes `my-shortcuts.json` here (git-ignored). Reload the extension at `chrome://extensions` and open a new tab:
  the shortcuts are added once, skipping ones you already have. If you use another Chrome profile, pass its folder
  name, for example `python3 tools/export-chrome-shortcuts.py "Profile 1"`. If macOS says "Operation not permitted",
  give Terminal **Full Disk Access** in System Settings → Privacy & Security.
- **Position:** ⚙ → *Shortcuts position*: Top, Left, Right or Bottom of the task board. Changes apply as you click.
- **Tasks by day:** a calendar-style board that fills the screen. From left to right:
  - **Older**: everything before the days shown, grouped under its date (newest first).
  - **10 day columns**: the last 10 days ending with **Today** (highlighted) by default.
  - **Later**: everything after the days shown, grouped by date.

  Use **‹** and **›** to move back or ahead 10 days, and **Today** to come back. The date range is shown next to the
  arrows. To scroll the days sideways: swipe sideways on a trackpad, use Shift + mouse wheel, drag the board with the
  mouse, use the ← → keys, or drag the scrollbar under the days. The plain mouse wheel scrolls a long day up and down,
  and scrolls sideways everywhere else.

  A task appears on its due date, or on the day you created it if it has no due date. Each day has a fixed height and
  scrolls on its own. Open tasks come first (by time, then priority), finished ones at the bottom.
- **Task cards:** the first line of the text is the heading, and the rest is shown as the description. Long
  descriptions are cut after 8 lines with **Show more**. Hover a card and click the round ✓ to mark it done (click it
  again to undo). Click a card to open it: edit the text or date, **Mark as done**, or **Delete**.
- **Adding tasks:**
  - **+** on a day opens a large text box for that day. Press **Enter** to save, or **Shift + Enter**
    for a new line. There's no time field.
  - **+ Add task** next to the date range opens the same box with a **Date** field, for any date, however far
    ahead. If that day isn't on screen, a message tells you where it went.
- **Background image:** ⚙ → *Background image* → **Choose image…**, then adjust **Dim** and **Blur** so the text
  stays readable. The image is resized (max 2560 px) and stored locally. It isn't included in backups, so keep the
  original file.
  Chrome doesn't let extensions read the background set in Chrome's own theme or "Customize Chrome" panel. To use
  the same picture, pick that image file here.
- You can hide the shortcuts (⚙ → *Show shortcuts*) or the task board (⚙ → *Show tasks by day*).
- **Delete all tasks:** ⚙ → **Delete all tasks**, then click again within 5 seconds to confirm. It removes every task
  on all your synced devices (including old finished ones); projects, shortcuts and settings stay. It can't be undone.
- There's no search box on purpose: type in the address bar to search, as you would on any page.
- The first time you open a new tab after installing, Chrome asks whether to keep the change. Choose **Keep it**.
  To go back to Chrome's page, remove or turn off the extension.
- **The "Local Todo" footer** at the bottom is added by Chrome (since Chrome 138) to show which extension provides
  the page. Extensions can't remove it. To hide it, right-click it and choose **Hide footer on New Tab page**, or
  turn off **Show footer on New tab page** in Chrome's settings.

- **Projects:** use the `+` chip to create one. "Edit project" renames it, recolors it or deletes it. A deleted
  project's tasks move to Inbox.
- **Priorities** show as a colored stripe: red = high, amber = medium, blue = low.
- **Reminders:** give a task a due date and a time to get a Chrome notification at that time, with a "Mark done"
  button. Tasks with only a date show in Today and in the badge but don't notify.
- **Saving tabs:** the link button in the panel header saves the current tab as a task, and "+ Tab link" attaches the
  current tab to the task you're typing.
- **Keyboard:** `/` search, `n` new task, `Esc` close the open task.

## Backups

Removing the extension deletes this device's copy (synced data stays on your other devices). In the side panel, use
**⚙ → Export backup** to save a `.json` file
(tasks, projects, new tab shortcuts and layout), and **Import backup** to restore or merge it, for example on another
computer.

## Files

```
manifest.json    MV3 manifest (permissions, side panel, popup, shortcut)
storage.js       data layer: load/save, validation, import/export, date helpers
background.js    service worker: context menus, reminder alarms, notifications, badge
ui.js            shared UI helpers (element builder, date labels, toasts, dialogs)
sidepanel.*      main UI
popup.*          quick-add UI
newtab.*         new tab page (shortcuts, layout, tasks, background)
newtab-bg.js     paints the saved background instantly when a new tab opens
tools/           export-chrome-shortcuts.py: copies Chrome's own New Tab shortcuts
styles.css       shared styles (follows the system's light/dark mode)
icons/           toolbar and store icons
```

## Permissions and why

`storage` saves your data (synced, plus local for the background and archive) · `sidePanel` provides the panel · `contextMenus` adds the
right-click entries · `alarms` + `notifications` send reminders · `tabs` reads the current tab's title and URL when you
save it · `favicon` shows site icons next to links · `topSites` (optional) is requested only when you click
"Add my most visited sites".

Chrome will warn that `tabs` can "read your browsing history". The extension only reads the active tab's
title and URL when you ask it to save one, and nothing leaves your machine.
