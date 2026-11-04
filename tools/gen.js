// Level generator + search over the exact rules in logic.js (docs/difficulty-postmortem.md §3).
//
//   node tools/gen.js stats                      quantify every level in levels.js (board, elements, solution length,
//                                                decoys, irrelevant cells, wrong turns, dead fraction, v2 score)
//   node tools/gen.js show '-S------,-.------'   full metrics + solution for one map (rows comma-separated)
//   node tools/gen.js search [options]           evolutionary search; prints the best boards as levels.js snippets
//       --rows 5        board height                       --iters 4000     mutations per restart
//       --restarts 12   random restarts                    --seed 1         RNG seed
//       --par 4         max posture changes                --closes 2       max full closes
//       --minpar 3      reject boards below this par       --tiles '.-xg'   tile palette (plus S and G)
//       --need glue     the mechanics that must be essential: glue | shade | pop | key | ink, joined with '+'
//       --from id       start every restart from this levels.js id (or a comma-separated map) instead of a random board
//       --top 8         how many boards to print           --elements 9     element budget (x k D i p g)
//       --polish        strip irrelevant cells / noise elements from the winners before ranking
//       vol. 1 retune (postmortem §6): --nodead (no dead state), --noride (the solution never rides), --leftx (stones on the
//       left page only), --maxvoid 0.6 (penalise boards with more gap than that), --minlen 12 / --maxlen 14 (penalise solutions outside the band);
//       --matched (every door has a key facing it, every key a door, every ink a gap); --need also takes fold | ride | made
//       vol. 2 ch. 6 (docs/design-ch6.md): --pages 3 (12-column boards with a third page), --need flip (the turn is essential),
//       --goalT (the letter lies on the third page), --minflips 2 (the solution turns the book at least twice)
//       vol. 2 ch. 7 (docs/design-ch7.md): tile I = wet ink (--tiles '.-xgI'), --need wet (drying the ink into paper breaks the level)
//       vol. 2 ch. 8 (docs/design-ch8.md): --lamp L | LR (lamp on the left bank / two lamps), tile A = angle gate (--tiles '.-xA'),
//       --need lamp (the lamp back on the right bank breaks the level), --need gate (the gate laid down as paper breaks it)
//       vol. 3 ch. 9 (docs/design-ch9.md): tile r = loose stone (--tiles '.-xr'), --need roll (gluing the loose stones down as
//       stones breaks the level), --rolls N (the solution's hinge moves roll a stone at least N times), --fills N (… drop one into a gap N times)
//       vol. 3 ch. 12 (docs/design-ch12.md): --trifold (12-column boards, the third page on its own crease at the right page's
//       outer edge; search / show / polish), --need trifold (unsolvable without the second crease)
//
// What the search optimises (fitness(), §3 of the postmortem):
//   long minimal solutions (par, steps), many plausible-but-wrong hinge moves at each decision point (wrong),
//   irreversible traps (deadEnds, before), element reuse (made, reuse), a small rule surface (few elements),
//   one line of play (narrow). The expensive pass then subtracts decoys (noise) and irrelevant cells.
'use strict';
const L = require('../logic.js');
const C = require('./check.js');
const LEVELS = require('../levels.js');

const ANGLES = C.ANGLES, STEPPED = C.STEPPED;
const posture = C.posture;
const ELEMENTS = 'xkDipgIArhm';   // I = wet ink (ch. 7), A = angle gate (ch. 8), r = loose stone (ch. 9), h = paper crane (ch. 10), m = mirror (ch. 15)
const ROLE_TILES = ELEMENTS + '~';   // ch. 13: an ice square is judged like an element in roles() (as paper: a decoy if nothing changes) but a river is not charged to the element budget
const GEN_DEFAULTS = {};          // level fields every candidate carries (ch. 8: --lamp L | LR)

// ---------- one level, prepared: both grids, memoised shadows ----------
// A state is { c, r, a, face, g }: g indexes the grid chain (check.js grids: the board after each press), face says
// which page of the right leaf faces the left page (vol. 2 ch. 6). Two-page boards only ever see face 0.
function prep(level) {
  level = { ...GEN_DEFAULTS, ...level };
  const { base, grids: G, press, roll, carry, melt, freeze, ice, pages, traj } = C.grids(level);
  const memo = [];
  const world = (g, face) => ({ grid: G[g], h: base.h, w: base.w, pages, face, start: base.start, lamp: base.lamp, thaw: base.thaw });
  const shadowsAt = (g, face, a) => {
    const row = memo[g] || (memo[g] = [new Map(), new Map(), new Map(), new Map()]);   // faces 0–1 (ch. 6), 2–3 (trifold, ch. 12)
    let m = row[face].get(a);
    if (!m) { m = L.shadows(world(g, face), a); row[face].set(a, m); }
    return m;
  };
  const goal = C.goalOf(base);
  // events of the first close, plus anything a turn adds: used by roles() for the 'moved' stone role
  return { level, base, G, press, roll, carry, melt, freeze, ice, pages, traj, h: base.h, w: base.w, world, shadowsAt, goal,
    start: base.start ? C.startOf({ base }) : null };
}
const wof = (B, s) => (s.hc != null ? { ...B.world(s.g, s.face), her: { c: s.hc, r: s.hr }, reply: true } : B.world(s.g, s.face));   // vol. 5 ch. 17: her square rides in the state
const act = (c, face) => (face === 2 ? c + L.N : face === 1 && c >= L.N ? c + L.N : c);   // grid column behind a visible column (trifold face 3: see L.colOf)

// One hinge move from s.a to a1 in 5° steps, riding shadows; loose stones roll each time the lifted page passes upright
// (the grid changes mid-sweep); a close presses after the sweep. The next state, or null (fell / crushed).
function move(B, s, a1, opts = {}) {
  if (s.face === 2) return flapOf(B, s, a1, opts);   // trifold (ch. 12): the flap's own crease (check.js flapOf)
  return sweep(B, s, a1, opts);
}
function sweep(B, s, a1, opts = {}) {
  let cur = { c: s.c, r: s.r }, g = s.g, her = s.hc != null ? { c: s.hc, r: s.hr } : null;
  const step = a1 > s.a ? 5 : -5;
  const rolls = !opts.noFro || a1 >= L.FOLD_MIN || s.a >= L.FOLD_MIN;   // ch. 11: opts.noFro = passes count only with a press (check.js move)
  const forced = opts.openPass && s.a >= L.FOLD_MIN && a1 < L.FOLD_MIN && !L.passes(s.a, a1);   // ch. 11: opts.openPass = every opening rolls
  // in segments of one grid (a pass rolls the stones and forgets the ridden shadow); each figure rides alone: B.traj (check.js grids)
  // vol. 5: she rides / falls / is crushed like you (ch. 18: opts.noHerRide = the hinge moves only you)
  const first = s.a + step;
  let x0 = first;
  const run = (x1) => {
    cur = B.traj(g, s.face, x0, x1, step, cur); if (!cur) return false;
    if (her && !opts.noHerRide) { her = B.traj(g, s.face, x0, x1, step, her); if (!her) return false; }
    return true;
  };
  for (let a = first; step > 0 ? a <= a1 : a >= a1; a += step) {
    if ((rolls && L.passes(a - step, a)) || (forced && a === first)) {
      if (a !== x0 && !run(a - step)) return null;
      g = B.roll(g, s.face, cur, !!opts.noSlide, her); x0 = a;   // ch. 14: opts.noSlide = ice is paper to the stone (one square and stop)
    }
  }
  if (step > 0 ? x0 <= a1 : x0 >= a1) { if (!run(a1)) return null; }
  if (a1 >= L.FOLD_MIN) { const g0 = g; g = B.press(g0, s.face); cur = B.carry(g0, s.face, cur); if (her && !opts.noHerFly) her = B.carry(g0, s.face, her); }   // ch. 18: opts.noHerFly = cranes carry only you   // ch. 10: the crane carries you
  if (B.ice) { if (L.lit(a1)) { g = B.melt(g, s.face, a1, !!opts.noShelter); const wm = B.world(g, s.face); if (L.at(wm, cur.c, cur.r) === 'u' || (her && L.at(wm, her.c, her.r) === 'u')) return null; } else if (a1 === 0) g = B.freeze(g); }   // ch. 13: the rest melts the lit page's unshadowed ice; flat, it freezes back (vol. 5: under her too)
  return her ? { c: cur.c, r: cur.r, a: a1, face: s.face, g, hc: her.c, hr: her.r } : { c: cur.c, r: cur.r, a: a1, face: s.face, g };
}
// Trifold (ch. 12, docs/design-ch12.md §1): the second crease to b — only while the book lies flat (check.js flapOf).
const isTri = (B) => B.w === 3 * L.N;
function flapOf(B, s, b, opts = {}) {
  if (!isTri(B) || opts.noFlap) return undefined;
  const b0 = s.face === 2 ? s.a : s.a !== 0 ? null : s.face === 3 ? 180 : 0;
  if (b0 == null || b === b0) return undefined;
  let from = s;
  if (s.face !== 2) { const w = wof(B, s); from = { ...s, ...L.flapIn(w, { c: s.c, r: s.r }), face: 2, a: b0 }; if (s.hc != null) { const h = L.flapIn(w, { c: s.hc, r: s.hr }); from.hc = h.c; from.hr = h.r; } }   // ch. 20: she is re-read in the flap's view too
  const blocked = (st) => { const w = wof(B, st); return L.flapBlock(w, { c: st.c, r: st.r }) || (st.hc != null && L.flapBlock(w, { c: st.hc, r: st.hr })); };   // ch. 20: the flap never folds down onto her either
  if (b >= L.FOLD_MIN && blocked(from)) return undefined;   // a refused fold (logic.js flapBlock)
  const n = sweep(B, from, b, opts);
  if (!n) return null;
  if (b >= L.FOLD_MIN && blocked(n)) return undefined;
  if (b > 0 && b < L.FOLD_MIN) return n;
  const wn = wof(B, n), folded = b >= L.FOLD_MIN, out = L.flapOut(wn, { c: n.c, r: n.r }, folded);
  if (!out) return undefined;
  const res = { c: out.c, r: out.r, a: 0, face: folded ? 3 : 0, g: n.g };
  if (n.hc != null) { const ho = L.flapOut(wn, { c: n.hc, r: n.hr }, folded); if (!ho) return undefined; res.hc = ho.c; res.hr = ho.r; }
  return res;
}
// Turning the closed book over: next state, null when it crushes, undefined when not allowed here.
function flipOf(B, s) {
  if (B.pages < 3 || isTri(B) || s.a < L.FOLD_MIN || L.isRight(s.c)) return undefined;
  const w = { ...wof(B, s), char: { c: s.c, r: s.r } };
  if (L.crushed({ ...w, face: s.face ^ 1 }, w.char, s.a)) return null;
  if (s.hc != null && L.crushed({ ...w, face: s.face ^ 1 }, { c: s.hc, r: s.hr }, s.a)) return null;   // vol. 5: the turn crushes her too
  const to = B.carry(s.g, s.face ^ 1, { c: s.c, r: s.r });
  const th = s.hc != null ? B.carry(s.g, s.face ^ 1, { c: s.hc, r: s.hr }) : null;
  return { c: to.c, r: to.r, a: s.a, face: s.face ^ 1, g: B.press(s.g, s.face ^ 1), ...(th ? { hc: th.c, hr: th.r } : {}) };
}

