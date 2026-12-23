// Solve every level by brute force: node tools/check.js
// Reports the fewest angle changes needed, which postures / objects are essential, and a difficulty score
// (docs/design-difficulty.md §2, metric v2) that every level's declared tier must meet.
// The hinge is sampled at a few angles; moving between two samples walks the angle in 5° steps
// so a character standing on a shadow rides it (or falls) exactly as in the game.
const L = require('../logic.js');
const LEVELS = require('../levels.js');

const ANGLES = [0, 90, 100, 110, 120, 125, 130, 140, 150, 180];
const SHADE = ANGLES.filter((a) => a >= L.SHADE_MIN && a < L.FOLD_MIN);
const STEPPED = [...Array(13).keys()].map((k) => k * 15);   // keyboard / big-button steps

// Difficulty tiers (design-difficulty.md §2, v2): score ranges. The v2 score is a ceiling for teach–mid (a teaching
// level may not quietly become hard) and only a weak floor for hard / final (difficulty-postmortem.md §1.6, §6): the
// gates that tracked the owner's time are v3 — solution length, wrong turns, decoys (GATES below).
const TIERS = { teach: [0, 2], easy: [0, 6], mid: [0, 99], hard: [5, 99], final: [6, 99] };   // mid is gated by v3 alone
// Posture budget per tier (plan.md §12.3, revised in docs/difficulty-postmortem.md §1.4): the fatigue rule caps the
// chapter, not every level. teach–mid ≤ 3 changes; hard / final ≤ 4; optional 「暗信」 challenge levels ≤ 6.
// Full closes ≤ 2 on the main path, ≤ 3 in 「暗信」. A chapter's main path may not exceed 24 changes in total.
const PAR_MAX = { teach: 3, easy: 3, mid: 3, hard: 4, final: 5, dark: 6 };   // final 4 → 5 (Chitu 10/25, difficulty-v3.md §6: the 暗信 at par 5–6 are the only levels that resisted the owner)
const PAR_MAX_CH = { 11: { hard: 5, final: 6 }, 12: { mid: 4, hard: 5, final: 6 }, 14: { mid: 4 }, 15: { mid: 4 }, 16: { mid: 4, hard: 5, final: 6 }, 17: { mid: 4, hard: 5 }, 18: { mid: 4, hard: 5 }, 19: { mid: 4, hard: 5 }, 20: { mid: 4, hard: 5, final: 6 } };   // ch. 20 「寄」 (design-vol5.md §4): the flap fold, a wait walked while folded, the one close — mid 4 / hard 5 / final 6   // ch. 19 「封」: the sealing close, an opening to cross at the wax, and a close or a lean again — mid 4 / hard 5   // ch. 18 「渡」: a lean that moves her, a close, a lean again — mid 4 / hard 5   // ch. 17 「应」 (design-vol5.md §1.1): a close to open the door and a close to meet, with a wait walked between — mid 4 / hard 5   // ch. 11 「来回」 (design-vol3.md §1.3): a lean that comes back costs 2 changes and no close — hard 4 → 5, final 5 → 6 in this chapter only. ch. 12 「三折」 (design-ch12.md §3.3): the second crease is one or two posture changes of its own (fold the third page; lay it back) — mid 3 → 4, hard 5, final 6. ch. 14 「滑」 (design-ch14.md §3): the chapter's beat is rest first, pass second — a lean that comes back (2 changes, as in ch. 11) before the close and the opening — mid 3 → 4. ch. 15 「镜」 (design-ch15.md §3): close / open-to-lean / flat / lean — the mirror moves at a press and the bent column is used at two angles — mid 3 → 4. ch. 16 「融」 (design-vol4.md §4, design-ch16.md §3): spring — every rest in the lamp window is a move the player must choose and cannot take back; the chapter's levels rest twice before a close and the finale (LR, mirror, loose stone) closes twice — mid 4 / hard 5 / final 6
const CLOSES_MAX = { main: 2, final: 3, dark: 3, wet: 3 };   // wet: chapter 7 「墨晕」 main path — closes are the chapter's resource (difficulty-v3.md §4.2, roadmap §4 #4)
const WET_CHAPTER = 7;   // final 2 → 3 (Chitu 10/25, difficulty-v3.md §6: the third close after a closed walk is what held 暗三)
const CHAPTER_PAR_MAX = 24;
const CHAPTER_START = [0, 5, 13, 19, 25];   // first level index of chapters 1–5 (levels.js comments); later levels may carry `chapter`
const chapterOf = (lv, i) => lv.chapter || CHAPTER_START.filter((s) => s <= i).length;
const MECHANICS = ['needsFold', 'needsPop', 'needsShade', 'needsRide', 'needsKey', 'needsInk', 'needsGlue', 'needsFlip', 'needsWet', 'needsLamp', 'needsGate', 'needsRoll', 'needsCrane', 'needsFro', 'needsHover', 'needsTrifold', 'needsIce', 'needsShelter', 'needsSlide', 'needsMirror', 'needsThaw', 'needsReply', 'needsWait', 'needsHerRide', 'needsHerFly', 'needsSwap', 'needsSeal', 'needsPass'];

// One hinge move: the state after turning the hinge from s.a to a, or null if the figure falls or is crushed on the way.
// The angle walks in 5° steps; a figure on a shadow rides it. Each time the lifted page passes upright (vol. 3: the
// hinge crosses 90°) the loose stones roll — the grid changes mid-sweep, and the rest of the sweep (shadows, the crush
// when the book closes) is judged on the rolled board. Reaching a close presses the pages (stamp) after the sweep.
function move(B, s, a, opts = {}) {
  if (s.face === 2) return flapOf(B, s, a, opts);   // trifold (ch. 12): in the flap's view the hinge being turned is the flap's
  return sweep(B, s, a, opts);
}
function sweep(B, s, a, opts = {}) {
  let cur = { c: s.c, r: s.r }, g = s.g, her = s.hc != null ? { c: s.hc, r: s.hr } : null;   // vol. 5 ch. 17: she is judged at every 5° like you
  let src = s.src, hsrc = s.hsrc;   // whose shadow each rides, when it is not the one a fresh look would find (rideOf)
  const step = a > s.a ? 5 : -5;
  // ch. 11 「来回」: opts.noFro is the ch. 9/10 player's model — passes count only on the sweep of a close or of the opening after one.
  // A level that needs a lean that comes back (two passes, no press) is unsolvable, or dearer, in that model (needsFro).
  const rolls = !opts.noFro || a >= L.FOLD_MIN || s.a >= L.FOLD_MIN;
  // ch. 11 「来回」: opts.openPass is the other half of that model — every opening of a closed book rolls, as if it always
  // went flat. A level that needs a re-close from a lean (two presses, no pass between: needsHover) is unsolvable, or dearer, in it.
  const forced = opts.openPass && s.a >= L.FOLD_MIN && a < L.FOLD_MIN && !L.passes(s.a, a);
  const state = () => ({ c: cur.c, r: cur.r, a, face: s.face, g, ...(her ? { hc: her.c, hr: her.r } : {}) });
  // The sweep runs in segments of one grid: a pass (the stones roll) starts a new segment and forgets the shadow being ridden.
  // Within a segment each figure rides alone (logic.js ride reads no other figure), so B.traj memoises it per (grid, angles, cell).
  // vol. 5: she rides a shadow, falls with it, is crushed on glue / under a stone. ch. 18: opts.noHerRide = the model in which the hinge moves only you (needsHerRide)
  const first = s.a + step;
  let x0 = first, met = false;
  const run = (x1) => {   // rides, falls, or is crushed when the book closes on a stone (B.traj); a shadow that brings you to her on the way ends it (met)
    const y = B.traj(g, s.face, x0, x1, step, cur, src), h = her && !opts.noHerRide ? B.traj(g, s.face, x0, x1, step, her, hsrc) : null;
    const slides = h && h.slides.length ? [...y.slides, ...h.slides].sort((p, q) => (p.x - q.x) * step) : y.slides;
    const past = (d, x) => d != null && (x - d) * step >= 0, at = (t, from, x) => t.slides.filter((p) => (x - p.x) * step >= 0).pop() || from;
    for (const { x } of slides) {
      if (past(y.dead, x) || (h && past(h.dead, x))) break;
      const you = at(y, cur, x), she = h ? at(h, her, x) : her;
      if (L.isWin(worldOf(B, { c: you.c, r: cur.r, g, face: s.face, ...(she ? { hc: she.c, hr: her.r } : {}) }), L.modeOf(x))) { cur = { c: you.c, r: cur.r }; if (she) her = { c: she.c, r: her.r }; met = true; return false; }
    }
    if (y.dead != null || (h && h.dead != null)) return false;
    cur = { c: y.c, r: y.r }; src = y.src; if (h) { her = { c: h.c, r: h.r }; hsrc = h.src; }
    return true;
  };
  for (let x = first; step > 0 ? x <= a : x >= a; x += step) {
    if ((rolls && L.passes(x - step, x)) || (forced && x === first)) {
      if (x !== x0 && !run(x - step)) return met ? state() : null;
      g = B.roll(g, s.face, cur, !!opts.noSlide, her); x0 = x; src = hsrc = undefined;
    }
  }
  // ch. 12: the third page is refused where it would come down, not where it starts: you ride on (or fall) until then. Judged on the rolled board
  // (a stone that rolled off the square over you leaves paper there). ch. 20: it never folds down onto HER either
  if (s.face === 2 && a >= L.FOLD_MIN) {
    if (x0 < L.FOLD_MIN) { if (!run(L.FOLD_MIN - 5)) return met ? state() : null; x0 = L.FOLD_MIN; }
    const w = worldOf(B, { ...cur, g, face: 2 });
    if (L.flapBlock(w, cur) || (her && L.flapBlock(w, her))) return undefined;   // refused, not fatal
  }
  if ((step > 0 ? x0 <= a : x0 >= a) && !run(a)) return met ? state() : null;
  if (a >= L.FOLD_MIN && s.a < L.FOLD_MIN) { const g0 = g; g = B.press(g0, s.face); cur = B.carry(g0, s.face, cur); if (her && !opts.noHerFly) her = B.carry(g0, s.face, her); }   // the press is the shutting: a shut book that moves does not press again. vol. 3 ch. 10: the crane you stand on carries you across (ch. 18: opts.noHerFly = cranes carry only you — needsHerFly)
  // vol. 4 ch. 13 「冰」: the hinge came to REST. In the lamp window the lit page's unshadowed ice melts — under your feet, you fall;
  // laid flat, the water freezes back. (A close froze it in the press.) Not on the third page's own crease (engine.js rest).
  if (B.ice && s.face !== 2) { if (L.lit(a)) { g = B.melt(g, s.face, a, !!opts.noShelter); const wm = worldOf(B, { ...s, g, face: s.face }); if (L.at(wm, cur.c, cur.r) === 'u' || (her && L.at(wm, her.c, her.r) === 'u')) return null; } else if (a === 0) g = B.freeze(g); }   // vol. 5: the ice under HER melts = the level starts again
  const out = state();
  if (src != null) out.src = src;
  if (hsrc != null) out.hsrc = hsrc;
  return out;
}

