import {
  todosChanged, newTabChanged, syncBytesInUse, SYNC_QUOTA, BG_KEY, INBOX_ID, MAX_SHORTCUTS,
  load, addTodo, updateTodo, deleteTodo, deleteAllTodos, loadNewTab, saveNewTab, loadBgImage, saveBgImage,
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
let pendingScroll = 'end'; // where to scroll after the next render: 'end' | 'start' | null
const expandedIds = new Set(); // cards showing their full description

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
  $('#nt-shortcuts').hidden = !settings.showShortcuts;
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

// A card shows the first line as its heading and the rest as the description
// (clamped to 8 lines, "Show more" expands). Click the card to open, edit,
// mark done or delete it; the round ✓ marks it done straight away.
function taskCard(t) {
  const project = data.projects.find((p) => p.id === t.projectId);
  const [heading, ...restLines] = t.title.split('\n');
  const rest = restLines.join('\n').trim();
  const expanded = expandedIds.has(t.id);

  return h('li', {
    class: `task-card prio-${t.priority}${t.done ? ' done' : ''}`,
    tabindex: '0',
    'aria-label': `Open task: ${heading}`,
    dataset: { id: t.id },
    onclick: (e) => {
      if (e.target.closest('a, button')) return;
      openTaskDialog({ task: t });
    },
    onkeydown: (e) => {
      if (e.key === 'Enter' && e.target === e.currentTarget) openTaskDialog({ task: t });
    },
  },
  h('button', {
    type: 'button',
    class: 'card-action',
    title: t.done ? 'Mark as not done' : 'Mark as done',
    'aria-label': t.done ? 'Mark as not done' : 'Mark as done',
    onclick: () => updateTodo(t.id, { done: !t.done }),
  }, '✓'),
  h('div', { class: 'task-head' }, heading),
  rest && h('div', { class: `task-body${expanded ? ' expanded' : ''}` }, rest),
  rest && h('button', {
    type: 'button',
    class: 'more-btn',
    hidden: true, // shown after layout if the text is actually clamped
    onclick: () => {
      if (expandedIds.has(t.id)) expandedIds.delete(t.id);
      else expandedIds.add(t.id);
      renderBoard();
    },
  }, expanded ? 'Show less' : 'Show more'),
  h('div', { class: 'meta' },
    t.dueTime && h('span', { class: 'due' }, formatTime(t.dueTime)),
    t.url && h('a', { class: 'link', href: t.url, title: t.pageTitle || t.url },
      h('img', { src: faviconUrl(t.url), alt: '' }), hostname(t.url)),
    project && project.id !== INBOX_ID
      && h('span', { class: 'proj' }, h('span', { class: 'dot', style: `background:${project.color}` }), project.name)));
}

const taskList = (items) => h('ul', { class: 'todo-list' }, items.map(taskCard));

// ---- Task modal ---------------------------------------------------------------------
//
// New from a day's "+":   big text box only (the date is that day).
// New from "+ Add task":  text box + date field, for any date.
// Existing (click card):  text + date to edit, plus Mark as done and Delete.

function longDate(d) {
  return parseDay(d).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function isOnScreen(day) {
  const end = addDays(todayStr(), windowShift);
  return day >= addDays(end, -(DAYS_SHOWN - 1)) && day <= end;
}

async function openTaskDialog({ day = null, task = null } = {}) {
  const dlg = $('#task-dialog');
  const form = dlg.querySelector('form');
  const textArea = form.elements.text;
  const dateInput = form.elements.due;
  const editing = !!task;
  const showDate = editing || !day;

  textArea.value = editing ? task.title : '';
  $('#td-title').textContent = editing ? 'Task' : day ? `New task for ${longDate(day)}` : 'New task';
  $('#td-date-row').hidden = !showDate;
  dateInput.disabled = !showDate; // a hidden required field would block saving
  dateInput.value = editing ? dayOf(task) : day || todayStr();
  $('#td-save').textContent = editing ? 'Save' : 'Add task';
  $('#td-toggle').hidden = !editing;
  $('#td-toggle').textContent = task?.done ? 'Mark as not done' : '✓  Mark as done';
  $('#td-toggle').classList.toggle('undo', !!task?.done);
  $('#td-delete').hidden = !editing;

  const closed = openDialog(dlg);
  textArea.focus();
  textArea.setSelectionRange(textArea.value.length, textArea.value.length);
  const action = await closed;

  if (action === 'delete') {
    await deleteTodo(task.id);
    return;
  }
  if (action !== 'save' && action !== 'toggle') return;

  const text = textArea.value.trim();
  const due = showDate ? dateInput.value : day;
  if (!text || !due) return;

  if (editing) {
    const patch = { title: text, due };
    if (action === 'toggle') patch.done = !task.done;
    await updateTodo(task.id, patch);
  } else {
    await addTodo({ title: text, due, projectId: INBOX_ID });
  }
  // Say where it went if that day isn't on screen right now.
  if (!isOnScreen(due)) toast(`${editing ? 'Moved to' : 'Added for'} ${longDate(due)}`);
}

// Enter saves; Shift + Enter makes a new line. (Ignored while an input method is composing.)
$('#task-dialog textarea').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.altKey && !e.isComposing) {
    e.preventDefault();
    e.target.form.requestSubmit(e.target.form.querySelector('button[value="save"]'));
  }
});

