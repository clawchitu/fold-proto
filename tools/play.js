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
const E = require('./engine.js');   // the state machine: the order things happen in when the hinge turns, a figure steps, a press lands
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
const e = E.create(lv), s = e.s;
const TRI = L.trifold(s);
let angle = 180, flapA = 180;                         // physical angles, 180 = flat: the book's crease, and (ch. 12) the third page's own
let rung = 0, hintsUsed = 0, log = [], won = false, turns = 0, steps = 0;
const fold = () => e.angle;                           // logic.js angle: 0 flat … 180 closed (face 2: the flap's crease)
const sync = () => { angle = s.face === 2 ? 180 : 180 - e.angle; flapA = s.face === 2 ? 180 - e.angle : s.face === 3 ? 0 : 180; won = e.won; };
// ch. 12: a visible column ↔ the map column behind it (1-based for print), and the map column a player names → visible
const mapCol = (c, r) => E.mapCol(s, c, r);
const visOf = (c) => (!TRI ? c : s.face === 2 ? c - L.N : s.face === 3 && c >= 2 * L.N ? 4 * L.N - 1 - c : c);
const pageOf = (c, r) => { const m = mapCol(c, r); return m < L.N ? 'left page' : m < 2 * L.N ? (s.face === 1 ? 'third page' : 'right page') : 'third page'; };
const mode = () => e.mode;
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
  rows.push('legend: @ you  . paper  - gap  y paper GOAT (each time the lifted page passes upright it climbs one square AWAY from the crease, onto plain paper only; standing it blocks the way and casts a shadow like a stone; in the closed book it lies flat: it crushes nobody and its square counts as a gap)  ░ shadow over a gap (walkable while it lasts; it carries you when the hinge moves)  ▒ shadow over paper (a shadow over paper is just paper: it does not carry you)  x stone  r LOOSE stone (rolls one square towards the crease each time the lifted page passes upright; into a gap it drops and fills it; onto ICE it does not stop — it slides along the ice to the first square that is not ice: paper stops it, a gap it fills, water it sinks in — paper for good; blocked on the ice, or at the crease, it breaks through the last ice square and sinks there)  k key  D locked door  o open door  i ink  p tab  g glue  ~ ICE (paper while frozen; when the hinge comes to REST leaning, every ice square on the lit page that no shadow covers melts)  u WATER (a gap; ' + (s.thaw ? 'SPRING — chapter 16: it NEVER freezes back; a stack over water is a hole when the book is closed' : 'it freezes back when the book lies flat or closes') + ')  m MIRROR (a stone; a shadow that lands on it is bent DOWN its column to the first block or the page edge — a bent shadow is there while the mirror is hit and gone when the lean misses it)  s WAX (paper; the first press seals it to the square facing it)  w SEALED wax (one square with its mate across the crease: step across while open; never pressed again; meet her there = you on the wax, she on its mate; both stepping in at once = the step is refused, nobody moves)  G the letter' + (s.reply ? '  & HER (she walks: every step you take, she takes the mirror step on her own page — closed, the same stack step; where her square ahead is not ground she WAITS. Win = reach her: closed, the same stack; open, the same square. G is only where she started)' : ''));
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
// What a death says; sayDeath adds where everybody is now.
const WHY = { off: 'The book closed with the third page lying open: it swung out past the left page onto the table, and you went with it — off the book.', glue: 'You stood on glue: closing pulled the stone opposite onto your square.', stone: 'A stone on the closing page came down on you.', fell: 'The shadow slid away and you fell.', melt: 'The ice under your feet melted: you fell into the river.',
  herGlue: 'SHE stood on glue: closing pulled the stone opposite onto her square.', herStone: 'A stone on the closing page came down on HER.', herOff: 'The book closed with the third page lying open: it swung out past the left page onto the table, with HER on it — off the book.', herFell: 'The shadow under HER slid away and she fell.', herMelt: 'The ice under HER melted: she fell into the river.' };
