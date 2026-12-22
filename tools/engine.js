// The game as a headless state machine: the hinge, the figures, the presses and undo, without a DOM.
// logic.js holds the rules; this file holds the ORDER they run in. The page (main.js) and tools/play.js play through it, tools/trace.js writes the
// fixtures the native engine replays (docs/trace-format.md), tools/test.js replays the solver's edges in it.
//
// The order is native Game.swift's (FoldGame.apply). A turn of the hinge is walked in sub-steps of at most 5° from the angle it
// is at (the last one may be shorter). In each sub-step:
//   1. the lifted page passed upright: the loose stones roll, on the board as both of you stand
//   2. you: crushed / off the book / carried by the shadow you stand on / fallen     3. she: the same (not after your death)
//   4. a slide may have brought you together: win?
//   5. the posture changed: shut = the press (stamp, then the crane under you, then the one under her); win?
// A death sends both of you home and the page goes on to where it was going (a trifold is laid out flat instead and the turn ends).
//
// vol. 6 「过年」 (level.relay): the night ends the moment he is at the door — the turn or the walk stops there, she stands at home
// ('dawn'). A death starts the pass again on its own sheet, and the turn ends. Neither is a rest: nothing melts or freezes by it.
//
// Angles are FOLD angles (0 flat … 180 shut) of the crease in view: the book's, or with s.face === 2 the third page's own.
'use strict';
(function (root) {
  const L = typeof module !== 'undefined' ? require('../logic.js') : root.FoldLogic;
  const SUB = 5, UNDO_MAX = 200;
  const key = (p) => p.c + ',' + p.r;

  function create(level) {
    return { s: L.create(level), angle: 0, src: null, herSrc: null, won: false, pressed: false, mode: 'open', undo: [] };
  }
  const shade = (e) => L.shadows(e.s, e.angle);
  const onFlap = (e) => L.trifold(e.s) && e.s.face === 2;
  // the map column behind a visible column (trifold face 2: the left page lies aside at −4…−1)
  const mapCol = (s, c, r) => (c < 0 ? c + L.N : L.colOf(s, c, r));

  // true = it is over: won, or (vol. 6) the night is.
  function win(e, ev) {
    if (L.dawns(e.s, e.mode)) { ev.push(L.dawn(e.s, e.angle)); pass(e, e.s.morning.angle); return true; }
    if (!e.won && L.isWin(e.s, e.mode)) { e.won = true; ev.push({ type: 'win' }); }
    return e.won;
  }
  // vol. 6: a pass begins, the book standing where that pass finds it
  function pass(e, angle) { Object.assign(e, { angle, mode: L.modeOf(angle), src: null, herSrc: null, pressed: false, begun: true }); }
  // Someone died: both go home. A trifold starts again as the level began, laid out flat: true = the turn is over.
  function die(e, cause, ev) {
    const s = e.s;
    ev.push({ type: 'die', cause });
    e.src = e.herSrc = null;
    if (s.relay) { pass(e, L.restart(s)); return true; }
    if (L.trifold(s)) { L.restart(s); e.angle = 0; e.mode = 'open'; e.pressed = false; return true; }
    s.char = { ...s.start };
    if (s.reply) s.init.forEach((row, r) => { const c = row.indexOf('G'); if (c >= 0) s.her = { c, r }; });
    return false;
  }

  // ---------- the hinge ----------
  // Turn the hinge in view to `target`. opts.stopOnDeath (play.js): the page stops where the death happened, unpressed.
  function turn(e, target, opts = {}) {
    const ev = [];
    let refused = null;
    e.begun = false;
    target = Math.max(0, Math.min(180, target));
    while (e.angle !== target) {
      let next = target > e.angle ? Math.min(target, e.angle + SUB) : Math.max(target, e.angle - SUB);
      if (onFlap(e) && !e.won && next >= L.FOLD_MIN) {   // ch. 12: the third page never folds down onto you, or (ch. 20) onto her: it stops short
        const why = flapRefusal(e);
        if (why) { refused = refused || why; target = L.FOLD_MIN - SUB; if (e.angle === target) break; next = target; }
      }
      if (subStep(e, next, ev, opts)) break;
    }
    return { ev, no: refused && 'flap:' + refused };
  }
  const flapRefusal = (e) => L.flapBlock(e.s) || (e.s.her && L.flapBlock(e.s, e.s.her) ? 'her' : null);

  function subStep(e, a, ev, opts) {   // true = the turn ends here (a death that stops it)
    const s = e.s, a0 = e.angle;
    e.angle = a;
    if (e.won) { e.mode = L.modeOf(a); return false; }   // nothing moves any more, the page only turns
    if (L.passes(a0, a)) {
      const was = L.trifold(s) ? { ...s, grid: s.grid.map((row) => row.slice()) } : s;
      for (const x of L.roll(s)) ev.push({ ...x, map: x.cells.map((p) => mapCol(was, p.c, p.r)) });
      e.src = e.herSrc = null;
    }
    const prev = L.shadows(s, a0), sh = L.shadows(s, a);
    const held = e.mode === 'fold' && a >= L.FOLD_MIN;   // the shut book holds whoever stands on it (15-2: the press may crush the ice underfoot), however it wobbles
    // one figure in this sub-step: { to, src } or { cause }. The shadow ridden is remembered from the sub-step (or the step) it began.
    const judge = (fig, src) => {
      const cause = L.crushCause(s, fig, a);
      if (cause) return { cause };
      if (held || L.isFloor(L.at(s, fig.c, fig.r))) return { to: fig, src: null };
      if (src == null) src = prev.get(key(fig)) ?? sh.get(key(fig)) ?? null;
      const to = L.ride(s, fig, src, a);
      return to ? { to, src } : { cause: 'fell' };
    };
    let dead = null, slid = false;
    const you = judge(s.char, e.src);
    if (you.cause) dead = you.cause;
    else {
      e.src = you.src;
      if (you.to.c !== s.char.c) { ev.push({ type: 'slide', from: s.char, to: you.to }); s.char = you.to; slid = true; }
      if (s.her) {
        const her = judge(s.her, e.herSrc);
        if (her.cause) dead = { fell: 'herFell', stone: 'herStone', glue: 'herGlue', off: 'herOff' }[her.cause];
        else {
          e.herSrc = her.src;
          if (her.to.c !== s.her.c) { ev.push({ type: 'herSlide', from: s.her, to: her.to }); s.her = her.to; slid = true; }
        }
      }
    }
    if (dead) {
      if (die(e, dead, ev)) return true;
      if (opts.stopOnDeath) { e.mode = L.modeOf(a); return true; }
    } else if (slid && win(e, ev) && e.begun) return true;
    const mode = L.modeOf(a);
    if (mode !== e.mode) {
      e.mode = mode;
      if (mode === 'fold') press(e, L.stamp(s), ev);
      if (win(e, ev) && e.begun) return true;
    }
    return false;
  }

  // After the pages pressed together: the press's events, then the crane under you takes you along, then the one under her.
  function press(e, stamps, ev) {
    const s = e.s;
    e.pressed = true;
    ev.push({ type: 'press' }, ...stamps);
    const to = L.carried(stamps, s.char);
    if (to !== s.char) { ev.push({ type: 'carry', from: s.char, to }); s.char = to; }
    if (s.her) { const th = L.carried(stamps, s.her); if (th !== s.her) { ev.push({ type: 'herCarry', from: s.her, to: th }); s.her = th; } }
    if (onFlap(e)) {   // the third page lies folded: both are read again on the leaf's top layer (check.js flapOf), still in this view
      const again = (fig) => { const out = L.flapOut(s, fig, true); return out ? L.flapIn({ ...s, face: 3 }, out) : fig; };
      const you = again(s.char), her = s.her && again(s.her);
      s.char = you; if (her) s.her = her;
    }
  }

  // The hinge came to rest (main.js `rest`): leaning, the lit page's unshadowed ice melts; flat, the water freezes back.
  // Not in the third page's own view.
  function rest(e) {
    const ev = [], s = e.s;
    if (e.won || e.begun || onFlap(e)) return { ev };
    if (L.lit(e.angle)) {
      const cells = L.melt(s, e.angle);
      if (cells.length) ev.push({ type: 'melt', cells });
      if (L.meltCause(s, s.char)) die(e, 'melt', ev);
      else if (s.her && L.meltCause(s, s.her)) die(e, 'herMelt', ev);
    } else if (e.angle === 0) {
      const cells = L.freeze(s);
      if (cells.length) ev.push({ type: 'froze', cells });
    }
    return { ev };
  }

  // ---------- walking ----------
  // No walking while the third page lies folded in its own view, nor from the left page lying aside in it (main.js onTap / stepDir).
  const walkBlock = (e) => (!onFlap(e) ? null : e.mode === 'fold' ? 'folded' : e.s.char.c < 0 ? 'aside' : null);
  const steps = (e) => (walkBlock(e) ? [] : L.neighbours(e.s, e.s.char, e.mode, shade(e)));

  // One completed step onto the neighbouring cell n, and her answer to it.
  function stepTo(e, n, ev) {
    const s = e.s, sh = shade(e), src = (p) => (L.isFloor(L.at(s, p.c, p.r)) ? null : sh.get(key(p)) ?? null);
    const echo = s.her ? L.echo(s, s.char, n, e.mode, sh) : null;
    s.char = { c: n.c, r: n.r }; e.src = src(n);
    ev.push({ type: 'step', to: s.char });
    if (echo && echo.waited) ev.push({ type: 'herWait', to: s.her });
    else if (echo) { s.her = { c: echo.c, r: echo.r }; e.herSrc = src(s.her); ev.push({ type: 'her', to: s.her }); }
    return win(e, ev);
  }
  // The neighbour one step (dc, dr) away; shut, dc counts stacks. From a sealed half the step towards the crease is the step across it.
  function neighbourAt(e, dc, dr) {
    const s = e.s, ch = s.char, col = (p) => (e.mode === 'fold' ? L.proj(p.c) : p.c), nb = steps(e);
    return nb.find((n) => col(n) === col(ch) + dc && n.r === ch.r + dr)
      || (e.mode !== 'fold' && dr === 0 && dc === (L.isRight(ch.c) ? -1 : 1) && L.sealedAt(s, ch.c, ch.r) && nb.find((n) => n.c === L.mirror(ch.c) && n.r === ch.r))
      || null;
  }
  // The step one square (dc, dr) away: { n } to take, or { no, at } why not and where.
  function way(e, dc, dr) {
    const no = e.won ? 'won' : walkBlock(e), n = !no && neighbourAt(e, dc, dr);
    if (no || n) return no ? { no } : { n };
    const at = L.stepBlock(e.s, e.s.char, dc, dr, e.mode, shade(e));
    return { no: at.why, at };
  }
  // The path a tap on `target` walks: { path }, or { no, at }.
  function route(e, target) {
    const no = e.won ? 'won' : walkBlock(e), path = !no && L.findPath(e.s, target, e.mode, shade(e));
    if (no || path) return no ? { no } : { path };
    const at = L.pathBlock(e.s, target, e.mode, shade(e));
    return { no: at.why, at };
  }
  function step(e, dc, dr) {
    const ev = [], { n, no } = way(e, dc, dr);
    if (no) return { ev, no };
    stepTo(e, n, ev);
    return { ev };
  }
  // A path cell by cell: it ends when you win, or at a step that is not there any more (she moved: the wax takes one of you at a time).
  function follow(e, path) {
    const ev = [];
    for (const n of path) {
      const ok = steps(e).some((p) => p.c === n.c && p.r === n.r);
      if (!ok) return { ev, no: L.together(e.s, e.s.char.c, e.s.char.r, n, e.mode, shade(e)) ? 'together' : 'gap' };
      if (stepTo(e, n, ev)) break;
    }
    return { ev };
  }
  function walk(e, target) {
    const { path, no } = route(e, target);
    return path ? follow(e, path) : { ev: [], no };
  }

  // ---------- turning the book over, the second crease ----------
  function flip(e) {
    const s = e.s, ev = [], why = e.won ? 'won' : L.flipBlock(s, e.angle);
    if (why) return { ev, no: e.won ? why : 'flip:' + why };
    const c = s.her && L.crushCause({ ...s, face: s.face ^ 1 }, s.her, L.FOLD_MIN);   // logic.js flip judges only you
    ev.push({ type: 'flip' });
    e.src = e.herSrc = null;
    const was = s.char, { events, crush } = L.flip(s);
    if (crush || c) {   // the level starts again under the shut book
      ev.push({ type: 'die', cause: crush || (c === 'glue' ? 'herGlue' : 'herStone') });
      L.restart(s); e.pressed = false;
      return { ev };
    }
    s.char = was; press(e, events, ev);
    win(e, ev);
    return { ev };
  }
  // Take hold of the other crease: both figures are read again in the other view.
  function creaseBlock(e) {
    const s = e.s;
    if (!L.trifold(s)) return 'crease:single';
    if (s.face !== 2) return e.angle > 3 ? 'crease:bookFirst' : null;
    const folded = e.angle >= L.FOLD_MIN;
    if (!folded) return e.angle > 3 ? 'crease:flapFirst' : null;
    const why = flapRefusal(e) || (!L.flapOut(s, s.char, true) ? 'gap' : s.her && !L.flapOut(s, s.her, true) ? 'her' : null);
    return why && 'flap:' + why;
  }
  function crease(e) {
    const s = e.s, ev = [], no = e.won ? 'won' : creaseBlock(e);
    if (no) return { ev, no };
    const folded = s.face === 2 ? e.angle >= L.FOLD_MIN : s.face === 3;
    const read = (fig) => (s.face === 2 ? L.flapOut(s, fig, folded) : L.flapIn(s, fig));
    const you = read(s.char), her = s.her && read(s.her);
    s.char = you; if (her) s.her = her;
    if (s.face === 2) { s.face = folded ? 3 : 0; e.angle = 0; } else { s.face = 2; e.angle = folded ? 180 : 0; }
    e.mode = L.modeOf(e.angle); e.src = e.herSrc = null;
    win(e, ev);
    return { ev };
  }

  // ---------- undo, restart ----------
  // The save holds whose shadow carries each figure too: undone and done again, a turn ends as it did.
  function pushUndo(e) {
    const s = e.s;
    e.undo.push({ grid: s.grid.map((row) => row.slice()), char: { ...s.char }, her: s.her && { ...s.her }, face: s.face, angle: e.angle, pressed: e.pressed, src: e.src, herSrc: e.herSrc, ...(s.relay && { relay: { phase: s.phase, lamp: s.lamp, morning: s.morning } }) });
    if (e.undo.length > UNDO_MAX) e.undo.shift();
  }
  function undo(e) {
    const u = e.undo.pop();
    if (!u) return { ev: [], no: 'empty' };
    Object.assign(e.s, { grid: u.grid, char: u.char, her: u.her, face: u.face });
    if (u.relay) Object.assign(e.s, u.relay);
    Object.assign(e, { angle: u.angle, pressed: u.pressed, mode: L.modeOf(u.angle), src: u.src, herSrc: u.herSrc, won: false });
    return { ev: [] };
  }
  function restart(e, whole = true) {   // vol. 6: whole = false starts only the pass you are in again
    if (e.s.relay) { pass(e, L.restart(e.s, whole)); e.won = false; return { ev: [] }; }
    L.restart(e.s);
    Object.assign(e, { angle: 0, pressed: false, mode: 'open', src: null, herSrc: null, won: false });
    return { ev: [] };
  }

  // ---------- one player action (docs/trace-format.md `x`), undo included ----------
  function act(e, x) {
    const [k, p, q] = x;
    if (k === 'u') return undo(e);
    pushUndo(e);
    let r;
    if (k === 'a' || k === 'm') { r = turn(e, p); if (k === 'a') r.ev.push(...rest(e).ev); }
    else if (k === 's') r = step(e, p, q);
    else if (k === 'w') r = walk(e, { c: p, r: q });
    else if (k === 'f') r = flip(e);
    else if (k === 'c') r = crease(e);
    else if (k === 'r') r = restart(e);
    else throw new Error('unknown action ' + JSON.stringify(x));
    if (r.no && k !== 'a' && k !== 'm' && !r.ev.length) e.undo.pop();   // refused before anything moved
    return r;
  }

  const api = { SUB, create, shade, onFlap, mapCol, turn, rest, steps, way, route, step, stepTo, follow, walk, flip, creaseBlock, crease, pushUndo, undo, restart, act };
  if (typeof module !== 'undefined') module.exports = api; else root.FoldEngine = api;
})(this);
