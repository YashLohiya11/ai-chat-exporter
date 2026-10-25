/* Runs every *.test.js in its own process and reports. Exit code 1 if anything fails. */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const files = fs.readdirSync(__dirname).filter((f) => f.endsWith('.test.js')).sort();
let bad = 0;
for (const f of files) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [path.join(__dirname, f)], { encoding: 'utf8' });
  const out = (r.stdout || '') + (r.stderr || '');
  const m = out.match(/(\d+) passed, (\d+) failed/);
  const good = r.status === 0 && m && m[2] === '0' && !/^FAIL/m.test(out);
  console.log(`${good ? '[ok]    ' : '[FAILED]'} ${f.padEnd(24)} ${m ? m[1] + ' checks' : 'no result'}  (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  if (!good) { bad++; console.log(out.split('\n').filter((l) => !l.startsWith('PASS')).join('\n')); }
}
console.log(bad ? `\n${bad} test file(s) FAILED` : '\nAll tests passed');
process.exit(bad ? 1 : 0);
