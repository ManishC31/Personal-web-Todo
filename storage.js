// Shared data layer for the background worker, side panel, popup and new tab.
//
// Tasks, projects, shortcuts and settings live in chrome.storage.sync, so Chrome Sync
// carries them to every device signed in to the same Chrome profile. Layout in sync:
//   projects        array of projects
//   t:<task id>     one item per task (defaults left out to save space)
//   deleted         ids of recently deleted tasks (so other devices don't archive them)
//   newtab          new tab settings, plus scCount
//   sc0, sc1, ...   shortcuts, split into pieces under the 8 KB per-item limit
//
// Chrome Sync allows about 100 KB in total, so finished tasks older than ARCHIVE_DAYS
// move to this device's chrome.storage.local (ARCHIVE_KEY) and leave sync. Each device
// keeps its own archive.

const sync = chrome.storage.sync;
const local = chrome.storage.local;

export const LEGACY_KEY = 'localTodo'; // pre-sync storage (chrome.storage.local), kept as a backup
export const ARCHIVE_KEY = 'localTodoArchive';
const MIGRATED_KEY = 'localTodoSyncMigrated';
export const ARCHIVE_DAYS = 30;
const DAY_MS = 86_400_000;
const MAX_DELETED = 150;
export const SYNC_QUOTA = 102_400;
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

// ---- Sync helpers ----------------------------------------------------------------

const TODO_DEFAULTS = { projectId: INBOX_ID, notes: '', url: '', pageTitle: '', priority: 'none', due: '', dueTime: '', done: false, doneAt: null };

// Task -> what's stored in sync: no id (it's in the key) and no default values.
function compactTodo(t) {
  const out = {};
  for (const [k, v] of Object.entries(t)) {
    if (k === 'id' || (k in TODO_DEFAULTS && TODO_DEFAULTS[k] === v)) continue;
    out[k] = v;
  }
  return out;
}
const expandTodo = (key, v) => cleanTodo({ ...TODO_DEFAULTS, ...v, id: key.slice(2) });
export const isTodoKey = (k) => k.startsWith('t:');

// Same JSON regardless of key order, for comparing what changed.
const stable = (v) => JSON.stringify(v, v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort() : undefined);

const archivable = (t, cutoff) => t.done && (t.doneAt ?? 0) < cutoff;

// Runs fn with this device's write lock (shared by all pages and the worker),
// so quick successive edits don't overwrite each other.
function withLock(fn) {
  return navigator.locks.request('local-todo-write', fn);
}

function friendlyError(err) {
  const msg = String(err?.message || err);
  if (/WRITE_OPERATIONS/i.test(msg)) return new Error('Too many changes in a short time for Chrome Sync. Wait a minute and try again.');
  if (/QUOTA_BYTES_PER_ITEM/i.test(msg)) return new Error('This task is too long to sync (about 8 KB per task). Shorten the text.');
  if (/quota|MAX_ITEMS/i.test(msg)) return new Error('Chrome Sync storage is full (about 100 KB). Delete some tasks to make room.');
  return err;
}

async function readAll() {
  const [all, arch] = await Promise.all([sync.get(null), local.get(ARCHIVE_KEY)]);
  const archive = Array.isArray(arch[ARCHIVE_KEY]) ? arch[ARCHIVE_KEY] : [];
  return { all, archive };
}

function dataFrom({ all, archive }) {
  const todos = Object.entries(all).filter(([k]) => isTodoKey(k)).map(([k, v]) => expandTodo(k, v)).filter(Boolean);
  const inSync = new Set(todos.map((t) => t.id));
  for (const t of archive) if (t && !inSync.has(t.id)) todos.push(t); // sync wins over this device's archive
  return normalize({ projects: all.projects, todos });
}

// Writes `next` as the new state: only tasks that changed are written, so edits made
// on different devices to different tasks never overwrite each other.
async function writeData(next, { all, archive }, archiveAllDone = false) {
  const cutoff = archiveAllDone ? Infinity : Date.now() - ARCHIVE_DAYS * DAY_MS;
  // Finished tasks already archived here (by this or another device) stay archived.
  const archivedHere = new Set(archive.map((t) => t?.id));
  const set = {};
  const remove = [];
  const keep = new Set();
  const nextArchive = [];

  for (const t of next.todos) {
    if (archivable(t, cutoff) || (t.done && archivedHere.has(t.id) && !(`t:${t.id}` in all))) {
      nextArchive.push(t);
      continue;
    }
    const key = `t:${t.id}`;
    keep.add(key);
    const c = compactTodo(t);
    if (stable(all[key]) !== stable(c)) set[key] = c;
  }

  const nextIds = new Set(next.todos.map((t) => t.id));
  const deletedNow = [];
  for (const key of Object.keys(all)) {
    if (!isTodoKey(key) || keep.has(key)) continue;
    remove.push(key);
    if (!nextIds.has(key.slice(2))) deletedNow.push(key.slice(2));
  }
  if (deletedNow.length) {
    const prev = Array.isArray(all.deleted) ? all.deleted : [];
    set.deleted = [...prev.filter((id) => !deletedNow.includes(id)), ...deletedNow].slice(-MAX_DELETED);
  }
  if (stable(all.projects) !== stable(next.projects)) set.projects = next.projects;

  if (stable(archive) !== stable(nextArchive)) await local.set({ [ARCHIVE_KEY]: nextArchive });
  try {
    // Order matters: `deleted` first (other devices check it when they see a removal),
    // then removals (frees room), then the rest.
    const { deleted, ...rest } = set;
    if (deleted) await sync.set({ deleted });
    if (remove.length) await sync.remove(remove);
    if (Object.keys(rest).length) await sync.set(rest);
  } catch (err) {
    // Out of room: move every finished task to this device's archive and try once more.
    if (!archiveAllDone && /quota|MAX_ITEMS/i.test(String(err?.message)) && !/WRITE_OPERATIONS|PER_ITEM/i.test(String(err?.message))) {
      return writeData(next, await readAll(), true);
    }
    throw friendlyError(err);
  }
}

