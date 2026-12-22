// Toolbar quick add: the same task box as the new tab page.
// Text (first line = heading) and a date, which starts at today.
import { addTodo, INBOX_ID, todayStr } from './storage.js';

const $ = (id) => document.getElementById(id);
const form = $('quick');
const text = $('text');
$('due').value = todayStr();

// Enter saves; Shift + Enter makes a new line. (Ignored while an input method is composing.)
text.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.altKey && !e.isComposing) {
    e.preventDefault();
    form.requestSubmit();
  }
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const title = text.value.trim();
  const due = $('due').value;
  if (!title || !due) {
    (title ? $('due') : text).focus();
    return;
  }
  $('submit').disabled = true;
  try {
    await addTodo({ title, due, projectId: INBOX_ID });
  } catch (err) {
    $('submit').disabled = false;
    document.querySelector('.popup-actions .muted').textContent = err.message;
    return;
  }
  $('submit').textContent = 'Added';
  setTimeout(() => window.close(), 400);
});

text.focus();
