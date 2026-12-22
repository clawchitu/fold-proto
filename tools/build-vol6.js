// The page at vol6.haoqianglyu.com: this page with only the levels of volume six.
//   node tools/build-vol6.js <dir>     write everything the page needs into <dir> (an empty or a new one); publish that directory
// index.html gets two lines: `noindex`, and a script after levels.js that keeps volume six. Everything index.html loads is copied, each at its own
// path (tools/engine.js too). Progress is saved by the level's number (localStorage `fold.done`).
// (Copied from tools/build-vol5.js.)
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const KEEP = '  <script>{const k=LEVELS.filter(l=>l.chapter>=21);LEVELS.length=0;LEVELS.push(...k);}</script>\n';

function page() {
  let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const after = (line, add) => { if (html.split(line).length !== 2) throw new Error('index.html: expected once: ' + line); html = html.replace(line, () => line + add); };
  after('<meta charset="utf-8">\n', '  <meta name="robots" content="noindex">\n');
  after('<script src="levels.js"></script>\n', KEEP);
  const files = [...html.matchAll(/(?:src|href)="([^":#?]+)"/g)].map((m) => m[1]);
  return { html, files };
}
module.exports = { page };
if (require.main !== module) return;

const out = process.argv[2];
if (!out) { console.log('node tools/build-vol6.js <dir>'); process.exit(1); }
if (fs.existsSync(out) && fs.readdirSync(out).length) { console.log(`${out} is not empty`); process.exit(1); }
const { html, files } = page();
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), html);
for (const f of files) { fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true }); fs.copyFileSync(path.join(ROOT, f), path.join(out, f)); }
console.log(`${out}: index.html ${files.join(' ')}`);
