import {
  STORAGE_KEY, NEWTAB_KEY, BG_KEY, INBOX_ID, MAX_SHORTCUTS,
  load, addTodo, updateTodo, loadNewTab, saveNewTab, loadBgImage, saveBgImage,
  todayStr, addDays, dueStatus, sortTodos, normalizeUrl, isWebUrl, uid,
} from './storage.js';
import { $, h, formatTime, hostname, faviconUrl, toast, openDialog } from './ui.js';

// Number of day columns shown (ending with today). Anything earlier goes to "Older".
const DAYS_SHOWN = 10;

let settings = await loadNewTab();
let data = await load();
let bgImage = await loadBgImage();
let lastDay = todayStr();

// Board state
let windowShift = 0; // days the 10-day window is moved from "ending today" (multiples of 10)
let addingDay = null; // day key whose "add task" box is open
let pendingScroll = 'end'; // where to scroll after the next render: 'end' | 'start' | null

// ---- Background image ----------------------------------------------------------

function cacheSet(key, value) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // Cache is only for fast first paint; storage.local is the source of truth.
  }
}

function applyBackground() {
  const root = document.documentElement;
  root.classList.toggle('has-bg', !!bgImage);
  if (bgImage) root.style.setProperty('--bg-image', `url("${bgImage}")`);
  else root.style.removeProperty('--bg-image');
  root.style.setProperty('--bg-dim', String(settings.bgDim / 100));
  root.style.setProperty('--bg-blur', `${settings.bgBlur}px`);
  $('#bg-preview').style.backgroundImage = bgImage ? `url("${bgImage}")` : '';
  $('#bg-remove').hidden = !bgImage;
  cacheSet('bgImage', bgImage);
  cacheSet('bgDim', String(settings.bgDim));
  cacheSet('bgBlur', String(settings.bgBlur));
}

// Scales big photos down to at most 2560px and re-encodes as JPEG (usually < 1 MB).
async function imageFileToDataUrl(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2560 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.86);
}

$('#bg-choose').addEventListener('click', () => $('#bg-file').click());

$('#bg-file').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    bgImage = await imageFileToDataUrl(file);
  } catch {
    toast('That file could not be read as an image.', true);
    return;
  }
  applyBackground();
  await saveBgImage(bgImage);
});

$('#bg-remove').addEventListener('click', async () => {
  bgImage = '';
  applyBackground();
  await saveBgImage('');
});

// ---- Layout -------------------------------------------------------------------

function applyLayout() {
  $('#nt-layout').className = `nt-layout pos-${settings.position}${settings.showTodos ? '' : ' no-todos'}`;
  $('#nt-board').hidden = !settings.showTodos;
}

async function updateSettings(patch) {
  const boardWasHidden = !settings.showTodos;
  settings = { ...settings, ...patch };
  applyLayout();
  applyBackground();
  renderShortcuts();
  if (boardWasHidden && settings.showTodos) {
    pendingScroll = windowShift === 0 ? 'end' : 'start';
    renderBoard();
  }
  await saveNewTab(settings);
}

// ---- Shortcuts ----------------------------------------------------------------

let dragId = null;

function renderShortcuts() {
  const tiles = settings.shortcuts.map((s) =>
    h('div', {
      class: 'shortcut',
      draggable: 'true',
      dataset: { id: s.id },
      ondragstart: (e) => {
        dragId = s.id;
        e.dataTransfer.effectAllowed = 'move';
        e.currentTarget.classList.add('dragging');
      },
      ondragend: (e) => {
        dragId = null;
        e.currentTarget.classList.remove('dragging');
        document.querySelectorAll('.shortcut.drop-target').forEach((el) => el.classList.remove('drop-target'));
      },
      ondragover: (e) => {
        if (!dragId || dragId === s.id) return;
        e.preventDefault();
        e.currentTarget.classList.add('drop-target');
      },
      ondragleave: (e) => e.currentTarget.classList.remove('drop-target'),
      ondrop: (e) => {
        e.preventDefault();
        moveShortcut(dragId, s.id);
      },
    },
    h('a', { href: s.url, class: 'sc-link', draggable: 'false', title: `${s.title}\n${s.url}` },
      h('span', { class: 'sc-icon' }, h('img', { src: faviconUrl(s.url, 32), alt: '' })),
      h('span', { class: 'sc-title' }, s.title)),
    h('button', {
      type: 'button',
      class: 'sc-edit',
      title: 'Edit shortcut',
      'aria-label': `Edit ${s.title}`,
      onclick: () => editShortcut(s),
    }, '⋯')));

  const addTile = settings.shortcuts.length < MAX_SHORTCUTS
    && h('button', { type: 'button', class: 'shortcut sc-add', onclick: () => editShortcut(null) },
      h('span', { class: 'sc-icon' }, '+'),
      h('span', { class: 'sc-title' }, 'Add shortcut'));

  $('#shortcuts').replaceChildren(...tiles, addTile);
}

