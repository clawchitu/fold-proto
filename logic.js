// Fold — pure game logic (no DOM). Shared by the game and tools/check.js.
//
// The sheet is W = 2N columns wide; the hinge sits between column N-1 and N.
// Folding the right half onto the left maps column c -> mirror(c) = W-1-c.
// Angle a: 0 = flat, 90 = standing (L-shape), 180 = closed.
//
// Tiles:  -  empty      .  paper      S start    G goal
//         x  stone      k  key        D door     o opened door
//         i  ink blot   p  pop-up tab (pairs across the hinge)
//         g  glue (vol. 2): walkable; when the book closes it pulls the stone facing it onto itself (one use)
//         I  wet ink (vol. 2 ch. 7): ink that bleeds one ring at every press
//         A  angle gate (vol. 2 ch. 8 「灯位」, docs/design-ch8.md): a paper flap that is floor only while the page leans
//            (91°–154°, the lamp window); flat or closed it is a gap. Stand on it when the lean ends and you fall.
//         r  loose stone (vol. 3 ch. 9 「滚」, docs/design-ch9.md): a stone that is not glued down. Blocks, shades and crushes
//            like a stone, but every time the lifted page passes upright (the hinge crosses 90°) it rolls one cell towards
//            the crease — see roll(). Glue that pulls it holds it: it arrives as a stone (x).
//         h  paper crane (vol. 3 ch. 10 「鹤」, docs/design-ch10.md): a square of paper folded into a crane, floor you can stand
//            on. At every press it flies to its mirror cell and carries whoever stands on it — see fly().
//         y  paper goat (vol. 6 「羊」, docs/design-vol6.md §6): blocks and shades like a stone, crushes nothing; every time the lifted page
//            passes upright it climbs one cell away from the crease — see climb()
//         ~  ice (vol. 4 ch. 13 「冰」, docs/design-ch13.md): the frozen river. Flat or closed it is paper you can walk. When the
//            hinge comes to REST in the lamp window (lit(), the lean window), every ice square on the lit page that no shadow
//            covers melts into water — see melt(); standing on it then, you fall ('melt'). Laid flat again (and at every
//            press) the water freezes back — see freeze(). A stone facing ice when the book closes crushes it: a gap for good
//            (crushIce(), in the press before the stamp). Ice lets the light through and blocks nothing.
//         u  water (runtime only, never drawn in a level): melted ice. A gap in every rule — a shadow over it carries you.
//         m  mirror (vol. 4 ch. 15 「镜」, docs/design-ch15.md): a stone with a bright diagonal face (╲). It blocks, shades and
//            crushes like a stone. When a shadow lands ON it, the shadow is bent DOWN its column: every square below the
//            mirror to the first block or the page edge is shaded too (shadows() value 'm'). A bent shadow does not slide
//            with the angle — it is there (the mirror is hit) or it is gone (see ride()). Glue takes a mirror as a mirror.
//
// Lamp (vol. 2 ch. 8): level.lamp = 'R' (default, vol. 1 ch. 3 on: the lamp on the right bank, the lifted page's stones
// shade the flat left page), 'L' (the lamp on the left bank: the flat left page's stones throw their shadows UP onto the
// lifted page, by the mirror of the same formula) or 'LR' (two lamps: both sets of shadows at once).
//
// Pages (vol. 2 ch. 6 「翻页」, docs/design-ch6.md): a map row is 8 columns (left page | right page) or 12 columns
// (left page | right page | third page). The third page is the back of the right leaf. Turning the closed book over and
// opening it again shows the left page with the third page facing it instead (s.face = 1); turn it over again and the
// right page is back. Whichever page faces the left page is read through columns N..2N-1 (at / put), so every rule
// below — stacks, stamps, shadows, crushing — applies to the facing page without knowing which face it is.
//
// Trifold (vol. 3 ch. 12 「三折」, docs/design-ch12.md §1): level.trifold = true binds the third page to the right page's
// OUTER edge instead (a second crease between columns 7 and 8; s.w = 12 marks it). Two creases, one moving at a time — the
// book only while the flap is flat or folded onto the right page, the flap only while the book lies flat. s.face says
// which two sheets are the flat page and the lifted page, and at / put read them through the same visible columns:
//   face 0  the book, flap flat: left | right + third as ONE rigid leaf (visible 0–11; the third page's loose stones roll
//           to crease 1 too, across the flat second crease; closed, the third page sticks out past the left page's edge)
//   face 2  the flap, book flat: right | third — an ordinary book whose flat page is the right page (visible c = column c + 4;
//           the left page lies at visible −4..−1, out of reach); third-page column c meets right-page column 15 − c
//   face 3  the book, flap folded onto the right page: left | a two-layer leaf. Each square of it reads the third page's
//           square over it (column 15 − c) unless that is a gap — then the right page shows through; a stone in either
//           layer is a stone. Left column q meets third-page column q + 8: two mirrors bring a column home.
//
// Relay (vol. 6 「过年」, docs/design-vol6.md): level.relay = true — one sheet, walked twice. s.phase 0 is New Year's Eve: he walks from
// S to G. Reaching G does not end the level (dawns()): dawn() makes it phase 1, New Year's morning — she sets out from S on the very
// sheet he left (every square, the hinge where it stopped, the face) and the level is won when SHE is at G. The one thing that
// changes is the light: level.lamp may be a pair ['L', 'R'] (night, morning). A death starts the pass you are in again — night: the
// sheet as drawn; morning: the sheet as he left it (restart / s.morning) — never a half-played board with the figure put back.
(function (root) {
  const N = 4;
  const FOLD_MIN = 155;              // folded: stacked tiles connect
  const POP_MIN = 60, POP_MAX = 120; // pop-up tabs stand and bridge the crease
  const SHADE_MIN = 91;              // leaning page casts shadows onto the flat page until it folds
  const STAND = 90;                  // the lifted page is upright or past it: loose stones roll when the hinge crosses this

  const mirror = (c) => 2 * N - 1 - c;
  const trifold = (s) => s.w === 3 * N;                          // vol. 3 ch. 12: the third page hangs off the right page's outer edge
  const vw = (s) => (trifold(s) && !s.face ? 3 * N : 2 * N);   // visible columns: face 0 of a trifold shows all three pages
  const proj = (c) => (c < N ? c : mirror(c));
  const isRight = (c) => c >= N;

  function modeOf(a) {
    if (a >= FOLD_MIN) return 'fold';
    if (a >= POP_MIN && a <= POP_MAX) return 'pop';
    return 'open';
  }

  const isFloor = (t) => '.SGkiopgIh~sw'.includes(t);   // vol. 4: ice is floor while it is ice; water (u) is a gap. vol. 5 ch. 19: wax (s) and sealed wax (w) are paper
  const isBlock = (t) => t === 'x' || t === 'r' || t === 'D' || t === 'm' || t === 'y';
  const isStone = (t) => t === 'x' || t === 'r' || t === 'm';   // what weighs: it crushes you, and ice, when the book closes
  const shutBlock = (t) => t !== 'y' && isBlock(t);              // vol. 6: a goat folds flat in the shut book — its square reads as a gap there
  const isOpaque = (t) => isStone(t) || t === 'y';   // stones (fixed, loose, mirror) block the light; paper and ink let it through
  // vol. 5 ch. 19 「封」 (docs/design-ch19.md §1): 's' is a drop of wax — paper until the FIRST press, when it sticks to the square facing
  // it for good: 's' becomes 'w' and the two squares are one (a sealed pair: the wax and its mate, read through the page that faces
  // it). sealedAt: is this square one of a sealed pair? From then on that stack is left alone by every press (no crush, no print,
  // no glue, no crane, no bleed, no roll) and the wax shuts out the light (a sealed stone casts no shadow).
  const sealedAt = (s, c, r) => c >= 0 && c < 2 * N && (at(s, c, r) === 'w' || at(s, mirror(c), r) === 'w');
  const standing = (a) => a >= STAND;               // vol. 3: which side of upright the lifted page is on

  // Shadows: a stone d cells from the hinge on the leaning right page shades the left cell
  // round(d * -cos a) from the hinge. Flat (<=90) nothing; folded, the stone itself lands there.
  const shadowOffset = (d, a) => Math.round(d * -Math.cos((a * Math.PI) / 180));
  const shadowColumn = (c, a) => { const e = shadowOffset(c - N + 1, a); return e < 1 ? -1 : N - e; };
  // Lamp on the left bank: a left-page stone d cells from the hinge shades the lifted page's cell round(d * -cos a) from
  // the hinge (the mirror of shadowColumn); closed, that is the stone's mirror cell — the stack the stone blocks.
  const shadowColumnL = (c, a) => { const e = shadowOffset(N - c, a); return e < 1 ? -1 : N - 1 + e; };
  const lampOf = (s) => s.lamp || 'R';
  const lit = (a) => a >= SHADE_MIN && a < FOLD_MIN;   // the lean window: shadows are cast, angle gates stand open
  // Everything that is floor only while the page leans: 'q,r' -> source. Shadows map to the column of the stone that
  // casts them (right-page stones onto the left page under the right-bank lamp, left-page stones onto the facing page
  // under the left-bank lamp); open angle gates map to 'A'. vol. 4 ch. 15: a shadow that lands on a mirror (m) is bent
  // down the mirror's column — every square below it to the first block or the page edge maps to 'm' (bend()). A square
  // the light reaches directly keeps its stone's column (a direct shadow wins over a bent one).
  function bend(s, out, q, r) {
    for (let r2 = r + 1; r2 < s.h; r2++) {
      if (isBlock(at(s, q, r2))) return;
      if (!out.has(q + ',' + r2)) out.set(q + ',' + r2, 'm');
    }
  }
  function shadows(s, a) {
    const out = new Map();
    if (!lit(a)) return out;
    const lamp = lampOf(s);
    const hits = [];
    for (let r = 0; r < s.h; r++) {
      if (lamp.includes('R')) for (let c = N; c < vw(s); c++) {
        if (!isOpaque(at(s, c, r)) || sealedAt(s, c, r)) continue;   // ch. 19: a sealed stone casts no shadow (the wax shuts out the light)
        const q = shadowColumn(c, a);
        if (q < 0) continue;
        if (!out.has(q + ',' + r)) out.set(q + ',' + r, c);
        if (at(s, q, r) === 'm') hits.push([q, r]);
      }
      if (lamp.includes('L')) for (let c = N - 1; c >= 0; c--) {
        if (!isOpaque(at(s, c, r)) || sealedAt(s, c, r)) continue;
        const q = shadowColumnL(c, a);
        if (q < 0) continue;
        if (!out.has(q + ',' + r)) out.set(q + ',' + r, c);
        if (at(s, q, r) === 'm') hits.push([q, r]);
      }
      for (let c = 0; c < 2 * N; c++) if (at(s, c, r) === 'A' && !out.has(c + ',' + r)) out.set(c + ',' + r, 'A');
    }
    for (const [q, r] of hits) bend(s, out, q, r);
    return out;
  }

  function create(level) {
    const grid = level.map.map((row) => row.split(''));
    let start = null;
    grid.forEach((row, r) => row.forEach((t, c) => { if (t === 'S') start = { c, r }; }));
    // pages: 2 (left | right) or 3 (left | right | third, the back of the right leaf). The start is on the first spread.
    // vol. 5 ch. 17 「应」 (docs/design-vol5.md §1.1): level.reply — she walks. 'G' marks only where she starts; s.her is where she is.
    let her = null;
    const lamps = [].concat(level.lamp || 'R'), relay = level.relay ? { relay: true, phase: 0, lamps: [lamps[0], lamps[1] || lamps[0]], morning: null } : {};   // vol. 6
    if (level.reply) grid.forEach((row, r) => row.forEach((t, c) => { if (t === 'G') her = { c, r }; }));
    return { grid, h: grid.length, w: level.trifold ? 3 * N : 2 * N, pages: grid[0].length / N, face: 0, char: { ...start }, start, init: level.map, lamp: lamps[0], thaw: !!level.thaw, reply: !!level.reply, her, ...relay };
  }

  // Back to how the level began: the grids as drawn, the right page facing the left page again, the figure on the start.
  // A crush by the turn (flip) does this — the face it turned to stays put otherwise, and on a board whose start lies
  // under a third-page stone (6-3) the next opening would crush her again, and again.
  // vol. 6: in the morning it goes back to the sheet he left (s.morning), not to the evening; `whole` takes a relay back to the evening.
  // Returns the hinge angle that sheet had (0, or the angle handed to dawn()).
  function restart(s, whole = false) {
    if (s.relay && s.phase === 1 && !whole) { s.grid = s.morning.grid.map((row) => row.slice()); s.face = s.morning.face; s.char = { ...s.start }; return s.morning.angle; }
    if (s.relay) { s.phase = 0; s.lamp = s.lamps[0]; s.morning = null; }
    s.grid = s.init.map((row) => row.split('')); s.face = 0; s.char = { ...s.start };
    if (s.reply) s.grid.forEach((row, r) => row.forEach((t, c) => { if (t === 'G') s.her = { c, r }; }));
    return 0;
  }

  // vol. 6: he is at the door (phase 0) — the night is over, the level is not.
  const dawns = (s, mode) => !!s.relay && s.phase === 0 && atGoal(s, mode);
  // The hand-over at hinge angle a. The sheet stays as it is — grid, face, hinge; he is out of the door (he is on no square), she stands
  // on S, the lamp changes sides. `blocked`: the book was left shut on a stone over S, so she could not be there — an illegal level
  // (check.js refuses any level where the night can end that way).
  // The night can end while the book still moves (a shadow or the press brings him to the door): it stays where it is then, but shut is shut all the way.
  function dawn(s, a) {
    if (modeOf(a) === 'fold') a = 180;
    s.phase = 1; s.lamp = s.lamps[1]; s.char = { ...s.start };
    s.morning = { grid: s.grid.map((row) => row.slice()), face: s.face, angle: a };
    return { type: 'dawn', blocked: modeOf(a) === 'fold' && !foldOpen(s, proj(s.start.c), s.start.r) };
  }

  // The grid column behind a visible column: the facing page's columns N..2N-1 read from the third page when turned;
  // trifold face 2 is shifted one page (right | third); trifold face 3 reads the top layer of the folded leaf (row r).
  function colOf(s, c, r) {
    if (s.face === 2) return c + N;
    if (c < N || !s.face) return c;
    if (s.face === 1) return c + N;
    const T = 4 * N - 1 - c, top = s.grid[r][T];   // face 3: the third page folded over the right page
    return isBlock(top) || (!isBlock(s.grid[r][c]) && top !== '-') ? T : c;
  }
  const at = (s, c, r) => (r >= 0 && r < s.h && c >= 0 && c < vw(s) ? s.grid[r][colOf(s, c, r)] : '-');
  const put = (s, c, r, t) => { s.grid[r][colOf(s, c, r)] = t; };

  // Walkable stacked position (q in 0..N-1) when folded.
  function foldOpen(s, q, r) {
    const L = at(s, q, r), R = at(s, mirror(q), r);
    if (shutBlock(L) || shutBlock(R)) return false;
    return isFloor(L) || isFloor(R);
  }

  // Which actual cell the character lands on when entering stacked q,
  // given the page it is on now: stay on this page if possible.
  function land(s, fromC, q, r) {
    const here = isRight(fromC) ? mirror(q) : q;
    if (isFloor(at(s, here, r))) return { c: here, r };
    const other = isRight(fromC) ? q : mirror(q);
    return { c: other, r };
  }

  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  // Neighbours of an actual cell when the book is open (one page each, no crease crossing,
  // except pop-up tabs that bridge the crease while standing).
  function openNeighbours(s, c, r, mode, sh, raw = false) {
    const out = [];
    if (c < 0) return out;   // trifold face 2: on the left page, aside from the flap's book — it is out of reach, not joined to the right page
    for (const [dc, dr] of DIRS) {
      const nc = c + dc, nr = r + dr;
      if (nc < 0 || nc >= vw(s) || nr < 0 || nr >= s.h) continue;
      if ((c === 2 * N - 1 && nc === 2 * N) || (c === 2 * N && nc === 2 * N - 1)) continue;   // trifold face 0: the second crease
      const crosses = (c === N - 1 && nc === N) || (c === N && nc === N - 1);
      if (crosses) {
        if (mode === 'pop' && at(s, c, r) === 'p' && at(s, nc, nr) === 'p') out.push({ c: nc, r: nr });
        continue;
      }
      const t = at(s, nc, nr);
      if (isFloor(t) || (sh && sh.has(nc + ',' + nr) && !isBlock(t))) out.push({ c: nc, r: nr });
    }
    // vol. 5 ch. 19 「封」: a sealed pair is one square — from either half you step across the crease onto the other, open or standing
    if (c < 2 * N && sealedAt(s, c, r)) { const m = mirror(c); if (isFloor(at(s, m, r)) && !out.some((p) => p.c === m && p.r === r)) out.push({ c: m, r }); }
    return raw || s.meet ? out : out.filter((T) => !together(s, c, r, T, mode, sh));   // ch. 19: the wax admits one of you at a time (s.meet: the ch. 18 reader's model, check.js needsPass)
  }
  // vol. 5 ch. 19 「封」 (docs/design-ch19.md §1): 「别两个人一起进来」 — when your step onto one half of a sealed pair and her mirror step onto the
  // other half would happen in the SAME beat (neither of you in the pair yet), the wax takes neither: the step is refused and she does
  // not move. One of you must be in the pair first; then the other arrives, and that is the meeting (isWin). Her mirror of a step through
  // the wax is one step towards the crease (echo).
  function together(s, c, r, T, mode, sh) {
    if (!s.her || !sealedAt(s, T.c, T.r)) return false;
    const m = mirror(T.c), her = s.her;
    if (her.r === T.r && (her.c === T.c || her.c === m)) return false;   // she is in the pair already: you arrive
    if (r === T.r && c === m) return false;                                // you are in it already
    let dc = T.c - c; if (c >= 0 && isRight(c) !== isRight(T.c)) dc = Math.sign(dc);
    const tc = her.c - dc, tr = her.r + (T.r - r);
    if (tc !== m || tr !== T.r) return false;
    return openNeighbours(s, her.c, her.r, mode, sh, true).some((p) => p.c === tc && p.r === tr);
    return out;
  }

  // Closing drops the right page's stones onto their mirror cells: a character on the left page under one
  // is crushed (design-review-ch3 §2). A ridden shadow ends in that same cell, so the two readings agree.
  // Stones on the left page never move, so standing on the right page above one only blocks, never crushes —
  // unless you stand on glue: then the stone below is pulled up onto your square (design-v2c1.md §1).
  const crushed = (s, from, a) => a >= FOLD_MIN && isStone(at(s, mirror(from.c), from.r)) &&
    (!isRight(from.c) || at(s, from.c, from.r) === 'g') && !sealedAt(s, from.c, from.r);   // ch. 19: a sealed stack never presses (the one safe roof)

  // Why the book crushed you (for the on-screen / spoken reason): 'glue' when you stood on glue and it pulled the
  // stone below up onto your square, 'stone' when a right-page stone came down on you, null when you are safe.
  const crushCause = (s, from, a) => (offBook(s, from, a) ? 'off' : !crushed(s, from, a) ? null : isRight(from.c) ? 'glue' : 'stone');
  // Trifold face 0 (vol. 3 ch. 12): the book closes with the flap open — the third page swings past the left page's outer
  // edge and lies face down on the table. Whoever stands on it goes with it: off the book.
  const offBook = (s, from, a) => a >= FOLD_MIN && trifold(s) && !s.face && from.c >= 2 * N;

  // Why a cell cannot be entered, in the given mode (c is the actual column; folded, its stack is used):
  // 'edge' | 'stone' | 'card' (a paper card lying on a stone: folded, the stack is blocked) | 'door' | 'gap' | null.
  function cellBlock(s, c, r, mode, sh) {
    if (r < 0 || r >= s.h || c < 0 || c >= vw(s) || (mode === 'fold' && c >= 2 * N)) return 'edge';
    if (mode === 'fold') {
      const q = proj(c), L = at(s, q, r), R = at(s, mirror(q), r);
      if (foldOpen(s, q, r)) return null;
      if (isStone(R) || (isStone(L) && !isFloor(R))) return 'stone';
      if (isStone(L)) return 'card';
      if (L === 'D' || R === 'D' || L === 'A' || R === 'A') return 'door';
      if (L === 'y' || R === 'y') return 'goat';
      return 'gap';
    }
    const t = at(s, c, r);
    if (t === 'y') return 'goat';
    if (isOpaque(t)) return 'stone';
    if (t === 'D' || (t === 'A' && !(sh && sh.has(c + ',' + r)))) return 'door';
    if (isFloor(t) || (sh && sh.has(c + ',' + r))) return null;
    return 'gap';
  }

  // Why one step (dc, dr) from the character is refused, or null if it is allowed. Folded, dc moves along the stack.
  // Returns { why, c, r } with c the actual column (folded: the left-page column of the stack).
  function stepBlock(s, from, dc, dr, mode, sh) {
    const col = (p) => (mode === 'fold' ? proj(p.c) : p.c);
    if (neighbours(s, from, mode, sh).some((n) => col(n) === col(from) + dc && n.r === from.r + dr)) return null;
    const c = col(from) + dc, r = from.r + dr;
    if (r < 0 || r >= s.h || c < 0 || c >= (mode === 'fold' ? N : vw(s))) return { why: 'edge', c, r };
    if (mode !== 'fold' && !cellBlock(s, c, r, mode, sh) && together(s, from.c, from.r, { c, r }, mode, sh)) return { why: 'together', c, r };   // ch. 19: the wax takes one of you at a time; a stone sealed to it is a stone
    if (mode !== 'fold' && ((from.c === N - 1 && dc === 1) || (from.c === N && dc === -1) || (from.c === 2 * N - 1 && dc === 1) || (from.c === 2 * N && dc === -1))) return { why: 'crease', c, r };
    return { why: cellBlock(s, c, r, mode, sh) || 'gap', c, r };
  }

  // Why the character cannot walk to target: the target itself, or else the blocker on the edge of where you can
  // reach that lies closest to the target (stones, cards and doors before gaps on a tie). null if a path exists.
  function pathBlock(s, target, mode, sh) {
    if (findPath(s, target, mode, sh)) return null;
    const fold = mode === 'fold', col = (c) => (fold ? proj(c) : c);
    const own = cellBlock(s, target.c, target.r, mode, sh);
    if (own) return { why: own, c: col(target.c), r: target.r };
    const key = (p) => col(p.c) + ',' + p.r;
    const seen = new Set([key(s.char)]), queue = [s.char], cands = [];
    while (queue.length) {
      const cur = queue.shift();
      for (const n of neighbours(s, cur, mode, sh)) if (!seen.has(key(n))) { seen.add(key(n)); queue.push(n); }
      for (const [dc, dr] of DIRS) {
        const b = stepBlock(s, cur, dc, dr, mode, sh);
        if (b && b.why !== 'edge') cands.push(b);
      }
    }
    if (s.relay) return nearestCure(s, target, mode, sh, cands) || { why: 'gap', c: col(target.c), r: target.r };
    const rank = { together: 0, door: 1, card: 2, stone: 3, goat: 3, crease: 4, gap: 5 };   // ch. 19: the wax first — that way is open, only not in this beat: it is the step you are refused on the way there
    const dist = (b) => Math.abs(b.c - col(target.c)) + Math.abs(b.r - target.r);
    cands.sort((a, b) => dist(a) - dist(b) || rank[a.why] - rank[b.why]);
    return cands[0] || { why: 'gap', c: col(target.c), r: target.r };
  }

  // vol. 6: which of the blockers to name. Of those that, out of the way, would open the road: a goat before a gap before a stone
  // (water is what a shadow can cover), the shortest road first. When no single one would: a goat, the crease, a gap, a stone — the nearest of its kind.
  function nearestCure(s, target, mode, sh, cands) {
    const rank = { goat: 0, gap: 1, crease: 2, door: 3, card: 4, stone: 4 }, shut = { ...rank, crease: 1, gap: 2 }, col = (c) => (mode === 'fold' ? proj(c) : c);
    const far = (b) => Math.abs(b.c - col(target.c)) + Math.abs(b.r - target.r);
    const cured = (b) => {
      if (b.why === 'crease' || b.why === 'edge') return Infinity;
      const w = { ...s, grid: s.grid.map((row) => row.slice()) };
      for (const c of mode === 'fold' ? [b.c, mirror(b.c)] : [b.c]) if (mode !== 'fold' || isBlock(at(w, c, b.r)) || c === b.c) put(w, c, b.r, '.');
      const p = findPath(w, target, mode, sh); return p ? p.length : Infinity;
    };
    const all = cands.map((b) => ({ b, len: cured(b), d: far(b) })), open = all.filter((x) => x.len < Infinity), k = open.length ? rank : shut;
    return (open.length ? open : all).sort((x, y) => (k[x.b.why] ?? 5) - (k[y.b.why] ?? 5) || (x.len < y.len ? -1 : x.len > y.len ? 1 : 0) || x.d - y.d)[0]?.b ?? null;
  }

  // Standing on nothing but a shadow? Then the shadow carries the character when the angle changes.
  // Returns the cell the character ends up on, or null when it falls (or is crushed).
  // On an angle gate the character stays while the lean lasts and falls when it ends (the flap lies down).
  function ride(s, from, src, a) {
    if (from.c < 0) return from;   // trifold face 2: on the left page, beside the flap's book — nothing there moves
    if (crushed(s, from, a) || offBook(s, from, a)) return null;
    const t = at(s, from.c, from.r);
    if (isFloor(t)) return from;
    if (t === 'A') return lit(a) ? from : null;
    if (src == null || src === 'A') return null;
    if (src === 'm') return a < FOLD_MIN && shadows(s, a).has(from.c + ',' + from.r) && !isBlock(t) ? from : null;   // ch. 15: a bent shadow does not slide — it is there or it is gone
    const q = isRight(src) ? shadowColumn(src, a) : shadowColumnL(src, a);
    if (q < 0 || a >= FOLD_MIN || isBlock(at(s, q, from.r))) return null;
    return { c: q, r: from.r };
  }

  // One step of movement from the current character cell, in the given mode (sh = shadows(s, angle)).
  function neighbours(s, from, mode, sh) {
    if (mode !== 'fold') return openNeighbours(s, from.c, from.r, mode, sh);
    const q = proj(from.c), out = [];
    for (const [dq, dr] of DIRS) {
      const nq = q + dq, nr = from.r + dr;
      if (nq < 0 || nq >= N || nr < 0 || nr >= s.h) continue;
      if (foldOpen(s, nq, nr)) out.push(land(s, from.c, nq, nr));
    }
    return out;
  }

  // BFS from the character to a target cell. It runs over real cells: folded, the page you stand on decides where the next step lands (land),
  // so a stack reached on one page is not the same as on the other — every square single steps reach, a tap reaches. Only the target is
  // matched by stack (q, r).
  function findPath(s, target, mode, sh) {
    const key = (p) => p.c + ',' + p.r;
    const there = (p) => p.r === target.r && (mode === 'fold' ? proj(p.c) === proj(target.c) : p.c === target.c);
    if (there(s.char)) return [];
    const prev = new Map([[key(s.char), null]]), queue = [s.char];
    while (queue.length) {
      const cur = queue.shift();
      for (const n of neighbours(s, cur, mode, sh)) {
        if (prev.has(key(n))) continue;
        prev.set(key(n), cur);
        if (there(n)) {
          const path = [];
          for (let p = n; prev.get(key(p)); p = prev.get(key(p))) path.unshift(p);
          return path;
        }
        queue.push(n);
      }
    }
    return null;
  }

  // Wet ink (vol. 2 ch. 7 「墨晕」, docs/design-ch7.md): 'I' is ink that has not dried. It is floor like dry ink, but every
  // press (a close, a turn of the closed book) it first BLEEDS one ring — each wet square on the two pressed pages spreads
  // into the gap and glue squares beside it on its own page (paper, stones, doors, the hinge and the page edge stop it;
  // glue it covers is spoiled and will not pull) — and only then prints, like dry ink, onto the gap facing it. What it
  // prints is wet too, so both pages keep growing a ring per press: the number of closes is a resource, and a gap you
  // meant to cross on a shadow may be paper by the time you get there (a shadow over paper carries no one).
  function bleed(s) {
    const wet = [];
    for (let r = 0; r < s.h; r++) for (let c = 0; c < 2 * N; c++) if (at(s, c, r) === 'I') wet.push([c, r]);
    const cells = [], seen = new Set();
    for (const [c, r] of wet) for (const [dc, dr] of DIRS) {
      const nc = c + dc, nr = r + dr, k = nc + ',' + nr;
      if (nc < 0 || nc >= 2 * N || nr < 0 || nr >= s.h || isRight(nc) !== isRight(c) || seen.has(k) || sealedAt(s, nc, nr)) continue;   // ch. 19: ink does not bleed into a sealed pair
      const t = at(s, nc, nr);
      if (t === '-' || t === 'g') { seen.add(k); put(s, nc, nr, 'I'); cells.push({ c: nc, r: nr, was: t }); }
    }
    return cells;
  }

  // Pressing the pages together: wet ink bleeds a ring, then keys open the door they touch, ink (dry or wet) prints
  // onto the gap it touches, glue pulls the stone it touches onto itself (the stone changes page; the glue is used up).
  function stamp(s) {
    const events = [];
    const bled = bleed(s);
    if (bled.length) events.push({ type: 'bleed', cells: bled });
    const cracked = crushIce(s);   // vol. 4 ch. 13: the stones come down on the ice before anything is glued or printed
    if (cracked.length) events.push({ type: 'crack', cells: cracked });
    for (let r = 0; r < s.h; r++) {
      for (let q = 0; q < N; q++) {
        const m = mirror(q);
        const pair = [[q, m], [m, q]];
        for (const [a, b] of pair) {
          const A = at(s, a, r), B = at(s, b, r);
          if (A === 'k' && B === 'D') {
            put(s, a, r, '.'); put(s, b, r, 'o');
            events.push({ type: 'door', cells: [{ c: a, r }, { c: b, r }] });
          } else if ((A === 'i' || A === 'I') && B === '-') {
            put(s, b, r, A);
            events.push({ type: 'ink', wet: A === 'I', cells: [{ c: a, r }, { c: b, r }] });
          } else if (A === 'g' && isOpaque(B) && !(B === 'y' && taken(s, a, r))) {   // a loose stone the glue takes is held: it arrives as a stone; a mirror (ch. 15) stays a mirror, a goat (vol. 6) a goat — and a goat is not pulled onto the square somebody stands on
            put(s, a, r, B === 'm' || B === 'y' ? B : 'x'); put(s, b, r, '.');
            events.push({ type: 'glue', cells: [{ c: b, r }, { c: a, r }] });
          }
        }
      }
    }
    events.push(...fly(s));   // vol. 3 ch. 10: last of all, the cranes fly (after the roll of the sweep, the bleed, the keys, the ink, the glue)
    const froze = freeze(s);   // vol. 4 ch. 13: closed, the river is frozen (the lamp is shut out) — unless it is spring (thaw)
    if (froze.length) events.push({ type: 'freeze', cells: froze });
    events.push(...seal(s));   // vol. 5 ch. 19: after everything else, the wax seals (design-vol5.md §7: the first press does all it would have done, THEN seals)
    return events;
  }
  // vol. 5 ch. 19 「封」 (docs/design-ch19.md §1): every drop of wax on the two pressed pages sticks to the square facing it: 's' → 'w',
  // and from now on the pair is one square that no press touches (stamp's pair loop never matches a 'w'; cranes do not land on it;
  // crushed / shadows / bleed / roll read sealedAt). Event: { type: 'seal', cells: [wax, mate] }. Nothing happens at later presses.
  function seal(s) {
    const events = [];
    for (let r = 0; r < s.h; r++) for (let c = 0; c < 2 * N; c++) if (at(s, c, r) === 's') { put(s, c, r, 'w'); events.push({ type: 'seal', cells: [{ c, r }, { c: mirror(c), r }] }); }
    return events;
  }

  // Ice (vol. 4 ch. 13 「冰」, docs/design-ch13.md). The lit page: under the right-bank lamp the flat LEFT page is lit (the
  // lifted page's stones shade it); under the left-bank lamp the LIFTED page is lit (the left page's stones shade it); two
  // lamps light both. The page that faces away from its lamp stays frozen in the window: under the right-bank lamp the
  // right page's ice never melts.
  const litCols = (s) => { const lamp = lampOf(s), out = []; if (lamp.includes('R')) for (let c = 0; c < N; c++) out.push(c); if (lamp.includes('L')) for (let c = N; c < vw(s); c++) out.push(c); return out; };
  // The hinge came to rest at angle a (the finger let go and the page settled; the solver: a sampled angle was reached).
  // In the lamp window every ice square on the lit page that no shadow covers melts: '~' → 'u'. Moving through the window
  // melts nothing — only the rest does. opts.noShelter is the player model in which shadows do not protect the ice
  // (check.js needsShelter). Returns the melted cells.
  function melt(s, a, opts = {}) {
    const out = [];
    if (!lit(a)) return out;
    const sh = opts.noShelter ? null : shadows(s, a);
    for (let r = 0; r < s.h; r++) for (const c of litCols(s)) {
      if (at(s, c, r) !== '~') continue;
      if (sh && sh.has(c + ',' + r)) continue;
      put(s, c, r, 'u'); out.push({ c, r });
    }
    return out;
  }
  // Laid flat (or pressed), the water freezes back into ice: 'u' → '~' everywhere. Spring (level.thaw) skips it.
  function freeze(s) {
    const out = [];
    if (s.thaw) return out;
    for (let r = 0; r < s.h; r++) for (let c = 0; c < s.grid[r].length; c++) if (s.grid[r][c] === 'u') { s.grid[r][c] = '~'; out.push({ c, r }); }
    return out;
  }
  // The press: every stone (fixed or loose) facing ice or water crushes it — the square is a gap from then on (as drawn: '-').
  // Read through the visible columns, so after a turn it is the third page's stones that crush. Returns the crushed cells.
  function crushIce(s) {
    const out = [];
    for (let r = 0; r < s.h; r++) for (let q = 0; q < N; q++) {
      const m = mirror(q), L = at(s, q, r), R = at(s, m, r);
      if (isStone(R) && (L === '~' || L === 'u')) { put(s, q, r, '-'); out.push({ c: q, r }); }
      else if (isStone(L) && (R === '~' || R === 'u')) { put(s, m, r, '-'); out.push({ c: m, r }); }
    }
    return out;
  }
  // After a melt: did the figure's own square turn to water? 'melt' when it did, null when it stands.
  const meltCause = (s, from) => (at(s, from.c, from.r) === 'u' ? 'melt' : null);

  // Paper crane (vol. 3 ch. 10 「鹤」, docs/design-ch10.md): 'h' is paper folded into a crane — floor, like any paper. At EVERY
  // press (a close, a turn of the closed book) — after the roll of the same sweep, the bleed, the keys, the ink and the glue —
  // each crane flies to its mirror cell (c → 7 − c), and the figure standing on it flies with it: the book's second way to
  // change page (the first is the stack walk). Landing on paper or on a gap it lands (its old square is paper; a gap it sits
  // in is floor for as long as it stays). Landing on WET INK it is soaked: it stays where it is, as wet ink, and never flies
  // again (it bleeds with the rest). Landing on GLUE it is stuck: it carries you over one last time and is plain paper there
  // (the glue is used up). Landing on anything else — a stone, a loose stone (one that rolled in during the same sweep
  // counts), a door, a gate, a key, dry ink, her square, the start, another crane — it cannot fly and stays where it is.
  // Nor on the square where somebody stands (vol. 6, true of every board): it stays, and says so ({ held: true }).
  // All cranes are judged on the board as it is after the glue. Returns the events: a 'crane' event with `to` carried
  // whoever stood on cells[0] (see carried()).
  const taken = (s, c, r) => [s.char, s.her].some((p) => p && p.c === c && p.r === r);
  function fly(s) {
    const events = [], cranes = [];
    for (let r = 0; r < s.h; r++) for (let c = 0; c < 2 * N; c++) if (at(s, c, r) === 'h') cranes.push({ c, r });   // only the two pressed pages
    for (const { c, r } of cranes) {
      const m = mirror(c), t = at(s, m, r);
      if (taken(s, m, r)) events.push({ type: 'crane', cells: [{ c, r }], held: true });
      else if (t === '-' || t === '.') { put(s, m, r, 'h'); put(s, c, r, '.'); events.push({ type: 'crane', cells: [{ c, r }, { c: m, r }], to: { c: m, r } }); }
      else if (t === 'I') { put(s, c, r, 'I'); events.push({ type: 'crane', cells: [{ c, r }], inked: true }); }
      else if (t === 'g') { put(s, m, r, '.'); put(s, c, r, '.'); events.push({ type: 'crane', cells: [{ c, r }, { c: m, r }], to: { c: m, r }, glued: true }); }
    }
    return events;
  }
  // Where the figure stands after a press: carried by the crane it stood on (to the crane's landing, on the other page),
  // or where it was. Closed, the landing is the same stack — you notice only when the book opens.
  function carried(events, fig) {
    const e = events.find((e) => e.type === 'crane' && e.to && e.cells[0].c === fig.c && e.cells[0].r === fig.r);
    return e ? { c: e.to.c, r: e.to.r } : fig;
  }

  // Loose stones (vol. 3 ch. 9 「滚」, docs/design-ch9.md): 'r' is a stone that is not glued down. Every time the lifted page
  // passes upright — the hinge crosses 90° in either direction: a lean that comes back flat counts twice, a close once and
  // the opening after it once more — every loose stone on the page that is lifted (the page facing the left page, read
  // through columns N..2N-1, so after a turn it is the third page's stones that roll) rolls ONE cell towards the crease:
  // onto paper it rolls (its old square is paper now); into a gap it drops and fills it (the gap is paper from then on and
  // the stone is gone); against anything else — a stone, a door, a gate, ink, glue, a key, her square, the start, or the
  // figure standing in front of it — it stays. The stone nearest the crease rolls first, so a line of them rolls together;
  // one that stands beside the crease has nowhere lower to go. Stones on the flat left page never roll. Returns the events,
  // nearest the crease first; `fig` is the figure's cell (default s.char), the one thing on the page that can hold a stone.
  //
  // Ice (vol. 4 ch. 14 「滑」, docs/design-ch14.md): a loose stone that rolls onto ICE does not stop. It slides along the
  // continuous ice to the first square that is not ice: paper stops it (it rests there), a gap it drops into and fills,
  // WATER it sinks in — that square is paper from then on. Anything else ahead of the ice it slides on — a stone, a door,
  // ink, glue, a key, her square, the start, the figure, the crease — and it breaks through the LAST ice square and sinks:
  // that square is paper too. A loose stone never comes to rest on ice. Rolling straight into water (no ice first) sinks
  // it the same way. opts.noSlide is the ch. 9 player's model (check.js needsSlide): ice is paper — one square and stop.
  // Event: { type: 'roll', cells: [from, to], filled, slid, sank } — slid = ice squares it crossed, sank = 'water' (sank
  // in water) | 'ice' (broke through the last ice) | null; filled = the stone is gone and `to` is paper now.
  function roll(s, fig = s.char, opts = {}) {
    const events = [];
    const held = (c, r) => (fig && fig.c === c && fig.r === r) || (s.her && s.her.c === c && s.her.r === r);   // vol. 5 ch. 18 「渡」: she is a brake too — a loose stone stops in front of her
    for (let r = 0; r < s.h; r++) for (let c = N + 1; c < vw(s); c++) {   // trifold face 0: the third page rolls with the right page
      if (at(s, c, r) !== 'r') continue;
      if (held(c - 1, r) || sealedAt(s, c - 1, r)) continue;   // ch. 19: a sealed pair is a wall to a rolling stone (nothing happens in that stack again)
      let ahead = at(s, c - 1, r);
      if (opts.noSlide) { if (ahead === '~') ahead = '.'; else if (ahead === 'u') ahead = '-'; }
      if (ahead !== '.' && ahead !== '-' && ahead !== '~' && ahead !== 'u') continue;
      put(s, c, r, '.');
      let d = c - 1, slid = 0, sank = null;
      while (ahead === '~') {   // sliding: the next square is ice too, or something that stops the stone on this ice
        const next = d - 1 >= N && !held(d - 1, r) && !sealedAt(s, d - 1, r) ? at(s, d - 1, r) : null;
        if (next === '.' || next === '-' || next === '~' || next === 'u') { d--; slid++; ahead = next; }
        else { sank = 'ice'; break; }
      }
      if (ahead === 'u') sank = 'water';
      put(s, d, r, ahead === '.' ? 'r' : '.');
      events.push({ type: 'roll', cells: [{ c, r }, { c: d, r }], filled: ahead !== '.', slid, sank });
    }
    const up = climb(s, held);
    // a loose stone and a goat that hold each other, and neither moved: worth a word
    if (!events.length && !up.length) for (let r = 0; r < s.h; r++) for (let c = N; c < 2 * N - 1; c++) if (at(s, c, r) === 'y' && at(s, c + 1, r) === 'r') up.push({ type: 'met', cells: [{ c, r }, { c: c + 1, r }] });
    events.push(...up);
    return events;
  }
  // Paper goat (vol. 6 「过年」, docs/design-vol6.md §6): 'y'. On the same beat, after the stones, every goat on the lifted page climbs ONE cell
  // away from the crease — onto plain paper only; anything else ahead (a gap, a stone, whoever stands there, the page edge) and it stays. The one
  // farthest from the crease goes first. Standing it blocks the way and the light like a stone; in the shut book it lies flat: it crushes
  // nothing, and its square is a gap there (shutBlock). Goats on the flat left page never move. Events: { type: 'climb', cells: [from, to] },
  // { type: 'climbHeld', cells: [goat] } when it would have climbed but for somebody; roll() adds { type: 'met', cells: [goat, stone] } when
  // nothing on the page moved and the two stand face to face.
  function climb(s, held) {
    const events = [];
    for (let r = 0; r < s.h; r++) for (let c = 2 * N - 2; c >= N; c--) {
      if (at(s, c, r) !== 'y' || at(s, c + 1, r) !== '.' || sealedAt(s, c, r) || sealedAt(s, c + 1, r)) continue;
      if (held(c + 1, r)) { events.push({ type: 'climbHeld', cells: [{ c, r }] }); continue; }
      put(s, c, r, '.'); put(s, c + 1, r, 'y');
      events.push({ type: 'climb', cells: [{ c, r }, { c: c + 1, r }] });
    }
    return events;
  }
  // The hinge moved from a0 to a1: did the lifted page pass upright (so loose stones roll)?
  const passes = (a0, a1) => standing(a0) !== standing(a1);

  // Turning the page (vol. 2 ch. 6): only a closed book can be turned over, and only by someone standing on the page
  // that stays — the left page. The leaf under your feet cannot be turned. Why not, or null when allowed:
  // 'single' (this book has no third page) | 'open' (the book is not closed) | 'leaf' (you stand on the right leaf).
  function flipBlock(s, a) {
    if (s.pages < 3 || trifold(s)) return 'single';
    if (a < FOLD_MIN) return 'open';
    if (isRight(s.char.c)) return 'leaf';
    return null;
  }

  // Turn the closed book over: the other face of the right leaf now presses on the left page. Pressing stamps as a
  // close does (keys, ink, glue — between the left page and the page now facing it). Returns { events, crush }:
  // crush is what the new facing page did to you the moment it came down ('stone' | 'glue' | null), judged before the
  // stamp, exactly as a close is. A crush stamps nothing: the caller sends everything back with restart (the grids, the
  // face as at the start of the level, the figure on the start), once the stone has been seen coming down.
  function flip(s) {
    s.face ^= 1;
    const crush = crushCause(s, s.char, FOLD_MIN);
    const events = crush ? [] : stamp(s);
    if (!crush) s.char = carried(events, s.char);   // vol. 3 ch. 10: a crane under your feet flies to the page you turned to, with you
    return { events, crush };
  }

  // Trifold (vol. 3 ch. 12): taking hold of the other crease re-reads the same figure in the other view.
  // flapIn: the book lies flat (face 0, or face 3 with the flap folded) → the flap's view (face 2). On the folded leaf you
  // stand on its top layer — the third page where it has paper, the right page through its holes.
  function flapIn(s, fig) {
    if (s.face === 3 && fig.c >= N) return { c: colOf(s, fig.c, fig.r) - N, r: fig.r };
    return { c: fig.c - N, r: fig.r };
  }
  // flapOut: the flap reached flat (b = 0 → face 0) or folded (b = 180 → face 3). null when the folded leaf has a stone under
  // your feet (you stood on the third page over a right-page stone) — the fold is refused before it gets there (flapBlock).
  function flapOut(s, fig, folded) {
    const c = fig.c + N;
    if (!folded) return { c, r: fig.r };
    const v = c < 2 * N ? c : 4 * N - 1 - c;
    return isFloor(at({ ...s, face: 3 }, v, fig.r)) ? { c: v, r: fig.r } : null;
  }

  // The flap never folds down onto you (vol. 3 ch. 12, lead's call 10/29: a blocked fold with a toast, not a death — deaths
  // must be readable; creative review 10/29: the third page is not an elevator). In the flap's view (face 2):
  //   'stone'  you stand on the lifted third page and the right page's square under you is a stone (a loose stone, a door).
  //            Glue under your feet is not a block — the glue pulls the stone up (crushCause 'glue'), as on any page.
  //   'cover'  you stand on the flat right page and the third page's square coming down over you is PAPER (any floor): it
  //            would lie on you, so it stops short. A HOLE comes down around you (you stay on the right page, seen through
  //            it); a STONE comes down on you (crushCause 'stone', as at every press). So from the right page the third page
  //            is reached only through its holes — on foot across the folded leaf, or on a crane that flies up into one.
  // null when the flap may fold.
  function flapBlock(s, fig = s.char) {
    if (!trifold(s) || s.face !== 2) return null;
    if (fig.c < 0) return null;                                        // on the left page, aside: nothing comes down on you
    if (fig.c < N) return isFloor(at(s, mirror(fig.c), fig.r)) ? 'cover' : null;
    if (at(s, fig.c, fig.r) === 'g') return null;
    return isBlock(at(s, mirror(fig.c), fig.r)) ? 'stone' : null;
  }

  // vol. 5 ch. 17 「应」 (docs/design-vol5.md §1 / §4): she answers every step you COMPLETE. Open (or standing), your step (dc, dr) is
  // her step (−dc, dr) on her own page — the mirror of yours; closed, it is the same STACK step (a mirrored step in the shut book
  // is the same step), and she lands by the stack rule (land: stay on her page where it is paper). Where her square ahead is not
  // ground — a gap, a stone, a door, the page edge, the crease, water, a gate lying flat — she WAITS (does not move): the one way
  // the distance between you ever changes by walking. A shadow over a gap is ground for her as for you (she rides it too: the
  // tools call ride() for her at every 5°). Bumping a wall yourself moves her nothing: only a step that happened is answered.
  // Returns where she is after your step from → to, with `waited` when she could not follow.
  // vol. 5 ch. 19 「封」 (docs/design-ch19.md §1): a step across the crease through a sealed pair is one step towards the crease — she answers
  // it with one step towards the crease. (A step that would put both of you into one sealed pair in the same beat never reaches echo:
  // neighbours() refuses it — together().)
  function echo(s, from, to, mode, sh) {
    const her = s.her;
    if (!her) return null;
    if (mode === 'fold') {
      const nq = proj(her.c) + (proj(to.c) - proj(from.c)), nr = her.r + (to.r - from.r);
      if (nq < 0 || nq >= N || nr < 0 || nr >= s.h || !foldOpen(s, nq, nr)) return { ...her, waited: true };
      return { ...land(s, her.c, nq, nr), waited: false };
    }
    let dc = to.c - from.c;
    if (from.c >= 0 && isRight(from.c) !== isRight(to.c)) dc = Math.sign(dc);   // ch. 19: through the wax = one step towards the crease
    const tc = her.c - dc, tr = her.r + (to.r - from.r);
    const n = openNeighbours(s, her.c, her.r, mode, sh, true).find((p) => p.c === tc && p.r === tr);
    return n ? { c: n.c, r: n.r, waited: false } : { ...her, waited: true };
  }
  // why the hinge killed HER (the level starts again, as for you): 'herStone' / 'herGlue' (crushCause on her square), 'herMelt'
  // (the rest melted the ice under her), 'herOff' (a trifold swung her off), or null when she stands.
  const herCause = (s, a) => { if (!s.her) return null; const c = crushCause(s, s.her, a); return c === 'off' ? 'herOff' : c === 'glue' ? 'herGlue' : c ? 'herStone' : meltCause(s, s.her) ? 'herMelt' : null; };

  function isWin(s, mode) {
    const { c, r } = s.char;
    if (trifold(s) && s.face === 2) mode = 'open';   // ch. 12: the third page folded over the letter has not brought you to it (12-2): that stack is right | third, the letter's is under the left page
    if (s.reply && s.her) {   // vol. 5: meet her — closed, the same stack; open, the same square (she is on your page)
      if (s.her.r !== r) return false;
      if (mode === 'fold') return proj(s.her.c) === proj(c);
      return s.her.c === c || (at(s, c, r) === 'w' && s.her.c === mirror(c));   // ch. 19: you on the wax, she on the square it is stuck to (the other way round is a pass)
    }
    if (s.relay && s.phase === 0) return false;   // vol. 6: his arrival is the dawn (dawns()), not the end
    return atGoal(s, mode);
  }
  function atGoal(s, mode) {
    const { c, r } = s.char;
    if (at(s, c, r) === 'G') return true;
    return mode === 'fold' && at(s, mirror(c), r) === 'G';
  }

  const api = { N, FOLD_MIN, POP_MIN, POP_MAX, SHADE_MIN, STAND, mirror, proj, isRight, modeOf, isFloor, isBlock, shutBlock,
    isOpaque, foldOpen, standing, passes, trifold, vw, offBook, flapIn, flapOut, flapBlock, shadowColumn, shadowColumnL, lampOf, lit, shadows, crushed, crushCause, cellBlock, stepBlock, pathBlock, ride, create, restart, at, colOf, neighbours, findPath, stamp,
    bleed, roll, fly, carried, flipBlock, flip, isWin, melt, freeze, crushIce, meltCause, litCols, echo, herCause, sealedAt, seal, together, dawns, dawn };
  if (typeof module !== 'undefined') module.exports = api; else root.FoldLogic = api;
})(this);