// Another device removed a finished task from sync to archive it: keep a copy here
// too, unless it was deleted on purpose. Called by the background worker.
export async function archiveRemoved(changes) {
  // "Delete all tasks" / "Delete completed tasks" on any device: this device's archive
  // only holds finished tasks, so clear it too, and archive nothing.
  if (changes.clearedAt?.newValue || changes.clearedDoneAt?.newValue) {
    await withLock(() => local.remove(ARCHIVE_KEY));
    return;
  }
  const { clearedAt, clearedDoneAt } = await sync.get(['clearedAt', 'clearedDoneAt']);
  const recent = (t) => t && Date.now() - t < 120_000;
  if (recent(clearedAt) || recent(clearedDoneAt)) return;
  const deleted = new Set(changes.deleted?.newValue || (await sync.get('deleted')).deleted || []);
  const incoming = [];
  for (const [key, c] of Object.entries(changes)) {
    if (!isTodoKey(key) || c.newValue !== undefined || !c.oldValue?.done || deleted.has(key.slice(2))) continue;
    const t = expandTodo(key, c.oldValue);
    if (t) incoming.push(t);
  }
  if (!incoming.length) return;
  await withLock(async () => {
    const archive = (await local.get(ARCHIVE_KEY))[ARCHIVE_KEY] || [];
    const have = new Set(archive.map((t) => t.id));
    const add = incoming.filter((t) => !have.has(t.id));
    if (add.length) await local.set({ [ARCHIVE_KEY]: [...archive, ...add] });
  });
}

// True when a storage change touches tasks or projects / new tab settings.
export function todosChanged(changes, area) {
  if (area === 'local') return ARCHIVE_KEY in changes;
  return area === 'sync' && Object.keys(changes).some((k) => isTodoKey(k) || k === 'projects');
}
export function newTabChanged(changes, area) {
  return area === 'sync' && Object.keys(changes).some((k) => k === 'newtab' || /^sc\d+$/.test(k));
}

export async function syncBytesInUse() {
  return sync.getBytesInUse(null);
}

// ---- One-time move from local storage (v1) into sync ------------------------------
//
// Merges whatever this device had into what's already in sync (another device may
// have got there first). Same task IDs: the synced copy wins. The old local data is
// left in place as a backup.

let migration = null;
function ready() {
  migration ??= (async () => {
    if ((await local.get(MIGRATED_KEY))[MIGRATED_KEY]) return;
    await withLock(async () => {
      if ((await local.get(MIGRATED_KEY))[MIGRATED_KEY]) return;
      const old = await local.get([LEGACY_KEY, NEWTAB_KEY]);
      if (old[LEGACY_KEY]) {
        const state = await readAll();
        const current = dataFrom(state);
        const legacy = normalize(old[LEGACY_KEY]);
        const projectIds = new Set(current.projects.map((p) => p.id));
        const todoIds = new Set(current.todos.map((t) => t.id));
        current.projects.push(...legacy.projects.filter((p) => !projectIds.has(p.id)));
        current.todos.push(...legacy.todos.filter((t) => !todoIds.has(t.id)));
        await writeData(normalize(current), state);
      }
      if (old[NEWTAB_KEY]) {
        const legacy = normalizeNewTab(old[NEWTAB_KEY]);
        const synced = await sync.get('newtab');
        if (!synced.newtab) {
          await writeNewTab(legacy);
        } else {
          const current = await readNewTab();
          const urls = new Set(current.shortcuts.map((x) => x.url));
          const extra = legacy.shortcuts.filter((x) => !urls.has(x.url));
          if (extra.length) await writeNewTab({ ...current, shortcuts: [...current.shortcuts, ...extra] });
        }
      }
      await local.set({ [MIGRATED_KEY]: Date.now() });
    });
  })();
  return migration;
}

