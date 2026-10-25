/* Claude: read the whole conversation from claude.ai's own data (mocked server), incl. pasted text, files, dates. */
const { ok, eq, summary, page, load, PNG } = require('./helper');

const CONV = '37e92f2a-3338-45f4-85d6-af8e78587dd1', ORG = 'aaaaaaaa-0000-4000-8000-000000000001';
page(`https://claude.ai/chat/${CONV}`);
document.cookie = `lastActiveOrg=${ORG}`;

const id = (i) => `00000000-0000-4000-8000-0000000000${String(10 + i)}`;
function makeConv(days) {
  const ids = days.map((_, i) => id(i));
  const chat = days.map((d, i) => ({
    uuid: ids[i], index: i, sender: i % 2 ? 'assistant' : 'human', parent_message_uuid: i ? ids[i - 1] : '00000000-0000-4000-8000-000000000000',
    created_at: `${d}T10:00:00Z`,
    content: [{ type: 'text', text: i % 2
      ? `## Answer ${i}\nHere is **bold**, \`code\`, snake_case_name and a [link](https://x.com).\n\n- item one\n  - nested\n1. first\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n\`\`\`py\nprint(${i})\n\`\`\`\n> quoted`
      : `Question ${i}\nline two` }],
    attachments: [], files: [], files_v2: [],
  }));
  return { name: 'Creating a personal Firefox extension', chat_messages: chat, current_leaf_message_uuid: ids[ids.length - 1] };
}

let conversation = makeConv(Array(12).fill('2026-10-21'));
const c = conversation.chat_messages;
c[2].attachments = [{ file_name: 'notes.txt', extracted_content: 'hello\nworld', file_type: 'txt' }, { file_name: 'Report - 2026-10-21.pdf', extracted_content: 'pdf text', file_type: 'pdf' }];
c[2].files_v2 = [{ file_kind: 'image', file_name: 'shot.png', preview_url: '/api/org1/files/f1/preview' }, { file_kind: 'document', file_name: 'Report - 2026-10-21.pdf' }];
c[4].attachments = [{ file_name: 'Claude - doc.docx', extracted_content: 'doc text', file_type: 'docx' }, { file_name: '', extracted_content: 'is it possible for me to make a firefox extension?\nReplacing the zip library.', file_type: 'txt' }];
// narration, then two tool calls, then the final answer (how Claude answers when it uses tools)
c[3].content = [
  { type: 'text', text: 'NARRATION: let me run that for you.' },
  { type: 'tool_use', name: 'bash_tool', input: {} },
  { type: 'tool_use', name: 'present_files', input: { filepaths: ['/mnt/user-data/outputs/chat-exporter.zip'] } },
  { type: 'text', text: 'Final answer after the tools.' },
];
conversation.chat_messages.push({ uuid: 'orphan', index: 99, sender: 'assistant', parent_message_uuid: id(3), content: [{ type: 'text', text: 'ABANDONED BRANCH' }], attachments: [], files: [], files_v2: [] });

const J = (o) => ({ ok: true, status: 200, mime: 'application/json', buf: new TextEncoder().encode(JSON.stringify(o)).buffer });
const respond = (url) => {
  const u = new URL(url);
  if (/chat_conversations/.test(u.pathname)) return J(conversation);
  if (u.pathname === '/api/organizations') return J([{ uuid: ORG }]);
  if (/files\/f1\/preview/.test(u.pathname)) return { ok: true, status: 200, mime: 'image/png', buf: new Uint8Array(PNG).buffer };
  if (/wiggle\/download-file/.test(u.pathname)) return { ok: true, status: 200, mime: 'application/zip', buf: new Uint8Array([80, 75, 3, 4, 1, 2, 3]).buffer };
  return { ok: false, status: 404 };
};
global.fetch = async (url) => { const r = respond(String(url)); return r.ok ? { ok: true, status: 200, headers: { get: (k) => (/content-type/i.test(k) ? r.mime : '') }, arrayBuffer: async () => r.buf } : { ok: false, status: r.status, headers: { get: () => '' }, arrayBuffer: async () => new ArrayBuffer(0) }; };
global.browser = { runtime: { sendMessage: async (m) => respond(m.url) }, storage: { local: { get: async () => ({}), set: async () => {} } } };
const CE = load(['extractors', 'render', 'shared', 'claude_api', 'chatgpt_api', 'content']);
const O = { ...CE.defaultOptions };

