import {
  todosChanged, syncBytesInUse, SYNC_QUOTA, INBOX_ID, PRIORITIES, PROJECT_COLORS,
  load, addTodo, updateTodo, deleteTodo, deleteTodos,
  addProject, updateProject, deleteProject, exportData, importData,
  todayStr, addDays, dueStatus, sortTodos, isWebUrl, normalizeUrl,
} from './storage.js';
import { $, h, formatDue, hostname, faviconUrl, toast, openDialog } from './ui.js';

const SMART_VIEWS = [
  { id: 'today', label: 'Today', match: (t, today) => t.due && t.due <= today },
  { id: 'upcoming', label: 'Upcoming', match: (t, today) => t.due && t.due > today },
  { id: 'all', label: 'All', match: () => true },
];

const state = {
  data: { projects: [], todos: [] },
  view: localStorage.getItem('view') || 'today',
  search: '',
  expandedId: null,
  attachTab: false,
};
let renderPending = false;
let lastDay = todayStr();

const projectById = (id) => state.data.projects.find((p) => p.id === id);
const isProjectView = () => !SMART_VIEWS.some((v) => v.id === state.view);

function viewMatcher() {
  const smart = SMART_VIEWS.find((v) => v.id === state.view);
  return smart ? smart.match : (t) => t.projectId === state.view;
}

function setView(id) {
  state.view = id;
  state.expandedId = null;
  localStorage.setItem('view', id);
  render();
}

async function currentTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab && isWebUrl(tab.url) ? tab : null;
}

// ---- Rendering -------------------------------------------------------------------

// Don't rebuild the list while the user is typing in a task's editor;
// render once they leave the field instead.
function isEditing() {
  const a = document.activeElement;
  return !!a?.closest?.('.todo-list') && a.matches('textarea, input[type=text], input[type=url], input[type=date], input[type=time]');
}

function render() {
  if (isEditing()) {
    renderPending = true;
    return;
  }
  renderPending = false;
  if (isProjectView() && !projectById(state.view)) state.view = 'all';
  renderChips();
  renderHeader();
  renderList();
}

function renderChips() {
  const today = todayStr();
  const open = state.data.todos.filter((t) => !t.done);
  const chip = (id, label, count, { color, danger } = {}) =>
    h('button', {
      type: 'button',
      class: `chip${state.view === id ? ' active' : ''}`,
      'aria-pressed': String(state.view === id),
      onclick: () => setView(id),
    },
    color && h('span', { class: 'dot', style: `background:${color}` }),
    label,
    count ? h('span', { class: `count${danger ? ' danger' : ''}` }, count) : null);

  const smart = SMART_VIEWS.map((v) => {
    const items = open.filter((t) => v.match(t, today));
    return chip(v.id, v.label, items.length);
  });
  const projects = state.data.projects.map((p) =>
    chip(p.id, p.name, open.filter((t) => t.projectId === p.id).length, { color: p.color }));

  $('#chips').replaceChildren(
    ...smart,
    h('span', { class: 'chip-sep', 'aria-hidden': 'true' }),
    ...projects,
    h('button', { type: 'button', class: 'chip add', title: 'New project', 'aria-label': 'New project', onclick: newProject }, '+'),
  );
  $('#chips .chip.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function renderHeader() {
  const project = isProjectView() ? projectById(state.view) : null;
  $('#view-title').textContent = project ? project.name : SMART_VIEWS.find((v) => v.id === state.view).label;
  $('#edit-project').hidden = !project;
}

function renderList() {
  const today = todayStr();
  const match = viewMatcher();
  const q = state.search.trim().toLowerCase();
  const items = state.data.todos.filter(
    (t) => match(t, today) && (!q || [t.title, t.notes, t.url, t.pageTitle].some((s) => s.toLowerCase().includes(q))),
  );

  const open = sortTodos(items.filter((t) => !t.done), state.view === 'upcoming' ? 'due' : 'priority');
  let done = items.filter((t) => t.done);
  if (state.view === 'today') done = done.filter((t) => t.doneAt && todayStr(new Date(t.doneAt)) === today);
  done.sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));

  $('#list').replaceChildren(...open.map(renderTodo));

  const empty = $('#empty');
  empty.hidden = open.length > 0;
  empty.textContent = q
    ? 'No tasks match your search.'
    : {
      today: 'Nothing due today. Add a task above or pick a project.',
      upcoming: 'No upcoming tasks with a due date.',
      all: 'No tasks yet. Add your first one above.',
    }[state.view] || 'No open tasks in this project.';

  $('#done-section').hidden = done.length === 0;
  $('#done-count').textContent = `Completed (${done.length})`;
  $('#done-list').replaceChildren(...done.map(renderTodo));
  $('#clear-done').onclick = async (e) => {
    e.preventDefault();
    if (await confirmDialog(`Delete ${done.length} completed task${done.length === 1 ? '' : 's'} in this view?`)) {
      deleteTodos(done.map((t) => t.id));
    }
  };
}

