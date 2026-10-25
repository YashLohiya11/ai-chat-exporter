/* Claude only keeps the messages near the viewport in the page, so scraping the page can never be complete.
 * claude.ai loads the full conversation from its own JSON endpoint; we read that (using your logged-in
 * session, exactly like the page does). If anything about it looks wrong we fall back to the page scan. */
(() => {
  const CE = (window.__CE = window.__CE || {});
  if (CE.platform !== 'Claude') return;

  /* ---------------------------------------------------------------- */
  /* conversation fetch                                                */
  /* ---------------------------------------------------------------- */
  async function getJson(url) {
    const r = await CE.h.bgFetch(url, {});
    return JSON.parse(new TextDecoder().decode(r.bytes));
  }

  async function fetchConversation() {
    const conv = (location.pathname.match(/\/chat\/([0-9a-f-]{36})/) || [])[1];
    if (!conv) throw new Error('not inside a chat');
    const get = (org) => getJson(`${location.origin}/api/organizations/${org}/chat_conversations/${conv}?tree=True&rendering_mode=messages&render_all_tools=true`);
    let org = (document.cookie.match(/lastActiveOrg=([0-9a-f-]{36})/) || [])[1];
    let data = null;
    if (org) { try { data = await get(org); } catch (e) { /* try the org list */ } }
    if (!data) {
      const orgs = await getJson(`${location.origin}/api/organizations`);
      for (const o of orgs) { try { data = await get(o.uuid); org = o.uuid; break; } catch (e) { /* next */ } }
    }
    if (!data || !Array.isArray(data.chat_messages)) throw new Error('unexpected conversation data');
    return { data, org, conv };
  }

  /* The branch the page currently shows: walk from the newest message back to the first. */
  function currentBranch(data) {
    const all = data.chat_messages;
    const byId = new Map(all.map((m) => [m.uuid, m]));
    const out = [];
    let id = data.current_leaf_message_uuid;
    while (id && byId.has(id)) { const m = byId.get(id); out.push(m); id = m.parent_message_uuid; }
    if (out.length) return out.reverse();
    return [...all].sort((a, b) => (a.index ?? 0) - (b.index ?? 0) || String(a.created_at).localeCompare(String(b.created_at)));
  }

  /* ---------------------------------------------------------------- */
  /* build the neutral conversation object                             */
  /* ---------------------------------------------------------------- */
  CE.claudeCollect = async (progress, opts = CE.defaultOptions) => {
    const H = CE.h;
    progress("Reading the conversation from Claude...");
    const { data, org, conv } = await fetchConversation();
    const all = currentBranch(data);
    if (!all.length) throw new Error('empty conversation');
    const df = CE.filterByDate(all, (m) => Date.parse(m.created_at), opts);   // throws (no page-scan fallback) if nothing is in range
    const sl = CE.sliceRange(df.list, opts);
    const msgs = sl.list;
    const notes = [df.note, sl.note].filter(Boolean);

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
    let lastErr = '';
    const addAsset = (kind, name, origin, blob, reason) => {
      assets.push({ kind, origin, name: uniq(H.safeName(name)), mime: (blob && blob.type) || H.mimeFromName(name), blob: blob || null, status: blob ? 'ok' : 'missing', reason: blob ? '' : (reason || lastErr || 'download failed') });
      return assets.length - 1;
    };
    const absolute = (u) => new URL(u, location.origin).href;
    const fetchBlob = async (url, imageOnly) => {
      try {
        const r = await H.withTimeout(H.bgFetch(absolute(url), {}), 30000, 'Download');
        if (!r.bytes.length) { lastErr = 'empty response'; return null; }
        const mime = /^image\//.test(r.mime) ? r.mime : H.sniffImage(r.bytes);
        if (imageOnly && !mime) { lastErr = 'not an image'; return null; }
        if (!imageOnly && /text\/html/.test(r.mime)) { lastErr = 'server returned a web page, not the file'; return null; }
        return H.asBlob(r.bytes, mime || r.mime || 'application/octet-stream');
      } catch (e) { lastErr = String((e && e.message) || e).slice(0, 120); return null; }
    };

    const messages = [];
    for (let i = 0; i < msgs.length; i++) {
      const m = msgs[i];
      const role = m.sender === 'human' ? 'user' : 'assistant';
      progress(`Reading message ${i + 1} of ${msgs.length}...`);
      const parts = Array.isArray(m.content) ? m.content : [];
      let textParts = parts.filter((p) => p.type === 'text' && p.text);
      if (role === 'assistant' && opts.finalOnly) {
        // keep only what Claude wrote after its last tool call (hides the narration between tool calls)
        let lastTool = -1;
        parts.forEach((p, k) => { if (p.type === 'tool_use') lastTool = k; });
        const tail = parts.slice(lastTool + 1).filter((p) => p.type === 'text' && p.text);
        if (tail.length) textParts = tail;
      }
      const text = (textParts.map((p) => p.text).join('\n\n') || m.text || '').trim();
      const blocks = [];
      const attachments = [];

      if (role === 'user') {
        text.split(/\n{2,}/).map((x) => x.trim()).filter(Boolean).forEach((para) => blocks.push({ type: 'p', runs: [{ text: para }], quote: false }));
        const seen = new Set();
        const pasted = [];
        // documents (pdf, docx, txt ...): the server keeps extracted text, not the original file
        for (const a of m.attachments || []) {
          const rawName = String(a.file_name || '').trim();
          // Text pasted into the prompt has no file name: show it inline as "Pasted:" instead of a file
          if (a.extracted_content && (!rawName || /^paste/i.test(rawName) || rawName.toLowerCase() === 'attachment')) {
            pasted.push(a.extracted_content);
            continue;
          }
          const name = rawName || 'attachment';
          seen.add(name.toLowerCase());
          let blob = null;
          if (a.extracted_content && H.TEXT_EXT.test(name)) blob = new Blob([a.extracted_content], { type: 'text/plain' });
          attachments.push(addAsset('file', name, 'user', blob, "Claude doesn't provide the original file"));
        }
        // uploaded images / other files
        for (const f of [...(m.files_v2 || []), ...(m.files || [])]) {
          const name = f.file_name || f.name || '';
          if (name && seen.has(name.toLowerCase())) continue;
          if (/^paste/i.test(name) && pasted.length) continue;
          const isImage = f.file_kind === 'image' || /^image\//.test(f.file_type || f.mime_type || '') || !!(f.preview_url || f.thumbnail_url || f.preview_asset?.url);
          if (isImage) {
            progress(`Saving image from message ${i + 1}...`);
            const url = f.preview_url || f.preview_asset?.url || f.thumbnail_url || f.thumbnail_asset?.url;
            const blob = url ? await fetchBlob(url, true) : null;
            const ext = blob ? (H.EXT[blob.type] || 'png') : 'png';
            attachments.push(addAsset('image', name || `message-${H.pad(messages.length + 1)}_image-${attachments.length + 1}.${ext}`, 'user', blob));
          } else if (name) {
            attachments.push(addAsset('file', name, 'user', null, "Claude doesn't provide the original file"));
          }
          if (name) seen.add(name.toLowerCase());
        }
        // pasted text sits first, like the "PASTED" cards above the typed message in Claude
        blocks.unshift(...pasted.map((t) => ({ type: 'pasted', text: t })));
      } else {
        const tools = parts.filter((p) => p.type === 'tool_use');
        if (tools.length && !opts.hideTools) blocks.push({ type: 'p', runs: [{ text: `Ran ${tools.length} tool call${tools.length > 1 ? 's' : ''}`, i: true }], quote: false });
        CE.mdToBlocks(text).forEach((b) => blocks.push(b));
        // files Claude presented to the user
        const done = new Set();
        for (const p of tools.filter((x) => /present/i.test(x.name || ''))) {
          const paths = p.input?.filepaths || p.input?.file_paths || (p.input?.path ? [p.input.path] : []);
          for (const path of paths) {
            if (done.has(path)) continue;
            done.add(path);
            const name = String(path).split('/').pop();
            progress(`Saving file "${name}"...`);
            const blob = await fetchBlob(`/api/organizations/${org}/conversations/${conv}/wiggle/download-file?path=${encodeURIComponent(path)}`, false);
            attachments.push(addAsset('file', name, 'assistant', blob));
          }
        }
      }
      if (blocks.length || attachments.length) messages.push({ role, blocks, attachments });
    }
    if (!messages.length) throw new Error('no readable messages');

    return {
      meta: { platform: 'Claude', title: data.name || CE.cleanTitle() || 'Conversation', url: location.href, exportedAt: new Date().toLocaleString(), notes },
      messages, assets, source: 'api', rangeApplied: true, dateApplied: df.applied,
    };
  };

  /* Structure-only probe used by "Copy debug info" so selectors/fields can be corrected without guessing. */
  CE.apiProbe = async () => {
    try {
      const { data } = await fetchConversation();
      const m = data.chat_messages;
      const lines = [`API: ok topKeys=[${Object.keys(data).join(',')}] messages=${m.length} hasLeaf=${!!data.current_leaf_message_uuid}`];
      m.slice(0, 60).forEach((x, i) => lines.push(`  #${i} ${x.sender} keys=[${Object.keys(x).join(',')}] content=[${(x.content || []).map((c) => c.type).join(',')}] attachments=${(x.attachments || []).length} files=${(x.files || []).length} files_v2=${(x.files_v2 || []).length}`));
      const a = m.flatMap((x) => x.attachments || [])[0];
      const f = m.flatMap((x) => [...(x.files_v2 || []), ...(x.files || [])])[0];
      if (a) lines.push('  attachment keys: ' + Object.keys(a).join(','));
      if (f) lines.push('  file keys: ' + Object.keys(f).join(','));
      const tu = m.flatMap((x) => x.content || []).filter((c) => c.type === 'tool_use');
      lines.push('  tool names: ' + [...new Set(tu.map((c) => c.name))].join(','));
      const pf = tu.find((c) => /present/i.test(c.name || ''));
      if (pf) lines.push('  present-file input keys: ' + Object.keys(pf.input || {}).join(','));
      return lines.join('\n');
    } catch (e) {
      return 'API: failed - ' + (e && e.message);
    }
  };
})();
