/* Background script. It is not bound by a page's security policy (CSP/CORS), so it does the downloading:
 *  - 'fetch'   : same as right-click > "Save image as" (uses your logged-in cookies)
 *  - 'capture' : after the page's own Download button is clicked, grab that download's file instead of saving it
 *  - 'openPrint': hands the rendered chat to print.html, which saves the PDF
 */
const pending = new Map();

async function doFetch({ url, headers }) {
  try {
    const r = await fetch(url, { credentials: 'include', headers: headers || {}, redirect: 'follow' });
    if (!r.ok) return { ok: false, status: r.status };
    const buf = await r.arrayBuffer();
    return { ok: true, buf, mime: r.headers.get('content-type') || '', cd: r.headers.get('content-disposition') || '' };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

let armed = null;
if (browser.downloads) {
  browser.downloads.onCreated.addListener(async (item) => {
    if (!armed) return;
    const a = armed;
    armed = null;
    clearTimeout(a.timer);
    const res = await doFetch({ url: item.url });
    if (res.ok) {
      try { await browser.downloads.cancel(item.id); } catch (e) {}
      try { await browser.downloads.erase({ id: item.id }); } catch (e) {}
      a.resolve({ ...res, filename: (item.filename || '').split(/[\\/]/).pop() });
    } else {
      a.resolve({ ok: false }); // leave the download alone so the file still lands in Downloads
    }
  });
}

browser.runtime.onMessage.addListener((msg, sender) => {
  if (!msg) return;
  if (msg.type === 'fetch') return doFetch(msg);
  if (msg.type === 'capture') {
    return new Promise((resolve) => {
      armed = { resolve, timer: setTimeout(() => { armed = null; resolve({ ok: false, timeout: true }); }, msg.timeout || 7000) };
    });
  }
  if (msg.type === 'openPrint') {
    return browser.tabs.create({ url: browser.runtime.getURL('print.html'), active: true }).then((tab) => {
      pending.set(tab.id, { html: msg.html, filename: msg.filename });
      return true;
    });
  }
  if (msg.type === 'getDoc') return Promise.resolve(sender.tab ? pending.get(sender.tab.id) || null : null);
});

browser.tabs.onRemoved.addListener((id) => pending.delete(id));