function renderTodo(t) {
  const expanded = state.expandedId === t.id;
  const status = dueStatus(t);
  const project = projectById(t.projectId);

  const meta = h('div', { class: 'meta' },
    t.due && h('span', { class: `due ${t.done ? '' : status}` }, formatDue(t)),
    t.url && h('a', {
      class: 'link',
      href: t.url,
      title: t.pageTitle || t.url,
      onclick: (e) => {
        e.preventDefault();
        chrome.tabs.create({ url: t.url, active: !(e.metaKey || e.ctrlKey) });
      },
    }, h('img', { src: faviconUrl(t.url), alt: '' }), hostname(t.url)),
    !isProjectView() && project && h('span', { class: 'proj' }, h('span', { class: 'dot', style: `background:${project.color}` }), project.name),
    t.notes && !expanded && h('span', { class: 'has-notes', title: t.notes.slice(0, 300) }, 'Notes'),
  );

  return h('li', { class: `todo prio-${t.priority}${t.done ? ' done' : ''}${expanded ? ' expanded' : ''}`, dataset: { id: t.id } },
    h('input', {
      type: 'checkbox',
      class: 'check',
      checked: t.done,
      'aria-label': t.done ? 'Mark as not done' : 'Mark as done',
      onchange: (e) => updateTodo(t.id, { done: e.target.checked }),
    }),
    h('div', { class: 'body' },
      h('button', { type: 'button', class: 'title', 'aria-expanded': String(expanded), onclick: () => toggleExpand(t.id) }, t.title || '(untitled)'),
      meta,
      expanded && renderEditor(t)),
  );
}

function prioritySelect(value, onchange, attrs = {}) {
  return h('select', { value, onchange, ...attrs }, PRIORITIES.map((p) => h('option', { value: p.id }, p.label)));
}

// Enter saves the field (by leaving it, which fires 'change'); Shift + Enter adds a new line.
function enterSaves(e) {
  if (e.key === 'Enter' && !e.shiftKey && !e.altKey && !e.isComposing) {
    e.preventDefault();
    e.stopPropagation();
    e.target.blur();
  }
}