// ---------- the whole state graph ----------
// A state's key: packed into one number when every field is in range (cells −8…55, rows 0…63, angles 0…315 in 5° steps,
// grid < 2^20), else the readable string. Either way one state has one key; keys are only compared, never read.
// vol. 5: her square is part of the key.
const stateKey = (s) => {
  const her = s.hc != null;
  if (s.c >= -8 && s.c < 56 && s.r >= 0 && s.r < 64 && s.a >= 0 && s.a < 320 && s.a % 5 === 0 && s.g < 1048576
    && (!her || (s.hc >= -8 && s.hc < 56 && s.hr >= 0 && s.hr < 64)))
    return (((((s.g * 4 + s.face) * 64 + s.a / 5) * 64 + s.c + 8) * 64 + s.r) * 65 + (her ? s.hc + 9 : 0)) * 64 + (her ? s.hr : 0);
  return [s.c, s.r, s.a, s.face, s.g].join() + (her ? ',' + s.hc + ',' + s.hr : '');
};
// nodes: key -> state; fwd: key -> [[key, hinge]]; kills: key -> {n, paper}; wins: Set
function explore(B, angles = ANGLES, from = B.start, opts = {}) {
  const key = stateKey;
  const nodes = new Map([[key(from), from]]), fwd = new Map(), kills = new Map(), wins = new Set();
  const queue = [from];
  while (queue.length) {
    const s = queue.shift(), k = key(s), mode = L.modeOf(s.a);
    const w = { ...wof(B, s), char: { c: s.c, r: s.r }, ...(opts.still === 'meet' ? { meet: true } : {}) };   // ch. 19: the model in which the wax admits both of you at once (needsPass)
    const out = []; fwd.set(k, out);
    if (L.isWin(w, mode)) { wins.add(k); continue; }
    const kill = () => { const kk = kills.get(k) || { n: 0, paper: 0 }; kk.n++; if (L.isFloor(L.at(w, s.c, s.r))) kk.paper++; kills.set(k, kk); };
    for (const a of angles) {
      if (a === s.a) continue;
      const n = move(B, s, a, opts);
      if (n === undefined) continue;   // trifold: a refused flap fold
      if (!n) { kill(); continue; }
      const nk = key(n);
      out.push([nk, 1]);
      if (!nodes.has(nk)) { nodes.set(nk, n); queue.push(n); }
    }
    if (!opts.noFlip) {
      const f = flipOf(B, s);
      if (f === null) kill();
      else if (f) { const nk = key(f); out.push([nk, 1]); if (!nodes.has(nk)) { nodes.set(nk, f); queue.push(f); } }
    }
    if (isTri(B) && s.face !== 2 && s.a === 0) for (const b of angles) {   // trifold: the flap, from a flat book
      const f = flapOf(B, s, b, opts);
      if (f === undefined) continue;
      if (f === null) { kill(); continue; }
      const nk = key(f); out.push([nk, 1]); if (!nodes.has(nk)) { nodes.set(nk, f); queue.push(f); }
    }
    for (const nb of L.neighbours(w, w.char, mode, B.shadowsAt(s.g, s.face, s.a))) {
      const n = C.stepTo(w, { c: s.c, r: s.r, a: s.a, face: s.face, g: s.g, ...(s.hc != null ? { hc: s.hc, hr: s.hr } : {}) }, nb, mode, B.shadowsAt(s.g, s.face, s.a), opts.still), nk = key(n);
      out.push([nk, 0]);
      if (!nodes.has(nk)) { nodes.set(nk, n); queue.push(n); }
    }
  }
  return { key, nodes, fwd, kills, wins, start: key(from) };
}

// min hinge moves from every node to a win (reverse 0-1 BFS); undefined = dead
function distToWin(g) {
  const rev = new Map();
  for (const [k, out] of g.fwd) for (const [nk, h] of out) { if (!rev.has(nk)) rev.set(nk, []); rev.get(nk).push([k, h]); }
  const d = new Map(); const dq = [];
  for (const w of g.wins) { d.set(w, 0); dq.push(w); }
  while (dq.length) {
    const k = dq.shift(), dk = d.get(k);
    for (const [p, h] of rev.get(k) || []) {
      const nd = dk + h;
      if (!d.has(p) || d.get(p) > nd) { d.set(p, nd); h ? dq.push(p) : dq.unshift(p); }
    }
  }
  return { d, rev };
}