(async () => {
  const ir = await CE.claudeCollect(() => {}, O);
  eq(ir.messages.length, 12, 'all 12 messages of the current branch');
  ok(!JSON.stringify(ir).includes('ABANDONED'), 'an abandoned edit/regenerate branch is left out');
  eq(ir.messages.map((m) => m.role[0]).join(''), 'uauauauauaua', 'speakers alternate in the right order');
  eq(ir.meta.title, 'Creating a personal Firefox extension', 'title comes from the conversation');

  const by = (n) => ir.assets.find((a) => a.name === n);
  ok(by('shot.png') && by('shot.png').kind === 'image' && by('shot.png').status === 'ok', 'uploaded image downloaded');
  ok(by('notes.txt').status === 'ok', 'uploaded .txt rebuilt from the text Claude stores');
  const pdf = by('Report - 2026-10-21.pdf');
  ok(pdf.status === 'missing' && pdf.origin === 'user' && /original file/.test(pdf.reason), 'uploaded PDF is flagged [UPLOAD] with a reason (listed once, not twice)');
  ok(ir.assets.filter((a) => /Report/.test(a.name)).length === 1, 'the same PDF listed by two fields is not duplicated');
  ok(by('chat-exporter.zip').status === 'ok' && by('chat-exporter.zip').origin === 'assistant', 'a file Claude presented is downloaded');

  const u5 = ir.messages[4];
  ok(u5.blocks[0].type === 'pasted' && /firefox extension/.test(u5.blocks[0].text), 'pasted text becomes an inline "Pasted:" block, before the typed text');
  ok(!ir.assets.some((a) => a.name === 'attachment'), 'pasted text is not turned into a fake file');
  ok(ir.assets.some((a) => a.name === 'Claude - doc.docx' && a.status === 'missing'), 'the docx next to it keeps its own [UPLOAD] marker');

  const a1 = ir.messages[1].blocks.map((b) => b.type);
  ok(['h', 'p', 'li', 'li', 'li', 'table', 'code', 'p'].every((t) => a1.includes(t)), 'markdown rebuilt: heading, list, table, code, quote');
  ok(ir.messages[1].blocks.find((b) => b.type === 'p' && b.runs.some((r) => r.text.includes('snake_case_name'))).runs.every((r) => !r.i), 'snake_case_name is not turned into italics');
  ok(ir.messages[1].blocks.some((b) => b.type === 'table' && b.rows[1][0] === '1'), 'table rows read');
  ok(ir.messages[3].blocks[0].runs[0].text === 'Ran 2 tool calls', 'tool-call note shown by default');

  /* options */
  let o2 = await CE.claudeCollect(() => {}, { ...O, hideTools: true });
  ok(!JSON.stringify(o2.messages[3].blocks).includes('Ran 2 tool'), 'option: hide tool-call lines');
  o2 = await CE.claudeCollect(() => {}, { ...O, finalOnly: true });
  const kept = JSON.stringify(o2.messages[3].blocks), full = JSON.stringify(ir.messages[3].blocks);
  ok(full.includes('NARRATION') && full.includes('Final answer'), 'by default both the narration and the final answer are exported');
  ok(kept.includes('Final answer after the tools.') && !kept.includes('NARRATION'), 'option: only the final answer after the last tool call (narration hidden)');
  o2 = await CE.claudeCollect(() => {}, { ...O, range: 'last', rangeN: 3 });
  ok(o2.messages.length === 3 && o2.meta.notes[0].includes('last 3 of 12'), 'option: last N messages, with a note');

  /* dates */
  conversation = makeConv(['2026-10-01', '2026-10-01', '2026-10-05', '2026-10-05', '2026-10-09', '2026-10-09']);
  const D = async (o) => { try { return (await CE.claudeCollect(() => {}, { ...O, ...o })).messages.length; } catch (e) { return e.noFallback ? 'noFallback:' + e.message : 'ERR ' + e.message; } };
  eq(await D({}), 6, 'dates: no limit keeps all');
  eq(await D({ dateFrom: '2026-10-05' }), 4, 'dates: from 5 Oct');
  eq(await D({ dateTo: '2026-10-05' }), 4, 'dates: to 5 Oct');
  eq(await D({ dateFrom: '2026-10-05', dateTo: '2026-10-05' }), 2, 'dates: a single day');
  ok(/^noFallback:No messages were sent between 2026-10-02 and 2026-10-04/.test(await D({ dateFrom: '2026-10-02', dateTo: '2026-10-04' })), 'dates: an empty range gives a clear error that does not fall back to a page scan');

  /* debug probe */
  ok(/^API: ok/.test(await CE.apiProbe()), 'debug probe reports the data shape');
  summary();
})().catch((e) => { console.log('FAIL  crashed: ' + e.stack); process.exitCode = 1; });
