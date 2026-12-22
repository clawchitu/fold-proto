// Solver against engine: every edge the solver explores (tools/check.js: a turn of the hinge or of the third page, a flip, a step), replayed
// in the game (tools/engine.js) from the same state, must end in the same state: figures, angle, face, every square, won or not,
// dead, or refused. tools/test.js runs a sample; `node tools/parity.js [level id …]` runs every edge on every level.
//
// KNOWN lists the disagreements that are open: a difference is excused only when it has exactly that shape, and it is counted.
// Deleting an entry makes the test fail wherever that disagreement is still there.
'use strict';
const L = require('../logic.js');
const C = require('./check.js');
const E = require('./engine.js');

// The engine standing in a solver state, with no memory of the way there.
function load(B, s, src) {
  const e = B.engine || (B.engine = E.create(B.level));
  Object.assign(e.s, { grid: B.grids[s.g].map((row) => row.slice()), face: s.face, char: { c: s.c, r: s.r }, her: s.hc != null ? { c: s.hc, r: s.hr } : null });
  return Object.assign(e, { angle: s.a, mode: L.modeOf(s.a), src: null, herSrc: null, won: false, pressed: false, undo: [] }, src);
}
const at = (s) => (s.hc != null ? [s.c, s.r, s.a, s.face, s.hc, s.hr] : [s.c, s.r, s.a, s.face]).join();
const show = (B, s) => at(s) + ' ' + B.grids[s.g].map((row) => row.join('')).join('/') + (C.isWin(B, s) ? ' won' : '');
const has = (ev, type) => ev.some((x) => x.type === type);
// what became of the engine, in the words `show` uses for a solver state
function read(e, r) {
  if (has(r.ev, 'die')) return 'dead';
  if (r.no) return 'refused';
  const s = e.s;
  return at({ c: s.char.c, r: s.char.r, a: e.angle, face: s.face, ...(s.her ? { hc: s.her.c, hr: s.her.r } : {}) }) + ' ' + s.grid.map((row) => row.join('')).join('/') + (e.won ? ' won' : '');
}
const told = (B, n) => (n === undefined ? 'refused' : n === null ? 'dead' : show(B, n));

const lean = (a) => a < L.FOLD_MIN;
// One solver turn to `a` in the engine. The solver leaves the third page's own view as soon as that page lies flat or folded.
function turn(e, a, flap, opts) {
  const ev = [];
  const go = (r) => { ev.push(...r.ev); return r.no; };
  let no = flap && e.s.face !== 2 ? go(E.crease(e)) : null;
  if (!no) no = go(E.turn(e, a, opts));
  if (!no) go(E.rest(e));
  if (!no && !has(ev, 'die') && !e.won && e.s.face === 2 && (a === 0 || !lean(a))) no = go(E.crease(e));
  return { ev, no };
}

const won = (x) => x.endsWith(' won');
// x: the edge; want: what the solver says; got: what the engine did. Dn = the plan's list (letterfold docs/plan-1.2.md §1.4), Nn = found by
// this test and its author (the A1 pull request). All are for A2.
const KNOWN = {
  // D3: the solver presses again on a turn from shut to shut (180° → 165°); the game presses once, when the book shuts.
  D3: (x, want) => x.kind === 'turn' && !lean(x.s.a) && !lean(x.a) && x.s.face !== 2 && want !== 'dead',
  // D2: the press crushed the ice under someone; the shut book holds them (native, main.js) — the solvers drop them as soon as it wobbles.
  D2: (x, want) => x.hold && want === 'dead' && !lean(x.a),
  // N2 (with D2): … and as it opens, the shadow lying there at 150° catches them in the game; the solvers let them fall.
  N2: (x, want) => x.hold && want === 'dead' && lean(x.a),
  // N1: the game remembers whose shadow carries you while the hinge rests; the solver looks again at every rest and may pick another stone's.
  // (x.fresh: the same turn by an engine that has forgotten agrees with the solver.)
  N1: (x, want) => !!x.after && x.fresh === want,
  // N3: the game ends the moment a shadow brings the two of you together on the way; the solver reads only the angle where the turn ends.
  N3: (x, want, got) => x.kind === 'turn' && x.s.hc != null && won(got) && !won(want),
  // N4: the solver refuses a fold of the third page by where you stand as it starts; in the game you ride on, and here fall, before it gets there.
  N4: (x, want, got) => x.flap && !lean(x.a) && want === 'refused' && got === 'dead',
  // N6: the third page folded over the letter with you on top of it. The game wins there, in that page's own view (shut, the letter is in your
  // stack); the solver knows only the book's view of the folded leaf, where it is not, and the level `hole` is built on that (its comment).
  N6: (x, want, got) => x.flap && x.s.hc == null && won(got) && !won(want),
};