// Trifold (vol. 3 ch. 12 「三折」, docs/design-ch12.md §1): turning the SECOND crease (the flap) to b. Allowed only while the
// book lies flat: from face 0 (flap flat) or face 3 (flap folded) at a = 0, or from face 2 (the flap mid-way, s.a = its
// angle). The sweep runs in the flap's view (face 2: right page flat, third page lifted — rolls, shadows, the press of
// right against third, cranes). Reaching flat or folded leaves the flap's view: canonical states are face 0 / face 3 at
// a = 0, so a flat book has one representation per flap state. undefined = not allowed here (incl. folding the flap while
// you stand on it over a right-page stone: L.flapBlock, a refused fold); null = fell / crushed.
const isTri = (B) => B.base.w === 3 * L.N;
function flapOf(B, s, b, opts = {}) {
  if (!isTri(B) || opts.noFlap) return undefined;
  const b0 = s.face === 2 ? s.a : s.a !== 0 ? null : s.face === 3 ? 180 : 0;
  if (b0 == null) return undefined;
  let from = s;
  // vol. 5 ch. 20 「寄」 (docs/design-ch20.md §1): she is re-read in the flap's view too, and the flap never folds down onto HER either (flapBlock on her square = refused)
  if (s.face !== 2) { const w = worldOf(B, s); from = { ...s, ...L.flapIn(w, { c: s.c, r: s.r }), face: 2, a: b0 }; if (s.hc != null) { const h = L.flapIn(w, { c: s.hc, r: s.hr }); from.hc = h.c; from.hr = h.r; }
    if (isWin(B, from)) return from; }   // taking the third page's crease is enough to meet: you on the wax there, she on the right page's square it is stuck to (engine.js crease). No turn: creaseOnly
  if (b === b0) return undefined;
  const n = sweep(B, from, b, opts);   // over a right-page stone / under third-page paper: the fold is refused, not fatal
  if (!n) return n;
  if (isWin(B, n)) return n;   // you met on the way
  if (b > 0 && b < L.FOLD_MIN) return n;
  const wn = worldOf(B, n), folded = b >= L.FOLD_MIN, out = L.flapOut(wn, { c: n.c, r: n.r }, folded);
  if (!out) return undefined;
  const res = { c: out.c, r: out.r, a: 0, face: folded ? 3 : 0, g: n.g };
  if (n.hc != null) { const ho = L.flapOut(wn, { c: n.hc, r: n.hr }, folded); if (!ho) return undefined; res.hc = ho.c; res.hr = ho.r; }
  return res;
}
// Was only the other crease taken, and nothing turned? It costs no turn and no step.
const creaseOnly = (s, n) => s.face !== 2 && n.face === 2 && n.a === (s.face === 3 ? 180 : 0);
// Every flap move from s that is not already a move() (move() turns the flap when s is in its view): [state | null].
function flaps(B, s, angles = ANGLES, opts = {}) {
  if (!isTri(B) || s.face === 2 || s.a !== 0 || opts.noFlap) return [];
  const out = [];
  for (const b of angles) { const n = flapOf(B, s, b, opts); if (n !== undefined) out.push(n); }
  return out;
}