// cheapest path start -> win, cost = 1000 * hinge + 1 * step (fewest postures, then fewest steps)
function bestPath(g) {
  const dist = new Map([[g.start, 0]]), prev = new Map();
  const heap = [[0, g.start]];
  const push = (x) => { heap.push(x); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let l = 2 * i + 1, r = l + 1, m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  while (heap.length) {
    const [cost, k] = pop();
    if (cost > dist.get(k)) continue;
    if (g.wins.has(k)) {
      const path = []; for (let p = k; p != null; p = prev.get(p)) path.unshift(p);
      return { path, par: Math.floor(cost / 1000), steps: cost % 1000 };
    }
    for (const [nk, h] of g.fwd.get(k) || []) {
      const nc = cost + (h ? 1000 : 1);
      if (!dist.has(nk) || dist.get(nk) > nc) { dist.set(nk, nc); prev.set(nk, k); push([nc, nk]); }
    }
  }
  return null;
}

const solvableFrom = (B, from, angles = ANGLES, opts = {}) => { if (!from) return false; const g = explore(B, angles, from, opts); return g.wins.size > 0; };
// ch. 13: does a route found under another model survive on the real board B? (check.js survives, on gen's own move())
function survives(B, path) {
  if (!path || !B.start) return false;
  let cur = B.start;
  for (let i = 1; i < path.length; i++) {
    const p = path[i - 1], n = path[i];
    if (n.a !== p.a || n.face !== p.face) {
      let next;
      if (n.face !== p.face && n.a === p.a && (n.face === 1 || p.face === 1)) next = flipOf(B, cur);
      else if (p.face === 2 || n.face === 2 || n.face !== p.face) next = flapOf(B, cur, n.face === 2 ? n.a : n.face === 3 ? 180 : 0);
      else next = move(B, cur, n.a);
      if (!next) return false;
      cur = next;
    } else {
      const w = { ...wof(B, cur), char: { c: cur.c, r: cur.r } };
      if (!L.neighbours(w, w.char, L.modeOf(cur.a), B.shadowsAt(cur.g, cur.face, cur.a)).some((x) => x.c === n.c && x.r === n.r)) return false;
      cur = C.stepTo(w, cur, n, L.modeOf(cur.a), B.shadowsAt(cur.g, cur.face, cur.a));
    }
  }
  return L.isWin({ ...wof(B, cur), char: { c: cur.c, r: cur.r } }, L.modeOf(cur.a));
}
const collapse = (s) => [s.c, s.r, posture(s.a), s.face, s.g, s.hc, s.hr].join();

// walking closure of a node (same angle, same st)
function closure(g, k) {
  const seen = new Set([k]), q = [k];
  while (q.length) { const x = q.shift(); for (const [nk, h] of g.fwd.get(x) || []) if (!h && !seen.has(nk)) { seen.add(nk); q.push(nk); } }
  return [...seen];
}

// ---------- cheap metrics (one graph) ----------
function measure(level) {
  const B = prep(level);
  const out = { rows: B.h, cols: level.map[0].length, solvable: false };   // cols counts every page (12 with a third page)
  const all = level.map.join('');
  out.elements = [...all].filter((t) => ELEMENTS.includes(t)).length;
  out.voids = [...all].filter((t) => t === '-').length;
  out.paper = [...all].filter((t) => '.Sg'.includes(t)).length;
  out.counts = Object.fromEntries([...ELEMENTS].map((t) => [t, [...all].filter((x) => x === t).length]));
  // elements that never fire: a door with no key facing it (a wall in disguise), a key facing no door, ink facing paper
  out.unmatched = 0;
  const pages = level.map[0].length / L.N;
  for (const row of level.map) for (let q = 0; q < L.N; q++) for (let f = 0; f < pages - 1; f++) {
    const a = row[q], b = row[L.mirror(q) + f * L.N];
    // a left-page key / door / ink is matched if it meets its partner on either facing page
    const partner = (x) => (x === 'D' ? 'k' : x === 'k' ? 'D' : x === 'i' || x === 'I' ? '-' : null);
    if (partner(b) && row[q] !== partner(b)) out.unmatched++;
    if (partner(a) && f === 0 && ![...Array(pages - 1).keys()].some((ff) => row[L.mirror(q) + ff * L.N] === partner(a))) out.unmatched++;
  }
  out.goalFace = B.goal ? B.goal.face : null;
  if (!B.start || !B.goal) return out;
  const g = explore(B);
  out.states = g.nodes.size;
  const bp = bestPath(g);
  if (!bp) return out;
  out.solvable = true;
  out.par = bp.par; out.steps = bp.steps; out.len = bp.par + bp.steps;
  const states = bp.path.map((k) => g.nodes.get(k));
  out.closes = states.filter((s, i) => i > 0 && posture(s.a) === 'fold' && posture(states[i - 1].a) !== 'fold').length;
  out.flips = states.filter((s, i) => i > 0 && s.face !== states[i - 1].face && (s.face === 1 || states[i - 1].face === 1)).length;
  out.flapFolds = states.filter((s, i) => i > 0 && s.face === 3 && states[i - 1].face !== 3).length;   // trifold: presses of the flap onto the right page
  const hinge = (p, s) => p.a !== s.a || p.face !== s.face;
  out.solution = states.filter((s, i) => i === 0 || hinge(s, states[i - 1]) || i === states.length - 1 || hinge(states[i + 1], s))
    .map((s, i, arr) => `${C.stepLabel(s, arr[i - 1]).replace(/^(open|pop|fold)(\d+)/, (m, md, a) => posture(+a) + a)}@${s.c},${s.r}`).filter((x, i, arr) => x !== arr[i - 1]).join(' → ');
  const { d } = distToWin(g);
  // dead states (collapsed), dead basins ≥ 3
  const aliveC = new Set(), deadC = new Set();
  for (const [k, s] of g.nodes) (d.has(k) ? aliveC : deadC).add(collapse(s));
  for (const c of aliveC) deadC.delete(c);
  out.dead = deadC.size; out.deadFrac = +(deadC.size / (aliveC.size + deadC.size)).toFixed(2);
  const deadKeys = [...g.nodes.keys()].filter((k) => !d.has(k)), seen = new Set(); let basins = 0;
  const und = new Map();
  for (const [k, outs] of g.fwd) for (const [nk] of outs) { if (!und.has(k)) und.set(k, []); if (!und.has(nk)) und.set(nk, []); und.get(k).push(nk); und.get(nk).push(k); }
  for (const k0 of deadKeys) {
    if (seen.has(k0)) continue; seen.add(k0);
    const comp = new Set(), q = [k0];
    while (q.length) { const k = q.shift(); const c = collapse(g.nodes.get(k)); if (!aliveC.has(c)) comp.add(c); for (const n of und.get(k) || []) if (!d.has(n) && !seen.has(n)) { seen.add(n); q.push(n); } }
    if (comp.size >= 3) basins++;
  }
  out.deadEnds = basins;
  // decision points: before each hinge move of the solution, what else could the hinge have done?
  let wrong = 0, narrow = 0, fatal = 0, firstWrong = 0, good = [];
  for (let i = 1; i < bp.path.length; i++) {
    const a0 = g.nodes.get(bp.path[i - 1]), a1 = g.nodes.get(bp.path[i]);
    if (a0.a === a1.a && a0.face === a1.face) continue;
    const dmin = d.get(bp.path[i - 1]);
    const opts = new Map();   // collapsed landing -> class
    let kill = 0;
    const here = closure(g, bp.path[i - 1]);
    const hereCells = new Set(here.map((k) => { const s = g.nodes.get(k); return s.c + ',' + s.r; }));
    // a hinge move only counts as a plausible alternative when it does something: reaches a cell you could not
    // walk to already, or fires the stamp. Idle leans and a close that lands you where you stood are not moves.
    const dry = (gi) => B.G[gi].flat().join('').replace(/u/g, '~');   // ch. 13: melted water is not a board the player made — a lean that only melted ice is the same idea as any lean
    const folds = B.ice && !B.base.thaw;   // ch. 16 「融」: in spring the water never freezes back — a rest IS a board the player made, so two boards that differ in water are two ideas
    const waterOnly = (g1, g2) => folds && g1 !== g2 && dry(g1) === dry(g2);   // the two boards differ only in what is water right now
    const doesSomething = (nk) => { const n = g.nodes.get(nk); if ((n.g !== a0.g && !waterOnly(n.g, a0.g)) || n.face !== a0.face) return true; return closure(g, nk).some((k) => { const s = g.nodes.get(k); return !hereCells.has(s.c + ',' + s.r); }); };
    for (const x of here) {
      const kk = g.kills.get(x); if (kk) kill += kk.paper;
      for (const [nk, h] of g.fwd.get(x) || []) {
        if (!h) continue;
        const n = g.nodes.get(nk), cls = !d.has(nk) ? 'dead' : d.get(nk) === dmin - 1 ? 'good' : doesSomething(nk) ? 'wrong' : 'idle';
        // one idea = one option: "close while standing here" per landing stack; "lean" / "stand" regardless of angle; "turn"
        const gg = folds ? dry(n.g) : n.g;
        const cc = n.face !== a0.face ? `flip,${n.face},${gg}` : posture(n.a) === 'fold' ? `fold,${L.proj(n.c)},${n.r},${gg}` : `${posture(n.a)},${gg}`;
        if (!opts.has(cc) || cls === 'good') opts.set(cc, cls);
      }
    }
    for (const [cc, v] of opts) if (v === 'idle') opts.delete(cc);
    const nGood = [...opts.values()].filter((v) => v === 'good').length, nBad = opts.size - nGood;
    good.push(nGood); wrong += nBad; if (kill) fatal++;
    if (good.length === 1) firstWrong = nBad;
    if (nGood === 1) narrow++;
  }
  out.wrong = wrong; out.firstWrong = firstWrong; out.narrow = narrow; out.fatal = fatal; out.goodPerDecision = good.join('/');
  // the chapter's twists
  out.before = !solvableFrom(B, { ...B.start, g: B.press(0, 0) });
  out.made = states.some((s) => {
    if (s.g === 0 || posture(s.a) !== 'lean' || L.isFloor(L.at(wof(B, s), s.c, s.r))) return false;   // either page: under the left-bank lamp a glued stone makes a shadow on the lifted page (ch. 8)
    const src = B.shadowsAt(s.g, s.face, s.a).get(s.c + ',' + s.r);
    return src != null && src !== 'm' && !L.isOpaque(B.base.grid[s.r][L.colOf(wof(B, s), src, s.r)]);   // a rolled loose stone's shadow is made too; a bent shadow (ch. 15) has no column
  });
  out.ride = states.some((s, i) => i > 0 && s.a !== states[i - 1].a && !L.isFloor(L.at(wof(B, s), s.c, s.r)) && L.at(wof(B, s), s.c, s.r) !== 'A');
  out.glueFires = B.G.length > 1 && B.G.slice(1).some((grid) => grid.some((row, r) => row.some((t, c) => t === 'x' && B.base.grid[r][c] !== 'x')));
  out.needsGlue = all.includes('g') && !solvableFrom(prep({ ...level, map: level.map.map((r) => r.split('g').join('.')) }), B.start);
  out.needsTrifold = isTri(B) && !solvableFrom(B, B.start, ANGLES, { noFlap: true });   // ch. 12: unsolvable without the second crease
  out.needsFlip = pages > 2 && !isTri(B) && !solvableFrom(B, B.start, ANGLES, { noFlip: true });
  out.stepped15 = solvableFrom(B, B.start, STEPPED);
  out.needsPop = !solvableFrom(B, B.start, ANGLES.filter((a) => a < L.POP_MIN || a > L.POP_MAX));
  out.needsFold = !solvableFrom(B, B.start, ANGLES.filter((a) => a < L.FOLD_MIN));
  out.needsShade = !solvableFrom(B, B.start, ANGLES.filter((a) => a < L.SHADE_MIN || a >= L.FOLD_MIN));
  out.needsKey = all.includes('k') && !solvableFrom(prep({ ...level, map: level.map.map((r) => r.split('k').join('.')) }), B.start);
  out.needsInk = all.includes('i') && !solvableFrom(prep({ ...level, map: level.map.map((r) => r.split('i').join('.')) }), B.start);
  out.needsWet = all.includes('I') && !solvableFrom(prep({ ...level, map: level.map.map((r) => r.split('I').join('.')) }), B.start);   // ch. 7: the wet ink dried into paper
  const lamp = (level.lamp || GEN_DEFAULTS.lamp || 'R');
  out.needsLamp = lamp !== 'R' && !solvableFrom(prep({ ...level, lamp: 'R' }), B.start);   // ch. 8: the lamp back on the right bank
  if (all.includes('r')) { const bf = bestPath(explore(B, ANGLES, B.start, { noFro: true })); out.needsFro = !bf || bf.par > bp.par; }   // ch. 11: unsolvable, or dearer, when only a press buys a pass
  if (all.includes('r')) { const bh = bestPath(explore(B, ANGLES, B.start, { openPass: true })); out.needsHover = !bh || bh.par > bp.par; }   // ch. 11: unsolvable, or dearer, when every opening rolls
  out.needsGate = all.includes('A') && !solvableFrom(prep({ ...level, map: level.map.map((r) => r.split('A').join('.')) }), B.start);   // ch. 8: the gate laid down as paper
  out.needsRoll = all.includes('r') && !solvableFrom(prep({ ...level, map: level.map.map((r) => r.split('r').join('x')) }), B.start);   // ch. 9: the loose stones glued down
  out.needsCrane = all.includes('h') && !solvableFrom(prep({ ...level, map: level.map.map((r) => r.split('h').join('.')) }), B.start);   // ch. 10: the cranes unfolded into paper
  // vol. 5 ch. 19 「封」 (docs/design-ch19.md §1): needsSeal — the reader for whom the wax is plain paper finds no route, a dearer one, or one that fails on the real board
  if (all.includes('s')) { const Bs = prep({ ...level, map: level.map.map((r) => r.split('s').join('.')) }), gs = explore(Bs), bps = bestPath(gs); out.needsSeal = !bps || bps.par > bp.par || !survives(B, bps.path.map((k) => gs.nodes.get(k))); }
  // vol. 4 ch. 13 「冰」 (docs/design-ch13.md): needsIce — the player who reads ice as paper (it never melts) finds no route, a dearer
  // one, or one that drowns on the real board; needsShelter — the player for whom shadows do not protect the ice finds none or a dearer one
  if (all.includes('~')) {
    const Bp = prep({ ...level, map: level.map.map((r) => r.split('~').join('.')) }), gp = explore(Bp), bpp = bestPath(gp);
    out.needsIce = !bpp || bpp.par > bp.par || !survives(B, bpp.path.map((k) => gp.nodes.get(k)));
    const bs = bestPath(explore(B, ANGLES, B.start, { noShelter: true })); out.needsShelter = !bs || bs.par > bp.par;
    //   rests    – hinge moves of the solution that come to rest in the lamp window (each one melts)
    //   melts    – ice squares the solution's rests melted (water made on purpose)
    //   shelters – rests at which the figure stands on ICE that a shadow covers (the umbrella)
    out.rests = 0; out.melts = 0; out.shelters = 0;
    for (let i = 1; i < states.length; i++) {
      const p = states[i - 1], s = states[i];
      if (p.a === s.a || p.face !== s.face || !L.lit(s.a)) continue;
      out.rests++;
      const w = wof(B, s), gA = B.G[s.g], gB = B.G[B.melt(p.g, p.face, s.a, false)];   // the melt alone (without the roll) would under-count; count water that is new in s.g
      let n = 0; for (let r = 0; r < B.h; r++) for (let c = 0; c < gA[r].length; c++) if (gA[r][c] === 'u' && B.G[p.g][r][c] !== 'u') n++;
      out.melts += n;
      if (L.at(w, s.c, s.r) === '~' && B.shadowsAt(s.g, s.face, s.a).has(s.c + ',' + s.r)) out.shelters++;
    }
    // vol. 4 ch. 14 「滑」 (docs/design-ch14.md): needsSlide — the ch. 9 reader (on ice a loose stone rolls one square and stops)
    // finds no route, a dearer one, or one that fails on the real board.
    //   slides – hinge moves of the solution in which a loose stone slid across ice (one or more ice squares)
    //   sinks  – hinge moves of the solution in which a loose stone sank (in water, or through the last ice before a block)
    //   brakes – hinge moves of the solution in which the figure's body decided where a stone sank (the roll with her there sinks a stone the roll without her would not sink there)
    if (all.includes('r')) {
      const gs = explore(B, ANGLES, B.start, { noSlide: true }), bs2 = bestPath(gs);
      out.needsSlide = !bs2 || bs2.par > bp.par || !survives(B, bs2.path.map((k) => gs.nodes.get(k)));
      out.slides = 0; out.sinks = 0; out.brakes = 0;
      for (let i = 1; i < states.length; i++) {
        const p = states[i - 1], s = states[i];
        if (p.face !== s.face || p.a === s.a || !L.passes(p.a, s.a)) continue;
        const w0 = { ...B.world(p.g, p.face), grid: B.G[p.g].map((row) => row.slice()) };
        const ev = L.roll(w0, { c: p.c, r: p.r });
        if (ev.some((e) => e.slid > 0)) out.slides++;
        if (ev.some((e) => e.sank)) out.sinks++;
        const w1 = { ...B.world(p.g, p.face), grid: B.G[p.g].map((row) => row.slice()) };
        const free = L.roll(w1, null);
        if (ev.some((e) => e.sank && !free.some((f) => f.sank && f.cells[1].c === e.cells[1].c && f.cells[1].r === e.cells[1].r))) out.brakes++;
      }
    }
  }
  // vol. 4 ch. 16 「融」 (docs/design-ch16.md): needsThaw — the ch. 13 reader, for whom the water freezes back at every flat and every
  // press, finds no route, a dearer one, or one that fails on the real board (spring: nothing freezes back).
  if (level.thaw) {
    const Bt = prep({ ...level, thaw: false }), gt = explore(Bt), bpt = bestPath(gt);
    out.needsThaw = !bpt || bpt.par > bp.par || !survives(B, bpt.path.map((k) => gt.nodes.get(k)));
  }
  // vol. 5 ch. 17 「应」 (docs/design-vol5.md §1.1): needsReply — the vol. 1–4 reader (she stands on G) finds no route, a dearer one, or one
  // that fails on the real board; waits — steps of the solution she could not answer (the only way walking changes the distance)
  if (level.reply) {
    const gr = explore(B, ANGLES, B.start, { still: true }), bpr = bestPath(gr);
    out.needsReply = !bpr || bpr.par > bp.par || !survives(B, bpr.path.map((k) => gr.nodes.get(k)));
    out.waits = states.filter((s, i) => i > 0 && s.a === states[i - 1].a && s.face === states[i - 1].face && (s.c !== states[i - 1].c || s.r !== states[i - 1].r) && s.hc === states[i - 1].hc && s.hr === states[i - 1].hr).length;
    // vol. 5 ch. 18 「渡」: the ch. 17 reader's models — she does not ride (needsHerRide), cranes do not carry her (needsHerFly), a closed
    // step never changes her page (needsSwap): no route, a dearer one, or one that fails on the real board. herRides / herFlies / swaps
    // count the solution's hinge moves that carried her and the closed steps that changed her page.
    const model = (o) => { const gm = explore(B, ANGLES, B.start, o), bpm = bestPath(gm); return !bpm || bpm.par > bp.par || !survives(B, bpm.path.map((k) => gm.nodes.get(k))); };
    if ((level.lamp || '').includes('L') || all.includes('r')) out.needsHerRide = model({ noHerRide: true }); if (all.includes('h')) out.needsHerFly = model({ noHerFly: true }); out.needsSwap = model({ still: 'swap' });
    if (all.includes('s')) out.needsPass = model({ still: 'meet' });   // ch. 19 「封」: the ch. 18 reader ("the same square is a meeting") — no route, a dearer one, or one that passes on the real board
    out.herRides = states.filter((s, i) => i > 0 && s.a !== states[i - 1].a && s.face === states[i - 1].face && s.a < L.FOLD_MIN && (s.hc !== states[i - 1].hc || s.hr !== states[i - 1].hr)).length;
    out.swaps = states.filter((s, i) => i > 0 && s.a === states[i - 1].a && s.face === states[i - 1].face && (s.c !== states[i - 1].c || s.r !== states[i - 1].r) && s.hc != null && L.isRight(s.hc) !== L.isRight(states[i - 1].hc)).length;
  }
  // vol. 4 ch. 15 「镜」 (docs/design-ch15.md): needsMirror — the player who reads the mirror as a plain stone (the shadow lands on it and
  // stops) finds no route, a dearer one, or one that fails on the real board. bends — rests of the solution at which the figure's
  // square (or the ice she stands on) is a bent-shadow square: the umbrella is the mirror's column, not the stone's.
  if (all.includes('m')) {
    const Bm = prep({ ...level, map: level.map.map((r) => r.split('m').join('x')) }), gm = explore(Bm), bpm = bestPath(gm);
    out.needsMirror = !bpm || bpm.par > bp.par || !survives(B, bpm.path.map((k) => gm.nodes.get(k)));
    out.bends = states.filter((s, i) => i > 0 && (s.a !== states[i - 1].a || s.face !== states[i - 1].face) && L.lit(s.a) && B.shadowsAt(s.g, s.face, s.a).get(s.c + ',' + s.r) === 'm').length;
  }
  // ch. 10: presses in the solution that carried the figure to the other page on a crane (a close or a turn after which it stands on the other page)
  out.carries = states.filter((s, i) => i > 0 && (s.a !== states[i - 1].a || s.face !== states[i - 1].face) && posture(s.a) === 'fold' && L.isRight(s.c) !== L.isRight(states[i - 1].c)).length;
  // ch. 9: hinge moves in the solution that rolled a stone (the grid changed before any press), and those that dropped one into a gap
  const gridSigOf = (g) => B.G[g].flat().join('');
  out.rolls = 0; out.fills = 0;
  for (let i = 1; i < states.length; i++) {
    const p = states[i - 1], s = states[i];
    if (p.face !== s.face || p.a === s.a || !L.passes(p.a, s.a)) continue;
    const g1 = B.roll(p.g, p.face, { c: p.c, r: p.r });
    if (gridSigOf(g1) === gridSigOf(p.g)) continue;
    out.rolls++;
    if ([...gridSigOf(p.g)].some((t, k) => t === '-' && gridSigOf(g1)[k] === '.')) out.fills++;
  }
  // ch. 11 「来回」 (docs/design-ch11.md): passes are a resource spent apart from closes.
  //   passes – hinge moves in the solution that take the lifted page through upright (every one rolls the loose stones)
  //   fros   – a lean that comes back: two consecutive hinge moves that both pass upright with NO press between them and
  //            neither end closed (lean → flat, or flat → lean → flat). Looks like nothing happened; rolled everything twice.
  const hingeIx = []; for (let i = 1; i < states.length; i++) if (states[i].face === states[i - 1].face && states[i].a !== states[i - 1].a) hingeIx.push(i);
  const isPass = (i) => L.passes(states[i - 1].a, states[i].a);
  out.passes = hingeIx.filter(isPass).length;
  out.fros = 0;
  for (let k = 0; k + 1 < hingeIx.length; k++) {
    const i = hingeIx[k], j = hingeIx[k + 1];
    if (!isPass(i) || !isPass(j)) continue;
    if (posture(states[i - 1].a) === 'fold' || posture(states[i].a) === 'fold' || posture(states[j].a) === 'fold') continue;
    if (states.slice(i, j).some((s, x, arr) => x > 0 && s.face !== arr[x - 1].face)) continue;   // a turn between them is a press
    out.fros++; k++;   // the pair is spent
  }
  // which page switches: the solution lands on the other page after an open (land() chose the far page)
  out.pageSwitches =states.filter((s, i) => i > 0 && L.isRight(s.c) !== L.isRight(states[i - 1].c) && posture(states[i - 1].a) !== 'fold' && posture(s.a) !== 'fold').length;
  // v3 (docs/difficulty-v3.md §3.2): what one glance at the board cannot settle.
  //   phases  – presses (closes, turns) in the solution that CHANGE the grid: each is a board the player must imagine,
  //             not read. Two-page letters can never exceed 1 (a press is idempotent after the first), three-page ones can.
  //   configs – distinct closed-book configurations (grid, face) the solution closes or turns into: how many different
  //             stack / crush maps must be held at once.
  //   backs   – closes made standing on the facing page directly over a left-page stone (a stone's back): the stack is
  //             marked blocked on every map, yet you are inside it. The rule consequence that stopped the owner (暗一, 暗三).
  const presses = states.map((s, i) => i > 0 && C.pressed(states[i - 1], s) ? i : -1).filter((i) => i > 0);   // closes, turns, trifold flap folds
  const gridSig = (g) => B.G[g].flat().join('').replace(/u/g, '~');   // grid 1 may equal grid 0 in content (check.js keeps "has been closed" apart); ch. 13: water is not a phase
  // a press changed the grid: judged against the board after the roll of the same sweep (ch. 9), so a roll alone is not a phase
  const rolledBefore = (i) => { const p = states[i - 1], s = states[i]; return s.face === p.face && p.a !== s.a && L.passes(p.a, s.a) ? B.roll(p.g, p.face, { c: p.c, r: p.r }) : p.g; };
  out.phases = presses.filter((i) => gridSig(states[i].g) !== gridSig(rolledBefore(i))).length;
  // configurations are keyed on the board the player closes FROM (grid before the press + face): two closes on a
  // two-page letter whose first press changed the board count as two
  out.configs = new Set(presses.map((i) => gridSig(states[i - 1].g) + ',' + states[i].face)).size;
  out.backs = presses.filter((i) => { const p = states[i - 1], s = states[i]; return s.face === p.face && L.isRight(p.c) && L.at(wof(B, p), L.mirror(p.c), p.r) === 'x'; }).length;
  //   stackSwitches – page changes while walking the closed book (land()): which page you are on is history, not on any map
  out.stackSwitches = states.filter((s, i) => i > 0 && s.a === states[i - 1].a && s.face === states[i - 1].face && posture(s.a) === 'fold' && L.isRight(s.c) !== L.isRight(states[i - 1].c)).length;
  return out;
}

// ---------- expensive metrics: what each element and cell is for ----------
function roles(level, m) {
  const base = m || measure(level);
  if (!base.solvable) return { noise: 0, blockers: 0, loadBearing: 0, irrelevant: 0, reuse: 0, decoys: [], traps: [], fakeTraps: [] };
  const rows = level.map.map((r) => r.split(''));
  const variant = (edits) => { const g = rows.map((r) => [...r]); for (const [c, r, t] of edits) g[r][c] = t; return { map: g.map((r) => r.join('')), ...(level.trifold ? { trifold: true } : {}), ...(level.thaw ? { thaw: true } : {}), ...(level.reply ? { reply: true } : {}), ...(level.lamp && level.trap ? { lamp: level.lamp } : {}) }; };   // NOTE: variants have always dropped `lamp` (the ch. 8 levels gate / twolamps / still were measured against lamp-R variants: their true noise is 1 / 3 / 2). Fixing it for every level is a ch. 8 retune (HANDOFF); levels that declare traps opt into the correct, lamp-carrying variant
  const verdict = (x) => x.solvable ? (x.par === base.par ? (x.steps === base.steps ? 'same' : x.steps < base.steps ? 'shorter' : 'longer') : x.par < base.par ? 'shorter' : 'longer') : 'broken';
  // verdict reads only solvable / par / steps: measure()'s first graph and best path, without the rest of measure()
  const quick = (v) => { const B = prep(v); if (!B.start || !B.goal) return { solvable: false }; const bp = bestPath(explore(B)); return bp ? { solvable: true, par: bp.par, steps: bp.steps } : { solvable: false }; };
  const same = (v) => verdict(quick(v));
  // ch. 14 (design-ch14.md §3.2): a level may declare `trap: ['g@1,0', …]` — pieces that ARE the trap. A trap never changes the
  // shortest solution (that is what a trap is), so roles() would count it as noise. A declared piece is exempt only when the
  // board without it proves it was a trap: tempting — a plausible-but-wrong hinge move at a decision point of the solution
  // disappears (wrong drops); and fatal or irreversible — a crush from paper, a dead basin or the `before` twist disappears
  // with it. Declared pieces that fail this are counted as noise AND reported in fakeTraps (check.js fails the level).
  const declared = new Set(level.trap || []);
  const isTrap = (x) => x.wrong < base.wrong && (x.fatal < base.fatal || x.deadEnds < base.deadEnds || (base.before && !x.before));
  let noise = 0, blockers = 0, loadBearing = 0; const decoys = [], traps = [], fakeTraps = [];
  const seenP = new Set();
  for (let r = 0; r < rows.length; r++) for (let c = 0; c < rows[r].length; c++) {
    const t = rows[r][c];
    if (!ROLE_TILES.includes(t)) continue;
    let edits = [[c, r, '.']];
    if (t === 'p') { if (seenP.has(r)) continue; seenP.add(r); edits = [[L.N - 1, r, '.'], [L.N, r, '.']]; }
    const tag = `${t}@${c},${r}`, x = quick(variant(edits)), v = verdict(x);
    if (v === 'broken' || v === 'longer') loadBearing++;
    else if (v === 'shorter') blockers++;
    else if (declared.has(tag) && isTrap(measure(variant(edits)))) traps.push(tag);
    else { noise++; decoys.push(tag); if (declared.has(tag)) fakeTraps.push(tag); }
  }
  for (const tag of declared) if (!traps.includes(tag) && !fakeTraps.includes(tag)) fakeTraps.push(tag + '(not a decoy)');   // declared but load-bearing, a blocker, or not on the board: the declaration is wrong either way
  // cells that carry nothing: turning them into a void changes neither the solution's length nor its existence
  let irrelevant = 0;
  for (let r = 0; r < rows.length; r++) for (let c = 0; c < rows[r].length; c++) {
    const t = rows[r][c];
    if ('-SG'.includes(t)) continue;
    if (t === 'p') continue;   // counted above
    if (traps.includes(`${t}@${c},${r}`)) continue;   // a verified trap piece carries (the wrong line it makes), even though the shortest solution does not touch it
    if (same(variant([[c, r, '-']])) === 'same') irrelevant++;
  }
  // stones that play two roles in the solution: a shadow you walk + a wall / crush / glued stone
  const B = prep(level), g = explore(B), bp = bestPath(g), states = bp.path.map((k) => g.nodes.get(k));
  const stoneRoles = new Map();
  const add = (c, r, role) => { const k = c + ',' + r; if (!stoneRoles.has(k)) stoneRoles.set(k, new Set()); stoneRoles.get(k).add(role); };
  // a stone that is not where it started in some pressed grid was moved by glue (roles are keyed by original grid cells)
  for (const grid of B.G.slice(1)) grid.forEach((row, r) => row.forEach((t, c) => { if (B.base.grid[r][c] === 'x' && t !== 'x') add(c, r, 'moved'); }));
  // where a stone seen at visible column c (face f) originally stood: there, or on the page it was glued from
  const origin = (c, r, f) => { const a = act(c, f); if (L.isOpaque(B.base.grid[r][a])) return a; for (let k = a + 1; k < a + L.N && B.base.grid[r][k] != null; k++) if (B.base.grid[r][k] === 'r') return k; const m = L.mirror(c); return L.isOpaque(B.base.grid[r][m]) ? m : act(m, f); };
  for (let i = 0; i < states.length; i++) {
    const s = states[i], w = wof(B, s);
    if (posture(s.a) === 'lean' && !L.isRight(s.c) && !L.isFloor(L.at(w, s.c, s.r))) {
      const src = B.shadowsAt(s.g, s.face, s.a).get(s.c + ',' + s.r);
      if (src != null && src !== 'm') add(origin(src, s.r, s.face), s.r, 'shadow');
      else if (src === 'm') { let r = s.r - 1; while (r >= 0 && !L.isBlock(L.at(w, s.c, r))) r--; if (r >= 0 && L.at(w, s.c, r) === 'm') add(origin(s.c, r, s.face), r, 'shadow'); }   // ch. 15: the first block above her is the mirror that bends the shadow she stands in
    }
    if (posture(s.a) === 'fold') {   // stones in the stack beside the path are walls
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const q = L.proj(s.c) + dc, r = s.r + dr;
        if (q < 0 || q >= L.N || r < 0 || r >= B.h) continue;
        for (const cc of [q, L.mirror(q)]) if (L.isOpaque(L.at(w, cc, r))) add(origin(cc, r, s.face), r, 'wall');
      }
    }
    if (!L.isRight(s.c) && posture(s.a) !== 'fold' && L.isOpaque(L.at(w, L.mirror(s.c), s.r))) add(origin(L.mirror(s.c), s.r, s.face), s.r, 'crush');
  }
  const reuse = [...stoneRoles.values()].filter((v) => v.size >= 2).length;
  return { noise, blockers, loadBearing, irrelevant, reuse, decoys, traps, fakeTraps, stoneRoles: Object.fromEntries([...stoneRoles].map(([k, v]) => [k, [...v].join('+')])) };
}