function sayDeath(cause) {
  if (s.relay) return say(WHY[cause] + (s.phase ? ' Back to the start of the MORNING: the sheet as he left it.' : ' Back to the start of the NIGHT: the sheet as drawn.'));
  if (TRI) say(WHY[cause] + ' Back to the start: the letter laid out flat again as the level began.');
  else say(WHY[cause] + ` Back to the start (col ${s.start.c + 1}, row ${s.start.r + 1}${s.her ? `; she is back at G, col ${herHome().c + 1}, row ${herHome().r + 1}` : ''}; the book stays as it is${s.face ? ', third page still turned towards the left page' : ''}).`);
}
// vol. 6: he was at the door → she starts from S on this sheet
const sayDawn = (ev) => ev.some((x) => x.type === 'dawn') && (say(`he is at the door. THE DAY BREAKS: she stands at home (col ${s.start.c + 1}, row ${s.start.r + 1}) on the sheet exactly as he left it, the book at ${angle}°; the lamp is on the ${s.lamp === 'L' ? 'LEFT' : 'RIGHT'} bank now. She has to reach the door too.`), true);
const PRESS = {
  door: () => 'the key opened the door', ink: () => 'the ink printed onto the facing page', glue: () => 'the glue pulled a stone across',
  bleed: (x) => 'the wet ink bled one ring outward (' + x.cells.length + ' squares)',
  crack: (x) => 'the stones came down on the ice: ' + x.cells.map((c) => `col ${c.c + 1}, row ${c.r + 1}`).join(', ') + ' CRUSHED — a gap for good',
  freeze: (x) => 'closed, the water froze back (' + x.cells.length + ' squares)',
  seal: (x) => `the WAX at col ${x.cells[0].c + 1}, row ${x.cells[0].r + 1} SEALED onto col ${x.cells[1].c + 1}, row ${x.cells[1].r + 1}: those two squares are one now (step across the crease between them while the book is open; that stack is never pressed again; a stone in it casts no shadow). Meet her there: you on the wax, she on its mate`,
  crane: (x) => (x.held ? `the crane at col ${x.cells[0].c + 1}, row ${x.cells[0].r + 1} stays: you stand where it would land` : x.inked ? `the crane at col ${x.cells[0].c + 1}, row ${x.cells[0].r + 1} faced wet ink: it is soaked and will not fly again` : x.glued ? `the crane at col ${x.cells[0].c + 1}, row ${x.cells[0].r + 1} flew onto the glue at col ${x.cells[1].c + 1}: stuck there, plain paper now` : `the crane at col ${x.cells[0].c + 1}, row ${x.cells[0].r + 1} flew to col ${x.cells[1].c + 1} on the other page`),
};
const sayRoll = (x) => say(`the lifted page passed upright: the loose stone at col ${x.map[0] + 1}, row ${x.cells[0].r + 1} ${x.slid ? `rolled onto the ice and SLID ${x.slid} square${x.slid > 1 ? 's' : ''} along it` : 'rolled'} to col ${x.map[1] + 1}` + (x.sank === 'water' ? ' and SANK in the water there: that square is paper now, for good (the stone is gone)' : x.sank === 'ice' ? ' where the ice ends against a block: it broke through and SANK — that square is paper now, for good (the stone is gone)' : x.filled ? ' and dropped into the gap there: that square is paper now (the stone is gone)' : ''));
function sayRefused(no) {   // the third page stopped short (engine.js turn): why
  const at = 180 - e.angle, { c, r } = s.char;
  if (no === 'flap:her') say(`the third page will not fold down: it would fold onto HER (map col ${s.her.c + L.N + 1}, row ${s.her.r + 1}; it stops at ${at}°). Move her off first.`);
  else if (no === 'flap:cover') say(`the third page will not fold down: its paper at map col ${L.mirror(c) + L.N + 1}, row ${r + 1} would lie on you (it stops at ${at}°). Stand under one of its holes, or step off the right page.`);
  else say(`the third page will not fold down: you stand on it right over the stone at map col ${mapCol(L.mirror(c), r) + 1}, row ${r + 1} on the right page (it stops at ${at}°). Step off it first.`);
}
// Turn the hinge in view (physical degrees), let it rest, and tell what happened on the way. The page stops where a death happened.
function setAngle(target, isFlap) {
  target = Math.max(0, Math.min(180, Math.round(target / 5) * 5));
  if (isFlap && target <= 180 - L.FOLD_MIN) target = 0;   // down is all the way down
  const { ev, no } = E.turn(e, 180 - target, { stopOnDeath: true });
  ev.filter((x) => x.type === 'roll').forEach(sayRoll);
  ev.filter((x) => x.type === 'met').forEach((x) => say(`the lifted page passed upright: the paper goat at col ${x.map[0] + 1} and the loose stone at col ${x.map[1] + 1}, row ${x.cells[0].r + 1} hold each other: neither moved`));
  ev.filter((x) => x.type === 'climbHeld').forEach((x) => say(`the lifted page passed upright: the paper goat at col ${x.map[0] + 1}, row ${x.cells[0].r + 1} stayed: you stand on the square above it`));
  ev.filter((x) => x.type === 'climb').forEach((x) => say(`the lifted page passed upright: the paper goat at col ${x.map[0] + 1}, row ${x.cells[0].r + 1} climbed to col ${x.map[1] + 1}`));
  if (no) sayRefused(no);
  const died = ev.find((x) => x.type === 'die'), rides = (type) => ev.filter((x) => x.type === type), slid = rides('slide'), herSlid = rides('herSlide');
  sync();
  if (died) { sayDeath(died.cause); return; }
  if (slid.length) say(`the shadow carried you from col ${slid[0].from.c + 1} to col ${slid[slid.length - 1].to.c + 1}, row ${s.char.r + 1} (you are there now)`);
  if (herSlid.length) say(`the shadow carried HER from col ${herSlid[0].from.c + 1} to col ${herSlid[herSlid.length - 1].to.c + 1}, row ${s.her.r + 1}`);
  const stamps = ev.filter((x) => PRESS[x.type]), carry = ev.find((x) => x.type === 'carry'), herCarry = ev.find((x) => x.type === 'herCarry');
  if (ev.some((x) => x.type === 'press')) say((s.face === 2 ? 'the third page pressed down onto the right page' : 'book closed') + (stamps.length ? ': ' + stamps.map((x) => PRESS[x.type](x)).join(', ') : '') +
      (carry ? ` — it carried you: you are on col ${carry.to.c + 1}, row ${carry.to.r + 1} (the other page) now` : '') + (herCarry ? ` — the crane carried HER to col ${herCarry.to.c + 1}, row ${herCarry.to.r + 1}` : ''));
  else say(s.face === 2 ? `third page at ${flapA}°` : `book at ${angle}°`);
  if (sayDawn(ev) || no) return;
  // vol. 4 ch. 13: the hinge came to rest. Leaning, the lit page's unshadowed ice melts (under your feet: you fall); flat, the water freezes back.
  for (const x of E.rest(e).ev) {
    if (x.type === 'melt') say(`at rest at ${angle}°: the ice at ${x.cells.map((c) => `col ${c.c + 1}, row ${c.r + 1}`).join(', ')} melted (no shadow covered it)`);
    else if (x.type === 'froze') say(`laid flat: the river froze back (${x.cells.length} squares of water are ice again)`);
    else if (x.type === 'die') { sync(); sayDeath(x.cause); return; }
  }
  if (e.angle === 0 && s.face !== 2 && s.thaw && s.grid.some((row) => row.includes('u'))) say('laid flat: spring — the water stays water');
  if (!won && s.face === 2 && (flapA === 180 || flapA === 0)) {   // the flap reached flat or folded: back to the book's view
    const back = E.crease(e);
    if (back.no) { say('the third page will not lie there: ' + back.no); return; }
    sync();
    say(flapA === 0 ? 'the third page lies folded on the right page now: the right leaf has two layers (holes in the third page show the right page)' : 'the third page lies flat again beside the right page');
  }
}
for (const act of actions) {
  if (won) break;
  const [verb, arg] = act.trim().split(/\s+/);
  if (verb === 'fold') { if (TRI && s.face === 2) { say('The third page is half-way up: lay it flat or fold it all the way onto the right page before you move the book.'); continue; } E.pushUndo(e); turns++; setAngle(+arg); }
  else if (verb === 'flap') {
    if (!TRI) { say('This letter has no third page on a crease of its own.'); continue; }
    if (s.face !== 2 && angle !== 180) { say('Open the book flat first: only one crease moves at a time.'); continue; }
    if (s.face !== 2) { const from = s.face === 3 ? 0 : 180; if (+arg === from) { say('the third page is already there'); continue; } E.crease(e); sync(); }
    E.pushUndo(e); turns++; setAngle(+arg, true);
  }
  else if (verb === 'flip') {
    const why = L.flipBlock(s, fold());
    if (why) say({ open: 'Close the book first, then turn it over.', leaf: 'You are standing on the leaf you would turn.', single: 'This letter has only two pages.' }[why]);
    else {
      E.pushUndo(e); turns++;
      const over = !s.face, { ev } = E.flip(e), died = ev.find((x) => x.type === 'die'), stamps = ev.filter((x) => PRESS[x.type]);
      const SHORT = { ink: () => 'the ink printed', bleed: PRESS.bleed, door: PRESS.door, glue: PRESS.glue };
      say((over ? 'Turned over: the left page now faces the third page' : 'Turned back: the left page faces the right page again') +
        (stamps.length ? '; ' + stamps.map((x) => (SHORT[x.type] || PRESS[x.type])(x)).join(', ') : ''));
      if (died) say('The page you turned to has a stone over your square. Back to the start, the book turned back as the level began.');
      sync();
    }
  } else if (verb === 'walk' || verb === 'step') {
    let target;
    if (verb === 'walk') { const [c, r] = arg.split(',').map((v) => +v - 1); target = { c: visOf(c), r }; }
    else { const d = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[arg]; const col = (p) => (mode() === 'fold' ? L.proj(p.c) : p.c); const nb = L.neighbours(s, s.char, mode(), shade()); let n = nb.find((n) => col(n) === col(s.char) + d[0] && n.r === s.char.r + d[1]);
      if (!n && mode() !== 'fold' && d[1] === 0 && d[0] === (L.isRight(s.char.c) ? -1 : 1) && L.sealedAt(s, s.char.c, s.char.r)) n = nb.find((p) => p.c === L.mirror(s.char.c) && p.r === s.char.r);   // ch. 19: from a sealed half, the step towards the crease is the step across it
      target = n || { c: col(s.char) + d[0], r: s.char.r + d[1] }; }
    const path = L.findPath(s, target, mode(), shade());
    if (!path) { const b = L.pathBlock(s, target, mode(), shade()) || { why: 'gap' }; const closed = mode() === 'fold'; say(`cannot get to ${closed ? 'stack' : 'col'} ${(closed ? L.proj(target.c) : target.c) + 1}, row ${target.r + 1} (from ${closed ? 'stack' : 'col'} ${(closed ? L.proj(s.char.c) : s.char.c) + 1}, row ${s.char.r + 1}): ${({ goat: 'a paper goat stands in the way', stone: closed ? `a stone on the upper (${s.face ? 'third' : 'right'}) page covers that stack` : 'a stone blocks the way', card: 'a left-page stone lies under the paper of that stack: blocked', door: 'a locked door', gap: closed ? 'neither side of that stack is paper' : 'a gap', edge: 'the edge of the book', crease: 'the crease (pages only join when closed, or on standing tabs)', together: 'the WAX takes one of you at a time — your step and her mirror step would enter the two halves of the sealed pair in the same beat, so neither of you moves (one of you must be in it first; make her wait once)' })[b.why]} at ${closed ? 'stack' : 'col'} ${b.c + 1}, row ${b.r + 1}`); }
    else {
      E.pushUndo(e); const closed = mode() === 'fold', { ev, no } = E.follow(e, path), hers = [];
      for (const x of ev) {   // vol. 5: she answers each step you complete
        if (x.type === 'step') steps++;
        else if (x.type === 'herWait') hers.push(`she WAITS at col ${x.to.c + 1}, row ${x.to.r + 1} (${closed ? 'the stack ahead of her is blocked or off the book' : 'her square ahead is not ground: a stone, a gap, a door, the crease or the page edge'})`);
        else if (x.type === 'her') hers.push(`she stepped to col ${x.to.c + 1}, row ${x.to.r + 1}`);
      }
      sync();
      if (no) hers.push('there you stop: the WAX takes one of you at a time — your next step and her mirror step would enter the two halves of the sealed pair in the same beat');
      if (sayDawn(ev)) continue;
      if (hers.length) say(hers.join('; ')); say(closed ? `arrived at stack ${L.proj(s.char.c) + 1}, row ${s.char.r + 1}, on the ${L.isRight(s.char.c) ? (s.face ? 'THIRD (upper)' : 'RIGHT (upper)') : 'LEFT (under)'} page` : `arrived at col ${(TRI ? mapCol(s.char.c, s.char.r) : s.char.c) + 1}, row ${s.char.r + 1}`); }
  } else if (verb === 'undo') { if (E.undo(e).no) say('nothing to undo'); else { sync(); say('undone'); } }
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
