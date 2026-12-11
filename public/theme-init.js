(function () {
  var saved = 'auto';
  try { saved = localStorage.getItem('obulou_theme') || 'auto'; } catch (e) {}
  var dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.setAttribute('data-bs-theme', saved === 'auto' ? (dark ? 'dark' : 'light') : saved);
})();
