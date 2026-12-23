// Fixtures for the native engine: the same inputs, and the state and events after each (docs/trace-format.md is the format).
//   node tools/trace.js <dir>     write vol1.jsonl … vol5.jsonl (deterministic: same commit, same bytes)
//   node tools/trace.js --self    write nothing: every level's shortest solution, and its shortest in 15° steps, wins in tools/engine.js
//                                 through the solver's own states, and tools/trace-cases.js comes out as it says
'use strict';
const fs = require('fs'), path = require('path');
const L = require('../logic.js');
const LEVELS = require('../levels.js');
const C = require('./check.js');
const G = require('./gen.js');
const E = require('./engine.js');
const CASES = require('./trace-cases.js');

const FIRST = LEVELS.findIndex((l) => l.chapter === 6);   // the levels before chapter 6 do not name their chapter (check.js CHAPTER_START)
const volumeOf = (lv) => (lv.chapter ? Math.ceil(lv.chapter / 4) : LEVELS.indexOf(lv) >= 25 && LEVELS.indexOf(lv) < FIRST ? 2 : 1);

// ---------- hashes, random numbers ----------
function fnv(text) {   // FNV-1a, 32 bits, over ASCII bytes
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------- one state, one outcome, one event as text ----------
const rows = (e) => e.s.grid.map((row) => row.join(''));
const byCell = (a, b) => a.c - b.c || a.r - b.r;
const cells = (list) => list.map((p) => p.c + ',' + p.r).join(';');
function state(e) {
  const { char, her, face } = e.s;
  const shade = [...E.shade(e)].map(([k, src]) => { const [c, r] = k.split(',').map(Number); return { c, r, src }; }).sort(byCell);
  return [char.c, char.r, her ? her.c : -1, her ? her.r : -1, e.angle, face, fnv(rows(e).join('/')),
    shade.length ? fnv(shade.map((p) => `${p.c},${p.r}>${p.src}`).join(';')) : 0,
    cells(E.steps(e).slice().sort(byCell)), (e.won ? 1 : 0) + (e.pressed ? 2 : 0) + (e.mode === 'fold' ? 4 : 0)];
}
function outcome(r) {
  const has = (type) => r.ev.find((x) => x.type === type);
  if (has('win')) return 'win';
  if (has('die')) return 'dead:' + has('die').cause;
  return r.no ? 'no:' + r.no : 'ok';
}
const p = (q) => q.c + ',' + q.r;
const EVENT = {
  roll: (x) => `roll:${p(x.cells[0])}>${p(x.cells[1])}${x.slid ? ':s' + x.slid : ''}${x.sank === 'water' ? ':w' : x.sank === 'ice' ? ':i' : x.filled ? ':f' : ''}`,
  bleed: (x) => `bleed:${x.cells.length}`, crack: (x) => `crack:${cells(x.cells)}`,
  door: (x) => `door:${p(x.cells[0])}>${p(x.cells[1])}`, ink: (x) => `ink:${p(x.cells[0])}>${p(x.cells[1])}${x.wet ? ':wet' : ''}`,
  glue: (x) => `glue:${p(x.cells[0])}>${p(x.cells[1])}`,
  crane: (x) => (x.inked ? `crane:${p(x.cells[0])}:i` : `crane:${p(x.cells[0])}>${p(x.cells[1])}${x.glued ? ':g' : ''}`),
  freeze: (x) => `freeze:${x.cells.length}`, seal: (x) => `seal:${p(x.cells[0])}|${p(x.cells[1])}`,
  melt: (x) => `melt:${cells(x.cells)}`, froze: (x) => `froze:${x.cells.length}`,
  slide: (x) => `slide:${p(x.to)}`, carry: (x) => `carry:${p(x.to)}`, step: (x) => `step:${p(x.to)}`,
  her: (x) => `her:${p(x.to)}`, herWait: () => 'herWait', herSlide: (x) => `herSlide:${p(x.to)}`, herCarry: (x) => `herCarry:${p(x.to)}`,
  die: (x) => `die:${x.cause}`,
};
const SILENT = new Set(['press', 'flip', 'win']);   // the state and the outcome say these
const events = (ev) => ev.filter((x) => !SILENT.has(x.type)).map((x) => EVENT[x.type](x));

// ---------- one trajectory ----------
// next(engine, i) gives the i-th action, or null at the end. A win ends it too. Lines: the opening, then one per action.
function trace(lv, name, next) {
  const e = E.create(lv), level = { id: lv.id, map: lv.map };
  for (const k of ['lamp', 'trifold', 'thaw', 'reply']) if (lv[k]) level[k] = lv[k];
  let s = JSON.stringify(state(e)), g = JSON.stringify(rows(e));
  const lines = [`{"t":${JSON.stringify(`${lv.id}#${name}`)},"level":${JSON.stringify(level)},"s":${s}}`], outs = [];
  for (let i = 0, x; !e.won && (x = next(e, i)); i++) {
    const r = E.act(e, x), o = outcome(r), ev = events(r.ev), s1 = JSON.stringify(state(e)), g1 = JSON.stringify(rows(e));
    outs.push(o);
    lines.push(`{"x":${JSON.stringify(x)}${o === 'ok' ? '' : `,"o":"${o}"`}${ev.length ? `,"e":${JSON.stringify(ev)}` : ''}${s1 === s ? '' : `,"s":${s1}`}${g1 === g ? '' : `,"g":${g1}`}}`);
    s = s1; g = g1;
  }
  return { lines, outs, e };
}
const list = (xs) => (e, i) => xs[i] || null;

// The solver's shortest path as actions, with the solver state each one ends in (null inside a turn of the third page).
function solution(lv, angles) {
  const B = G.prep(lv), g = G.explore(B, angles), best = G.bestPath(g);
  if (!best) return null;
  const nodes = best.path.map((k) => g.nodes.get(k)), acts = [], want = [];
  const add = (x, n) => { acts.push(x); want.push(n && { ...n, grid: B.G[n.g].map((row) => row.join('')) }); };
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1], b = nodes[i];
    if (a.face === b.face && a.a === b.a) {
      const col = (n) => (L.modeOf(a.a) === 'fold' ? L.proj(n.c) : n.c), dc = col(b) - col(a);
      add(Math.abs(dc) + Math.abs(b.r - a.r) === 1 ? ['s', dc, b.r - a.r] : ['w', b.c, b.r], b);   // more than one column: across the crease through the wax
    } else if (a.face < 2 && b.face < 2 && a.face !== b.face) add(['f'], b);
    else if (a.face === b.face) add(['a', b.a], b);   // the book's crease, or the third page's on its way
    else if (C.creaseOnly(a, b)) add(['c'], b);   // you met as the other crease was taken
    else {   // the third page turns: take its crease, turn it, and let go again where it lies flat or folded
      if (a.face !== 2) add(['c'], null);
      add(['a', b.face === 2 ? b.a : b.face === 3 ? 180 : 0], b.face === 2 ? b : null);
      if (b.face !== 2) add(['c'], b);
    }
  }
  return { acts, want };
}
// …and it wins in the engine, state by state
function solved(lv, name, angles) {
  const sol = solution(lv, angles);
  if (!sol) throw new Error(`${lv.id}#${name}: the solver finds no solution`);
  const next = (e, i) => {
    const n = i && sol.want[i - 1];
    if (n) {
      const { char, her, face } = e.s, got = [char.c, char.r, her ? her.c : null, her ? her.r : null, e.angle, face, ...rows(e)].join();
      const want = [n.c, n.r, n.hc ?? null, n.hr ?? null, n.a, n.face, ...n.grid].join();
      if (got !== want) throw new Error(`${lv.id}#${name}: after action ${i} ${JSON.stringify(sol.acts[i - 1])} the engine is at ${got}, the solver at ${want}`);
    }
    return sol.acts[i];
  };
  const t = trace(lv, name, next);
  if (!t.e.won || t.outs.length !== sol.acts.length) throw new Error(`${lv.id}#${name}: ${t.outs.length} of ${sol.acts.length} actions, ${t.e.won ? 'won early' : 'not won'}`);
  return { ...t, acts: sol.acts };
}