// × closes without saving; Delete and Mark as done close with their own result.
{
  const dlg = $('#task-dialog');
  const form = dlg.querySelector('form');
  dlg.querySelector('.td-close').addEventListener('click', () => dlg.close('cancel'));
  $('#td-delete').addEventListener('click', () => dlg.close('delete'));
  $('#td-toggle').addEventListener('click', () => {
    if (form.reportValidity()) dlg.close('toggle');
  });
  // Click outside the box (on the dimmed backdrop) closes it too.
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) dlg.close('cancel');
  });
}

$('#nt-add-task').addEventListener('click', () => openTaskDialog());

function column({ key, cls = '', title, sub, items, addFor, grouped, newestFirst, emptyText }) {
  const body = h('div', { class: 'day-body' });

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
        onclick: () => openTaskDialog({ day: addFor }),
      }, 'Add')),
    body);
}

function renderBoard() {
  if (!settings.showTodos) return;
  const scroller = $('#board-scroll');

  // Keep horizontal/vertical scroll positions across re-renders.
  const scrollLeft = scroller.scrollLeft;
  const bodyScroll = new Map(
    [...scroller.querySelectorAll('.day')].map((c) => [c.dataset.key, c.querySelector('.day-body').scrollTop]),
  );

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

  // Written out with "to" rather than the locale's dash, e.g. "13 Dec to 22 Dec 2026".
  const sameYear = days[0].slice(0, 4) === end.slice(0, 4);
  const from = parseDay(days[0]).toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
  const to = parseDay(end).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  $('#nt-range').textContent = `${from} to ${to}`;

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

  for (const body of scroller.querySelectorAll('.task-body')) {
    const more = body.nextElementSibling;
    if (more?.classList.contains('more-btn')) {
      more.hidden = !(body.classList.contains('expanded') || body.scrollHeight > body.clientHeight + 1);
    }
  }
}

function shiftWindow(days) {
  windowShift = days;
  // At today's window show Today on the right; otherwise start from the first day.
  pendingScroll = windowShift === 0 ? 'end' : 'start';
  renderBoard();
}

// Drag the board sideways with the mouse (anywhere except buttons/links/fields).
// A drag of more than a few pixels doesn't count as a click, so cards don't open.
{
  const scroller = $('#board-scroll');
  let pointerId = null;
  let startX = 0;
  let startLeft = 0;
  let panning = false;
  let suppressClickUntil = 0;

  scroller.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.pointerType !== 'mouse' || e.target.closest('button, a, input, textarea, select')) return;
    // Leave the scrollbar strip to the browser.
    if (e.clientY > scroller.getBoundingClientRect().top + scroller.clientHeight) return;
    pointerId = e.pointerId;
    startX = e.clientX;
    startLeft = scroller.scrollLeft;
    panning = false;
  });
  scroller.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pointerId) return;
    const dx = e.clientX - startX;
    if (!panning && Math.abs(dx) > 5) {
      panning = true;
      scroller.setPointerCapture(pointerId);
      scroller.classList.add('panning');
    }
    if (panning) {
      window.getSelection()?.removeAllRanges();
      scroller.scrollLeft = startLeft - dx;
    }
  });
  const stop = (e) => {
    if (e.pointerId !== pointerId) return;
    if (panning) suppressClickUntil = Date.now() + 250;
    scroller.classList.remove('panning');
    pointerId = null;
    panning = false;
  };
  scroller.addEventListener('pointerup', stop);
  scroller.addEventListener('pointercancel', stop);
  scroller.addEventListener('click', (e) => {
    if (Date.now() < suppressClickUntil) {
      e.stopPropagation();
      e.preventDefault();
    }
  }, true);
}

// ← / → scroll one day at a time (when not typing).
document.addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  if (document.querySelector('dialog[open]') || e.target.closest?.('input, textarea, select')) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const step = ($('#board-scroll .day')?.offsetWidth || 380) + 14;
  $('#board-scroll').scrollBy({ left: e.key === 'ArrowLeft' ? -step : step, behavior: 'smooth' });
  e.preventDefault();
});

$('#nt-prev').addEventListener('click', () => shiftWindow(windowShift - DAYS_SHOWN));
$('#nt-next').addEventListener('click', () => shiftWindow(windowShift + DAYS_SHOWN));
$('#nt-today').addEventListener('click', () => shiftWindow(0));

