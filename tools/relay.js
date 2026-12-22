// Relay levels (vol. 6 「过年」, docs/design-vol6.md): the solver and the sampled players for a sheet walked twice.
//   node tools/relay.js [id | 'row,row' | 'L/R:row,row'] …   report the given levels (default: every relay level)
//   node tools/relay.js --route <id>                         also print the shortest route, action by action (tools/play.js grammar)
//   node tools/relay.js --runs 4000                          sampled players per level (default 2000)
//
// The night is the ordinary game from S to G; every state it can end in (sheet, hinge, face) is a HAND-OVER. The morning is the
// ordinary game again from S, on that hand-over, under the other lamp. A death puts you back at the start of the pass you are in
// (logic.js restart), a state already explored, so deaths add nothing to what is reachable.
'use strict';
const L = require('../logic.js');
const C = require('./check.js');

const lampsOf = (lv) => { const l = [].concat(lv.lamp || 'R'); return [l[0], l[1] || l[0]]; };
const keyOf = C.keyOf;
// The angles a relay is solved at: check.js's, and one where the tabs already stand but the page has not passed upright (75: the stones and the
// goats have not moved) — check.js never rests there. Whether his cheapest nights hurt her is asked at every 5°.
const ANGLES = [...C.ANGLES, 75].sort((a, b) => a - b), EVERY = [...Array(31).keys()].map((k) => k * 5).concat(180);

// Everything one pass can reach from `starts`. A pass ends the moment the figure is at G, so states at G have no exits.
function pass(B, starts, angles) {
  const node = new Map(), out = new Map(), into = new Map(), ends = [];
  const queue = [];
  const add = (s) => { const k = keyOf(s); if (!node.has(k)) { node.set(k, s); into.set(k, []); queue.push(k); } return k; };
  starts.forEach(add);
  for (let i = 0; i < queue.length; i++) {
    const k = queue[i], s = node.get(k), w = C.worldOf(B, s), mode = L.modeOf(s.a);
    if (L.isWin(w, mode)) { ends.push(k); out.set(k, []); continue; }
    const edges = [];
    for (const a of angles) if (a !== s.a) { const n = C.move(B, s, a); edges.push({ to: n && add(n), hinge: a }); }   // to: null = it kills you
    const f = C.flipOf(B, s); if (f !== undefined) edges.push({ to: f && add(f), flip: true });
    for (const n of L.neighbours(w, w.char, mode, B.shadowsAt(s.g, s.face, s.a))) edges.push({ to: add(C.stepTo(w, s, n)), step: true });
    out.set(k, edges);
    for (const e of edges) if (e.to) into.get(e.to).push({ from: k, e });
  }
  return { node, out, into, ends };
}
// Actions left to the nearest of `ends` ([key, extra]): a hinge move costs 1, a step costs 1 — the game's own `len` (gen.js). Ties: fewer hinge moves.
function distances(P, ends) {
  const best = new Map(), cost = (h, st) => (h + st) * 1000 + h;
  const heap = ends.map(([k, h = 0, st = 0]) => ({ k, h, st }));
  while (heap.length) {
    let bi = 0; for (let i = 1; i < heap.length; i++) if (cost(heap[i].h, heap[i].st) < cost(heap[bi].h, heap[bi].st)) bi = i;
    const x = heap[bi]; heap[bi] = heap[heap.length - 1]; heap.pop();
    if (best.has(x.k)) continue;
    best.set(x.k, { h: x.h, st: x.st, len: x.h + x.st, cost: cost(x.h, x.st) });
    for (const { from, e } of P.into.get(x.k)) if (!best.has(from)) heap.push({ k: from, h: x.h + (e.step ? 0 : 1), st: x.st + (e.step ? 1 : 0) });
  }
  return best;
}

