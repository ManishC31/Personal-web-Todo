// Runs before the page renders: paints the saved background from a local cache
// so a new tab never flashes without it. newtab.js keeps the cache in sync.
(() => {
  try {
    const img = localStorage.getItem('bgImage');
    if (!img || !img.startsWith('data:image/')) return;
    const root = document.documentElement;
    root.classList.add('has-bg');
    root.style.setProperty('--bg-image', `url("${img}")`);
    root.style.setProperty('--bg-dim', String((Number(localStorage.getItem('bgDim')) || 0) / 100));
    root.style.setProperty('--bg-blur', `${Number(localStorage.getItem('bgBlur')) || 0}px`);
  } catch {
    // No cache yet; newtab.js applies the background once it loads.
  }
})();
