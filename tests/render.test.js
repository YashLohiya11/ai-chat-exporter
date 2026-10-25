/* Builds HTML / Markdown / DOCX / ZIP from a sample conversation and re-opens the results to check them. */
const { ok, eq, summary, page, load, PNG, readZip, wellFormedXml } = require('./helper');

(async () => {
  page('https://claude.ai/chat/x');
  const CE = load(['extractors', 'render']);
  const R = CE.render;
  R.imageToPng = async () => ({ bytes: new Uint8Array(PNG), w: 300, h: 200 }); // canvas conversion only exists in a real browser

  const big = Buffer.alloc(5 * 1024 * 1024, 7);
  const ir = {
    meta: { platform: 'Claude', title: 'Test chat வணக்கம்', url: 'https://claude.ai/chat/x', exportedAt: '20/10/2026', notes: ['Date range 2026-10-01 to today: 2 of 2 messages.'], warning: 'WARNING: test banner' },
    assets: [
      { kind: 'image', origin: 'user', name: 'message-001_image-1.png', mime: 'image/png', blob: new Blob([PNG]), dataUrl: 'data:image/png;base64,' + PNG.toString('base64'), status: 'ok' },
      { kind: 'file', origin: 'user', name: 'notes.txt', mime: 'text/plain', blob: new Blob(['hello\nworld']), text: 'hello\nworld', status: 'ok' },
      { kind: 'file', origin: 'user', name: 'report.pdf', status: 'missing', reason: "Claude doesn't provide the original file" },
      { kind: 'file', origin: 'assistant', name: 'deck.pptx', status: 'missing', reason: 'download failed' },
      { kind: 'file', origin: 'user', name: 'big.bin', mime: '', blob: new Blob([big]), status: 'ok' },
    ],
    messages: [
      { role: 'user', attachments: [0, 1, 2, 4], blocks: [{ type: 'pasted', text: 'line 1\nline 2' }, { type: 'p', runs: [{ text: 'Please read these & <summarise>' }] }] },
      { role: 'assistant', attachments: [3], blocks: [
        { type: 'h', level: 2, runs: [{ text: 'Summary' }] },
        { type: 'p', runs: [{ text: 'Hello ' }, { text: 'bold', b: true }, { text: ' and ' }, { text: 'code', code: true }, { text: ' link', href: 'https://x.com' }] },
        { type: 'li', ordered: false, level: 0, runs: [{ text: 'item one' }] }, { type: 'li', ordered: true, index: 1, level: 1, runs: [{ text: 'nested' }] },
        { type: 'code', lang: 'py', text: 'print("hi")\nfor i in range(3):\n    pass' },
        { type: 'table', header: true, rows: [['A', 'B'], ['1', '2']] },
        { type: 'img', asset: 0, alt: '' },
        { type: 'p', quote: true, runs: [{ text: 'quoted' }] }, { type: 'hr' }] },
    ],
  };

  /* HTML (this is what becomes the PDF) */
  const html = R.toHTML(ir);
  ok(html.includes('[UPLOAD report.pdf]') && !html.includes('[UPLOAD notes.txt]'), 'HTML: a missing file you uploaded shows [UPLOAD name]; saved files do not');
  ok(html.includes('Pasted:') && html.includes('line 1'), 'HTML: pasted text shown under "Pasted:"');
  ok(html.includes('&lt;summarise&gt;') && !html.includes('<summarise>'), 'HTML: your text is escaped');
  ok(html.includes('WARNING: test banner') && html.includes('Date range 2026-10-01'), 'HTML: warning banner and notes shown');
  ok(html.includes('deck.pptx') && html.includes('(file not available)'), 'HTML: a missing file from the AI is marked unavailable, not [UPLOAD]');
  ok(!html.includes('[UPLOAD deck.pptx]'), 'HTML: [UPLOAD] is only used for files you uploaded');

  /* Markdown */
  const md = R.toMarkdown(ir, { zipPaths: true });
  ok(md.includes('**[UPLOAD report.pdf]**') && md.includes('**Pasted:**') && md.includes('files/notes.txt'), 'Markdown: UPLOAD marker, Pasted block, and ZIP file paths');
  ok(md.includes('WARNING: test banner'), 'Markdown: warning banner');

  /* DOCX */
  const docx = Buffer.from(await (await R.toDocx(ir)).arrayBuffer());
  let z = readZip(docx);
  ok(z.valid, 'DOCX: opens as a valid ZIP with correct checksums' + (z.valid ? '' : ' ' + z.problems.join('; ')));
  ok(['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/_rels/document.xml.rels', 'word/media/image1.png'].every((n) => z.entries.has(n)), 'DOCX: has every required part, including the embedded image');
  const docXml = z.entries.get('word/document.xml').toString('utf8');
  ok(wellFormedXml(docXml), 'DOCX: document.xml is well-formed XML (Word will open it)');
  ok(docXml.includes('[UPLOAD report.pdf]') && docXml.includes('வணக்கம்') && docXml.includes('WARNING: test banner'), 'DOCX: UPLOAD marker, Tamil text and warning present');

  /* ZIP */
  const zipBuf = Buffer.from(await (await R.toZip(ir)).arrayBuffer());
  z = readZip(zipBuf);
  ok(z.valid, 'ZIP: valid, all checksums correct' + (z.valid ? '' : ' ' + z.problems.join('; ')));
  const names = [...z.entries.keys()];
  ok(['chat.docx', 'chat.md', 'README.txt', 'MISSING_FILES.txt', 'files/message-001_image-1.png', 'files/notes.txt', 'files/big.bin'].every((n) => names.includes(n)), 'ZIP: chat.docx, chat.md, README, MISSING_FILES and every saved file');
  ok(!names.includes('files/report.pdf') && !names.includes('files/deck.pptx'), 'ZIP: files that could not be saved are not faked');
  ok(z.entries.get('files/big.bin').equals(big), 'ZIP: a 5 MB file round-trips byte for byte');
  const inner = readZip(z.entries.get('chat.docx'));
  ok(inner.valid && wellFormedXml(inner.entries.get('word/document.xml').toString('utf8')), 'ZIP: the Word chat inside it is valid too');
  const missing = z.entries.get('MISSING_FILES.txt').toString('utf8');
  ok(/report\.pdf.*uploaded by the user/.test(missing) && /deck\.pptx.*produced by the AI/.test(missing), 'ZIP: MISSING_FILES.txt says who each missing file belongs to');

  /* the writer itself */
  const t = R.makeZip([{ name: 'a.txt', data: 'héllo' }, { name: 'dir/b.bin', data: new Uint8Array([1, 2, 3]) }]);
  const tz = readZip(Buffer.from(await t.arrayBuffer()));
  ok(tz.valid && tz.entries.get('a.txt').toString('utf8') === 'héllo' && tz.entries.get('dir/b.bin').equals(Buffer.from([1, 2, 3])), 'ZIP writer: unicode names/content and binary data');

  summary();
})();
