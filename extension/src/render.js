/* Turns the neutral conversation object ("ir") into HTML / Markdown / DOCX / ZIP.
 *
 * ir = {
 *   meta: { platform, title, url, exportedAt },
 *   messages: [ { role: 'user'|'assistant', blocks: [...], attachments: [assetIndex, ...] } ],
 *   assets:   [ { name, kind: 'image'|'file', mime, blob, dataUrl, text, status: 'ok'|'missing' } ]
 * }
 */
(() => {
  const CE = (window.__CE = window.__CE || {});
  const R = (CE.render = {});

  R.attLabel = (role) => (role === 'user' ? 'Attachments in this message' : 'Files in this message');
  R.who = (ir, role) => (role === 'user' ? 'User' : `${ir.meta.platform} (AI)`);
  const okAsset = (a) => a && a.status === 'ok' && a.blob;
  const wantCaption = (a, zip) => !!a && (zip || !/^message-\d+_image-\d+/.test(a.name));

  /* ================================================================ */
  /* HTML  (used for PDF)                                              */
  /* ================================================================ */
  const h = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const runsHTML = (runs) => runs.map((r) => {
    let t = h(r.text).replace(/\n/g, '<br>');
    if (r.code) t = `<code>${t}</code>`;
    if (r.b) t = `<strong>${t}</strong>`;
    if (r.i) t = `<em>${t}</em>`;
    if (r.href) t = `<a href="${h(r.href)}">${t}</a>`;
    return t;
  }).join('');

  function assetHTML(ir, idx, caption) {
    const a = ir.assets[idx];
    if (!a) return '';
    if (!okAsset(a) && a.origin === 'user') return `<div class="file missing"><b>[UPLOAD ${h(a.name)}]</b></div>`;
    if (a.kind === 'image') {
      if (okAsset(a) && a.dataUrl) {
        return `<figure><img src="${a.dataUrl}" alt="${h(a.name)}">${caption ? `<figcaption>${h(a.name)}</figcaption>` : ''}</figure>`;
      }
      return `<div class="file missing">Image: <b>${h(a.name)}</b> (could not be saved)</div>`;
    }
    let out = `<div class="file${okAsset(a) ? '' : ' missing'}">Attachment: <b>${h(a.name)}</b>${okAsset(a) ? '' : ' (file not available)'}</div>`;
    if (a.text) out += `<pre class="ft"><code>${h(a.text)}</code></pre>`;
    return out;
  }

  function blocksHTML(ir, blocks) {
    return blocks.map((b) => {
      switch (b.type) {
        case 'p': return `<p${b.quote ? ' class="q"' : ''}>${runsHTML(b.runs)}</p>`;
        case 'h': return `<h${Math.min(b.level + 2, 6)}>${runsHTML(b.runs)}</h${Math.min(b.level + 2, 6)}>`;
        case 'code': return `<pre><code>${h(b.text)}</code></pre>`;
        case 'li': return `<div class="li" style="margin-left:${b.level * 1.6}em"><span class="mk">${b.ordered ? b.index + '.' : '&bull;'}</span><span>${runsHTML(b.runs)}</span></div>`;
        case 'table': return `<table>${b.rows.map((r, i) => `<tr>${r.map((c) => `<${b.header && i === 0 ? 'th' : 'td'}>${h(c)}</${b.header && i === 0 ? 'th' : 'td'}>`).join('')}</tr>`).join('')}</table>`;
        case 'hr': return '<hr>';
        case 'pasted': return `<div class="pasted"><div class="lbl">Pasted:</div><pre>${h(b.text)}</pre></div>`;
        case 'img': return assetHTML(ir, b.asset, wantCaption(ir.assets[b.asset], false));
        default: return '';
      }
    }).join('\n');
  }

  R.toHTML = (ir) => {
    const m = ir.meta;
    const css = `
      @page { size: A4; margin: 16mm 14mm; }
      * { box-sizing: border-box; }
      body { font: 11pt/1.55 system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", "Noto Sans Tamil", sans-serif; color: #1c1c1c; margin: 0; padding: 0 4px; }
      h1.title { font-size: 20pt; margin: 0 0 4px; }
      .meta { color: #666; font-size: 9.5pt; margin-bottom: 18px; border-bottom: 2px solid #1c1c1c; padding-bottom: 10px; }
      .msg { margin: 0 0 16px; padding: 0 0 12px; border-bottom: 1px solid #ddd; }
      .who { font-weight: 700; font-size: 10.5pt; margin-bottom: 6px; padding: 2px 8px; display: inline-block; border-radius: 3px; }
      .user .who { background: #e3edf7; color: #17406b; }
      .assistant .who { background: #f1e8dc; color: #6b3d0f; }
      p { margin: 0 0 8px; overflow-wrap: anywhere; }
      p.q { border-left: 3px solid #bbb; padding-left: 10px; color: #444; }
      h3,h4,h5,h6 { margin: 12px 0 6px; }
      pre { background: #f4f4f4; border: 1px solid #e0e0e0; border-radius: 4px; padding: 8px 10px; white-space: pre-wrap; overflow-wrap: anywhere; font: 9pt/1.4 ui-monospace, Consolas, Menlo, monospace; margin: 6px 0 10px; }
      code { font-family: ui-monospace, Consolas, Menlo, monospace; font-size: 0.92em; background: #f0f0f0; padding: 0 3px; border-radius: 3px; }
      pre code { background: none; padding: 0; font-size: inherit; }
      .li { display: flex; gap: 6px; margin: 0 0 4px; } .mk { min-width: 1.4em; text-align: right; }
      table { border-collapse: collapse; margin: 6px 0 10px; font-size: 10pt; }
      th, td { border: 1px solid #bbb; padding: 4px 8px; text-align: left; vertical-align: top; } th { background: #eee; }
      figure { margin: 8px 0; } img { max-width: 100%; max-height: 230mm; height: auto; border: 1px solid #ddd; }
      figcaption { font-size: 9pt; color: #666; margin-top: 2px; }
      .file { background: #fafafa; border: 1px dashed #aaa; padding: 5px 9px; margin: 6px 0; font-size: 10pt; border-radius: 4px; }
      .file.missing { color: #8a1c1c; border-color: #d99; }
      .pasted { border-left: 3px solid #999; margin: 8px 0 10px; padding-left: 8px; } .pasted .lbl { font-weight: 700; font-size: 10pt; color: #444; }
      .ft { max-height: none; } hr { border: 0; border-top: 1px solid #ccc; margin: 10px 0; }
      a { color: #0b5cad; }`;
    const body = ir.messages.map((msg, i) => {
      const atts = msg.attachments.map((ai) => assetHTML(ir, ai, true)).join('\n');
      return `<section class="msg ${msg.role}"><div class="who">${i + 1}. ${h(R.who(ir, msg.role))}</div>${atts}\n${blocksHTML(ir, msg.blocks)}</section>`;
    }).join('\n');
    return `<!doctype html><html><head><meta charset="utf-8"><title>${h(m.title)}</title><style>${css}</style></head><body>
      <h1 class="title">${h(m.title)}</h1>
      <div class="meta">${h(m.platform)} conversation &middot; exported ${h(m.exportedAt)} &middot; ${ir.messages.length} messages<br>${h(m.url)}</div>
      ${(m.notes || []).map((n) => `<div class="meta" style="margin-top:-12px">${h(n)}</div>`).join('')}
      ${m.warning ? `<div class="file missing"><b>${h(m.warning)}</b></div>` : ''}
      ${body}</body></html>`;
  };

  /* ================================================================ */
  /* Markdown                                                          */
  /* ================================================================ */
  const mdRuns = (runs) => runs.map((r) => {
    let t = r.text;
    if (r.code) t = '`' + t.replace(/`/g, "'") + '`';
    else {
      if (r.b) t = `**${t}**`;
      if (r.i) t = `*${t}*`;
    }
    if (r.href) t = `[${t}](${r.href})`;
    return t;
  }).join('');

  R.toMarkdown = (ir, opts = {}) => {
    const ref = (a) => (opts.zipPaths ? `files/${a.name}` : a.name);
    const attMd = (a, caption) => {
      if (!okAsset(a) && a.origin === 'user') return `**[UPLOAD ${a.name}]**`;
      if (a.kind === 'image') return okAsset(a) ? `![${a.name}](${ref(a)})${caption ? `\n*Attached image: ${a.name}*` : ''}` : `*Image ${a.name} could not be saved*`;
      let s = `- **Attached file:** \`${a.name}\`` + (okAsset(a) ? (opts.zipPaths ? ` (saved as \`${ref(a)}\`)` : '') : ' (not available)');
      if (a.text) s += `\n\n\`\`\`\n${a.text}\n\`\`\``;
      return s;
    };
    const lines = [`# ${ir.meta.title}`, '', `*${ir.meta.platform} conversation, exported ${ir.meta.exportedAt}*`, `*Source: ${ir.meta.url}*`, '', ...(ir.meta.notes || []).map((n) => `*${n}*`), ...(ir.meta.warning ? [`> **${ir.meta.warning}**`, ''] : [])];
    ir.messages.forEach((m, i) => {
      lines.push('---', '', `## ${i + 1}. ${R.who(ir, m.role)}`, '');
      if (m.attachments.length) {
        lines.push(`**${R.attLabel(m.role)}:**`, '');
        m.attachments.forEach((ai) => lines.push(attMd(ir.assets[ai], true), ''));
      }
      m.blocks.forEach((b) => {
        switch (b.type) {
          case 'p': lines.push((b.quote ? '> ' : '') + mdRuns(b.runs), ''); break;
          case 'h': lines.push('#'.repeat(Math.min(b.level + 2, 6)) + ' ' + mdRuns(b.runs), ''); break;
          case 'code': lines.push('```' + (b.lang || ''), b.text, '```', ''); break;
          case 'li': lines.push('  '.repeat(b.level) + (b.ordered ? `${b.index}. ` : '- ') + mdRuns(b.runs)); break;
          case 'table': {
            const [head, ...rest] = b.rows;
            const row = (r) => '| ' + r.map((c) => c.replace(/\|/g, '\\|')).join(' | ') + ' |';
            lines.push('', row(head), '| ' + head.map(() => '---').join(' | ') + ' |', ...rest.map(row), '');
            break;
          }
          case 'hr': lines.push('---', ''); break;
          case 'pasted': { const f = b.text.includes('```') ? '~~~~' : '```'; lines.push('**Pasted:**', '', f, b.text, f, ''); break; }
          case 'img': {
            const a = ir.assets[b.asset];
            lines.push(a ? attMd(a, false) : '', '');
            break;
          }
        }
      });
      lines.push('');
    });
    return lines.join('\n');
  };


  /* ================================================================ */
  /* Minimal ZIP writer (stored, no compression). Fully synchronous    */
  /* apart from reading file bytes, so it cannot stall.                */
  /* ================================================================ */
  const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const U8 = (v) => (typeof v === 'string' ? new TextEncoder().encode(v) : v);

  /* entries: [{ name, data: string | Uint8Array }]  ->  Blob */
  R.makeZip = (entries, mime = 'application/zip') => {
    const enc = new TextEncoder();
    const parts = [], central = [];
    let offset = 0;
    const d = new Date();
    const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (const e of entries) {
      const name = enc.encode(e.name), data = U8(e.data), crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true); lh.setUint32(14, crc, true);
      lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), name, data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
      ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true); ch.setUint32(16, crc, true);
      ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true);
      ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + data.length;
    }
    let csize = 0;
    central.forEach((p) => { csize += p.length; });
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
    end.setUint32(12, csize, true); end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: mime });
  };

  /* ================================================================ */
  /* DOCX (hand-built OOXML so any language / Unicode works)           */
  /* ================================================================ */
  const x = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

  const rpr = (st) => {
    let s = '';
    if (st.code) s += '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas" w:eastAsia="Consolas"/>';
    if (st.b) s += '<w:b/>';
    if (st.i) s += '<w:i/>';
    if (st.color || st.href) s += `<w:color w:val="${st.href ? '0563C1' : st.color}"/>`;
    if (st.size) s += `<w:sz w:val="${st.size}"/><w:szCs w:val="${st.size}"/>`;
    if (st.href) s += '<w:u w:val="single"/>';
    if (st.code && !st.noShade) s += '<w:shd w:val="clear" w:color="auto" w:fill="EFEFEF"/>';
    return s ? `<w:rPr>${s}</w:rPr>` : '';
  };
  const run = (text, st = {}) => String(text).split('\n').map((part, i) =>
    (i ? `<w:r>${rpr(st)}<w:br/></w:r>` : '') + `<w:r>${rpr(st)}<w:t xml:space="preserve">${x(part)}</w:t></w:r>`).join('');
  const runsX = (runs, base = {}) => runs.map((r) => run(r.text, { ...base, b: base.b || r.b, i: r.i, code: r.code, href: r.href })).join('');
  const para = (inner, ppr = '') => `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}${inner}</w:p>`;

  R.imageToPng = async (a) => {
    const url = URL.createObjectURL(a.blob);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      let w = img.naturalWidth, hgt = img.naturalHeight;
      if (!w || !hgt) throw new Error('no size');
      const sc = Math.min(1, 1800 / Math.max(w, hgt));
      w = Math.round(w * sc); hgt = Math.round(hgt * sc);
      const c = document.createElement('canvas');
      c.width = w; c.height = hgt;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, hgt); ctx.drawImage(img, 0, 0, w, hgt);
      const b = await new Promise((r) => c.toBlob(r, 'image/png'));
      return { bytes: new Uint8Array(await b.arrayBuffer()), w, h: hgt };
    } finally { URL.revokeObjectURL(url); }
  };

  R.toDocx = async (ir, opts = {}) => {
    const media = new Map(); // asset idx -> {rid,file,bytes,w,h}
    let docPrId = 1;

    async function imageParagraph(idx) {
      const a = ir.assets[idx];
      if (!okAsset(a)) return null;
      let m = media.get(idx);
      if (!m) {
        try {
          const p = await R.imageToPng(a);
          m = { ...p, rid: `rIdImg${media.size + 1}`, file: `image${media.size + 1}.png` };
          media.set(idx, m);
        } catch (e) { return null; }
      }
      let cx = m.w * 9525, cy = m.h * 9525;
      const sc = Math.min(1, 5852160 / cx, 7680960 / cy);
      cx = Math.round(cx * sc); cy = Math.round(cy * sc);
      const id = docPrId++;
      return para(`<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Picture ${id}" descr="${x(a.name)}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="${x(a.name)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${m.rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`,
        '<w:keepNext/><w:spacing w:before="80" w:after="40"/>');
    }

    const codeLines = (text, maxLines) => {
      let lines = text.split('\n');
      let note = '';
      if (maxLines && lines.length > maxLines) { note = `... (${lines.length - maxLines} more lines in the saved file)`; lines = lines.slice(0, maxLines); }
      if (note) lines.push(note);
      return lines.map((l) => para(run(l || ' ', { code: true, size: 18, noShade: true }), '<w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/>')).join('')
        + para('', '<w:spacing w:before="0" w:after="60"/>');
    };

    async function assetX(idx, caption) {
      const a = ir.assets[idx];
      if (!a) return '';
      const path = opts.zipPaths ? `  (saved as files/${a.name})` : '';
      if (!okAsset(a) && a.origin === 'user') return para(run(`[UPLOAD ${a.name}]`, { b: true, color: 'C00000' }), '<w:spacing w:before="60" w:after="60"/>');
      if (a.kind === 'image') {
        const p = okAsset(a) ? await imageParagraph(idx) : null;
        if (p) return p + (caption ? para(run(`${a.origin === 'assistant' ? 'Image' : 'Attached image'}: ${a.name}${path}`, { i: true, size: 18, color: '666666' }), '<w:spacing w:before="0" w:after="120"/>') : '');
        return para(run(`[Image ${a.name} could not be saved]`, { i: true, color: '8A1C1C' }));
      }
      let out = para(run('Attached file: ', { b: true, size: 20 }) + run(a.name, { code: true, size: 20 }) + run(okAsset(a) ? path : '  (file not available)', { size: 18, color: okAsset(a) ? '666666' : '8A1C1C' }),
        '<w:keepNext/><w:spacing w:before="60" w:after="60"/>');
      if (a.text) out += codeLines(a.text, 400);
      return out;
    }

    async function blockX(b) {
      switch (b.type) {
        case 'p': return para(runsX(b.runs), (b.quote ? '<w:pBdr><w:left w:val="single" w:sz="12" w:space="8" w:color="AAAAAA"/></w:pBdr>' : '') + `<w:spacing w:before="0" w:after="120"/>${b.quote ? '<w:ind w:left="300"/>' : ''}`);
        case 'h': { const sz = { 1: 32, 2: 28, 3: 26 }[b.level] || 24; return para(runsX(b.runs, { b: true, size: sz }), '<w:keepNext/><w:spacing w:before="200" w:after="80"/>'); }
        case 'code': return codeLines(b.text);
        case 'li': return para(run(b.ordered ? `${b.index}. ` : '\u2022 ') + runsX(b.runs), `<w:spacing w:before="0" w:after="40"/><w:ind w:left="${(b.level + 1) * 400}" w:hanging="300"/>`);
        case 'hr': return para('', '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="BBBBBB"/></w:pBdr>');
        case 'pasted': return para(run('Pasted:', { b: true, size: 18, color: '444444' }), '<w:keepNext/><w:spacing w:before="60" w:after="40"/>') + codeLines(b.text);
        case 'img': return assetX(b.asset, wantCaption(ir.assets[b.asset], opts.zipPaths));
        case 'table': {
          const cols = Math.max(...b.rows.map((r) => r.length));
          const w = Math.floor(9000 / cols);
          const bd = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="999999"/>`).join('');
          const rows = b.rows.map((r, ri) => `<w:tr>${Array.from({ length: cols }, (_, ci) =>
            `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${b.header && ri === 0 ? '<w:shd w:val="clear" w:color="auto" w:fill="E8E8E8"/>' : ''}</w:tcPr>${para(run(r[ci] || '', { size: 20, b: b.header && ri === 0 }), '<w:spacing w:before="20" w:after="20"/>')}</w:tc>`).join('')}</w:tr>`).join('');
          return `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>${bd}</w:tblBorders></w:tblPr><w:tblGrid>${Array.from({ length: cols }, () => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${rows}</w:tbl>${para('', '<w:spacing w:before="0" w:after="80"/>')}`;
        }
        default: return '';
      }
    }

    const body = [];
    body.push(para(run(ir.meta.title, { b: true, size: 40 }), '<w:spacing w:before="0" w:after="60"/>'));
    body.push(para(run(`${ir.meta.platform} conversation \u00B7 exported ${ir.meta.exportedAt} \u00B7 ${ir.messages.length} messages`, { size: 18, color: '666666' }), '<w:spacing w:before="0" w:after="20"/>'));
    body.push(para(run(ir.meta.url, { size: 16, color: '888888' }), '<w:pBdr><w:bottom w:val="single" w:sz="12" w:space="6" w:color="1C1C1C"/></w:pBdr><w:spacing w:before="0" w:after="200"/>'));

    (ir.meta.notes || []).forEach((n) => body.push(para(run(n, { size: 18, color: '666666' }), '<w:spacing w:before="0" w:after="60"/>')));
    if (ir.meta.warning) body.push(para(run(ir.meta.warning, { b: true, size: 18, color: 'C00000' }), '<w:spacing w:before="0" w:after="160"/>'));
    for (let i = 0; i < ir.messages.length; i++) {
      const m = ir.messages[i];
      const color = m.role === 'user' ? '17406B' : '6B3D0F';
      const fill = m.role === 'user' ? 'E3EDF7' : 'F1E8DC';
      body.push(para(run(`${i + 1}. ${R.who(ir, m.role)}`, { b: true, size: 22, color }),
        `<w:keepNext/><w:shd w:val="clear" w:color="auto" w:fill="${fill}"/><w:spacing w:before="280" w:after="100"/>`));
      if (m.attachments.length) {
        body.push(para(run(R.attLabel(m.role) + ':', { b: true, size: 18, color: '444444' }), '<w:keepNext/><w:spacing w:before="0" w:after="40"/>'));
        for (const ai of m.attachments) body.push(await assetX(ai, true));
      }
      for (const b of m.blocks) body.push(await blockX(b));
    }

    const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
    const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    const rels = [...media.values()].map((m) => `<Relationship Id="${m.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.file}"/>`).join('');

    const entries = [
      { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>' },
      { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
      { name: 'word/document.xml', data: docXml },
      { name: 'word/_rels/document.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>` },
      ...[...media.values()].map((m) => ({ name: `word/media/${m.file}`, data: m.bytes })),
    ];
    const blob = R.makeZip(entries, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    return opts.asBytes ? new Uint8Array(await blob.arrayBuffer()) : blob;
  };

  /* ================================================================ */
  /* ZIP                                                               */
  /* ================================================================ */
  R.toZip = async (ir) => {
    const entries = [];
    entries.push({ name: 'chat.docx', data: await R.toDocx(ir, { zipPaths: true, asBytes: true }) });
    entries.push({ name: 'chat.md', data: R.toMarkdown(ir, { zipPaths: true }) });
    const missing = [];
    for (const a of ir.assets) {
      if (okAsset(a)) entries.push({ name: `files/${a.name}`, data: new Uint8Array(await a.blob.arrayBuffer()) });
      else missing.push(a);
    }
    const withFiles = ir.assets.filter(okAsset).length;
    const msgNo = (a) => ir.messages.findIndex((m) => m.attachments.some((ai) => ir.assets[ai] === a) || m.blocks.some((b) => b.type === 'img' && ir.assets[b.asset] === a)) + 1;
    entries.push({
      name: 'README.txt',
      data: `${ir.meta.platform} conversation: ${ir.meta.title}
Exported ${ir.meta.exportedAt} from ${ir.meta.url}

chat.docx / chat.md  - the full conversation in order. Each turn is labelled "User" or "${ir.meta.platform} (AI)".
                       Every message that had attachments lists their exact file names.
files/               - ${withFiles} attachment(s) saved under the same names used in the chat.
${missing.length ? 'MISSING_FILES.txt     - attachments that could not be saved automatically.\n' : ''}`,
    });
    if (missing.length) {
      entries.push({
        name: 'MISSING_FILES.txt',
        data: 'Attachments that could not be saved automatically:\n\n' +
          missing.map((a) => `- ${a.name}  (message ${msgNo(a) || '?'})  ${a.origin === 'user' ? '-> uploaded by the user: add it yourself, marked [UPLOAD ...] in the chat' : '-> produced by the AI'}`).join('\n') + '\n',
      });
    }
    return R.makeZip(entries, 'application/zip');
  };
})();
