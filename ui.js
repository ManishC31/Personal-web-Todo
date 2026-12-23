// UI helpers shared by the side panel and the new tab page.
import { todayStr, addDays, dueStatus } from './storage.js';

export const $ = (sel) => document.querySelector(sel);

// Tiny element builder: h('div', { class: 'x', onclick }, child, 'text').
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const c of children.flat()) {
    if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  }
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked') el[k] = v; // after children so <select> options exist
    else el.setAttribute(k, v === true ? '' : v);
  }
  return el;
}

export function formatDue(t) {
  const today = todayStr();
  let label;
  if (t.due === today) label = 'Today';
  else if (t.due === addDays(today, 1)) label = 'Tomorrow';
  else if (t.due === addDays(today, -1)) label = 'Yesterday';
  else {
    const [y, m, d] = t.due.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    const thisWeek = t.due > today && t.due <= addDays(today, 6);
    const opts = thisWeek
      ? { weekday: 'long' }
      : { month: 'short', day: 'numeric', ...(y === new Date().getFullYear() ? {} : { year: 'numeric' }) };
    label = date.toLocaleDateString(undefined, opts);
  }
  return label;
}

export function hostname(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

// Chrome's built-in favicon cache (needs the "favicon" permission).
export function faviconUrl(pageUrl, size = 16) {
  const u = new URL(chrome.runtime.getURL('/_favicon/'));
  u.searchParams.set('pageUrl', pageUrl);
  u.searchParams.set('size', String(size));
  return u.toString();
}

let toastTimer;
// action: optional { label, run } shown as a button in the toast (e.g. Undo).
export function toast(message, isError = false, action = null) {
  const el = $('#toast');
  el.replaceChildren(message);
  if (action) {
    el.append(h('button', {
      type: 'button',
      class: 'toast-action',
      onclick: () => {
        el.classList.remove('show');
        action.run();
      },
    }, action.label));
  }
  el.classList.toggle('error', isError);
  el.classList.toggle('has-action', !!action);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), action ? 6000 : 2400);
}

// Shows a <dialog> and resolves with the value of the button that closed it.
export function openDialog(dlg) {
  return new Promise((resolve) => {
    dlg.returnValue = '';
    dlg.addEventListener('close', () => resolve(dlg.returnValue), { once: true });
    dlg.showModal();
  });
}
