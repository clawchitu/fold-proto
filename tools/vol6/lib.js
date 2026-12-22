// Helpers of the volume six board hunts (hunt.js here).
'use strict';
const REPO = require('path').join(__dirname, '..', '..');
const C = require(REPO + '/tools/check.js'), R = require(REPO + '/tools/relay.js'), L = require(REPO + '/logic.js');
const FAST = [0, 75, 90, 120, 180];
function rng(seed) { let sd = seed; return () => { sd = (sd + 0x6D2B79F5) | 0; let t = Math.imul(sd ^ (sd >>> 15), 1 | sd); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// everything about one board: analysis, solution, the states along the night / morning routes, the lazy night ends
function look(map, lamp = ['L', 'R'], angles = FAST) {
  const lv = { id: 'draft', map, relay: true, lamp };
  let A; try { A = R.analyse(lv, angles); } catch (e) { return null; }
  if (!A.night.ends.length) return null;
  const out = { lv, A, blocked: A.blocked.length, good: A.good.length, hands: A.hand.size };
  out.handGood = [...A.hand.keys()].filter((k) => A.dayD.has(k)).length;
  out.door = A.doorD.get(A.startK);
  const ch = R.cheapest(A); out.cheap = ch.cheap; out.cheapGood = ch.cheapGood; out.relayNeeds = ch.cheap > 0 && ch.cheapGood === 0;
  if (!out.good || !A.allD.has(A.startK)) return out;
  const sol = R.solution(A); out.sol = sol;
  out.nLen = sol.n.hinge + sol.n.steps; out.dLen = sol.d.hinge + sol.d.steps;
  const grid = (s) => A.B0.grids[s.g];
  out.nightStates = [A.night.node.get(A.startK), ...sol.night.map((x) => A.night.node.get(x.k))];
  out.dayStates = [A.day.node.get(sol.hand), ...sol.day.map((x) => A.day.node.get(x.k))];
  out.grid = grid;
  out.sheetStr = (s) => grid(s).map((r) => r.join('')).join('/');
  out.words = [R.words(A.night, sol.night), R.words(A.day, sol.day)];
  return out;
}
// one of his cheapest nights (states), for looking at what the lazy way does
function lazyNight(X) {
  const A = X.A, out = [A.night.node.get(A.startK)]; let k = A.startK;
  for (;;) {
    const es = A.night.out.get(k), d = A.doorD.get(k); if (!es.length) break;
    const e = es.find((e) => e.to && A.doorD.has(e.to) && A.doorD.get(e.to).len === d.len - 1); if (!e) break;
    k = e.to; out.push(A.night.node.get(k));
  }
  return out;
}
// how many squares she can stand on in a morning that starts from hand-over state h
function reach(X, h) { const P = R.pass(X.A.B1, [h], FAST); return new Set([...P.node.values()].map((x) => x.c + ',' + x.r)).size; }
const deadHands = (X) => [...X.A.hand.values()].filter((h) => !X.A.dayD.has(R.keyOf(h.state))).map((h) => h.state);
const goodHands = (X) => [...X.A.hand.values()].filter((h) => X.A.dayD.has(R.keyOf(h.state))).map((h) => h.state);
function full(map, lamp = ['L', 'R'], runs = 2000) { const lv = { id: 'draft', relay: true, lamp, map }; const r = R.report(lv, runs); return { lv, r }; }
module.exports = { C, R, L, FAST, rng, look, lazyNight, reach, deadHands, goodHands, full, REPO };