function special(k) {
  const lv = LEVELS.find((l) => l.id === k.level), name = (k.added ? 'case:' : k.again ? 'undo:' : 'neg:') + k.name, seen = [], act = list(k.do);
  const t = trace(lv, name, (e, i) => { seen.push(JSON.stringify([state(e), rows(e), e.src, e.herSrc])); return act(e, i); }), fail = (m) => { throw new Error(`${k.level}#${name}: ${m}`); };
  const want = k.do.map((x, i) => (i === k.do.length - 1 ? k.ends : (k.also || {})[i] || 'ok'));
  if (t.outs.join() !== want.join()) fail(`outcomes ${t.outs.join(' ')}, expected ${want.join(' ')}`);
  const n = k.do.length;
  if (k.again && (seen[n - 1] !== seen[n - 3] || seen[n] !== seen[n - 2])) fail(`undone and done again, the turn ends at ${seen[n]}, not at ${seen[n - 2]}`);
  if (k.shows) { const got = (JSON.parse(t.lines[n]).e || []).pop() || 'nothing'; if (got !== k.shows && !got.startsWith(k.shows + ':')) fail(`the last event is ${got}, expected ${k.shows}`); }
  const { s } = t.e;
  if (k.her && (s.her.c !== k.her[0] || s.her.r !== k.her[1])) fail(`she is at ${p(s.her)}, expected ${k.her}`);
  if (k.deadEnd != null) {
    const B = C.grids({ ...lv, map: rows(t.e) }), from = { c: s.char.c, r: s.char.r, a: t.e.angle, face: s.face, g: 0, hc: s.her.c, hr: s.her.r };
    if (!C.solve(lv, C.ANGLES, from, { B }) !== k.deadEnd) fail(k.deadEnd ? 'still winnable' : 'a dead end');
  }
  return t;
}

