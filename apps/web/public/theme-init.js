/* global window, document */
// Loaded as a file in the head, before the page draws, so the wrong theme never flashes and a strict
// Content Security Policy needs no exception. The key and rules match src/theme/theme.tsx.
(function () {
  let choice = null;
  try {
    choice = window.localStorage.getItem('mavericks-theme');
  } catch {
    // Storage is unavailable, so the system setting decides.
  }
  const systemDark = Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const dark = choice === 'dark' || (choice !== 'light' && systemDark);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
})();
