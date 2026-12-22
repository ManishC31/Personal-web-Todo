import { load, addTodo, PRIORITIES, INBOX_ID, isWebUrl, todayStr } from './storage.js';

const $ = (id) => document.getElementById(id);

const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
const data = await load();
const canAttach = !!tab && isWebUrl(tab.url);

// Open the side panel. sidePanel.open must run directly inside the click.
$('open-panel').addEventListener('click', () => {
  if (tab) chrome.sidePanel.open({ windowId: tab.windowId }).then(() => window.close());
});

for (const p of data.projects) $('project').append(new Option(p.name, p.id));
const lastProject = localStorage.getItem('lastProject');
$('project').value = data.projects.some((p) => p.id === lastProject) ? lastProject : INBOX_ID;
for (const p of PRIORITIES) $('priority').append(new Option(p.label, p.id));

if (canAttach) {
  $('tab-host').textContent = new URL(tab.url).hostname.replace(/^www\./, '');
  $('attach').addEventListener('change', () => {
    $('title').placeholder = $('attach').checked ? tab.title || 'Page title' : 'What needs doing?';
  });
} else {
  $('attach-label').hidden = true;
}

$('due').addEventListener('input', () => {
  $('time').disabled = !$('due').value;
  if (!$('due').value) $('time').value = '';
});

const today = todayStr();
const open = data.todos.filter((t) => !t.done);
const dueNow = open.filter((t) => t.due && t.due <= today).length;
$('summary').textContent = `${open.length} open · ${dueNow} due today`;

$('quick').addEventListener('submit', async (e) => {
  e.preventDefault();
  const attach = canAttach && $('attach').checked;
  const title = $('title').value.trim() || (attach ? tab.title || tab.url : '');
  if (!title) {
    $('title').focus();
    return;
  }
  localStorage.setItem('lastProject', $('project').value);
  await addTodo({
    title,
    projectId: $('project').value,
    priority: $('priority').value,
    due: $('due').value,
    dueTime: $('time').value,
    url: attach ? tab.url : '',
    pageTitle: attach ? tab.title || '' : '',
  });
  $('submit').textContent = 'Added ✓';
  $('submit').disabled = true;
  setTimeout(() => window.close(), 450);
});

$('title').focus();
