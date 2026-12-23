# Local Todo privacy policy

Last updated: 23 December 2026

Local Todo is a to-do list for Chrome's new tab page. It is built to keep your data with you.

## What the extension stores

- **Tasks, projects, new tab shortcuts and settings** are saved in Chrome's extension storage
  (`chrome.storage.sync`). If you use Chrome Sync, Chrome copies this data between the devices signed in to your
  Chrome profile, under Google's own sync terms. If you don't, it stays on your computer.
- **Old finished tasks** (older than 30 days) are saved only on the device where they are
  (`chrome.storage.local`).

## What the developer receives

Nothing. Local Todo has no server, no analytics, no ads and no tracking. It doesn't send your data anywhere, and the
developer can't see it.

## Permissions

- **storage:** to save your tasks and settings.
- **sidePanel:** to show the task list in Chrome's side panel.
- **contextMenus:** to add selected text, links or pages as tasks from the right-click menu.
- **tabs:** to read the title and address of the current tab, only when you choose to save it as a task.
- **favicon:** to show site icons next to links and shortcuts.
- **bookmarks:** used only when you turn on "Show bookmarks", to show bookmarks from your bookmarks bar
  on the new tab. A bookmark is changed or deleted only when you choose Edit or Delete on it there.
  Bookmarks never leave your browser.
- **New tab page:** the extension replaces Chrome's new tab page with your task board.

## Removing your data

Use "Delete all tasks" in the new tab settings, or remove the extension. Removing it deletes its data from that
device. Data synced through Chrome Sync is managed in your Google Account's Chrome Sync settings.

## Contact

Questions: open an issue at https://github.com/ManishC31/Personal-web-Todo/issues