// The board's grids, as a chain of presses. A state carries `g`, an index into `grids`; press(g, face) is the grid after
// the left page is pressed against the page of `face` (a close, or a turn of the closed book). Pressed grids are
// deduplicated by content among themselves, but never with grid 0: g > 0 means "the book has been closed", which the
// metrics read as the first close having happened even when it stamped nothing (the old `st` bit). Two-page levels
// only ever see g = 0 and g = 1.
function grids(level) {
  const base = L.create(level);
  const table = [base.grid], sig = new Map(), memo = new Map();
  const store = (k, grid) => {
    const key = grid.flat().join('');
    let idx = sig.get(key);
    if (idx == null) { idx = table.length; table.push(grid); sig.set(key, idx); }
    memo.set(k, idx);
    return idx;
  };
  const press = (g, face) => {
    const k = g + ',' + face;
    if (memo.has(k)) return memo.get(k);
    const s = { grid: table[g].map((row) => row.slice()), h: base.h, w: base.w, pages: base.pages, face, lamp: base.lamp, thaw: base.thaw };
    const ev = L.stamp(s);
    flights.set(k, new Map(ev.filter((e) => e.type === 'crane' && e.to).map((e) => [e.cells[0].c + ',' + e.cells[0].r, e.to])));
    return store(k, s.grid);
  };
  // vol. 3 ch. 10: the figure's cell after press(g, face) — carried by the crane it stood on, or unchanged. The grid a press
  // makes does not depend on where the figure stands, so the flights are memoised beside the grid.
  const flights = new Map();
  const carry = (g, face, fig) => { press(g, face); const to = flights.get(g + ',' + face).get(fig.c + ',' + fig.r); return to ? { c: to.c, r: to.r } : fig; };
  // vol. 4 ch. 13: the rest in the lamp window melts the lit page's unshadowed ice (logic.js melt); flat, the water freezes back.
  // A frozen board identical to the drawn one is grid 0 again (the melt is reversible, and the state space must not double).
  const ice = level.map.join('').includes('~'), key0 = base.grid.flat().join('');
  const melt = (g, face, a, noShelter) => {
    const k = 'm' + g + ',' + face + ',' + a + (noShelter ? 'n' : '');
    if (memo.has(k)) return memo.get(k);
    const s = { grid: table[g].map((row) => row.slice()), h: base.h, w: base.w, pages: base.pages, face, lamp: base.lamp, thaw: base.thaw };
    if (!L.melt(s, a, { noShelter }).length) { memo.set(k, g); return g; }
    return store(k, s.grid);
  };
  const freeze = (g) => {
    const k = 'f' + g;
    if (memo.has(k)) return memo.get(k);
    const s = { grid: table[g].map((row) => row.slice()), h: base.h, w: base.w, pages: base.pages, face: 0, lamp: base.lamp, thaw: base.thaw };
    if (!L.freeze(s).length) { memo.set(k, g); return g; }
    if (s.grid.flat().join('') === key0) { memo.set(k, 0); return 0; }
    return store(k, s.grid);
  };
  // the lifted page passed upright (vol. 3 ch. 9): the loose stones on the facing page roll, unless the figure (fig) holds
  // one. Keyed on the figure's cell only when it stands on the facing page — on the left page it is in nobody's way.
  // vol. 4 ch. 14 「滑」: on ice the stone slides (logic.js roll); noSlide is the ch. 9 player's model (ice is paper: one square and stop).
  // vol. 5 ch. 18 「渡」: she (her) is a brake too — keyed the same way, only when she stands on the facing page.
  const roll = (g, face, fig, noSlide, her) => {
    const held = fig && L.isRight(fig.c) ? fig.c + ',' + fig.r : '-', hheld = her && L.isRight(her.c) ? her.c + ',' + her.r : '-';
    const k = 'r' + g + ',' + face + ',' + held + ',' + hheld + (noSlide ? 'n' : '');
    if (memo.has(k)) return memo.get(k);
    const s = { grid: table[g].map((row) => row.slice()), h: base.h, w: base.w, pages: base.pages, face, lamp: base.lamp, her: hheld === '-' ? null : her };
    const ev = L.roll(s, held === '-' ? null : fig, { noSlide });
    if (!ev.length) { memo.set(k, g); return g; }
    return store(k, s.grid);
  };
  // shadows depend only on the grid, the face and the angle (logic.js shadows reads no figure): memoised per (g, face, a).
  // The maps are shared — callers only read them.
  const shade = [];
  // one figure riding the hinge from x0 to x1 (in `step`s) on grid g: where it is at x1, the slides on the way, or the angle it died at. src = the
  // source of the shadow it rides, undefined = look: the one it stood on as the turn began, else (the book opens and a shadow is there) the first to come.
  const trajMemo = new Map();
  const traj = (g, face, x0, x1, step, fig, src0) => {
    const k = src0 != null || x0 % 5 || x1 % 5 || fig.c < -8 || fig.c >= 56 || fig.r < 0 || fig.r >= 64 ? g + ',' + face + ',' + x0 + ',' + x1 + ',' + step + ',' + fig.c + ',' + fig.r + ',' + src0
      : (((((g * 4 + face) * 64 + (x0 / 5 + 8)) * 64 + (x1 / 5 + 8)) * 2 + (step > 0 ? 1 : 0)) * 64 + fig.c + 8) * 64 + fig.r;   // packed (angles −40…275 in 5° steps)
    const hit = trajMemo.get(k);
    if (hit !== undefined) return hit;
    const w = { grid: table[g], h: base.h, w: base.w, pages: base.pages, face, lamp: base.lamp, thaw: base.thaw };
    const shut = x0 - step >= L.FOLD_MIN;   // the turn began on a shut book: it holds whoever stands on it until it opens
    const out = { c: fig.c, r: fig.r, src: undefined, slides: [], dead: null };
    let cur = fig, src = src0 ?? null;
    for (let x = x0; step > 0 ? x <= x1 : x >= x1; x += step) {
      if (L.isFloor(L.at(w, cur.c, cur.r)) || (shut && x >= L.FOLD_MIN && !L.crushCause(w, cur, x))) src = null;
      else if (src == null) src = shadowsAt(g, face, x - step).get(cur.c + ',' + cur.r) ?? shadowsAt(g, face, x).get(cur.c + ',' + cur.r) ?? null;
      if (shut && x >= L.FOLD_MIN && !L.crushCause(w, cur, x)) continue;
      const to = L.ride(w, cur, src, x);
      if (!to) { out.dead = x; break; }
      if (to.c !== cur.c) out.slides.push({ x, c: to.c });
      cur = to;
    }
    out.c = cur.c; out.r = cur.r;
    if (out.dead == null) out.src = rideOf(w, cur, src, shadowsAt(g, face, x1));
    trajMemo.set(k, out);
    return out;
  };
  const shadowsAt = (g, face, a) => {
    const row = shade[g] || (shade[g] = [new Map(), new Map(), new Map(), new Map()]);
    let m = row[face].get(a);
    if (!m) { m = L.shadows({ grid: table[g], h: base.h, w: base.w, pages: base.pages, face, lamp: base.lamp, thaw: base.thaw }, a); row[face].set(a, m); }
    return m;
  };
  return { base, grids: table, press, roll, carry, melt, freeze, ice, pages: base.pages, shadowsAt, traj };
}
// The ridden shadow as part of a state: its source, only where it matters and only when a fresh look at the table would find another one (two
// stones may shade one square; a pause must not change whose shadow carries you). undefined otherwise, so most states say nothing.
const rideOf = (w, fig, src, sh) => (src == null || L.isFloor(L.at(w, fig.c, fig.r)) || L.at(w, fig.c, fig.r) === 'A' || sh.get(fig.c + ',' + fig.r) === src ? undefined : src);
const keyOf = (s) => [s.c, s.r, s.a, s.face, s.g].join() + (s.hc != null ? ',' + s.hc + ',' + s.hr : '') + (s.src != null || s.hsrc != null ? ',on ' + s.src + ',' + s.hsrc : '');   // vol. 5 ch. 17: her square is part of the state (reply levels only)
// The book shut at the start, in the game: null when that is a death (the level starts over, nothing gained) or loses the level, else the way that is left.
function closedFirst(lv) {
  const E = require('./engine.js'), e = E.create(lv), died = E.act(e, ['a', 180]).ev.some((x) => x.type === 'die'), s = e.s, rows = s.grid.map((r) => r.join(''));
  if (died && e.angle === 0 && s.face === 0 && rows.join() === lv.map.join() && s.char.c === s.start.c && s.char.r === s.start.r) return null;
  const from = { c: s.char.c, r: s.char.r, a: e.angle, face: s.face, g: 0, ...(s.her ? { hc: s.her.c, hr: s.her.r } : {}) };
  return solve(lv, ANGLES, from, { B: grids({ ...lv, map: rows }) });
}

// a press on the way from p to s: the book closing, a turn of the book, or (trifold) the flap folding onto the right page
const pressed = (p, s) => (p.face === s.face ? L.modeOf(s.a) === 'fold' && L.modeOf(p.a) !== 'fold' : s.face === 1 || p.face === 1 || (s.face === 3 && p.face !== 3));
const worldOf = (B, s) => ({ grid: B.grids[s.g], h: B.base.h, w: B.base.w, pages: B.pages, face: s.face, char: { c: s.c, r: s.r }, start: B.base.start, lamp: B.base.lamp, thaw: B.base.thaw, reply: !!B.base.reply, her: s.hc != null ? { c: s.hc, r: s.hr } : null });
const startOf = (B) => ({ c: B.base.char.c, r: B.base.char.r, a: 0, face: 0, g: 0, ...(B.base.her ? { hc: B.base.her.c, hr: B.base.her.r } : {}) });
// vol. 5 ch. 17 「应」: one step of yours from state s onto cell n — and her answer (logic.js echo). still: the vol. 1–4 reader's model, in which she stands on G (needsReply).
// ch. 18 「渡」: still = 'swap' is the model in which a closed step never changes HER page (a one-sided stack is a wait for her: needsSwap).
// ch. 19 「封」: still = 'meet' is the model in which the wax admits both of you at once (the same square is a meeting): the world carries `meet`, neighbours() does not refuse the step (needsPass).
const stepTo = (w, s, n, mode, sh, still) => { if (s.src != null) { s = { ...s }; delete s.src; } if (s.hc == null) return { ...s, c: n.c, r: n.r }; let e = still === true ? null : L.echo(w, w.char, n, mode, sh); if (e && still === 'swap' && L.isRight(e.c) !== L.isRight(s.hc)) e = null; if (e && !e.waited && s.hsrc != null) { s = { ...s }; delete s.hsrc; } return { ...s, c: n.c, r: n.r, ...(e ? { hc: e.c, hr: e.r } : {}) }; };
// the goal in visible columns, with the face it lives on (null = left page)
function goalOf(base) {
  for (let r = 0; r < base.h; r++) for (let c = 0; c < base.grid[r].length; c++) if (base.grid[r][c] === 'G') {
    if (base.w === 3 * L.N) return { c: c < 2 * L.N ? c : c - 2 * L.N, r, face: null };   // trifold: a third-page letter reads as its home column (two mirrors)
    return c < 2 * L.N ? { c, r, face: c < L.N ? null : 0 } : { c: c - L.N, r, face: 1 };
  }
  return null;
}
// Turning the closed book over (logic.js flip): the state after it, null when it crushes you (a stone on the new facing
// page over your square), undefined when it is not allowed here (open, standing on the leaf, no third page).
function flipOf(B, s) {
  const w = worldOf(B, s);
  if (L.flipBlock(w, s.a)) return undefined;
  const turned = { ...w, face: s.face ^ 1 };
  if (L.crushed(turned, w.char, s.a)) return null;
  if (s.hc != null && L.crushed(turned, { c: s.hc, r: s.hr }, s.a)) return null;   // vol. 5: the turn crushes her too
  const to = B.carry(s.g, s.face ^ 1, { c: s.c, r: s.r });   // a crane under your feet flies to the page you turned to, with you
  const th = s.hc != null ? B.carry(s.g, s.face ^ 1, { c: s.hc, r: s.hr }) : null;
  return { c: to.c, r: to.r, a: s.a, face: s.face ^ 1, g: B.press(s.g, s.face ^ 1), ...(th ? { hc: th.c, hr: th.r } : {}) };
}
// What one node on a path reads as: the posture, '·T' when the third page faces, or 'flip' for the turn itself.
// Trifold: 'flap<b>' for the flap's crease at b (180 = folded onto the right page); '·F' marks the book moving with the flap folded.
const stepLabel = (s, prev) => {
  const tri = s.face >= 2 || (prev && prev.face >= 2) || (prev && prev.face !== s.face && s.face + prev.face === 3);
  if (tri && (s.face === 2 || (prev && prev.face !== s.face))) return `flap${s.face === 2 ? s.a : s.face === 3 ? 180 : 0}`;
  if (prev && prev.a === s.a && prev.face !== s.face) return 'flip';
  return `${L.modeOf(s.a)}${s.a}${s.face === 1 ? '·T' : s.face === 3 ? '·F' : ''}`;
};

