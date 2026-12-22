// The zh hints of chapters 1–16, followed word by word in the engine: node tools/hints.js [level id …] [-v]
// tools/hint-moves.js holds each hint as moves, and what the moves may say. The quotes in it must still be in the hint, so a hint
// that is rewritten has to be read again there. en / ja / ko must name the squares (c,r) and the angles zh names.
'use strict';
const L = require('../logic.js');
const E = require('./engine.js');
const LEVELS = require('../levels.js');
const MOVES = require('./hint-moves.js');
const vm = require('vm'), fs = require('fs'), path = require('path');

const ctx = { window: {}, localStorage: { getItem: () => null }, navigator: { languages: ['en'] } };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'i18n.js'), 'utf8'), ctx);
const TEXT = ctx.window.I18N.levelTexts;

// follow('…', …) → null, or what went wrong. opts.dirs: the screen's directions as [dc, dr] (the app's portrait book turns them).
const DIRS = { u: [0, -1], d: [0, 1], l: [-1, 0], r: [1, 0] };
function follow(level, text, script, opts = {}) {
  const e = E.create(level), s = e.s, dirs = opts.dirs || DIRS, trail = [];
  let taken = 0;   // steps of the last move
  const at = () => `${E.mapCol(s, s.char.c, s.char.r) + 1},${s.char.r + 1}`;
  // the square as the engine sees it, from its column on the map
  const seen = (c, r) => { for (let v = E.onFlap(e) ? -L.N : 0; v < (L.trifold(s) && !s.face ? 3 : 2) * L.N; v++) if (E.mapCol(s, v, r) === c) return v; return null; };
  const cell = (t) => { const [c, r] = t.slice(1).split(/[,:]/).map((n) => n - 1); return { c, r }; };
  let from = 0, quote = '', died = false;
  const bad = (what) => `${quote} ${what} (at ${at()}, page ${180 - e.angle}°; so far: ${trail.join(' ')})`;
  const act = (x) => { const r = E.act(e, x); taken = r.ev.filter((v) => v.type === 'step').length; died = died || r.ev.some((v) => v.type === 'die'); return r; };
  const reach = (x) => act(x).no;
  // ch. 12: a third page folded down is left alone before she walks: the hand goes back to the book's crease
  const flapDown = () => E.onFlap(e) && e.mode === 'fold' && reach(['c']);
  // shut, a square is on one page: the route that ends on that page, not only at its stack
  const shutTo = (c, r) => {
    const key = (p) => p.c + ',' + p.r, prev = new Map([[key(s.char), null]]), queue = [{ ...s.char }];
    for (const p of queue) for (const n of L.neighbours(s, p, e.mode)) if (!prev.has(key(n))) { prev.set(key(n), p); queue.push(n); }
    const path = [];
    for (let p = prev.has(`${c},${r}`) && { c, r }; p; p = prev.get(key(p))) path.unshift(p);
    if (!path.length) return 'no way there while the book is shut';
    for (let i = 1; i < path.length; i++) reach(['s', L.proj(path[i].c) - L.proj(path[i - 1].c), path[i].r - path[i - 1].r]);
    return null;
  };
  const walk = (x) => flapDown() || reach(x());
  for (const t of script.match(/「[^」]*」|\S+/g)) {
    if (t[0] === '「') {
      quote = t;
      const i = text.indexOf(t.slice(1, -1), from);
      if (i < 0) return `the hint does not say ${t} (after character ${from}): read it again and correct tools/hint-moves.js`;
      from = i + t.length - 2;
      continue;
    }
    if (died) return bad(`${t}: dead before it`);
    if (e.won && !/^[=*#]/.test(t)) return bad(`${t}: already won`);
    let m;
    if ((m = /^([udlr])(\d*|\*)$/.exec(t))) {
      const [dc, dr] = dirs[m[1]];
      let n = 0, no = null;
      const max = m[2] === '*' ? 99 : +(m[2] || 1);
      while (n < max && !e.won && !(no = walk(() => ['s', dc, dr]))) n++;
      if (m[2] === '*' ? n === 0 : n < max) return bad(`${t}: step ${n + 1} ${no || 'is past the letter'}`);
    } else if (t[0] === '@') {
      const { c, r } = cell(t), no = at() === t.slice(1) ? null : flapDown() || (e.mode === 'fold' ? shutTo(seen(c, r), r) : reach(['w', seen(c, r) ?? 99, r]));
      if (no) return bad(`${t}: ${no}`);
    } else if (/^go\d*$/.test(t)) {
      const r = s.grid.findIndex((row) => row.includes('G')), c = s.grid[r].indexOf('G');
      const no = walk(() => ['w', seen(c, r) ?? 99, r]), n = t.slice(2);
      if (!no && n && taken > n) return bad(`the letter is ${taken} steps away, not ${n}`);
      if (no) return bad(`the letter is not in reach: ${no}`);
    } else if (t[0] === 'a' || t[0] === 'p') {
      if ((t[0] === 'p') !== (s.face === 2 && L.trifold(s))) { const no = reach(['c']); if (no) return bad(`${t}: ${no}`); }
      const no = reach(['a', 180 - t.slice(1)]);
      if (no) return bad(`${t}: ${no}`);
    } else if (t === 'f') {
      const no = reach(['f']);
      if (no) return bad(`f: ${no}`);
    } else if (t[0] === '=') {
      if (at() !== t.slice(1)) return bad(`she is not at ${t.slice(1)}`);
    } else if (t[0] === '*') {
      const { c, r } = cell(t);
      if (!E.shade(e).has(`${seen(c, r)},${r}`)) return bad(`no shadow at ${t.slice(1)}`);
    } else if (t[0] === '#') {
      const { c, r } = cell(t), want = t.slice(-1);
      if (s.grid[r][c] !== want) return bad(`${t.slice(1, -2)} holds ${s.grid[r][c]}, not ${want}`);
    } else return `unknown move ${t}`;
    trail.push(t);
  }
  if (opts.dies) return died ? null : bad('she lives');
  if (died) return bad('she dies');
  return e.won || opts.stops ? null : bad('the hint ends, and the letter is not reached');
}
module.exports = { follow };
if (require.main !== module) return;

const args = process.argv.slice(2), only = args.filter((a) => a[0] !== '-');
const levels = LEVELS.filter((lv) => (lv.chapter == null || lv.chapter <= 16) && (!only.length || only.includes(lv.id)));
let wrong = 0;
for (const lv of levels) {
  const text = TEXT.zh[lv.id][2], entry = MOVES[lv.id];
  const all = !entry ? null : typeof entry === 'string' ? { hint: entry } : entry;
  const say = !all ? ['no moves in tools/hint-moves.js']
    : [follow(lv, text, all.hint), ...(all.more || []).map((m) => follow(lv, text, m)), ...(all.not || []).map((m) => follow(lv, text, m, { dies: true })), ...(all.also || []).map((m) => follow(lv, text, m, { stops: true }))].filter(Boolean);
  const named = (t) => [...new Set((t.match(/\(\d+, ?\d+\)|\d+(?=°)/g) || []).map((n) => n.replace(' ', '')))].sort().join(' ');
  for (const l of ['en', 'ja', 'ko']) if (named(TEXT[l][lv.id][2]) !== named(text)) say.push(`${l} names ${named(TEXT[l][lv.id][2])}, zh ${named(text)}`);
  if (say.length) { wrong++; console.log(`${lv.id}\n  ${say.join('\n  ')}`); } else if (args.includes('-v')) console.log(`${lv.id} ok`);
}
console.log(`hints: ${levels.length} levels followed, ${wrong} wrong`);
process.exitCode = wrong ? 1 : 0;
