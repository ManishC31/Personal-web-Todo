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
- **What stays on each device:** finished tasks older than 30 days. To
  stay under Chrome Sync's limit of about 100 KB, old finished tasks move into this device's own storage. They still
  show in the Older column. If sync fills up anyway, all finished tasks move to this device; if it's still full, you
  get a message asking you to delete some tasks. ⚙ shows how much you use.
- **Conflicts:** each task syncs on its own, so changes to different tasks on different devices never clash. If the
  same task is changed on two devices at once, the last change wins.
- **Upgrading from 1.x (local only):** 2.0 has a new fixed ID, so Chrome treats it as a new extension and can't see
  the old data. Before reloading: side panel → ⚙ → **Export backup**. Then remove the old Local Todo, load this
  folder again, and use **Import backup**.

## Using it

| Where | What it does |
|---|---|
| `⌘K` (Mac) / `Ctrl+K` | New task for today. On the new tab it opens the task box there; on any other page it opens the quick-add popup. Change it at chrome://extensions/shortcuts |
| **Toolbar icon** | Quick add: the same task box as the new tab (text and a date). Enter saves, Shift + Enter adds a new line |
| **Side panel** (Chrome's side panel menu, or right-click → Add to Local Todo) | The main workspace: Today / Upcoming / All views, projects, search, edit, complete |
| **Right-click** on a page | "Add this page to Todo", "Add link to Todo", or select text → "Add "…" to Todo" |
| **New tab page** | Replaces Chrome's new tab: your shortcuts and a full-width, day-by-day task board. No Google search box |

### New tab page

- **Shortcuts:** click **+ Add shortcut**. Drag tiles to reorder them. Hover a tile and click ⋯ to edit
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
  mouse, or use the ← → keys. There is no scrollbar: a soft fade at the left or right edge shows there are more days that way. The plain mouse wheel scrolls a long day up and down,
  and scrolls sideways everywhere else.

  A task appears on its due date, or on the day you created it if it has no due date. Each day has a fixed height and
  scrolls on its own. Open tasks come first (by time, then priority), finished ones at the bottom.
- **Task cards:** the first line of the text is the heading, and the rest is shown as the description. Long
  descriptions are cut after 8 lines with **Show more**. Hover a card and click the round ✓ to mark it done (click it
  again to undo). Click a card to open it: edit the text or date, **Mark as done**, or **Delete**.
- **Adding tasks:**
  - **+** on a day opens a large text box for that day. Press **Enter** to save, or **Shift + Enter**
    for a new line. There's no time field.
  - **Add future task** next to the date range opens the same box with a **Date** field (starting at tomorrow),
    for any date, however far ahead. If that day isn't on screen, a message tells you where it went.
- **Bookmarks bar:** ⚙ → *Show bookmarks*. One line at the top shows as many bookmarks from Chrome's bookmarks bar as fit. **Customize** at the
  end lets you tick which ones to show, including bookmarks inside folders. Until you do, the first 10 are shown;
  **Reset to default** goes back to those. Right-click a bookmark for the same options as Chrome's bookmarks bar:
  open in a new tab, window or Incognito window, Edit…, Copy link, Delete (with Undo), Hide from new tab and
  Bookmark manager. Your choice syncs; bookmarks themselves sync through Chrome as usual.
- **Theme:** ⚙ → *Theme* → **System**, **Light** or **Dark**. System follows your computer's setting. The choice
  applies to the new tab, side panel and quick add, and syncs to your other devices.
- You can hide the shortcuts (⚙ → *Show shortcuts*) or the task board (⚙ → *Show tasks by day*).
- **Delete completed tasks / Delete all tasks:** ⚙ → click the button and confirm in the popup.
  It removes the finished tasks (or every task) on all your synced devices, including old finished ones; projects,
  shortcuts and settings stay. It can't be undone.
- There's no search box on purpose: type in the address bar to search, as you would on any page.
- The first time you open a new tab after installing, Chrome asks whether to keep the change. Choose **Keep it**.
  To go back to Chrome's page, remove or turn off the extension.
- **The "Local Todo" footer** at the bottom is added by Chrome (since Chrome 138) to show which extension provides
  the page. Extensions can't remove it. To hide it, right-click it and choose **Hide footer on New Tab page**, or
  turn off **Show footer on New tab page** in Chrome's settings.

- **Projects:** use the `+` chip to create one. "Edit project" renames it, recolors it or deletes it. A deleted
  project's tasks move to Inbox.
- **Priorities** show as a colored stripe: red = high, amber = medium, blue = low.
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
background.js    service worker: right-click menus, keeps archived tasks from other devices
ui.js            shared UI helpers (element builder, date labels, toasts, dialogs)
sidepanel.*      main UI
popup.*          quick-add UI
newtab.*         new tab page (shortcuts, layout, tasks)
newtab-bookmarks.js  bookmarks bar on the new tab: Customize picker and right-click menu
theme.js         applies the System / Light / Dark theme before the page draws
tools/           export-chrome-shortcuts.py: copies Chrome's own New Tab shortcuts; build-store-zip.py builds the upload zip
styles.css       shared styles and both themes
icons/           toolbar and store icons (logo.svg is the source)
store/           Web Store screenshots, promo tiles, art.html that makes them, and PUBLISHING.md
```

## Permissions and why

`storage` saves your data (synced, plus a local archive of old finished tasks) · `sidePanel` provides the panel · `contextMenus` adds the
right-click entries · `tabs` reads the current tab's title and URL when you
save it · `favicon` shows site icons next to links · `bookmarks` shows your bookmarks bar for
*Show bookmarks*, and edits or deletes a bookmark only when you choose that from its right-click menu.

Chrome will warn that `tabs` can "read your browsing history". The extension only reads the active tab's
title and URL when you ask it to save one, and nothing leaves your machine.