// ---- Load / change ------------------------------------------------------------------

export async function load() {
  await ready();
  return dataFrom(await readAll());
}

function mutate(fn) {
  return ready().then(() => withLock(async () => {
    const state = await readAll();
    const data = dataFrom(state);
    const result = await fn(data);
    await writeData(normalize(data), state);
    return result;
  }));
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

// Deletes every task on this device and, through sync, on all others. Projects stay.
export async function deleteAllTodos() {
  await ready();
  return withLock(async () => {
    const all = await sync.get(null);
    const keys = Object.keys(all).filter(isTodoKey);
    try {
      await sync.set({ clearedAt: Date.now(), deleted: [] }); // first, so other devices don't archive
      if (keys.length) await sync.remove(keys);
    } catch (err) {
      throw friendlyError(err);
    }
    await local.remove(ARCHIVE_KEY);
    return keys.length;
  });
}

// Deletes every finished task on this device and, through sync, on all others.
export async function deleteCompletedTodos() {
  await ready();
  return withLock(async () => {
    const all = await sync.get(null);
    const keys = Object.keys(all).filter((k) => isTodoKey(k) && all[k]?.done);
    try {
      await sync.set({ clearedDoneAt: Date.now() }); // first, so other devices don't archive
      if (keys.length) await sync.remove(keys);
    } catch (err) {
      throw friendlyError(err);
    }
    await local.remove(ARCHIVE_KEY); // the archive only holds finished tasks
    return keys.length;
  });
}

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

export const NEWTAB_KEY = 'localTodoNewTab'; // pre-sync (chrome.storage.local)
export const SHORTCUT_POSITIONS = ['top', 'bottom', 'left', 'right'];
export const MAX_SHORTCUTS = 48;

function cleanShortcut(s) {
  if (!s || typeof s.id !== 'string' || !isWebUrl(s.url)) return null;
  const fallback = new URL(s.url).hostname.replace(/^www\./, '');
  return { id: s.id, title: str(s.title, 60).trim() || fallback, url: s.url };
}

export const THEMES = ['system', 'light', 'dark'];

export function normalizeNewTab(raw) {
  return {
    shortcuts: (Array.isArray(raw?.shortcuts) ? raw.shortcuts : []).map(cleanShortcut).filter(Boolean).slice(0, MAX_SHORTCUTS),
    position: SHORTCUT_POSITIONS.includes(raw?.position) ? raw.position : 'top',
    showTodos: raw?.showTodos !== false,
    showShortcuts: raw?.showShortcuts !== false,
    theme: THEMES.includes(raw?.theme) ? raw.theme : 'system',
    showBookmarks: raw?.showBookmarks === true,
    // Bookmarks chosen with Customize (URL hashes), or null for "the first 10".
    // (An earlier test version saved this as "bm" with every bookmark ticked; it's ignored.)
    bmPick: Array.isArray(raw?.bmPick) ? raw.bmPick.filter((k) => typeof k === 'string' && k.length <= 16).slice(0, 200) : null,
  };
}

// Key of the background image older versions stored on this device (removed on update).
export const BG_KEY = 'localTodoBgImage';

const SC_CHUNK_BYTES = 7000;

async function readNewTab() {
  const all = await sync.get(null);
  const n = Number(all.newtab?.scCount) || 0;
  const shortcuts = [];
  for (let i = 0; i < n; i++) if (Array.isArray(all[`sc${i}`])) shortcuts.push(...all[`sc${i}`]);
  return normalizeNewTab({ ...all.newtab, shortcuts });
}

async function writeNewTab(settings) {
  const clean = normalizeNewTab(settings);
  const chunks = [[]];
  for (const sc of clean.shortcuts) {
    const last = chunks[chunks.length - 1];
    if (last.length && JSON.stringify([...last, sc]).length > SC_CHUNK_BYTES) chunks.push([sc]);
    else last.push(sc);
  }
  const { shortcuts, ...rest } = clean;
  const set = { newtab: { ...rest, scCount: chunks.length } };
  chunks.forEach((c, i) => { set[`sc${i}`] = c; });
  const existing = Object.keys(await sync.get(null)).filter((k) => /^sc\d+$/.test(k) && Number(k.slice(2)) >= chunks.length);
  try {
    await sync.set(set);
    if (existing.length) await sync.remove(existing);
  } catch (err) {
    throw friendlyError(err);
  }
}

export async function loadNewTab() {
  await ready();
  return readNewTab();
}

export async function saveNewTab(settings) {
  await ready();
  await withLock(() => writeNewTab(settings));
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
    const urls = new Set(current.shortcuts.map((s) => s.url));
    const shortcuts = [
      ...current.shortcuts.map((s) => fromFile.shortcuts.find((f) => f.id === s.id) || s),
      ...fromFile.shortcuts.filter((s) => !known.has(s.id) && !urls.has(s.url)),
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

// A task's date + time as a timestamp (time is only set by data from older versions).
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
