// Service worker: right-click menus, due-date reminders and the toolbar badge.
import { todosChanged, archiveRemoved, load, addTodo, updateTodo, reminderTime, todayStr, isWebUrl } from './storage.js';

const ALARM_PREFIX = 'todo:';
const REFRESH_ALARM = 'refresh';

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'add-selection', title: 'Add "%s" to Todo', contexts: ['selection'] });
    chrome.contextMenus.create({ id: 'add-link', title: 'Add link to Todo', contexts: ['link'] });
    chrome.contextMenus.create({ id: 'add-page', title: 'Add this page to Todo', contexts: ['page'] });
  });
  refresh();
});

chrome.runtime.onStartup.addListener(refresh);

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

// Re-sync badge and alarms whenever the data changes (from any page or another device).
// Finished tasks another device archived (removed from sync) are kept here too.
chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area === 'sync') await archiveRemoved(changes).catch(console.error);
  if (todosChanged(changes, area)) refresh();
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === REFRESH_ALARM) return refresh();
  if (!alarm.name.startsWith(ALARM_PREFIX)) return;

  const data = await load();
  const todo = data.todos.find((t) => t.id === alarm.name.slice(ALARM_PREFIX.length));
  if (!todo || todo.done) return;
  const project = data.projects.find((p) => p.id === todo.projectId);
  chrome.notifications.create(alarm.name, {
    type: 'basic',
    iconUrl: 'icons/icon128.png',
    title: 'Todo due now',
    message: todo.title,
    contextMessage: project?.name || '',
    priority: 2,
    requireInteraction: true,
    buttons: [{ title: 'Mark done' }],
  });
  refresh();
});

chrome.notifications.onButtonClicked.addListener(async (id, index) => {
  if (!id.startsWith(ALARM_PREFIX) || index !== 0) return;
  await updateTodo(id.slice(ALARM_PREFIX.length), { done: true });
  chrome.notifications.clear(id);
});

chrome.notifications.onClicked.addListener(async (id) => {
  if (!id.startsWith(ALARM_PREFIX)) return;
  const data = await load();
  const todo = data.todos.find((t) => t.id === id.slice(ALARM_PREFIX.length));
  if (todo?.url) chrome.tabs.create({ url: todo.url });
  chrome.notifications.clear(id);
});

async function refresh() {
  const data = await load();
  const today = todayStr();
  const open = data.todos.filter((t) => !t.done);

  // Badge: number of open tasks due today or earlier.
  const due = open.filter((t) => t.due && t.due <= today);
  await chrome.action.setBadgeText({ text: due.length ? String(due.length) : '' });
  await chrome.action.setBadgeBackgroundColor({ color: '#5f6368' });
  await chrome.action.setBadgeTextColor?.({ color: '#ffffff' });

  // Reminder alarms: one per open task with a future due date + time.
  const now = Date.now();
  const wanted = new Map();
  for (const t of open) {
    const at = reminderTime(t);
    if (at && at > now) wanted.set(ALARM_PREFIX + t.id, at);
  }
  const existing = await chrome.alarms.getAll();
  for (const a of existing) {
    if (a.name.startsWith(ALARM_PREFIX) && wanted.get(a.name) !== a.scheduledTime) await chrome.alarms.clear(a.name);
  }
  for (const [name, when] of wanted) {
    if (!existing.some((a) => a.name === name && a.scheduledTime === when)) chrome.alarms.create(name, { when });
  }
  // Keeps the badge right after midnight.
  if (!existing.some((a) => a.name === REFRESH_ALARM)) chrome.alarms.create(REFRESH_ALARM, { periodInMinutes: 15 });
}
