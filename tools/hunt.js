// Reversal hunt (design-ch7.md §8): hill-climb from a hand seed with gen.js fitness PLUS a structural predicate that states the level's expectation reversal (e.g. the turn fires a glue that takes a left stone; a glue becomes a stone before the ink ring reaches it). Boards that fail the predicate never enter the archive; the final ranking drops noise > 1. node tools/hunt.js <name> <seconds> <seed>
'use strict';
const P = require('path').join(__dirname, '..') + '/';   // run from anywhere: node tools/hunt.js <pocket|through|taken|twolamps|jump|hold|late|order|settle> <seconds> <seed>
const L = require(P + 'logic.js'), C = require(P + 'tools/check.js'), G = require(P + 'tools/gen.js');
const [name, secs, seedN] = [process.argv[2], process.argv[3] === 'seed' ? 0 : +process.argv[3] || 300, +process.argv[4] || 1];   // <seconds> = 'seed': score the hand seed only
const T = {
  pocket: { rows: 5, pages: 2, lamp: null, tiles: '.-xgI', par: 4, closes: 2, minpar: 3, need: 'wet', elements: 9, minlen: 15, phases: 2, backs: 1,
    seed: ['G.-..--.', '-x-.--..', '.g-I..x.', '--.--.S-', '..-.--..'],
    pred: (m, X) => { // 7-4 taught "ink spoils glue": here the ink is two squares from the glue, so the glue fires FIRST (press 1) and the ring is stopped by the stone it became (press 2). The player's 7-4 reading — glue dead, stone stays — has its own, shorter route (the variant with the glue as paper is solvable), which the real board does not allow (the real solution differs).
      const b = X.B.base.grid, g1 = X.B.G[X.B.press(0, 0)]; let fired = false, stopped = false, imagined = false, differs = false;
      for (let r = 0; r < b.length; r++) for (let c = 0; c < 8; c++) if (b[r][c] === 'g' && g1[r][c] === 'x') { fired = true;
        const v = b.map((row) => row.join('')); const mc = L.mirror(c); v[r] = v[r].slice(0, mc) + '.' + v[r].slice(mc + 1);
        const Bv = G.prep({ map: v }); const v2 = Bv.G[Bv.press(Bv.press(0, 0), 0)]; if (v2[r][c] === 'I') stopped = true;
        const w = b.map((row) => row.join('')); w[r] = w[r].slice(0, c) + '.' + w[r].slice(c + 1);
        const mw = G.measure({ map: w }); if (mw.solvable && mw.len <= m.len) { imagined = true; if (mw.solution !== m.solution) differs = true; } }
      return [fired, stopped, imagined, differs, m.closes >= 2, m.backs >= 1, m.phases >= 2, m.needsWet]; } },
  through: { rows: 4, pages: 3, lamp: null, tiles: '.-xI', par: 5, closes: 3, minpar: 4, need: 'flip+wet', elements: 8, minlen: 18, phases: 3, backs: 0,
    seed: ['G--.----..x.', '-.-I-.---..-', '..x---.Sx---', '---.-----.I-'],
    pred: (m, X) => [m.goalFace !== 1, m.needsFlip, (m.flips || 0) >= 2, m.phases >= 3, m.needsWet, m.closes >= 1] },
  taken: { rows: 5, pages: 2, lamp: 'LR', tiles: '.-xgI', par: 4, closes: 2, minpar: 3, need: 'lamp+ride', elements: 9, minlen: 15, phases: 1, backs: 0,
    seed: ['-.-..-x-', 'g-x.-..x', '.-S.-x.-', 'x--.g--.', '.----G--'],
    pred: (m, X) => { // the solution rides a shadow on the LIFTED page cast by a stone glue moved there; the first close also prints wet ink onto the lifted page
      const st = X.states; let madeR = false;
      for (const s of st) { if (G_posture(s.a) !== 'lean' || !L.isRight(s.c) || L.isFloor(L.at(X.B.world(s.g, s.face), s.c, s.r))) continue;
        const src = X.B.shadowsAt(s.g, s.face, s.a).get(s.c + ',' + s.r); if (src != null && src !== 'A' && X.B.base.grid[s.r][src] !== 'x') madeR = true; }
      return [madeR, m.glueFires, m.needsLamp, m.ride, m.needsWet, m.closes >= 1]; } },
  twolamps: { rows: 4, pages: 3, lamp: 'LR', tiles: '.-xgIA', par: 5, closes: 3, minpar: 4, need: 'lamp+flip+glue', elements: 10, minlen: 18, phases: 2, backs: 0,
    seed: ['.x.gx.-.G---', '.x-.--g.--.-', '.-A--...-I--', '--I..S...---'],
    pred: (m, X) => { // the turn itself fires a glue that takes a LEFT-page stone away (its shadow on the third page goes with it)
      const st = X.states; let turnGlue = false, rideT = false;
      for (let i = 1; i < st.length; i++) { if (st[i].face === st[i - 1].face) continue; const a = X.B.G[st[i - 1].g], b = X.B.G[st[i].g];
        for (let r = 0; r < a.length; r++) for (let c = 0; c < 4; c++) if (a[r][c] === 'x' && b[r][c] !== 'x') turnGlue = true; }
      for (const s of st) if (s.face === 1 && G_posture(s.a) === 'lean' && !L.isFloor(L.at(X.B.world(s.g, s.face), s.c, s.r))) rideT = true;
      return [turnGlue, rideT, m.needsFlip, m.needsLamp, m.needsGlue, m.phases >= 2, m.closes >= 1]; } },
  // ---- vol. 3 ch. 9 「滚」 (docs/design-ch9.md): one predicate per reversal ----
  jump: { rows: 4, pages: 2, lamp: null, tiles: '.-xr', par: 3, closes: 1, minpar: 2, need: 'roll+shade', elements: 6, minlen: 11, phases: 0, backs: 0,
    seed: ['-----G.-', '-.-S.--.', '.--..---', '-.-....r'],
    pred: (m, X) => { // the solution walks or rides a shadow that the DRAWN board does not cast at that angle: the stone rolled a column before the shadow appeared
      let jump = false; for (const s of X.states) { if (G_posture(s.a) !== 'lean' || L.isFloor(L.at(X.B.world(s.g, s.face), s.c, s.r))) continue;
        const src = X.B.shadowsAt(s.g, s.face, s.a).get(s.c + ',' + s.r); if (src == null || src === 'A') continue;
        if (!L.shadows(X.B.world(0, s.face), s.a).has(s.c + ',' + s.r)) jump = true; }
      return [jump, m.needsRoll, m.needsShade, m.closes <= 1]; } },
  hold: { rows: 4, pages: 2, lamp: null, tiles: '.-xr', par: 3, closes: 1, minpar: 2, need: 'roll', elements: 6, minlen: 11, phases: 0, backs: 0,
    seed: ['----..r-', '..-...r-', '----S-.G', '-.-.----'],
    pred: (m, X) => { // at some pass of the solution the figure stands crease-side of a loose stone and holds it: the roll with her there differs from the roll without her
      let held = false; const st = X.states; for (let i = 1; i < st.length; i++) { const p = st[i - 1], s = st[i]; if (p.face !== s.face || p.a === s.a || !L.passes(p.a, s.a) || !L.isRight(p.c)) continue;
        if (X.B.roll(p.g, p.face, { c: p.c, r: p.r }) !== X.B.roll(p.g, p.face, null)) held = true; }
      return [held, m.needsRoll, (m.rolls || 0) >= 2]; } },
  late: { rows: 5, pages: 2, lamp: null, tiles: '.-xr', par: 4, closes: 2, minpar: 3, need: 'roll', elements: 8, minlen: 15, phases: 0, backs: 1,
    seed: ['----S-r-', '.--..xx-', 'x---...r', '.x--r-.-', '---G----'],
    pred: (m, X) => { // the solution closes from a square the DRAWN board marks as crushed (a loose stone over it): the roll of the same sweep moves the stone off it first
      let late = false; const st = X.states; for (let i = 1; i < st.length; i++) { const p = st[i - 1], s = st[i]; if (s.face !== p.face || G_posture(s.a) !== 'fold' || !L.passes(p.a, s.a)) continue;   // a close from FLAT: the roll comes first
        const w0 = { ...X.B.world(p.g, p.face), char: { c: p.c, r: p.r } }; if (L.isFloor(L.at(w0, p.c, p.r)) && L.crushed(w0, { c: p.c, r: p.r }, L.FOLD_MIN)) late = true; }   // standing on paper the drawn board marks crushed
      return [late, m.needsRoll, m.closes >= 1, (m.rolls || 0) >= 2]; } },
  order: { rows: 5, pages: 2, lamp: null, tiles: '.-xrg', par: 4, closes: 2, minpar: 3, need: 'roll+glue', elements: 8, minlen: 15, phases: 1, backs: 0,
    seed: ['Sg-x-.rr', 'x.-.---.', '----.r..', '--.--x--', '--G-----'],
    pred: (m, X) => { // a glue that faces NOTHING on the board you close from takes a stone at the press: the roll of the same sweep put one in front of it (roll comes before glue)
      let late = false; const st = X.states; for (let i = 1; i < st.length; i++) { const p = st[i - 1], s = st[i]; if (s.face !== p.face || G_posture(s.a) !== 'fold' || G_posture(p.a) === 'fold') continue;
        const g0 = X.B.G[p.g], g1 = X.B.G[s.g]; for (let r = 0; r < g0.length; r++) for (let c = 0; c < 4; c++) if (g0[r][c] === 'g' && !L.isOpaque(g0[r][L.mirror(c)]) && g1[r][c] === 'x') late = true; }
      return [late, m.needsRoll, m.needsGlue, m.closes >= 1]; } },
  settle: { rows: 5, pages: 2, lamp: null, tiles: '.-xrg', par: 5, closes: 2, minpar: 4, need: 'roll', elements: 9, minlen: 18, phases: 1, backs: 1,
    seed: ['.x.-...-', '..-..xr-', 'rx--S-gG', 'gr----.r', '.--.-.--'],
    pred: (m, X) => { // the pass you do not see: a lean that comes back (two passes, no press) is on the solution, or the opening after a close rolls a stone the closed walk relied on
      const st = X.states, hinge = []; for (let i = 1; i < st.length; i++) if (st[i].a !== st[i - 1].a && st[i].face === st[i - 1].face) hinge.push(i);
      let fro = false, openRoll = false;
      for (let k = 0; k < hinge.length; k++) { const i = hinge[k], p = st[i - 1], s = st[i];
        if (L.passes(p.a, s.a) && G_posture(p.a) === 'fold' && X.B.roll(p.g, p.face, { c: p.c, r: p.r }) !== p.g) openRoll = true;
        const j = hinge[k + 1]; if (j == null) continue; const q = st[j - 1], t = st[j];
        if (L.passes(p.a, s.a) && L.passes(q.a, t.a) && G_posture(s.a) !== 'fold' && G_posture(p.a) !== 'fold' && G_posture(t.a) !== 'fold') fro = true; }
      return [fro || openRoll, m.needsRoll, (m.rolls || 0) >= 2, (m.fills || 0) >= 1, m.before, m.closes >= 1]; } },
  // ---- vol. 3 ch. 10 「鹤」 (docs/design-ch10.md): the crane flies at every press, whether you want it to or not ----
  shuttle: { rows: 5, pages: 2, lamp: null, tiles: '.-xgh', par: 4, closes: 2, minpar: 3, need: 'crane', elements: 8, minlen: 15, phases: 0, backs: 0, carries: 1,
    seed: ['S.h.-...', '..--..x.', '-.x..g.-', '...-..-.', '--.-...G'],
    pred: (m, X) => { // the solution is carried once, and later presses again from a square that is NOT the crane's while a crane on its page flies (standing on it again would carry you back)
      const st = X.states; let off = false;
      for (let i = 1; i < st.length; i++) { const p = st[i - 1], s = st[i]; if (s.face !== p.face || G_posture(s.a) !== 'fold' || G_posture(p.a) === 'fold') continue;
        const wb = X.B.world(p.g, p.face), wa = X.B.world(s.g, s.face); if (L.at(wb, p.c, p.r) === 'h' || L.isRight(s.c) !== L.isRight(p.c)) continue;
        const c0 = L.isRight(p.c) ? 4 : 0; for (let r = 0; r < X.B.h; r++) for (let c = c0; c < c0 + 4; c++) if (L.at(wb, c, r) === 'h' && L.at(wa, c, r) !== 'h') off = true; }
      return [(m.carries || 0) >= 1, off, m.needsCrane, m.closes >= 2]; } },
  ground: { rows: 5, pages: 2, lamp: null, tiles: '.-xrh', par: 4, closes: 2, minpar: 3, need: 'roll+crane', elements: 8, minlen: 15, phases: 0, backs: 0, carries: 1,
    seed: ['-.h...r-', 'S.----..', '.x-.--..', 'x.-.--.G', '--------'],   // the hand seed meets the predicate (len 12): the climb starts feasible
    pred: (m, X) => { // the drawn board shows a left-page crane's landing free with a loose stone one square outward of it: a close from flat rolls the stone onto the landing FIRST and the crane stays (with you on it, the stone comes down on you). The solution's FIRST close rides THAT crane (after passes that rolled the stone past the landing)
      const b = X.B.base.grid, st = X.states; let set = false, grounded = false, n = 0; const g1 = X.B.G[X.B.press(X.B.roll(0, 0, null), 0)];
      for (let i = 1; i < st.length; i++) { const p = st[i - 1], s = st[i]; if (s.face !== p.face || G_posture(s.a) !== 'fold' || G_posture(p.a) === 'fold') continue; n++;
        if (n === 1 && !L.isRight(p.c) && L.isRight(s.c) && b[p.r][p.c] === 'h' && b[p.r][7 - p.c] === '.' && b[p.r][8 - p.c] === 'r') { set = true; if (g1[p.r][p.c] === 'h') grounded = true; } }
      return [set, grounded, m.needsRoll, m.needsCrane, (m.rolls || 0) >= 1, m.closes >= 1]; } },
  soak: { rows: 5, pages: 2, lamp: null, tiles: '.-xIh', par: 4, closes: 2, minpar: 3, need: 'wet+crane', elements: 8, minlen: 15, phases: 2, backs: 0,
    seed: ['S.h.-...', '-.--.I..', '..--..-G', '-.x..-..', '.--.-...'],
    pred: (m, X) => { // the crane's landing is a gap beside wet ink: the bleed of the same press soaks the crane before it flies; it is wet ink on YOUR page now and the next press spreads a ring from it — a square of that ring is on the solution
      const b = X.B.base.grid, g1 = X.B.G[X.B.press(0, 0)], g2 = X.B.G[X.B.press(X.B.press(0, 0), 0)]; let soaked = false, road = false;
      for (let r = 0; r < b.length; r++) for (let c = 0; c < 8; c++) if (b[r][c] === 'h' && g1[r][c] === 'I') { soaked = true;
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nc = c + dc, nr = r + dr; if (nc < 0 || nc >= 8 || nr < 0 || nr >= b.length || L.isRight(nc) !== L.isRight(c)) continue;
          if (b[nr][nc] === '-' && g2[nr][nc] === 'I' && X.states.some((s) => s.c === nc && s.r === nr && X.B.G[s.g][nr][nc] === 'I')) road = true; } }
      return [soaked, road, m.needsWet, m.needsCrane, m.closes >= 2, m.phases >= 2]; } },
  ferry: { rows: 5, pages: 2, lamp: null, tiles: '.-xrh', par: 5, closes: 2, minpar: 4, need: 'roll+crane', elements: 8, minlen: 15, phases: 0, backs: 0, carries: 2,
    seed: ['S.h.....', '-.--.r-.', '.G-..r..', 'x---.-..', '..-..-r.'],
    pred: (m, X) => { // the crane flies back and forth at every close: the solution rides it OVER and BACK (carried twice), and between the two it stands on the right page holding a loose stone through a pass (9-4) — you crossed only to hold the stone
      let held = false; const st = X.states; for (let i = 1; i < st.length; i++) { const p = st[i - 1], s = st[i]; if (p.face !== s.face || p.a === s.a || !L.passes(p.a, s.a) || !L.isRight(p.c)) continue;
        if (X.B.roll(p.g, p.face, { c: p.c, r: p.r }) !== X.B.roll(p.g, p.face, null)) held = true; }
      return [(m.carries || 0) >= 2, held, m.needsRoll, m.needsCrane, m.closes >= 2]; } },
  over: { rows: 4, pages: 3, lamp: null, tiles: '.-xh', par: 5, closes: 3, minpar: 4, need: 'flip+crane', elements: 8, minlen: 18, phases: 0, backs: 0,
    seed: ['S.h.....-..-', '.-.-.x..-.-.', '--.......-G.', '.x-.-...-.-.'],
    pred: (m, X) => { // the turn is a press too: a flip in the solution carries the figure, standing on a left-page crane, to the THIRD page
      const st = X.states; let flipCarry = false; for (let i = 1; i < st.length; i++) if (st[i].face !== st[i - 1].face && L.isRight(st[i].c) !== L.isRight(st[i - 1].c)) flipCarry = true;
      return [flipCarry, m.needsFlip, m.needsCrane, m.closes >= 1]; } },
  // ---- vol. 3 ch. 11 「来回」 (docs/design-ch11.md): a lean that comes back rolled everything twice and pressed nothing ----
  still: { rows: 4, pages: 2, lamp: 'L', tiles: '.-xr', par: 3, closes: 1, minpar: 2, need: 'roll+lamp', elements: 7, minlen: 11, phases: 0, backs: 0, fros: 1,
    seed: ['x---S.r-', '.---.-.G', '-x--..r.', '----.---'],
    pred: (m, X) => { // between the two passes of a lean that comes back, the figure stands on the LIFTED page on a left-lamp shadow — floor the rolls do not move (the stone that casts it is on the flat page)
      let onL = false; for (const s of X.states) { if (G_posture(s.a) !== 'lean' || !L.isRight(s.c) || L.isFloor(L.at(X.B.world(s.g, s.face), s.c, s.r))) continue;
        const src = X.B.shadowsAt(s.g, s.face, s.a).get(s.c + ',' + s.r); if (src != null && src !== 'A' && !L.isRight(src)) onL = true; }
      return [(m.fros || 0) >= 1, onL, m.needsLamp, m.needsRoll, m.needsFro]; } },
  stay: { rows: 4, pages: 2, lamp: null, tiles: '.-xrh', par: 3, closes: 1, minpar: 3, need: 'roll+crane', elements: 8, minlen: 11, phases: 0, backs: 0, fros: 1, carries: 1,
    seed: ['S.h.....', '-.--..r-', '..--.-.G', 'x---..r.'],
    pred: (m, X) => { // the crane carries you over (one close); on the far page you buy two more passes WITHOUT closing (a second close would fly the crane — and you with it if you stood on it)
      const st = X.states; let carryAt = -1; for (let i = 1; i < st.length; i++) if (G_posture(st[i].a) === 'fold' && G_posture(st[i - 1].a) !== 'fold' && L.isRight(st[i].c) !== L.isRight(st[i - 1].c)) { carryAt = i; break; }
      const fr = frosOf(st); return [carryAt > 0, fr.some(([i]) => i > carryAt), m.needsCrane, m.needsRoll, m.needsFro, m.closes <= 1]; } },
  gatefro: { rows: 5, pages: 2, lamp: null, tiles: '.-xrA', par: 5, closes: 2, minpar: 4, need: 'roll+gate', elements: 9, minlen: 15, phases: 0, backs: 0, fros: 1,
    seed: ['S.-..A.r', '.x--.-..', '--.-..r.', '.--x.-.G', '-.-.----'],
    pred: (m, X) => { // the gate stands only while the lean lasts and a loose stone never rolls INTO it: between the two passes of a lean that comes back the figure walks through the gate; somewhere on the way a loose stone is stopped by a gate
      const st = X.states; let through = false, stopped = false; for (const s of st) { const w = X.B.world(s.g, s.face); if (G_posture(s.a) === 'lean' && L.at(w, s.c, s.r) === 'A') through = true;
        for (let r = 0; r < X.B.h; r++) for (let c = 5; c < 8; c++) if (L.at(w, c, r) === 'r' && L.at(w, c - 1, r) === 'A') stopped = true; }
      return [(m.fros || 0) >= 1, through, stopped, m.needsGate, m.needsRoll, m.needsFro]; } },
  turn: { rows: 4, pages: 3, lamp: null, tiles: '.-xr', par: 6, closes: 3, minpar: 5, need: 'roll+flip', elements: 10, minlen: 18, phases: 0, backs: 0, fros: 1,
    seed: ['S..-...r-.r-', '.x-..-..-.-.', '---.-..-..-G', '.-.--..r--.-'],
    pred: (m, X) => { // after the turn the lifted page is the THIRD page: a pass on the turned book rolls its stones while a loose stone on the right page (the back of the leaf) stays where you left it
      const st = X.states; let third = false; for (let i = 1; i < st.length; i++) { const p = st[i - 1], s = st[i]; if (p.face !== 1 || s.face !== 1 || p.a === s.a || !L.passes(p.a, s.a)) continue;
        if (X.B.roll(p.g, 1, { c: p.c, r: p.r }) === p.g) continue; const g = X.B.G[p.g]; for (let r = 0; r < X.B.h; r++) for (let c = 4; c < 8; c++) if (g[r][c] === 'r') third = true; }
      return [third, (m.fros || 0) >= 1, m.needsFlip, m.needsRoll, m.needsFro]; } },
  hover: { rows: 5, pages: 2, lamp: null, tiles: '.-xrh', par: 5, closes: 2, minpar: 4, need: 'roll+crane', elements: 9, minlen: 15, phases: 0, backs: 0, carries: 2,
    seed: ['S.h.-..r', '.x--.-..', '..-..r..', '-.-x....', '---.-..G'],
    pred: (m, X) => { // two presses with NO pass between (closed → a lean → closed again): the crane carries you over and back while the loose stones keep still — open flat between the closes (the chapter 9/10 habit) and they roll twice
      return [hoversOf(X.states).length >= 1, m.needsHover, (m.carries || 0) >= 2, m.needsCrane, m.needsRoll]; } },
  inkhover: { rows: 5, pages: 2, lamp: null, tiles: '.-xrI', par: 5, closes: 2, minpar: 4, need: 'roll+wet', elements: 9, minlen: 15, phases: 2, backs: 0,
    seed: ['S.-I-..r', '.x--.-..', '..-..r..', '-.-x....', '---.-..G'],
    pred: (m, X) => { // two presses, one pass: the wet ink bleeds twice while the loose stones roll once
      return [hoversOf(X.states).length >= 1, m.needsHover, m.needsWet, m.needsRoll, m.phases >= 2]; } },
  frog: { rows: 4, pages: 2, lamp: null, tiles: '.-xrg', par: 4, closes: 1, minpar: 3, need: 'roll+glue', elements: 8, minlen: 12, phases: 0, backs: 0, fros: 1,
    seed: ['S.g.-.r.', '.x--..-.', '..-..r..', '-.-x...G'],
    pred: (m, X) => { // a lean that comes back is the solution's way past a glue: the same two passes bought with a close and an opening let the glue take the stone at its first stop
      return [(m.fros || 0) >= 1, m.needsFro, m.needsRoll, m.needsGlue || /g/.test(X.B.base.grid.map((r) => r.join('')).join(''))]; } },
  // ---- vol. 3 ch. 12 「三折」 (docs/design-ch12.md): the third page on its own crease. Predicates read MAP columns (mc / pg below) ----
  home: { rows: 3, trifold: true, lamp: null, tiles: '.-x', par: 2, closes: 1, minpar: 2, need: 'trifold', elements: 4, minlen: 6, phases: 0, backs: 0,
    seed: ['S..-..-.-...', '.-.-.x-.-G-.', '...-....-...'],
    pred: (m, X) => { // the letter is on the third page; the solution folds the flap, closes the book, and walks a stack from the left page straight onto the third page (two mirrors: the same column)
      const st = X.states, gC = X.B.base.grid.findIndex((row) => row.includes('G')) >= 0 && X.B.base.grid.some((row) => row.indexOf('G') >= 8); let home = false;
      for (let i = 1; i < st.length; i++) { const p = st[i - 1], s = st[i]; if (p.face === 3 && s.face === 3 && p.a === s.a && G_posture(s.a) === 'fold' && pg(X, p) === 0 && pg(X, s) === 2) home = true; }
      return [gC, home, m.needsTrifold]; } },
  rigid: { rows: 3, trifold: true, lamp: null, tiles: '.-xr', par: 3, closes: 1, minpar: 2, need: 'roll', elements: 5, minlen: 7, phases: 0, backs: 0,
    seed: ['S.-..-.-r...', '-.-..-.-..-.', '..-...-G.-..'],
    pred: (m, X) => { // lying flat the third page is one stiff leaf with the right page: lifted with the book, its loose stone rolls OVER the second crease onto the right page — the solution has that roll, and needs it
      const st = X.states; let over = false;
      for (let i = 1; i < st.length; i++) { const p = st[i - 1], s = st[i]; if (p.face !== 0 || s.face !== 0 || p.a === s.a || !L.passes(p.a, s.a)) continue;
        const g0 = X.B.G[p.g], g1 = X.B.G[X.B.roll(p.g, 0, L.isRight(p.c) ? { c: p.c, r: p.r } : null)]; for (let r = 0; r < X.B.h; r++) if (g0[r][8] === 'r' && g1[r][8] !== 'r') over = true; }
      return [over, m.needsRoll]; } },
  leaf: { rows: 3, trifold: true, lamp: null, tiles: '.-xr', par: 3, closes: 1, minpar: 3, need: 'trifold+roll', elements: 5, minlen: 11, phases: 0, backs: 0,
    seed: ['-....--x.r.G', '--------S--.', '.--..--..r.-'],   // 12-2 from rigid seed 1 #1, lengthened (mid needs len ≥ 11)
    pred: (m, X) => { const st = X.states; let over = false;
      for (let i = 1; i < st.length; i++) { const p = st[i - 1], s = st[i]; if (p.face !== 0 || s.face !== 0 || p.a === s.a || !L.passes(p.a, s.a)) continue;
        const g0 = X.B.G[p.g], g1 = X.B.G[X.B.roll(p.g, 0, L.isRight(p.c) ? { c: p.c, r: p.r } : null)]; for (let r = 0; r < X.B.h; r++) if (g0[r][8] === 'r' && g1[r][8] !== 'r') over = true; }
      return [over, m.needsRoll, m.needsTrifold, m.len >= 11]; } },
  rigid2: { rows: 3, trifold: true, lamp: null, tiles: '.-xr', par: 3, closes: 1, minpar: 3, need: 'trifold+roll', elements: 5, minlen: 8, phases: 0, backs: 0,
    seed: ['S.-..-..r.-.', '-.-..-.-.-G.', '..-...-..-..'],
    pred: (m, X) => { // as rigid, but the letter is on the third page: the solution first lifts the book with the third page LYING FLAT (its stone rolls over the second crease onto the right page), and only then folds the third page
      const st = X.states; let over = -1, flap = -1;
      for (let i = 1; i < st.length; i++) { const p = st[i - 1], s = st[i]; if (s.face === 3 && p.face !== 3 && flap < 0) flap = i; if (p.face !== 0 || s.face !== 0 || p.a === s.a || !L.passes(p.a, s.a)) continue;
        const g0 = X.B.G[p.g], g1 = X.B.G[X.B.roll(p.g, 0, L.isRight(p.c) ? { c: p.c, r: p.r } : null)]; for (let r = 0; r < X.B.h; r++) if (g0[r][8] === 'r' && g1[r][8] !== 'r' && over < 0) over = i; }
      return [over > 0 && flap > over, X.B.base.grid.some((row) => row.indexOf('G') >= 8), m.needsRoll, m.needsTrifold]; } },
  hole: { rows: 4, trifold: true, lamp: null, tiles: '.-x', par: 3, closes: 1, minpar: 2, need: 'trifold', elements: 6, minlen: 9, phases: 0, backs: 0,
    seed: ['S-..-..G..-.', '.-.x--..-..-', '..-.-.-.-.-.', '.-..-.-..-..'],
    pred: (m, X) => { // the solution stands, closed with the flap folded, on a right-page square seen THROUGH a hole of the third page — filling that hole with paper breaks the level
      const st = X.states; let through = false, needed = false; const cells = new Set();
      for (const s of st) { if (s.face !== 3 || s.c < 4) continue; const c = mc(X, s); if (c < 8) { through = true; cells.add(c + ',' + s.r); } }
      for (const k of cells) { const [c, r] = k.split(',').map(Number); const v = X.B.base.grid.map((row) => row.join('')); const T = 15 - c; if (v[r][T] !== '-') continue; v[r] = v[r].slice(0, T) + '.' + v[r].slice(T + 1); if (!G.measure({ map: v, trifold: true }).solvable) needed = true; }
      return [through, needed, m.needsTrifold]; } },
  away: { rows: 4, trifold: true, lamp: null, tiles: '.-xr', par: 4, closes: 2, minpar: 3, need: 'trifold+roll', elements: 8, minlen: 13, phases: 0, backs: 0,
    seed: ['S..-.--.-.r.', '.x.-..-..-..', '...-.-..r-.-', '.-.-....-.G.'],
    pred: (m, X) => { // with the flap folded and the book lifted, a third-page loose stone rolls AWAY from its own crease (map column up): the solution has such a roll, and needs the rolls
      const st = X.states; let away = false;
      for (let i = 1; i < st.length; i++) { const p = st[i - 1], s = st[i]; if (p.face !== 3 || s.face !== 3 || p.a === s.a || !L.passes(p.a, s.a)) continue;
        const g0 = X.B.G[p.g], g1 = X.B.G[X.B.roll(p.g, 3, L.isRight(p.c) ? { c: p.c, r: p.r } : null)];
        for (let r = 0; r < X.B.h; r++) for (let c = 8; c < 11; c++) if (g0[r][c] === 'r' && g1[r][c] !== 'r' && g1[r][c + 1] === 'r') away = true; }
      return [away, m.needsRoll, m.needsTrifold]; } },
  drop: { rows: 4, trifold: true, lamp: null, tiles: '.-xr', par: 4, closes: 2, minpar: 3, need: 'trifold+roll', elements: 7, minlen: 13, phases: 0, backs: 0,
    seed: ['S..-..-.-...', '.x.-.--..r--', '...-..-.-..G', '.-.-....-...'],
    pred: (m, X) => { // with the third page folded and the book lifted, a third-page loose stone rolls AWAY from its own crease and falls THROUGH one of its holes onto the right page (into a right-page gap: a bridge there) — the solution has that roll and needs it
      const st = X.states; let drop = false;
      for (let i = 1; i < st.length; i++) { const p = st[i - 1], s = st[i]; if (p.face !== 3 || s.face !== 3 || p.a === s.a || !L.passes(p.a, s.a)) continue;
        const g0 = X.B.G[p.g], g1 = X.B.G[X.B.roll(p.g, 3, L.isRight(p.c) ? { c: p.c, r: p.r } : null)];
        for (let r = 0; r < X.B.h; r++) for (let c = 8; c < 12; c++) if (g0[r][c] === 'r' && g1[r][c] !== 'r' && g0[r][14 - c] !== g1[r][14 - c]) drop = true; }
      return [drop, m.needsRoll, m.needsTrifold]; } },
  order2: { rows: 4, trifold: true, lamp: null, tiles: '.-xrh', par: 5, closes: 2, minpar: 4, need: 'trifold+crane+roll', elements: 8, minlen: 18, phases: 0, backs: 0,
    seed: ['S.------.---', '-h----.-.r.G', '------------', '------------'],
    pred: (m, X) => { // fold order decides ground (12-6): a crane carries you left → right at a close with the third page OPEN, and right → third at the press of the third page — not left → third at one close with the third page folded (the 12-1 habit)
      const st = X.states; let lr = false, rt = false, lt = false;
      for (let i = 1; i < st.length; i++) { const p = st[i - 1], s = st[i]; if (!C.pressed(p, s)) continue; const a = pg(X, p), b = pg(X, s);
        if (s.face === 0 && a === 0 && b === 1) lr = true; if (s.face === 3 && p.face !== 3 && a === 1 && b === 2) rt = true; if (s.face === 3 && p.face === 3 && a === 0 && b === 2) lt = true; }
      return [lr, rt, !lt, m.needsCrane, m.needsRoll, m.needsTrifold]; } },
  back: { rows: 5, trifold: true, lamp: null, tiles: '.-xr', par: 4, closes: 2, minpar: 4, need: 'trifold+roll', elements: 5, minlen: 15, phases: 0, backs: 0,
    seed: ['S.------.---', '..------.r.x', '----------.-', '--------G..-', '------------'],   // the hand board: len 11
    pred: (m, X) => { // 12-4 「回」: the stone on your column rolls AWAY and comes BACK. Fold the third page first (12-1) and it rolls to its crease, off your column; close and — with the third page folded the low side is the book's crease — it rolls back onto your column and onto you. The solution instead lifts the book with the third page flat first (12-2: it rolls over the second crease, off the third page), then folds, then closes on that same square
      const st = X.states; let rigid = -1, flap = -1, close = null;
      for (let i = 1; i < st.length; i++) { const p = st[i - 1], s = st[i]; if (s.face === 3 && p.face !== 3 && flap < 0) flap = i;
        if (p.face === 3 && s.face === 3 && G_posture(s.a) === 'fold' && G_posture(p.a) !== 'fold' && !close) close = p;
        if (p.face === 0 && s.face === 0 && p.a !== s.a && L.passes(p.a, s.a) && rigid < 0) { const g0 = X.B.G[p.g], g1 = X.B.G[X.B.roll(p.g, 0, null)]; for (let r = 0; r < X.B.h; r++) if (g0[r][8] === 'r' && g1[r][8] !== 'r') rigid = i; } }
      let kill = false; if (close && !L.isRight(close.c)) { const lv = { map: X.B.base.grid.map((r) => r.join('')), trifold: true }, B2 = C.grids(lv); const n1 = C.flapOf(B2, { c: close.c, r: close.r, a: 0, face: 0, g: 0 }, 180); if (n1) kill = C.move(B2, n1, 180) === null; }
      return [rigid > 0 && flap > rigid, kill, m.needsRoll, m.needsTrifold, (m.wrong || 0) >= 6]; } },
  finale: { rows: 5, trifold: true, lamp: null, tiles: '.-xrh', par: 5, closes: 2, minpar: 4, need: 'trifold+roll+crane', elements: 8, minlen: 18, phases: 0, backs: 0,
    seed: ['S.------.---', '-h----.-.r.G', '------------', '------------', '------------'],   // the crane core (len 7)
    pred: (m, X) => { // 12-6: the order of the two folds decides what the left page meets — a crane carries you at a close with the third page OPEN (left meets right), the third page is folded later, and folding it first at the same square kills (the third page's stone comes back, 12-4)
      const st = X.states; let lr = false, flap = -1, close0 = -1, close = null;
      for (let i = 1; i < st.length; i++) { const p = st[i - 1], s = st[i]; if (s.face === 3 && p.face !== 3 && flap < 0) flap = i;
        if (p.face === 0 && s.face === 0 && G_posture(s.a) === 'fold' && G_posture(p.a) !== 'fold') { if (close0 < 0) close0 = i; if (pg(X, p) === 0 && pg(X, s) === 1) { lr = true; if (!close) close = p; } } }
      let kill = false; if (close) { const lv = { map: X.B.base.grid.map((r) => r.join('')), trifold: true }, B2 = C.grids(lv); const n1 = C.flapOf(B2, { c: close.c, r: close.r, a: 0, face: 0, g: 0 }, 180); if (n1) kill = C.move(B2, n1, 180) === null; else kill = n1 === null; }
      return [lr, close0 > 0 && flap > close0, kill, m.needsCrane, m.needsRoll, m.needsTrifold, (m.wrong || 0) >= 8]; } },
  flaphover: { rows: 4, trifold: true, lamp: null, tiles: '.-xrh', par: 5, closes: 2, minpar: 4, need: 'trifold+crane+roll', elements: 8, minlen: 15, phases: 0, backs: 0,
    seed: ['S..-..-.-...', '.x.-.h-..r.-', '...-..-.-.G.', '.-.-..-.-...'],
    pred: (m, X) => { // 12-5: the third page hovers — folded, opened only to a lean (no pass), folded again: two presses of the third page on the right page and none of its stones roll; a crane carries you at a press of the third page
      const st = X.states; let hover = false, carry = false;
      for (let i = 1; i < st.length; i++) { const p = st[i - 1], s = st[i]; if (p.face === 3 && s.face === 2 && L.standing(s.a) && s.a < L.FOLD_MIN) { for (let j = i + 1; j < st.length; j++) { if (st[j].face === 3) { hover = true; break; } if (st[j].face !== 2 || !L.standing(st[j].a)) break; } }
        if (s.face === 3 && p.face !== 3 && pg(X, p) !== pg(X, s)) carry = true; }
      return [hover, carry, m.needsCrane, m.needsTrifold]; } },
  flaphover2: { rows: 4, trifold: true, lamp: null, tiles: '.-xrg', par: 5, closes: 2, minpar: 4, need: 'trifold+roll', elements: 8, minlen: 15, phases: 1, backs: 0,
    seed: ['S..-..-.-...', '.g.-.x-..r.-', '...-..-.-.G.', '.-.-..-.-...'],
    pred: (m, X) => { // 12-5 (design-ch12.md §3.2 candidate): the third page hovers — folded, opened only to a lean (no pass, its stones stay), folded again — and the hover is needed (every opening rolls → dearer / unsolvable); a left-page glue fires on the way (through a hole onto the right page)
      const st = X.states; let hover = false;
      for (let i = 1; i < st.length; i++) { const p = st[i - 1], s = st[i]; if (p.face === 3 && s.face === 2 && L.standing(s.a) && s.a < L.FOLD_MIN) { for (let j = i + 1; j < st.length; j++) { if (st[j].face === 3) { hover = true; break; } if (st[j].face !== 2 || !L.standing(st[j].a)) break; } } }
      return [hover, m.needsHover, m.glueFires, m.needsTrifold]; } },
  crane2: { rows: 4, trifold: true, lamp: null, tiles: '.-xh', par: 4, closes: 2, minpar: 3, need: 'trifold+crane', elements: 7, minlen: 12, phases: 0, backs: 0,
    seed: ['S.h.-..-.-..', '.-.-.x.-.-..', '..-..-..-.G.', '.x--.-.-.-..'],
    pred: (m, X) => { // a crane carries you twice — once at a press of the book, once at the press of the flap onto the right page — and the second carry ends on the third page
      const st = X.states; let book = false, flap = false;
      for (let i = 1; i < st.length; i++) { const p = st[i - 1], s = st[i]; if (pg(X, p) === pg(X, s) || !C.pressed(p, s)) continue;
        if (s.face === 3 && p.face !== 3) { if (pg(X, s) === 2) flap = true; } else if (pg(X, s) !== pg(X, p)) book = true; }
      return [book, flap, m.needsCrane, m.needsTrifold]; } },
  flapfro: { rows: 4, trifold: true, lamp: null, tiles: '.-xr', par: 5, closes: 2, minpar: 4, need: 'trifold+roll', elements: 8, minlen: 14, phases: 0, backs: 0,
    seed: ['S..-.-..-.r.', '.x.-.-..r-..', '...-....-.-.', '.-.-.-..-..G'],
    pred: (m, X) => { // two creases count their own passes: the third page's loose stones roll on the FLAP's crease (a flap lean that comes back, no press) and also on the book's — the solution has a third-page roll from each crease
      const st = X.states; let flapRoll = false, bookRoll = false;
      for (let i = 1; i < st.length; i++) { const p = st[i - 1], s = st[i]; const ga = X.B.G[p.g], gb = X.B.G[s.g]; let moved = false;
        for (let r = 0; r < X.B.h; r++) for (let c = 8; c < 12; c++) if ((ga[r][c] === 'r') !== (gb[r][c] === 'r')) moved = true;
        if (!moved) continue; const flap = p.face === 2 || s.face === 2 || (p.face !== s.face); if (flap && !C.pressed(p, s)) flapRoll = true; if (!flap) bookRoll = true; }
      return [flapRoll, bookRoll, m.needsRoll, m.needsTrifold]; } },
  order: { rows: 4, trifold: true, lamp: null, tiles: '.-xrh', par: 6, closes: 3, minpar: 4, need: 'trifold+crane', elements: 9, minlen: 16, phases: 0, backs: 0,
    seed: ['S.h.-..-.-..', '.-.-.r.-.-..', '..-..-..-.G.', '.x--.-.-.r..'],
    pred: (m, X) => { // the order of the folds decides what the left page meets: the solution closes the book once with the third page OPEN (left meets right) and once with it FOLDED (left meets the third page), and a crane flies at each
      const st = X.states; let open = false, folded = false;
      for (let i = 1; i < st.length; i++) { const p = st[i - 1], s = st[i]; if (p.face !== s.face || !C.pressed(p, s)) continue;
        const w0 = X.B.world(p.g, p.face); let crane = false; for (let r = 0; r < X.B.h; r++) for (let c = 0; c < 8; c++) if (L.at(w0, c, r) === 'h' && L.at(X.B.world(s.g, s.face), c, r) !== 'h') crane = true;
        if (crane && s.face === 0) open = true; if (crane && s.face === 3) folded = true; }
      return [open, folded, m.needsCrane, m.needsTrifold]; } },
  // ---- vol. 4 ch. 13 「冰」 (docs/design-ch13.md): the REST in the lamp window melts the lit page's unshadowed ice; a shadow is an umbrella; the press crushes ----
  thaw: { rows: 3, pages: 2, lamp: null, tiles: '.-x~', par: 3, closes: 1, minpar: 2, need: 'ice', elements: 6, minlen: 11, phases: 0, backs: 0,
    seed: ['G-~S...x', '--------', '--------'],
    pred: (m, X) => { // 13-2: the solution melts ice ON PURPOSE — it stands on, or rides, a shadow over a square that is ice on the drawn board: on ice a shadow carries no one, over the water it does
      const st = X.states; let onWater = false, rideWater = false;
      for (let i = 1; i < st.length; i++) { const s = st[i], p = st[i - 1]; const here = L.at(X.B.world(s.g, s.face), s.c, s.r), there = L.at(X.B.world(p.g, p.face), p.c, p.r);
        if (here === 'u') onWater = true; if (s.a !== p.a && s.face === p.face && (s.c !== p.c || s.r !== p.r) && (here === 'u' || there === 'u')) rideWater = true; }
      return [onWater, rideWater, m.needsIce, m.ride]; } },
  shade: { rows: 4, pages: 2, lamp: null, tiles: '.-x~A', par: 3, closes: 1, minpar: 2, need: 'ice+shelter', elements: 7, minlen: 11, phases: 0, backs: 0, shelters: 1,
    seed: ['S~A~.x.x', '---~----', '---G----', '--------'],
    pred: (m, X) => { // 13-3: the umbrella — the solution RESTS in the lamp window standing on ice under a shadow, and its next hinge move leaves the window (flat, or a close) with the figure still on the river: on a shadow over water that move drops you
      const st = X.states; let umbrella = false;
      for (let i = 1; i < st.length; i++) { const s = st[i], p = st[i - 1]; if (s.a === p.a || s.face !== p.face || !L.lit(s.a)) continue;
        if (L.at(X.B.world(s.g, s.face), s.c, s.r) !== '~' || !X.B.shadowsAt(s.g, s.face, s.a).has(s.c + ',' + s.r)) continue;
        for (let j = i + 1; j < st.length; j++) if (st[j].a !== st[j - 1].a || st[j].face !== st[j - 1].face) { if (!L.lit(st[j].a) && X.B.base.grid[st[j - 1].r][st[j - 1].c] === '~') umbrella = true; break; } }
      return [umbrella, m.needsShelter, m.needsIce, (m.shelters || 0) >= 1]; } },
  slip: { rows: 4, pages: 2, lamp: null, tiles: '.-xr~', par: 3, closes: 1, minpar: 2, need: 'ice+shelter', elements: 7, minlen: 12, phases: 0, backs: 0, shelters: 2,
    seed: ['S-~-.x.r', '---G----', '--------', '--------'],
    pred: (m, X) => { // 13-4: the umbrella slides — two rests in the window in a row (a lean, then another lean, no flat between): at the first the figure is on the river under a shadow (on sheltered ice, or on the shadow itself), at the second it stands on ICE that the moved shadow still covers; and at the first rest some other hinge move kills (stop at the wrong angle and the ice under you melts)
      const st = X.states; let two = false, kill = false; const shaded = (x) => X.B.shadowsAt(x.g, x.face, x.a).has(x.c + ',' + x.r), onIce = (x) => L.at(X.B.world(x.g, x.face), x.c, x.r) === '~' && shaded(x);
      for (let i = 1; i < st.length; i++) { const s = st[i], p = st[i - 1]; if (s.a === p.a || s.face !== p.face || !L.lit(s.a) || !L.lit(p.a)) continue;
        if (shaded(p) && onIce(s)) { two = true; const kk = X.g.kills.get(X.g.key(p)); if (kk && kk.n) kill = true; } }
      return [two, kill, m.needsShelter, m.needsIce]; } },
  crack: { rows: 4, pages: 2, lamp: null, tiles: '.-xr~g', par: 4, closes: 1, minpar: 3, need: 'ice', elements: 8, minlen: 15, phases: 1, backs: 0,
    seed: ['G~~...r.', '---xg---', '---S----'],   // the hand board (design-ch13.md): par 4, len 9 — the direct close crushes (2,0) and the river is cut; as paper the same close is harmless
    pred: (m, X) => { // 13-5: the press crushes the ice under the stones AS THEY LIE AFTER THE ROLL of the same sweep. A close from the start crushes an ice square the solution needs; the solution rolls the loose stone first (two passes before its close) so that its own close crushes nothing it still has to walk
      const st = X.states, b = X.B.base.grid, g1 = X.B.G[X.B.press(X.B.roll(0, 0, null), 0)], path = new Set(st.map((s) => s.c + ',' + s.r)); let direct = false;
      for (let r = 0; r < b.length; r++) for (let c = 0; c < 8; c++) if (b[r][c] === '~' && g1[r][c] === '-' && path.has(c + ',' + r)) direct = true;
      let passes = 0, closeOk = false, closed = false;
      for (let i = 1; i < st.length; i++) { const p = st[i - 1], s = st[i]; if (s.face !== p.face || s.a === p.a) continue; if (L.passes(p.a, s.a)) passes++;
        if (G_posture(s.a) === 'fold' && G_posture(p.a) !== 'fold' && !closed) { closed = true; const ga = X.B.G[s.g], after = new Set(st.slice(i).map((x) => x.c + ',' + x.r)); let hit = false;
          for (let r = 0; r < b.length; r++) for (let c = 0; c < 8; c++) if (ga[r][c] === '-' && b[r][c] === '~' && after.has(c + ',' + r)) hit = true; closeOk = passes >= 2 && !hit; } }
      const pv = G.measure(mk(X.B.base.grid.map((r) => r.join('').replace(/~/g, '.')))); const iceCauses = pv.solvable && !pv.before;   // with the river as paper the first close is NOT a dead end: the ice is what the press breaks
      return [direct, closeOk, iceCauses, (m.rolls || 0) >= 1, m.needsIce, m.before, m.closes >= 1]; } },
  take: { rows: 4, pages: 2, lamp: null, tiles: '.-x~g', par: 4, closes: 2, minpar: 4, need: 'ice+shelter', elements: 8, minlen: 15, phases: 1, backs: 0, shelters: 1,
    seed: ['g~-~-x.x', '..--.---', 'S--.-G--', '--------'],   // hunt take seed 1 #1 (len 10), to be lengthened to hard (len ≥ 15)
    pred: (m, X) => { // 13-6: glue takes the umbrella — the stone whose shadow shelters the figure at a rest of the solution faces GLUE on the drawn board, so the first press takes it to the other page; the solution shelters under it BEFORE it presses (close first to look, the habit since vol. 2, and the umbrella is gone: before)
      const st = X.states; let glued = false, pressAt = st.length;
      for (let i = 1; i < st.length; i++) if (C.pressed(st[i - 1], st[i])) { pressAt = i; break; }
      for (let i = 1; i < pressAt; i++) { const s = st[i]; if (!L.lit(s.a)) continue; const w = X.B.world(s.g, s.face); if (L.at(w, s.c, s.r) !== '~') continue;
        const src = X.B.shadowsAt(s.g, s.face, s.a).get(s.c + ',' + s.r); if (src == null || src === 'A') continue; if (L.at(w, L.mirror(src), s.r) === 'g') glued = true; }
      return [glued, m.before, m.needsShelter, m.needsIce, m.closes >= 1]; } },
  // ---- vol. 4 ch. 14 「滑」 (docs/design-ch14.md): on ice a loose stone slides to the first square that is not ice; water sinks it into paper for good ----
  slide: { rows: 3, pages: 2, lamp: null, tiles: '.-xr~', par: 2, closes: 1, minpar: 1, need: 'roll+slide', elements: 6, minlen: 6, maxlen: 10, phases: 0, backs: 0, slides: 1,
    seed: ['S.-.~~~r', '...G----', '--------'],
    pred: (m, X) => { // 14-1: a pass of the solution slides a stone two or more ice squares; the one-square reader (ch. 9) is wrong about where it lies
      let far = false; for (const [p] of passesOf(X.states)) if (rollEv(X, p).some((e) => e.slid >= 2)) far = true;
      return [far, m.needsSlide, m.needsRoll]; } },
  aim: { rows: 4, pages: 2, lamp: 'L', tiles: '.-xr~A', par: 3, closes: 1, minpar: 2, need: 'roll+slide+lamp', elements: 8, minlen: 11, phases: 0, backs: 0, sinks: 1,
    seed: ['..x.-.G-', '.---A~~r', 'S.x.....', '--------'],
    pred: (m, X) => { // 14-2: rest first, pass second — a stone sinks in WATER that a rest of the solution melted (ice on the drawn board) and the solution walks that square afterwards: the rest chose where the stone stops
      return [sunk(X, { water: true, walked: true }), (m.rests || 0) >= 1, m.needsSlide, m.needsLamp, m.needsIce]; } },
  plug: { rows: 4, pages: 2, lamp: 'L', tiles: '.-xr~', par: 4, closes: 1, minpar: 3, need: 'roll+slide+lamp', elements: 8, minlen: 15, phases: 0, backs: 0, sinks: 1,
    seed: ['G.x..~~r', '..-.-...', 'S.x.~~~r', '--------'],
    pred: (m, X) => { // 14-3: the sunk stone is paper the press cannot crush — it sinks (in water a rest made) in a square that faces a stone; a close follows; the solution walks that square after the close
      return [sunk(X, { water: true, faces: true, closed: true, walked: true }), (m.rests || 0) >= 1, m.needsSlide, m.needsLamp, m.closes >= 1]; } },
  hover14: { rows: 4, pages: 2, lamp: null, tiles: '.-xr~g', par: 4, closes: 2, minpar: 3, need: 'roll+slide', elements: 9, minlen: 15, phases: 1, backs: 0, slides: 1,
    seed: ['S.g.-~~r', '.x--.-..', '..-..~r.', '---.-..G'],
    pred: (m, X) => { // 14-4: open a little and close again — no pass, the stone at the ice's edge does not slide: two presses with the stone still. Open flat between them (the ch. 9 habit) and it slides
      return [hoversOf(X.states).length >= 1, m.needsHover, (m.slides || 0) >= 1, m.needsSlide]; } },
  brake: { rows: 4, pages: 2, lamp: null, tiles: '.-xr~', par: 4, closes: 1, minpar: 3, need: 'roll+slide+brake', elements: 8, minlen: 15, phases: 0, backs: 0, brakes: 1,
    seed: ['G-......', '..x.S~~r', '--.-....', '........'],
    pred: (m, X) => { // 14-5: the body is the brake — the stone sinks before her feet, in a square a left stone faces; a close follows and crushes nothing there; the solution walks it after the close
      return [sunk(X, { brake: true, faces: true, closed: true, walked: true }), (m.brakes || 0) >= 1, m.needsSlide, m.closes >= 1]; } },
  bridge: { rows: 4, pages: 2, lamp: 'L', tiles: '.-xr~', par: 4, closes: 1, minpar: 3, need: 'roll+slide+lamp', elements: 9, minlen: 15, phases: 0, backs: 0, sinks: 1,
    seed: ['G.x..~~r', '..-.-...', 'S.x.~~~r', '--------'],
    pred: (m, X) => { // 14-4 (plug + finding A): the sunk stone is the bridge the press cannot crush — it sinks in water a rest made, in a square a left stone faces; a close follows; the solution walks it after the close; AND closing first is fatal (before: the crushed square is never filled again — no stone can reach it)
      return [sunk(X, { water: true, faces: true, closed: true, walked: true }), (m.rests || 0) >= 1, m.needsSlide, m.needsLamp, m.closes >= 1, m.before]; } },
  finale: { rows: 4, pages: 2, lamp: null, tiles: '.-xr~g', par: 4, closes: 1, minpar: 3, need: 'roll+slide+brake', elements: 9, minlen: 15, phases: 0, backs: 0, brakes: 1, fros: 1,
    seed: ['-gx-.~r-', '-g--.-x-', '----.-.-', '----S-.G'],
    pred: (m, X) => { // 14-5 (vol. 3 timing + slide): the body brakes a stone on a pass of a lean that comes back (no press: 11-1), a close follows and the solution walks the sunk square; the ch. 9/13 reader who closes instead of leaning loses the square
      return [sunk(X, { brake: true, closed: true, walked: true }), (m.fros || 0) >= 1, m.needsFro, m.needsSlide, m.closes >= 1, m.before || m.deadEnds >= 1]; } },
  shelter14: { rows: 4, pages: 2, lamp: 'L', tiles: '.-xr~g', par: 4, closes: 1, minpar: 3, need: 'roll+slide+lamp+shelter', elements: 9, minlen: 15, phases: 0, backs: 0, sinks: 1, shelters: 1,
    seed: ['xg.x~~.r', '-...~--.', '.....---', 'xS.....G'],
    pred: (m, X) => { // 14-4 (13-3's umbrella on the river): a rest of the solution keeps right-page ice frozen under a shadow, and a later pass slides a stone ACROSS that sheltered square to sink / fill beyond it — a rest without the umbrella melts the river and brakes the stone too early; a close follows; the solution walks the sunk square
      let across = false; const st = X.states;
      for (const [p, , i] of passesOf(st)) for (const e of rollEv(X, p)) { if (!e.filled || e.slid < 1) continue; const { c, r } = e.cells[1];
        for (let j = i - 1; j > 0; j--) { const q = st[j]; if (q.a === st[j - 1].a) continue; if (G_posture(q.a) !== 'lean' || !L.lit(q.a)) break;   // the hinge move before the pass came to rest in the lamp window
          const w = X.B.world(q.g, q.face); for (let k = c + 1; k < c + 1 + e.slid; k++) if (L.at(w, k, r) === '~' && X.B.shadowsAt(q.g, q.face, q.a).has(k + ',' + r)) across = true; break; }
        if (across && st.slice(i).some((x) => x.c === c && x.r === r)) return [true, m.needsShelter, m.needsSlide, m.needsLamp, m.closes >= 1, (m.rests || 0) >= 1]; }
      return [false, m.needsShelter, m.needsSlide, m.needsLamp, m.closes >= 1, (m.rests || 0) >= 1]; } },
  hold14: { rows: 4, pages: 2, lamp: 'L', tiles: '.-xr~', par: 4, closes: 1, minpar: 3, need: 'roll+slide', elements: 8, minlen: 15, phases: 0, backs: 0, sinks: 1,
    seed: ['x.x.-~~r', '....S...', 'G.......', '-----.--'],
    pred: (m, X) => { // 14-5 (ch. 9 hold + 14-2): on one pass the figure stands in front of the stone and holds it (the roll with her differs from the roll without her); the rest that follows melts the water; she steps aside and the next pass slides the stone into that water; the solution walks the sunk square
      const st = X.states; let heldAt = -1;
      for (const [p, , i] of passesOf(st)) { if (heldAt < 0 && L.isRight(p.c) && X.B.roll(p.g, p.face, { c: p.c, r: p.r }) !== X.B.roll(p.g, p.face, null)) heldAt = i; }
      const later = heldAt > 0 && passesOf(st).some(([p, , i]) => i > heldAt && rollEv(X, p).some((e) => e.sank === 'water' && e.slid >= 1 && st.slice(i).some((x) => x.c === e.cells[1].c && x.r === e.cells[1].r)));
      return [heldAt > 0, later, m.needsSlide, m.needsIce, (m.rests || 0) >= 1, m.closes >= 1]; } },
  // ---- vol. 4 ch. 15 「镜」 (docs/design-ch15.md): a shadow that lands on a mirror is bent down its column; a bent shadow does not slide ----
  bend: { rows: 5, pages: 2, lamp: null, tiles: '.-x~mA', par: 3, closes: 1, minpar: 2, need: 'mirror+bend', elements: 7, minlen: 11, phases: 0, backs: 0, bends: 1,
    seed: ['---mx...', '--S~..x.', '---A--..', '---~--..', '---G--..'],
    pred: (m, X) => [(m.bends || 0) >= 1, m.needsMirror, m.needsShelter, m.needsIce, m.closes <= 1] },   // 15-2: a rest of the solution stands on / is sheltered by a bent shadow; the mirror read as a stone finds none or a dearer route
  glued: { rows: 4, pages: 2, lamp: null, tiles: '.-x~mg', par: 4, closes: 1, minpar: 3, need: 'mirror+glue', elements: 8, minlen: 13, phases: 1, backs: 0, bends: 1,
    seed: ['.g....mx', 'S~......', '--------', '-G------'],
    pred: (m, X) => { // 15-3: the mirror is drawn on the RIGHT page (a stone under lamp R); the glue brings it to the left page at a press, and only after that press does a rest of the solution stand on a bent shadow — the glue delivers the umbrella
      const st = X.states; let pressAt = -1, delivered = false, after = false;
      for (let i = 1; i < st.length; i++) if (C.pressed(st[i - 1], st[i])) { pressAt = i; break; }
      if (pressAt > 0) { const g1 = X.B.G[st[pressAt].g]; for (let r = 0; r < g1.length; r++) for (let c = 0; c < 4; c++) if (X.B.base.grid[r][c] === 'g' && g1[r][c] === 'm') delivered = true;
        for (let i = pressAt; i < st.length; i++) { const s = st[i]; if (L.lit(s.a) && X.B.shadowsAt(s.g, s.face, s.a).get(s.c + ',' + s.r) === 'm') after = true; } }
      return [delivered, after, m.needsMirror, m.needsGlue, m.closes >= 1]; } },
  slide15: { rows: 4, pages: 2, lamp: null, tiles: '.-xr~m', par: 4, closes: 1, minpar: 3, need: 'mirror+roll', elements: 8, minlen: 13, phases: 0, backs: 0, bends: 1,
    seed: ['..m.~~~r', '..~.....', '..-.....', 'S.G.....'],
    pred: (m, X) => { // 15-4: a pass of the solution slides a loose stone across right-page ice (lamp R: it never melts) and a later rest stands on a bent shadow that the DRAWN board does not cast at that angle (ch. 9 jump, bent) — roll the lamp into place
      const st = X.states; let slidAt = -1; for (const [p, , i] of passesOf(st)) if (slidAt < 0 && rollEv(X, p).some((e) => e.slid >= 1)) slidAt = i;
      const later = slidAt > 0 && st.slice(slidAt).some((s) => L.lit(s.a) && X.B.shadowsAt(s.g, s.face, s.a).get(s.c + ',' + s.r) === 'm' && L.shadows(X.B.world(0, s.face), s.a).get(s.c + ',' + s.r) !== 'm');
      return [later, m.needsMirror, m.needsSlide, m.needsRoll, (m.bends || 0) >= 1]; } },
  take15: { rows: 5, pages: 2, lamp: null, tiles: '.-x~mgA', par: 4, closes: 1, minpar: 3, need: 'mirror+glue', elements: 9, minlen: 13, phases: 1, backs: 0, bends: 1,
    seed: ['.m....gx', 'S~......', '-A......', '-~......', '-.--.G--'],
    pred: (m, X) => { // 15-5: the glue takes the mirror at a press (drawn g, pressed m) and a LATER lean of the solution stands in an ORDINARY shadow (a column source) cast by the moved mirror; a bent shadow before the press — the umbrella changes column
      const st = X.states; let pressAt = -1; const taken = [];
      for (let i = 1; i < st.length; i++) if (C.pressed(st[i - 1], st[i])) { pressAt = i; break; }
      if (pressAt > 0) { const g1 = X.B.G[st[pressAt].g]; for (let r = 0; r < g1.length; r++) for (let c = 0; c < 8; c++) if (X.B.base.grid[r][c] === 'g' && g1[r][c] === 'm') taken.push(c + ',' + r); }
      let used = false, before = false;
      for (let i = 1; i < st.length; i++) { const s = st[i]; if (!L.lit(s.a)) continue; const src = X.B.shadowsAt(s.g, s.face, s.a).get(s.c + ',' + s.r);
        if (i < pressAt && src === 'm') before = true; if (pressAt > 0 && i >= pressAt && typeof src === 'number' && taken.includes(src + ',' + s.r)) used = true; }
      return [taken.length > 0, used, before, m.needsMirror, m.needsGlue, m.closes >= 1]; } },
  // ---- vol. 4 ch. 16 「融」 (docs/design-ch16.md): thaw boards — the water never freezes back; every rest in the lamp window is spent ----
  look: { rows: 5, pages: 2, lamp: null, tiles: '.-x~A', par: 5, closes: 2, minpar: 3, need: 'ice+thaw+shelter', elements: 9, minlen: 15, phases: 0, backs: 0, thaw: true,
    seed: ['S.~~--.x', '-~A~---.', '-~-~-x..', '-G-~----', '--------'],
    pred: (m, X) => { // 16-2: two rests; the ice the figure stands on at the SECOND rest was lit at the first and is still ice only because the first rest's shadow covered it — the first look has to be aimed for the second
      const st = X.states, R = restsOf(st); let shelteredAt1 = false, iceAt2 = false;
      if (R.length >= 2) { const s1 = st[R[0]], s2 = st[R[1]], w2 = X.B.world(s2.g, s2.face), w1 = X.B.world(s1.g, s1.face), key = s2.c + ',' + s2.r;
        iceAt2 = L.at(w2, s2.c, s2.r) === '~' && X.B.shadowsAt(s2.g, s2.face, s2.a).has(key);
        shelteredAt1 = s1.face === s2.face && L.litCols(w1).includes(s2.c) && L.at(w1, s2.c, s2.r) === '~' && X.B.shadowsAt(s1.g, s1.face, s1.a).has(key); }
      return [R.length >= 2, iceAt2, shelteredAt1, m.needsThaw, m.needsShelter, m.deadFrac > 0]; } },
  hole16: { rows: 4, pages: 2, lamp: null, tiles: '.-x~', par: 4, closes: 1, minpar: 3, need: 'ice+thaw', elements: 8, minlen: 13, phases: 0, backs: 0, thaw: true,
    seed: ['S~~~..-x', '-~~~.-G-', '--x~-..-', '--------'],
    pred: (m, X) => { // 16-3: a step of the solution while closed changes page THROUGH a hole the rests made (the stack's lit-page square is water): melted ice is a door in the stacks
      const st = X.states; let through = false;
      for (let i = 1; i < st.length; i++) { const p = st[i - 1], s = st[i]; if (s.a !== p.a || s.face !== p.face || C.posture(s.a) !== 'fold' || L.isRight(p.c) === L.isRight(s.c)) continue;
        const w = X.B.world(s.g, s.face); if (L.at(w, L.isRight(s.c) ? L.proj(s.c) : s.c, s.r) === 'u' || L.at(w, L.isRight(p.c) ? L.proj(p.c) : p.c, p.r) === 'u') through = true; }
      return [through, m.needsThaw, m.needsIce, m.deadFrac > 0]; } },
  turn16: { rows: 4, pages: 3, lamp: null, tiles: '.-x~', par: 5, closes: 2, minpar: 4, need: 'ice+thaw+flip', elements: 10, minlen: 15, phases: 0, backs: 0, thaw: true,
    seed: ['.S------x-..', '.x~~-..x.-x.', '..~xG-.-....', '-......-x---'],   // round 3 seed: 16-2 hole16 with a third page (the turn is a press too)
    pred: (m, X) => { // 16-4: a rest on each face — the third page's stones are the other umbrella; at a rest after the turn the figure stands on ice that only the third page shades
      const st = X.states, R = restsOf(st); const f0 = R.filter((i) => st[i].face === 0).length, f1 = R.filter((i) => st[i].face === 1).length;   // round 3: a rest on each face is enough — the turned page's stones are the lamp's stones now
      return [f0 >= 1, f1 >= 1, m.needsFlip, m.needsThaw, m.needsShelter]; } },
  river: { rows: 5, pages: 2, lamp: 'LR', tiles: '.-xr~m', par: 6, closes: 3, minpar: 5, need: 'ice+thaw+roll', elements: 11, minlen: 18, phases: 0, backs: 0, thaw: true,
    seed: ['Sx---.G-', '.~---A--', '..m--~.r', '-~---~~r', '.---x---'],   // round 2 seed: 14-2 aim under two lamps and spring, a mirror in the left river
    pred: (m, X) => [m.needsThaw, sunk(X, { water: true, walked: true }), (m.rests || 0) >= 2, m.needsMirror, m.needsSlide, m.closes >= 1] },   // 16-5: the finale — a stone sinks in water a rest made, a press follows, the solution walks that paper; the mirror is the last umbrella
  take16: { rows: 5, pages: 2, lamp: null, tiles: '.-x~mgA', par: 5, closes: 2, minpar: 4, need: 'mirror+glue+thaw', elements: 9, minlen: 15, phases: 1, backs: 0, thaw: true, bends: 1,
    seed: ['-m-A--g-', '-Gm~--m-', 'S--.----', '.--.----', '~.~----x'],   // round 2 seed: 15-5 take15 under spring
    pred: (m, X) => { // ch. 15 §3.2 lead under spring: the glue takes the mirror at a press; a rest on a bent shadow before, a rest in the moved mirror's ordinary shadow after — and neither rest can be taken back
      const st = X.states; let pressAt = -1; const taken = [];
      for (let i = 1; i < st.length; i++) if (C.pressed(st[i - 1], st[i])) { pressAt = i; break; }
      if (pressAt > 0) { const g1 = X.B.G[st[pressAt].g]; for (let r = 0; r < g1.length; r++) for (let c = 0; c < 8; c++) if (X.B.base.grid[r][c] === 'g' && g1[r][c] === 'm') taken.push(c + ',' + r); }
      let used = false, before = false;
      for (let i = 1; i < st.length; i++) { const s = st[i]; if (!L.lit(s.a)) continue; const src = X.B.shadowsAt(s.g, s.face, s.a).get(s.c + ',' + s.r);
        if (i < pressAt && src === 'm') before = true; if (pressAt > 0 && i >= pressAt && typeof src === 'number' && taken.includes(src + ',' + s.r)) used = true; }
      return [taken.length > 0, used, before, m.needsMirror, m.needsGlue, m.needsThaw, (m.rests || 0) >= 2]; } },
  // vol. 5 ch. 17 「应」 (docs/design-vol5.md §1.1 / HANDOFF): she walks — your step's mirror on her page, the same stack step when closed;
  // where her square ahead is not ground she WAITS. Boards carry reply: true; tiles without r (she is no brake yet) and without m.
  turn: { rows: 3, pages: 2, lamp: null, tiles: '.-x', par: 2, closes: 1, minpar: 1, need: 'reply+wait', elements: 4, minlen: 4, maxlen: 10, phases: 0, backs: 0, reply: true,
    seed: ['........', '.S.....G', '........'],
    pred: (m, X) => { // 17-1 teach: the first step of the solution walks AWAY from the crease (and she, mirrored, cannot answer it: a wait) — turn your back to come closer
      const st = X.states, W = waitsOf(X), s1 = firstStep(st);
      const away = s1 > 0 && Math.abs(st[s1].c - 3.5) > Math.abs(st[s1 - 1].c - 3.5);
      return [away, W.length >= 1, m.needsReply]; } },
  wall: { rows: 4, pages: 2, lamp: null, tiles: '.-x', par: 3, closes: 1, minpar: 2, need: 'reply+wait', elements: 6, minlen: 8, phases: 0, backs: 0, reply: true,
    seed: ['......x.', '.S...G..', '...x....', '........'],
    pred: (m, X) => { // 17-2 mid: her wait is against a STONE or a gap on her own page (not the page edge or the crease): you use her wall to close the distance
      const st = X.states, W = waitsOf(X); let wall = false;
      for (const i of W) { const t = aheadOf(X, i); if (t && (t.tile === 'x' || t.tile === '-' || t.tile === 'D')) wall = true; }
      return [wall, m.needsReply, m.waits >= 1]; } },
  shut: { rows: 4, pages: 2, lamp: null, tiles: '.-x', par: 3, closes: 1, minpar: 2, need: 'reply+wait', elements: 7, minlen: 9, phases: 0, backs: 0, reply: true,
    seed: ['.S-....x', '..-.....', '-.x.-..G', '........'],
    pred: (m, X) => { // 17-3 mid: in the shut book you walk, she walks the same stack step — make her stop at a blocked stack (≥ 2 closed steps, ≥ 1 wait while closed)
      const st = X.states, W = waitsOf(X); const closedSteps = stepsOf(st).filter((i) => C.posture(st[i].a) === 'fold').length, closedWaits = W.filter((i) => C.posture(st[i].a) === 'fold').length;
      return [closedSteps >= 2, closedWaits >= 1, m.needsReply]; } },
  over: { rows: 4, pages: 2, lamp: null, tiles: '.-xkD', par: 4, closes: 2, minpar: 3, need: 'reply+wait+key', elements: 8, minlen: 12, phases: 0, backs: 0, reply: true,
    seed: ['.S..D...', '.k.....G', '...-x...', '-..x....'],
    pred: (m, X) => { // 17-4 hard (design 她头顶是石头): two closes; she crosses to the LEFT page in the shut book, so at the last press she stands where a right-page stone can come down on HER (a right-page figure over a left stone is the stone's back — safe; a left-page figure under a right stone is not) while you are safe; two waits with a press between
      const st = X.states, W = waitsOf(X), P = pressesOf(st); if (P.length < 2) return [false, false, false, m.needsKey, m.needsReply];
      const last = P[P.length - 1], pre = st[last - 1], w = wof(X, pre); const herLeft = pre.hc != null && !L.isRight(pre.hc);
      const over = herLeft && [...Array(4).keys()].some((c) => c !== pre.hc && L.isFloor(L.at(w, c, pre.hr)) && L.isBlock(L.at(w, L.mirror(c), pre.hr)));   // a square of her row on the left page under a right-page stone: one step astray and the press kills her
      const between = W.length >= 2 && P.some((p) => p > W[0] && p < W[W.length - 1]);
      return [herLeft, over, between, m.needsKey, m.needsReply]; } },
  kept: { rows: 4, pages: 2, lamp: null, tiles: '.-xg', par: 4, closes: 2, minpar: 3, need: 'reply+wait+glue', elements: 8, minlen: 12, phases: 1, backs: 0, reply: true,
    seed: ['........', '.S......', '..g..xG.', '....x...'],
    pred: (m, X) => { // 17-5 hard (design: her wall is taken): a wait against a stone BEFORE the press that glues that stone to your page — the wall she leaned on is yours now, and she walks again
      const st = X.states, W = waitsOf(X), P = pressesOf(st); if (!P.length) return [false, false, m.needsGlue, m.needsReply];
      const g0 = X.B.G[st[P[0] - 1].g], g1 = X.B.G[st[P[0]].g]; const moved = new Set(); for (let r = 0; r < g0.length; r++) for (let c = 0; c < 8; c++) if (g0[r][c] === 'x' && g1[r][c] !== 'x') moved.add(c + ',' + r);
      const leaned = W.some((i) => { if (i >= P[0]) return false; const t = aheadOf(X, i); return t && moved.has(t.c + ',' + t.r); });
      const yours = stepsOf(st).some((i) => i > P[0]);   // the solution goes on walking after the glue took her wall
      return [moved.size >= 1, leaned, yours, m.needsGlue, m.needsReply, m.waits >= 2]; } },
  // ---- vol. 5 ch. 18 「渡」 (docs/design-ch18.md §0 / §1): the hinge moves ONE of you. Hard predicates demand that her ride / flight /
  // swap happens BEFORE a wait of hers (her later answers depend on where the hinge put her — the one quantity the glance sheet cannot print).
  ferry: { rows: 3, pages: 2, lamp: 'L', tiles: '.-x', par: 2, closes: 1, minpar: 1, need: 'reply+herride', elements: 5, minlen: 5, maxlen: 11, phases: 0, backs: 0, reply: true,
    seed: ['.x...-.G', '.S......', '........'],
    pred: (m, X) => { // 18-1 teach: the lamp is on YOUR bank — the shadow falls on HER page: a lean carries her, not you (no ride of yours anywhere in the solution)
      const H = herRidesOf(X), st = X.states; const mine = st.some((s, i) => i > 0 && s.a !== st[i - 1].a && s.face === st[i - 1].face && (s.c !== st[i - 1].c || s.r !== st[i - 1].r));
      return [H.length >= 1, !mine, !L.isRight(st[0].c), m.needsHerRide, m.needsReply]; } },   // S on the LEFT bank (seed 1 put S on the right: the lamp was on her side)
  brake: { rows: 4, pages: 2, lamp: null, tiles: '.-xr', par: 3, closes: 1, minpar: 2, need: 'reply+roll+wait', elements: 7, minlen: 9, phases: 0, backs: 0, reply: true,
    seed: ['........', '.S...G.r', '...x....', '........'],
    pred: (m, X) => { // 18-2 mid: a loose stone on her page rolls towards her and STOPS in front of her (she is the brake) — and that stone is the wall she waits against afterwards
      const st = X.states, W = waitsOf(X); let braked = null;
      for (const [p, , i] of passesOf(st)) { if (p.hc == null) continue; const w0 = wof(X, p), grid = () => X.B.G[p.g].map((r) => r.slice()); const withHer = L.roll({ ...w0, grid: grid() }, { c: p.c, r: p.r }), without = L.roll({ ...w0, grid: grid(), her: null }, { c: p.c, r: p.r }); if (without.length > withHer.length) { braked = braked ?? i; } }
      const after = braked != null && W.some((i) => i > braked && aheadOf(X, i) && aheadOf(X, i).tile === 'r');
      return [braked != null, after, m.needsRoll, m.needsReply]; } },
  odd: { rows: 4, pages: 2, lamp: null, tiles: '.-xh', par: 3, closes: 1, minpar: 2, need: 'reply+crane+wait', elements: 7, minlen: 9, phases: 0, backs: 0, reply: true,
    seed: ['......x.', '.S...h.G', '........', '........'],
    pred: (m, X) => { // 18-3 mid: the crane brings her to YOUR page; on one page the mirror step is face to face (2 squares a step) — an odd distance needs a wait, and the solution ends on the same square (open)
      const st = X.states, P = pressesOf(st), W = waitsOf(X); const flew = P.find((i) => st[i].hc != null && L.isRight(st[i].hc) !== L.isRight(st[i - 1].hc));
      const last = st[st.length - 1], open = last.a < L.FOLD_MIN && last.hc === last.c && last.hr === last.r;
      const same = flew != null && st.some((s, i) => i > flew && s.a < L.FOLD_MIN && s.hc != null && L.isRight(s.hc) === L.isRight(s.c) && ((Math.abs(s.c - s.hc) + Math.abs(s.r - s.hr)) % 2 === 1));
      return [flew != null, same, open, W.some((i) => i > (flew ?? 1e9)), m.needsHerFly, m.needsReply]; } },
  swap: { rows: 4, pages: 2, lamp: null, tiles: '.-x', par: 4, closes: 2, minpar: 3, need: 'reply+swap+wait', elements: 8, minlen: 12, phases: 0, backs: 0, reply: true,
    seed: ['.S..-...', '..-..x.G', '...x-...', '........'],
    pred: (m, X) => { // 18-4 hard: a one-sided stack switches whoever WALKS it — in the shut book her stack path and yours cross; the book opens with her on your bank (or you on hers); her waits after the swap are answered from the page the sheet does not show her on
      const st = X.states, S = swapsOf(X), W = waitsOf(X); if (!S.length) return [false, false, false, m.needsSwap, m.needsReply];
      const opened = st.some((s, i) => i > S[0] && s.a < L.FOLD_MIN && s.hc != null && L.isRight(s.hc) === L.isRight(s.c));
      return [true, opened, W.some((i) => i > S[0]), m.needsSwap, m.needsReply]; } },
  look: { rows: 4, pages: 2, lamp: 'L', tiles: '.-x~', par: 4, closes: 1, minpar: 3, need: 'reply+herride+ice', elements: 8, minlen: 12, phases: 0, backs: 0, reply: true,
    seed: ['.x.....G', '.S...~~.', '..x..~~.', '........'],
    pred: (m, X) => { // 18-5 hard: under lamp L the lit page is HERS — "a rest to look" melts the ice under her. The first rest from the start kills her at most lean angles; the solution rides her first and her waits come after that ride
      const st = X.states, H = herRidesOf(X), W = waitsOf(X); const B2 = C.grids(X.B.level), s0 = C.startOf(B2);
      const deadRests = C.SHADE.filter((a) => C.move(B2, s0, a) === null).length;   // rests from the start (logic 100–150 = physical 80°–30°) that drop her
      return [H.length >= 1, W.some((i) => i > H[0]), deadRests >= 4, m.needsHerRide, m.needsIce, m.needsReply]; } },
  // ---- vol. 5 ch. 19 「封」 (docs/design-ch19.md §0 / §1): the FIRST press seals the wax 's' to its mate for good — one square across the crease,
  // never pressed again, its stone casts no shadow; the meeting there is you on the wax, she on its mate; both stepping in at once is a pass.
  // Reply boards with one drop of wax on the LEFT page (wax: true keeps exactly one 's' through the mutations).
  bridge: { rows: 2, pages: 2, lamp: null, tiles: '.-x', par: 2, closes: 1, minpar: 1, need: 'reply+seal', elements: 5, minlen: 4, maxlen: 10, phases: 0, backs: 0, reply: true, wax: true,
    seed: ['.-.S.x..', '.x.s..G.'],
    pred: (m, X) => { // 19-1 teach: after the first press the solution steps ACROSS the crease through the sealed pair with the book open (the closed stack walk to her is blocked)
      const st = X.states, P = pressesOf(st), X2 = crossesOf(X);
      return [P.length >= 1, X2.some((i) => i > P[0]), m.needsSeal, m.needsReply]; } },
  pass: { rows: 3, pages: 2, lamp: null, tiles: '.-x', par: 3, closes: 1, minpar: 2, need: 'reply+seal+pass', elements: 7, minlen: 9, phases: 0, backs: 0, reply: true, wax: true,
    seed: ['........', '.S.s..G.', '....x...'],
    pred: (m, X) => { // 19-2 mid: the ch. 18 reader ("the same square is a meeting") walks both of you into the sealed pair in one beat and PASSES; the real solution ends on the wax with her on its mate, after a wait that fixed who arrives first
      const st = X.states, last = st[st.length - 1], w = wof(X, last), W = waitsOf(X), P = pressesOf(st);
      const waxWin = last.a < L.FOLD_MIN && L.sealedAt(w, last.c, last.r);   // the meeting is inside the sealed pair (on the wax with her on its mate, or on one square of it)
      return [m.needsPass, waxWin, P.length >= 1 && W.some((i) => i > P[0]), m.needsSeal, m.needsReply]; } },
  // ---- vol. 5 ch. 20 「寄」 (docs/design-vol5.md §1.4 / design-ch20.md): trifold reply boards — she starts on the THIRD page (G at map col ≥ 8).
  // Flap flat, her step is the mirror of yours (c + c' = 7 read across the second crease: walking never changes the distance);
  // flap folded onto the right page, two mirrors are none: her step is TOWARDS you (left q meets third q + 8), two squares a step.
  even: { rows: 3, trifold: true, lamp: null, tiles: '.-x', par: 4, closes: 2, minpar: 3, need: 'trifold+reply+wait', elements: 7, minlen: 12, phases: 0, backs: 0, reply: true,
    seed: ['....-...-...', '.S.......-G.', '....x...x...'],
    pred: (m, X) => { // 20-2 hard: a wait of hers WHILE THE FLAP IS FOLDED (face 3) — a step is two squares then, a wait is one; the parity is fixed only in that posture
      const st = X.states, W = waitsOf(X), F = W.filter((i) => st[i].face === 3), G8 = X.B.base.her && X.B.base.her.c >= 8;
      const flapFirst = (m.flapFolds || 0) >= 1 && firstStep(st) > st.findIndex((s, i) => i > 0 && s.face === 3 && st[i - 1].face !== 3);   // the fold comes before any step: walking flat first spoils the parity
      return [F.length >= 1, G8, m.needsTrifold, m.needsReply, m.needsWait, flapFirst]; } },
  send: { rows: 3, trifold: true, lamp: null, tiles: '.-x', par: 5, closes: 2, minpar: 4, need: 'trifold+reply+seal', elements: 8, minlen: 12, phases: 0, backs: 0, reply: true, wax: true,
    seed: ['....-...-...', '.s.S.....-G.', '....x...x...'],
    pred: (m, X) => { // 20-5 final: the level's ONLY close is the seal, after the flap is folded — you on the wax, she on its mate (third page, two mirrors home): the close shuts you into one stack
      const st = X.states, last = st[st.length - 1], w = wof(X, last), G8 = X.B.base.her && X.B.base.her.c >= 8;
      const closes = st.filter((s, i) => i > 0 && s.face === st[i - 1].face && s.a >= L.FOLD_MIN && st[i - 1].a < L.FOLD_MIN);
      const oneClose = closes.length === 1 && closes[0].face === 3;
      const sealedWin = last.a >= L.FOLD_MIN && L.sealedAt(w, last.c, last.r) && last.face === 3;
      return [oneClose, sealedWin, G8, m.needsSeal, m.needsTrifold, m.needsReply]; } },
  // ch. 20 loose nets (the even / send predicates kept nothing in 600 s): any trifold reply board where the flap must carry her and a wait of hers is needed — mids for 20-1 / 20-3
  loose20: { rows: 3, trifold: true, lamp: null, tiles: '.-x', par: 4, closes: 2, minpar: 3, need: 'trifold+reply+wait', elements: 7, minlen: 11, phases: 0, backs: 0, reply: true,
    seed: ['....-...-...', 'S..........G', '....x...x...'],
    pred: (m, X) => [X.B.base.her && X.B.base.her.c >= 8, m.needsTrifold, m.needsReply, m.needsWait] },
  seal20: { rows: 3, trifold: true, lamp: null, tiles: '.-x', par: 4, closes: 2, minpar: 3, need: 'trifold+reply+seal', elements: 8, minlen: 11, phases: 0, backs: 0, reply: true, wax: true,
    seed: ['..---x------', 's.S-...-.G..', '.-----x-----'],
    pred: (m, X) => { const st = X.states, last = st[st.length - 1], w = wof(X, last);
      return [X.B.base.her && X.B.base.her.c >= 8, m.needsTrifold, m.needsReply, last.a >= L.FOLD_MIN && last.face === 3 && L.sealedAt(w, last.c, last.r)]; } },
  // ch. 19 hard candidate (19-6): the pass reversal with a longer road — par 4, two closes, len ≥ 15; her parity wait after the seal AND after a swap / ride
  pass2: { rows: 4, pages: 2, lamp: null, tiles: '.-x', par: 4, closes: 2, minpar: 3, need: 'reply+seal+pass', elements: 8, minlen: 15, phases: 0, backs: 0, reply: true, wax: true,
    seed: ['.x-s.-.-', '..--G-.x', '.-.--S..', '...-x...'],
    pred: (m, X) => { const st = X.states, last = st[st.length - 1], w = wof(X, last), W = waitsOf(X), P = pressesOf(st);
      const waxWin = last.a < L.FOLD_MIN && L.sealedAt(w, last.c, last.r);
      const moved = herRidesOf(X).concat(swapsOf(X));   // a ride or a swap of hers before her parity wait: where she stands at the wait is not on the sheet (design-ch18.md §0)
      return [m.needsPass, waxWin, P.length >= 1 && W.some((i) => i > P[0] && moved.some((j) => j < i)), m.needsSeal, m.needsReply]; } },
  dark: { rows: 4, pages: 2, lamp: null, tiles: '.-x', par: 3, closes: 1, minpar: 2, need: 'reply+seal+shade', elements: 7, minlen: 9, phases: 0, backs: 0, reply: true, wax: true,
    seed: ['.S..-...', '.-.s..x.', '....x...', '.......G'],
    pred: (m, X) => { // 19-3 mid: BEFORE the first press the solution stands on a shadow over a gap cast by the stone the wax will seal (sealed, that stone casts nothing); closing first is dead (before)
      const st = X.states, P = pressesOf(st), mates = waxOf(X).map(([c, r]) => [L.mirror(c), r]); let used = false;
      for (let i = 0; i < (P.length ? P[0] : st.length); i++) { const s = st[i]; if (!L.lit(s.a)) continue; const w = X.B.world(s.g, s.face); if (L.isFloor(L.at(w, s.c, s.r))) continue; const src = X.B.shadowsAt(s.g, s.face, s.a).get(s.c + ',' + s.r); if (typeof src === 'number' && mates.some(([c, r]) => c === src && r === s.r)) used = true; }
      return [used, m.before, m.needsSeal, m.needsReply, m.needsShade]; } },
  once: { rows: 4, pages: 2, lamp: null, tiles: '.-xgkD', par: 3, closes: 1, minpar: 2, need: 'reply+seal+wait', elements: 8, minlen: 11, phases: 1, backs: 0, reply: true, wax: true,
    seed: ['.S..D...', '..ks..g.', '.-....x.', '....x..G'],
    pred: (m, X) => { // 19-4 hard: the whole level has ONE press, and that press does at least two things besides sealing (door / glue / crane); closing first is dead (before) — everything that needs the unsealed board must be done before the one press; a wait before it
      const st = X.states, P = pressesOf(st); if (P.length !== 1) return [false, false, m.before, false, m.needsSeal, m.needsReply];
      const pre = st[P[0] - 1], w0 = X.B.world(pre.g, pre.face), ev = L.stamp({ ...w0, grid: w0.grid.map((r) => r.slice()) }), n = ev.filter((e) => e.type === 'door' || e.type === 'glue' || e.type === 'crane' || e.type === 'ink').length;
      return [true, n >= 2, m.before, waitsOf(X).some((i) => i < P[0]), m.needsSeal, m.needsReply]; } },
  roof: { rows: 4, pages: 2, lamp: null, tiles: '.-x', par: 4, closes: 2, minpar: 3, need: 'reply+seal+wait', elements: 8, minlen: 12, phases: 0, backs: 0, reply: true, wax: true,
    seed: ['.S......', '..s...x.', '.-..x...', '....-..G'],
    pred: (m, X) => { // 19-5 hard: two presses; at the LAST press she stands in the sealed pair whose mate is a stone — the one roof that does not press — and anywhere else in her row the press would have crushed her
      const st = X.states, P = pressesOf(st); if (P.length < 2) return [false, false, false, m.needsSeal, m.needsReply];
      const pre = st[P[P.length - 1] - 1], w = wof(X, pre); if (pre.hc == null) return [true, false, false, m.needsSeal, m.needsReply];
      const inPair = L.sealedAt(w, pre.hc, pre.hr) && L.isOpaque(L.at(w, L.mirror(pre.hc), pre.hr));
      const elsewhere = [...Array(2 * L.N).keys()].filter((c) => c !== pre.hc && L.isFloor(L.at(w, c, pre.hr))).some((c) => L.crushed(w, { c, r: pre.hr }, L.FOLD_MIN));
      return [true, inPair, elsewhere, m.needsSeal, m.needsReply, waitsOf(X).length >= 1]; } },
};
// ch. 19: open-book steps that change page (through a sealed pair; no tabs on these boards); the wax squares of the drawn board
function crossesOf(X) { const st = X.states; return stepsOf(st).filter((i) => st[i].a < L.FOLD_MIN && L.isRight(st[i].c) !== L.isRight(st[i - 1].c)); }
function waxOf(X) { const out = []; X.B.base.grid.forEach((row, r) => row.forEach((t, c) => { if (t === 's') out.push([c, r]); })); return out; }
// ch. 18: hinge moves (open) that carried her; closed steps that changed her page
function herRidesOf(X) { const st = X.states, out = []; for (let i = 1; i < st.length; i++) if (st[i].hc != null && st[i].face === st[i - 1].face && st[i].a !== st[i - 1].a && st[i].a < L.FOLD_MIN && (st[i].hc !== st[i - 1].hc || st[i].hr !== st[i - 1].hr)) out.push(i); return out; }
function swapsOf(X) { const st = X.states; return stepsOf(st).filter((i) => st[i].hc != null && L.isRight(st[i].hc) !== L.isRight(st[i - 1].hc)); }
// ch. 17: her bookkeeping on a path — steps (indices where you walked), waits (steps she could not answer: hc, hr unchanged), presses, the world with her in it, and the square ahead of her at a step
function stepsOf(st) { const out = []; for (let i = 1; i < st.length; i++) if (st[i].a === st[i - 1].a && st[i].face === st[i - 1].face && (st[i].c !== st[i - 1].c || st[i].r !== st[i - 1].r)) out.push(i); return out; }
function waitsOf(X) { const st = X.states; return stepsOf(st).filter((i) => st[i].hc != null && st[i].hc === st[i - 1].hc && st[i].hr === st[i - 1].hr); }
function firstStep(st) { const s = stepsOf(st); return s.length ? s[0] : -1; }
function pressesOf(st) { const out = []; for (let i = 1; i < st.length; i++) if (C.pressed(st[i - 1], st[i])) out.push(i); return out; }
const wof = (X, s) => ({ ...X.B.world(s.g, s.face), ...(s.hc != null ? { her: { c: s.hc, r: s.hr }, reply: true } : {}) });
function aheadOf(X, i) {   // the square (open) or the stack's upper square (closed) her mirrored step aimed at — tile 'x' / '-' / 'D' / 'edge' / 'crease' / '.'
  const st = X.states, p = st[i - 1], s = st[i]; if (p.hc == null) return null; const w = wof(X, p);
  if (C.posture(s.a) === 'fold') { const nq = L.proj(p.hc) + (L.proj(s.c) - L.proj(p.c)), r = p.hr + (s.r - p.r); if (nq < 0 || nq >= 4 || r < 0 || r >= w.h) return { tile: 'edge', c: -1, r: -1 };
    const a = L.at(w, nq, r), b = L.at(w, L.mirror(nq), r); const blk = L.isBlock(a) ? { tile: a, c: nq, r } : L.isBlock(b) ? { tile: b, c: L.mirror(nq), r } : null; return blk || (!L.isFloor(a) && !L.isFloor(b) ? { tile: '-', c: nq, r } : { tile: '.', c: nq, r }); }
  const c = p.hc - (s.c - p.c), r = p.hr + (s.r - p.r); if (c < 0 || c >= w.w || r < 0 || r >= w.h) return { tile: 'edge', c, r }; if (L.isRight(c) !== L.isRight(p.hc)) return { tile: 'crease', c, r };
  const tt = L.at(w, c, r); return { tile: L.isBlock(tt) ? tt : L.isFloor(tt) ? '.' : '-', c, r }; }