// A random player; every second one first follows the shortest solution part of the way, to wander off where the level is under way.
// 45% step, 30% turn and rest, 8% tap, 5% turn without resting, 5% flip / crease, 5% undo, 2% restart.
function randomPlay(lv, index, length, best) {
  const rnd = mulberry32((fnv(lv.id) + index) >>> 0), int = (n) => Math.floor(rnd() * n);
  const angle = () => { const x = rnd(); if (x < 0.1) { const a = int(1800) / 10; return a % 5 ? a : a + 0.5; } return x < 0.3 ? 180 : x < 0.45 ? 0 : 5 * int(37); };
  const lead = index % 2 ? 1 + int(best.length - 1) : 0;
  return trace(lv, 'rnd' + index, (e, i) => {
    if (i >= length) return null;
    if (i < lead) return best[i];
    const x = rnd();
    if (x < 0.45) return ['s', ...[[1, 0], [-1, 0], [0, 1], [0, -1]][int(4)]];
    if (x < 0.75) return ['a', angle()];
    if (x < 0.83) { const c = int(L.vw(e.s)); return ['w', c, int(e.s.h)]; }
    if (x < 0.88) return ['m', angle()];
    if (x < 0.93) return lv.trifold ? ['c'] : e.s.pages > 2 ? ['f'] : ['m', angle()];   // a two-page book has nothing to turn over
    return x < 0.98 ? ['u'] : ['r'];
  });
}
// A player who taps, on the levels with her: a long way (half of the tries; there is not always one) or at a square there is no way to. Every second
// one starts part of the way along the shortest solution. 50% a tap at least two steps long, 8% a tap that is refused, 27% turn and rest, 5% step,
// 4% turn without resting, 3% crease, 2% undo, 1% restart. Where there is no such tap it is a turn, more often shut than anything else: there the ways are long.
function walkPlay(lv, index, length, best) {
  const rnd = mulberry32((fnv(lv.id + '#walk') + index) >>> 0), int = (n) => Math.floor(rnd() * n);
  const angle = () => (rnd() < 0.35 ? 180 : rnd() < 0.3 ? 0 : 5 * int(37)), lead = index % 2 ? 1 + int(best.length - 1) : 0;
  return trace(lv, 'walk' + index, (e, i) => {
    if (i >= length) return null;
    if (i < lead) return best[i];
    const x = rnd(), to = [];
    if (x < 0.58) for (let r = 0; r < e.s.h; r++) for (let c = 0; c < L.vw(e.s); c++) { const { path } = E.route(e, { c, r }); if (x < 0.5 ? path && path.length > 1 : !path) to.push(['w', c, r]); }
    if (to.length) return to[int(to.length)];
    if (x < 0.85) return ['a', angle()];
    if (x < 0.9) return ['s', ...[[1, 0], [-1, 0], [0, 1], [0, -1]][int(4)]];
    if (x < 0.94) return ['m', angle()];
    if (x < 0.97) return lv.trifold ? ['c'] : ['a', angle()];
    return x < 0.99 ? ['u'] : ['r'];
  });
}
const WALKS = [3, 30];   // trajectories per level, actions in each
const walks = (lv, best) => Array.from({ length: WALKS[0] }, (_, i) => walkPlay(lv, i, WALKS[1], best).lines).flat();
const RANDOM = { old: [3, 60], reply: [8, 62] };   // trajectories per level, actions in each