function moveShortcut(fromId, toId) {
  const list = [...settings.shortcuts];
  const from = list.findIndex((s) => s.id === fromId);
  const to = list.findIndex((s) => s.id === toId);
  if (from < 0 || to < 0 || from === to) return;
  const [item] = list.splice(from, 1);
  list.splice(to, 0, item);
  updateSettings({ shortcuts: list });
}

async function editShortcut(shortcut) {
  const dlg = $('#shortcut-dialog');
  const form = dlg.querySelector('form');
  $('#sd-title').textContent = shortcut ? 'Edit shortcut' : 'Add shortcut';
  $('#sd-delete').hidden = !shortcut;
  form.elements.title.value = shortcut?.title || '';
  form.elements.url.value = shortcut?.url || '';

  const action = await openDialog(dlg);
  if (action === 'delete' && shortcut) {
    updateSettings({ shortcuts: settings.shortcuts.filter((s) => s.id !== shortcut.id) });
    return;
  }
  if (action !== 'save') return;

  const url = normalizeUrl(form.elements.url.value);
  if (!url) {
    toast('Please enter a web address, like example.com', true);
    return;
  }
  const title = form.elements.title.value.trim() || hostname(url);
  const shortcuts = shortcut
    ? settings.shortcuts.map((s) => (s.id === shortcut.id ? { ...s, title, url } : s))
    : [...settings.shortcuts, { id: uid(), title, url }];
  updateSettings({ shortcuts });
}

// ---- Day board ------------------------------------------------------------------
//
// Columns, left to right:  Older | 10 days | Later
// The 10 days end today by default; ‹ and › move them back or ahead by 10.
// "Older" holds everything before the shown days, "Later" everything after.
// A task belongs to its due date, or to the day it was created if it has none.

const dayOf = (t) => t.due || todayStr(new Date(t.createdAt));

function parseDay(d) {
  const [y, m, dd] = d.split('-').map(Number);
  return new Date(y, m - 1, dd);
}

function dayTitle(d, today) {
  if (d === today) return 'Today';
  if (d === addDays(today, -1)) return 'Yesterday';
  if (d === addDays(today, 1)) return 'Tomorrow';
  return parseDay(d).toLocaleDateString(undefined, { weekday: 'long' });
}

function dayDate(d) {
  const date = parseDay(d);
  const otherYear = date.getFullYear() !== new Date().getFullYear();
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(otherYear ? { year: 'numeric' } : {}) });
}

// Open tasks first (by time, then priority), finished ones at the bottom.
function orderTasks(list) {
  const open = sortTodos(list.filter((t) => !t.done), 'due');
  const done = list.filter((t) => t.done).sort((a, b) => (a.doneAt || 0) - (b.doneAt || 0));
  return [...open, ...done];
}

function taskCard(t) {
  const project = data.projects.find((p) => p.id === t.projectId);
  const overdue = !t.done && dueStatus(t) === 'overdue';
  return h('li', { class: `todo prio-${t.priority}${t.done ? ' done' : ''}` },
    h('input', {
      type: 'checkbox',
      class: 'check',
      checked: t.done,
      'aria-label': t.done ? 'Mark as not done' : 'Mark as done',
      onchange: (e) => updateTodo(t.id, { done: e.target.checked }),
    }),
    h('div', { class: 'body' },
      h('div', { class: 'nt-title', title: t.notes ? t.notes.slice(0, 300) : null }, t.title),
      h('div', { class: 'meta' },
        overdue && h('span', { class: 'due overdue' }, 'Overdue'),
        t.dueTime && h('span', { class: 'due' }, formatTime(t.dueTime)),
        t.url && h('a', { class: 'link', href: t.url, title: t.pageTitle || t.url },
          h('img', { src: faviconUrl(t.url), alt: '' }), hostname(t.url)),
        project && project.id !== INBOX_ID
          && h('span', { class: 'proj' }, h('span', { class: 'dot', style: `background:${project.color}` }), project.name),
        t.notes && h('span', { class: 'has-notes', title: t.notes.slice(0, 300) }, 'Notes'))));
}

const taskList = (items) => h('ul', { class: 'todo-list' }, items.map(taskCard));

