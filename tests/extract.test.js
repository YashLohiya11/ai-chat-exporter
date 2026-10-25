const { ok, eq, summary, page, load } = require('./helper');

const text = (blocks) => blocks.map((b) => (b.runs ? b.runs.map((r) => r.text).join('') : b.text || '')).join(' | ');
const fakeSize = (img, w, h) => { Object.defineProperty(img, 'naturalWidth', { value: w }); Object.defineProperty(img, 'naturalHeight', { value: h }); };

(async () => {
  /* ---------- ChatGPT, classic markup (<article>) ---------- */
  page('https://chatgpt.com/c/6ad0f884-d4a4-83ec-9f44-7b5c44ee5460', `<body>
    <article data-testid="conversation-turn-1"><div data-message-author-role="user"><div class="whitespace-pre-wrap">line one
line two</div></div><div><span>report.pdf</span></div></article>
    <article data-testid="conversation-turn-2"><h6 class="sr-only">ChatGPT said:</h6><div data-message-author-role="assistant"><div class="markdown">
      <h2>Title</h2><p>Hi <strong>there</strong>, <code>x=1</code> and <span class="katex"><span class="katex-mathml"><annotation encoding="application/x-tex">E=mc^2</annotation></span><span class="katex-html" aria-hidden="true">E=mc2</span></span></p>
      <ul><li>one<ul><li>nested</li></ul></li><li><p>two</p></li></ul>
      <pre><div>python <button>Copy</button></div><code class="language-python">print(1)
print(2)</code></pre>
      <table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table></div></div></article></body>`);
  let CE = load(['extractors']);
  let msgs = CE.getRawMessages();
  eq(msgs.map((m) => m.role), ['user', 'assistant'], 'ChatGPT classic: roles in order');
  eq(CE.domToBlocks(msgs[0].bodies[0], { pre: true })[0].runs[0].text, 'line one\nline two', 'ChatGPT: line breaks in your own message are kept');
  eq(CE.attachmentsFor(msgs[0]).map((a) => a.name), ['report.pdf'], 'ChatGPT: attached file name detected');
  const b = CE.domToBlocks(msgs[1].bodies[0]);
  eq(b.map((x) => x.type), ['h', 'p', 'li', 'li', 'li', 'code', 'table'], 'ChatGPT: heading, paragraph, 3 list items, code, table');
  ok(b[1].runs.some((r) => r.b && r.text === 'there') && b[1].runs.some((r) => r.code && r.text === 'E=mc^2'), 'ChatGPT: bold and LaTeX math (from the annotation) read correctly');
  eq([b[2].level, b[3].level, b[4].level], [0, 1, 0], 'ChatGPT: nested list levels');
  ok(b[5].lang === 'python' && b[5].text === 'print(1)\nprint(2)' && !/Copy/.test(b[5].text), 'ChatGPT: code block text and language, without the Copy button');
  eq(b[6].rows, [['A', 'B'], ['1', '2']], 'ChatGPT: table rows');

  /* ---------- ChatGPT, newer markup (<section data-turn>) with an image-only prompt ---------- */
  page('https://chatgpt.com/c/6ad0f884-d4a4-83ec-9f44-7b5c44ee5460', `<body><section data-testid="conversation-turn-1" data-turn="user"><div><img id="up" src="https://chatgpt.com/backend-api/estuary/content?id=file-IMG1" width="90" height="90"></div></section>
    <section data-testid="conversation-turn-2" data-turn="assistant"><div data-message-author-role="assistant"><div class="markdown"><p>172.180.120.10 in binary form:</p></div></div></section>
    <section data-testid="conversation-turn-3" data-turn="user"><div data-message-author-role="user"><div class="whitespace-pre-wrap">Which protocol?</div></div></section></body>`);
  fakeSize(document.getElementById('up'), 90, 90);
  CE = load(['extractors']);
  msgs = CE.getRawMessages();
  eq(msgs.map((m) => m.role), ['user', 'assistant', 'user'], 'ChatGPT new markup: all 3 turns found (0 before the fix)');
  eq(CE.attachmentsFor(msgs[0]).map((a) => a.kind), ['image'], 'ChatGPT new markup: image-only prompt still yields its image');
  const seen = [];
  await CE.scanMessages(async (m) => { seen.push(m.role); }, () => {});
  eq(seen, ['user', 'assistant', 'user'], 'ChatGPT new markup: scan visits every turn without crashing on the empty prompt body');

  /* ---------- Claude: file thumbnail, PPTX card, bare "ZIP" card, prose that merely says ZIP ---------- */
  page('https://claude.ai/chat/abc', `<body><main><div data-test-render-count="1"><div>
      <div data-testid="file-thumbnail"><div>script</div><div>PY</div></div>
      <div data-testid="user-message"><p>give me the output ppt</p></div></div></div>
    <div data-test-render-count="2"><div class="font-claude-response"><p>I ran your script and it produced the deck.</p>
      <div class="card"><div>Phase1 presentation</div><div>Presentation · PPTX</div><div>yesterday</div><button aria-label="Download">dl</button></div></div></div>
    <div data-test-render-count="3"><div data-testid="user-message"><p>thanks</p></div></div>
    <div data-test-render-count="4"><div class="font-claude-response"><p>Done. Here is the ZIP you asked for.</p><p>The <span>ZIP</span> contains 3 files, and PDF output works.</p>
      <div class="card"><div>Chat exporter</div><div>ZIP</div><div>16 minutes ago</div><button aria-label="Download">d</button></div></div></div></main></body>`);
  CE = load(['extractors']);
  msgs = CE.getRawMessages();
  eq(msgs.map((m) => m.role), ['user', 'assistant', 'user', 'assistant'], 'Claude: four turns found');
  eq(CE.attachmentsFor(msgs[0]).map((a) => a.name), ['script.py'], 'Claude: attached file name rebuilt from title + type badge');
  CE.skipSet.clear();
  let at = CE.attachmentsFor(msgs[1]);
  eq(at.map((a) => a.name), ['Phase1 presentation.pptx'], 'Claude: "Presentation · PPTX" card detected as a file');
  ok(at[0].control && /ownload/i.test(at[0].control.getAttribute('aria-label')), 'Claude: the card\'s Download button is found');
  eq(text(CE.domToBlocks(msgs[1].bodies[0])), 'I ran your script and it produced the deck.', 'Claude: card text is not duplicated into the message');
  CE.skipSet.clear();
  at = CE.attachmentsFor(msgs[3]);
  eq(at.map((a) => a.name), ['Chat exporter.zip'], 'Claude: bare "ZIP" card detected (time label "16 minutes ago" ignored as a name)');
  eq(CE.domToBlocks(msgs[3].bodies[0]).map((x) => x.runs.map((r) => r.text).join('')),
    ['Done. Here is the ZIP you asked for.', 'The ZIP contains 3 files, and PDF output works.'], 'Claude: sentences that merely mention ZIP/PDF are untouched');
  CE.skipSet.clear();
  const dump = await CE.debugDump();
  ok(/platform=Claude/.test(dump) && /detectedAttachments/.test(dump), 'debug dump works');

  /* ---------- Claude: thumbnail whose first text is the "pdf" badge ---------- */
  page('https://claude.ai/chat/x', `<body><div data-test-render-count="1"><div>
      <div data-testid="file-thumbnail"><div>pdf</div><div class="truncate">Claude - Creating a personal Firefox extension - 2026-10-21.pdf<span class="x"></span></div></div>
      <div data-testid="user-message"><p>hello</p></div></div></div>
    <div data-test-render-count="2"><div class="font-claude-response"><p>ok</p></div></div></body>`);
  CE = load(['extractors']);
  eq(CE.attachmentsFor(CE.getRawMessages()[0]).map((a) => a.name), ['Claude - Creating a personal Firefox extension - 2026-10-21.pdf'], 'Claude: real file name chosen over the "pdf" badge');

  /* ---------- Gemini: generated image outside the text, "JPG" source chips ---------- */
  page('https://gemini.google.com/app/1', `<body><user-query><div class="query-text"><p>make chart</p></div></user-query>
    <model-response><message-content><div class="markdown"><p>Here it is <span class="chip">JPG</span> done <b>PDF</b> ok</p></div></message-content>
    <generated-image><img src="https://lh3.googleusercontent.com/gg/abc=s1024-rj" width="500" height="400"><button aria-label="Download full size image">d</button></generated-image></model-response></body>`);
  fakeSize(document.querySelector('img'), 500, 400);
  CE = load(['extractors']);
  msgs = CE.getRawMessages();
  const gt = text(CE.domToBlocks(msgs[1].bodies[0]));
  ok(!/JPG/.test(gt) && /PDF/.test(gt), 'Gemini: stray "JPG" chip removed, a real bold "PDF" kept');
  const extra = CE.extraImages(msgs[1]);
  ok(extra.length === 1 && extra[0].control, 'Gemini: generated image found outside the text, with its Download button');

  summary();
})();
