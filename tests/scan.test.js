/* Claude hides messages that are scrolled away (virtualized list). The scanner must still return all of them. */
const { ok, summary, page, load } = require('./helper');

function setup(virtual, N, H, VIEW) {
  const dom = page('https://claude.ai/chat/abc', '<body><div id="sc" style="overflow-y:auto"><div id="list"></div></div></body>');
  const sc = document.getElementById('sc'), list = document.getElementById('list');
  const TOTAL = N * H;
  let top = TOTAL - VIEW; // a real chat opens at the bottom
  Object.defineProperty(sc, 'clientHeight', { get: () => VIEW });
  Object.defineProperty(sc, 'scrollHeight', { get: () => TOTAL });
  window.Element.prototype.getBoundingClientRect = function () {
    const w = this.closest && this.closest('[data-test-render-count]');
    if (!w) return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 };
    const i = +w.getAttribute('data-test-render-count');
    return { top: i * H - top, bottom: i * H - top + H, left: 0, right: 0, width: 0, height: H };
  };
  const html = (i) => (i % 2 === 0
    ? `<div data-test-render-count="${i}"><div data-testid="user-message"><p>User question number ${i}</p></div></div>`
    : `<div data-test-render-count="${i}"><div class="font-claude-response"><p>Assistant answer number ${i}</p></div></div>`);
  function render() {
    const lo = virtual ? Math.max(0, Math.floor((top - 300) / H)) : 0;
    const hi = virtual ? Math.min(N - 1, Math.floor((top + VIEW + 300) / H)) : N - 1;
    let s = '';
    for (let i = lo; i <= hi; i++) s += html(i);
    list.innerHTML = s;
  }
  Object.defineProperty(sc, 'scrollTop', { get: () => top, set: (v) => { top = Math.max(0, Math.min(TOTAL - VIEW, v)); render(); } });
  render();
  return load(['extractors']);
}

(async () => {
  const cases = [
    ['tall messages, only the nearest few mounted (the real Claude failure)', true, 12, 2500, 800],
    ['short messages, only the nearest few mounted', true, 40, 100, 400],
    ['not virtualized (everything already on the page)', false, 60, 1200, 800],
  ];
  for (const [label, virt, N, H, V] of cases) {
    const CE = setup(virt, N, H, V);
    const inDom = CE.getRawMessages().length;
    const got = [];
    const t0 = Date.now();
    await CE.scanMessages(async (m) => { got.push(m.bodies[0].textContent.trim()); }, () => {});
    const inOrder = got.length === N && got.every((g, i) => g.endsWith(`number ${i}`));
    ok(inOrder, `${label}: collected ${got.length}/${N} in order, no duplicates (${inDom} on the page at the start, ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    ok(CE.lastScan.virtual === virt, `${label}: ${virt ? 'detected as hidden-messages list' : 'detected as fully loaded'}`);
  }
  summary();
})();