// Scrolling over the board:
// - Sideways trackpad swipe, or Shift + wheel: always moves the days sideways
//   (handled here, so it works even over a day's own scrolling list).
// - Plain wheel over a day whose list is long enough: scrolls that list.
// - Plain wheel anywhere else (headers, gaps, short lists): moves the days sideways.
$('#board-scroll').addEventListener('wheel', (e) => {
  if (e.ctrlKey) return; // pinch zoom
  const board = e.currentTarget;
  const unit = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? board.clientWidth : 1;
  let dx = 0;
  if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) dx = e.deltaX;
  else if (e.shiftKey) dx = e.deltaY || e.deltaX;
  else {
    const list = e.target.closest('.day-body');
    if (list && list.scrollHeight > list.clientHeight + 1) return; // let the list scroll
    dx = e.deltaY;
  }
  if (!dx) return;
  board.scrollLeft += dx * unit;
  e.preventDefault();
}, { passive: false });

// ---- Settings dialog -------------------------------------------------------------

$('#nt-settings-btn').addEventListener('click', () => {
  const form = $('#nt-settings form');
  form.elements.position.value = settings.position;
  form.elements.showTodos.checked = settings.showTodos;
  form.elements.showShortcuts.checked = settings.showShortcuts;
  form.elements.bgDim.value = settings.bgDim;
  form.elements.bgBlur.value = settings.bgBlur;
  syncBytesInUse().then((bytes) => {
    $('#nt-sync-usage').textContent = `Tasks, shortcuts and settings sync with your Chrome profile: ${(bytes / 1024).toFixed(1)} KB of ${SYNC_QUOTA / 1024} KB used. The background image stays on this device.`;
  });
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
  else if (name === 'showShortcuts') updateSettings({ showShortcuts: e.target.checked });
});

// Delete all tasks: the first click arms the button, a second click within a few
// seconds deletes. Removes them on every synced device; projects, shortcuts and
// settings stay.
{
  const btn = $('#nt-delete-all');
  let armedUntil = 0;
  let timer = 0;
  const reset = () => {
    armedUntil = 0;
    btn.classList.remove('danger-fill');
    btn.textContent = 'Delete all tasks';
  };
  btn.addEventListener('click', async () => {
    const count = data.todos.length;
    if (!count) {
      toast('There are no tasks to delete');
      return;
    }
    if (Date.now() > armedUntil) {
      armedUntil = Date.now() + 5000;
      btn.classList.add('danger-fill');
      btn.textContent = `Click again to delete all ${count} task${count === 1 ? '' : 's'}`;
      clearTimeout(timer);
      timer = setTimeout(reset, 5000);
      return;
    }
    clearTimeout(timer);
    reset();
    btn.disabled = true;
    try {
      await deleteAllTodos();
      expandedIds.clear();
      toast(`Deleted ${count} task${count === 1 ? '' : 's'}`);
    } finally {
      btn.disabled = false;
    }
  });
  $('#nt-settings').addEventListener('close', () => {
    clearTimeout(timer);
    reset();
  });
}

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

// Shortcuts copied from Chrome's own New Tab page by tools/export-chrome-shortcuts.py,
// which writes my-shortcuts.json into the extension folder. Chrome has no API for
// those shortcuts, so this file is the bridge. Imported once per file version;
// URLs you already have are skipped, and ones you delete here stay deleted.
async function importChromeShortcuts() {
  // Only for a copy loaded from the folder: Web Store installs have no such file.
  if (chrome.runtime.getManifest().update_url) return;
  let file;
  try {
    const res = await fetch(chrome.runtime.getURL('my-shortcuts.json'), { cache: 'no-store' });
    if (!res.ok) return;
    file = await res.json();
  } catch {
    return; // no file: nothing to import
  }
  const list = Array.isArray(file?.shortcuts) ? file.shortcuts : [];
  const signature = JSON.stringify(list);
  if (!list.length || localStorage.getItem('importedChromeShortcuts') === signature) return;

  const current = await loadNewTab();
  const have = new Set(current.shortcuts.map((s) => normalizeUrl(s.url)));
  const added = [];
  for (const s of list) {
    const url = normalizeUrl(String(s.url || ''));
    if (!url || !isWebUrl(url) || have.has(url)) continue;
    have.add(url);
    added.push({ id: uid(), title: String(s.name || s.title || '').slice(0, 60) || hostname(url), url });
  }
  localStorage.setItem('importedChromeShortcuts', signature);
  if (!added.length) return;
  const room = MAX_SHORTCUTS - current.shortcuts.length;
  await updateSettings({ shortcuts: [...current.shortcuts, ...added.slice(0, room)] });
  toast(`Added ${Math.min(added.length, room)} shortcuts from Chrome`);
}

// Storage errors (e.g. Chrome Sync full) are shown instead of failing silently.
window.addEventListener('unhandledrejection', (e) => toast(e.reason?.message || String(e.reason)));

// ---- Sync with other tabs / the side panel ----------------------------------------

chrome.storage.onChanged.addListener(async (changes, area) => {
  if (todosChanged(changes, area)) {
    data = await load();
    renderBoard();
  }
  if (newTabChanged(changes, area) && !$('#shortcut-dialog').open) {
    settings = await loadNewTab();
    applyLayout();
    applyBackground();
    renderShortcuts();
    renderBoard();
  }
  if (area === 'local' && changes[BG_KEY]) {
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
importChromeShortcuts();
