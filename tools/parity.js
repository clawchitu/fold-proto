// Solver against engine: every edge the solver explores (tools/check.js: a turn of the hinge or of the third page, a flip, a step), replayed
// in the game (tools/engine.js) from the same state, must end in the same state: figures, angle, face, every square, won or not,
// dead, or refused. tools/test.js runs a sample; `node tools/parity.js [level id …]` runs every edge on every level.
'use strict';
const L = require('../logic.js');
const C = require('./check.js');
const E = require('./engine.js');

// The engine standing in a solver state, riding the shadow the state names (none named: it looks for itself, as the solver does).
function load(B, s) {
  const e = B.engine || (B.engine = E.create(B.level));
  Object.assign(e.s, { grid: B.grids[s.g].map((row) => row.slice()), face: s.face, char: { c: s.c, r: s.r }, her: s.hc != null ? { c: s.hc, r: s.hr } : null });
  return Object.assign(e, { angle: s.a, mode: L.modeOf(s.a), src: s.src ?? null, herSrc: s.hsrc ?? null, won: false, pressed: false, undo: [] });
}
const riding = (src, hsrc) => (src != null || hsrc != null ? ` on the shadow of ${src}, she of ${hsrc}` : '');
const at = (s) => (s.hc != null ? [s.c, s.r, s.a, s.face, s.hc, s.hr] : [s.c, s.r, s.a, s.face]).join();
const show = (B, s) => { const won = C.isWin(B, s); return at(s) + ' ' + B.grids[s.g].map((row) => row.join('')).join('/') + (won ? ' won' : riding(s.src, s.hsrc)); };
const has = (ev, type) => ev.some((x) => x.type === type);
// what became of the engine, in the words `show` uses for a solver state
function read(e, r) {
  if (has(r.ev, 'die')) return 'dead';
  if (r.no) return 'refused';
  const s = e.s;
  const sh = E.shade(e), src = C.rideOf(s, s.char, e.src, sh), hsrc = s.her ? C.rideOf(s, s.her, e.herSrc, sh) : undefined;
  return at({ c: s.char.c, r: s.char.r, a: e.angle, face: s.face, ...(s.her ? { hc: s.her.c, hr: s.her.r } : {}) }) + ' ' + s.grid.map((row) => row.join('')).join('/') + (e.won ? ' won' : riding(src, hsrc));
}
const told = (B, n) => (n === undefined ? 'refused' : n === null ? 'dead' : show(B, n));

const lean = (a) => a < L.FOLD_MIN;
// One solver turn to `a` in the engine. The solver leaves the third page's own view as soon as that page lies flat or folded.
function turn(e, a, flap) {
  const ev = [];
  const go = (r) => { ev.push(...r.ev); return r.no; };
  let no = flap && e.s.face !== 2 ? go(E.crease(e)) : null;
  if (!no && !e.won) no = go(E.turn(e, a));   // taking the crease can be the meeting
  if (!no) go(E.rest(e));
  if (!no && !has(ev, 'die') && !e.won && e.s.face === 2 && (a === 0 || !lean(a))) no = go(E.crease(e));
  return { ev, no };
}

function level(lv, { angles = C.ANGLES, every = 1, offset = 0 } = {}, out) {
  const B = C.grids(lv); B.level = lv;
  const start = C.startOf(B), seen = new Set([C.keyOf(start)]), queue = [start];
  const add = (n) => { if (n) { const k = C.keyOf(n); if (!seen.has(k)) { seen.add(k); queue.push(n); } } };
  let tick = offset;
  const report = (x, want, got) => {
    out.edges++;
    if (want === got) return;
    out.bad.push({ level: lv.id, from: show(B, x.s), edge: x.kind === 'turn' ? `${x.flap ? 'flap ' : ''}→ ${x.a}°` : x.kind + (x.n ? ` ${x.n.c},${x.n.r}` : ''), solver: want, engine: got });
  };
  for (let i = 0; i < queue.length; i++) {
    const s = queue[i], w = C.worldOf(B, s), mode = L.modeOf(s.a);
    if (L.isWin(w, mode)) continue;
    const mine = tick++ % every === 0;
    const turns = [];
    for (const a of angles) if (a !== s.a) turns.push([a, s.face === 2, C.move(B, s, a)]);
    if (C.isTri(B) && s.face !== 2 && s.a === 0) for (const a of angles) if (a !== (s.face === 3 ? 180 : 0)) turns.push([a, true, C.flapOf(B, s, a)]);
    for (const [a, flap, n] of turns) {
      add(n);
      if (!mine) continue;
      const e = load(B, s), r = turn(e, a, flap);
      report({ kind: 'turn', s, a, flap }, told(B, n), read(e, r));
    }
    const f = C.flipOf(B, s); add(f);
    if (mine) { const e = load(B, s); report({ kind: 'flip', s }, told(B, f), read(e, E.flip(e))); }
    const sh = B.shadowsAt(s.g, s.face, s.a), nb = L.neighbours(w, w.char, mode, sh);
    for (const n of nb) {
      const t = C.stepTo(w, s, n, mode, sh); add(t);
      if (mine) { const e = load(B, s); report({ kind: 'step', s, n }, told(B, t), read(e, E.follow(e, [n]))); }
    }
    if (mine) {   // and a step the solver does not have is refused
      const col = (c) => (mode === 'fold' ? L.proj(c) : c);
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const e = load(B, s), r = E.step(e, dc, dr);
        const ok = nb.some((n) => (col(n.c) === col(s.c) + dc && n.r === s.r + dr) || (dr === 0 && n.r === s.r && n.c === L.mirror(s.c) && dc === (L.isRight(s.c) ? -1 : 1) && mode !== 'fold'));
        report({ kind: 'step', s, n: { c: s.c + dc, r: s.r + dr } }, ok ? 'taken' : 'refused', r.no ? 'refused' : 'taken');
      }
    }
  }
  out.states += queue.length;
}

