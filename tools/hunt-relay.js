// Board search for relay levels (tools/relay.js). Hill climbing over random boards; prints what it keeps.
//   node tools/hunt-relay.js <spent|crane> [seconds] [seed] [rows] [start every climb near this 'row,row' board]
// spent: one or two loose stones, no crane; his cheapest way must leave her nothing, without anyone needing a shadow.
// crane: one paper crane on her side; he has to send it home empty.
'use strict';
const C = require('./check.js'), R = require('./relay.js'), L = require('../logic.js');
const [, , kind = 'crane', secs = '60', seed = '1', rows = '3', from] = process.argv;
let sd = +seed; const rnd = () => { sd = (sd + 0x6D2B79F5) | 0; let t = Math.imul(sd ^ (sd >>> 15), 1 | sd); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const H = +rows, FAST = [0, 90, 120, 180];
const bag = kind === 'crane' ? '....----xxr' : '.....----xxrr';
const blank = () => {
  const g = Array.from({ length: H }, () => Array.from({ length: 8 }, () => pick(bag)));
  const put = (t, c0, c1) => { for (;;) { const r = Math.floor(rnd() * H), c = c0 + Math.floor(rnd() * (c1 - c0)); if (!'SGh'.includes(g[r][c])) { g[r][c] = t; return; } } };
  put('S', 0, 4); put('G', 4, 8); if (kind === 'crane') put('h', 0, 4);
  return g;
};
const mutate = (g0) => {
  const g = g0.map((r) => r.slice());
  for (let n = 1 + Math.floor(rnd() * 3); n--;) {
    const r = Math.floor(rnd() * H), c = Math.floor(rnd() * 8), r2 = Math.floor(rnd() * H), c2 = Math.floor(rnd() * 8);
    if (rnd() < 0.3 && (c < 4) === (c2 < 4)) [g[r][c], g[r2][c2]] = [g[r2][c2], g[r][c]];
    else if (!'SGh'.includes(g[r][c])) g[r][c] = pick(bag);
  }
  return g;
};
// crane boards: every square she can walk to at home, but the crane's own, lies under a stone of the facing page — shut the book there and it
// comes down on her, so she cannot call the crane back herself; only he can, from the other side.
function ceiling(g) {
  if (kind !== 'crane') return g;
  let S = null; g.forEach((row, r) => row.forEach((t, c) => { if (t === 'S') S = [c, r]; }));
  const seen = new Set([S.join()]), q = [S];
  for (const [c, r] of q) for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = c + dc, y = r + dr; if (x >= 0 && x < 4 && y >= 0 && y < H && '.h'.includes(g[y][x]) && !seen.has(x + ',' + y)) { seen.add(x + ',' + y); q.push([x, y]); } }
  if (q.length > 4 || !q.some(([c, r]) => g[r][c] === 'h')) return null;
  for (const [c, r] of q) { const m = 7 - c; if (g[r][m] === 'G') return null; if (g[r][c] === 'h') { if ('xr'.includes(g[r][m])) g[r][m] = '.'; } else g[r][m] = 'x'; }
  return g;
}
function score(g) {
  if (!ceiling(g)) return null;
  const map = g.map((r) => r.join('')), lv = { map, relay: true, lamp: ['L', 'R'] }, str = map.join(''), n = (t) => str.split(t).length - 1;
  if (n('r') > 3 || (kind === 'spent' && !n('r'))) return null;
  const A = R.analyse(lv, FAST);
  if (!A.night.ends.length) return null;
  if (A.blocked.length) return { f: -40 };
  if (!A.good.length) return { f: -20 + Math.min(5, A.hand.size) };
  const sol = R.solution(A), door = A.doorD.get(A.startK), nLen = sol.n.hinge + sol.n.steps, dLen = sol.d.hinge + sol.d.steps;
  const s = R.sample(A, 120, 7, 30);
  const { cheap, cheapGood } = R.cheapest(A);
  let f = 40 * (1 - cheapGood / cheap) + 15 * s.lazy.lost + 25 * s.careless.lost + 25 * s.random.lost - 40 * s.random.won;
  f -= Math.max(0, nLen - 11) * 4 + Math.max(0, dLen - 9) * 3 + Math.max(0, sol.n.hinge - 4) * 8 + Math.max(0, sol.d.hinge - 3) * 6;
  f -= Math.max(0, 5 - door.len) * 5 + Math.max(0, n('x') - 6) * 2.5 + Math.max(0, n('r') - 1) * 2;
  const F = R.flights(A.night, A.B0, sol.night, A.startK), D = R.flights(A.day, A.B1, sol.day, sol.hand);
  if (kind === 'crane') f += (F === 'RE' ? 40 : F.includes('RE') ? 25 : F.includes('E') ? 8 : 0) + (D === 'R' ? 15 : D.includes('R') ? 6 : 0);
  if (kind === 'crane') {   // the crane left across the crease is a dead morning (she cannot call it back herself), and home is not enough by itself
    const col = (g2) => A.B0.grids[g2].map((r) => r.indexOf('h')).find((c) => c >= 0), hands = [...A.hand.entries()];
    const away = hands.filter(([, h]) => !(col(h.state.g) < 4)), home = hands.filter(([, h]) => col(h.state.g) < 4), dead = (xs) => xs.filter(([k]) => !A.dayD.has(k)).length / (xs.length || 1);
    f += (away.length ? 120 * dead(away) ** 2 : 0) + (home.length ? 15 * Math.min(0.6, dead(home)) / 0.6 : 0);
  } else f += (sol.n.hinge <= 2 ? 15 : 0) + (sol.d.hinge <= 2 ? 8 : 0) - Math.max(0, n('x') - 3) * 2;
  // a dead morning should let her walk about before it shows: how much of the right page can she still reach?
  const deadHands = [...A.hand.values()].filter((h) => !A.dayD.has(R.keyOf(h.state))).slice(0, 2);
  for (const h of deadHands) { const P = R.pass(A.B1, [h.state], FAST), cells = new Set([...P.node.values()].map((x) => x.c + ',' + x.r)); f += Math.min(10, cells.size) / 2; }
  const B = R.analyse({ ...lv, lamp: ['N', 'N'] }, FAST); if (!B.good.length) f -= 30; else f -= Math.abs(B.allD.get(B.startK).len - A.allD.get(A.startK).len) * 5;   // the same solution with no lamp at all
  return { f, A, sol, s };
}
const end = Date.now() + secs * 1000, kept = new Map();
while (Date.now() < end) {
  let cur = from ? mutate(from.split(',').map((r) => r.split(''))) : blank(), cs = score(cur);
  while (!cs && Date.now() < end) { cur = blank(); cs = score(cur); }
  let stale = 0;
  while (stale < 220 && Date.now() < end) { const n = mutate(cur), ns = score(n); if (ns && ns.f >= cs.f) { if (ns.f > cs.f) stale = 0; else stale++; cur = n; cs = ns; } else stale++; }
  if (cs && cs.f > (kind === 'crane' ? 215 : 100)) kept.set(cur.map((r) => r.join('')).join(','), cs.f);
}
[...kept].sort((a, b) => b[1] - a[1]).slice(0, 8).forEach(([m, f]) => { console.log('\n# ' + f.toFixed(1)); const lv = { id: 'draft', relay: true, lamp: ['L', 'R'], map: m.split(',') }; R.print(lv, R.report(lv, 600), true); });
