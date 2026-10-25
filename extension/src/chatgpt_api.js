/* ChatGPT: read the whole conversation from chatgpt.com's own conversation data (same login session the page
 * uses) instead of scraping a page whose markup changes all the time. If anything looks wrong we fall back
 * to the page scan, and the export says so. */
(() => {
  const CE = (window.__CE = window.__CE || {});
  if (CE.platform !== 'ChatGPT') return;

  async function getJson(url) {
    const r = await CE.h.bgFetch(url); // undefined headers -> adds the bearer token for /backend-api
    return JSON.parse(new TextDecoder().decode(r.bytes));
  }

  async function fetchConversation() {
    const conv = (location.pathname.match(/\/c\/([0-9a-f-]{36})/) || [])[1];
    if (!conv) throw new Error('this chat has no saved id (temporary chats cannot be read directly)');
    const data = await getJson(`${location.origin}/backend-api/conversation/${conv}`);
    if (!data || !data.mapping) throw new Error('unexpected conversation data');
    return { data, conv };
  }

  /* Messages are a tree; follow the branch the page shows (current_node back to the root). */
  function chain(data) {
    const out = [];
    let id = data.current_node;
    while (id && data.mapping[id]) { out.push(id); id = data.mapping[id].parent; }
    if (out.length) return out.reverse();
    return Object.keys(data.mapping).sort((a, b) => (data.mapping[a].message?.create_time || 0) - (data.mapping[b].message?.create_time || 0));
  }

  /* ChatGPT sprinkles private-use characters and 【…†source】 markers into its text for citations. */
  const clean = (t) => String(t || '')
    .replace(/\ue200entity\ue202\[\s*"[^"]*"\s*,\s*"([^"]*)"[^\]]*\]\ue201/g, '$1')
    .replace(/\ue200[^\ue201]*\ue201/g, '')
    .replace(/[\ue200-\ue206]/g, '')
    .replace(/【[^】]*†[^】]*】/g, '');

  /* ChatGPT's newer replies embed interface "widgets" as tags (<box>, <AsyncImage>, <text color=..>, <WritingBlock>).
   * Drop the tags, keep their text; code blocks are left alone. */
  const WIDGET_OPEN = /<(?:box|row|column|text|title|icon|divider|AsyncImage|WritingBlock|grid|stack|image|card|badge|link|button)\b[^<>]*?>/g;
  const WIDGET_CLOSE = /<\/(?:box|row|column|text|title|WritingBlock|grid|stack|card|badge|link|button)>/g;
  const widgets = (t) => t.split(/(```[\s\S]*?```)/g)
    .map((seg, i) => (i % 2 ? seg : seg.replace(WIDGET_CLOSE, '\n\n').replace(WIDGET_OPEN, '')))
    .join('').replace(/\n{3,}/g, '\n\n');

  /* "user<id>_<hash>_mnt_data_chart.png" -> "chart.png" */
  const tidyName = (n) => {
    n = String(n || '');
    const i = n.lastIndexOf('_mnt_data_');
    if (i >= 0) n = n.slice(i + '_mnt_data_'.length);
    return n.replace(/^user[A-Za-z0-9]{20,}_[0-9a-f]{32}_/, '');
  };
  const isImageAtt = (a) => /^image\//.test(a.mime_type || '') || /\.(png|jpe?g|gif|webp|bmp|svg|avif|heic)$/i.test(a.name || '');
  const PASTED_NAME = /^pasted[ _-]?text(?:[ _-]?\(?\d+\)?)?\.txt$/i;   // ChatGPT turns long pastes into "Pasted text.txt"

  const ptrId = (p) => String(p || '').replace(/^(file-service|sediment):\/\//, '');
  const isPtr = (p) => p && typeof p === 'object' && /image_asset_pointer/.test(p.content_type || '');

  CE.chatgptCollect = async (progress, opts = CE.defaultOptions) => {
    const H = CE.h;
    progress('Reading the conversation from ChatGPT...');
    const { data, conv } = await fetchConversation();

    /* ---- group the tree branch into user turns and assistant turns ---- */
    const turns = [];
    let cur = null;
    for (const id of chain(data)) {
      const m = data.mapping[id].message;
      if (!m) continue;
      const role = m.author?.role;
      const ct = m.content?.content_type;
      if (role === 'system' || m.metadata?.is_visually_hidden_from_conversation || ct === 'user_editable_context' || ct === 'model_editable_context') continue;
      if (role === 'user') { cur = null; turns.push({ role: 'user', m, id, ts: m.create_time ? m.create_time * 1000 : null }); continue; }
      if (role !== 'assistant' && role !== 'tool') continue;
      if (!cur) { cur = { role: 'assistant', items: [], tools: 0, ts: m.create_time ? m.create_time * 1000 : null }; turns.push(cur); }
      if (role === 'assistant' && m.recipient && m.recipient !== 'all') { cur.tools++; continue; } // a call to python / web / ...
      if (ct === 'thoughts' || ct === 'reasoning_recap') continue;                                  // internal reasoning
      cur.items.push({ m, id, role });
    }
    if (!turns.length) throw new Error('empty conversation');
    const df = CE.filterByDate(turns, (t) => t.ts, opts);   // throws (no page-scan fallback) if nothing is in range
    const sl = CE.sliceRange(df.list, opts);
    const list = sl.list;
    const notes = [df.note, sl.note].filter(Boolean);

    /* ---- assets ---- */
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
    const addAsset = (kind, name, origin, blob, reason) => {
      assets.push({ kind, origin, name: uniq(H.safeName(name)), mime: (blob && blob.type) || H.mimeFromName(name), blob: blob || null, status: blob ? 'ok' : 'missing', reason: blob ? '' : (reason || 'download failed') });
      return assets.length - 1;
    };
    const viaLink = async (url) => {
      const r = await H.withTimeout(H.bgFetch(new URL(url, location.origin).href), 30000, 'Download');
      if (!r.bytes.length) throw new Error('empty response');
      return r;
    };
    /* a ChatGPT file id -> bytes. Several endpoints exist (they changed over time), try each. */
    async function downloadById(id) {
      const eps = [
        `/backend-api/files/download/${id}?conversation_id=${conv}&inline=false`,
        `/backend-api/files/${id}/download`,
        `/backend-api/conversation/${conv}/attachment/${id}/download`,
      ];
      let err = '';
      for (const ep of eps) {
        try {
          const j = await getJson(location.origin + ep);
          const url = j.download_url || j.url;
          if (!url) { err = 'no download link'; continue; }
          return await viaLink(url);
        } catch (e) {
          const code = (String((e && e.message) || e).match(/\((\d{3})\)/) || [])[1];
          err = code ? `ChatGPT refused the download (HTTP ${code})` : String((e && e.message) || e).slice(0, 110);
        }
      }
      throw new Error(err || 'not available');
    }
    async function downloadSandbox(path, msgId) {
      const j = await getJson(`${location.origin}/backend-api/conversation/${conv}/interpreter/download?message_id=${msgId}&sandbox_path=${encodeURIComponent(path)}`);
      if (!j.download_url) throw new Error('no download link');
      return viaLink(j.download_url);
    }
    const imageBlob = (r) => {
      const mime = /^image\//.test(r.mime) ? r.mime : H.sniffImage(r.bytes);
      return mime ? H.asBlob(r.bytes, mime) : null;
    };

    /* ---- build messages ---- */
    const messages = [];
    for (let ti = 0; ti < list.length; ti++) {
      const t = list[ti];
      progress(`Reading message ${ti + 1} of ${list.length}...`);
      const no = messages.length + 1;
      const blocks = [];
      const attachments = [];
      const seenIds = new Set();
      const savedNames = new Set();
      let imgN = 0;

      const saveImage = async (id, name, origin) => {
        if (seenIds.has(id)) return null;
        seenIds.add(id);
        progress(`Saving image from message ${ti + 1}...`);
        let blob = null, reason = '';
        try { blob = imageBlob(await downloadById(id)); if (!blob) reason = 'not an image'; } catch (e) { reason = String((e && e.message) || e); }
        if (name) savedNames.add(name.toLowerCase());
        const idx = addAsset('image', name || `message-${H.pad(no)}_image-${++imgN}.${blob ? (H.EXT[blob.type] || 'png') : 'png'}`, origin, blob, reason);
        return idx;
      };
      const saveFile = async (id, name, origin, mime) => {
        if (seenIds.has(id)) return null;
        seenIds.add(id);
        progress(`Saving file "${name}" from message ${ti + 1}...`);
        let blob = null, reason = '';
        try {
          const r = await downloadById(id);
          blob = H.asBlob(r.bytes, r.mime || mime || 'application/octet-stream');
        } catch (e) { reason = String((e && e.message) || e); }
        savedNames.add(String(name).toLowerCase());
        return addAsset('file', name, origin, blob, reason);
      };

      if (t.role === 'user') {
        const m = t.m;
        const parts = Array.isArray(m.content?.parts) ? m.content.parts : [];
        const text = parts.filter((p) => typeof p === 'string').join('\n\n').trim();
        text.split(/\n{2,}/).map((x) => x.trim()).filter(Boolean).forEach((para) => blocks.push({ type: 'p', runs: [{ text: para }], quote: false }));
        const nameById = new Map((m.metadata?.attachments || []).map((a) => [a.id, tidyName(a.name || a.id)]));
        const pasted = [];
        for (const a of m.metadata?.attachments || []) {
          const name = tidyName(a.name || a.id);
          if (isImageAtt(a)) {
            const idx = await saveImage(a.id, name, 'user');
            if (idx !== null) attachments.push(idx);
            continue;
          }
          if (PASTED_NAME.test(name)) {
            // a long paste: show the text inline as "Pasted:" instead of a file
            try { const r = await downloadById(a.id); pasted.push(new TextDecoder().decode(r.bytes)); seenIds.add(a.id); continue; } catch (e) { /* fall back to a normal file below */ }
          }
          const idx = await saveFile(a.id, name, 'user', a.mime_type);
          if (idx !== null) attachments.push(idx);
        }
        for (const p of parts.filter(isPtr)) {
          const id = ptrId(p.asset_pointer);
          const idx = await saveImage(id, nameById.get(id) || null, 'user');
          if (idx !== null) attachments.push(idx);
        }
        blocks.unshift(...pasted.map((txt) => ({ type: 'pasted', text: txt })));
      } else {
        let texts = t.items.filter((x) => x.role === 'assistant' && ['text', 'multimodal_text'].includes(x.m.content?.content_type));
        if (opts.finalOnly && texts.length > 1) texts = texts.slice(-1); // hide the narration between tool calls
        if (t.tools && !opts.hideTools) blocks.push({ type: 'p', runs: [{ text: `Ran ${t.tools} tool call${t.tools > 1 ? 's' : ''}`, i: true }], quote: false });
        const sandbox = [];
        for (const x of texts) {
          let txt = widgets(clean((x.m.content.parts || []).filter((p) => typeof p === 'string').join('\n\n')));
          txt = txt.replace(/\[([^\]]*)\]\(sandbox:([^)\s]+)\)/g, (_, label, path) => {
            let p = path; try { p = decodeURIComponent(path); } catch (e) { /* keep */ }
            sandbox.push({ path: p, msgId: x.id, label });
            return label || p.split('/').pop();
          });
          CE.mdToBlocks(txt.trim()).forEach((b) => blocks.push(b));
        }
        // images (generated pictures, plots): from the message parts, tool outputs and attachments; embedded in the answer
        const nameById = new Map();
        t.items.forEach((x) => (x.m.metadata?.attachments || []).forEach((a) => nameById.set(a.id, tidyName(a.name || a.id))));
        for (const x of t.items) {
          const ptrs = (x.m.content?.parts || []).filter(isPtr).map((p) => ptrId(p.asset_pointer));
          (x.m.metadata?.aggregate_result?.messages || []).forEach((r) => { if (typeof r.image_url === 'string' && /^(file-service|sediment):/.test(r.image_url)) ptrs.push(ptrId(r.image_url)); });
          for (const id of ptrs) {
            const idx = await saveImage(id, nameById.get(id) || null, 'assistant');
            if (idx !== null) blocks.push({ type: 'img', asset: idx, alt: '' });
          }
          for (const a of x.m.metadata?.attachments || []) {
            const name = tidyName(a.name || a.id);
            if (isImageAtt(a)) {
              const idx = await saveImage(a.id, name, 'assistant');
              if (idx !== null) blocks.push({ type: 'img', asset: idx, alt: '' });
            } else {
              const idx = await saveFile(a.id, name, 'assistant', a.mime_type);
              if (idx !== null) attachments.push(idx);
            }
          }
        }
        // files ChatGPT created with code (links that look like sandbox:/mnt/data/...)
        const doneNames = new Set();
        for (const f of sandbox) {
          const name = f.path.split('/').pop() || f.label;
          if (doneNames.has(name) || savedNames.has(name.toLowerCase())) continue;
          doneNames.add(name);
          progress(`Saving file "${name}"...`);
          let blob = null, reason = '';
          try { const r = await downloadSandbox(f.path, f.msgId); blob = H.asBlob(r.bytes, r.mime || H.mimeFromName(name)); } catch (e) { reason = String((e && e.message) || e); }
          attachments.push(addAsset('file', name, 'assistant', blob, reason));
        }
      }
      if (blocks.length || attachments.length) messages.push({ role: t.role, blocks, attachments });
    }
    if (!messages.length) throw new Error('no readable messages');

    return {
      meta: { platform: 'ChatGPT', title: data.title || CE.cleanTitle() || 'Conversation', url: location.href, exportedAt: new Date().toLocaleString(), notes },
      messages, assets, source: 'api', rangeApplied: true, dateApplied: df.applied,
    };
  };

  /* Structure-only probe used by "Copy debug info" (no message text). */
  CE.apiProbe = async () => {
    try {
      const { data } = await fetchConversation();
      const nodes = Object.values(data.mapping);
      const roles = {}, types = {}, attKeys = new Set(), ptrSchemes = new Set();
      let atts = 0;
      nodes.forEach((n) => {
        const m = n.message;
        if (!m) return;
        const r = `${m.author?.role}/${m.recipient || '-'}`;
        roles[r] = (roles[r] || 0) + 1;
        const c = m.content?.content_type;
        types[c] = (types[c] || 0) + 1;
        (m.metadata?.attachments || []).forEach((a) => { atts++; Object.keys(a).forEach((k) => attKeys.add(k)); });
        (m.content?.parts || []).filter(isPtr).forEach((p) => ptrSchemes.add(String(p.asset_pointer).split('://')[0]));
      });
      return [
        `API: ok topKeys=[${Object.keys(data).join(',')}] nodes=${nodes.length} hasCurrentNode=${!!data.current_node}`,
        `  roles/recipient: ${JSON.stringify(roles)}`,
        `  content types: ${JSON.stringify(types)}`,
        `  attachments: ${atts} keys=[${[...attKeys].join(',')}] imagePointerSchemes=[${[...ptrSchemes].join(',')}]`,
      ].join('\n');
    } catch (e) {
      return 'API: failed - ' + (e && e.message);
    }
  };
})();
