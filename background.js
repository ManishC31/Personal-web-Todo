// Service worker: right-click menus, and archiving tasks another device moved out of sync.
import { archiveRemoved, addTodo, isWebUrl, BG_KEY } from './storage.js';

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'add-selection', title: 'Add "%s" to Todo', contexts: ['selection'] });
    chrome.contextMenus.create({ id: 'add-link', title: 'Add link to Todo', contexts: ['link'] });
    chrome.contextMenus.create({ id: 'add-page', title: 'Add this page to Todo', contexts: ['page'] });
  });
  chrome.action.setBadgeText({ text: '' }); // older versions showed a count here
  chrome.storage.local.remove(BG_KEY); // older versions stored a background image
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  // Must be called synchronously inside the user gesture.
  if (tab?.windowId !== undefined) chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});

  const pageUrl = isWebUrl(info.pageUrl) ? info.pageUrl : '';
  let fields = null;
  if (info.menuItemId === 'add-selection' && info.selectionText) {
    fields = { title: info.selectionText.trim().slice(0, 1000), url: pageUrl, pageTitle: tab?.title || '' };
  } else if (info.menuItemId === 'add-link' && info.linkUrl) {
    fields = { title: info.selectionText?.trim() || info.linkUrl, url: info.linkUrl, pageTitle: '' };
  } else if (info.menuItemId === 'add-page' && pageUrl) {
    fields = { title: tab?.title || pageUrl, url: pageUrl, pageTitle: tab?.title || '' };
  }
  if (fields) addTodo(fields);
});

// Cmd/Ctrl+K: on Local Todo's new tab, open today's task box there; anywhere else, open the quick-add
// popup (its date starts at today). If Chrome can't open the popup, open a new tab with the box.
chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== 'new-task-today') return;
  tab ??= (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];
  const handled = tab ? await chrome.runtime.sendMessage({ type: 'new-task-today', tabId: tab.id }).catch(() => false) : false;
  if (handled) return;
  try {
    await chrome.action.openPopup();
  } catch {
    chrome.tabs.create({ url: 'newtab.html#new-task' });
  }
});

// Finished tasks another device archived (removed from sync) are kept on this device too.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync') archiveRemoved(changes).catch(console.error);
});