// 0-1 BFS from `from` (default: the level start): angle changes and page turns cost 1, steps cost 0.
// A `from` state's g indexes a grid table, so pass that table as opts.B when starting mid-game.
function solve(level, angles = ANGLES, from = null, opts = {}) {
  const B = opts.B || grids(level);
  const start = from || startOf(B);
  const seen = new Map([[keyOf(start), null]]);
  const node = new Map([[keyOf(start), start]]);
  const dist = new Map([[keyOf(start), 0]]);
  const dq = [[start, 0]];
  while (dq.length) {
    const [s, cost] = dq.shift();
    if (cost > dist.get(keyOf(s))) continue;
    const mode = L.modeOf(s.a);
    const world = worldOf(B, s);
    if (opts.still === 'meet') world.meet = true;   // ch. 19: the model in which the wax admits both of you at once (needsPass)
    if (L.isWin(world, mode)) {
      const path = []; let k = keyOf(s), raw = 0;
      while (k) { path.unshift(node.get(k)); k = seen.get(k); raw++; }
      const cells = new Set(path.map((p) => p.c + ',' + p.r));
      const labels = path.map((p, i) => `${stepLabel(p, path[i - 1])}@${p.c},${p.r}`);
      return { cost, walk: raw - 1 - cost - (path.length > 1 && creaseOnly(path[path.length - 2], s) ? 1 : 0), cells, path,
        steps: labels.filter((x, i, arr) => i === 0 || x.split('@')[0] !== arr[i - 1].split('@')[0] || i === arr.length - 1) };
    }
    const next = [];
    for (const a of angles) {
      if (a === s.a) continue;
      const n = move(B, s, a, opts);
      if (n) next.push([n, 1]);
    }
    if (!opts.noFlip) { const f = flipOf(B, s); if (f) next.push([f, 1]); }
    for (const f of flaps(B, s, angles, opts)) if (f) next.push([f, creaseOnly(s, f) ? 0 : 1]);   // trifold: the second crease
    const sh = B.shadowsAt(s.g, s.face, s.a);
    for (const n of L.neighbours(world, world.char, mode, sh)) next.push([stepTo(world, s, n, mode, sh, opts.still), 0]);
    for (const [n, w] of next) {
      const k = keyOf(n);
      if (dist.has(k) && dist.get(k) <= cost + w) continue;
      dist.set(k, cost + w); seen.set(k, keyOf(s)); node.set(k, n);
      w ? dq.push([n, cost + w]) : dq.unshift([n, cost]);
    }
  }
  return null;
}

// Does a route found under another player's model (its path of states) survive on the real board? Hinge moves are replayed
// with move() / flipOf(), steps must still be neighbours, and the end must still win. vol. 4 ch. 13: the "ice is paper" route
// steps onto water, or the rest it ends on melts the ice under its feet.
function survives(level, path) {
  if (!path) return false;
  const B = grids(level);
  let cur = startOf(B);
  for (let i = 1; i < path.length; i++) {
    const p = path[i - 1], n = path[i];
    if (n.a !== p.a || n.face !== p.face) {
      let next;
      if (n.face !== p.face && n.a === p.a && (n.face === 1 || p.face === 1)) next = flipOf(B, cur);
      else if (p.face === 2 || n.face === 2 || (n.face !== p.face)) next = flapOf(B, cur, n.face === 2 ? n.a : n.face === 3 ? 180 : 0);
      else next = move(B, cur, n.a);
      if (!next) return false;
      cur = next;
    } else {
      const w = worldOf(B, cur);
      const sh = B.shadowsAt(cur.g, cur.face, cur.a);
      if (!L.neighbours(w, w.char, L.modeOf(cur.a), sh).some((x) => x.c === n.c && x.r === n.r)) return false;
      cur = stepTo(w, cur, n, L.modeOf(cur.a), sh);
    }
  }
  return L.isWin(worldOf(B, cur), L.modeOf(cur.a));
}

// Posture label for a sampled angle: what the player feels they did, not the exact degree.
const posture = (a) => (a >= L.FOLD_MIN ? 'fold' : a >= L.SHADE_MIN ? 'lean' : a >= L.POP_MIN ? 'pop' : 'open');

// How far the goal looks from here, to a player who reads the board and not the rules: Manhattan distance,
// in stacked columns when the book is closed, plus two for "it is on the other page" when it is open,
// plus two more when it is on a page that is not facing right now (you would have to turn the book).
function hOf(s, g) {
  if (s.hc != null) g = { c: s.hc, r: s.hr, face: null };   // vol. 5: the goal is wherever she is now
  if (!g) return 0;
  const turned = g.face != null && g.face !== s.face ? 2 : 0;
  if (L.modeOf(s.a) === 'fold') return Math.abs(L.proj(s.c) - L.proj(g.c)) + Math.abs(s.r - g.r) + turned;
  return Math.abs(s.c - g.c) + Math.abs(s.r - g.r) + (L.isRight(s.c) !== L.isRight(g.c) ? 2 : 0) + turned;
}

// A naive player: best-first search that always expands the state that looks closest to the goal
// (hOf), preferring fewer hinge moves on ties. Returns how many states it visits before winning —
// small when the board can be read straight, large when the obvious reading is wrong.
function greedy(level) {
  const B = grids(level), g = goalOf(B.base);
  const start = startOf(B);
  const seen = new Set([keyOf(start)]), visited = new Set();
  let open = [[hOf(start, g), 0, start]];
  while (open.length) {
    open.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    const [, hc, s] = open.shift(); visited.add([s.c, s.r, posture(s.a), s.face, s.g, s.hc, s.hr].join());
    const w = worldOf(B, s), mode = L.modeOf(s.a);
    if (L.isWin(w, mode)) return visited.size;
    const push = (n, cost) => { const k = keyOf(n); if (!seen.has(k)) { seen.add(k); open.push([hOf(n, g), cost, n]); } };
    const sh = B.shadowsAt(s.g, s.face, s.a);
    for (const n of L.neighbours(w, w.char, mode, sh)) push(stepTo(w, s, n, mode, sh), hc);
    for (const a of ANGLES) { if (a === s.a) continue; const n = move(B, s, a); if (n) push(n, hc + 1); }
    const f = flipOf(B, s); if (f) push(f, hc + 1);
    for (const n of flaps(B, s)) if (n) push(n, hc + (creaseOnly(s, n) ? 0 : 1));
  }
  return visited.size;
}

// Every state reachable by walking alone from s (no hinge move).
// memo (optional): keyOf(s) -> the closure, for callers that ask for the same state's closure many times (analyse).
function closure(B, s, memo = null) {
  const k0 = keyOf(s);
  if (memo) { const hit = memo.get(k0); if (hit) return hit; }
  const seen = new Map([[k0, s]]), q = [s];
  for (let qi = 0; qi < q.length; qi++) {
    const x = q[qi], w = worldOf(B, x), mode = L.modeOf(x.a), sh = B.shadowsAt(x.g, x.face, x.a);
    for (const n of L.neighbours(w, w.char, mode, sh)) {
      const ns = stepTo(w, x, n, mode, sh), nk = keyOf(ns);
      if (!seen.has(nk)) { seen.set(nk, ns); q.push(ns); }
    }
  }
  const out = [...seen.values()];
  if (memo) memo.set(k0, out);
  return out;
}

