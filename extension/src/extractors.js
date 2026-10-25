/* Platform adapters + DOM -> neutral "blocks" converter.
 * If a site changes its layout, the only things you should ever need to edit
 * are the selectors inside the ADAPTERS object below. */
(() => {
  const CE = (window.__CE = window.__CE || {});
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  CE.sleep = sleep;

  const host = location.hostname;
  CE.platform = host.includes('claude.ai') ? 'Claude'
    : host.includes('gemini.google') ? 'Gemini' : 'ChatGPT';

  /* ---------------------------------------------------------------- */
  /* DOM -> blocks                                                     */
  /* ---------------------------------------------------------------- */
  const INLINE = new Set(['span','a','b','strong','i','em','code','br','u','s','sub','sup','mark','small','kbd','abbr','del','ins','label','cite','q']);
  const SKIP_TAGS = new Set(['button','svg','script','style','noscript','mat-icon','textarea','input','select','canvas','video','audio','iframe']);

  const isMath = (n) => n.nodeType === 1 && (n.dataset?.math != null || n.classList.contains('katex'));
  const isDisplayMath = (n) => n.classList?.contains('katex-display') || n.classList?.contains('math-block');
  CE.skipSet = new Set();
  const skipEl = (n) => {
    if (CE.skipSet.has(n)) return true;
    if (isMath(n) || isDisplayMath(n)) return false;
    const t = n.tagName.toLowerCase();
    if (CE.platform === 'Gemini') {
      // "JPG"/"PDF" source chips that Gemini sprinkles after sentences
      if (t === 'source-footnote' || t === 'sources-carousel-inline' || t === 'sources-carousel' || /source-inline|source-footnote|citation/.test(String(n.className || ''))) return true;
      if (!n.children.length && /^(JPG|JPEG|PNG|GIF|WEBP|PDF|DOCX?|XLSX?|PPTX?|CSV|TXT)$/.test(n.textContent.trim()) && !/^(b|strong|i|em|code|a|p|li|td|th|h\d)$/.test(t)) return true;
    }
    if (SKIP_TAGS.has(t)) return true;
    if (n.hidden) return true;
    const c = n.classList;
    if (c && (c.contains('sr-only') || c.contains('cdk-visually-hidden') || c.contains('visually-hidden'))) return true;
    if (n.getAttribute('aria-hidden') === 'true') return true;
    return false;
  };
  const mathText = (n) => {
    if (n.dataset?.math != null) return n.dataset.math;
    const el = n.classList.contains('katex') ? n : n.querySelector('.katex');
    if (!el) return n.textContent;
    const a = el.querySelector('annotation');
    return a ? a.textContent : el.textContent;
  };

  function inlineNode(n, st, out, pre) {
    if (n.nodeType === 3) {
      let t = n.textContent;
      if (!pre) t = t.replace(/\s+/g, ' ');
      if (t) out.push({ text: t, ...st });
      return;
    }
    if (n.nodeType !== 1 || skipEl(n)) return;
    if (isDisplayMath(n)) { out.push({ text: mathText(n), code: true }); return; }
    if (isMath(n)) { out.push({ text: mathText(n), code: true }); return; }
    const tag = n.tagName.toLowerCase();
    if (tag === 'br') { out.push({ text: '\n', ...st }); return; }
    if (tag === 'img') return;
    let s = st;
    if (tag === 'b' || tag === 'strong') s = { ...st, b: true };
    else if (tag === 'i' || tag === 'em') s = { ...st, i: true };
    else if (tag === 'code' || tag === 'kbd') s = { ...st, code: true };
    else if (tag === 'a' && n.href && !n.href.startsWith('javascript:')) s = { ...st, href: n.href };
    n.childNodes.forEach((c) => inlineNode(c, s, out, pre));
  }

  function trimRuns(runs) {
    if (runs.length) runs[0] = { ...runs[0], text: runs[0].text.replace(/^\s+/, '') };
    if (runs.length) { const l = runs.length - 1; runs[l] = { ...runs[l], text: runs[l].text.replace(/\s+$/, '') }; }
    return runs.filter((r) => r.text !== '');
  }

  function runsOf(el, ctx) {
    const runs = [];
    el.childNodes.forEach((c) => inlineNode(c, {}, runs, ctx.pre));
    return trimRuns(runs);
  }

  function walk(root, out, ctx) {
    let buf = [];
    const flush = () => {
      if (!buf.length) return;
      const runs = [];
      const pre = ctx.pre || (buf[0].parentElement && /^pre/.test(getComputedStyle(buf[0].parentElement).whiteSpace));
      buf.forEach((n) => inlineNode(n, {}, runs, pre));
      const clean = trimRuns(runs);
      if (clean.some((r) => r.text.trim())) out.push({ type: 'p', runs: clean, quote: !!ctx.quote });
      buf.forEach((n) => {
        if (n.nodeType === 1) n.querySelectorAll('img').forEach((img) => { if (realImage(img)) out.push({ type: 'img', el: img, alt: img.alt || '' }); });
      });
      buf = [];
    };
    for (const n of root.childNodes) {
      if (n.nodeType === 3) { buf.push(n); continue; }
      if (n.nodeType !== 1 || skipEl(n)) continue;
      const tag = n.tagName.toLowerCase();
      if (tag === 'img') { flush(); if (realImage(n)) out.push({ type: 'img', el: n, alt: n.alt || '' }); continue; }
      if (INLINE.has(tag) && !isDisplayMath(n)) { buf.push(n); continue; }
      flush();
      block(n, tag, out, ctx);
    }
    flush();
  }

  function block(n, tag, out, ctx) {
    if (isDisplayMath(n)) { out.push({ type: 'p', runs: [{ text: mathText(n), code: true }], quote: !!ctx.quote }); return; }
    if (/^h[1-6]$/.test(tag)) { out.push({ type: 'h', level: +tag[1], runs: runsOf(n, ctx) }); return; }
    if (tag === 'pre' || tag === 'code-block') {
      const code = n.querySelector('pre code') || n.querySelector('code') || n.querySelector('pre') || n;
      const m = (code.className || '').match(/language-([\w+-]+)/);
      out.push({ type: 'code', lang: m ? m[1] : '', text: code.textContent.replace(/\n$/, '') });
      return;
    }
    if (tag === 'ul' || tag === 'ol') { listBlock(n, out, ctx, 0); return; }
    if (tag === 'table') {
      const rows = [...n.querySelectorAll('tr')].map((tr) => [...tr.querySelectorAll('th,td')].map((c) => c.textContent.trim().replace(/\s+/g, ' ')));
      if (rows.length) out.push({ type: 'table', rows: rows.filter((r) => r.length), header: !!n.querySelector('th') });
      return;
    }
    if (tag === 'blockquote') { walk(n, out, { ...ctx, quote: true }); return; }
    if (tag === 'hr') { out.push({ type: 'hr' }); return; }
    walk(n, out, ctx);
  }

  function listBlock(list, out, ctx, level) {
    const ordered = list.tagName === 'OL';
    let idx = parseInt(list.getAttribute('start') || '1', 10);
    for (const li of list.children) {
      if (li.tagName !== 'LI') continue;
      const nested = [], rest = [];
      li.childNodes.forEach((c) => (c.nodeType === 1 && /^(UL|OL)$/.test(c.tagName) ? nested : rest).push(c));
      const tmp = [];
      walk({ childNodes: rest }, tmp, ctx);
      const first = tmp.find((b) => b.type === 'p');
      out.push({ type: 'li', ordered, index: idx++, level, runs: first ? first.runs : [] });
      tmp.forEach((b) => { if (b !== first) out.push(b); });
      nested.forEach((nl) => listBlock(nl, out, ctx, level + 1));
    }
  }

  function realImage(img, min = 32) {
    if (img.closest('button, [aria-hidden="true"]') && !img.closest('[data-testid*="file"]')) {
      /* images inside buttons are usually icons, but attachments may be clickable -> keep large ones */
    }
    const r = img.getBoundingClientRect();
    const w = Math.max(img.naturalWidth || 0, r.width || 0);
    const h = Math.max(img.naturalHeight || 0, r.height || 0);
    if (w < min || h < min) return false;
    if (/avatar|profile|emoji|favicon|logo/i.test((img.alt || '') + ' ' + (img.src || '').slice(0, 200))) return false;
    return !!(img.currentSrc || img.src);
  }

  CE.domToBlocks = (el, ctx = {}) => { const out = []; walk(el, out, ctx); return out; };
  CE.realImage = realImage;

  /* ---------------------------------------------------------------- */
  /* Attachment detection                                              */
  /* ---------------------------------------------------------------- */
  const EXTS = 'pdf|docx?|xlsx?|xlsm|pptx?|csv|tsv|txt|md|markdown|json|xml|ya?ml|zip|rar|7z|tar|gz|py|js|jsx|ts|tsx|java|c|cpp|h|cs|go|rs|rb|php|html?|css|sql|sh|ipynb|rtf|epub|mp3|wav|mp4|mov|png|jpe?g|gif|webp|heic|svg|log|ini|toml';
  const FILE_RE = new RegExp(`^[^\\n/\\\\]{1,120}\\.(${EXTS})$`, 'i');
  const CARD_RE = new RegExp(`^[^·•]{0,40}?\\s*[·•]\\s*(${EXTS})$`, 'i'); // e.g. "Presentation · PPTX"
  const DL_SEL = 'button[aria-label*="ownload" i], a[download], [data-testid*="download" i], [data-test-id*="download" i], [mattooltip*="ownload" i], [aria-label*="ownload" i]';
  const TIME_WORD = /^(just now|today|yesterday|an? (minute|hour|day|week|month) ago|\d+\s*(s|sec|secs|seconds?|m|min|mins|minutes?|h|hr|hrs|hours?|d|days?|w|weeks?|mo|months?)\s*ago|version\s*\d+|v\d+)$/i;
  const BARE_RE = /^(PDF|DOCX?|XLSX?|PPTX?|CSV|TSV|TXT|MD|JSON|ZIP|PY|HTML?|PNG|JPE?G|GIF|SVG|XML|YAML|YML|IPYNB|RTF|EPUB|MP3|MP4|MOV|WAV)$/;

  const DL_TEXT = /^\s*download\s*$/i;
  function findDownloadControl(root) {
    if (!root) return null;
    const c = root.querySelector(DL_SEL);
    if (c) return c;
    return [...root.querySelectorAll('button,a,[role="button"]')].find((b) => DL_TEXT.test(b.textContent || '') || /download/i.test(b.getAttribute('aria-label') || '')) || null;
  }
  CE.downloadControlFor = (img) => {
    let p = img.parentElement;
    for (let i = 0; i < 8 && p; i++, p = p.parentElement) {
      const c = findDownloadControl(p);
      if (c) return c;
    }
    return null;
  };

  const leaves = (el) => [...el.querySelectorAll('*')].filter((e) => !e.children.length && e.textContent.trim());

  /* File cards: a short title plus a type label such as "Presentation · PPTX" or just "ZIP"
   * (Claude shows files it made like this). */
  function fileCards(root, bodies, add) {
    root.querySelectorAll('div,span,p').forEach((el) => {
      if (el.children.length) return;
      const t = el.textContent.trim().replace(/\s+/g, ' ');
      let ext = '';
      const dotted = t.match(CARD_RE);
      if (dotted) ext = dotted[1].toLowerCase();
      else if (BARE_RE.test(t)) {
        if (el.closest('pre,code,li,td,th,h1,h2,h3,h4,h5,h6,blockquote')) return;
        const p = el.closest('p');
        if (p && p !== el) return;          // a word inside a sentence, not a card label
        ext = t.toLowerCase();
      } else return;
      // lowest ancestor that also holds a short title
      let card = el, best = null, nameEl = null;
      for (let i = 0; i < 4 && card.parentElement; i++) {
        card = card.parentElement;
        if (card.querySelector('li,pre,h1,h2,h3,h4,h5,h6,table')) break;
        const lv = leaves(card);
        if (lv.length > 6 || lv.some((e) => e.textContent.trim().length > 60)) break;
        nameEl = lv.find((e) => e !== el && !TIME_WORD.test(e.textContent.trim()) && !CARD_RE.test(e.textContent.trim().replace(/\s+/g, ' ')) && !BARE_RE.test(e.textContent.trim()));
        if (nameEl) { best = card; break; }
      }
      if (!best) return;
      let name = nameEl.textContent.trim();
      if (!new RegExp(`\\.${ext}$`, 'i').test(name)) name += '.' + ext;
      const a = best.matches('a[href]') ? best : best.querySelector('a[href]');
      const href = a && a.href && !/^javascript:|#$/.test(a.href) ? a.href : '';
      let control = findDownloadControl(best);
      if (!control && best.parentElement && best.parentElement.querySelectorAll('*').length < 60) control = findDownloadControl(best.parentElement);
      add({ kind: 'file', name, url: href, control });
      if (bodies.some((b) => b && b.contains(best))) CE.skipSet.add(best);
    });
  }

  function findUserAttachments(container, bodies, extra) {
    const out = [];
    if (!container) return out;
    const inBody = (el) => bodies.some((b) => b && (b === el || b.contains(el)));
    const seenSrc = new Set();
    container.querySelectorAll('img').forEach((img) => {
      if (inBody(img) || !realImage(img)) return;
      const src = img.currentSrc || img.src;
      if (seenSrc.has(src)) return;
      seenSrc.add(src);
      out.push({ kind: 'image', el: img, control: CE.downloadControlFor(img) });
    });
    const seenName = new Set();
    const add = (att) => {
      const key = att.name.trim().toLowerCase();
      if (!key || seenName.has(key)) return;
      if (!key.includes('.') && /^[a-z0-9]{2,5}$/.test(key)) return;      // just a type badge such as "pdf"
      seenName.add(key);
      out.push({ ...att, name: att.name.trim() });
    };
    const linkOf = (el) => {
      const a = el.closest && el.closest('a[href]');
      return a && a.href && !/^javascript:|#$/.test(a.href) ? a.href : '';
    };
    if (extra) extra(container, (name, el) => add({ kind: 'file', name, url: linkOf(el), control: findDownloadControl(el) }), inBody);
    fileCards(container, bodies, add);
    container.querySelectorAll('*').forEach((el) => {
      if (inBody(el) || bodies.some((b) => b && el.contains(b))) return;
      if (/^(script|style|svg|path)$/i.test(el.tagName)) return;
      const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).filter(Boolean).join(' ');
      for (const t of [own, el.getAttribute('title') || '', el.getAttribute('aria-label') || '']) {
        if (t && FILE_RE.test(t)) { add({ kind: 'file', name: t, url: linkOf(el), control: null }); break; }
      }
    });
    return out;
  }

  function findAssistantFiles(m) {
    const out = [];
    const seen = new Set();
    const add = (att) => {
      const key = att.name.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push(att);
    };
    const root = m.container || m.bodies[0];
    if (root) fileCards(root, m.bodies, add);
    const msgId = m.bodies[0]?.closest?.('[data-message-id]')?.getAttribute('data-message-id') || '';
    m.bodies.forEach((b) => {
      b.querySelectorAll('a[href^="sandbox:"], a[download]').forEach((a) => {
        if (a.href.startsWith('sandbox:')) {
          const path = a.href.replace(/^sandbox:/, '');
          add({ kind: 'file', name: decodeURIComponent(path.split('/').pop() || a.textContent.trim()), sandboxPath: path, msgId, url: '' });
        } else if (a.download || FILE_RE.test(a.textContent.trim())) {
          add({ kind: 'file', name: a.download || a.textContent.trim(), url: a.href, control: null });
        }
      });
    });
    return out;
  }

  /* Images the assistant produced that live outside the text body (Gemini/ChatGPT generated images). */
  CE.extraImages = (m) => {
    if (m.role !== 'assistant') return [];
    const root = m.container || m.bodies[0];
    if (!root) return [];
    const seen = new Set(), out = [];
    root.querySelectorAll('img').forEach((img) => {
      if (m.bodies.some((b) => b && b.contains(img))) return;
      if (img.closest('user-query') || !realImage(img, 64)) return;
      const src = img.currentSrc || img.src;
      if (seen.has(src)) return;
      seen.add(src);
      out.push({ el: img, control: CE.downloadControlFor(img) });
    });
    return out;
  };

  /* ---------------------------------------------------------------- */
  /* Adapters - edit selectors here if a site updates its layout       */
  /* ---------------------------------------------------------------- */
  /* Highest ancestor of `el` that holds no other chat message: the whole "turn" incl. attachments. */
  function turnContainer(el, allSel) {
    let node = el;
    while (node.parentElement && node.parentElement !== document.body) {
      const p = node.parentElement;
      if ([...p.querySelectorAll(allSel)].some((x) => x !== el && !x.contains(el) && !el.contains(x))) break;
      node = p;
    }
    return node === el ? el.parentElement : node;
  }

  const ADAPTERS = {
    ChatGPT: {
      messages() {
        // Turn wrappers have been <article>, <section data-turn=...> and plain divs over time: accept all of them.
        const sel = '[data-testid^="conversation-turn"], section[data-turn], article[data-turn], article';
        const turns = [...document.querySelectorAll(sel)].filter((t) => !t.parentElement || !t.parentElement.closest(sel));
        const list = [];
        turns.forEach((turn) => {
          const msgs = [...turn.querySelectorAll('[data-message-author-role]')];
          let role = turn.getAttribute('data-turn') || msgs[0]?.getAttribute('data-message-author-role');
          if (!role) role = /you said|you:/i.test(turn.querySelector('.sr-only')?.textContent || '') ? 'user' : 'assistant';
          if (role !== 'user' && role !== 'assistant') return;
          // an image-only prompt has no text element: use an empty placeholder so the turn still counts
          const bodies = msgs.length
            ? msgs.map((m) => (role === 'assistant' ? m.querySelector('.markdown') || m : m.querySelector('.whitespace-pre-wrap') || m))
            : [document.createElement('div')];
          list.push({ role, bodies, container: turn });
        });
        if (list.length) return list;
        return [...document.querySelectorAll('[data-message-author-role]')].map((m) => {
          const role = m.getAttribute('data-message-author-role');
          return { role, bodies: [m.querySelector('.markdown, .whitespace-pre-wrap') || m], container: m.parentElement?.parentElement };
        }).filter((x) => x.role === 'user' || x.role === 'assistant');
      },
    },
    Claude: {
      messages() {
        const U = '[data-testid="user-message"]';
        const A = '.font-claude-response, [data-testid="assistant-message"]';
        const els = [...document.querySelectorAll(`${U}, ${A}`)].filter((el) => !el.parentElement.closest(`${U}, ${A}`));
        return els.map((el) => ({
          role: el.matches(U) ? 'user' : 'assistant',
          bodies: [el],
          container: turnContainer(el, `${U}, ${A}`),
        }));
      },
      extraFiles(container, add) {
        container.querySelectorAll('[data-testid*="file" i], [data-testid*="attachment" i], [data-testid*="thumbnail" i]').forEach((t) => {
          const texts = [...leaves(t).map((e) => e.textContent.trim()), t.getAttribute('title') || '', t.getAttribute('aria-label') || ''].filter(Boolean);
          if (!texts.length) return;
          let name = texts.find((x) => FILE_RE.test(x));
          if (!name) {
            const badge = texts.find((x) => /^[A-Za-z0-9]{2,5}$/.test(x));
            const title = texts.find((x) => x !== badge && x.length <= 60 && !/\n|__/.test(x));
            if (!title || !badge) return;           // a preview snippet or icon, not a file card
            name = /\.\w{1,6}$/.test(title) ? title : `${title}.${badge.toLowerCase()}`;
          }
          add(name, t);
        });
      },
    },
    Gemini: {
      messages() {
        const els = [...document.querySelectorAll('user-query, model-response')];
        return els.map((el) => {
          const isUser = el.tagName.toLowerCase() === 'user-query';
          const body = isUser
            ? el.querySelector('.query-text') || el.querySelector('.user-query-bubble-with-background') || el
            : el.querySelector('message-content .markdown') || el.querySelector('message-content') || el;
          return { role: isUser ? 'user' : 'assistant', bodies: [body], container: el };
        });
      },
    },
  };

  const ad = ADAPTERS[CE.platform];

  const anchorEl = (m) => (m.bodies[0] && m.bodies[0].isConnected ? m.bodies[0] : m.container);

  /* Pick the ancestor that actually moves when scrolled (tested, not assumed). */
  async function pickScroller(el) {
    const cands = [];
    let p = el && el.parentElement;
    while (p) {
      const ov = getComputedStyle(p).overflowY;
      if (/(auto|scroll|overlay)/.test(ov) && p.scrollHeight > p.clientHeight + 10) cands.push(p);
      p = p.parentElement;
    }
    cands.push(document.scrollingElement || document.documentElement);
    for (const c of cands) {
      const before = c.scrollTop;
      c.scrollTop = before > 0 ? before - 1 : before + 1;
      await sleep(40);
      const moved = c.scrollTop !== before;
      c.scrollTop = before;
      if (moved) return c;
    }
    return cands[0] || document.scrollingElement || document.documentElement;
  }

  CE.getRawMessages = () => ad.messages();
  CE.attachmentsFor = (m) => (m.role === 'user' ? findUserAttachments(m.container, m.bodies, ad.extraFiles) : findAssistantFiles(m));

  /* Scroll to the top until no new messages appear (Gemini/others lazy-load history). */
  CE.loadAll = async () => {
    const first = ad.messages()[0];
    if (!first || !anchorEl(first)) return;
    const sc = await pickScroller(anchorEl(first));
    let last = '', same = 0;
    for (let i = 0; i < 60 && same < 3; i++) {
      sc.scrollTop = 0;
      await sleep(700);
      const n = `${ad.messages().length}|${sc.scrollHeight}`;
      if (n === last) same++; else { same = 0; last = n; }
    }
    sc.scrollTop = sc.scrollHeight;
    await sleep(400);
  };

  /* Scroll through the chat top -> bottom and hand every message to onNew() WHILE it is on screen.
   * Claude (and other apps) unmount messages that are scrolled away, so reading them all after the
   * fact only ever finds the last few. Messages already seen are skipped by matching signatures. */
  CE.scanMessages = async (onNew, onProgress) => {
    const first = ad.messages()[0];
    const sc = first && anchorEl(first) ? await pickScroller(anchorEl(first)) : (document.scrollingElement || document.documentElement);
    const sigOf = (m) => {
      const t = m.bodies.map((b) => (b && b.textContent) || '').join(' ').replace(/\s+/g, ' ').trim();
      return `${m.role}|${t.length}|${t.slice(0, 60)}|${t.slice(-40)}`;
    };
    CE.lastScan = { virtual: false, steps: 0, messages: 0, reachedBottom: true };

    // Is the list virtualized? If the mounted messages cover (nearly) the whole scrollable height, everything is
    // already in the page and one pass is enough. Otherwise old messages are unmounted and we must crawl.
    const now = ad.messages();
    if (now.length) {
      const fEl = anchorEl(now[0]), lEl = anchorEl(now[now.length - 1]);
      const span = lEl.getBoundingClientRect().bottom - fEl.getBoundingClientRect().top;
      if (span >= 0.8 * sc.scrollHeight) {
        for (const m of now) await onNew(m);
        CE.lastScan = { virtual: false, steps: 0, messages: now.length, reachedBottom: true };
        return now.length;
      }
    }
    CE.lastScan.virtual = true;

    const prevBehavior = sc.style.scrollBehavior;
    sc.style.scrollBehavior = 'auto';
    const seen = [];
    let retried = false, idle = 0, stuck = 0, lastTop = -1, step = 0;
    sc.scrollTop = 0;
    await sleep(800);
    for (; step < 1500; step++) {
      const cur = ad.messages();
      const sigs = cur.map(sigOf);
      const C = seen.length;
      let start = 0;
      if (C) {
        let found = false;
        for (let L = Math.min(C, sigs.length); L >= 1 && !found; L--) {
          const tail = seen.slice(C - L);
          for (let j = 0; j + L <= sigs.length; j++) {
            if (tail.every((x, t) => x === sigs[j + t])) { start = j + L; found = true; break; }
          }
        }
        if (!found) {
          if (!retried) { retried = true; sc.scrollTop = Math.max(0, sc.scrollTop - sc.clientHeight * 0.7); await sleep(600); continue; }
          start = 0; // lost the thread: take what is mounted rather than skip it
        }
      }
      retried = false;
      for (let k = start; k < cur.length; k++) { await onNew(cur[k]); seen.push(sigs[k]); }
      if (onProgress) onProgress(Math.min(100, Math.round((100 * (sc.scrollTop + sc.clientHeight)) / Math.max(1, sc.scrollHeight))));
      const atBottom = sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 6;
      if (atBottom) { if (++idle >= 3) break; await sleep(700); continue; }
      idle = 0;
      if (sc.scrollTop === lastTop) { if (++stuck >= 4) { CE.lastScan.reachedBottom = false; break; } } else stuck = 0;
      lastTop = sc.scrollTop;
      sc.scrollTop += Math.max(300, sc.clientHeight * 0.9);
      await sleep(330);
    }
    sc.scrollTop = sc.scrollHeight;
    sc.style.scrollBehavior = prevBehavior;
    CE.lastScan.steps = step;
    CE.lastScan.messages = seen.length;
    return seen.length;
  };

  /* Structural dump (tags / test-ids / short text) of the interesting messages, for troubleshooting. */
  CE.debugDump = async () => {
    const keep = ['data-testid', 'data-test-id', 'aria-label', 'role', 'download', 'title', 'alt'];
    const attrs = (el) => {
      let s = '';
      keep.forEach((k) => { const v = el.getAttribute(k); if (v) s += ` ${k}="${v.slice(0, 40)}"`; });
      const cls = typeof el.className === 'string' ? el.className.trim() : '';
      if (cls) s += ` class="${cls.slice(0, 70)}"`;
      if (el.tagName === 'IMG' || el.tagName === 'A') {
        const u = el.currentSrc || el.src || el.href || '';
        try { const x = new URL(u, location.href); s += ` ${el.tagName === 'IMG' ? 'src' : 'href'}="${x.protocol}//${x.hostname}${x.pathname.replace(/[0-9a-f-]{20,}/g, '<id>').slice(0, 70)}"`; } catch (e) { /* ignore */ }
      }
      return s;
    };
    const out = { n: 0, lines: [] };
    const dump = (el, depth) => {
      if (depth > 16 || out.n > 24000) return;
      const tag = el.tagName.toLowerCase();
      if (['script', 'style', 'svg', 'path'].includes(tag)) return;
      const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ').slice(0, 40);
      const line = '  '.repeat(depth) + `<${tag}${attrs(el)}>${own ? ` "${own}"` : ''}`;
      out.n += line.length; out.lines.push(line);
      const kids = [...el.children];
      const show = kids.length > 8 ? [...kids.slice(0, 3), null, ...kids.slice(-3)] : kids;
      show.forEach((k) => { if (k) dump(k, depth + 1); else out.lines.push('  '.repeat(depth + 1) + `... (${kids.length - 6} more)`); });
    };
    const raw = ad.messages();
    out.lines.push(`platform=${CE.platform} path=${location.pathname.replace(/[0-9a-f-]{20,}/g, '<id>')} messagesInDom=${raw.length}`);
    let shown = 0;
    raw.forEach((m, i) => {
      CE.skipSet.clear();
      const atts = CE.attachmentsFor(m);
      const extra = CE.extraImages(m);
      CE.skipSet.clear();
      const interesting = atts.length || extra.length || i === 0 || i >= raw.length - 2;
      out.lines.push(`--- message ${i + 1} role=${m.role} detectedAttachments=[${atts.map((a) => `${a.kind}:${a.name || 'img'}`).join(', ')}] extraImages=${extra.length}`);
      if (interesting && shown < 6 && m.container) { shown++; dump(m.container, 0); }
    });
    if (CE.apiProbe) out.lines.push(await CE.apiProbe());
    return out.lines.join('\n');
  };

  CE.cleanTitle = () => {
    let t = document.title
      .replace(/\s*[-–|]\s*(Claude|ChatGPT|Gemini|Google Gemini).*$/i, '')
      .replace(/^(ChatGPT|Claude|Gemini|Google Gemini)\s*[-–|:]?\s*/i, '')
      .trim();
    if (/^(claude|chatgpt|gemini|google gemini)$/i.test(t)) t = '';
    return t;
  };
})();