function full(level, withV2 = true) {
  const m = measure(level);
  const r = m.solvable ? roles(level, m) : {};
  let v2 = null;
  if (withV2) try { const a = C.analyse(level); if (a) v2 = { score: a.score, tier: a.tier, greedy: a.greedy, forks: a.forks }; } catch (e) { v2 = null; }
  return { ...m, ...r, v2 };
}

// ---------- fitness ----------
function fitness(level, opts, m) {
  m = m || measure(level);
  if (!m.solvable) return -1000 + (m.states || 0) * 0.05;
  const needOne = (n) => n === 'glue' ? m.glueFires || m.needsGlue : n === 'shade' ? m.needsShade : n === 'ride' ? m.ride : n === 'made' ? m.made : n === 'roll' ? m.needsRoll : n === 'crane' ? m.needsCrane
    : n === 'pop' ? m.needsPop : n === 'key' ? m.needsKey : n === 'ink' ? m.needsInk : n === 'wet' ? m.needsWet : n === 'lamp' ? m.needsLamp : n === 'gate' ? m.needsGate : n === 'fold' ? m.needsFold : n === 'flip' ? m.needsFlip : n === 'trifold' ? m.needsTrifold : n === 'ice' ? m.needsIce : n === 'shelter' ? m.needsShelter : n === 'slide' ? m.needsSlide : n === 'brake' ? (m.brakes || 0) >= 1 : n === 'mirror' ? m.needsMirror : n === 'bend' ? (m.bends || 0) >= 1 : n === 'thaw' ? m.needsThaw : n === 'reply' ? m.needsReply : n === 'wait' ? (m.waits || 0) >= 1 : n === 'herride' ? m.needsHerRide : n === 'herfly' ? m.needsHerFly : n === 'swap' ? m.needsSwap : n === 'seal' ? m.needsSeal : n === 'pass' ? m.needsPass : true;
  const need = String(opts.need).split('+').every(needOne);
  // vol. 1 constraints (postmortem §6): --nodead no dead state anywhere; --noride the minimal solution never rides a shadow
  // (3-3 comes before the ride is taught); --minlen reject short boards early
  const vol1 = (opts.nodead && m.dead > 0) || (opts.noride && m.ride) || (opts.matched && m.unmatched > 0)
    || (opts.goalT && m.goalFace !== 1) || (opts.minflips && (m.flips || 0) < opts.minflips);
  // v3 floors (difficulty-v3.md): --phases N grid-changing presses, --backs N closes from a stone's back, --configs N closed configurations
  const v3 = (opts.phases && m.phases < opts.phases) || (opts.backs && m.backs < opts.backs) || (opts.configs && m.configs < opts.configs) || (opts.switches && m.stackSwitches < opts.switches) || (opts.mincloses && m.closes < opts.mincloses)
    || (opts.rolls && (m.rolls || 0) < opts.rolls) || (opts.fills && (m.fills || 0) < opts.fills) || (opts.carries && (m.carries || 0) < opts.carries) || (opts.fros && (m.fros || 0) < opts.fros)   // ch. 11: --fros N leans that come back without a press
    || (opts.shelters && (m.shelters || 0) < opts.shelters)   // ch. 13: --shelters N rests on ice under a shadow
    || (opts.slides && (m.slides || 0) < opts.slides) || (opts.sinks && (m.sinks || 0) < opts.sinks) || (opts.brakes && (m.brakes || 0) < opts.brakes) || (opts.bends && (m.bends || 0) < opts.bends);   // ch. 14: --slides / --sinks / --brakes N; ch. 15: --bends N
  if (m.par > opts.par || m.closes > opts.closes || !m.stepped15 || !need || m.par < opts.minpar || vol1 || v3) return -500 + m.par * 10 + Math.min(m.steps, 10) + 5 * (m.phases || 0) + 5 * (m.backs || 0);
  let f = 12 * m.par + 2 * Math.min(m.steps, 14) - 1.5 * Math.max(0, m.steps - 16);
  f += 8 * Math.min(m.phases, 3) + 8 * Math.min(m.backs, 2) + 3 * Math.min(m.configs, 3) + 4 * Math.min(m.stackSwitches, 4);   // v3: imagined boards, stone's backs, held configurations
  f += 4 * Math.min(m.wrong, 10) + 3 * Math.min(m.firstWrong, 4);
  f += 6 * Math.min(m.deadEnds, 2) + 6 * (m.deadFrac >= 0.15 && m.deadFrac <= 0.7 ? 1 : 0);
  f += 8 * (m.before ? 1 : 0) + 6 * (m.made ? 1 : 0) + 3 * (m.ride ? 1 : 0) + 3 * Math.min(m.fatal, 2) + 3 * Math.min(m.pageSwitches, 2);
  f += 4 * Math.min(m.rolls || 0, 3) + 3 * Math.min(m.fills || 0, 2);   // ch. 9: rolls the player must count, stones that became bridges
  f += 5 * Math.min(m.fros || 0, 2);   // ch. 11: a lean that comes back is the cheapest way to buy two passes — and looks like nothing
  f += 5 * Math.min(m.shelters || 0, 2) + 2 * Math.min(m.rests || 0, 3);   // ch. 13: rests under an umbrella; rests the player must choose
  f += 3 * Math.min(m.slides || 0, 2) + 4 * Math.min(m.sinks || 0, 2) + 5 * Math.min(m.brakes || 0, 1);   // ch. 14: slides the player must follow to the end; stones sunk into paper; the body as the brake
  f += 5 * Math.min(m.bends || 0, 2);   // ch. 15: rests on a bent shadow
  f += 4 * m.narrow;
  f -= 3 * Math.max(0, m.elements - opts.elements) + 0.6 * m.elements + 0.3 * Math.max(0, m.paper - 12);
  if (opts.maxvoid) f -= 60 * Math.max(0, m.voids / (m.rows * m.cols) - opts.maxvoid);   // a board that is mostly gap reads in a glance (§1.1)
  if (opts.minlen) f -= 5 * Math.max(0, opts.minlen - m.len);   // soft: the tier's solution-length floor
  if (opts.maxlen) f -= 5 * Math.max(0, m.len - opts.maxlen);   // soft: an easy level must stay easy
  f -= 8 * m.unmatched;   // a locked door with no key is a wall pretending to be a puzzle
  return f;
}

