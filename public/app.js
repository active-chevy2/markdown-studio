/* Markdown Studio: visual editor, Markdown source, and two-way sync between them */
(() => {
  'use strict';

  // ---------- Settings ----------
  const DRAFT_KEY = 'md-studio-draft';
  const MAX_FILE_BYTES = 2 * 1024 * 1024;
  const SYNC_DELAY_MS = 150;
  const SAVE_DELAY_MS = 400;
  const THEME_STORAGE_KEY = 'obulou_theme';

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

  // ---------- Elements ----------
  const $ = (id) => document.getElementById(id);
  const visual = $('visual');
  const markdown = $('markdown');
  const visualCol = $('visual-col');
  const markdownCol = $('markdown-col');
  const toolbar = $('toolbar');
  const statsEl = $('stats');
  const saveStatus = $('save-status');
  const fileInput = $('file-input');
  const toastEl = $('toast');
  const toastBody = $('toast-body');
  const installBtn = $('install-btn');
  const installItem = $('install-item');
  const metaThemeColor = $('meta-theme-color');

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
    root.querySelectorAll('pre').forEach((el) => {
      el.className = 'bg-body-tertiary border rounded p-3 mb-3';
    });
    root.querySelectorAll('blockquote').forEach((el) => {
      el.classList.add('blockquote', 'border-start', 'border-3', 'ps-3', 'text-body-secondary');
    });
    root.querySelectorAll('table').forEach((el) => {
      el.classList.add('table', 'table-bordered');
    });
    root.querySelectorAll('img').forEach((el) => {
      el.classList.add('img-fluid', 'rounded');
    });
  }

  // ---------- State ----------
  let pending = null;      // 'visual' or 'markdown': which pane has changes not yet synced
  let syncTimer = null;
  let saveTimer = null;
  let savedRange = null;   // last text selection inside the visual editor

  // ---------- View modes ----------
  function setMode(next) {
    flushSync();
    const showVisual = next !== 'markdown';
    const showMarkdown = next !== 'visual';
    const split = next === 'split';

    visualCol.classList.toggle('d-none', !showVisual);
    markdownCol.classList.toggle('d-none', !showMarkdown);
    visualCol.classList.toggle('col-md-6', split);
    markdownCol.classList.toggle('col-md-6', split);
    visualCol.classList.toggle('border-end', split);

    toolbar.querySelectorAll('button').forEach((button) => {
      button.disabled = next === 'markdown';
    });

    const radio = document.querySelector(`input[name="view-mode"][value="${next}"]`);
    if (radio) radio.checked = true;
  }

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

  // ---------- Selection handling for toolbar commands ----------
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

  function addLink() {
    const entered = window.prompt('Web address (starts with https:// or mailto:)', 'https://');
    const url = (entered || '').trim();
    if (!url) return;
    if (!/^(https?:\/\/|mailto:)/i.test(url)) {
      showToast('Links must start with https:// or mailto:');
      return;
    }
    restoreSelection();
    document.execCommand('createLink', false, url);
  }

  function runCommand(button) {
    restoreSelection();
    const { cmd, block } = button.dataset;

    if (block) {
      document.execCommand('formatBlock', false, block);
    } else if (cmd === 'inlineCode') {
      wrapInlineCode();
    } else if (cmd === 'createLink') {
      addLink();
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

  toolbar.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-cmd], button[data-block]');
    if (button && !button.disabled) runCommand(button);
  });

  visual.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      addLink();
    }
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

  function confirmReplace() {
    return !markdown.value.trim() || window.confirm('Replace the current document with this file?');
  }

  function openFile(file) {
    if (file.size > MAX_FILE_BYTES) {
      showToast('That file is larger than 2 MB.');
      return;
    }
    if (!confirmReplace()) return;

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

  function newDocument() {
    if (markdown.value.trim() && !window.confirm('Clear this document? It cannot be undone.')) return;
    setDocument('');
    visual.focus();
  }

  // ---------- Toast ----------
  function showToast(message) {
    toastBody.textContent = message;
    bootstrap.Toast.getOrCreateInstance(toastEl, { delay: 2500 }).show();
  }

  // ---------- Wiring: buttons, file input, drag and drop, shortcuts ----------
  $('open-btn').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (file) openFile(file);
  });

  $('save-btn').addEventListener('click', saveFile);
  $('copy-btn').addEventListener('click', copyMarkdown);
  $('new-btn').addEventListener('click', newDocument);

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
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      saveFile();
    }
  });

  // ---------- Theme switcher (Obulou standard) ----------
  const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
  const THEME_ICONS = { auto: 'bi-circle-half', light: 'bi-sun-fill', dark: 'bi-moon-stars-fill' };

  function savedTheme() {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) || 'auto';
    } catch {
      return 'auto';
    }
  }

  function applyTheme(mode) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, mode);
    } catch (e) {}
    const resolved = mode === 'auto' ? (mediaQuery.matches ? 'dark' : 'light') : mode;
    document.documentElement.setAttribute('data-bs-theme', resolved);
    if (metaThemeColor) {
      metaThemeColor.setAttribute('content', resolved === 'dark' ? '#212529' : '#f8f9fa');
    }

    const iconEl = $('theme-icon');
    if (iconEl) iconEl.className = `bi ${THEME_ICONS[mode]}`;

    document.querySelectorAll('[data-set-theme]').forEach((btn) => {
      const isActive = btn.dataset.setTheme === mode;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
      const check = btn.querySelector('.bi-check2');
      if (check) check.classList.toggle('d-none', !isActive);
    });
  }

  document.querySelectorAll('[data-set-theme]').forEach((btn) => {
    btn.addEventListener('click', () => applyTheme(btn.dataset.setTheme));
  });
  mediaQuery.addEventListener('change', () => {
    if (savedTheme() === 'auto') applyTheme('auto');
  });
  applyTheme(savedTheme());

  // ---------- Install prompt ----------
  let deferredPrompt = null;

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event;
    installItem.classList.remove('d-none');
  });

  installBtn.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    installItem.classList.add('d-none');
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
  loadDraft();
  setMode(window.matchMedia('(min-width: 768px)').matches ? 'split' : 'visual');
})();