// Difficulty metric v2 (design-difficulty.md §2). Explores every reachable state (cell, angle, face, grid) and measures
//   structure (v1): par, forks (distinct minimal posture sequences; 1 = one idea), walk, trap (a crush from solid paper
//     on the optimal route), window (sampled lean angles that work; ≤ 2 = precision or a ride), combo (mechanics needed)
//   what the owner actually feels (v2):
//   greedy   – states a naive best-first player (hOf) visits before winning
//   misdirect– the goal-direct first hinge move (closest-looking cell, posture that minimises hOf, ties → close)
//              kills you or leaves you strictly worse off than the start (more changes to go, or none)
//   undo     – hinge moves in the optimal solution immediately followed by another hinge move (no step between):
//              the fold/lean was a tool or a ride, not a way to get somewhere
//   away     – steps in the optimal solution that increase the apparent goal distance (walk away to get there)
//   dead     – collapsed (cell, posture, face, grid) states from which the goal cannot be reached without undo
//   deadEnds – dead basins (components of the dead region) with ≥ 3 such states: you can keep playing, lost
//   before   – the level cannot be solved if the book starts already stamped: something must happen BEFORE the first
//              close (the close takes it away) — the first "don't do the obvious thing yet" rule
//   made     – the solution walks a shadow of a stone that was not on that page at the start: you built the shadow
//   score = par + [forks = 1] + [walk ≥ 8] + [trap] + [window ≤ 2] + [combo ≥ 3]
//         + [greedy ≥ 25] + [greedy ≥ 60] + [misdirect] + [undo ≥ 1] + [away ≥ 3] + [deadEnds ≥ 1] + [dead ≥ 12] + [before] + [made]
function analyse(level) {
  const best = solve(level);
  if (!best) return null;
  const B = grids(level), g = goalOf(B.base);
  const world = (s) => worldOf(B, s);
  const start = startOf(B);
  const nodes = new Map([[keyOf(start), start]]), rev = new Map(), fwd = new Map(), wins = new Set(), traps = new Set();
  let kills = 0;
  const queue = [start];
  for (let qi = 0; qi < queue.length; qi++) {
    const s = queue[qi], k = keyOf(s), w = world(s), mode = L.modeOf(s.a);
    fwd.set(k, []);
    if (L.isWin(w, mode)) { wins.add(k); continue; }
    const out = [];
    for (const a of ANGLES) {
      if (a === s.a) continue;
      const n = move(B, s, a);
      if (n === undefined) continue;   // trifold: a refused flap fold
      if (!n) { kills++; if (L.isFloor(L.at(w, s.c, s.r))) traps.add(k); continue; }   // a kill from solid paper = a crush
      out.push(n);
    }
    const f = flipOf(B, s);
    if (f === null) { kills++; traps.add(k); } else if (f) out.push(f);   // turning the book onto a stone is a crush from paper
    for (const n of flaps(B, s)) { if (n) out.push(n); else { kills++; if (L.isFloor(L.at(w, s.c, s.r))) traps.add(k); } }   // trifold: the flap
    const sh = B.shadowsAt(s.g, s.face, s.a);
    for (const n of L.neighbours(w, w.char, mode, sh)) out.push(stepTo(w, s, n, mode, sh));
    for (const n of out) {
      const nk = keyOf(n);
      if (!rev.has(nk)) rev.set(nk, []);
      rev.get(nk).push(k); fwd.get(k).push(nk);
      if (!nodes.has(nk)) { nodes.set(nk, n); queue.push(n); }
    }
  }
  const alive = new Set(wins), q2 = [...wins];
  for (let qi = 0; qi < q2.length; qi++) { const k = q2[qi]; for (const p of rev.get(k) || []) if (!alive.has(p)) { alive.add(p); q2.push(p); } }
  // collapse angles to postures so a wide lean window does not count as many dead ends
  const collapse = (s) => [s.c, s.r, posture(s.a), s.face, s.g, s.hc, s.hr].join();
  const aliveC = new Set([...alive].map((k) => collapse(nodes.get(k))));
  const deadKeys = [...nodes.keys()].filter((k) => !alive.has(k));
  const deadC = new Set(deadKeys.map((k) => collapse(nodes.get(k))).filter((c) => !aliveC.has(c)));
  // dead basins: components of the dead region (undirected over moves), sized in collapsed states
  const seenDead = new Set(); let deadEnds = 0, deadDepth = 0;
  for (const k0 of deadKeys) {
    if (seenDead.has(k0)) continue;
    const comp = new Set(), q = [k0]; seenDead.add(k0);
    for (let qi = 0; qi < q.length; qi++) {
      const k = q[qi]; comp.add(collapse(nodes.get(k)));
      for (const n of [...(fwd.get(k) || []), ...(rev.get(k) || [])]) if (!alive.has(n) && !seenDead.has(n)) { seenDead.add(n); q.push(n); }
    }
    const size = [...comp].filter((c) => !aliveC.has(c)).length;
    if (size >= 3) deadEnds++;
    deadDepth = Math.max(deadDepth, size);
  }
  // distinct minimal posture sequences
  const seqs = new Set();
  const trap = [...traps].some((k) => { const s = nodes.get(k); return best.cells.has(s.c + ',' + s.r); });
  // what a hinge move feels like: closing or opening further while shadows are in play reads as one idea ("keep going")
  const label = (a0, a) => { const p = posture(a), p0 = posture(a0); if (p === 'lean' || (p0 === 'lean' && p !== 'fold')) return a > a0 ? 'lean+' : 'lean−'; return p; };
  // rec(s, depth) = the posture sequences that win from s within depth hinge ideas, as ' → '-joined suffixes in the order a
  // depth-first walk first meets them. Memoised per (state, depth): reply boards reach the same state down many sequences.
  const clMemo = new Map(), recMemo = new Map();
  const rec = (s, depth) => {
    const rk = keyOf(s) + '|' + depth;
    const hit = recMemo.get(rk); if (hit) return hit;
    const found = new Set();
    const add = (lab, n) => { for (const t of rec(n, depth - 1)) found.add(t ? lab + ' → ' + t : lab); };
    const cl = closure(B, s, clMemo);
    if (cl.some((x) => L.isWin(world(x), L.modeOf(x.a)) || flaps(B, x, [0, 180]).some((n) => n && creaseOnly(x, n)))) found.add('');
    else if (depth > 0) {
      for (const a of ANGLES) {
        if (a === s.a || posture(a) === posture(s.a) && posture(a) !== 'lean') continue;
        const nexts = new Map();
        for (const x of cl) {
          const n = move(B, x, a);
          if (n) nexts.set(keyOf(n), n);
        }
        for (const n of nexts.values()) add(label(s.a, a), n);
      }
      const flips = new Map();
      for (const x of cl) { const f = flipOf(B, x); if (f) flips.set(keyOf(f), f); }
      for (const n of flips.values()) add('flip', n);
      if (s.face !== 2) for (const b of ANGLES) {   // trifold: each flap posture from a flat book is one idea
        const nexts = new Map();
        for (const x of cl) { const n = flapOf(B, x, b); if (n) nexts.set(keyOf(n), n); }
        for (const n of nexts.values()) add('flap' + posture(b), n);
      }
    }
    const out = [...found];
    recMemo.set(rk, out);
    return out;
  };
  for (const t of rec(start, Math.min(best.cost, 3))) seqs.add(t);   // the posture-sequence enumeration is exponential in par; past 3 report forks as 1 (postmortem §6)
  const dead = deadC.size, forks = best.cost > 3 ? 1 : seqs.size;
  const explore = new Set([...nodes.values()].map(collapse)).size;   // how much board × posture there is to wander
  // precision: how many sampled lean angles can stand in for the lean the optimal solution uses (0 = it needs a ride)
  const usesLean = best.path.some((x) => posture(x.a) === 'lean');
  const window = usesLean ? SHADE.filter((keep) => { const s = solve(level, ANGLES.filter((a) => !SHADE.includes(a) || a === keep)); return s && s.cost === best.cost; }).length : SHADE.length;
  // combination: how many of the game's mechanics this level cannot be solved without
  const flags = report(level, false), combo = MECHANICS.filter((k) => flags[k]).length;

  // ---- v2: the naive player ----
  const naive = greedy(level);
  // the goal-direct first move: from wherever you can walk at the start, the hinge move that makes the goal look
  // closest (ties: the fuller close — closing is what a player does first)
  let direct = null;
  for (const x of closure(B, start)) for (const a of ANGLES) {
    if (a === 0) continue;
    const imagined = { c: x.c, r: x.r, a, face: 0, g: 0, ...(x.hc != null ? { hc: x.hc, hr: x.hr } : {}) }, h = hOf(imagined, g);
    if (!direct || h < direct.h || (h === direct.h && a > direct.a)) direct = { h, a, from: x };
  }
  let misdirect = false;
  if (direct) {
    const n = move(B, direct.from, direct.a);
    if (!n) misdirect = true;                                             // crushed or dropped
    else { const rest = solve(level, ANGLES, n, { B }); misdirect = !rest || rest.cost > best.cost; }
  }
  // insight moves along the optimal path: hinge moves with no step between, and steps away from the goal
  let undo = 0, away = 0;
  // a turn of the closed book is not counted as a hinge move here: close → turn is the rule, not a fold used as a tool
  for (let i = 1; i < best.path.length; i++) {
    const p = best.path[i - 1], s = best.path[i];
    if (s.a !== p.a) { const n = best.path[i + 1]; if (n && n.a !== s.a) undo++; }
    else if (s.face === p.face && hOf(s, g) > hOf(p, g)) away++;
  }
  // twist: the mechanic used in a way its teaching level did not show
  const stampedStart = solve(level, ANGLES, { ...start, g: B.press(0, 0) }, { B });
  const before = !stampedStart;
  const made = best.path.some((s) => {
    if (s.g === 0 || posture(s.a) !== 'lean' || L.isFloor(L.at(world(s), s.c, s.r))) return false;   // either page (ch. 8: a glued stone's shadow on the lifted page)
    const src = B.shadowsAt(s.g, s.face, s.a).get(s.c + ',' + s.r);
    return src != null && src !== 'm' && !L.isOpaque(B.base.grid[s.r][L.colOf(world(s), src, s.r)]);   // a loose stone that rolled casts a made shadow too; a bent shadow (ch. 15) has no column
  });
  const structure = best.cost + (forks === 1 ? 1 : 0) + (best.walk >= 8 ? 1 : 0) + (trap ? 1 : 0) + (window <= 2 ? 1 : 0) + (combo >= 3 ? 1 : 0);
  const insight = 2 * (misdirect ? 1 : 0) + 2 * (deadEnds >= 1 ? 1 : 0) + (dead >= 12 ? 1 : 0) + 2 * (before ? 1 : 0) + 2 * (made ? 1 : 0)
    + (naive >= 40 ? 1 : 0) + (undo >= 1 ? 1 : 0) + (away >= 3 ? 1 : 0);
  const score = Math.ceil(structure / 2) + insight;
  const tier = Object.keys(TIERS).find((t) => score >= TIERS[t][0] && score <= TIERS[t][1]);   // lowest tier the score fits
  return { par: best.cost, walk: best.walk, states: nodes.size, explore, dead, deadEnds, deadDepth, kills, forks, trap, window, combo,
    greedy: naive, misdirect, undo, away, before, made, structure, insight, score, tier, solutions: [...seqs] };
}