function analyse(lv, angles = ANGLES) {
  const lamps = lampsOf(lv), flat = { ...lv, relay: true };   // relay: the crane rule of the volume (logic.js fly); each pass alone still ends at G
  const B0 = C.grids({ ...flat, lamp: lamps[0] }), B1 = C.grids({ ...flat, lamp: lamps[1] }, B0);
  B0.night = true;
  const s0 = C.startOf(B0), night = pass(B0, [s0], angles), startK = keyOf(s0);
  const dawnState = (s) => ({ c: s0.c, r: s0.r, a: L.modeOf(s.a) === 'fold' ? 180 : s.a, face: s.face, g: s.g });   // logic.js dawn: shut is shut all the way
  const dawnOf = (k) => dawnState(night.node.get(k));
  // a hand-over is what he leaves: the sheet, the hinge, the face — not where he came from
  const hand = new Map();
  for (const k of night.ends) { const d = dawnOf(k), dk = keyOf(d); if (!hand.has(dk)) hand.set(dk, { state: d, from: [] }); hand.get(dk).from.push(k); }
  const blocked = [...hand.values()].filter(({ state }) => L.modeOf(state.a) === 'fold' && !L.foldOpen(C.worldOf(B1, state), L.proj(s0.c), s0.r));
  const day = pass(B1, [...hand.values()].map((h) => h.state), angles);
  const dayD = distances(day, day.ends.map((k) => [k]));
  const doorD = distances(night, night.ends.map((k) => [k]));            // what he cares about: his own door
  const good = night.ends.filter((k) => dayD.has(keyOf(dawnOf(k))));
  const allD = distances(night, good.map((k) => { const d = dayD.get(keyOf(dawnOf(k))); return [k, d.h, d.st]; }));
  return { lv, B0, B1, angles, night, day, startK, dawnOf, dawnState, hand, blocked, dayD, doorD, allD, good };
}

// One shortest route from `k` down a distance map (which must have been built on pass P).
function descend(P, D, k) {
  const route = [];
  while (D.has(k)) {
    const here = D.get(k), e = (P.out.get(k) || []).find((x) => x.to && D.has(x.to) && here.cost - D.get(x.to).cost === (x.step ? 1000 : 1001));
    if (!e) break;
    route.push({ e, k: e.to }); k = e.to;
  }
  return { route, end: k };
}
function solution(A) {
  if (!A.allD.has(A.startK)) return null;
  const n = descend(A.night, A.allD, A.startK), dk = keyOf(A.dawnOf(n.end)), d = descend(A.day, A.dayD, dk);
  const count = (r) => ({ hinge: r.filter((x) => !x.e.step).length, steps: r.filter((x) => x.e.step).length });
  return { night: n.route, day: d.route, hand: dk, n: count(n.route), d: count(d.route) };
}
// The route in play.js words (physical angles, 1-based columns; a closed book is walked by stack column).
function words(P, route) {
  const out = [];
  route.forEach((x, i) => {
    const s = P.node.get(x.k);
    if (x.e.step) { const col = L.modeOf(s.a) === 'fold' ? L.proj(s.c) + 1 : s.c + 1, w = `walk ${col},${s.r + 1}`; if (i && route[i - 1].e.step) out.pop(); out.push(w); }
    else out.push(x.e.flip ? 'flip' : `fold ${180 - x.e.hinge}`);
  });
  return out;
}

// ---------- the players ----------
const rng = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (R, xs) => xs[Math.floor(R() * xs.length)];
// One pass played by sampling. care = how often he takes a move that shortens his way to the door (doorD); the rest of the time he
// takes any move at all. A move is a hinge move (half the time) or a tap on some square he can walk to. Death: the pass starts again.
function wander(P, D, from, R, care, cap) {
  let k = from;
  for (let n = 0; n < cap; n++) {
    if (!P.out.get(k).length) return { end: k, n };
    if (R() < care && D && D.has(k)) {
      const here = D.get(k), es = P.out.get(k).filter((e) => e.to && D.has(e.to) && D.get(e.to).len < here.len);
      if (es.length) { k = pick(R, es).to; continue; }
    }
    const hinge = P.out.get(k).filter((e) => !e.step), walk = P.out.get(k).filter((e) => e.step);
    if (walk.length && R() < 0.5) {   // a tap: any square of the walkable patch
      const seen = new Set([k]), q = [k]; for (let i = 0; i < q.length; i++) for (const e of P.out.get(q[i])) if (e.step && !seen.has(e.to)) { seen.add(e.to); q.push(e.to); }
      k = pick(R, q.slice(1));
    } else { const e = pick(R, hinge); k = e.to || from; }
  }
  return { end: P.out.get(k).length ? null : k, n: cap };
}
// The three players. `lazy`: he walks his own shortest way (ties at random); `careless`: mostly that, with 30% stray moves; `random`:
// any legal move. Each then hands over; the morning is played by the same hand (random: `cap` moves, no undo — "once through").
// lost = the night ended and the morning has no solution at all; won = the whole level was solved in that one go.
function sample(A, runs = 2000, seed = 1, cap = 40) {
  const out = {};
  for (const [name, care] of [['lazy', 1], ['careless', 0.7], ['random', 0]]) {
    const R = rng(seed); let door = 0, lost = 0, won = 0;
    const morningD = A.dayD;
    for (let i = 0; i < runs; i++) {
      const n = wander(A.night, A.doorD, A.startK, R, care, cap); if (!n.end) continue;
      door++;
      const dk = keyOf(A.dawnOf(n.end)); if (!morningD.has(dk)) { lost++; continue; }
      if (wander(A.day, morningD, dk, R, care, cap).end) won++;
    }
    out[name] = { door: door / runs, lost: door ? lost / door : 0, won: won / runs };
  }
  return out;
}