// ---------- search ----------
function rng(seed) { let t = seed >>> 0; return () => { t += 0x6d2b79f5; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; }; }

function randomBoard(R, rows, tiles, opts) {
  const g = [], W = L.N * (opts && opts.trifold ? 3 : (opts && opts.pages) || 2);   // ch. 12: --trifold = 12 columns on two creases
  for (let r = 0; r < rows; r++) { g.push([]); for (let c = 0; c < W; c++) g[r].push(R() < 0.4 ? '-' : R() < 0.75 ? '.' : tiles[Math.floor(R() * tiles.length)]); }
  fixPairs(g, R); if (opts && opts.leftx) leftOnly(g);
  // the start is on the first spread (left or right page); the goal may be on the third page
  const place = (t, w) => { for (;;) { const c = Math.floor(R() * w), r = Math.floor(R() * rows); if (!'SGp'.includes(g[r][c])) { g[r][c] = t; return; } } };
  place('S', 2 * L.N); place('G', W);
  return { map: g.map((r) => r.join('')), ...(opts && opts.trifold ? { trifold: true } : {}) };
}
function fixPairs(g, R) {   // pop-up tabs only as pairs across the crease: left column 3 with column 4 (and column 8, the third page's crease column)
  const W = g[0].length, creases = [L.N, ...(W > 2 * L.N ? [2 * L.N] : [])];
  for (let r = 0; r < g.length; r++) {
    for (let c = 0; c < W; c++) if (g[r][c] === 'p' && c !== L.N - 1 && !creases.includes(c)) g[r][c] = '.';
    const a = g[r][L.N - 1] === 'p', bs = creases.map((c) => g[r][c] === 'p');
    if (a && !bs.some(Boolean)) { if (R() < 0.5) g[r][creases[Math.floor(R() * creases.length)]] = 'p'; else g[r][L.N - 1] = '.'; }
    else if (!a && bs.some(Boolean)) { if (R() < 0.5) g[r][L.N - 1] = 'p'; else creases.forEach((c) => { if (g[r][c] === 'p') g[r][c] = '.'; }); }
  }
}
function leftOnly(g) {   // --leftx: stones only on the left page (chapters 1–2: no shadows, no crush before chapter 3 teaches them)
  for (const row of g) for (let c = L.N; c < 2 * L.N; c++) if (row[c] === 'x') row[c] = '.';
}
function mutate(level, R, tiles, opts) {
  const g = level.map.map((r) => r.split(''));
  const rows = g.length, W = g[0].length;
  const pick = (w = W) => [Math.floor(R() * w), Math.floor(R() * rows)];
  const k = R();
  if (k < 0.6) {           // repaint one cell
    const [c, r] = pick(); if ('SG'.includes(g[r][c])) return mutate(level, R, tiles, opts);
    const u = R(); g[r][c] = u < 0.35 ? '.' : u < 0.6 ? '-' : tiles[Math.floor(R() * tiles.length)];
  } else if (k < 0.8) {    // swap two cells
    const [c1, r1] = pick(), [c2, r2] = pick(); [g[r1][c1], g[r2][c2]] = [g[r2][c2], g[r1][c1]];
  } else {                 // move S or G
    const t = R() < 0.5 ? 'S' : 'G';
    for (let r = 0; r < rows; r++) for (let c = 0; c < W; c++) if (g[r][c] === t) g[r][c] = '.';
    const [c, r] = pick(t === 'S' ? 2 * L.N : W); if ('SG'.includes(g[r][c])) return mutate(level, R, tiles, opts); g[r][c] = t;
  }
  fixPairs(g, R); if (opts && opts.leftx) leftOnly(g);
  const flat = g.flat();
  if (flat.filter((t) => t === 'S').length !== 1 || flat.filter((t) => t === 'G').length !== 1) return mutate(level, R, tiles, opts);
  return { map: g.map((r) => r.join('')), ...(level.trifold ? { trifold: true } : {}) };
}

