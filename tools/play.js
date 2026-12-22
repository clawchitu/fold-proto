// Text-mode Letterfold for blind playtests (docs/playtest-ch6.md): replays a list of actions on one level and prints
// only what the game itself shows — the visible board, your position, the hinge angle, which face is turned, shadows,
// the level's line and the 「?」 ladder. No solver output, no third page until you turn to it.
//
//   node tools/play.js <id>                          show the level
//   node tools/play.js <id> "fold 135" "walk 1,3" "flip" "undo" "hint"
//
// Actions: fold <physical angle 0–180, 0 = closed, 180 = flat>  ·  walk <col>,<row> (1-based, as the screen reads)
//          step <left|right|up|down>  ·  flip (turn the closed book over)  ·  undo  ·  hint
//          flap <physical angle 0–180> (ch. 12 trifold: the third page's own crease, 180 = flat, 0 = folded onto the right
//          page; only while the book lies flat). Columns are always the MAP's: 1–4 left | 5–8 right | 9–12 third page.
// Angles: the game folds in 5° steps from the current angle, so standing on a shadow you ride it (or fall) on the way.
'use strict';
const L = require('../logic.js');
const LEVELS = require('../levels.js');
global.window = global; global.localStorage = { getItem: () => null, setItem() {} }; Object.defineProperty(global, "navigator", { value: { language: "en" }, configurable: true });
global.document = { documentElement: { lang: '' }, querySelectorAll: () => [] };
require('../i18n.js');
const I = window.I18N; I.setLang && I.setLang('en');

const [, , id, ...actions] = process.argv;
const draft = (spec) => { const parts = spec.split(':'), map = parts.pop().split(','), lv = { id: 'draft', map }; for (const f of parts) { if (f === 'tri') lv.trifold = true; else if (f === 'thaw') lv.thaw = true; else if (f === 'reply') lv.reply = true; else if (f === 'relay') { lv.relay = true; lv.lamp = ['L', 'R']; } else if (f === 'L' || f === 'LR') lv.lamp = f; } return lv; };   // a draft board: 'row,row' with flag prefixes — 'tri:' (ch. 12 trifold), 'thaw:' (ch. 16 spring), 'L:' / 'LR:' (ch. 8 lamp), e.g. 'thaw:LR:row,row'
const lv = id && id.includes(',') ? draft(id) : LEVELS.find((l) => l.id === id);
if (!lv) { console.log('no level ' + id); process.exit(1); }
let text; try { text = I.level(lv.id); } catch (e) { text = { name: lv.id, line: '', hint: '(this level has no hint text yet)', hint1: null }; }   // a candidate not yet in i18n.js
if (lv.text) text = { ...text, ...lv.text };   // a candidate may carry its draft name / line / hint / hint1 on the level itself
const s = L.create(lv);
const TRI = L.trifold(s);
let flapA = 180;                                      // ch. 12: the second crease, physical (180 = flat, 0 = folded onto the right page)
let angle = 180, rung = 0, hintsUsed = 0, log = [], undo = [], won = false, turns = 0, steps = 0;
const fold = () => 180 - (s.face === 2 ? flapA : angle);   // logic.js angle: 0 flat … 180 closed (face 2: the flap's crease)
// ch. 12: a visible column ↔ the map column behind it (1-based for print), and the map column a player names → visible
const mapCol = (c, r) => (c < 0 ? c + L.N : L.colOf(s, c, r));
const visOf = (c) => (!TRI ? c : s.face === 2 ? c - L.N : s.face === 3 && c >= 2 * L.N ? 4 * L.N - 1 - c : c);
const pageOf = (c, r) => { const m = mapCol(c, r); return m < L.N ? 'left page' : m < 2 * L.N ? (s.face === 1 ? 'third page' : 'right page') : 'third page'; };
const mode = () => L.modeOf(fold());
const shade = () => L.shadows(s, fold());
const say = (m) => log.push(m);
// vol. 5 ch. 17 「应」: she walks (s.her); G on the map is only where she started. herHome() = that G tile (where she restarts).
const herHome = () => { let g = null; s.grid.forEach((row, r) => row.forEach((t, c) => { if (t === 'G') g = { c, r }; })); return g; };
const herAt = (p) => s.her && s.her.c === p.c && s.her.r === p.r;
const herLine = () => (s.her ? `  her: col ${s.her.c + 1}, row ${s.her.r + 1} (${L.isRight(s.her.c) ? 'right page' : 'left page'}${mode() === 'fold' ? `, stack ${L.proj(s.her.c) + 1}` : ''})` : '');