// Everything the solver knows about one level; tools/export.js ships it to the iOS tests.
function report(lv, withDifficulty = true) {
  const full = solve(lv);
  const noFold = solve(lv, ANGLES.filter((a) => a < L.FOLD_MIN));
  const noPop = solve(lv, ANGLES.filter((a) => a < L.POP_MIN || a > L.POP_MAX));
  const noShade = solve(lv, ANGLES.filter((a) => !SHADE.includes(a)));
  const oneShade = SHADE.some((keep) => solve(lv, ANGLES.filter((a) => !SHADE.includes(a) || a === keep)));
  const without = (ch, as = '.') => solve({ ...lv, map: lv.map.map((row) => row.split(ch).join(as)) });
  const all = lv.map.join('');
  const out = { solvable: !!full, changes: full ? full.cost : null, needsFold: !noFold, needsPop: !noPop };
  if (/[xr]/.test(all) && (lv.map.some((row) => /[xr]/.test(row.slice(L.N))) || all.includes('g') || (lv.lamp || '').includes('L'))) { out.needsShade = !noShade; out.needsRide = !oneShade; }
  if (all.includes('r')) out.needsRoll = !without('r', 'x');            // vol. 3 ch. 9: unsolvable with the loose stones glued down
  if (all.includes('r')) { const nf = solve(lv, ANGLES, null, { noFro: true }); out.needsFro = !nf || (full && nf.cost > full.cost); }   // vol. 3 ch. 11: unsolvable, or dearer, when a lean that comes back rolls nothing (passes only with a press)
  if (all.includes('r')) { const nh = solve(lv, ANGLES, null, { openPass: true }); out.needsHover = !nh || (full && nh.cost > full.cost); }   // vol. 3 ch. 11: unsolvable, or dearer, when every opening rolls (no re-close from a lean)
  if (all.includes('h')) out.needsCrane = !without('h');                // vol. 3 ch. 10: unsolvable with the cranes unfolded into plain paper
  if (lv.lamp && lv.lamp !== 'R') out.needsLamp = !solve({ ...lv, lamp: 'R' });   // ch. 8: unsolvable with the lamp back on the right bank
  if (all.includes('A')) out.needsGate = !without('A');                          // ch. 8: unsolvable with the angle gate laid down as paper
  if (all.includes('k')) out.needsKey = !without('k');
  if (all.includes('i')) out.needsInk = !without('i');
  if (all.includes('I')) out.needsWet = !without('I');                 // unsolvable with the wet ink dried into plain paper
  if (all.includes('I')) { const st = L.create(lv); L.stamp(st); st.face = 0; out.wetCloses = full ? full.steps.filter((x) => x.startsWith('fold')).length : null; }
  if (all.includes('g')) {
    out.needsGlue = !without('g');                                   // unsolvable with the glue wiped off
    const st = L.create(lv); out.glueFires = L.stamp(st).some((e) => e.type === 'glue');   // a stone really changes page
  }
  if (all.includes('s')) {   // vol. 5 ch. 19 「封」: needsSeal — the reader for whom the wax is plain paper (it never sticks) finds no route, a dearer one, or one that fails on the real board (the shadow he meant to ride is gone with the seal; the stack he walks is sealed)
    const nsl = without('s');
    out.needsSeal = !nsl || (full && nsl.cost > full.cost) || !survives(lv, nsl.path);
  }
  if (all.includes('~')) {   // vol. 4 ch. 13 「冰」
    const ni = solve({ ...lv, map: lv.map.map((row) => row.split('~').join('.')) });   // the ice as paper that never melts (the player who has not read it)
    out.needsIce = !ni || (full && ni.cost > full.cost) || !survives(lv, ni.path);   // dearer, or that player's route drowns on the real board
    const ns = solve(lv, ANGLES, null, { noShelter: true });   // shadows do not protect the ice: unsolvable, or dearer = the solution hides under a shadow
    out.needsShelter = !ns || (full && ns.cost > full.cost);
    if (all.includes('r')) {   // vol. 4 ch. 14 「滑」: the ch. 9 reader — on ice a loose stone rolls one square and stops — finds no route, a dearer one, or one that fails on the real board
      const nsl = solve(lv, ANGLES, null, { noSlide: true });
      out.needsSlide = !nsl || (full && nsl.cost > full.cost) || !survives(lv, nsl.path);
    }
  }
  if (lv.thaw) {   // vol. 4 ch. 16 「融」: the ch. 13 reader — water freezes back whenever the book lies flat or closes — finds no route, a dearer one, or one that fails on the real board (the water she counted on is water, the stack she walks through is a hole)
    const nt = solve({ ...lv, thaw: false });
    out.needsThaw = !nt || (full && nt.cost > full.cost) || !survives(lv, nt.path);
  }
  if (lv.reply) {   // vol. 5 ch. 17 「应」: needsReply — the vol. 1–4 reader (she stands on G) finds no route, a dearer one, or one that fails on the real board
    // (she walked away from where he aimed, or into the press); waits — steps of the solution she could not answer (the only way walking changes the distance)
    const nr = solve(lv, ANGLES, null, { still: true });
    out.needsReply = !nr || (full && nr.cost > full.cost) || !survives(lv, nr.path);
    out.waits = full ? full.path.filter((p, i) => i > 0 && p.a === full.path[i - 1].a && p.face === full.path[i - 1].face && (p.c !== full.path[i - 1].c || p.r !== full.path[i - 1].r) && p.hc === full.path[i - 1].hc && p.hr === full.path[i - 1].hr).length : 0;
    out.needsWait = out.waits >= 1;
    // vol. 5 ch. 18 「渡」: the ch. 17 reader, for whom the hinge moves only you — she does not ride (needsHerRide), cranes do not carry
    // her (needsHerFly), a closed step never changes her page (needsSwap) — finds no route, a dearer one, or one that fails on the real board
    const model = (o) => { const n = solve(lv, ANGLES, null, o); return !n || (full && n.cost > full.cost) || !survives(lv, n.path); };
    if ((lv.lamp || '').includes('L') || all.includes('r')) out.needsHerRide = model({ noHerRide: true }); if (all.includes('h')) out.needsHerFly = model({ noHerFly: true }); out.needsSwap = model({ still: 'swap' });
    if (all.includes('s')) out.needsPass = model({ still: 'meet' });   // vol. 5 ch. 19 「封」: the ch. 18 reader — "the same square is a meeting" — walks both of you into the sealed pair in one beat and finds no route, a dearer one, or one that passes on the real board
  }
  if (all.includes('m')) {   // vol. 4 ch. 15 「镜」: the mirror as a plain stone (its shadow lands and stops) — unsolvable, dearer, or that player's route fails on the real board
    const nm = solve({ ...lv, map: lv.map.map((row) => row.split('m').join('x')) });
    out.needsMirror = !nm || (full && nm.cost > full.cost) || !survives(lv, nm.path);
  }
  if (lv.trifold) out.needsTrifold = !solve(lv, ANGLES, null, { noFlap: true });   // vol. 3 ch. 12: unsolvable without turning the second crease
  else if (lv.map[0].length > 2 * L.N) out.needsFlip = !solve(lv, ANGLES, null, { noFlip: true });   // unsolvable without turning the page
  out.stepped15 = !!solve(lv, STEPPED);
  if (withDifficulty && full) {
    const d = analyse(lv);
    out.difficulty = { score: d.score, tier: d.tier, dead: d.dead, deadEnds: d.deadEnds, forks: d.forks, walk: d.walk, window: d.window, combo: d.combo,
      greedy: d.greedy, misdirect: d.misdirect, undo: d.undo, away: d.away, before: d.before, made: d.made };
  }
  return out;
}