function search(opts) {
  const R = rng(opts.seed);
  const tiles = opts.tiles.split('').filter((t) => !'SG'.includes(t));
  const archive = new Map();
  const seedLevel = opts.from ? (String(opts.from).includes(',') ? { map: String(opts.from).split(','), ...(opts.trifold ? { trifold: true } : {}) } : LEVELS.find((l) => l.id === opts.from)) : null;
  if (opts.from && !seedLevel) throw new Error('no level ' + opts.from);
  let evals = 0;
  const t0 = Date.now();
  for (let rs = 0; rs < opts.restarts; rs++) {
    let cur = seedLevel ? { map: [...seedLevel.map], ...(seedLevel.trifold ? { trifold: true } : {}) } : randomBoard(R, opts.rows, tiles, opts);
    let curF = fitness(cur, opts); evals++;
    let T = 6;
    for (let it = 0; it < opts.iters; it++) {
      const cand = mutate(cur, R, tiles, opts);
      const m = measure(cand), f = fitness(cand, opts, m); evals++;
      if (f >= curF || R() < Math.exp((f - curF) / T)) { cur = cand; curF = f; }
      if (f > 0) { const sig = cand.map.join('|'); if (!archive.has(sig)) archive.set(sig, { level: cand, f, m }); }
      T = Math.max(0.5, T * 0.9995);
    }
    process.stderr.write(`restart ${rs + 1}/${opts.restarts}: best so far ${[...archive.values()].reduce((b, x) => Math.max(b, x.f), -1e9).toFixed(1)}, ${archive.size} kept, ${evals} evals, ${((Date.now() - t0) / 1000).toFixed(0)}s\n`);
  }
  // expensive re-rank: decoys and irrelevant cells cost; keep diverse signatures
  const cands = [...archive.values()].sort((a, b) => b.f - a.f).slice(0, opts.top * (opts.polish ? 3 : 6));
  for (const x of cands) {
    if (opts.polish) { const p = polish(x.level, opts); x.level = p.level; x.m = p.m; x.f = p.f; }
    x.r = roles(x.level, x.m); x.F = x.f - 4 * x.r.noise - 0.8 * x.r.irrelevant + 4 * Math.min(x.r.reuse, 2);
  }
  cands.sort((a, b) => b.F - a.F);
  const out = [], seenSig = new Set();
  for (const x of cands) {
    const sig = x.level.map.join('|');
    if (seenSig.has(sig)) continue;
    seenSig.add(sig); out.push(x);
    if (out.length >= opts.top) break;
  }
  return out;
}