function renderEditor(t) {
  const save = (patch) => updateTodo(t.id, patch);
  return h('div', { class: 'editor' },
    h('label', {}, 'Task', h('textarea', {
      rows: '2', value: t.title, maxlength: '5000', onkeydown: enterSaves,
      onchange: (e) => {
        const v = e.target.value.trim();
        if (v) save({ title: v });
        else e.target.value = t.title;
      },
    })),
    h('label', {}, 'Notes', h('textarea', {
      rows: '3', value: t.notes, placeholder: 'Details, sub-steps, context… (Shift + Enter for a new line)', onkeydown: enterSaves,
      onchange: (e) => save({ notes: e.target.value }),
    })),
    h('div', { class: 'row' },
      h('label', {}, 'Project', h('select', { value: t.projectId, onchange: (e) => save({ projectId: e.target.value }) },
        state.data.projects.map((p) => h('option', { value: p.id }, p.name)))),
      h('label', {}, 'Priority', prioritySelect(t.priority, (e) => save({ priority: e.target.value })))),
    h('div', { class: 'row' },
      h('label', {}, 'Due date', h('input', { type: 'date', value: t.due, onchange: (e) => save({ due: e.target.value }) })),
      h('label', { title: 'Set a time to get a reminder notification' }, 'Remind at',
        h('input', { type: 'time', value: t.dueTime, disabled: !t.due, onchange: (e) => save({ dueTime: e.target.value }) }))),
    h('label', {}, 'Link', h('input', {
      type: 'url', value: t.url, placeholder: 'https://…',
      onchange: (e) => {
        const url = normalizeUrl(e.target.value);
        if (url === null) {
          toast('That is not a web link (http/https).', true);
          e.target.value = t.url;
        } else {
          save({ url, pageTitle: url === t.url ? t.pageTitle : '' });
        }
      },
    })),
    h('div', { class: 'editor-actions' },
      h('button', {
        type: 'button', class: 'danger',
        onclick: async () => {
          if (await confirmDialog(`Delete “${t.title}”?`)) {
            state.expandedId = null;
            deleteTodo(t.id);
          }
        },
      }, 'Delete'),
      h('button', { type: 'button', onclick: () => toggleExpand(t.id) }, 'Close')),
  );
}

function toggleExpand(id) {
  state.expandedId = state.expandedId === id ? null : id;
  document.activeElement?.blur?.();
  render();
  if (state.expandedId) {
    const li = document.querySelector(`.todo[data-id="${CSS.escape(id)}"]`);
    li?.scrollIntoView({ block: 'nearest' });
    li?.querySelector('.editor input')?.focus();
  }
}

// ---- Dialogs --------------------------------------------------------------------

async function confirmDialog(message, okLabel = 'Delete') {
  $('#cd-message').textContent = message;
  $('#cd-ok').textContent = okLabel;
  return (await openDialog($('#confirm-dialog'))) === 'ok';
}

async function projectDialog(project) {
  const dlg = $('#project-dialog');
  const form = dlg.querySelector('form');
  $('#pd-title').textContent = project ? 'Edit project' : 'New project';
  $('#pd-delete').hidden = !project || project.id === INBOX_ID;
  form.elements.name.value = project?.name || '';
  const current = project?.color || PROJECT_COLORS[state.data.projects.length % PROJECT_COLORS.length];
  $('#pd-colors').replaceChildren(
    h('legend', {}, 'Color'),
    ...PROJECT_COLORS.map((c) => h('input', {
      type: 'radio', name: 'color', value: c, checked: c === current, style: `--swatch:${c}`, 'aria-label': c,
    })),
  );
  const action = await openDialog(dlg);
  return { action, name: form.elements.name.value.trim(), color: form.elements.color.value };
}

async function newProject() {
  const { action, name, color } = await projectDialog(null);
  if (action !== 'save' || !name) return;
  const p = await addProject(name, color);
  state.data = await load(); // make sure the new project is known before switching to it
  setView(p.id);
}

$('#edit-project').addEventListener('click', async () => {
  const project = projectById(state.view);
  if (!project) return;
  const { action, name, color } = await projectDialog(project);
  if (action === 'save' && name) {
    updateProject(project.id, { name, color });
  } else if (action === 'delete') {
    const count = state.data.todos.filter((t) => t.projectId === project.id).length;
    const msg = count
      ? `Delete project “${project.name}”? Its ${count} task${count === 1 ? '' : 's'} will move to Inbox.`
      : `Delete project “${project.name}”?`;
    if (await confirmDialog(msg)) {
      await deleteProject(project.id);
      setView(INBOX_ID);
    }
  }
});

// ---- Add form -----------------------------------------------------------------------

for (const p of PRIORITIES) $('#new-priority').append(h('option', { value: p.id }, p.label));

$('#new-due').addEventListener('input', (e) => {
  $('#new-time').disabled = !e.target.value;
  if (!e.target.value) $('#new-time').value = '';
});