function commit() {
  const git = (args) => require('child_process').execFileSync('git', args, { cwd: path.join(__dirname, '..'), encoding: 'utf8' }).trim();
  try { return git(['rev-parse', 'HEAD']) + (git(['status', '--porcelain', '--', 'logic.js', 'levels.js', 'tools']) ? '+changes' : ''); } catch (err) { return 'unknown'; }
}

module.exports = { solution };
if (require.main !== module) return;
const arg = process.argv[2], t0 = Date.now(), took = () => `${((Date.now() - t0) / 1000).toFixed(1)} s`;
if (!arg) { console.log('node tools/trace.js <dir> | --self'); process.exit(1); }
if (arg === '--self') {
  let bad = 0;
  const attempt = (f) => { try { f(); } catch (err) { bad++; console.log('✗ ' + err.message); } };
  for (const lv of LEVELS) { attempt(() => solved(lv, 'best', C.ANGLES)); attempt(() => solved(lv, 's15', C.STEPPED)); }
  for (let n = 17; n <= 20; n++) attempt(() => {   // the taps of the walk trajectories are long ones
    const own = LEVELS.filter((l) => l.chapter === n && l.reply), lines = own.flatMap((lv) => walks(lv, solution(lv, C.ANGLES).acts)).map((x) => JSON.parse(x)).filter((x) => x.x && x.x[0] === 'w');
    const long = lines.filter((x) => (x.e || []).filter((v) => v.startsWith('step:')).length > 1).length;
    if (long * 2 < lines.length) throw new Error(`chapter ${n}: only ${long} of ${lines.length} taps in the walk trajectories go two steps or more`);
  });
  CASES.forEach((k) => attempt(() => special(k)));
  console.log(bad ? `${bad} FAILED` : `${LEVELS.length} levels: the shortest solution and the shortest in 15° steps win in the engine; ${CASES.length} cases come out as declared (${took()})`);
  process.exit(bad ? 1 : 0);
}
fs.mkdirSync(arg, { recursive: true });
const head = JSON.stringify({ v: 1, proto: commit(), sub: E.SUB });
let total = 0;
for (let v = 1; v <= 5; v++) {
  const out = [head], added = [];   // `added` stands after every level, so that what was there before keeps its place
  for (const lv of LEVELS.filter((l) => volumeOf(l) === v)) {
    const best = solved(lv, 'best', C.ANGLES);
    out.push(...best.lines, ...solved(lv, 's15', C.STEPPED).lines);
    const [n, len] = lv.reply ? RANDOM.reply : RANDOM.old;
    for (let i = 0; i < n; i++) out.push(...randomPlay(lv, i, len, best.acts).lines);
    for (const k of CASES.filter((x) => x.level === lv.id)) (k.added ? added : out).push(...special(k).lines);
    if (lv.reply) added.push(...walks(lv, best.acts));
  }
  out.push(...added);
  const text = out.join('\n') + '\n', file = path.join(arg, `vol${v}.jsonl`);
  fs.writeFileSync(file, text); total += text.length;
  console.log(`${file}  ${out.length} lines  ${(text.length / 1024).toFixed(0)} KB`);
}
console.log(`${(total / 1024 / 1024).toFixed(2)} MB  ${took()}`);