// ---------- polish: strip what carries nothing, keep the line of play ----------
// Greedily turns irrelevant paper into void and noise elements into paper while the fitness does not drop
// (so traps that make dead basins stay; clutter that only makes the board busier goes).
function polish(level, opts) {
  const tri = level.trifold ? { trifold: true } : {};
  let cur = { map: [...level.map], ...tri }, m = measure(cur), f = fitness(cur, opts, m);
  const sol = m.solution;
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    const rows = cur.map.map((r) => r.split(''));
    for (let r = 0; r < rows.length; r++) for (let c = 0; c < rows[r].length; c++) {
      const t = rows[r][c];
      if ('-SGp'.includes(t)) continue;
      const g = cur.map.map((x) => x.split(''));
      g[r][c] = ELEMENTS.includes(t) ? '.' : '-';
      const cand = { map: g.map((x) => x.join('')), ...tri }, cm = measure(cand);
      if (!cm.solvable || cm.solution !== sol) {
        if (!ELEMENTS.includes(t) || !cm.solvable) continue;
        g[r][c] = '-'; const cand2 = { map: g.map((x) => x.join('')), ...tri }, cm2 = measure(cand2);
        if (!cm2.solvable || cm2.solution !== sol) continue;
        const f2 = fitness(cand2, opts, cm2); if (f2 + 0.01 < f) continue;
        cur = cand2; m = cm2; f = f2; changed = true; continue;
      }
      const cf = fitness(cand, opts, cm);
      if (cf + 0.01 < f) continue;   // the cell was doing work (a trap, a wrong turn)
      cur = cand; m = cm; f = cf; changed = true;
    }
    if (!changed) break;
  }
  return { level: cur, m, f };
}

