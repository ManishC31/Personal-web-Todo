// Shared data layer. Everything lives in chrome.storage.local under one key.
// Used by the background worker, the side panel and the popup.

export const STORAGE_KEY = 'localTodo';
export const INBOX_ID = 'inbox';

export const PRIORITIES = [
  { id: 'none', label: 'No priority' },
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
];
const RANK = { high: 0, medium: 1, low: 2, none: 3 };

export const PROJECT_COLORS = [
  '#6366f1', '#0ea5e9', '#10b981', '#f59e0b',
  '#ef4444', '#ec4899', '#8b5cf6', '#64748b',
];

const HEX = /^#[0-9a-f]{6}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;

export const uid = () => crypto.randomUUID();

export function isWebUrl(url) {
  try {
    return ['http:', 'https:'].includes(new URL(url).protocol);
  } catch {
    return false;
  }
}

// Turns user input like "example.com/page" into a full URL.
// Returns '' for empty input and null for something that isn't a web link.
export function normalizeUrl(input) {
  const v = (input || '').trim();
  if (!v) return '';
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`;
  return isWebUrl(withScheme) ? withScheme : null;
}

const str = (v, max = 20000) => (typeof v === 'string' ? v.slice(0, max) : '');

function cleanProject(p) {
  if (!p || typeof p.id !== 'string' || typeof p.name !== 'string' || !p.name.trim()) return null;
  return {
    id: p.id,
    name: p.name.trim().slice(0, 60),
    color: HEX.test(p.color) ? p.color : PROJECT_COLORS[0],
  };
}

function cleanTodo(t) {
  if (!t || typeof t.id !== 'string' || typeof t.title !== 'string') return null;
  const due = DATE.test(t.due) ? t.due : '';
  const done = t.done === true;
  return {
    id: t.id,
    projectId: typeof t.projectId === 'string' ? t.projectId : INBOX_ID,
    title: str(t.title, 5000),
    notes: str(t.notes),
    url: isWebUrl(t.url) ? t.url : '',
    pageTitle: str(t.pageTitle, 500),
    priority: typeof t.priority === 'string' && t.priority in RANK ? t.priority : 'none',
    due,
    dueTime: due && TIME.test(t.dueTime) ? t.dueTime : '',
    done,
    doneAt: done && Number.isFinite(t.doneAt) ? t.doneAt : null,
    createdAt: Number.isFinite(t.createdAt) ? t.createdAt : Date.now(),
  };
}

function normalize(raw) {
  const projects = (Array.isArray(raw?.projects) ? raw.projects : []).map(cleanProject).filter(Boolean);
  if (!projects.some((p) => p.id === INBOX_ID)) {
    projects.unshift({ id: INBOX_ID, name: 'Inbox', color: PROJECT_COLORS[0] });
  }
  const ids = new Set(projects.map((p) => p.id));
  const todos = (Array.isArray(raw?.todos) ? raw.todos : [])
    .map(cleanTodo)
    .filter(Boolean)
    .map((t) => (ids.has(t.projectId) ? t : { ...t, projectId: INBOX_ID }));
  return { version: 1, projects, todos };
}

export async function load() {
  const res = await chrome.storage.local.get(STORAGE_KEY);
  return normalize(res[STORAGE_KEY]);
}

// Serialises read-modify-write cycles within one page/worker so quick
// successive edits don't overwrite each other.
let queue = Promise.resolve();
function mutate(fn) {
  const run = queue.then(async () => {
    const data = await load();
    const result = await fn(data);
    await chrome.storage.local.set({ [STORAGE_KEY]: normalize(data) });
    return result;
  });
  queue = run.catch(() => {});
  return run;
}

// ---- Todos ---------------------------------------------------------------

export const addTodo = (fields) =>
  mutate((d) => {
    const t = cleanTodo({ title: '', ...fields, id: uid(), createdAt: Date.now() });
    if (!t) throw new Error('Invalid task');
    d.todos.push(t);
    return t;
  });

export const updateTodo = (id, patch) =>
  mutate((d) => {
    const i = d.todos.findIndex((t) => t.id === id);
    if (i < 0) return null;
    const merged = { ...d.todos[i], ...patch, id };
    if ('done' in patch) merged.doneAt = patch.done ? Date.now() : null;
    if ('due' in patch && !patch.due) merged.dueTime = '';
    d.todos[i] = cleanTodo(merged);
    return d.todos[i];
  });

export const deleteTodo = (id) =>
  mutate((d) => {
    d.todos = d.todos.filter((t) => t.id !== id);
  });

export const deleteTodos = (ids) =>
  mutate((d) => {
    const set = new Set(ids);
    d.todos = d.todos.filter((t) => !set.has(t.id));
  });

// ---- Projects ------------------------------------------------------------

export const addProject = (name, color) =>
  mutate((d) => {
    const p = cleanProject({ id: uid(), name, color });
    if (!p) throw new Error('Project needs a name');
    d.projects.push(p);
    return p;
  });

export const updateProject = (id, patch) =>
  mutate((d) => {
    const i = d.projects.findIndex((p) => p.id === id);
    if (i >= 0) d.projects[i] = cleanProject({ ...d.projects[i], ...patch, id }) || d.projects[i];
  });

// Tasks of a deleted project move to the Inbox; nothing is lost.
export const deleteProject = (id) =>
  mutate((d) => {
    if (id === INBOX_ID) return;
    d.projects = d.projects.filter((p) => p.id !== id);
    for (const t of d.todos) if (t.projectId === id) t.projectId = INBOX_ID;
  });

// ---- New tab page: shortcuts & layout ---------------------------------------

export const NEWTAB_KEY = 'localTodoNewTab';
export const SHORTCUT_POSITIONS = ['top', 'bottom', 'left', 'right'];
export const MAX_SHORTCUTS = 48;

function cleanShortcut(s) {
  if (!s || typeof s.id !== 'string' || !isWebUrl(s.url)) return null;
  const fallback = new URL(s.url).hostname.replace(/^www\./, '');
  return { id: s.id, title: str(s.title, 60).trim() || fallback, url: s.url };
}

export function normalizeNewTab(raw) {
  return {
    shortcuts: (Array.isArray(raw?.shortcuts) ? raw.shortcuts : []).map(cleanShortcut).filter(Boolean).slice(0, MAX_SHORTCUTS),
    position: SHORTCUT_POSITIONS.includes(raw?.position) ? raw.position : 'top',
    showTodos: raw?.showTodos !== false,
    showShortcuts: raw?.showShortcuts !== false,
    bgDim: clampNum(raw?.bgDim, 0, 70, 25), // % darkening over the background image
    bgBlur: clampNum(raw?.bgBlur, 0, 20, 0), // px
  };
}

function clampNum(v, min, max, fallback) {
  return Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;
}

// The background image is kept under its own key (it can be ~1 MB) and is not
// part of backups, so exports stay small.
export const BG_KEY = 'localTodoBgImage';

export async function loadBgImage() {
  const v = (await chrome.storage.local.get(BG_KEY))[BG_KEY];
  return typeof v === 'string' && v.startsWith('data:image/') ? v : '';
}

export async function saveBgImage(dataUrl) {
  if (dataUrl) await chrome.storage.local.set({ [BG_KEY]: dataUrl });
  else await chrome.storage.local.remove(BG_KEY);
}

export async function loadNewTab() {
  const res = await chrome.storage.local.get(NEWTAB_KEY);
  return normalizeNewTab(res[NEWTAB_KEY]);
}

export async function saveNewTab(settings) {
  await chrome.storage.local.set({ [NEWTAB_KEY]: normalizeNewTab(settings) });
}

// ---- Backup ----------------------------------------------------------------

export async function exportData() {
  const data = await load();
  const newTab = await loadNewTab();
  return JSON.stringify({ app: 'local-todo', exportedAt: new Date().toISOString(), ...data, newTab }, null, 2);
}

// Merges a backup into current data: same IDs are overwritten, new ones added.
export async function importData(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  if (!parsed || !Array.isArray(parsed.projects) || !Array.isArray(parsed.todos)) {
    throw new Error('That file is not a Local Todo backup.');
  }
  const incoming = normalize(parsed);

  // New tab shortcuts (backups from v1.1+): merge by ID, take the layout settings.
  if (parsed.newTab && typeof parsed.newTab === 'object') {
    const current = await loadNewTab();
    const fromFile = normalizeNewTab(parsed.newTab);
    const known = new Set(current.shortcuts.map((s) => s.id));
    const shortcuts = [
      ...current.shortcuts.map((s) => fromFile.shortcuts.find((f) => f.id === s.id) || s),
      ...fromFile.shortcuts.filter((s) => !known.has(s.id)),
    ];
    await saveNewTab({ ...fromFile, shortcuts });
  }

  return mutate((d) => {
    const projectIdx = new Map(d.projects.map((p, i) => [p.id, i]));
    for (const p of incoming.projects) {
      if (projectIdx.has(p.id)) d.projects[projectIdx.get(p.id)] = p;
      else d.projects.push(p);
    }
    const todoIdx = new Map(d.todos.map((t, i) => [t.id, i]));
    let added = 0;
    let updated = 0;
    for (const t of incoming.todos) {
      if (todoIdx.has(t.id)) {
        d.todos[todoIdx.get(t.id)] = t;
        updated++;
      } else {
        d.todos.push(t);
        added++;
      }
    }
    return { added, updated };
  });
}

// ---- Dates & sorting -------------------------------------------------------

export function todayStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return todayStr(new Date(y, m - 1, d + n));
}

// Only tasks with a due date AND a time get a reminder notification.
export function reminderTime(t) {
  if (!t.due || !t.dueTime) return null;
  const [y, m, d] = t.due.split('-').map(Number);
  const [hh, mm] = t.dueTime.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm).getTime();
}

export function dueStatus(t) {
  if (!t.due) return null;
  const today = todayStr();
  if (t.due < today) return 'overdue';
  if (t.due === today) {
    const at = reminderTime(t);
    return at && at < Date.now() ? 'overdue' : 'today';
  }
  return 'upcoming';
}

export function sortTodos(list, mode = 'priority') {
  const dueKey = (t) => (t.due ? t.due + (t.dueTime || '99:99') : '9999-99-99');
  const byDue = (a, b) => dueKey(a).localeCompare(dueKey(b));
  const byPrio = (a, b) => RANK[a.priority] - RANK[b.priority];
  return [...list].sort(
    (a, b) => (mode === 'due' ? byDue(a, b) || byPrio(a, b) : byPrio(a, b) || byDue(a, b)) || a.createdAt - b.createdAt,
  );
}
