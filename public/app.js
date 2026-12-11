/* Markdown Studio: visual editor, Markdown source, two-way sync, Bootstrap menus and dialogs */
(() => {
  'use strict';

  // ---------- Settings ----------
  const DRAFT_KEY = 'md-studio-draft';
  const MAX_FILE_BYTES = 2 * 1024 * 1024;
  const SYNC_DELAY_MS = 150;
  const SAVE_DELAY_MS = 400;
  const TOAST_DELAY_MS = 2500;
  const THEME_STORAGE_KEY = 'obulou_theme';
  const PALETTE_STORAGE_KEY = 'md-studio-palette';
  const LINE_NUMBERS_KEY = 'md-studio-line-numbers';
  const PALETTES = ['default', 'nord', 'solarized', 'gruvbox', 'dracula', 'monokai', 'sepia', 'contrast'];
  const PALETTE_LABELS = { dracula: 'Dracula', monokai: 'Monokai', sepia: 'Sepia' };
  const FIXED_MODE = { dracula: 'dark', monokai: 'dark', sepia: 'light' };
  const THEME_ICONS = { auto: 'bi-circle-half', light: 'bi-sun-fill', dark: 'bi-moon-stars-fill' };

  const DEFAULT_DOC = [
    '# Welcome to Markdown Studio',
    '',
    'Write in the **visual** editor, or type Markdown on the other side. Both stay in step.',
    '',
    '## Try these',
    '',
    '- *Italic*, **bold** and ~~strikethrough~~ text',
    '- A [link to obulou.org](https://obulou.org)',
    '- Lists, quotes and code',
    '',
    '> Your words stay in this browser unless you save or copy them.',
    '',
    'Inline `code` looks like this. A code block looks like this:',
    '',
    '```js',
    "console.log('Hello, world');",
    '```',
    '',
  ].join('\n');

  // Bootstrap classes for rendered content (Obulou spec, section 4 "Single Reader / Article View").
  const CONTENT_CLASSES = [
    ['h1', 'h3 mt-4 mb-3'],
    ['h2', 'h4 mt-4 mb-3'],
    ['h3', 'h5 mt-4 mb-3'],
    ['p', 'mb-3'],
    ['pre', 'bg-body-tertiary border rounded p-3 mb-3'],
    ['blockquote', 'blockquote border-start border-3 ps-3 text-body-secondary fs-6'],
    ['table', 'table table-bordered'],
    ['img', 'img-fluid rounded'],
    ['hr', 'my-4'],
  ];

  // ---------- Elements ----------
  const $ = (id) => document.getElementById(id);
  const visual = $('visual');
  const markdown = $('markdown');
  const visualCol = $('visual-col');
  const markdownCol = $('markdown-col');
  const gutter = $('line-gutter');
  const gutterInner = $('line-gutter-inner');
  const lineSwitch = $('line-numbers-switch');
  const navPanel = $('main-nav');
  const toolbar = $('toolbar');
  const statsEl = $('stats');
  const saveStatus = $('save-status');
  const fileInput = $('file-input');
  const toastEl = $('toast');
  const toastBody = $('toast-body');
  const installItem = $('install-item');
  const metaThemeColor = $('meta-theme-color');
  const linkEl = $('link-modal');
  const linkForm = $('link-form');
  const linkInput = $('link-input');
  const confirmEl = $('confirm-modal');
  const confirmMessage = $('confirm-message');
  const confirmOk = $('confirm-ok');

  const linkModal = bootstrap.Modal.getOrCreateInstance(linkEl);
  const confirmModal = bootstrap.Modal.getOrCreateInstance(confirmEl);
  const toast = bootstrap.Toast.getOrCreateInstance(toastEl, { delay: TOAST_DELAY_MS });

  // ---------- Markdown engines ----------
  const turndown = new TurndownService({
    headingStyle: 'atx',
    hr: '---',
    bulletListMarker: '-',
    codeBlockStyle: 'fenced',
    emDelimiter: '_',
    strongDelimiter: '**',
    linkStyle: 'inlined',
  });
  turndown.use(turndownPluginGfm.gfm);
  turndown.remove(['script', 'style']);

  function markdownToHtml(md) {
    const raw = marked.parse(md, { gfm: true, breaks: false, async: false });
    return DOMPurify.sanitize(raw, { FORBID_ATTR: ['style'] });
  }

  function htmlToMarkdown(root) {
    const out = turndown.turndown(root);
    return out.trim() ? out.replace(/^\n+/, '').replace(/\s+$/, '') + '\n' : '';
  }

  // Add Bootstrap classes to rendered elements so they match the design system.
  function decorate(root) {
    CONTENT_CLASSES.forEach(([selector, classes]) => {
      root.querySelectorAll(selector).forEach((el) => el.classList.add(...classes.split(' ')));
    });
    root.querySelectorAll('blockquote').forEach((el) => el.classList.add('blockquote'));
  }

  // ---------- State ----------
  let pending = null;        // 'visual' or 'markdown': which pane has changes not yet synced
  let syncTimer = null;
  let saveTimer = null;
  let savedRange = null;     // last text selection inside the visual editor
  let currentMode = 'split';
  let pendingLink = null;    // URL waiting to be inserted after the link modal closes
  let deferredPrompt = null;

  // ---------- View modes ----------
  function setMode(next) {
    flushSync();
    currentMode = next;
    const split = next === 'split';

    visualCol.classList.toggle('d-none', next === 'markdown');
    markdownCol.classList.toggle('d-none', next === 'visual');
    visualCol.classList.toggle('col-6', split);
    visualCol.classList.toggle('col-12', !split);
    visualCol.classList.toggle('border-end', split);
    markdownCol.classList.toggle('col-6', split);
    markdownCol.classList.toggle('col-12', !split);

    document.querySelectorAll('.needs-visual').forEach((el) => {
      el.disabled = next === 'markdown';
    });

    document.querySelectorAll('input[name="view-mode"]').forEach((radio) => {
      radio.checked = radio.value === next;
    });

    document.querySelectorAll('.dropdown-item[data-set-mode]').forEach((item) => {
      item.querySelector('.bi-check2').classList.toggle('d-none', item.dataset.setMode !== next);
    });

    updateGutter();
  }

  // ---------- Line numbers (Markdown pane only) ----------
  let lineNumbersOn = false;
  let gutterLines = 0;

  function updateGutter() {
    if (!lineNumbersOn) return;
    const count = markdown.value.split('\n').length;
    if (count !== gutterLines) {
      gutterLines = count;
      let text = '1';
      for (let i = 2; i <= count; i += 1) text += '\n' + i;
      gutterInner.textContent = text;
    }
    gutterInner.style.transform = `translateY(${-markdown.scrollTop}px)`;
  }

  function setLineNumbers(on, save) {
    lineNumbersOn = on;
    gutterLines = 0;
    gutter.classList.toggle('d-none', !on);
    lineSwitch.checked = on;
    if (save) {
      try {
        localStorage.setItem(LINE_NUMBERS_KEY, on ? '1' : '0');
      } catch {
        /* Storage may be unavailable. The setting then lasts for this visit only. */
      }
    }
    updateGutter();
  }

  function savedLineNumbers() {
    try {
      return localStorage.getItem(LINE_NUMBERS_KEY) === '1';
    } catch {
      return false;
    }
  }

  lineSwitch.addEventListener('change', () => setLineNumbers(lineSwitch.checked, true));
  markdown.addEventListener('scroll', updateGutter);
  markdown.addEventListener('input', updateGutter);

  // ---------- Sync between panes ----------
  function queueSync(from) {
    pending = from;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(flushSync, SYNC_DELAY_MS);
  }

  function flushSync() {
    clearTimeout(syncTimer);
    if (!pending) return;

    if (pending === 'visual') {
      markdown.value = htmlToMarkdown(visual);
    } else {
      visual.innerHTML = markdownToHtml(markdown.value);
      decorate(visual);
    }

    pending = null;
    afterChange();
  }

  function setDocument(md) {
    clearTimeout(syncTimer);
    pending = null;
    savedRange = null;
    markdown.value = md;
    visual.innerHTML = markdownToHtml(md);
    decorate(visual);
    afterChange();
  }

  function afterChange() {
    updateGutter();
    updateStats();
    scheduleSave();
  }

  visual.addEventListener('input', () => queueSync('visual'));
  markdown.addEventListener('input', () => queueSync('markdown'));
  visual.addEventListener('blur', flushSync);
  markdown.addEventListener('blur', flushSync);

  // ---------- Stats and draft saving ----------
  function updateStats() {
    const text = markdown.value;
    const trimmed = text.trim();
    if (!trimmed) {
      statsEl.textContent = 'Empty document';
      return;
    }
    const words = trimmed.split(/\s+/).length;
    const minutes = Math.max(1, Math.round(words / 220));
    statsEl.textContent =
      `${words.toLocaleString('en-GB')} words · ${text.length.toLocaleString('en-GB')} characters · about ${minutes} min read`;
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveStatus.textContent = 'Saving…';
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY, markdown.value);
        saveStatus.textContent = 'Saved in this browser';
      } catch {
        saveStatus.textContent = 'Could not save in this browser';
      }
    }, SAVE_DELAY_MS);
  }

  function loadDraft() {
    let draft = null;
    try {
      draft = localStorage.getItem(DRAFT_KEY);
    } catch {
      draft = null;
    }
    setDocument(draft ?? DEFAULT_DOC);
  }

  // ---------- Selection handling for toolbar and menu commands ----------
  document.addEventListener('selectionchange', () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount && visual.contains(sel.anchorNode)) {
      savedRange = sel.getRangeAt(0).cloneRange();
    }
  });

  function restoreSelection() {
    visual.focus();
    if (!savedRange) return;
    try {
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(savedRange);
    } catch {
      /* The saved range may no longer be valid. Ignore it. */
    }
  }

  // ---------- Formatting commands ----------
  function wrapInlineCode() {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    if (range.collapsed || !visual.contains(range.commonAncestorContainer)) return;

    const code = document.createElement('code');
    code.appendChild(range.extractContents());
    range.insertNode(code);

    const after = document.createRange();
    after.setStartAfter(code);
    after.collapse(true);
    sel.removeAllRanges();
    sel.addRange(after);
  }

  function runFormat(cmd, value) {
    restoreSelection();

    if (cmd === 'formatBlock') {
      document.execCommand('formatBlock', false, value);
    } else if (cmd === 'inlineCode') {
      wrapInlineCode();
    } else if (cmd === 'createLink') {
      openLinkDialog();
      return;
    } else {
      document.execCommand(cmd, false, null);
    }

    decorate(visual);
    queueSync('visual');
  }

  toolbar.addEventListener('mousedown', (event) => {
    // Keep the text selection when a toolbar button is pressed.
    if (event.target.closest('button')) event.preventDefault();
  });

  // Paste: keep basic formatting from rich text, but strip styles and images.
  visual.addEventListener('paste', (event) => {
    event.preventDefault();
    const html = event.clipboardData.getData('text/html');
    if (html) {
      const clean = DOMPurify.sanitize(html, {
        FORBID_TAGS: ['img', 'style'],
        FORBID_ATTR: ['style', 'class', 'id'],
      });
      document.execCommand('insertHTML', false, clean);
    } else {
      document.execCommand('insertText', false, event.clipboardData.getData('text/plain'));
    }
    decorate(visual);
    queueSync('visual');
  });

  // Make new lines inside the visual editor use <p> instead of <div>.
  document.execCommand('defaultParagraphSeparator', false, 'p');

  // ---------- Link modal ----------
  function openLinkDialog() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) {
      showToast('Select some text first, then add a link.');
      return;
    }
    linkInput.value = 'https://';
    linkInput.classList.remove('is-invalid');
    pendingLink = null;
    linkModal.show();
  }

  linkEl.addEventListener('shown.bs.modal', () => {
    linkInput.focus();
    linkInput.setSelectionRange(linkInput.value.length, linkInput.value.length);
  });

  linkForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const url = linkInput.value.trim();
    if (!/^(https:\/\/|mailto:)\S+$/i.test(url)) {
      linkInput.classList.add('is-invalid');
      linkInput.focus();
      return;
    }
    pendingLink = url;
    linkModal.hide();
  });

  linkEl.addEventListener('hidden.bs.modal', () => {
    if (!pendingLink) return;
    const url = pendingLink;
    pendingLink = null;
    restoreSelection();
    document.execCommand('createLink', false, url);
    decorate(visual);
    queueSync('visual');
  });

  // ---------- Confirm modal ----------
  function askConfirm(message, okLabel, destructive = false) {
    return new Promise((resolve) => {
      confirmMessage.textContent = message;
      confirmOk.textContent = okLabel;
      confirmOk.classList.toggle('btn-danger', destructive);
      confirmOk.classList.toggle('btn-primary', !destructive);

      let confirmed = false;
      const onOk = () => {
        confirmed = true;
        confirmModal.hide();
      };
      confirmOk.addEventListener('click', onOk, { once: true });
      confirmEl.addEventListener(
        'hidden.bs.modal',
        () => {
          confirmOk.removeEventListener('click', onOk);
          resolve(confirmed);
        },
        { once: true }
      );
      confirmModal.show();
    });
  }

  // ---------- File actions ----------
  function suggestedName() {
    const heading = markdown.value.match(/^#\s+(.+)$/m);
    const slug = heading
      ? heading[1].toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60)
      : '';
    return `${slug || 'document'}.md`;
  }

  function saveFile() {
    const name = suggestedName();
    const blob = new Blob([markdown.value], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Saved ${name}`);
  }

  async function openFile(file) {
    if (file.size > MAX_FILE_BYTES) {
      showToast('That file is larger than 2 MB.');
      return;
    }
    if (markdown.value.trim()) {
      const ok = await askConfirm('Replace the current document with this file?', 'Replace', true);
      if (!ok) return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setDocument(String(reader.result));
      showToast(`Opened ${file.name}`);
    };
    reader.onerror = () => showToast('Could not read that file.');
    reader.readAsText(file);
  }

  async function copyMarkdown() {
    try {
      await navigator.clipboard.writeText(markdown.value);
      showToast('Markdown copied to clipboard');
    } catch {
      // Fallback for browsers or pages where the Clipboard API is not allowed.
      const area = document.createElement('textarea');
      area.value = markdown.value;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      showToast(ok ? 'Markdown copied to clipboard' : 'Could not copy. Please copy by hand.');
    }
  }

  async function newDocument() {
    if (markdown.value.trim()) {
      const ok = await askConfirm('Clear this document? It cannot be undone.', 'Clear', true);
      if (!ok) return;
    }
    setDocument('');
    (currentMode === 'markdown' ? markdown : visual).focus();
  }

  async function installApp() {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    installItem.classList.add('d-none');
  }

  function runAction(action) {
    switch (action) {
      case 'new':
        newDocument();
        break;
      case 'open':
        fileInput.click();
        break;
      case 'save':
        saveFile();
        break;
      case 'copy':
        copyMarkdown();
        break;
      case 'install':
        installApp();
        break;
      case 'select-all':
        restoreSelection();
        document.execCommand('selectAll');
        break;
      default:
        break;
    }
  }

  // ---------- Toast ----------
  function showToast(message) {
    toastBody.textContent = message;
    toast.show();
  }

  // ---------- Wiring: menus, toolbar, view switch, file input, drag and drop, shortcuts ----------
  // Bootstrap's dropdowns close themselves when an item is clicked. This handler runs after that.
  document.addEventListener('click', (event) => {
    // Under 768px the menus sit in a collapsed panel. Close it once an item is chosen.
    if (navPanel.classList.contains('show') && event.target.closest('#main-nav .dropdown-item:not(:disabled), #main-nav .form-check')) {
      bootstrap.Collapse.getOrCreateInstance(navPanel, { toggle: false }).hide();
    }

    const el = event.target.closest('[data-cmd], [data-block], [data-action], [data-set-mode]');
    if (!el || el.disabled) return;

    if (el.dataset.block) runFormat('formatBlock', el.dataset.block);
    else if (el.dataset.cmd) runFormat(el.dataset.cmd);
    else if (el.dataset.action) runAction(el.dataset.action);
    else if (el.dataset.setMode) setMode(el.dataset.setMode);
  });

  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (file) openFile(file);
  });

  document.querySelectorAll('input[name="view-mode"]').forEach((radio) => {
    radio.addEventListener('change', () => setMode(radio.value));
  });

  document.addEventListener('dragover', (event) => {
    if (event.dataTransfer && [...event.dataTransfer.types].includes('Files')) {
      event.preventDefault();
    }
  });

  document.addEventListener('drop', (event) => {
    if (!event.dataTransfer || !event.dataTransfer.files.length) return;
    event.preventDefault();
    openFile(event.dataTransfer.files[0]);
  });

  document.addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    if (document.querySelector('.modal.show')) return;

    const key = event.key.toLowerCase();
    if (key === 's') {
      event.preventDefault();
      saveFile();
    } else if (key === 'o') {
      event.preventDefault();
      fileInput.click();
    } else if (key === 'k' && currentMode !== 'markdown' && event.target !== markdown) {
      event.preventDefault();
      runFormat('createLink');
    }
  });

  // ---------- Theme switcher (Obulou standard) and colour palettes ----------
  const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
  const modeNote = $('mode-note');
  let themeMode = 'auto';
  let palette = 'default';

  function readStored(key, allowed, fallback) {
    try {
      const value = localStorage.getItem(key);
      return allowed.includes(value) ? value : fallback;
    } catch {
      return fallback;
    }
  }

  function store(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* Storage may be unavailable. The choice then lasts for this visit only. */
    }
  }

  function renderTheme() {
    const forced = FIXED_MODE[palette];
    const shown = forced || themeMode;
    const resolved = forced || (themeMode === 'auto' ? (mediaQuery.matches ? 'dark' : 'light') : themeMode);
    const root = document.documentElement;
    root.setAttribute('data-bs-theme', resolved);
    root.setAttribute('data-palette', palette);

    if (metaThemeColor) {
      const colour = getComputedStyle(root).getPropertyValue('--bs-tertiary-bg').trim();
      if (colour) metaThemeColor.setAttribute('content', colour);
    }

    const iconEl = $('theme-icon');
    if (iconEl) iconEl.className = `bi ${THEME_ICONS[shown]}`;

    document.querySelectorAll('[data-set-theme]').forEach((btn) => {
      const isActive = btn.dataset.setTheme === shown;
      btn.disabled = Boolean(forced);
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
      btn.querySelector('.bi-check2').classList.toggle('d-none', !isActive);
    });

    document.querySelectorAll('[data-set-palette]').forEach((btn) => {
      const isActive = btn.dataset.setPalette === palette;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
      btn.querySelector('.bi-check2').classList.toggle('d-none', !isActive);
    });

    modeNote.classList.toggle('d-none', !forced);
    modeNote.textContent = forced ? `${PALETTE_LABELS[palette]} is ${forced} only.` : '';
  }

  document.querySelectorAll('[data-set-theme]').forEach((btn) => {
    btn.addEventListener('click', () => {
      themeMode = btn.dataset.setTheme;
      store(THEME_STORAGE_KEY, themeMode);
      renderTheme();
    });
  });

  document.querySelectorAll('[data-set-palette]').forEach((btn) => {
    btn.addEventListener('click', () => {
      palette = btn.dataset.setPalette;
      store(PALETTE_STORAGE_KEY, palette);
      renderTheme();
    });
  });

  mediaQuery.addEventListener('change', () => {
    if (themeMode === 'auto') renderTheme();
  });

  // ---------- Install prompt ----------
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event;
    installItem.classList.remove('d-none');
  });

  window.addEventListener('appinstalled', () => {
    installItem.classList.add('d-none');
  });

  // ---------- Service worker (offline use) ----------
  if ('serviceWorker' in navigator && window.isSecureContext) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }

  // ---------- Start ----------
  themeMode = readStored(THEME_STORAGE_KEY, ['auto', 'light', 'dark'], 'auto');
  palette = readStored(PALETTE_STORAGE_KEY, PALETTES, 'default');
  renderTheme();
  setLineNumbers(savedLineNumbers(), false);
  loadDraft();
  setMode(window.matchMedia('(min-width: 768px)').matches ? 'split' : 'visual');
})();