// ch. 16: the rests of a path — indices of hinge moves that come to rest in the lamp window (each melts, and in spring each is spent)
function restsOf(st) { const out = []; for (let i = 1; i < st.length; i++) if (st[i].face === st[i - 1].face && st[i].a !== st[i - 1].a && L.lit(st[i].a)) out.push(i); return out; }
// ch. 14: the passes of a path — [p, s, i] for every hinge move that takes the lifted page through upright
function passesOf(st) { const out = []; for (let i = 1; i < st.length; i++) { const p = st[i - 1], s = st[i]; if (p.face === s.face && p.a !== s.a && L.passes(p.a, s.a)) out.push([p, s, i]); } return out; }
// ch. 14: the roll events of the pass from state p (the figure where she stands), on a copy of the board
const rollEv = (X, p, fig = { c: p.c, r: p.r }) => L.roll({ ...X.B.world(p.g, p.face), grid: X.B.G[p.g].map((r) => r.slice()) }, fig);
// ch. 14: does some pass of the solution sink a stone that qualifies? water: it sank in water that a rest made (ice on the drawn board);
// brake: it sank there only because the figure stood in its way; faces: the square faces a stone (the press would crush ice there);
// closed: a press follows; walked: the solution stands on that square afterwards (after the press, when closed is asked)
function sunk(X, q) {
  const st = X.states;
  for (const [p, , i] of passesOf(st)) {
    const w = X.B.world(p.g, p.face), free = q.brake ? rollEv(X, p, null) : null;
    for (const e of rollEv(X, p)) {
      if (!e.sank) continue; const { c, r } = e.cells[1];
      if (q.water && (e.sank !== 'water' || X.B.base.grid[r][L.colOf(w, c, r)] !== '~')) continue;
      if (q.brake && free.some((f) => f.sank && f.cells[1].c === c && f.cells[1].r === r)) continue;
      if (q.faces && !L.isOpaque(L.at(w, L.mirror(c), r))) continue;
      let from = i; if (q.closed) { from = -1; for (let j = i + 1; j < st.length; j++) if (C.pressed(st[j - 1], st[j])) { from = j; break; } if (from < 0) continue; }
      if (q.walked && !st.slice(from).some((x) => x.c === c && x.r === r)) continue;
      return true;
    }
  }
  return false;
}
// ch. 12: the MAP column / page (0 left, 1 right, 2 third) of a state on a trifold board — face 2 shifts one page, face 3 reads the top layer
const mc = (X, s) => (s.face === 2 ? s.c + 4 : L.colOf(X.B.world(s.g, s.face), s.c, s.r));
const pg = (X, s) => Math.floor(mc(X, s) / 4);
// ch. 11: the leans that come back on a path — pairs [i, j] of consecutive hinge moves that both pass upright, no press between, neither end closed
function frosOf(st) { const h = []; for (let i = 1; i < st.length; i++) if (st[i].face === st[i - 1].face && st[i].a !== st[i - 1].a) h.push(i);
  const out = []; for (let k = 0; k + 1 < h.length; k++) { const i = h[k], j = h[k + 1]; if (!L.passes(st[i - 1].a, st[i].a) || !L.passes(st[j - 1].a, st[j].a)) continue;
    if ([st[i - 1], st[i], st[j]].some((s) => G_posture(s.a) === 'fold') || st.slice(i, j).some((s, x, arr) => x > 0 && s.face !== arr[x - 1].face)) continue; out.push([i, j]); k++; } return out; }