function renderTri() {
  const sh = shade(), rows = [], here = (c, r) => s.char.c === c && s.char.r === r;
  const glyph = (c, r) => { let t = L.at(s, c, r); if (here(c, r)) return '@'; if (t === '-' && sh.has(c + ',' + r)) return '░'; if (L.isFloor(t) && sh.has(c + ',' + r)) return '▒'; return t === 'S' ? '.' : t; };
  const posture = (a) => (L.modeOf(a) === 'fold' ? 'closed' : L.modeOf(a) === 'pop' ? 'standing' : a >= L.SHADE_MIN ? 'leaning' : 'open');
  const you = `you: map col ${mapCol(s.char.c, s.char.r) + 1}, row ${s.char.r + 1} (${pageOf(s.char.c, s.char.r)})`;
  if (s.face === 0) {
    rows.push(`TRIFOLD. book ${angle}° (${posture(180 - angle)}), third page lying FLAT beside the right page (one stiff leaf with it)  ${you}`);
    rows.push('     ' + [1, 2, 3, 4].map((c) => ' ' + c).join('') + ' |' + [5, 6, 7, 8].map((c) => ' ' + c).join('') + ' ‖' + [9, 10, 11, 12].map((c) => (c < 10 ? ' ' : '') + c).join(''));
    for (let r = 0; r < s.h; r++) { let line = `row ${r + 1} `; for (let c = 0; c < 12; c++) line += ' ' + glyph(c, r) + (c === 3 ? ' |' : c === 7 ? ' ‖' : ''); rows.push(line); }
    rows.push('| = the book\'s crease (cols 4|5)  ‖ = the third page\'s own crease (cols 8|9). The book can close only with the third page flat (it swings out past the left page, onto the table) or folded onto the right page.');
  } else if (s.face === 2) {
    rows.push(`TRIFOLD. book lying flat; the THIRD page is being turned on its own crease: ${flapA}° (${posture(180 - flapA)})  ${you}`);
    rows.push('     ' + [5, 6, 7, 8].map((c) => ' ' + c).join('') + ' ‖' + [9, 10, 11, 12].map((c) => (c < 10 ? ' ' : '') + c).join('') + '   (left page lies flat to the side, out of reach)');
    for (let r = 0; r < s.h; r++) { let line = `row ${r + 1} `; for (let c = 0; c < 8; c++) line += ' ' + glyph(c, r) + (c === 3 ? ' ‖' : ''); rows.push(line); }
    rows.push('Now the right page is the flat page and the third page the lifted one: its loose stones roll towards cols 8|9, its stones shade the right page; folded down, third col c meets right col 17 − c (1-based).');
  } else {
    rows.push(`TRIFOLD. third page FOLDED onto the right page; book ${angle}° (${posture(180 - angle)})  ${you}`);
    rows.push('     ' + [1, 2, 3, 4].map((c) => ' ' + c).join('') + ' |' + [5, 6, 7, 8].map((c) => ' ' + c).join('') + '   (the right leaf now has two layers: what you see on top)');
    for (let r = 0; r < s.h; r++) { let line = `row ${r + 1} `; for (let c = 0; c < 8; c++) line += ' ' + glyph(c, r) + (c === 3 ? ' |' : ''); rows.push(line); }
    rows.push('layers of the right leaf (T = the third page\'s square on top: map col 17 − c; R = the right page seen through a HOLE in the third page; X = a stone in either layer):');
    for (let r = 0; r < s.h; r++) { let line = `row ${r + 1} `; for (let c = 4; c < 8; c++) { const m = L.colOf(s, c, r); line += ' ' + (L.isBlock(L.at(s, c, r)) ? 'X' : m >= 8 ? 'T' : 'R') + (m >= 8 ? '' + (m + 1) : '' + (m + 1)).padEnd(3); } rows.push(line); }
  }
  if (mode() === 'fold' && s.face !== 2) {
    rows.push(`closed: the ${s.face === 3 ? 'folded leaf (third page on top, right page through its holes)' : 'right page'} lies ON TOP of the left page. Stacks (walk by STACK column 1–4; cell = upper / left):`);
    for (let r = 0; r < s.h; r++) { let line = `row ${r + 1} `; for (let q = 0; q < L.N; q++) { const top = L.at(s, L.mirror(q), r), under = L.at(s, q, r), on = s.char.r === r && L.proj(s.char.c) === q; const cell = `${top === 'S' ? '.' : top}/${under === 'S' ? '.' : under}`; line += ' ' + (on ? `[${cell}]` : ` ${cell} `) + ' '; } rows.push(line); }
  }
  if (mode() === 'fold' && s.face === 2) rows.push('the third page lies folded on the right page (it presses at this moment).');
  return rows.join('\n');
}
function render() {
  if (TRI) return renderTri();
  const sh = shade(), rows = [];
  if (s.relay) rows.push(s.phase ? '*** NEW YEAR\'S MORNING: SHE walks (@) — the sheet is as he left it ***' : '*** NEW YEAR\'S EVE: HE walks (@). When he reaches the door the level is not over: she sets out from the same start on the sheet exactly as he leaves it (every square, and the book where it stops) ***');
  rows.push(`angle ${angle}° (${mode() === 'fold' ? 'closed' : mode() === 'pop' ? 'standing' : fold() >= L.SHADE_MIN ? 'leaning' : 'open'})  face: ${s.face ? 'THIRD page is turned towards the left page' : 'right page'}  you: col ${s.char.c + 1}, row ${s.char.r + 1} (${L.isRight(s.char.c) ? (s.face ? 'third page' : 'right page') : 'left page'})` + herLine());
  rows.push('     ' + [1, 2, 3, 4].map((c) => ' ' + c).join('') + ' |' + [5, 6, 7, 8].map((c) => ' ' + c).join(''));
  for (let r = 0; r < s.h; r++) {
    let line = `row ${r + 1} `;
    for (let c = 0; c < s.w; c++) {
      let t = L.at(s, c, r);
      if (s.char.c === c && s.char.r === r) t = '@';
      else if (herAt({ c, r })) t = '&';
      else if (t === 'x' && sh.has(c + ',' + r)) t = 'x';   // a stone under a shadow still prints as the stone
      else if (t === '-' && sh.has(c + ',' + r)) t = '░';
      else if (L.isFloor(t) && sh.has(c + ',' + r)) t = '▒';
      else if (t === 'S') t = '.';
      line += ' ' + t + (c === 3 ? ' |' : '');
    }
    rows.push(line);
  }
  rows.push('legend: @ you  . paper  - gap  ░ shadow over a gap (walkable while it lasts; it carries you when the hinge moves)  ▒ shadow over paper (a shadow over paper is just paper: it does not carry you)  x stone  r LOOSE stone (rolls one square towards the crease each time the lifted page passes upright; into a gap it drops and fills it; onto ICE it does not stop — it slides along the ice to the first square that is not ice: paper stops it, a gap it fills, water it sinks in — paper for good; blocked on the ice, or at the crease, it breaks through the last ice square and sinks there)  k key  D locked door  o open door  i ink  p tab  g glue  ~ ICE (paper while frozen; when the hinge comes to REST leaning, every ice square on the lit page that no shadow covers melts)  u WATER (a gap; ' + (s.thaw ? 'SPRING — chapter 16: it NEVER freezes back; a stack over water is a hole when the book is closed' : 'it freezes back when the book lies flat or closes') + ')  m MIRROR (a stone; a shadow that lands on it is bent DOWN its column to the first block or the page edge — a bent shadow is there while the mirror is hit and gone when the lean misses it)  s WAX (paper; the first press seals it to the square facing it)  w SEALED wax (one square with its mate across the crease: step across while open; never pressed again; meet her there = you on the wax, she on its mate; both stepping in at once = the step is refused, nobody moves)  G the letter' + (s.reply ? '  & HER (she walks: every step you take, she takes the mirror step on her own page — closed, the same stack step; where her square ahead is not ground she WAITS. Win = reach her: closed, the same stack; open, the same square. G is only where she started)' : ''));
  if (mode() === 'fold') {
    rows.push(`closed: the ${s.face ? 'third' : 'right'} page lies ON TOP of the left page (the 8-column print above is only the unfolded map). Stacks (walk and step by STACK column 1–4; each cell = upper page / left page):`);
    rows.push('        1       2       3       4');
    for (let r = 0; r < s.h; r++) {
      let line = `row ${r + 1} `;
      for (let q = 0; q < L.N; q++) {
        const top = L.at(s, L.mirror(q), r), under = L.at(s, q, r), here = s.char.r === r && L.proj(s.char.c) === q, hers = s.her && s.her.r === r && L.proj(s.her.c) === q;
        const cell = `${top === 'S' ? '.' : top}/${under === 'S' ? '.' : under}`;
        line += ' ' + (here ? `[${cell}]` : hers ? `{${cell}}` : ` ${cell} `) + ' ';
      }
      rows.push(line);
    }
    rows.push(`you are on the ${L.isRight(s.char.c) ? (s.face ? 'THIRD (upper)' : 'RIGHT (upper)') : 'LEFT (under)'} page of stack ${L.proj(s.char.c) + 1}. Rule: where both are paper you stay on your page; you change page only in a stack where exactly one side is paper. A stack is blocked if either side is a stone or a locked door.` + (s.her ? ' {..} = her stack.' : ''));
  }
  return rows.join('\n');
}
function reach() { const set = new Set(); const q = [s.char]; const key = (p) => p.c + ',' + p.r; set.add(key(s.char)); while (q.length) { const x = q.shift(); for (const n of L.neighbours({ ...s, char: x }, x, mode(), shade())) if (!set.has(key(n))) { set.add(key(n)); q.push(n); } } return set; }
// vol. 6: he is at the door → the day breaks, she starts from S on this sheet. true when the level is over (she is at the door).
function arrive() {
  if (L.dawns(s, mode())) { L.dawn(s, fold()); say(`he is at the door. THE DAY BREAKS: she stands at home (col ${s.start.c + 1}, row ${s.start.r + 1}) on the sheet exactly as he left it, the book at ${angle}°; the lamp is on the ${s.lamp === 'L' ? 'LEFT' : 'RIGHT'} bank now. She has to reach the door too.`); return false; }
  return L.isWin(s, mode());
}
function push() { undo.push({ relay: s.relay && { phase: s.phase, lamp: s.lamp, morning: s.morning }, grid: s.grid.map((r) => r.slice()), char: { ...s.char }, her: s.her && { ...s.her }, angle, flapA, face: s.face }); }
function die(why) {
  if (s.relay) { angle = 180 - L.restart(s); say(why + (s.phase ? ' Back to the start of the MORNING: the sheet as he left it.' : ' Back to the start of the NIGHT: the sheet as drawn.')); return; }
  if (TRI) { say(why + ' Back to the start: the letter laid out flat again as the level began.'); L.restart(s); angle = 180; flapA = 180; return; } say(why + ` Back to the start (col ${s.start.c + 1}, row ${s.start.r + 1}${s.her ? `; she is back at G, col ${herHome().c + 1}, row ${herHome().r + 1}` : ''}; the book stays as it is${s.face ? ', third page still turned towards the left page' : ''}).`); s.char = { ...s.start }; if (s.her) s.her = herHome(); }