// The hand-overs at the end of his cheapest ways to the door: do they ALL leave her nothing? (附录 §2 relayNeeds)
function cheapest(A) {
  const seen = new Set([A.startK]), q = [A.startK]; let cheap = 0, cheapGood = 0;
  for (let i = 0; i < q.length; i++) {
    const es = A.night.out.get(q[i]), d = A.doorD.get(q[i]);
    if (!es.length) { cheap++; if (A.dayD.has(keyOf(A.dawnOf(q[i])))) cheapGood++; }
    for (const e of es) if (e.to && !seen.has(e.to) && A.doorD.has(e.to) && A.doorD.get(e.to).len === d.len - 1) { seen.add(e.to); q.push(e.to); }
  }
  return { cheap, cheapGood };
}

// The same question counted in ACTIONS, as a hand counts them (one tap walks any distance, one turn of the hinge is one): the ends of the nights
// with the fewest actions, and how many of those leave her a morning.
function fewestTaps(A) {
  const P = A.night, D = new Map(), q = [[], []]; let n = 0;
  const reach = (k, w, d) => { const id = k + (w ? 'w' : ''); if (!D.has(id) || D.get(id) > d) { D.set(id, d); (q[d] = q[d] || []).push([k, w, id]); } };
  reach(A.startK, 0, 0); const ends = new Set();
  for (n = 0; n < q.length && !ends.size; n++) for (let i = 0; i < (q[n] || []).length; i++) {
    const [k, w, id] = q[n][i]; if (D.get(id) < n) continue;
    const es = P.out.get(k); if (!es.length) { ends.add(k); continue; }
    for (const e of es) if (e.to) reach(e.to, e.step ? 1 : 0, e.step && w ? n : n + 1);
  }
  return { taps: n - 1, cheap: ends.size, cheapGood: [...ends].filter((k) => A.dayD.has(keyOf(A.dawnOf(k)))).length };
}