// ch. 11: re-closes from a lean — [i, j]: st[i] opens a closed book only to a lean (no pass), st[j] closes it again, every state between on the standing side
function hoversOf(st) { const out = []; for (let i = 1; i < st.length; i++) { if (st[i].face !== st[i - 1].face || G_posture(st[i - 1].a) !== 'fold' || G_posture(st[i].a) === 'fold' || !L.standing(st[i].a)) continue;
    for (let j = i + 1; j < st.length; j++) { if (st[j].face !== st[i].face || !L.standing(st[j].a)) break; if (G_posture(st[j].a) === 'fold') { out.push([i, j]); break; } } } return out; }
const G_posture = C.posture;
const t = T[name]; if (!t) throw new Error('name');
if (process.env.SEEDMAP) t.seed = process.env.SEEDMAP.split('|');   // ch. 14: redraw a predicate's seed from the shell without editing the table
const opts = { ...t, iters: 1e9, restarts: 1, seed: seedN, nodead: false, noride: false, leftx: false, maxvoid: 0.62, maxlen: t.maxlen || 0, matched: false, goalT: false, minflips: 0, configs: 0, switches: 0, mincloses: 0, fros: t.fros || 0, shelters: t.shelters || 0, slides: t.slides || 0, sinks: t.sinks || 0, brakes: t.brakes || 0, bends: t.bends || 0 };
const mk = (map) => ({ map, ...(t.lamp ? { lamp: t.lamp } : {}), ...(t.trifold ? { trifold: true } : {}), ...(t.thaw ? { thaw: true } : {}), ...(t.reply ? { reply: true } : {}) });   // ch. 17: reply boards   // ch. 16: spring boards   // ch. 12: trifold boards
function detail(level) { const B = G.prep(level); const g = G.explore(B); const bp = G.bestPath(g); if (!bp) return null; return { B, g, states: bp.path.map((k) => g.nodes.get(k)) }; }
function score(level) {
  const m = G.measure(level); if (!m.solvable) return { f: -1000 + (m.states || 0) * 0.05, m };
  const X = detail(level); const pr = t.pred(m, X); const met = pr.filter(Boolean).length;
  if (met < pr.length) return { f: -400 + 30 * met + Math.min(m.len, 15), m, pr };
  return { f: G.fitness(level, opts, m) + 40, m, pr };
}
let R = (function (seed) { let s = seed >>> 0; return () => { s += 0x6d2b79f5; let r = Math.imul(s ^ (s >>> 15), 1 | s); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; }; })(seedN * 7919);
const tiles = t.tiles.split('');
function mutate(map) {
  const g = map.map((r) => r.split('')), rows = g.length, W = g[0].length;
  const pick = (w = W) => [Math.floor(R() * w), Math.floor(R() * rows)];
  for (let tries = 0; tries < 20; tries++) {
    const h = map.map((r) => r.split('')); const k = R();
    if (k < 0.65) { const [c, r] = pick(); if ('SG'.includes(h[r][c]) || (t.wax && h[r][c] === 's')) continue; const u = R(); h[r][c] = u < 0.35 ? '.' : u < 0.6 ? '-' : tiles[Math.floor(R() * tiles.length)]; }   // ch. 19: the wax is moved only by a swap, never overwritten
    else if (k < 0.85) { const [c1, r1] = pick(), [c2, r2] = pick(); [h[r1][c1], h[r2][c2]] = [h[r2][c2], h[r1][c1]]; }
    else { const tt = R() < 0.5 ? 'S' : 'G'; for (let r = 0; r < rows; r++) for (let c = 0; c < W; c++) if (h[r][c] === tt) h[r][c] = '.'; const [c, r] = pick(tt === 'S' ? 8 : W); if ('SG'.includes(h[r][c])) continue; h[r][c] = tt; }
    const flat = h.flat(); if (flat.filter((x) => x === 'S').length !== 1 || flat.filter((x) => x === 'G').length !== 1) continue;
    if (t.wax && !h.some((row) => row.slice(0, L.N).includes('s'))) continue;   // ch. 19: the one drop of wax stays on the left page
    return h.map((r) => r.join(''));
  }
  return map;
}
let cur = t.seed, curS = score(mk(cur)), Temp = 6, n = 0; const archive = new Map(); const t0 = Date.now();
if (process.argv[3] === 'seed') { console.log(`seed ${name}: f ${curS.f.toFixed(1)} pred ${JSON.stringify(curS.pr)} len ${curS.m.len} par ${curS.m.par}\n  ${curS.m.solution}`); process.exit(0); }   // node tools/hunt.js <name> 0: score the hand seed only
while (Date.now() - t0 < secs * 1000) {
  const cand = mutate(cur), s = score(mk(cand)); n++;
  if (s.f >= curS.f || R() < Math.exp((s.f - curS.f) / Temp)) { cur = cand; curS = s; }
  if (s.f > 0 && !archive.has(cand.join('|'))) archive.set(cand.join('|'), { map: cand, ...s });
  Temp = Math.max(0.5, Temp * 0.9995);
  if (n % 500 === 0) { process.stderr.write(`${name} ${n} evals ${((Date.now() - t0) / 1000) | 0}s cur ${curS.f.toFixed(1)} pred ${JSON.stringify(curS.pr)} kept ${archive.size}\n`); if (n % 4000 === 0 && archive.size === 0) { /* restart from seed */ cur = t.seed; curS = score(mk(cur)); Temp = 6; } }
}
const top = [...archive.values()].sort((a, b) => b.f - a.f).slice(0, 40);
for (const x of top) { const r = G.roles(mk(x.map), x.m); x.F = x.f - 4 * r.noise - 0.8 * r.irrelevant; x.r = r; }
top.sort((a, b) => b.F - a.F); const NMAX = +process.env.NOISEMAX || 2; const top2 = top.filter((x) => x.r.noise <= Math.min(1, NMAX)); const top3 = top2.length ? top2 : top.filter((x) => x.r.noise <= NMAX);   // NOISEMAX=4: keep boards whose noise is a trap the level will declare (ch. 14 `trap:`) top.length = 0; top.push(...top3);   // fall back to noise ≤ 2 (a decoy can be stripped by hand)
console.log(`// hunt ${name} seed ${seedN}: ${n} evals, ${archive.size} kept`);
for (const x of top.slice(0, 6)) { console.log(x.map.map((r) => "      '" + r + "',").join('\n')); const m = x.m;
  console.log(`  // par ${m.par} steps ${m.steps} len ${m.len} closes ${m.closes} flips ${m.flips || 0} | wrong ${m.wrong} first ${m.firstWrong} | dead ${m.deadFrac} basins ${m.deadEnds} | before ${+m.before} made ${+m.made} ride ${+m.ride} | phases ${m.phases} backs ${m.backs} switches ${m.stackSwitches} | noise ${x.r.noise} irrelevant ${x.r.irrelevant} decoys ${x.r.decoys.join(' ')} | F ${x.F.toFixed(1)}\n  // ${m.solution}\n`); }