function addBox(day, title) {
  const close = () => {
    addingDay = null;
    renderBoard();
  };
  return h('form', { class: 'day-add', autocomplete: 'off', onsubmit: (e) => addForDay(e, day) },
    h('input', {
      name: 'title',
      type: 'text',
      maxlength: '1000',
      placeholder: 'Task name, then Enter',
      'aria-label': `New task for ${title}`,
      onkeydown: (e) => {
        if (e.key === 'Escape') close();
      },
      // Close an empty box when you click elsewhere. The delay lets that click finish first.
      onblur: (e) => {
        if (e.target.value.trim()) return;
        setTimeout(() => {
          if (addingDay === day && !document.activeElement?.matches('.day-add input')) close();
        }, 150);
      },
    }));
}

function openAddBox(day) {
  addingDay = day;
  renderBoard();
  document.querySelector(`.day[data-key="${day}"] .day-add input`)?.focus();
}

function column({ key, cls = '', title, sub, items, addFor, grouped, newestFirst, emptyText }) {
  const body = h('div', { class: 'day-body' });
  if (addFor && addingDay === addFor) body.append(addBox(addFor, title));

  if (!items.length) {
    body.append(h('p', { class: 'day-empty' }, emptyText));
  } else if (grouped) {
    // Older / Upcoming: sub-sections per date.
    const groups = new Map();
    for (const t of items) {
      const d = dayOf(t);
      if (!groups.has(d)) groups.set(d, []);
      groups.get(d).push(t);
    }
    const dates = [...groups.keys()].sort();
    if (newestFirst) dates.reverse();
    for (const d of dates) {
      const weekday = parseDay(d).toLocaleDateString(undefined, { weekday: 'short' });
      body.append(h('div', { class: 'group-label' }, `${weekday}, ${dayDate(d)}`), taskList(orderTasks(groups.get(d))));
    }
  } else {
    body.append(taskList(orderTasks(items)));
  }

  return h('section', { class: `day ${cls}`, dataset: { key }, 'aria-label': `${title}, ${sub}` },
    h('header', { class: 'day-head' },
      h('div', { class: 'day-title' }, title, h('span', { class: 'day-date' }, sub)),
      addFor && h('button', {
        type: 'button',
        class: 'day-add-btn',
        title: `Add a task for ${title === 'Today' ? 'today' : `${title}, ${sub}`}`,
        'aria-label': `Add a task for ${title}, ${sub}`,
        onclick: () => openAddBox(addFor),
      }, '+')),
    body);
}

async function addForDay(e, day) {
  e.preventDefault();
  const input = e.currentTarget.elements.title;
  const title = input.value.trim();
  if (!title) return;
  input.value = '';
  await addTodo({ title, due: day, projectId: INBOX_ID });
}

function renderBoard() {
  if (!settings.showTodos) return;
  const scroller = $('#board-scroll');

  // Keep horizontal/vertical scroll and a half-typed task across re-renders.
  const scrollLeft = scroller.scrollLeft;
  const bodyScroll = new Map(
    [...scroller.querySelectorAll('.day')].map((c) => [c.dataset.key, c.querySelector('.day-body').scrollTop]),
  );
  const active = document.activeElement;
  const focusKey = active?.matches?.('.day-add input') ? active.closest('.day').dataset.key : null;
  const focusValue = focusKey ? active.value : '';

  const today = todayStr();
  const end = addDays(today, windowShift);
  const days = Array.from({ length: DAYS_SHOWN }, (_, i) => addDays(end, i - (DAYS_SHOWN - 1)));
  const byDay = new Map(days.map((d) => [d, []]));
  const older = [];
  const later = [];
  for (const t of data.todos) {
    const d = dayOf(t);
    if (d < days[0]) older.push(t);
    else if (d > end) later.push(t);
    else byDay.get(d).push(t);
  }

  $('#nt-range').textContent = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
    .formatRange(parseDay(days[0]), parseDay(end));

  scroller.replaceChildren(
    column({
      key: 'older', cls: 'older', title: 'Older', sub: `Before ${dayDate(days[0])}`,
      items: older, grouped: true, newestFirst: true, emptyText: 'Nothing earlier.',
    }),
    ...days.map((d) => column({
      key: d, cls: d === today ? 'today' : '', title: dayTitle(d, today), sub: dayDate(d),
      items: byDay.get(d), addFor: d, emptyText: d === today ? 'Nothing planned yet.' : 'No tasks.',
    })),
    column({
      key: 'later', cls: 'later', title: 'Later', sub: `After ${dayDate(end)}`,
      items: later, grouped: true, emptyText: 'Nothing scheduled after this.',
    }),
  );

  for (const c of scroller.querySelectorAll('.day')) {
    const top = bodyScroll.get(c.dataset.key);
    if (top) c.querySelector('.day-body').scrollTop = top;
  }
  if (pendingScroll === 'end') scroller.scrollLeft = scroller.scrollWidth; // Today + Later in view
  else if (pendingScroll === 'start') scroller.scrollLeft = 0; // Older + first days in view
  else scroller.scrollLeft = scrollLeft;
  pendingScroll = null;

  if (focusKey) {
    const input = scroller.querySelector(`.day[data-key="${focusKey}"] .day-add input`);
    if (input) {
      input.value = focusValue;
      input.focus();
    }
  }
}