function report(lv, runs = 2000) {
  const A = analyse(lv), sol = solution(A);
  const handGood = [...A.hand.keys()].filter((k) => A.dayD.has(k)).length;
  const sheets = new Set([...A.hand.values()].map((h) => h.state.g)), sheetsGood = new Set([...A.hand.entries()].filter(([k]) => A.dayD.has(k)).map(([, h]) => h.state.g));
  const door = A.doorD.get(A.startK) || null;
  const F = analyse(lv, EVERY), { cheap, cheapGood } = cheapest(F), tap = fewestTaps(F);
  const without = (i) => { const lamp = lampsOf(lv); lamp[i] = 'N'; return !analyse({ ...lv, lamp }).good.length; };   // unsolvable with that lamp out
  const s15 = analyse(lv, C.STEPPED), presets = analyse(lv, [0, 90, 135, 180]);
  return { A, sol, door, hands: A.hand.size, handGood, sheets: sheets.size, sheetsGood: sheetsGood.size, cheap, cheapGood, relayNeeds: cheap > 0 && cheapGood === 0, tap, relayNeedsTaps: tap.cheap > 0 && tap.cheapGood === 0, needsNight: without(0), needsMorning: without(1),
    blocked: A.blocked.length, stepped15: s15.allD.has(s15.startK), presets: presets.allD.has(presets.startK), players: runs ? sample(A, runs) : null };
}
// What check.js holds a relay level to: solvable (also in 15° steps), no dawn under a stone, and — where the level claims it — every
// cheapest way of his leaves her nothing (relayNeeds), and the shortest answer sends the crane home empty (gift).
function gate(lv, r) {
  const out = [];
  if (!r.sol) return ['UNSOLVABLE over both passes'];
  if (!r.stepped15) out.push('NOT solvable with 15° steps');
  if (r.blocked) out.push(`${r.blocked} hand-overs leave her under a stone in the shut book`);
  if (lv.relayNeeds && !r.relayNeeds) out.push(`relayNeeds: ${r.cheapGood} of his ${r.cheap} cheapest ways still leave her a morning`);
  if (lv.relayNeeds && !r.relayNeedsTaps) out.push(`relayNeedsTaps: ${r.tap.cheapGood} of his ${r.tap.cheap} nights with the fewest actions (${r.tap.taps}) still leave her a morning`);
  for (const need of ['needsNight', 'needsMorning']) if (lv[need] && !r[need]) out.push(`${need}: solvable with that lamp out`);
  if (lv.gift && !flights(r.A.night, r.A.B0, r.sol.night, r.A.startK).includes('E')) out.push('gift: no press of the shortest night sends the crane home empty');
  return out;
}
// what the crane does along a route, press by press: 'R' it carries the walker, 'E' it flies empty
function flights(P, B, route, start) {
  let out = '', prev = P.node.get(start);
  const at = (s) => B.grids[s.g].flat().indexOf('h');
  for (const x of route) { const s = P.node.get(x.k); if (L.modeOf(s.a) === 'fold' && L.modeOf(prev.a) !== 'fold' && at(s) !== at(prev)) out += s.c === prev.c ? 'E' : 'R'; prev = s; }
  return out;
}
const pct = (x) => (100 * x).toFixed(x > 0 && x < 0.1 ? 1 : 0) + '%';
function print(lv, r, route) {
  console.log(`${lv.id || '(draft)'}  ${lv.map.join(' / ')}  lamp ${lampsOf(lv).join('→')}`);
  if (!r.sol) { console.log('   UNSOLVABLE' + (r.door ? ' (he reaches the door, she never can)' : ' (he never reaches the door)')); return; }
  const { n, d } = r.sol, w = [words(r.A.night, r.sol.night), words(r.A.day, r.sol.day)];
  console.log(`   shortest: night ${n.hinge} hinge + ${n.steps} steps, morning ${d.hinge} hinge + ${d.steps} steps = ${n.hinge + n.steps + d.hinge + d.steps} (${w[0].length} + ${w[1].length} = ${w[0].length + w[1].length} actions)  · his own shortest way to the door: ${r.door.len}`);
  console.log(`   hand-overs ${r.hands} (solvable ${r.handGood})  sheets ${r.sheets} (solvable ${r.sheetsGood})  ends of his cheapest ways ${r.cheap} (solvable ${r.cheapGood})  relayNeeds=${r.relayNeeds}  by actions=${r.relayNeedsTaps} (${r.tap.taps})  night lamp=${r.needsNight}  morning lamp=${r.needsMorning}  15°=${r.stepped15}  buttons only=${r.presets}${r.blocked ? `  BLOCKED DAWNS ${r.blocked}` : ''}`);
  if (r.players) for (const [name, p] of Object.entries(r.players)) console.log(`   ${name.padEnd(9)} reaches the door ${pct(p.door)} · then her morning is impossible ${pct(p.lost)} · solves the level in one go ${pct(p.won)}`);
  if (route) { console.log('   night:   ' + w[0].join(' · ')); console.log('   morning: ' + w[1].join(' · ')); }
}

module.exports = { ANGLES, EVERY, fewestTaps, gate, flights, analyse, cheapest, solution, sample, report, words, lampsOf, print, keyOf, pass, distances };
if (require.main === module) {
  const LEVELS = require('../levels.js'), args = process.argv.slice(2);
  const take = (f, val) => { const i = args.indexOf(f); if (i < 0) return null; const v = val ? args[i + 1] : true; args.splice(i, val ? 2 : 1); return v; };
  const runs = +(take('--runs', true) || 2000), route = take('--route');
  const list = args.length ? args.map((x) => { if (!x.includes(',')) return LEVELS.find((l) => l.id === x); const [m, lamp] = x.split(':').reverse(); return { id: 'draft', relay: true, lamp: (lamp || 'L/R').split('/'), map: m.split(',') }; }) : LEVELS.filter((l) => l.relay);
  for (const lv of list) print(lv, report(lv, runs), route);
}
