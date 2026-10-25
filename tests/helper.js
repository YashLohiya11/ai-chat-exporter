/* Tiny test toolkit (no test framework needed): assertions, a fake browser page, and a ZIP reader. */
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const SRC = path.join(__dirname, '..', 'extension', 'src');
let passed = 0, failed = 0;

function ok(cond, label) {
  if (cond) { passed++; console.log('PASS  ' + label); } else { failed++; console.log('FAIL  ' + label); process.exitCode = 1; }
}
function eq(actual, expected, label) {
  const a = JSON.stringify(actual), b = JSON.stringify(expected);
  ok(a === b, a === b ? label : `${label}  (got ${a}, expected ${b})`);
}
/* Prints the totals, then exits once the output is flushed (the extension leaves harmless 30s download timers pending). */
function summary() { process.stdout.write(`\n${passed} passed, ${failed} failed\n`, () => process.exit(failed ? 1 : 0)); }

/* Installs a fresh jsdom page as the global browser environment. */
function page(url, html = '<body></body>') {
  const dom = new JSDOM(html, { url, virtualConsole: new VirtualConsole() }); // quiet: jsdom cannot do real navigation/downloads
  Object.assign(global, {
    window: dom.window, document: dom.window.document, location: dom.window.location,
    DOMParser: dom.window.DOMParser, getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
  });
  return dom;
}

/* Loads extension scripts (by file name without .js) into the current page, in the given order. */
function load(names) {
  for (const n of names) {
    const f = path.join(SRC, n + '.js');
    delete require.cache[f];
    require(f);
  }
  return window.__CE;
}

/* A 1x1 PNG. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

/* ---- ZIP reader (stored entries only, which is all the extension writes); verifies every CRC ---- */
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };

/* Returns { entries: Map(name -> Buffer), valid: boolean, problems: string[] } */
function readZip(buf) {
  buf = Buffer.from(buf);
  const problems = [];
  const entries = new Map();
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0; i--) { if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; } }
  if (eocd < 0) return { entries, valid: false, problems: ['no end-of-central-directory record'] };
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) { problems.push('bad central directory entry'); break; }
    const method = buf.readUInt16LE(p + 10), crc = buf.readUInt32LE(p + 16), csize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const localOff = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nameLen).toString('utf8');
    if (buf.readUInt32LE(localOff) !== 0x04034b50) problems.push(`${name}: bad local header`);
    const dataStart = localOff + 30 + buf.readUInt16LE(localOff + 26) + buf.readUInt16LE(localOff + 28);
    const data = buf.slice(dataStart, dataStart + csize);
    if (method !== 0) problems.push(`${name}: unexpected compression method ${method}`);
    if (crc32(data) !== crc) problems.push(`${name}: CRC mismatch`);
    entries.set(name, data);
    p += 46 + nameLen + extraLen + commentLen;
  }
  if (entries.size !== count) problems.push('entry count mismatch');
  return { entries, valid: problems.length === 0, problems };
}

/* True if the string is well-formed XML. */
function wellFormedXml(xml) {
  const doc = new (new JSDOM('').window.DOMParser)().parseFromString(xml, 'application/xml');
  return !doc.getElementsByTagName('parsererror').length;
}

module.exports = { ok, eq, summary, page, load, PNG, readZip, wellFormedXml, crc32, SRC };
