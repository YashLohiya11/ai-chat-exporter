/* Pieces shared by every platform: markdown reader, message-range option, asset pruning. */
(() => {
  const CE = (window.__CE = window.__CE || {});

  /* ---------------------------------------------------------------- */
  /* Markdown -> blocks (assistant text arrives as markdown)           */
  /* ---------------------------------------------------------------- */
  const INLINE_RE = /(`+)([^`]+?)\1|\*\*([^*]+?)\*\*|__([^_]+?)__|(?<![\w*])\*(?!\s)([^*]+?)\*(?![\w*])|(?<!\w)_(?!\s)([^_]+?)_(?!\w)|\[([^\]]+)\]\((https?:[^)\s]+)\)/g;
  function inline(t) {
    const runs = [];
    let last = 0, m;
    INLINE_RE.lastIndex = 0;
    while ((m = INLINE_RE.exec(t))) {
      if (m.index > last) runs.push({ text: t.slice(last, m.index) });
      if (m[2] !== undefined) runs.push({ text: m[2], code: true });
      else if (m[3] !== undefined || m[4] !== undefined) runs.push({ text: m[3] ?? m[4], b: true });
      else if (m[5] !== undefined || m[6] !== undefined) runs.push({ text: m[5] ?? m[6], i: true });
      else runs.push({ text: m[7], href: m[8] });
      last = INLINE_RE.lastIndex;
    }
    if (last < t.length) runs.push({ text: t.slice(last) });
    return runs;
  }

  const BLOCK_START = /^(\s*```|#{1,6}\s|\s*>|\s*([-*+]|\d+[.)])\s+|\s*([-*_])(\s*\3){2,}\s*$)/;
  CE.mdToBlocks = (md) => {
    const lines = String(md || '').replace(/\r/g, '').split('\n');
    const out = [];
    let i = 0;
    // table cells are plain text: drop the markdown markers (**bold**, `code`, [text](url), <br>)
    const plainCell = (c) => c.trim().replace(/<br\s*\/?>/gi, ' ').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/__([^_]+)__/g, '$1')
      .replace(/(?<![\w*])\*(?!\s)([^*]+?)\*(?![\w*])/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/\[([^\]]+)\]\((?:https?:|sandbox:)[^)]*\)/g, '$1');
    const splitRow = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(plainCell);
    while (i < lines.length) {
      const l = lines[i];
      let m;
      if (/^\s*```/.test(l)) {
        const lang = l.replace(/^\s*```/, '').trim();
        const buf = [];
        i++;
        while (i < lines.length && !/^\s*```/.test(lines[i])) buf.push(lines[i++]);
        i++;
        out.push({ type: 'code', lang, text: buf.join('\n') });
        continue;
      }
      if (!l.trim()) { i++; continue; }
      if ((m = l.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/))) { out.push({ type: 'h', level: m[1].length, runs: inline(m[2]) }); i++; continue; }
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out.push({ type: 'hr' }); i++; continue; }
      if (/^\s*>/.test(l)) {
        const buf = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) buf.push(lines[i++].replace(/^\s*>\s?/, ''));
        CE.mdToBlocks(buf.join('\n')).forEach((b) => out.push(b.type === 'p' ? { ...b, quote: true } : b));
        continue;
      }
      if (l.includes('|') && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1])) {
        const rows = [splitRow(l)];
        i += 2;
        while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(splitRow(lines[i++]));
        out.push({ type: 'table', rows, header: true });
        continue;
      }
      if ((m = l.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/))) {
        const level = Math.min(4, Math.floor(m[1].replace(/\t/g, '  ').length / 2));
        const ordered = /\d/.test(m[2]);
        let text = m[3];
        i++;
        while (i < lines.length && lines[i].trim() && !BLOCK_START.test(lines[i]) && /^\s{2,}\S/.test(lines[i])) text += ' ' + lines[i++].trim();
        out.push({ type: 'li', ordered, index: ordered ? parseInt(m[2], 10) : 1, level, runs: inline(text) });
        continue;
      }
      const buf = [l.trim()];
      i++;
      while (i < lines.length && lines[i].trim() && !BLOCK_START.test(lines[i]) && !(lines[i].includes('|') && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] || ''))) buf.push(lines[i++].trim());
      out.push({ type: 'p', runs: inline(buf.join(' ')), quote: false });
    }
    return out;
  };


  /* ---------------------------------------------------------------- */
  /* Options helpers                                                   */
  /* ---------------------------------------------------------------- */
  CE.defaultOptions = { hideTools: false, finalOnly: false, pastedMax: 0, range: 'all', rangeN: 20, showSummary: true, dateFrom: '', dateTo: '', theme: 'dark' };

  /* Keep only messages sent between two dates (inclusive, local time). getTs(item) -> milliseconds or NaN/null.
   * Items without a date inherit the previous item's date. Returns { list, note, applied }. */
  CE.filterByDate = (list, getTs, o) => {
    const from = o.dateFrom ? new Date(`${o.dateFrom}T00:00:00`).getTime() : null;
    const to = o.dateTo ? new Date(`${o.dateTo}T23:59:59.999`).getTime() : null;
    if (from === null && to === null) return { list, note: '', applied: false };
    let last = null, known = 0;
    const out = list.filter((item) => {
      let ts = getTs(item);
      if (ts == null || Number.isNaN(ts)) ts = last; else { last = ts; known++; }
      if (ts == null) return true;
      return !((from !== null && ts < from) || (to !== null && ts > to));
    });
    if (!known) return { list, note: '', applied: false };            // this chat exposes no dates
    const label = `${o.dateFrom || 'the beginning'} to ${o.dateTo || 'today'}`;
    if (!out.length) {
      const e = new Error(`No messages were sent between ${o.dateFrom || "the beginning"} and ${o.dateTo || "today"}. Change the dates in Options.`);
      e.noFallback = true;
      throw e;
    }
    return { list: out, note: `Date range ${label}: ${out.length} of ${list.length} messages.`, applied: true };
  };

  /* Pick which messages to export: all / last N / from message number M (1-based). */
  CE.sliceRange = (list, o) => {
    const n = Math.max(1, parseInt(o.rangeN, 10) || 1);
    if (o.range === 'last' && list.length > n) return { list: list.slice(-n), note: `Only the last ${n} of ${list.length} messages are included.` };
    if (o.range === 'from' && n > 1) return { list: list.slice(n - 1), note: `Messages ${n} to ${list.length} of ${list.length}; earlier messages are not included.` };
    return { list, note: '' };
  };

  /* Drop assets that no remaining message uses, and renumber references. */
  CE.pruneAssets = (ir) => {
    const used = new Set();
    ir.messages.forEach((m) => {
      m.attachments.forEach((i) => used.add(i));
      m.blocks.forEach((b) => { if (b.type === 'img') used.add(b.asset); });
    });
    const map = new Map(), out = [];
    ir.assets.forEach((a, i) => { if (used.has(i)) { map.set(i, out.length); out.push(a); } });
    ir.messages.forEach((m) => {
      m.attachments = m.attachments.map((i) => map.get(i));
      m.blocks = m.blocks.map((b) => (b.type === 'img' ? { ...b, asset: map.get(b.asset) } : b));
    });
    ir.assets = out;
    return ir;
  };

  /* Applies the options that work on any finished conversation (also used for the page-scan fallback). */
  const TOOL_LINE = /^(ran|created|viewed|edited|searched|read|loaded|used|analy[sz]ed|thought for)\b.{0,70}(commands?|tool calls?|files?|tools?|seconds?|minutes?)\b.{0,40}$/i;
  CE.applyOptions = (ir, o) => {
    ir.meta.notes = ir.meta.notes || [];
    if ((o.dateFrom || o.dateTo) && !ir.dateApplied) ir.meta.notes.push('Date range not applied: this page does not show message dates (only Claude and ChatGPT chats can be filtered by date).');
    if (!ir.rangeApplied && o.range && o.range !== 'all') {
      const r = CE.sliceRange(ir.messages, o);
      if (r.note) ir.meta.notes.push(r.note);
      ir.messages = r.list;
      CE.pruneAssets(ir);
    }
    ir.messages.forEach((m) => {
      if (o.hideTools && m.role === 'assistant' && ir.source !== 'api') {
        m.blocks = m.blocks.filter((b) => !(b.type === 'p' && b.runs.length === 1 && b.runs[0].text.length < 90 && TOOL_LINE.test(b.runs[0].text.trim())));
      }
      const max = parseInt(o.pastedMax, 10) || 0;
      if (max > 0) {
        m.blocks.forEach((b) => {
          if (b.type !== 'pasted') return;
          const lines = b.text.split('\n');
          if (lines.length > max) b.text = lines.slice(0, max).join('\n') + `\n... (${lines.length - max} more lines omitted)`;
        });
      }
    });
    return ir;
  };
})();