function shiftWindow(days) {
  windowShift = days;
  addingDay = null;
  // At today's window show Today on the right; otherwise start from the first day.
  pendingScroll = windowShift === 0 ? 'end' : 'start';
  renderBoard();
}

$('#nt-prev').addEventListener('click', () => shiftWindow(windowShift - DAYS_SHOWN));
$('#nt-next').addEventListener('click', () => shiftWindow(windowShift + DAYS_SHOWN));
$('#nt-today').addEventListener('click', () => shiftWindow(0));

// Mouse wheel: over a day whose list is long enough to scroll, it scrolls that list.
// Everywhere else on the board (headers, gaps, short lists) it scrolls the days sideways.
$('#board-scroll').addEventListener('wheel', (e) => {
  if (Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return; // trackpad sideways swipe: native
  const list = e.target.closest('.day-body');
  if (list && list.scrollHeight > list.clientHeight + 1) return;
  e.currentTarget.scrollLeft += e.deltaY;
  e.preventDefault();
}, { passive: false });

// ---- Settings dialog -------------------------------------------------------------

$('#nt-settings-btn').addEventListener('click', () => {
  const form = $('#nt-settings form');
  form.elements.position.value = settings.position;
  form.elements.showTodos.checked = settings.showTodos;
  form.elements.bgDim.value = settings.bgDim;
  form.elements.bgBlur.value = settings.bgBlur;
  openDialog($('#nt-settings'));
});

// Sliders preview while dragging; the value is saved on release ('change').
$('#nt-settings form').addEventListener('input', (e) => {
  const { name } = e.target;
  if (name === 'bgDim') document.documentElement.style.setProperty('--bg-dim', String(e.target.value / 100));
  if (name === 'bgBlur') document.documentElement.style.setProperty('--bg-blur', `${e.target.value}px`);
});

// Changes apply live so you can see the layout while choosing.
$('#nt-settings form').addEventListener('change', (e) => {
  const { name } = e.target;
  if (name === 'bgDim' || name === 'bgBlur') updateSettings({ [name]: Number(e.target.value) });
  else if (name === 'position') updateSettings({ position: e.target.value });
  else if (name === 'showTodos') updateSettings({ showTodos: e.target.checked });
});

$('#nt-import-top').addEventListener('click', async () => {
  // Optional permission, asked for only when you use this button.
  const granted = await chrome.permissions.request({ permissions: ['topSites'] });
  if (!granted) {
    toast('Permission not granted, nothing imported.');
    return;
  }
  const sites = await chrome.topSites.get();
  const have = new Set(settings.shortcuts.map((s) => s.url));
  const room = MAX_SHORTCUTS - settings.shortcuts.length;
  const added = sites
    .filter((s) => isWebUrl(s.url) && !have.has(s.url))
    .slice(0, Math.min(10, room))
    .map((s) => ({ id: uid(), title: s.title || hostname(s.url), url: s.url }));
  await updateSettings({ shortcuts: [...settings.shortcuts, ...added] });
  toast(added.length ? `Added ${added.length} shortcut${added.length === 1 ? '' : 's'}` : 'No new sites to add');
});

// ---- Sync with other tabs / the side panel ----------------------------------------

chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== 'local') return;
  if (changes[STORAGE_KEY]) {
    data = await load();
    renderBoard();
  }
  if (changes[NEWTAB_KEY] && !$('#shortcut-dialog').open) {
    settings = await loadNewTab();
    applyLayout();
    applyBackground();
    renderShortcuts();
    renderBoard();
  }
  if (changes[BG_KEY]) {
    bgImage = await loadBgImage();
    applyBackground();
  }
});

// New day: shift the columns and bring Today back into view.
setInterval(() => {
  if (todayStr() !== lastDay) {
    lastDay = todayStr();
    if (windowShift === 0) pendingScroll = 'end';
    renderBoard();
  }
}, 60_000);

applyLayout();
applyBackground();
renderShortcuts();
renderBoard();
