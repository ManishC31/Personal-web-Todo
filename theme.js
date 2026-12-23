// Applies the theme chosen in new tab settings (System, Light or Dark) to this page.
// Loaded in <head> before the page paints; a local cache avoids a flash of the
// wrong theme, and the synced setting keeps every page and device in step.
(() => {
  const CACHE = 'localTodoTheme';
  const root = document.documentElement;
  function applyTheme(theme) {
    const forced = theme === 'light' || theme === 'dark';
    if (forced) root.dataset.theme = theme;
    else delete root.dataset.theme;
    try {
      if (forced) localStorage.setItem(CACHE, theme);
      else localStorage.removeItem(CACHE);
    } catch {
      // The cache only speeds up first paint.
    }
  }
  try {
    applyTheme(localStorage.getItem(CACHE));
  } catch {
    // No cache yet; the synced setting below applies the theme.
  }
  chrome.storage.sync.get('newtab').then(({ newtab }) => applyTheme(newtab?.theme));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes.newtab) applyTheme(changes.newtab.newValue?.theme);
  });
  window.applyTheme = applyTheme;
})();
