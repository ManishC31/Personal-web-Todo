// Bookmarks bar on the new tab page: one line of bookmarks from Chrome's bookmarks
// bar (as many as fit), and a Customize button to pick which ones to show.
//
// Reading bookmarks uses the "bookmarks" permission, granted when the extension is
// installed, so turning the bar on needs no extra prompt. The choice is saved in the
// synced settings as short hashes of the URLs (bookmark ids differ between devices,
// and full URLs would use up sync space).
import { isWebUrl } from './storage.js';
import { $, h, hostname, faviconUrl, toast, openDialog } from './ui.js';

export const MAX_CHOSEN_BOOKMARKS = 200;
export const DEFAULT_BOOKMARKS = 10; // shown until you pick your own with Customize

// Short, stable hash of a URL (cyrb53), so a choice made on one device works on another.
export function bookmarkKey(url) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < url.length; i++) {
    const c = url.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

const usable = (url) => url && !url.startsWith('javascript:');

// Everything in Chrome's bookmarks bar, in bar order. `top` marks bookmarks that sit
// directly on the bar (not inside a folder); `folder` is the folder path, if any.
async function readBookmarksBar() {
  const [root] = await chrome.bookmarks.getTree();
  // Chrome can have two bars (on this device, and in your Google Account): use both.
  let bars = root.children.filter((n) => n.folderType === 'bookmarks-bar');
  if (!bars.length) bars = root.children.filter((n) => n.id === '1');
  const out = [];
  const walk = (node, path) => {
    for (const child of node.children || []) {
      if (child.url) {
        if (usable(child.url)) {
          out.push({
            id: child.id, parentId: child.parentId, index: child.index,
            name: child.title, title: child.title || hostname(child.url), url: child.url,
            folder: path, top: !path, key: bookmarkKey(child.url),
          });
        }
      } else {
        walk(child, path ? `${path} / ${child.title}` : child.title);
      }
    }
  };
  for (const bar of bars) walk(bar, '');
  return out;
}

// Which bookmarks the bar shows: the chosen ones (in bar order), or by default the
// first 10 — those directly on the bar first, then ones inside folders.
function visibleBookmarks(all, chosen) {
  const seen = new Set();
  const unique = (list) => list.filter((b) => !seen.has(b.url) && seen.add(b.url));
  if (chosen) return unique(all.filter((b) => chosen.includes(b.key)));
  return unique([...all.filter((b) => b.top), ...all.filter((b) => !b.top)]).slice(0, DEFAULT_BOOKMARKS);
}

function openBookmark(e, url) {
  if (isWebUrl(url)) return; // a normal link: let the browser open it (Cmd/Ctrl-click works too)
  // chrome://, file:// and similar links can't be opened by a plain link from this page.
  e.preventDefault();
  if (e.metaKey || e.ctrlKey || e.button === 1) chrome.tabs.create({ url, active: false });
  else chrome.tabs.update({ url });
}

/**
 * Sets up the bar. getSettings() returns the current new tab settings;
 * updateSettings(patch) saves a change.
 */
export function initBookmarks({ getSettings, updateSettings }) {
  const bar = $('#nt-bookmarks');
  const list = $('#bm-list');
  const dialog = $('#bm-dialog');
  let renderToken = 0;
  let lastAll = [];
  let listening = false;

  function fit() {
    // Show as many as fit on one line, before the Customize button.
    const items = [...list.children];
    for (const el of items) el.hidden = false;
    const limit = list.clientWidth;
    let hiding = false;
    for (const el of items) {
      if (!hiding && el.offsetLeft + el.offsetWidth > limit) hiding = true;
      if (hiding) el.hidden = true;
    }
  }

  function listen() {
    if (listening || !chrome.bookmarks) return;
    listening = true;
    let timer = 0;
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(render, 150);
    };
    for (const ev of ['onCreated', 'onRemoved', 'onChanged', 'onMoved', 'onChildrenReordered', 'onImportEnded']) {
      chrome.bookmarks[ev]?.addListener(later);
    }
  }

  async function render() {
    const token = ++renderToken;
    const settings = getSettings();
    document.body.classList.toggle('has-bm', settings.showBookmarks);
    bar.hidden = !settings.showBookmarks;
    if (!settings.showBookmarks) return;

    // chrome.bookmarks is missing until Chrome has re-read the manifest: an unpacked
    // copy that wasn't reloaded after updating, or access switched off by Chrome.
    let all;
    try {
      if (!chrome.bookmarks) throw new Error('no bookmarks API');
      listen();
      all = await readBookmarksBar();
      lastAll = all;
    } catch (err) {
      console.warn('Bookmarks unavailable:', err);
      if (token !== renderToken) return;
      $('#bm-customize').hidden = true;
      list.replaceChildren(
        h('span', { class: 'bm-note' }, 'Bookmarks need Local Todo to be reloaded once.'),
        h('button', {
          type: 'button',
          class: 'bm-pill',
          title: 'Opens chrome://extensions at Local Todo, where you click the reload icon',
          onclick: () => chrome.tabs.update({ url: `chrome://extensions/?id=${chrome.runtime.id}` }),
        }, 'Open extensions page'),
      );
      return;
    }
    if (token !== renderToken) return;
    const shown = visibleBookmarks(all, settings.bmPick);
    $('#bm-customize').hidden = !all.length;
    if (!all.length) {
      list.replaceChildren(h('span', { class: 'bm-note' }, 'Your bookmarks bar is empty. Bookmark a page with ☆ in the address bar to see it here.'));
      return;
    }
    if (!shown.length) {
      list.replaceChildren(h('span', { class: 'bm-note' }, 'No bookmarks chosen. Click Customize to pick some.'));
      return;
    }
    list.replaceChildren(...shown.map((b) =>
      h('a', {
        class: 'bm-item',
        href: b.url,
        title: `${b.title}\n${b.url}`,
        draggable: 'false',
        onclick: (e) => openBookmark(e, b.url),
        onauxclick: (e) => openBookmark(e, b.url),
        oncontextmenu: (e) => {
          e.preventDefault();
          showMenu(b, e.clientX, e.clientY, e.currentTarget);
        },
        onkeydown: (e) => {
          // Keyboard: the context-menu key or Shift+F10 opens the same menu.
          if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
            e.preventDefault();
            const r = e.currentTarget.getBoundingClientRect();
            showMenu(b, r.left, r.bottom + 4, e.currentTarget);
          }
        },
      },
      h('img', { src: faviconUrl(b.url, 32), alt: '' }),
      h('span', {}, b.title))));
    fit();
  }

  new ResizeObserver(() => fit()).observe(list);

  // ---- Right-click menu: the same options as on Chrome's bookmarks bar ----
  const menu = $('#bm-menu');
  let menuFor = null;
  let menuOpener = null;

  function closeMenu(refocus = false) {
    if (menu.hidden) return;
    menu.hidden = true;
    menuFor = null;
    if (refocus) menuOpener?.focus();
  }

  function showMenu(b, x, y, opener) {
    menuFor = b;
    menuOpener = opener;
    menu.hidden = false;
    // Keep the menu on screen.
    const { width, height } = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(x, innerWidth - width - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, innerHeight - height - 8))}px`;
    menu.querySelector('button').focus();
  }

  const actions = {
    'new-tab': (b) => chrome.tabs.create({ url: b.url, active: false }),
    'new-window': (b) => chrome.windows.create({ url: b.url }),
    incognito: (b) => chrome.windows.create({ url: b.url, incognito: true }),
    edit: (b) => editBookmark(b),
    copy: async (b) => {
      await navigator.clipboard.writeText(b.url);
      toast('Link copied');
    },
    delete: (b) => deleteBookmark(b),
    hide: (b) => {
      const all = lastAll;
      const keys = visibleBookmarks(all, getSettings().bmPick).map((x) => x.key).filter((k) => k !== b.key);
      updateSettings({ bmPick: keys });
      toast(`"${b.title}" hidden from the new tab`, false, { label: 'Undo', run: () => updateSettings({ bmPick: [...keys, b.key] }) });
    },
    manager: (b) => chrome.tabs.create({ url: `chrome://bookmarks/?id=${b.parentId}` }),
  };

  menu.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn || !menuFor) return;
    const b = menuFor;
    closeMenu();
    Promise.resolve(actions[btn.dataset.action](b)).catch((err) => toast(err.message || String(err), true));
  });
  menu.addEventListener('keydown', (e) => {
    const items = [...menu.querySelectorAll('button')];
    const i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') items[(i + 1) % items.length].focus();
    else if (e.key === 'ArrowUp') items[(i - 1 + items.length) % items.length].focus();
    else if (e.key === 'Home') items[0].focus();
    else if (e.key === 'End') items[items.length - 1].focus();
    else if (e.key === 'Escape' || e.key === 'Tab') closeMenu(e.key === 'Escape');
    else return;
    e.preventDefault();
  });
  document.addEventListener('pointerdown', (e) => {
    if (!menu.contains(e.target)) closeMenu();
  });
  addEventListener('blur', () => closeMenu());
  addEventListener('resize', () => closeMenu());
  document.addEventListener('scroll', () => closeMenu(), true);

  async function editBookmark(b) {
    const dlg = $('#bm-edit');
    const form = dlg.querySelector('form');
    form.elements.name.value = b.name;
    form.elements.url.value = b.url;
    const done = openDialog(dlg);
    form.elements.name.select();
    if ((await done) !== 'save') return;
    const name = form.elements.name.value.trim();
    let url = form.elements.url.value.trim();
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`;
    await chrome.bookmarks.update(b.id, { title: name, url });
    // A chosen bookmark stays chosen when its address changes.
    const pick = getSettings().bmPick;
    const newKey = bookmarkKey(url);
    if (pick && newKey !== b.key && pick.includes(b.key)) {
      await updateSettings({ bmPick: pick.map((k) => (k === b.key ? newKey : k)) });
    }
  }

  async function deleteBookmark(b) {
    // Deletes the bookmark from Chrome itself, like Delete on the bookmarks bar; Undo puts it back.
    await chrome.bookmarks.remove(b.id);
    toast(`Deleted "${b.title}"`, false, {
      label: 'Undo',
      run: () => chrome.bookmarks.create({ parentId: b.parentId, index: b.index, title: b.name, url: b.url }),
    });
  }

  // ---- Customize ----
  $('#bm-customize').addEventListener('click', async () => {
    let all;
    try {
      all = await readBookmarksBar();
    } catch {
      render(); // shows what to do instead
      return;
    }
    const settings = getSettings();
    const shownKeys = new Set(visibleBookmarks(all, settings.bmPick).map((b) => b.key));
    const groups = new Map();
    for (const b of all) {
      const name = b.folder || 'On the bookmarks bar';
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(b);
    }
    const box = $('#bm-choices');
    box.replaceChildren(...[...groups].map(([name, items]) =>
      h('div', { class: 'bm-group' },
        h('h4', {}, name),
        ...items.map((b) =>
          h('label', { class: 'bm-choice', title: b.url },
            h('input', { type: 'checkbox', value: b.key, checked: shownKeys.has(b.key) }),
            h('img', { src: faviconUrl(b.url, 32), alt: '' }),
            h('span', { class: 'bm-choice-title' }, b.title),
            h('span', { class: 'bm-choice-host' }, isWebUrl(b.url) ? hostname(b.url) : b.url.split(':')[0]))))));
    updateCount();
    const result = await openDialog(dialog);
    if (result === 'reset') {
      await updateSettings({ bmPick: null });
      toast(`Showing the first ${DEFAULT_BOOKMARKS} bookmarks`);
    } else if (result === 'save') {
      const keys = [...new Set([...box.querySelectorAll('input:checked')].map((i) => i.value))];
      if (keys.length > MAX_CHOSEN_BOOKMARKS) {
        toast(`You can choose up to ${MAX_CHOSEN_BOOKMARKS} bookmarks.`, true);
        return;
      }
      await updateSettings({ bmPick: keys });
    }
  });

  function updateCount() {
    const n = $('#bm-choices').querySelectorAll('input:checked').length;
    const total = $('#bm-choices').querySelectorAll('input').length;
    $('#bm-count').textContent = `${n} of ${total} selected`;
  }
  $('#bm-choices').addEventListener('change', updateCount);
  $('#bm-all').addEventListener('click', () => {
    for (const i of $('#bm-choices').querySelectorAll('input')) i.checked = true;
    updateCount();
  });
  $('#bm-none').addEventListener('click', () => {
    for (const i of $('#bm-choices').querySelectorAll('input')) i.checked = false;
    updateCount();
  });

  return { render };
}
