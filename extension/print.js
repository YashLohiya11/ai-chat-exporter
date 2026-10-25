const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getDoc() {
  for (let i = 0; i < 40; i++) {
    const d = await browser.runtime.sendMessage({ type: 'getDoc' });
    if (d) return d;
    await sleep(100);
  }
  return null;
}

async function savePdf(filename) {
  $('msg').textContent = 'Saving PDF...';
  try {
    const status = await browser.tabs.saveAsPDF({
      toFileName: filename,
      paperSizeUnit: 1, paperWidth: 210, paperHeight: 297,
      marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
      headerLeft: '', headerCenter: '', headerRight: '', footerLeft: '', footerCenter: '', footerRight: '',
      showBackgroundColors: true, showBackgroundImages: true, shrinkToFit: true,
    });
    if (status === 'saved' || status === 'replaced') {
      $('msg').textContent = 'PDF saved. Closing this tab...';
      await sleep(600);
      const t = await browser.tabs.getCurrent();
      browser.tabs.remove(t.id);
    } else {
      $('msg').textContent = 'Save was cancelled. You can try again.';
    }
  } catch (e) {
    $('msg').textContent = 'Opening the print dialog - choose "Save to PDF" as the destination.';
    window.print();
  }
}

(async () => {
  const d = await getDoc();
  if (!d) { $('msg').textContent = 'Nothing to export. Go back to the chat and click Export again.'; return; }
  const parsed = new DOMParser().parseFromString(d.html, 'text/html');
  document.title = d.filename.replace(/\.pdf$/i, '');
  const style = document.createElement('style');
  style.textContent = parsed.querySelector('style')?.textContent || '';
  document.head.appendChild(style);
  [...parsed.body.childNodes].forEach((n) => $('doc').appendChild(document.importNode(n, true)));
  await Promise.all([...document.images].map((i) => (i.complete ? 1 : new Promise((r) => { i.onload = i.onerror = r; }))));
  $('save').hidden = false; $('print').hidden = false;
  $('save').onclick = () => savePdf(d.filename);
  $('print').onclick = () => window.print();
  await savePdf(d.filename);
})();