// ---------- printing ----------
function fmt(level, m, r, F) {
  const lines = [];
  lines.push(`  { id: 'TODO', tier: 'TODO', ${level.lamp || GEN_DEFAULTS.lamp ? `lamp: '${level.lamp || GEN_DEFAULTS.lamp}', ` : ''}map: [`);
  for (const row of level.map) lines.push(`      '${row}',`);
  lines.push('  ] },');
  lines.push(`  // par ${m.par} steps ${m.steps} len ${m.len} closes ${m.closes}${m.flips ? ' flips ' + m.flips : ''} | wrong ${m.wrong} (first ${m.firstWrong}) narrow ${m.narrow}/${m.par} fatal ${m.fatal} | dead ${m.dead} (${m.deadFrac}) basins ${m.deadEnds} | before ${+m.before} made ${+m.made} ride ${+m.ride} pageSwitch ${m.pageSwitches} | v3 phases ${m.phases} configs ${m.configs} backs ${m.backs} switches ${m.stackSwitches} | elements ${m.elements} voids ${m.voids} needs ${['Fold','Pop','Shade','Key','Ink','Glue','Flip','Wet','Lamp','Gate','Roll','Crane','Trifold','Ice','Shelter','Slide','Mirror','Thaw'].filter((k) => m['needs' + k]).join('+') || '-'}${m.ride ? '+ride' : ''}${m.rolls ? ' | rolls ' + m.rolls + ' fills ' + m.fills : ''}${m.rests ? ' | rests ' + m.rests + ' melts ' + m.melts + ' shelters ' + m.shelters : ''}${m.slides || m.sinks ? ' | slides ' + m.slides + ' sinks ' + m.sinks + ' brakes ' + m.brakes : ''}${m.bends != null ? ' | bends ' + m.bends : ''}${m.carries ? ' | carries ' + m.carries : ''}${m.passes ? ' | passes ' + m.passes + ' fros ' + m.fros : ''}` +
    (r ? ` | noise ${r.noise} blockers ${r.blockers} load ${r.loadBearing} irrelevant ${r.irrelevant} reuse ${r.reuse}` : '') + (F != null ? ` | F ${F.toFixed(1)}` : ''));
  lines.push(`  // ${m.solution}`);
  if (r && r.decoys && r.decoys.length) lines.push(`  // decoys: ${r.decoys.join(' ')}`);
  if (r && r.traps && r.traps.length) lines.push(`  // traps: ${r.traps.join(' ')}`);
  if (r && r.stoneRoles) lines.push(`  // stones: ${Object.entries(r.stoneRoles).map(([k, v]) => k + ':' + v).join('  ')}`);
  return lines.join('\n');
}

function stats() {
  console.log('| # | id | rows | elements | voids | irrelevant | decoys | par | steps | len | closes | wrong | first | narrow | dead% | basins | before | made | v2 |');
  console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  const agg = { len: 0, n: 0 };
  LEVELS.forEach((lv, i) => {
    const f = full(lv, !lv.optional && (full.v2 !== false));
    agg.len += f.len; agg.n++;
    console.log(`| ${i + 1} | ${lv.id}${lv.optional ? ' (暗信)' : ''} | ${f.rows} | ${f.elements} | ${f.voids}/${f.rows * f.cols} | ${f.irrelevant} | ${f.noise} | ${f.par} | ${f.steps} | **${f.len}** | ${f.closes} | ${f.wrong} | ${f.firstWrong} | ${f.narrow}/${f.par} | ${Math.round(f.deadFrac * 100)} | ${f.deadEnds} | ${+f.before} | ${+f.made} | ${f.v2 ? f.v2.score + ' ' + f.v2.tier : '-'} |`);
  });
  console.log(`\nmean solution length (par + steps) over ${agg.n} levels: ${(agg.len / agg.n).toFixed(1)}`);
}

function args() {
  const a = process.argv.slice(2), o = { cmd: a[0] || 'stats', rows: 5, iters: 4000, restarts: 12, seed: 1, par: 4, closes: 2, minpar: 2, tiles: '.-xg', need: 'glue', from: null, top: 8, elements: 9, nodead: false, noride: false, leftx: false, maxvoid: 0, minlen: 0, maxlen: 0, matched: false, pages: 2, goalT: false, minflips: 0, phases: 0, backs: 0, configs: 0, switches: 0, mincloses: 0, lamp: null, rolls: 0, fills: 0, carries: 0, fros: 0, shelters: 0 };
  for (let i = 1; i < a.length; i++) {
    if (a[i].startsWith('--') && !a[i].includes(',')) { const k = a[i].slice(2); const v = a[i + 1]; const isFlag = v === undefined || (v.startsWith('--') && !v.includes(','));   // a map row may begin with '--' (gaps): a comma marks it as a value
      o[k] = isFlag ? true : isNaN(+v) ? v : +v; if (!isFlag) i++; }
    else o.arg = a[i];
  }
  return o;
}

if (require.main === module) {
  const o = args();
  if (o.lamp) GEN_DEFAULTS.lamp = String(o.lamp);
  if (o.cmd === 'stats') stats();
  else if (o.cmd === 'show') {
    const lv = o.arg.includes(',') ? { map: o.arg.split(','), ...(o.trifold ? { trifold: true } : {}) } : LEVELS.find((l) => l.id === o.arg);   // ch. 12: --trifold
    const f = full(lv, !!o.v2);
    console.log(fmt(lv, f, f, null));
    console.log(JSON.stringify({ ...f, solution: undefined, decoys: undefined, stoneRoles: undefined }, null, 0));
  } else if (o.cmd === 'polish') {
    const lv = o.arg.includes(',') ? { map: o.arg.split(','), ...(o.trifold ? { trifold: true } : {}) } : LEVELS.find((l) => l.id === o.arg);
    const p = polish(lv, o), f = full(p.level, false);
    console.log(fmt(p.level, f, f, p.f));
  } else if (o.cmd === 'search') {
    const res = search(o);
    console.log(`// gen.js search rows=${o.rows} par≤${o.par} closes≤${o.closes} tiles=${o.tiles} need=${o.need} seed=${o.seed}${o.from ? ' from=' + o.from : ''}`);
    for (const x of res) console.log(fmt(x.level, x.m, x.r, x.F) + '\n');
  } else console.log('usage: node tools/gen.js stats | show <id|map> | search [--rows --iters --restarts --seed --par --closes --minpar --tiles --need --from --top --elements]');
}

module.exports = { prep, explore, measure, roles, full, fitness, search, polish, bestPath, distToWin };