$('#attach-tab').addEventListener('click', (e) => {
  state.attachTab = !state.attachTab;
  e.currentTarget.setAttribute('aria-pressed', String(state.attachTab));
});

function defaultsForView() {
  const fields = { projectId: isProjectView() ? state.view : INBOX_ID };
  if (state.view === 'today') fields.due = todayStr();
  if (state.view === 'upcoming') fields.due = addDays(todayStr(), 1);
  return fields;
}

$('#add-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const titleInput = $('#new-title');
  let title = titleInput.value.trim();
  const fields = { ...defaultsForView(), priority: $('#new-priority').value };
  if ($('#new-due').value) {
    fields.due = $('#new-due').value;
    fields.dueTime = $('#new-time').value;
  }
  if (state.attachTab) {
    const tab = await currentTab();
    if (tab) {
      fields.url = tab.url;
      fields.pageTitle = tab.title || '';
      if (!title) title = tab.title || tab.url;
    } else {
      toast('The current tab is not a web page, so no link was attached.');
    }
  }
  if (!title) {
    titleInput.focus();
    return;
  }
  await addTodo({ ...fields, title });
  titleInput.value = '';
  $('#new-priority').value = 'none';
  $('#new-due').value = '';
  $('#new-time').value = '';
  $('#new-time').disabled = true;
  state.attachTab = false;
  $('#attach-tab').setAttribute('aria-pressed', 'false');
  titleInput.focus();
});

$('#save-tab').addEventListener('click', async () => {
  const tab = await currentTab();
  if (!tab) {
    toast('This tab cannot be saved (not a web page).', true);
    return;
  }
  await addTodo({ ...defaultsForView(), title: tab.title || tab.url, url: tab.url, pageTitle: tab.title || '' });
  toast('Saved the current tab as a task');
});

// ---- Search, settings, keyboard ----------------------------------------------------

$('#search').addEventListener('input', (e) => {
  state.search = e.target.value;
  renderList();
});

$('#open-settings').addEventListener('click', async () => {
  const bytes = await syncBytesInUse();
  const n = state.data.todos.length;
  $('#usage').textContent = `${n} task${n === 1 ? '' : 's'} in ${state.data.projects.length} project${state.data.projects.length === 1 ? '' : 's'}. Chrome Sync: ${(bytes / 1024).toFixed(1)} KB of ${SYNC_QUOTA / 1024} KB used.`;
  openDialog($('#settings-dialog'));
});

$('#export-btn').addEventListener('click', async () => {
  const blob = new Blob([await exportData()], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: `local-todo-backup-${todayStr()}.json` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast('Backup downloaded');
});

$('#import-btn').addEventListener('click', () => $('#import-file').click());
$('#import-file').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    const { added, updated } = await importData(await file.text());
    toast(`Imported: ${added} added, ${updated} updated`);
    $('#settings-dialog').close();
  } catch (err) {
    toast(err.message, true);
  }
});

document.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return;
  if (e.key === 'Escape' && state.expandedId) {
    state.expandedId = null;
    document.activeElement?.blur?.();
    render();
    return;
  }
  const typing = e.target.closest?.('input, textarea, select');
  if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === '/') {
    e.preventDefault();
    $('#search').focus();
  } else if (e.key === 'n') {
    e.preventDefault();
    $('#new-title').focus();
  }
});

document.addEventListener('focusout', () => {
  setTimeout(() => {
    if (renderPending && !isEditing()) render();
  });
});

window.addEventListener('unhandledrejection', (e) => toast(e.reason?.message || String(e.reason)));

// ---- Data sync ---------------------------------------------------------------------

async function reload() {
  state.data = await load();
  render();
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (todosChanged(changes, area)) reload();
});

// Re-render after midnight so Today/overdue labels stay right.
setInterval(() => {
  if (todayStr() !== lastDay) {
    lastDay = todayStr();
    render();
  }
}, 60_000);

reload();
