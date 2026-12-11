(function () {
  var FIXED_MODE = { dracula: 'dark', monokai: 'dark', sepia: 'light' };
  var PALETTES = ['default', 'nord', 'solarized', 'gruvbox', 'dracula', 'monokai', 'sepia', 'contrast'];
  var mode = 'auto';
  var palette = 'default';
  try {
    mode = localStorage.getItem('obulou_theme') || 'auto';
    palette = localStorage.getItem('md-studio-palette') || 'default';
  } catch (e) {}
  if (['auto', 'light', 'dark'].indexOf(mode) === -1) mode = 'auto';
  if (PALETTES.indexOf(palette) === -1) palette = 'default';
  var dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  var resolved = FIXED_MODE[palette] || (mode === 'auto' ? (dark ? 'dark' : 'light') : mode);
  document.documentElement.setAttribute('data-bs-theme', resolved);
  document.documentElement.setAttribute('data-palette', palette);
})();