function run(levels, opts, out = { edges: 0, states: 0, bad: [] }) {
  for (const lv of levels) level(lv, opts, out);
  return out;
}
// The solver takes a death for the end of a road. This search does not: it plays the game itself, dies, and goes on from wherever the game leaves it.
// Fewest turns, then fewest steps: { turns, steps, acts, deaths }, or null. The solver's answer must be no dearer (roof19 once was: she was crushed, and the wax stuck).
function throughDeaths(lv, angles) {
  const copy = (e) => ({ ...e, s: { ...e.s, grid: e.s.grid.map((row) => row.slice()), char: { ...e.s.char }, her: e.s.her && { ...e.s.her } }, undo: [] });
  const key = (e) => { const { char: y, her: h, face, grid } = e.s; return [y.c, y.r, h ? h.c : '', h ? h.r : '', face, e.angle, e.src, e.herSrc, grid.map((row) => row.join('')).join('/')].join(); };
  const first = { e: E.create(lv), steps: 0, from: null, x: null, deaths: 0 }, seen = new Set();
  let layer = [[first]];   // the states reached with this many turns, by steps
  for (let turns = 0; layer.length; turns++) {
    const next = [];
    for (let steps = 0; steps < layer.length; steps++) for (let i = 0, b = layer[steps] || []; i < b.length; i++) {   // `b` grows: taking the other crease is free
      const n = b[i], k = key(n.e);
      if (n.e.won) { const acts = []; for (let m = n; m.from; m = m.from) acts.unshift(m.x); return { turns, steps, acts, deaths: n.deaths }; }
      if (seen.has(k)) continue;
      seen.add(k);
      const go = (x, to, at) => {
        const e = copy(n.e), r = E.act(e, x);
        if (r.no && !r.ev.length && e.angle === n.e.angle) return;
        (to[at] || (to[at] = [])).push({ e, from: n, x, deaths: n.deaths + (has(r.ev, 'die') ? 1 : 0) });
      };
      if (L.trifold(n.e.s)) go(['c'], layer, steps); else if (n.e.s.pages > 2) go(['f'], next, steps);
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) go(['s', dc, dr], layer, steps + 1);
      if (L.sealedAt(n.e.s, n.e.s.char.c, n.e.s.char.r) && n.e.mode !== 'fold') go(['w', L.mirror(n.e.s.char.c), n.e.s.char.r], layer, steps + 1);   // through the wax: one step
      for (const a of angles) if (a !== n.e.angle) go(['a', a], next, steps);
    }
    layer = next;
  }
  return null;
}
module.exports = { run, load, turn, throughDeaths };

if (require.main === module) {
  const LEVELS = require('../levels.js'), ids = process.argv.slice(2).filter((x) => !x.startsWith('-'));
  const pick = ids.length ? LEVELS.filter((l) => ids.includes(l.id)) : LEVELS, t0 = Date.now();
  let bad = 0;
  for (const [name, angles] of [['the solver\'s angles', C.ANGLES], ['15° steps', C.STEPPED]]) {
    const out = run(pick, { angles });
    console.log(`${name}: ${pick.length} levels, ${out.states} states, ${out.edges} edges, ${out.bad.length} disagreements`);
    const seen = {};
    for (const b of out.bad) { seen[b.level] = (seen[b.level] || 0) + 1; if (seen[b.level] <= 2) console.log(JSON.stringify(b, null, 1)); }
    if (out.bad.length) console.log('per level', JSON.stringify(seen));
    bad += out.bad.length;
  }
  console.log(`${((Date.now() - t0) / 1000).toFixed(1)} s`);
  process.exit(bad ? 1 : 0);
}
