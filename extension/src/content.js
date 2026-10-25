(() => {
  const CE = window.__CE;
  if (!CE || window.__CE_UI) return;
  window.__CE_UI = true;
  const R = CE.render;

  /* ---------------------------------------------------------------- */
  /* helpers                                                           */
  /* ---------------------------------------------------------------- */
  const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'image/bmp': 'bmp', 'image/avif': 'avif', 'image/heic': 'heic' };
  const MIME = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
  const TEXT_EXT = /\.(txt|md|markdown|csv|tsv|json|xml|ya?ml|py|js|jsx|ts|tsx|java|c|cpp|h|cs|go|rs|rb|php|html?|css|sql|sh|ini|toml|log)$/i;
  const mimeFromName = (n) => MIME[(n.split('.').pop() || '').toLowerCase()] || 'application/octet-stream';
  const safeName = (s) => String(s).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 120) || 'file';
  const pad = (n) => String(n).padStart(3, '0');

  const blobToDataUrl = (b) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); });

  const withTimeout = (p, ms, label) => Promise.race([
    p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${label} took too long and was stopped`)), ms)),
  ]);

  const bg = (msg) => browser.runtime.sendMessage(msg);

  function dataUrlToBlob(u) {
    const m = u.match(/^data:([^;,]*)(;base64)?,(.*)$/s);
    if (!m) throw new Error('bad data url');
    const bin = m[2] ? atob(m[3]) : decodeURIComponent(m[3]);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: m[1] || 'application/octet-stream' });
  }

  function sniffImage(bytes) {
    const h = (...v) => v.every((x, i) => bytes[i] === x);
    if (h(0x89, 0x50, 0x4e, 0x47)) return 'image/png';
    if (h(0xff, 0xd8, 0xff)) return 'image/jpeg';
    if (h(0x47, 0x49, 0x46, 0x38)) return 'image/gif';
    if (h(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45) return 'image/webp';
    return '';
  }

  /* Requests to the site we are on (claude.ai, chatgpt.com ...) are made from the page itself, exactly like the
   * site's own scripts do - those are the ones the server accepts. Other hosts go through the background script. */
  let lastFetchError = '';
  async function bgFetch(url, headers) {
    const h = headers || (await authHeaders(url));
    let u;
    try { u = new URL(url, location.href); } catch (e) { throw new Error('bad url'); }
    if (u.origin === location.origin) {
      try {
        const r = await fetch(u.href, { credentials: 'include', headers: h });
        if (r.ok) {
          return { bytes: new Uint8Array(await r.arrayBuffer()), mime: (r.headers.get('content-type') || '').split(';')[0].trim(), cd: r.headers.get('content-disposition') || '' };
        }
        lastFetchError = `HTTP ${r.status}`;
      } catch (e) { lastFetchError = String(e && e.message || e); }
    }
    const r = await bg({ type: 'fetch', url: u.href, headers: h });
    if (!r || !r.ok) throw new Error(`fetch failed (${(r && (r.status || r.error)) || lastFetchError || 'blocked'}) ${u.pathname.slice(0, 60)}`);
    return { bytes: new Uint8Array(r.buf), mime: (r.mime || '').split(';')[0].trim(), cd: r.cd };
  }

  /* ChatGPT's file endpoints want a bearer token as well as cookies. */
  let tokenP = null;
  const chatgptToken = () => (tokenP ||= bgFetch(`${location.origin}/api/auth/session`, {})
    .then((r) => JSON.parse(new TextDecoder().decode(r.bytes)).accessToken || '')
    .catch(() => ''));
  async function authHeaders(url) {
    try {
      const u = new URL(url, location.href);
      if (CE.platform === 'ChatGPT' && /(^|\.)(chatgpt\.com|openai\.com)$/.test(u.hostname) && u.pathname.includes('/backend-api')) {
        const t = await chatgptToken();
        const did = (document.cookie.match(/(?:^|;\s*)oai-did=([^;]+)/) || [])[1];
        if (t) return { Authorization: `Bearer ${t}`, ...(did ? { 'oai-device-id': did } : {}) };
      }
    } catch (e) { /* ignore */ }
    return {};
  }

  /* Try the full-size version first for Google image hosts (what Gemini's own Download button uses). */
  function imageCandidates(src) {
    const out = [];
    try {
      const u = new URL(src, location.href);
      if (/googleusercontent\.com$/.test(u.hostname)) {
        const base = src.replace(/=[swh]\d[^/?#]*(\?.*)?$/, '');
        if (base !== src) { out.push(`${base}=s0-d-I?alr=yes`, `${base}=s0`); }
      }
    } catch (e) { /* ignore */ }
    out.push(src);
    return [...new Set(out)];
  }

  async function canvasBlob(img) {
    if (!img.complete || !img.naturalWidth) throw new Error('image not loaded');
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    return await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('canvas'))), 'image/png'));
  }
  const loadCors = (src) => new Promise((res, rej) => {
    const i = new Image(); i.crossOrigin = 'anonymous';
    i.onload = () => res(i); i.onerror = () => rej(new Error('cors load')); i.src = src;
  });

  /* Click the page's own Download button and grab that download instead of saving it. */
  async function captureDownload(control) {
    if (!control) throw new Error('no control');
    const p = bg({ type: 'capture', timeout: 7000 });
    await CE.sleep(150);
    control.click();
    const r = await p;
    if (!r || !r.ok) throw new Error('capture failed');
    return { bytes: new Uint8Array(r.buf), mime: (r.mime || '').split(';')[0].trim(), filename: r.filename };
  }

  const asBlob = (bytes, mime) => new Blob([bytes], { type: mime });

  async function getImage(el, control) {
    const src = el.currentSrc || el.src;
    if (src.startsWith('data:')) return dataUrlToBlob(src);
    if (/^https?:/.test(src)) {
      for (const u of imageCandidates(src)) {
        try {
          const r = await bgFetch(u);
          const mime = /^image\//.test(r.mime) ? r.mime : sniffImage(r.bytes);
          if (mime && r.bytes.length) return asBlob(r.bytes, mime);
        } catch (e) { /* try next */ }
      }
    }
    if (src.startsWith('blob:')) {
      try { const b = await (await fetch(src)).blob(); if (b.size) return b; } catch (e) { /* canvas next */ }
    }
    try { return await canvasBlob(el); } catch (e) { /* next */ }
    try { return await canvasBlob(await loadCors(src)); } catch (e) { /* next */ }
    if (control) {
      const r = await captureDownload(control);
      const mime = /^image\//.test(r.mime) ? r.mime : sniffImage(r.bytes);
      if (mime) return asBlob(r.bytes, mime);
    }
    throw new Error('image unavailable');
  }

  /* Returns { blob, filename? } for a file attachment, trying every route we have. */
  async function getFile(att) {
    const notHtml = (r) => !/text\/html/.test(r.mime) || /\.html?$/i.test(att.name);
    if (att.url && /^https?:/.test(att.url)) {
      try { const r = await bgFetch(att.url); if (r.bytes.length && notHtml(r)) return { blob: asBlob(r.bytes, r.mime) }; } catch (e) { /* next */ }
    }
    if (att.sandboxPath && CE.platform === 'ChatGPT') {
      try {
        const conv = (location.pathname.match(/\/c\/([0-9a-f-]+)/) || [])[1];
        const api = `${location.origin}/backend-api/conversation/${conv}/interpreter/download?message_id=${att.msgId}&sandbox_path=${encodeURIComponent(att.sandboxPath)}`;
        const j = JSON.parse(new TextDecoder().decode((await bgFetch(api)).bytes));
        if (j.download_url) {
          const r = await bgFetch(j.download_url);
          if (r.bytes.length) return { blob: asBlob(r.bytes, r.mime) };
        }
      } catch (e) { /* next */ }
    }
    if (att.control) {
      try { const r = await captureDownload(att.control); return { blob: asBlob(r.bytes, r.mime), filename: r.filename }; } catch (e) { /* give up */ }
    }
    return null;
  }

  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  /* ---- saved options (browser.storage.local) ---- */
  async function loadOpts() {
    try { const r = await browser.storage.local.get('opts'); return { ...CE.defaultOptions, showSummary: true, ...(r.opts || {}) }; }
    catch (e) { return { ...CE.defaultOptions, showSummary: true }; }
  }
  const saveOpts = (o) => browser.storage.local.set({ opts: o });

  CE.h = { bgFetch, sniffImage, asBlob, safeName, pad, mimeFromName, EXT, TEXT_EXT, withTimeout };

  /* ---------------------------------------------------------------- */
  /* UI (shadow DOM so site CSS cannot break it)                       */
  /* ---------------------------------------------------------------- */
  /* Static markup only; parsed with DOMParser rather than assigned through innerHTML. */
  function setHtml(target, html) {
    const d = new DOMParser().parseFromString(html, 'text/html');
    [...d.head.childNodes, ...d.body.childNodes].forEach((n) => target.appendChild(document.importNode(n, true)));
  }

  const host = document.createElement('div');
  host.style.cssText = 'all:initial;position:fixed;right:14px;bottom:96px;z-index:2147483647;';
  const root = host.attachShadow({ mode: 'open' });
  setHtml(root, `
  <style>
    .wrap, .scrim { font: 13px/1.4 var(--ce-font, system-ui, -apple-system, "Segoe UI", sans-serif); color: var(--fg, #ececec); color-scheme: var(--cs, dark); }
    * { box-sizing: border-box; }
    .fab { width: 42px; height: 42px; border-radius: 50%; border: 0; background: var(--accent, #d97757); color: var(--accent-fg, #fff); cursor: pointer; display: grid; place-items: center; box-shadow: var(--shadow, 0 2px 10px rgba(0,0,0,.4)); opacity: .82; transition: opacity .15s, transform .15s; }
    .fab:hover, .fab:focus-visible, .wrap.open .fab { opacity: 1; transform: scale(1.06); }
    .fab:focus-visible, .item:focus-visible, .btn:focus-visible { outline: 2px solid var(--accent, #d97757); outline-offset: 2px; }
    .menu { position: absolute; right: 0; bottom: 50px; background: var(--bg, #262626); color: var(--fg, #ececec); border: 1px solid var(--border, #404040); border-radius: 12px; box-shadow: var(--shadow, 0 8px 28px rgba(0,0,0,.5)); padding: 6px; width: 258px; display: none; }
    .wrap.open .menu { display: block; }
    .item { display: block; width: 100%; text-align: left; padding: 8px 10px; border: 0; background: none; border-radius: 8px; cursor: pointer; font: inherit; color: inherit; }
    .item:hover { background: var(--hover, #333); }
    .item small { display: block; color: var(--muted, #a3a3a3); font-size: 11.5px; }
    .menu .head { padding: 6px 10px 4px; color: var(--muted, #a3a3a3); font-size: 11.5px; }
    .toast { position: absolute; right: 0; bottom: 50px; background: var(--toast, #111); color: #f5f5f5; border: 1px solid var(--border, #404040); padding: 9px 13px; border-radius: 10px; max-width: 280px; min-width: 160px; box-shadow: var(--shadow, 0 6px 20px rgba(0,0,0,.4)); display: none; white-space: normal; }
    .toast.err { background: #7f1d1d; border-color: #b91c1c; } .toast.show { display: block; }
    .scrim { position: fixed; inset: 0; background: var(--scrim, rgba(0,0,0,.6)); display: none; place-items: center; }
    .scrim.show { display: grid; }
    .modal { background: var(--bg, #262626); color: var(--fg, #ececec); border: 1px solid var(--border, #404040); border-radius: 14px; width: min(560px, 92vw); max-height: 82vh; overflow: auto; padding: 18px 20px; box-shadow: var(--shadow, 0 18px 60px rgba(0,0,0,.5)); }
    .modal h2 { margin: 0 0 4px; font-size: 16px; } .modal p { margin: 0 0 12px; color: var(--muted, #a3a3a3); }
    .row { display: grid; grid-template-columns: 1fr auto; gap: 8px; align-items: center; padding: 8px 0; border-top: 1px solid var(--border, #404040); }
    .row .nm { font-weight: 600; word-break: break-all; } .row .sub { color: var(--muted, #a3a3a3); font-size: 12px; }
    .row.done .nm::after { content: "  \\2713 added"; color: var(--ok, #4ade80); font-weight: 500; }
    .acts { display: flex; gap: 8px; justify-content: flex-end; margin-top: 14px; }
    .btn { padding: 8px 14px; border-radius: 9px; border: 1px solid var(--border, #404040); background: transparent; color: var(--fg, #ececec); cursor: pointer; font: inherit; }
    .btn:hover { background: var(--hover, #333); }
    .btn.primary { background: var(--accent, #d97757); color: var(--accent-fg, #fff); border-color: var(--accent, #d97757); }
    .btn.primary:hover { filter: brightness(1.08); }
    .field { display: grid; gap: 4px; margin: 12px 0; } .field label { font-weight: 600; }
    .field input[type=number], .field input[type=date], .field select { padding: 6px 8px; border: 1px solid var(--border, #404040); background: var(--input, #1b1b1b); color: var(--fg, #ececec); border-radius: 7px; font: inherit; width: 100%; }
    .field input:disabled { opacity: .45; cursor: not-allowed; }
    .check { display: flex; gap: 10px; align-items: flex-start; margin: 12px 0; } .check input { margin-top: 3px; accent-color: var(--accent, #d97757); }
    .check small, .field small, .list small { display: block; color: var(--muted, #a3a3a3); }
    .list { margin: 6px 0 0; padding-left: 18px; } .list li { margin: 3px 0; word-break: break-all; }
    .bad { color: var(--bad, #f87171); font-weight: 600; } .stat { margin: 4px 0; } h3 { margin: 14px 0 2px; font-size: 13px; }
  </style>
  <div class="wrap">
    <div class="toast" role="status" aria-live="polite"></div>
    <div class="menu" role="menu">
      <div class="head">Export this conversation</div>
      <button class="item" data-fmt="pdf" role="menuitem">PDF<small>Text and images, ready to read or print</small></button>
      <button class="item" data-fmt="docx" role="menuitem">Word (.docx)<small>Editable, same content as the PDF</small></button>
      <button class="item" data-fmt="zip" role="menuitem">ZIP<small>Word chat + every image and file</small></button>
      <button class="item" data-fmt="md" role="menuitem">Markdown (.md)<small>Plain text, easy for AI agents</small></button>
      <button class="item" data-fmt="options" role="menuitem">Options<small>What to include, message range, summary</small></button>
      <button class="item" data-fmt="debug" role="menuitem">Copy debug info<small>Only if something is missing - paste it to Claude</small></button>
    </div>
    <button class="fab" title="Export chat" aria-label="Export chat" aria-haspopup="menu">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 11 5 5 5-5"/><path d="M5 21h14"/></svg>
    </button>
  </div>
  <div class="scrim"><div class="modal" role="dialog" aria-modal="true"></div></div>`);
  document.documentElement.appendChild(host);

  /* ---- theme: the site's own font, a per-site accent, dark by default ---- */
  const BRAND = {
    Claude: {
      font: '"Anthropic Sans", "Styrene B", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
      accent: '#d97757', accentFg: '#ffffff', accentDark: '#d97757', accentDarkFg: '#ffffff',
      dark: { bg: '#2b2a27', hover: '#3a3935', border: '#474640', input: '#1f1e1b', toast: '#1f1e1b' },
      light: { bg: '#faf9f5', hover: '#efede4', border: '#dcd8c8', input: '#ffffff', toast: '#262624' },
    },
    ChatGPT: {
      font: '"Söhne", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
      accent: '#10a37f', accentFg: '#ffffff', accentDark: '#10a37f', accentDarkFg: '#ffffff',
      dark: { bg: '#2f2f2f', hover: '#3b3b3b', border: '#4a4a4a', input: '#212121', toast: '#212121' },
      light: { bg: '#ffffff', hover: '#f4f4f4', border: '#d9d9d9', input: '#ffffff', toast: '#212121' },
    },
    Gemini: {
      font: '"Google Sans Text", "Google Sans", Roboto, "Helvetica Neue", Arial, sans-serif',
      accent: '#1a73e8', accentFg: '#ffffff', accentDark: '#8ab4f8', accentDarkFg: '#0b2a5b',
      dark: { bg: '#282a2c', hover: '#35373a', border: '#444746', input: '#1e1f20', toast: '#1e1f20' },
      light: { bg: '#ffffff', hover: '#f1f3f4', border: '#dadce0', input: '#ffffff', toast: '#202124' },
    },
  };

  /* True when the site itself is showing a dark background. */
  function siteIsDark() {
    try {
      const rgba = (el) => { const m = getComputedStyle(el).backgroundColor.match(/[\d.]+/g); return m ? m.map(Number) : null; };
      const solid = (c) => c && !(c.length > 3 && c[3] === 0);
      let c = rgba(document.body);
      if (!solid(c)) c = rgba(document.documentElement);
      if (solid(c)) return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255 < 0.5;
    } catch (e) { /* fall through */ }
    return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
  }

  /* mode: 'dark' (default) | 'auto' (match the site) | 'light' */
  function applyTheme(mode) {
    const b = BRAND[CE.platform] || BRAND.ChatGPT;
    const dark = mode === 'light' ? false : mode === 'auto' ? siteIsDark() : true;
    const p = dark ? b.dark : b.light;
    let pageFont = '';
    try { pageFont = getComputedStyle(document.body).fontFamily || ''; } catch (e) { /* ignore */ }
    const vars = {
      '--ce-font': pageFont ? `${pageFont}, ${b.font}` : b.font,   // the site's own font first
      '--cs': dark ? 'dark' : 'light',
      '--bg': p.bg, '--hover': p.hover, '--border': p.border, '--input': p.input, '--toast': p.toast,
      '--fg': dark ? '#ececec' : '#1a1a1a', '--muted': dark ? '#a8a8a8' : '#6b7280',
      '--accent': dark ? b.accentDark : b.accent, '--accent-fg': dark ? b.accentDarkFg : b.accentFg,
      '--ok': dark ? '#4ade80' : '#15803d', '--bad': dark ? '#f87171' : '#b91c1c',
      '--scrim': dark ? 'rgba(0,0,0,.62)' : 'rgba(0,0,0,.4)',
      '--shadow': dark ? '0 10px 34px rgba(0,0,0,.55)' : '0 8px 28px rgba(0,0,0,.22)',
    };
    Object.entries(vars).forEach(([k, v]) => host.style.setProperty(k, v));
  }
  CE.applyTheme = applyTheme;
  applyTheme('dark');                                     // no flash of the wrong theme...
  loadOpts().then((o) => applyTheme(o.theme));            // ...then the saved choice

  const $ = (s) => root.querySelector(s);
  const wrap = $('.wrap'), toast = $('.toast'), scrim = $('.scrim'), modal = $('.modal');
  let busy = false, toastTimer;
  const say = (msg, err = false, sticky = true) => {
    clearTimeout(toastTimer);
    toast.textContent = msg; toast.classList.toggle('err', err); toast.classList.add('show');
    if (!sticky) toastTimer = setTimeout(() => toast.classList.remove('show'), err ? 8000 : 3500);
  };

  $('.fab').addEventListener('click', () => { if (busy) return; loadOpts().then((o) => applyTheme(o.theme)); wrap.classList.toggle('open'); });
  document.addEventListener('click', (e) => { if (!e.composedPath().includes(host)) wrap.classList.remove('open'); }, true);
  root.querySelectorAll('.item').forEach((b) => b.addEventListener('click', () => { wrap.classList.remove('open'); run(b.dataset.fmt); }));

  /* ---------------------------------------------------------------- */
  /* collection                                                        */
  /* ---------------------------------------------------------------- */
  async function collect(progress, opts) {
    let apiFailure = '';
    const apiCollect = CE.platform === 'Claude' ? CE.claudeCollect : CE.platform === 'ChatGPT' ? CE.chatgptCollect : null;
    if (apiCollect) {
      try {
        const viaApi = await apiCollect(progress, opts);
        if (viaApi && viaApi.messages.length) return viaApi;
      } catch (e) {
        if (e && e.noFallback) throw e;
        console.warn(`[AI Chat Exporter] reading ${CE.platform} conversation data failed, scanning the page instead:`, e);
        apiFailure = String((e && e.message) || e);
        progress(`Could not read ${CE.platform} data directly, scanning the page instead...`);
      }
    }
    progress('Loading the full conversation...');
    await CE.loadAll();
    if (!CE.getRawMessages().length) throw new Error('No messages found. Open a conversation first (or the site layout changed - see README).');

    const assets = [];
    const used = new Set();
    const uniq = (name) => {
      const dot = name.lastIndexOf('.');
      const base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
      let n = name, k = 1;
      while (used.has(n.toLowerCase())) { k++; n = `${base}_${k}${ext}`; }
      used.add(n.toLowerCase());
      return n;
    };

    const addImage = async (el, control, label, origin) => {
      const a = { kind: 'image', origin, name: '', mime: '', blob: null, status: 'missing', reason: '' };
      try {
        a.blob = await withTimeout(getImage(el, control), 30000, 'Image download');
        a.mime = a.blob.type || 'image/png';
        a.status = 'ok';
        a.name = uniq(`${label}.${EXT[a.mime] || 'png'}`);
      } catch (e) { a.name = uniq(label); a.reason = String((e && e.message) || e).slice(0, 110); }
      assets.push(a);
      return assets.length - 1;
    };
    const addFile = async (att, origin) => {
      const name = safeName(att.name);
      const a = { kind: 'file', origin, name: uniq(name), mime: mimeFromName(name), blob: null, status: 'missing', reason: 'no download route found' };
      try {
        const r = await withTimeout(getFile(att), 30000, 'File download');
        if (r && r.blob && r.blob.size) {
          a.blob = r.blob; a.status = 'ok';
          if (r.filename) { used.delete(a.name.toLowerCase()); a.name = uniq(safeName(r.filename)); }
          if (r.blob.type && r.blob.type !== 'application/octet-stream') a.mime = r.blob.type;
        }
      } catch (e) { /* stays missing -> user is asked to upload it */ }
      assets.push(a);
      return assets.length - 1;
    };

    const messages = [];
    let scanPct = 0;
    const processMessage = async (m) => {
      const no = messages.length + 1;
      progress(`Reading message ${no} (chat scan ${scanPct}%)...`);
      CE.skipSet.clear();
      const atts = CE.attachmentsFor(m);                 // also marks file cards so their text is not duplicated
      const keepBreaks = m.role === 'user' && CE.platform !== 'Gemini'; // user text keeps its line breaks
      const blocks = [];
      m.bodies.forEach((b) => blocks.push(...CE.domToBlocks(b, { pre: keepBreaks })));
      CE.skipSet.clear();
      CE.extraImages(m).forEach((x) => blocks.push({ type: 'img', el: x.el, control: x.control, alt: '' }));

      const attachments = [];
      let imgN = 0;
      for (const att of atts) {
        progress(`Saving attachment "${att.name || 'image'}" from message ${no}...`);
        attachments.push(att.kind === 'image'
          ? await addImage(att.el, att.control, `message-${pad(no)}_image-${++imgN}`, m.role)
          : await addFile(att, m.role));
      }
      for (let k = 0; k < blocks.length; k++) {
        if (blocks[k].type === 'img') {
          progress(`Saving image from message ${no}...`);
          const idx = await addImage(blocks[k].el, blocks[k].control || CE.downloadControlFor(blocks[k].el), `message-${pad(no)}_image-${++imgN}`, m.role);
          blocks[k] = { type: 'img', asset: idx, alt: blocks[k].alt };
        }
      }
      if (blocks.length || attachments.length) messages.push({ role: m.role, blocks, attachments });
    };
    // Scroll through the chat and read each message while it is actually on screen.
    await CE.scanMessages(processMessage, (pct) => { scanPct = pct; });
    if (!messages.length) throw new Error('No messages found. Open a conversation first (or the site layout changed - see README).');

    let title = CE.cleanTitle();
    if (!title) {
      const firstUser = messages.find((x) => x.role === 'user')?.blocks.find((b) => b.type === 'p');
      title = firstUser ? firstUser.runs.map((r) => r.text).join('').slice(0, 60) : 'Conversation';
    }
    const warning = apiFailure
      ? `WARNING: the full conversation could not be read from ${CE.platform} (${apiFailure}). This export comes from the page, which may only hold part of a long chat, so some messages may be missing. Use Menu > Copy debug info and send it to the extension's developer.`
      : '';
    return { meta: { platform: CE.platform, title, url: location.href, exportedAt: new Date().toLocaleString(), warning }, messages, assets };
  }

  /* Ask the person to upload anything we could not download. */
  function askForMissing(ir) {
    const missing = ir.assets.map((a, i) => ({ a, i })).filter((x) => x.a.status !== 'ok' && x.a.origin !== 'user'); // user-side gaps become [UPLOAD name] markers instead
    if (!missing.length) return Promise.resolve();
    const msgNo = (a) => ir.messages.findIndex((m) => m.attachments.some((ai) => ir.assets[ai] === a) || m.blocks.some((b) => b.type === 'img' && ir.assets[b.asset] === a)) + 1;
    return new Promise((resolve) => {
      modal.textContent = '';
      modal.appendChild(mk('h2', `${missing.length} file${missing.length > 1 ? 's' : ''} couldn't be downloaded automatically`));
      modal.appendChild(mk('p', `${CE.platform} doesn't let the page download these. If you still have them, choose the originals and they'll be included. You can skip any you don't have.`));
      missing.forEach(({ a }) => {
        const row = document.createElement('div');
        row.className = 'row';
        setHtml(row, `<div><div class="nm"></div><div class="sub"></div></div><input type="file">`);
        row.querySelector('.nm').textContent = a.name;
        row.querySelector('.sub').textContent = `Message ${msgNo(a) || '?'} · ${a.kind === 'image' ? 'image' : 'file'}`;
        row.querySelector('input').addEventListener('change', (e) => {
          const f = e.target.files[0];
          if (!f) return;
          a.blob = f; a.status = 'ok';
          a.mime = f.type || a.mime || mimeFromName(f.name);
          if (!/\.\w{1,6}$/.test(a.name)) {
            const ext = EXT[f.type] || (f.name.includes('.') ? f.name.split('.').pop() : '');
            if (ext) a.name = `${a.name}.${ext}`;
          }
          row.classList.add('done');
        });
        modal.appendChild(row);
      });
      const acts = document.createElement('div');
      acts.className = 'acts';
      setHtml(acts, '<button class="btn" data-a="skip">Skip all</button><button class="btn primary" data-a="go">Continue</button>');
      acts.addEventListener('click', (e) => {
        if (!e.target.dataset.a) return;
        scrim.classList.remove('show');
        resolve();
      });
      modal.appendChild(acts);
      scrim.classList.add('show');
      modal.querySelector('.btn.primary').focus();
    });
  }

  /* ---- options panel ---- */
  function mk(tag, text, cls) { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; }

  async function showOptions() {
    const o = await loadOpts();
    modal.textContent = '';
    modal.appendChild(mk('h2', 'Export options'));
    modal.appendChild(mk('p', 'Saved on this computer and used for every export.'));
    const check = (key, title, hint) => {
      const row = mk('label', undefined, 'check');
      const input = document.createElement('input');
      input.type = 'checkbox'; input.checked = !!o[key];
      const box = document.createElement('div');
      box.appendChild(document.createTextNode(title));
      box.appendChild(mk('small', hint));
      row.append(input, box);
      modal.appendChild(row);
      return input;
    };
    const hideTools = check('hideTools', 'Hide tool-call lines', 'Removes lines such as "Ran 14 tool calls".');
    const finalOnly = check('finalOnly', 'Only keep each AI turn\'s final answer', 'Hides the narration between tool calls ("Here\'s the code I need to change"). Claude and ChatGPT.');
    const showSum = check('showSummary', 'Show a summary after each export', 'Counts, and which files you still need to add yourself.');

    const f0 = mk('div', undefined, 'field');
    f0.appendChild(mk('label', 'Panel theme'));
    const themeSel = document.createElement('select');
    [['dark', 'Dark'], ['auto', 'Match the site'], ['light', 'Light']].forEach(([v, t]) => {
      const op = document.createElement('option'); op.value = v; op.textContent = t; if ((o.theme || 'dark') === v) op.selected = true; themeSel.appendChild(op);
    });
    f0.append(themeSel, mk('small', 'Uses the font and accent color of the site you are on.'));
    modal.appendChild(f0);

    const f1 = mk('div', undefined, 'field');
    f1.appendChild(mk('label', 'Shorten pasted text'));
    const pm = document.createElement('input');
    pm.type = 'number'; pm.min = '0'; pm.value = String(o.pastedMax || 0);
    f1.append(pm, mk('small', 'Keep only the first N lines of each pasted block (0 = keep everything).'));
    modal.appendChild(f1);

    const f2 = mk('div', undefined, 'field');
    f2.appendChild(mk('label', 'Messages to export'));
    const sel = document.createElement('select');
    [['all', 'All messages'], ['last', 'Only the last N messages'], ['from', 'From message number N onward']].forEach(([v, t]) => {
      const op = document.createElement('option'); op.value = v; op.textContent = t; if (o.range === v) op.selected = true; sel.appendChild(op);
    });
    const rn = document.createElement('input');
    rn.type = 'number'; rn.min = '1'; rn.value = String(o.rangeN || 20);
    f2.append(sel, rn);
    const syncRange = () => { rn.disabled = sel.value === 'all'; };
    sel.addEventListener('change', syncRange); syncRange();
    modal.appendChild(f2);

    const f3 = mk('div', undefined, 'field');
    f3.appendChild(mk('label', 'Date range'));
    const dFrom = document.createElement('input'), dTo = document.createElement('input');
    dFrom.type = 'date'; dTo.type = 'date';
    dFrom.value = o.dateFrom || ''; dTo.value = o.dateTo || '';
    const clearDates = mk('button', 'Clear dates', 'btn');
    clearDates.onclick = () => { dFrom.value = ''; dTo.value = ''; };
    const dateErr = mk('div', '', 'bad');
    f3.append(mk('small', 'From'), dFrom, mk('small', 'To'), dTo, clearDates, dateErr,
      mk('small', 'Only messages sent on or between these dates (your local time). Leave empty for no limit. Works for Claude and ChatGPT; Gemini does not show message dates.'));
    modal.appendChild(f3);

    const acts = mk('div', undefined, 'acts');
    const reset = mk('button', 'Reset', 'btn'), cancel = mk('button', 'Cancel', 'btn'), save = mk('button', 'Save', 'btn primary');
    acts.append(reset, cancel, save);
    modal.appendChild(acts);
    scrim.classList.add('show');
    save.focus({ preventScroll: true });
    modal.scrollTop = 0;
    return new Promise((resolve) => {
      const close = () => { scrim.classList.remove('show'); resolve(); };
      cancel.onclick = close;
      reset.onclick = async () => { await saveOpts({ ...CE.defaultOptions, showSummary: true }); applyTheme('dark'); close(); say('Options reset.', false, false); };
      save.onclick = async () => {
        if (dFrom.value && dTo.value && dFrom.value > dTo.value) { dateErr.textContent = '"From" is later than "To" - please fix the dates.'; return; }
        await saveOpts({
          hideTools: hideTools.checked, finalOnly: finalOnly.checked, showSummary: showSum.checked,
          theme: themeSel.value, pastedMax: Math.max(0, parseInt(pm.value, 10) || 0), dateFrom: dFrom.value, dateTo: dTo.value, range: sel.value, rangeN: Math.max(1, parseInt(rn.value, 10) || 1),
        });
        applyTheme(themeSel.value);
        close(); say('Options saved.', false, false);
      };
    });
  }

  /* ---- summary after each export ---- */
  function showSummary(ir) {
    const users = ir.messages.filter((m) => m.role === 'user').length;
    const imgs = ir.assets.filter((a) => a.kind === 'image' && a.status === 'ok').length;
    const files = ir.assets.filter((a) => a.kind === 'file' && a.status === 'ok').length;
    const pasted = ir.messages.reduce((n, m) => n + m.blocks.filter((b) => b.type === 'pasted').length, 0);
    const userMissing = ir.assets.filter((a) => a.status !== 'ok' && a.origin === 'user');
    const aiMissing = ir.assets.filter((a) => a.status !== 'ok' && a.origin !== 'user');
    modal.textContent = '';
    modal.appendChild(mk('h2', 'Export finished'));
    modal.appendChild(mk('div', `${ir.messages.length} messages (${users} yours, ${ir.messages.length - users} from ${ir.meta.platform})`, 'stat'));
    modal.appendChild(mk('div', `${imgs} image${imgs === 1 ? '' : 's'} saved · ${files} file${files === 1 ? '' : 's'} saved${pasted ? ` · ${pasted} pasted text block${pasted === 1 ? '' : 's'}` : ''}`, 'stat'));
    (ir.meta.notes || []).forEach((n) => modal.appendChild(mk('div', n, 'stat')));
    if (ir.meta.warning) modal.appendChild(mk('div', ir.meta.warning, 'stat bad'));
    const list = (title, items) => {
      modal.appendChild(mk('h3', title));
      const ul = mk('ul', undefined, 'list');
      items.forEach((a) => {
        const li = mk('li', a.name);
        if (a.reason) li.appendChild(mk('small', a.reason));
        ul.appendChild(li);
      });
      modal.appendChild(ul);
    };
    if (userMissing.length) list(`Add ${userMissing.length === 1 ? 'this file' : 'these files'} yourself (marked [UPLOAD ...] in the export)`, userMissing);
    if (aiMissing.length) list(`Not available from ${ir.meta.platform} (${aiMissing.length})`, aiMissing);
    if (!userMissing.length && !aiMissing.length) modal.appendChild(mk('div', 'Everything was saved.', 'stat'));
    const acts = mk('div', undefined, 'acts');
    const missing = [...userMissing, ...aiMissing];
    if (missing.length) {
      const copy = mk('button', 'Copy list', 'btn');
      copy.onclick = async () => {
        try { await navigator.clipboard.writeText(missing.map((a) => `${a.name}${a.reason ? ' - ' + a.reason : ''}`).join('\n')); copy.textContent = 'Copied'; } catch (e) { copy.textContent = 'Copy failed'; }
      };
      acts.appendChild(copy);
    }
    const close = mk('button', 'Close', 'btn primary');
    close.onclick = () => scrim.classList.remove('show');
    acts.appendChild(close);
    modal.appendChild(acts);
    scrim.classList.add('show');
    close.focus();
  }

  async function finalize(ir) {
    for (const a of ir.assets) {
      if (a.status !== 'ok' || !a.blob) continue;
      try {
        if (a.kind === 'image') a.dataUrl = await blobToDataUrl(a.blob);
        else if (TEXT_EXT.test(a.name) || /^text\//.test(a.mime)) a.text = (await a.blob.text()).slice(0, 200000);
      } catch (e) { /* ignore */ }
    }
  }

  /* ---------------------------------------------------------------- */
  /* export                                                            */
  /* ---------------------------------------------------------------- */
  async function run(fmt) {
    if (busy) return;
    if (fmt === 'options') { await showOptions(); return; }
    if (fmt === 'debug') {
      const text = await CE.debugDump();
      try { await navigator.clipboard.writeText(text); say('Debug info copied. Paste it into your chat with Claude.', false, false); }
      catch (e) { download(new Blob([text], { type: 'text/plain' }), 'chat-exporter-debug.txt'); say('Debug info saved as chat-exporter-debug.txt', false, false); }
      return;
    }
    busy = true;
    try {
      const opts = await loadOpts();
      const ir = await collect((m) => say(m), opts);
      CE.applyOptions(ir, opts);
      say('Checking attachments...');
      await askForMissing(ir);
      say('Preparing files...');
      await finalize(ir);
      const date = new Date().toISOString().slice(0, 10);
      const base = safeName(`${ir.meta.platform} - ${ir.meta.title} - ${date}`);
      if (fmt === 'pdf') {
        say('Opening PDF export...');
        await browser.runtime.sendMessage({ type: 'openPrint', html: R.toHTML(ir), filename: `${base}.pdf` });
        say('PDF tab opened. Confirm the save there.', false, false);
      } else if (fmt === 'docx') {
        say('Building Word document...');
        download(await withTimeout(R.toDocx(ir), 120000, 'Building the Word document'), `${base}.docx`);
        say('Word document saved.', false, false);
      } else if (fmt === 'zip') {
        say('Building ZIP...');
        download(await withTimeout(R.toZip(ir), 180000, 'Building the ZIP'), `${base}.zip`);
        const miss = ir.assets.filter((a) => a.status !== 'ok').length;
        say(miss ? `ZIP saved. ${miss} file(s) marked [UPLOAD ...] / listed in MISSING_FILES.txt.` : 'ZIP saved.', false, false);
      } else {
        download(new Blob([R.toMarkdown(ir)], { type: 'text/markdown' }), `${base}.md`);
        say('Markdown saved.', false, false);
      }
      if (opts.showSummary !== false) showSummary(ir);
    } catch (e) {
      console.error('[AI Chat Exporter]', e);
      say(`Export failed: ${e.message || e}`, true, false);
    } finally {
      busy = false;
    }
  }
})();