function setAngle(target, isFlap) {
  target = Math.max(0, Math.min(180, Math.round(target / 5) * 5));
  let a1 = 180 - target;
  const refuse = () => { const why = L.flapBlock(s); if (!why) { if (s.her && L.flapBlock(s, s.her)) { a1 = L.FOLD_MIN - 5; say(`the third page will not fold down: it would fold onto HER (map col ${s.her.c + L.N + 1}, row ${s.her.r + 1}; it stops at ${180 - a1}°). Move her off first.`); return true; } return false; } a1 = L.FOLD_MIN - 5; say(why === 'cover' ? `the third page will not fold down: its paper at map col ${L.mirror(s.char.c) + L.N + 1}, row ${s.char.r + 1} would lie on you (it stops at ${180 - a1}°). Stand under one of its holes, or step off the right page.` : `the third page will not fold down: you stand on it right over the stone at map col ${mapCol(L.mirror(s.char.c), s.char.r) + 1}, row ${s.char.r + 1} on the right page (it stops at ${180 - a1}°). Step off it first.`); return true; };
  if (isFlap && a1 >= L.FOLD_MIN) refuse();
  if (isFlap && a1 >= L.FOLD_MIN) a1 = 180;
  const a0 = fold(), step = a1 > a0 ? 5 : -5;
  const set = (a) => { if (s.face === 2) flapA = 180 - a; else angle = 180 - a; };
  let src = null, hsrc = null, prevMode = mode(), carriedFrom = null, herFrom = null;
  for (let a = a0 + step; step > 0 ? a <= a1 : a >= a1; a += step) {
    if (L.passes(a - step, a)) { const mc = (c, r) => (TRI ? mapCol(c, r) : c); const pre = L.roll({ ...s, grid: s.grid.map((x) => x.slice()) }).map((e) => [mc(e.cells[0].c, e.cells[0].r), mc(e.cells[1].c, e.cells[1].r)]); L.roll(s).forEach((e, i) => say(`the lifted page passed upright: the loose stone at col ${pre[i][0] + 1}, row ${e.cells[0].r + 1} ${e.slid ? `rolled onto the ice and SLID ${e.slid} square${e.slid > 1 ? 's' : ''} along it` : 'rolled'} to col ${pre[i][1] + 1}` + (e.sank === 'water' ? ' and SANK in the water there: that square is paper now, for good (the stone is gone)' : e.sank === 'ice' ? ' where the ice ends against a block: it broke through and SANK — that square is paper now, for good (the stone is gone)' : e.filled ? ' and dropped into the gap there: that square is paper now (the stone is gone)' : ''))); }
    const onShadow = !L.isFloor(L.at(s, s.char.c, s.char.r));
    if (onShadow) { if (src == null) src = L.shadows(s, a - step).get(s.char.c + ',' + s.char.r) ?? null; } else src = null;
    if (isFlap && a >= L.FOLD_MIN && refuse()) { set(a - step); say(`third page at ${flapA}°`); return; }   // judged again on the rolled board
    const cause = L.crushCause(s, s.char, a);
    const to = L.ride(s, s.char, src, a);
    set(a);
    if (!to) { die(cause === 'off' ? 'The book closed with the third page lying open: it swung out past the left page onto the table, and you went with it — off the book.' : cause === 'glue' ? 'You stood on glue: closing pulled the stone opposite onto your square.' : cause ? 'A stone on the closing page came down on you.' : 'The shadow slid away and you fell.'); return; }
    if (to.c !== s.char.c) { if (!carriedFrom) carriedFrom = { ...s.char }; s.char = to; }
    if (s.her) {   // vol. 5: she rides a shadow too, falls with it, is crushed on glue / under a stone — the level starts again
      if (!L.isFloor(L.at(s, s.her.c, s.her.r))) { if (hsrc == null) hsrc = L.shadows(s, a - step).get(s.her.c + ',' + s.her.r) ?? null; } else hsrc = null;
      const hc = L.crushCause(s, s.her, a), th = L.ride(s, s.her, hsrc, a);
      if (!th) { die(hc === 'glue' ? 'SHE stood on glue: closing pulled the stone opposite onto her square.' : hc ? 'A stone on the closing page came down on HER.' : 'The shadow under HER slid away and she fell.'); return; }
      if (th.c !== s.her.c) { if (!herFrom) herFrom = { ...s.her }; s.her = th; }
    }
  }
  if (carriedFrom) say(`the shadow carried you from col ${carriedFrom.c + 1} to col ${s.char.c + 1}, row ${s.char.r + 1} (you are there now)`);
  if (herFrom) say(`the shadow carried HER from col ${herFrom.c + 1} to col ${s.her.c + 1}, row ${s.her.r + 1}`);
  const before = reach().size;
  if (mode() === 'fold' && prevMode !== 'fold') {
    const ev = L.stamp(s);
    const was = s.char; s.char = L.carried(ev, s.char);   // ch. 10: the crane under you flew to the other page, with you
    const herWas = s.her; if (s.her) s.her = L.carried(ev, s.her);
    const desc = (e) => e.type === 'door' ? 'the key opened the door' : e.type === 'ink' ? 'the ink printed onto the facing page' : e.type === 'glue' ? 'the glue pulled a stone across' : e.type === 'bleed' ? 'the wet ink bled one ring outward (' + e.cells.length + ' squares)'
      : e.type === 'crack' ? 'the stones came down on the ice: ' + e.cells.map((c) => `col ${c.c + 1}, row ${c.r + 1}`).join(', ') + ' CRUSHED — a gap for good' : e.type === 'freeze' ? 'closed, the water froze back (' + e.cells.length + ' squares)'
      : e.type === 'seal' ? `the WAX at col ${e.cells[0].c + 1}, row ${e.cells[0].r + 1} SEALED onto col ${e.cells[1].c + 1}, row ${e.cells[1].r + 1}: those two squares are one now (step across the crease between them while the book is open; that stack is never pressed again; a stone in it casts no shadow). Meet her there: you on the wax, she on its mate`
      : e.held ? `the crane at col ${e.cells[0].c + 1}, row ${e.cells[0].r + 1} stays: you stand where it would land` : e.inked ? `the crane at col ${e.cells[0].c + 1}, row ${e.cells[0].r + 1} faced wet ink: it is soaked and will not fly again` : e.glued ? `the crane at col ${e.cells[0].c + 1}, row ${e.cells[0].r + 1} flew onto the glue at col ${e.cells[1].c + 1}: stuck there, plain paper now` : `the crane at col ${e.cells[0].c + 1}, row ${e.cells[0].r + 1} flew to col ${e.cells[1].c + 1} on the other page`;
    say((s.face === 2 ? 'the third page pressed down onto the right page' : 'book closed') + (ev.length ? ': ' + ev.map(desc).join(', ') : '') +
      (s.char !== was ? ` — it carried you: you are on col ${s.char.c + 1}, row ${s.char.r + 1} (the other page) now` : '') + (s.her && s.her !== herWas ? ` — the crane carried HER to col ${s.her.c + 1}, row ${s.her.r + 1}` : ''));
  } else say(s.face === 2 ? `third page at ${flapA}°` : `book at ${angle}°`);
  // vol. 4 ch. 13: the hinge came to rest. Leaning, the lit page's unshadowed ice melts (under your feet: you fall); flat, the water freezes back.
  if (mode() !== 'fold' && L.lit(fold())) {
    const melted = L.melt(s, fold());
    if (melted.length) say(`at rest at ${s.face === 2 ? flapA : angle}°: the ice at ${melted.map((c) => `col ${c.c + 1}, row ${c.r + 1}`).join(', ')} melted (no shadow covered it)` + (L.litCols(s).length < 2 * L.N ? '' : ''));
    if (L.meltCause(s, s.char)) { die('The ice under your feet melted: you fell into the river.'); return; }
    if (s.her && L.herCause(s, fold()) === 'herMelt') { die('The ice under HER melted: she fell into the river.'); return; }
  } else if (fold() === 0) { const froze = L.freeze(s); if (froze.length) say(`laid flat: the river froze back (${froze.length} squares of water are ice again)`); else if (s.thaw && s.grid.some((row) => row.includes('u'))) say('laid flat: spring — the water stays water'); }
  if (TRI && s.face === 2 && (flapA === 180 || flapA === 0)) {   // the flap reached flat or folded: back to the book's view
    const out = L.flapOut(s, s.char, flapA === 0);
    if (!out) { die('Folded onto a stone under your feet.'); return; }
    const herOut = s.her ? L.flapOut(s, s.her, flapA === 0) : null;   // vol. 5 ch. 20 「寄」: she goes through the flap too (check.js flapOf)
    if (s.her && !herOut) { die('Folded onto a stone under HER feet.'); return; }
    s.char = out; if (herOut) s.her = herOut; s.face = flapA === 0 ? 3 : 0;
    say(flapA === 0 ? 'the third page lies folded on the right page now: the right leaf has two layers (holes in the third page show the right page)' : 'the third page lies flat again beside the right page');
  }
  if (arrive()) won = true;
}
for (const act of actions) {
  if (won) break;
  const [verb, arg] = act.trim().split(/\s+/);
  if (verb === 'fold') { if (TRI && s.face === 2) { say('The third page is half-way up: lay it flat or fold it all the way onto the right page before you move the book.'); continue; } push(); turns++; setAngle(+arg); }
  else if (verb === 'flap') {
    if (!TRI) { say('This letter has no third page on a crease of its own.'); continue; }
    if (s.face !== 2 && angle !== 180) { say('Open the book flat first: only one crease moves at a time.'); continue; }
    if (s.face !== 2) { const from = s.face === 3 ? 0 : 180; if (+arg === from) { say('the third page is already there'); continue; } const herIn = s.her && L.flapIn(s, s.her); s.char = L.flapIn(s, s.char); if (herIn) s.her = herIn; s.face = 2; flapA = from; }   // vol. 5 ch. 20: her square in the flap's view too
    push(); turns++; setAngle(+arg, true);
  }
  else if (verb === 'flip') {
    const why = L.flipBlock(s, fold());
    if (why) say({ open: 'Close the book first, then turn it over.', leaf: 'You are standing on the leaf you would turn.', single: 'This letter has only two pages.' }[why]);
    else {
      push(); turns++;
      const { events, crush } = L.flip(s);
      say((s.face ? 'Turned over: the left page now faces the third page' : 'Turned back: the left page faces the right page again') +
        (events.length ? '; ' + events.map((e) => ({ door: 'the key opened the door', ink: 'the ink printed', glue: 'the glue pulled a stone across', bleed: 'the wet ink bled one ring outward (' + e.cells.length + ' squares)' })[e.type]).join(', ') : ''));
      if (crush) { L.restart(s); say('The page you turned to has a stone over your square. Back to the start, the book turned back as the level began.'); }
      else if (L.isWin(s, mode())) won = true;
    }
  } else if (verb === 'walk' || verb === 'step') {
    let target;
    if (verb === 'walk') { const [c, r] = arg.split(',').map((v) => +v - 1); target = { c: visOf(c), r }; }
    else { const d = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[arg]; const col = (p) => (mode() === 'fold' ? L.proj(p.c) : p.c); const nb = L.neighbours(s, s.char, mode(), shade()); let n = nb.find((n) => col(n) === col(s.char) + d[0] && n.r === s.char.r + d[1]);
      if (!n && mode() !== 'fold' && d[1] === 0 && d[0] === (L.isRight(s.char.c) ? -1 : 1) && L.sealedAt(s, s.char.c, s.char.r)) n = nb.find((p) => p.c === L.mirror(s.char.c) && p.r === s.char.r);   // ch. 19: from a sealed half, the step towards the crease is the step across it
      target = n || { c: col(s.char) + d[0], r: s.char.r + d[1] }; }
    const path = L.findPath(s, target, mode(), shade());
    if (!path) { const b = L.pathBlock(s, target, mode(), shade()) || { why: 'gap' }; const closed = mode() === 'fold'; say(`cannot get to ${closed ? 'stack' : 'col'} ${(closed ? L.proj(target.c) : target.c) + 1}, row ${target.r + 1} (from ${closed ? 'stack' : 'col'} ${(closed ? L.proj(s.char.c) : s.char.c) + 1}, row ${s.char.r + 1}): ${({ stone: closed ? `a stone on the upper (${s.face ? 'third' : 'right'}) page covers that stack` : 'a stone blocks the way', card: 'a left-page stone lies under the paper of that stack: blocked', door: 'a locked door', gap: closed ? 'neither side of that stack is paper' : 'a gap', edge: 'the edge of the book', crease: 'the crease (pages only join when closed, or on standing tabs)', together: 'the WAX takes one of you at a time — your step and her mirror step would enter the two halves of the sealed pair in the same beat, so neither of you moves (one of you must be in it first; make her wait once)' })[b.why]} at ${closed ? 'stack' : 'col'} ${b.c + 1}, row ${b.r + 1}`); }
    else {
      push(); const closed = mode() === 'fold', hers = [];
      for (const p of path) {
        const e = s.her ? L.echo(s, s.char, p, mode(), shade()) : null;   // vol. 5: she answers each step you complete
        s.char = p; steps++;
        if (e) { if (e.waited) hers.push(`she WAITS at col ${s.her.c + 1}, row ${s.her.r + 1} (${closed ? 'the stack ahead of her is blocked or off the book' : 'her square ahead is not ground: a stone, a gap, a door, the crease or the page edge'})`); else { s.her = { c: e.c, r: e.r }; hers.push(`she stepped to col ${e.c + 1}, row ${e.r + 1}`); } }
        if (s.relay && L.dawns(s, mode())) { say('arrived at the door'); arrive(); break; }
        if (arrive()) { won = true; break; }
      }
      if (hers.length) say(hers.join('; ')); if (s.char.c === s.start.c && s.char.r === s.start.r && s.relay && s.phase && log[log.length - 1].startsWith('he is at the door')) continue; say(closed ? `arrived at stack ${L.proj(s.char.c) + 1}, row ${s.char.r + 1}, on the ${L.isRight(s.char.c) ? (s.face ? 'THIRD (upper)' : 'RIGHT (upper)') : 'LEFT (under)'} page` : `arrived at col ${(TRI ? mapCol(s.char.c, s.char.r) : s.char.c) + 1}, row ${s.char.r + 1}`); }
  } else if (verb === 'undo') { const u = undo.pop(); if (!u) say('nothing to undo'); else { if (u.relay) Object.assign(s, u.relay); s.grid = u.grid; s.char = u.char; s.her = u.her; angle = u.angle; flapA = u.flapA; s.face = u.face; say('undone'); } }
  else if (verb === 'solvable') {   // design check (not a game action): can the level still be won from here? (docs/design-ch12.md: the obvious route must die)
    const C = require('./check.js'), lvNow = { ...lv, map: s.grid.map((row) => row.join('')) }, B = C.grids(lvNow);
    const r = C.solve(lvNow, C.ANGLES, { c: s.char.c, r: s.char.r, a: fold(), face: s.face, g: 0 }, { B });
    say(r ? `[solver] still winnable from here: ${r.cost} more hinge moves (${r.steps.join(' → ')})` : '[solver] DEAD END: no way to win from here (undo / restart)');
  }
  else if (verb === 'hint') { hintsUsed++; say('? ' + (text.hint1 && rung++ === 0 ? text.hint1 : text.hint)); }
  else say('unknown action: ' + act);
}
console.log(`LEVEL ${lv.id} — ${text.name}\n「${text.line}」\n`);
console.log(render());
console.log('\n' + (log.length ? log.map((m, i) => `${i + 1}. ${m}`).join('\n') : '(no actions yet)'));
console.log(won ? `\n*** SOLVED *** hinge/turn moves ${turns}, steps ${steps}, hints used ${hintsUsed}` : `\nnot solved yet · hinge/turn moves ${turns}, steps ${steps}, hints used ${hintsUsed}`);
