// node tools/vol6/hunt.js <kind> [seconds] [seed] [rows] [from 'row,row,row']   — second-round hunts (chapter 22, goat). One process at a time.
'use strict';
const { R, L, C, rng, look, lazyNight, reach, deadHands } = require('./lib.js');
const [, , kind = 'r22', secs = '240', seed = '1', rows = '3', from] = process.argv;
const rnd = rng(+seed), pick = (a) => a[Math.floor(rnd() * a.length)], H = +rows;
const A6 = [0, 75, 90, 110, 130, 150, 180];   // 75: the tabs stand, nothing has passed upright
const count = (g, t) => g.flat().filter((x) => x === t).length;
const passes = (st) => st.filter((s, i) => i && L.passes(st[i - 1].a, s.a)).length;
const closes = (st) => st.filter((s, i) => i && L.modeOf(s.a) === 'fold' && L.modeOf(st[i - 1].a) !== 'fold').length;
const heldPass = (X, st) => { let n = 0; for (let i = 1; i < st.length; i++) if (L.passes(st[i - 1].a, st[i].a)) { const a = X.grid(st[i - 1]), b = X.grid(st[i]), s = st[i - 1]; if (s.c >= 4 && s.c < 7 && a[s.r][s.c + 1] === 'r' && b[s.r][s.c + 1] === 'r') n++; } return n; };
const out = (lamp, i) => { const l = lamp.slice(); l[i] = 'N'; return l; };
const rightOnly = (g, t) => !g.some((row) => row.slice(0, 4).includes(t));
const tabs = (g, p = 0.6) => { if (rnd() < p) { const r = Math.floor(rnd() * H); g[r][3] = 'p'; g[r][4] = 'p'; } };
const tabsOk = (g) => { const p = count(g, 'p'); return p === 0 || (p === 2 && g.some((row) => row[3] === 'p' && row[4] === 'p')); };
// the common fitness of a harmful level: both lazinesses, the lamps, short
function harm(X, g, want = {}) {
  let f = 0;
  if (!X.relayNeeds) return -60 + (X.good ? 10 : 0);
  f += 100;
  const tap = R.fewestTaps(X.A); if (tap.cheap > 0 && tap.cheapGood === 0) f += 90; else f -= 10 * tap.cheapGood / tap.cheap;
  const nM = look(X.lv.map, out(X.lv.lamp, 1), A6), nN = look(X.lv.map, out(X.lv.lamp, 0), A6);
  const needM = !nM || !nM.good, needN = !nN || !nN.good;
  f += (needM ? (want.morning || 30) : 0) + (needN ? (want.night || 20) : 0);
  const na = X.words[0].length, da = X.words[1].length;
  f -= Math.max(0, na - 6) * 9 + Math.max(0, da - 4) * 9 + Math.max(0, X.nLen - 12) * 3 + Math.max(0, X.dLen - 10) * 3 + count(g, 'x') * 2.5 + Math.max(0, 4 - X.door.len) * 5;
  return f;
}
const KINDS = {
  // a loose stone on the far page is her morning shade; where he leaves it decides
  r22: { bag: '......-----xr', fixed: 'SGp', blank(g) { place(g, 'S', 0, 4); place(g, 'G', 4, 8); place(g, 'r', 5, 8); tabs(g); },
    legal: (g) => count(g, 'r') >= 1 && count(g, 'r') <= 2 && count(g, 'x') <= 3 && tabsOk(g) && rightOnly(g, 'r') && !g.some((row) => row.slice(4).includes('x')),
    score(X, g) { let f = harm(X, g, { morning: 70, night: 5 }); if (heldPass(X, X.nightStates)) f += 25; return f; } },
  // the same, and he has to stand in front of the stone while the page passes upright
  hold22: { bag: '......-----xr', fixed: 'SGp', blank(g) { place(g, 'S', 0, 4); place(g, 'G', 4, 8); place(g, 'r', 5, 8); tabs(g); },
    legal: (g) => count(g, 'r') >= 1 && count(g, 'r') <= 2 && count(g, 'x') <= 4 && tabsOk(g) && rightOnly(g, 'r'),
    score(X, g) { let f = harm(X, g, { morning: 40, night: 30 }); f += heldPass(X, X.nightStates) ? 80 : 0; f -= heldPass(X, X.dayStates) * 30; return f; } },
  // glue on the far page takes a house-side stone across (his night shade becomes her morning shade)
  carry: { bag: '......-----x', fixed: 'SGpg', blank(g) { place(g, 'S', 0, 4); place(g, 'G', 4, 8); tabs(g); for (let n = 0; n < 99; n++) { const r = Math.floor(rnd() * H), c = Math.floor(rnd() * 4); if (!'SGp'.includes(g[r][c]) && !'SGp'.includes(g[r][7 - c])) { g[r][c] = 'x'; g[r][7 - c] = 'g'; break; } } },
    legal: (g) => count(g, 'g') === 1 && count(g, 'x') <= 5 && tabsOk(g) && g.some((row) => row.some((t, c) => t === 'g' && c >= 4 && row[7 - c] === 'x')),
    score(X, g) { let f = harm(X, g, { morning: 50, night: 40 }); const has = (s, t) => X.sheetStr(s).includes(t); if (!has(X.nightStates[X.nightStates.length - 1], 'g')) f += 50; const lz = lazyNight(X); if (has(lz[lz.length - 1], 'g')) f += 20; return f; } },
  // glue on the house page steals the far stone whose morning shade she needs: the answer never shuts the book at night
  steal: { bag: '......-----xx', fixed: 'SGpg', blank(g) { place(g, 'S', 0, 4); place(g, 'G', 4, 8); const r = Math.floor(rnd() * H); g[r][3] = 'p'; g[r][4] = 'p'; for (let n = 0; n < 99; n++) { const r2 = Math.floor(rnd() * H), c = Math.floor(rnd() * 3); if (!'SGp'.includes(g[r2][c]) && !'SGp'.includes(g[r2][7 - c])) { g[r2][c] = 'g'; g[r2][7 - c] = 'x'; break; } } },
    legal: (g) => count(g, 'g') === 1 && count(g, 'x') <= 4 && count(g, 'p') === 2 && g.some((row) => row.some((t, c) => t === 'g' && c < 4 && row[7 - c] === 'x')),
    score(X, g) { let f = harm(X, g, { morning: 50, night: 30 }); const has = (s, t) => X.sheetStr(s).includes(t); if (has(X.nightStates[X.nightStates.length - 1], 'g')) f += 30; if (!closes(X.nightStates)) f += 30; const lz = lazyNight(X); if (!has(lz[lz.length - 1], 'g')) f += 20; const d = deadHands(X); f += 2 * Math.min(8, d.reduce((m, h) => Math.max(m, reach(X, h)), 0)); return f; } },
  // the night road: a crane that flies once (glue where it lands) is hers; he walks the road only the night lamp gives
  ticket: { bag: '......-----x', fixed: 'SGphg', blank(g) { place(g, 'S', 0, 4); place(g, 'G', 4, 8); tabs(g, 1); for (let n = 0; n < 99; n++) { const r = Math.floor(rnd() * H), c = Math.floor(rnd() * 3); if (!'SGp'.includes(g[r][c]) && !'SGp'.includes(g[r][7 - c])) { g[r][c] = 'h'; g[r][7 - c] = 'g'; break; } } },
    legal: (g) => count(g, 'h') === 1 && count(g, 'g') === 1 && count(g, 'x') <= 4 && count(g, 'p') === 2 && tabsOk(g) && g.some((row) => row.some((t, c) => t === 'h' && c < 4 && row[7 - c] === 'g')),
    score(X, g) { let f = harm(X, g, { morning: 5, night: 60 }); const has = (s, t) => X.sheetStr(s).includes(t); if (has(X.nightStates[X.nightStates.length - 1], 'h')) f += 50; if (!has(X.dayStates[X.dayStates.length - 1], 'h')) f += 40; const lz = lazyNight(X); if (!has(lz[lz.length - 1], 'h')) f += 20; if (!closes(X.nightStates)) f += 20; return f; } },
  // goat: the chapter's last letter. Its morning shade is her bridge; one more pass and it stands in her way for good
  goat: { bag: '......-----x', fixed: 'SGpy', blank(g) { place(g, 'S', 0, 4); place(g, 'G', 4, 8); place(g, 'y', 4, 7); tabs(g, 0.8); },
    legal: (g) => count(g, 'y') === 1 && rightOnly(g, 'y') && count(g, 'x') <= 3 && tabsOk(g) && !g.some((row) => row.slice(4).includes('x')),
    score(X, g) { let f = harm(X, g, { morning: 70, night: 5 }); const col = (s) => X.grid(s).map((r) => r.indexOf('y')).find((c) => c >= 0); const ne = X.nightStates[X.nightStates.length - 1], lz = lazyNight(X), le = lz[lz.length - 1];
      if (col(le) > col(ne)) f += 40; if (L.modeOf(ne.a) !== 'fold' && ne.a >= 90) f += 25; if (col(ne) > col(X.nightStates[0])) f += 15; return f; } },
};
const K = KINDS[kind], LAMP = ['L', 'R'];
function place(g, t, c0, c1) { for (let n = 0; n < 200; n++) { const r = Math.floor(rnd() * H), c = c0 + Math.floor(rnd() * (c1 - c0)); if (!K.fixed.includes(g[r][c])) { g[r][c] = t; return; } } }
const blank = () => { const g = Array.from({ length: H }, () => Array.from({ length: 8 }, () => pick(K.bag))); K.blank(g); return g; };
const mutate = (g0) => {
  const g = g0.map((r) => r.slice());
  for (let n = 1 + Math.floor(rnd() * 3); n--;) {
    const r = Math.floor(rnd() * H), c = Math.floor(rnd() * 8), r2 = Math.floor(rnd() * H), c2 = Math.floor(rnd() * 8);
    if (g[r][c] === 'p' || g[r2][c2] === 'p') continue;
    if (rnd() < 0.4 && (c < 4) === (c2 < 4)) [g[r][c], g[r2][c2]] = [g[r2][c2], g[r][c]];
    else if (!K.fixed.includes(g[r][c])) g[r][c] = pick(K.bag);
  }
  return g;
};
function score(g) {
  if (!K.legal(g)) return null;
  const X = look(g.map((r) => r.join('')), LAMP, A6);
  if (!X) return null;
  if (X.blocked) return { f: -90 };
  if (!X.sol) return { f: -70 + Math.min(5, X.hands) };
  return { f: K.score(X, g) };
}
const end = Date.now() + Math.min(+secs, 290) * 1000, kept = new Map();
while (Date.now() < end) {
  let cur = from && rnd() < 0.7 ? mutate(from.split(',').map((r) => r.split(''))) : blank(), cs = score(cur);
  while (!cs && Date.now() < end) { cur = blank(); cs = score(cur); }
  let stale = 0;
  while (stale < 160 && Date.now() < end) { const n = mutate(cur), ns = score(n); if (ns && ns.f >= cs.f) { if (ns.f > cs.f) stale = 0; else stale++; cur = n; cs = ns; } else stale++; }
  if (cs && cs.f > 150) kept.set(cur.map((r) => r.join('')).join(','), cs.f);
}
let shown = 0;
for (const [m, f] of [...kept].sort((a, b) => b[1] - a[1])) {
  if (shown >= +(process.env.TOP || 6)) break;
  const lv = { id: 'draft', relay: true, lamp: LAMP, map: m.split(',') }, r = R.report(lv, 400);
  if (!r.sol || !r.relayNeeds || !r.relayNeedsTaps || !r.stepped15 || r.blocked) continue;
  shown++; console.log('\n# ' + f.toFixed(1) + '  ' + m); R.print(lv, r, true);
}
console.log('kept', kept.size, 'shown', shown);