function level(lv, { angles = C.ANGLES, every = 1, offset = 0, } = {}, out) {
  const B = C.grids(lv); B.level = lv;
  const start = C.startOf(B), seen = new Set([C.keyOf(start)]), queue = [start];
  const add = (n) => { if (n) { const k = C.keyOf(n); if (!seen.has(k)) { seen.add(k); queue.push(n); } } };
  let tick = offset;
  const report = (x, want, got) => {
    out.edges++;
    if (want === got) return;
    const known = Object.keys(KNOWN).find((k) => KNOWN[k](x, want, got, B));
    if (known) { (out.known[known] = out.known[known] || {})[lv.id] = (out.known[known][lv.id] || 0) + 1; return; }
    out.bad.push({ level: lv.id, from: show(B, x.s), edge: x.kind === 'turn' ? `${x.flap ? 'flap ' : ''}→ ${x.a}°` : x.kind + (x.n ? ` ${x.n.c},${x.n.r}` : ''), after: x.after, solver: want, engine: got });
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
      if (n === null && !lean(s.a) && s.face !== 2) { const e2 = load(B, s), r2 = turn(e2, a, flap, { hold: true }); report({ kind: 'turn', s, a, flap, hold: true }, 'dead', read(e2, r2)); }
      // the ride goes on: from the state this turn left the ENGINE in (it remembers whose shadow it rides), every next turn
      if (n && !e.won && (e.src != null || e.herSrc != null) && n.a === e.angle) {
        const src = { src: e.src, herSrc: e.herSrc };
        for (const b of angles) if (b !== n.a) { const e1 = load(B, n), fresh = read(e1, turn(e1, b, n.face === 2)), e2 = load(B, n, src), r2 = turn(e2, b, n.face === 2); report({ fresh, kind: 'turn', s: n, a: b, flap: n.face === 2, after: `riding the shadow of column ${src.src} / her ${src.herSrc} from ${show(B, s)}` }, told(B, C.move(B, n, b)), read(e2, r2)); }
      }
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

function run(levels, opts, out = { edges: 0, states: 0, known: {}, bad: [] }) {
  for (const lv of levels) level(lv, opts, out);
  return out;
}
module.exports = { run, load, turn, KNOWN };

if (require.main === module) {
  const LEVELS = require('../levels.js'), ids = process.argv.slice(2).filter((x) => !x.startsWith('-'));
  const pick = ids.length ? LEVELS.filter((l) => ids.includes(l.id)) : LEVELS, t0 = Date.now();
  let bad = 0;
  for (const [name, angles] of [['the solver\'s angles', C.ANGLES], ['15° steps', C.STEPPED]]) {
    const out = run(pick, { angles });
    console.log(`${name}: ${pick.length} levels, ${out.states} states, ${out.edges} edges, ${out.bad.length} unexplained; known ${JSON.stringify(out.known)}`);
    const seen = {};
    for (const b of out.bad) { seen[b.level] = (seen[b.level] || 0) + 1; if (seen[b.level] <= 2) console.log(JSON.stringify(b, null, 1)); }
    if (out.bad.length) console.log('unexplained per level', JSON.stringify(seen));
    bad += out.bad.length;
  }
  console.log(`${((Date.now() - t0) / 1000).toFixed(1)} s`);
  process.exit(bad ? 1 : 0);
}
