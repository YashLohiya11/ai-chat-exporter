/* Requests: the site you are on is called from the page itself; other hosts go through the background script. */
const { ok, summary, page, load } = require('./helper');

page('https://claude.ai/chat/37e92f2a-3338-45f4-85d6-af8e78587dd1');
const bgCalls = [], pageCalls = [];
global.browser = { runtime: { sendMessage: async (m) => { bgCalls.push(m.url); return { ok: false, status: 403 }; } }, storage: { local: { get: async () => ({}), set: async () => {} } } };
global.fetch = async (url) => { pageCalls.push(String(url)); return { ok: true, status: 200, headers: { get: (k) => (/content-type/i.test(k) ? 'application/json' : '') }, arrayBuffer: async () => new TextEncoder().encode('{"ok":1}').buffer }; };
const CE = load(['extractors', 'render', 'shared', 'claude_api', 'chatgpt_api', 'content']);

(async () => {
  const r = await CE.h.bgFetch('https://claude.ai/api/organizations', {});
  ok(pageCalls.length === 1 && bgCalls.length === 0 && new TextDecoder().decode(r.bytes) === '{"ok":1}', 'a request to the site you are on is made from the page itself (this is what fixed Claude)');
  const e = await CE.h.bgFetch('https://lh3.googleusercontent.com/x=s0', {}).catch((x) => x.message);
  ok(bgCalls.length === 1 && /403/.test(e), 'a request to another host goes through the background script, and the failure reason is kept: ' + e);
  global.fetch = async () => ({ ok: false, status: 403, headers: { get: () => '' }, arrayBuffer: async () => new ArrayBuffer(0) });
  const err = await CE.claudeCollect(() => {}).catch((x) => x.message);
  ok(/403/.test(err), 'when the data read fails, the reason is reported (it appears in the export\'s WARNING line): ' + err);
  summary();
})();