const isWin = (B, s) => L.isWin(worldOf(B, s), L.modeOf(s.a));
module.exports = { rideOf, keyOf, isWin, stepTo, solve, analyse, report, greedy, move, sweep, flapOf, flaps, creaseOnly, pressed, stepLabel, isTri, grids, goalOf, hOf, posture, flipOf, startOf, worldOf, survives, ANGLES, STEPPED, SHADE, TIERS };
if (require.main !== module) return;
require('./test.js');   // logic.js unit tests (crush causes, block reasons); throws on failure
const GEN = require('./gen.js');   // metric v3 (difficulty-postmortem.md §3): solution length, decoys, wrong turns. Loaded here to avoid a require cycle.
// Minimal solution length (posture changes + steps) a tier must reach: the one number the owner's play confirmed
// tracks time-to-solve (postmortem §1.2). Scores below are floors; only teach–mid also have a ceiling.
// Per-tier gates (difficulty-postmortem.md §6, 卷一 retune). len = minimal solution (posture changes + steps): the one number
// the owner's play confirmed tracks time-to-solve. wrong = plausible-but-wrong hinge moves over the solution's decision
// points. noise = elements whose removal leaves the solution unchanged (decoys only a naive player falls for).
// Expected first-solve times: teach ≤ 30 s · easy ~1 min · mid 1–3 min · hard 2–4 min (ch.4: 3–6) · final 4–8 min.
const GATES = {
  teach: { lenMax: 10 },
  easy:  { lenMin: 6, noiseMax: 2 },
  mid:   { lenMin: 11, wrongMin: 3, noiseMax: 2 },
  hard:  { lenMin: 15, wrongMin: 6, noiseMax: 1 },
  final: { lenMin: 18, wrongMin: 8, noiseMax: 1 },
  dark:  { lenMin: 18, noiseMax: 2 },
};
const IDLE_MAX = 0.70;          // (gap cells + paper that carries nothing) / all cells, for mid and above (postmortem §1.1; teach / easy boards are allowed to be sparse)
const IDLE_MAX_3 = 0.80;        // three-page boards: only two of the three pages face at any moment, so the same absolute density (≥ 12 carrying cells on 5 rows) is 20% of 60 cells
const IDLE_MAX_TRI = 0.85;      // trifold boards (ch. 12): the left page must stay nearly empty by geometry — any left-page paper beside the stack path onto the folded leaf is a shortcut onto the third page (design-ch12.md §3.3, 12-3) — so a 4-row board carries ~10 cells of 48
const DEAD_FREE_CHAPTERS = 4;   // chapters whose levels may have no dead state at all (vol. 1: the game teaches, undo is a courtesy)

let ok = true;
const fail = (msg) => { ok = false; console.log('   ' + msg); };
const table = [], chapterPar = {};
LEVELS.forEach((lv, i) => {
  const r = report(lv);
  const full = solve(lv);
  console.log(`${i + 1} ${lv.id}${lv.optional ? ' (暗信)' : ''}: ${full ? 'changes=' + full.cost + ' steps=' + full.walk : 'UNSOLVABLE'}` +
    `  needsFold=${r.needsFold} needsPop=${r.needsPop}` +
    ('needsShade' in r ? `  needsShade=${r.needsShade} needsRide=${r.needsRide}` : '') +
    ('needsKey' in r ? `  needsKey=${r.needsKey}` : '') +
    ('needsInk' in r ? `  needsInk=${r.needsInk}` : '') +
    ('needsGlue' in r ? `  needsGlue=${r.needsGlue} glueFires=${r.glueFires}` : '') +
    ('needsWet' in r ? `  needsWet=${r.needsWet}` : '') +
    ('needsLamp' in r ? `  needsLamp=${r.needsLamp}` : '') +
    ('needsGate' in r ? `  needsGate=${r.needsGate}` : '') +
    ('needsRoll' in r ? `  needsRoll=${r.needsRoll}` : '') +
    ('needsCrane' in r ? `  needsCrane=${r.needsCrane}` : '') +
    ('needsFro' in r ? `  needsFro=${r.needsFro}` : '') +
    ('needsHover' in r ? `  needsHover=${r.needsHover}` : '') +
    ('needsFlip' in r ? `  needsFlip=${r.needsFlip}` : '') +
    ('needsTrifold' in r ? `  needsTrifold=${r.needsTrifold}` : '') +
    ('needsIce' in r ? `  needsIce=${r.needsIce} needsShelter=${r.needsShelter}` : '') +
    ('needsSlide' in r ? `  needsSlide=${r.needsSlide}` : '') +
    ('needsMirror' in r ? `  needsMirror=${r.needsMirror}` : '') +
    ('needsThaw' in r ? `  needsThaw=${r.needsThaw}` : '') +
    ('needsReply' in r ? `  needsReply=${r.needsReply} needsWait=${r.needsWait} waits=${r.waits}` : '') +
    ('needsSeal' in r ? `  needsSeal=${r.needsSeal} needsPass=${r.needsPass}` : ''));
  if (!full) { fail('UNSOLVABLE'); return; }
  console.log('   ' + full.steps.join(' → '));
  const d = lv.optional ? { score: 99, tier: 'final', structure: '-', insight: '-', par: full.cost, walk: full.walk, forks: '-', window: '-', combo: '-', trap: false, greedy: '-', misdirect: false, undo: '-', away: '-', dead: '-', deadEnds: '-', before: false, made: false } : analyse(lv);   // v2 analyse is exponential in par; 暗信 levels are gated by v3 only
  console.log(`   difficulty ${d.score} (${d.tier}) = structure ${d.structure}/2 + insight ${d.insight}  par=${d.par} walk=${d.walk} forks=${d.forks} window=${d.window} combo=${d.combo}${d.trap ? ' trap' : ''}` +
    `  | greedy=${d.greedy}${d.misdirect ? ' misdirect' : ''} undo=${d.undo} away=${d.away} dead=${d.dead} deadEnds=${d.deadEnds}${d.before ? ' before' : ''}${d.made ? ' made' : ''}  declared=${lv.tier}`);
  table.push({ n: i + 1, id: lv.id, d, declared: lv.tier });
  // accessibility: solvable with only the 15° keyboard / big-button steps (no precise slider)
  if (!r.stepped15) fail('NOT solvable with 15° steps');
  // fatigue budget (plan.md §12.3, tiered by difficulty-postmortem.md §1.4): posture changes and full closes per tier
  const shut = (x) => x.startsWith('fold') || x.startsWith('flip');   // a page turn happens inside one close
  const closes = full.steps.filter((x, i, arr) => x.startsWith('fold') && (i === 0 || !shut(arr[i - 1]))).length;
  const parMax = lv.optional ? PAR_MAX.dark : (PAR_MAX_CH[chapterOf(lv, i)] || {})[lv.tier] || PAR_MAX[lv.tier] || 3, closesMax = lv.optional ? CLOSES_MAX.dark : lv.tier === 'final' ? CLOSES_MAX.final : chapterOf(lv, i) === WET_CHAPTER ? CLOSES_MAX.wet : CLOSES_MAX.main;
  if (full.cost > parMax) fail(`OVER PAR: ${full.cost} posture changes (max ${parMax} for ${lv.optional ? '暗信' : lv.tier})`);
  if (closes > closesMax) fail(`OVER PAR: ${closes} full closes (max ${closesMax})`);
  if (lv.trifold) { const flapCloses = full.steps.filter((x, i, arr) => x === 'flap180' && arr[i - 1] !== 'flap180').length; if (flapCloses + closes > closesMax + 1) fail(`OVER PAR: ${closes} closes + ${flapCloses} flap folds (max ${closesMax + 1} presses: ch. 12 gives the flap one press of its own)`); }
  if (!lv.optional) { const ch = chapterOf(lv, i); chapterPar[ch] = (chapterPar[ch] || 0) + full.cost; }
  // difficulty: v2 score is a floor for every tier and a ceiling only for teach–mid (postmortem §1.6: the score
  // over-rates "one new fact" levels, so it may not promote a level; it may still keep a teaching level gentle)
  if (!TIERS[lv.tier]) fail(`no tier declared (one of ${Object.keys(TIERS).join(' / ')})`);
  else if (d.score < TIERS[lv.tier][0]) fail(`TIER MISMATCH: scored ${d.score} (${d.tier}), declared ${lv.tier} = ${TIERS[lv.tier].join('–')}`);
  else if (['teach', 'easy', 'mid'].includes(lv.tier) && d.score > TIERS[lv.tier][1]) fail(`TIER MISMATCH: scored ${d.score} (${d.tier}), declared ${lv.tier} = ${TIERS[lv.tier].join('–')}`);
  // v3 (tools/gen.js): hard and final levels must be long, declared lengths must hold, and decoys are capped
  const m = GEN.full(lv, false);
  if ('needsPass' in m) r.needsPass = m.needsPass;   // ch. 19: the meet model ties the real route on par; gen.js bestPath breaks the tie by steps (the same-beat entry is the shorter route), solve() does not — the gate reads gen's verdict
  const gate = lv.optional ? GATES.dark : GATES[lv.tier] || {}, tierName = lv.optional ? '暗信' : lv.tier;
  const idle = (m.voids + m.irrelevant) / (m.rows * m.cols);
  console.log(`   v3 len=${m.len} (par ${m.par} + steps ${m.steps}) wrong=${m.wrong} first=${m.firstWrong} narrow=${m.narrow}/${m.par} dead=${Math.round(m.deadFrac * 100)}% basins=${m.deadEnds} noise=${m.noise}${m.traps && m.traps.length ? ' traps=' + m.traps.join(',') : ''} blockers=${m.blockers} irrelevant=${m.irrelevant} idle=${Math.round(idle * 100)}% reuse=${m.reuse} | phases=${m.phases} configs=${m.configs} backs=${m.backs}${m.passes ? ` passes=${m.passes} fros=${m.fros}` : ''}`);
  // difficulty-v3.md batch 1: a reworked level declares the grid-changing presses (phases) and stone's-back closes (backs) it must keep
  if (lv.phases != null && m.phases < lv.phases) fail(`PHASES: ${m.phases} grid-changing presses in the solution, declared ≥ ${lv.phases}`);
  if (lv.backs != null && m.backs < lv.backs) fail(`BACKS: ${m.backs} closes from a stone's back, declared ≥ ${lv.backs}`);
  if (lv.rests != null && (m.rests || 0) < lv.rests) fail(`RESTS: ${m.rests || 0} rests in the lamp window in the solution, declared ≥ ${lv.rests}`);   // ch. 16: rests are the chapter's resource (each melts for good)
  if (lv.waits != null && (r.waits || 0) < lv.waits) fail(`WAITS: ${r.waits || 0} steps she could not answer in the solution, declared ≥ ${lv.waits}`);   // ch. 17: her waits are how the distance changes
  // ch. 19: "something must be done before the first close" is the idea of these levels. Declared, and then closing first gains nothing in the game:
  // it is a death and the level starts over, or no way is left from there. A level with her that has the property must say so.
  if (lv.reply && !!lv.before !== d.before) fail(lv.before ? 'BEFORE: declared, but the level can be solved with the book pressed at the start' : 'BEFORE: something must be done before the first close here; declare `before: true`');
  if (lv.before) { const won = closedFirst(lv); if (won) fail(`BEFORE: closed first, the level can still be won in ${won.cost} more turns`); }
  if (lv.fros != null && (m.fros || 0) < lv.fros) fail(`FROS: ${m.fros || 0} leans that come back without a press in the solution, declared ≥ ${lv.fros}`);   // ch. 11
  if (gate.lenMin && m.len < gate.lenMin) fail(`TOO SHORT: minimal solution is ${m.len} actions, ${tierName} needs ≥ ${gate.lenMin}`);
  if (gate.lenMax && m.len > gate.lenMax) fail(`TOO LONG for a teaching level: minimal solution is ${m.len} actions, max ${gate.lenMax}`);
  if (gate.wrongMin && m.wrong < gate.wrongMin) fail(`TOO READABLE: ${m.wrong} wrong turns over the solution, ${tierName} needs ≥ ${gate.wrongMin}`);
  if (lv.len != null && m.len !== lv.len) fail(`LENGTH CHANGED: declared len ${lv.len}, measured ${m.len}`);
  if (gate.noiseMax != null && m.noise > gate.noiseMax) fail(`${m.noise} DECOY elements (${m.decoys.join(' ')}), max ${gate.noiseMax} for ${tierName}`);
  // ch. 14: pieces declared `trap: [...]` are exempt from noise only when gen.js roles() proved them tempting AND fatal / irreversible
  if (m.fakeTraps && m.fakeTraps.length) fail(`declared trap is NOT a trap: ${m.fakeTraps.join(' ')} (removing it drops no wrong turn, or no crush / dead basin / before twist)`);
  const idleMax = lv.trifold ? IDLE_MAX_TRI : lv.map[0].length > 2 * L.N ? IDLE_MAX_3 : IDLE_MAX;
  if (!['teach', 'easy'].includes(lv.tier) && idle > idleMax) fail(`${Math.round(idle * 100)}% of the board carries nothing (${m.voids} gaps + ${m.irrelevant} idle cells), max ${idleMax * 100}% from mid up`);
  // every level must need the chapter's mechanic it was built on
  for (const need of lv.needs || []) if (!r[need]) fail(`does not need ${need}`);
  // vol. 1 has no dead ends by design (design-difficulty.md §1); from vol. 2 on they are a tool, and the game has undo
  if (chapterOf(lv, i) <= DEAD_FREE_CHAPTERS && d.dead) fail(`DEAD ENDS in a chapter-${chapterOf(lv, i)} level: ${d.dead}`);
  if (lv.optional) return;
});
for (const [ch, p] of Object.entries(chapterPar)) if (p > CHAPTER_PAR_MAX) fail(`chapter ${ch}: ${p} posture changes on the main path (max ${CHAPTER_PAR_MAX})`);
if (process.argv.includes('--table')) {
  console.log('\n| # | id | par | forks | walk | trap | window | combo | S | greedy | misdirect | undo | away | dead | deadEnds | before | made | I | score | tier |');
  console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const { n, id, d } of table) console.log(`| ${n} | ${id} | ${d.par} | ${d.forks} | ${d.walk} | ${d.trap ? 1 : 0} | ${d.window} | ${d.combo} | ${d.structure} | ${d.greedy} | ${d.misdirect ? 1 : 0} | ${d.undo} | ${d.away} | ${d.dead} | ${d.deadEnds} | ${d.before ? 1 : 0} | ${d.made ? 1 : 0} | ${d.insight} | **${d.score}** | ${d.tier} |`);
}
console.log(ok ? 'all levels solvable, also with 15° steps only; every tier met' : 'FAIL');
process.exit(ok ? 0 : 1);
