// Unit tests for logic.js rules that the solver does not exercise directly: node tools/test.js (also run by check.js).
const assert = require('assert');
const L = require('../logic.js');
const mk = (map) => L.create({ map });

// Glue crush: standing on glue while the book closes pulls the stone opposite onto you (a rule, with a reason).
{
  const s = mk(['x--S...g']);   // stone at c0, glue at c7 faces it
  assert.strictEqual(L.crushCause(s, { c: 7, r: 0 }, 180), 'glue');
  assert.strictEqual(L.crushCause(s, { c: 7, r: 0 }, 120), null, 'not closed yet: safe');
  assert.strictEqual(L.crushCause(s, { c: 6, r: 0 }, 180), null, 'beside the glue: safe');
  const t = mk(['.S-----x']);   // right-page stone at c7 lands on c0
  assert.strictEqual(L.crushCause(t, { c: 0, r: 0 }, 180), 'stone');
  assert.strictEqual(L.crushCause(t, { c: 1, r: 0 }, 180), null);
}
// Step reasons: edge, crease, stone, door, gap; folded: card on a stone.
{
  const s = mk(['S.xD.D..', '...-....']);
  const at = (c, r) => ({ c, r });
  assert.strictEqual(L.stepBlock(s, at(0, 0), -1, 0, 'open').why, 'edge');
  assert.strictEqual(L.stepBlock(s, at(1, 0), 1, 0, 'open').why, 'stone');
  assert.strictEqual(L.stepBlock(s, at(2, 1), 1, 0, 'open').why, 'gap');
  assert.strictEqual(L.stepBlock(s, at(3, 1), 1, 0, 'open').why, 'crease');
  assert.strictEqual(L.stepBlock(s, at(4, 0), 1, 0, 'open').why, 'door');
  assert.strictEqual(L.stepBlock(s, at(0, 1), 1, 0, 'open'), null);
  // folded, stack 2 = left c2 under right c5: a stone under a gap blocks as a stone, under paper as a card
  const f = mk(['S.x..-..']), g = mk(['S.x.....']);
  assert.strictEqual(L.stepBlock(f, at(1, 0), 1, 0, 'fold').why, 'stone');
  assert.strictEqual(L.stepBlock(g, at(1, 0), 1, 0, 'fold').why, 'card');
}
// Path reasons: the target itself, else the nearest blocker on the edge of what you can reach.
{
  const s = mk(['S.x.....']);
  assert.strictEqual(L.pathBlock(s, { c: 1, r: 0 }, 'open'), null);
  assert.deepStrictEqual(L.pathBlock(s, { c: 2, r: 0 }, 'open'), { why: 'stone', c: 2, r: 0 });
  assert.deepStrictEqual(L.pathBlock(s, { c: 3, r: 0 }, 'open'), { why: 'stone', c: 2, r: 0 });
  const t = mk(['S..-....']);
  assert.strictEqual(L.pathBlock(t, { c: 6, r: 0 }, 'open').why, 'gap');
  const u = mk(['S...G...']);
  assert.strictEqual(L.pathBlock(u, { c: 4, r: 0 }, 'open').why, 'crease');
}
// Turning the page (vol. 2 ch. 6): a 12-column row is left | right | third page; the third page is the back of the right
// leaf and faces the left page once the closed book is turned over (face = 1).
{
  const s = mk(['.S.-..x-' + '---x',      // row 0: right page has a stone at c6; third page has one at its c3 (grid c11)
                '.g.-....' + '..x.',      // row 1: glue on the left at c1 faces paper on the right, a stone on the third page (its index 2)
                '..k-....' + '.D..']);    // row 2: a key on the left at c2 faces paper on the right, a door on the third page (index 1)
  assert.strictEqual(s.pages, 3); assert.strictEqual(s.face, 0); assert.strictEqual(s.w, 8, 'only two pages are visible');
  assert.strictEqual(L.at(s, 6, 0), 'x'); assert.strictEqual(L.at(s, 5, 0), '.');
  assert.strictEqual(L.flipBlock(s, 180), null, 'closed, standing on the left page: may turn');
  assert.strictEqual(L.flipBlock(s, 120), 'open');
  assert.strictEqual(L.flipBlock({ ...s, char: { c: 5, r: 0 } }, 180), 'leaf', 'standing on the right leaf: cannot turn it');
  assert.strictEqual(L.flipBlock(mk(['S......x']), 180), 'single', 'a two-page book has nothing to turn to');
  // shadows at face 0 come from the right page, at face 1 from the third page
  assert.deepStrictEqual([...L.shadows(s, 140).keys()], ['2,0'], 'right-page stone at c6 shades column 2 at 140');
  const f = L.flip(s);
  assert.strictEqual(s.face, 1);
  assert.strictEqual(L.at(s, 7, 0), 'x', 'visible column 7 now reads the third page'); assert.strictEqual(L.at(s, 6, 0), '-');
  assert.strictEqual(f.crush, null, 'the third-page stone comes down on column 0, not on the start (1,0)');
  // the press stamped the left page against the third page: glue pulled the stone, the key opened the door
  assert.deepStrictEqual(f.events.map((e) => e.type).sort(), ['door', 'glue']);
  assert.strictEqual(L.at(s, 1, 1), 'x', 'glue at (1,1) took the third-page stone facing it'); assert.strictEqual(L.at(s, 6, 1), '.');
  assert.strictEqual(L.at(s, 5, 2), 'o'); assert.strictEqual(L.at(s, 2, 2), '.');
  assert.strictEqual(s.grid[1][10], '.', 'the stamp wrote through to the third page'); assert.strictEqual(s.grid[0][6], 'x', 'the right page is untouched');
  assert.deepStrictEqual([...L.shadows(s, 140).keys()], ['1,0'], 'third-page stone at c7 shades column 1 at 140');
  // turning onto a stone crushes you, like a close does
  const t = mk(['-S..-...' + '--x-']);
  t.char = { c: 1, r: 0 };
  const tf = L.flip(t);
  assert.strictEqual(tf.crush, 'stone'); assert.deepStrictEqual(tf.events, [], 'a crush presses nothing');
  // ...and the level starts again: face, grids and figure as they began (no crush loop on 6-3)
  L.restart(t);
  assert.strictEqual(t.face, 0); assert.deepStrictEqual(t.char, t.start); assert.strictEqual(t.grid[0].join(''), '-S..-...--x-');
  // the goal may live on the third page: visible only once turned
  const u = mk(['S...-...' + '...G']);
  u.char = { c: 3, r: 0 };
  assert.strictEqual(L.isWin(u, 'fold'), false);
  L.flip(u);
  assert.strictEqual(L.isWin(u, 'fold'), false, 'stacked over column 0 of the facing page, not column 3');
  u.char = { c: 0, r: 0 };
  assert.strictEqual(L.isWin(u, 'fold'), true, 'closed and turned, the goal is in the stack');
  assert.strictEqual(L.flipBlock(u, 180), null, 'turning back is allowed too');
  L.flip(u); assert.strictEqual(u.face, 0); assert.strictEqual(L.isWin(u, 'fold'), false);
}
// 6-3: the start lies under the third page's stone. A turn that crushes her must not leave the third page facing,
// or the next opening crushes her again at the start (the crush loop).
{
  const lv = require('../levels.js').find((l) => l.id === 'twoFaces');
  const s = L.create(lv);
  s.char = { ...s.start };
  const f = L.flip(s);
  assert.strictEqual(f.crush, 'stone', '6-3: turning while standing on the start brings the third-page stone down');
  L.restart(s);
  assert.strictEqual(s.face, 0, 'back to the right page facing');
  assert.deepStrictEqual(s.char, s.start);
  assert.strictEqual(L.crushed(s, s.char, 180), false, 'closed at the start, nothing comes down: no loop');
  assert.deepStrictEqual(s.grid.map((r) => r.join('')), lv.map);
}
console.log('logic tests passed');
// Wet ink (vol. 2 ch. 7 「墨晕」): a press first bleeds every wet square one ring into gaps and glue on its own page,
// then prints the (grown) blot onto the gaps facing it. Dry ink does not bleed. Each press grows it again.
{
  const s = mk(['-S-----.',
                '-I--g---',    // wet at (1,1): the ring reaches (0,1) and (2,1); (1,0) is the start, (1,2) a stone
                '-x--.---',
                'i-------']);  // dry ink at (0,3): prints, never bleeds
  const ev = L.stamp(s);
  assert.deepStrictEqual(s.grid.map((r) => r.join('')), ['-S-----.', 'III-gIII', '-x--.---', 'i------i'],
    'ring 1 on the left (0,1) (2,1); the grown blot prints onto the facing gaps (7,1) (6,1) (5,1); the start is floor and prints nothing; the glue (4,1) faces a gap and stays');
  assert.ok(ev.some((e) => e.type === 'bleed' && e.cells.length === 2), 'bleed event with the two new squares');
  assert.ok(ev.some((e) => e.type === 'ink' && e.wet), 'wet prints are ink events flagged wet');
  assert.ok(ev.some((e) => e.type === 'ink' && !e.wet), 'the dry ink printed too');
  assert.ok(L.isFloor('I'));
}
{
  // the printed copy is wet: at the second press both pages grow; glue beside wet ink is spoiled BEFORE it can pull
  const s = mk(['--I-...x',
                '---g-x..']);
  L.stamp(s);
  assert.deepStrictEqual(s.grid.map((r) => r.join('')), ['-III...x', '--Ig-x..'], 'press 1: ring (1,0) (3,0) (2,1); the facing squares are paper or stone: nothing prints');
  const ev = L.stamp(s);
  assert.deepStrictEqual(s.grid.map((r) => r.join('')), ['IIII...x', '-IIIIx..'], 'press 2: the ring covers the glue (3,1) before the pair loop, so the stone (5,1)... no: the glue faced (4,1), a gap; now (3,1) is wet ink and prints onto (4,1)');
  assert.ok(!ev.some((e) => e.type === 'glue'), 'spoiled glue pulls nothing');
  assert.ok(ev.some((e) => e.type === 'bleed' && e.cells.some((c) => c.was === 'g')), 'the bleed records the glue it covered');
  L.stamp(s);
  assert.deepStrictEqual(s.grid.map((r) => r.join('')), ['IIII...x', 'IIIIIx..'], 'press 3: the last gap (0,1) fills; the wet print at (4,1) has only paper and stone around it');
  const before = s.grid.map((r) => r.join(''));
  L.stamp(s);
  assert.deepStrictEqual(s.grid.map((r) => r.join('')), before, 'saturated ink is idempotent');
}
console.log('wet ink tests passed');
// Loose stones (vol. 3 ch. 9 「滚」): roll() moves every loose stone on the lifted (facing) page one cell towards the crease.
{
  const s = mk(['S---.-rr',     // a train: the stone nearest the crease rolls first, so both move
                '----..rx',     // a fixed stone behind a loose one: only the loose one rolls
                '-----r--',     // into a gap: it drops and fills it
                '----r---',     // beside the crease: nowhere lower
                'r---.G.r']);   // left-page loose stones never roll; her square stops a stone
  const ev = L.roll(s);
  assert.deepStrictEqual(s.grid.map((r) => r.join('')), ['S---..r.', '----.r.x', '----..--', '----r---', 'r---.Gr.'],
    'row 0: the front stone drops into the gap, the one behind rolls onto its square; row 1: the loose stone rolls, the fixed one stays; row 2: the gap is paper, the stone gone; row 3: no move; row 4: the left-page stone stays, the right one rolls up to her square');
  assert.strictEqual(ev.length, 5);
  assert.ok(ev.some((e) => e.filled && e.cells[1].c === 4 && e.cells[1].r === 2), 'the drop into the gap is flagged');
  assert.strictEqual(L.roll(s).length, 2, 'a second pass: row 0 and row 1 roll once more; the rest is settled');
  assert.deepStrictEqual(s.grid[0].join(''), 'S---.r..');
}
{
  // the figure holds a stone by standing crease-side of it; a stone's roll is judged against the figure's cell
  const s = mk(['----.Sr-']);
  assert.deepStrictEqual(L.roll(s), [], 'held: she stands in front of it');
  s.char = { c: 4, r: 0 };
  assert.strictEqual(L.roll(s).length, 0, 'she stepped aside, but the start square is her home: it stops a stone too');
}
{
  const t = mk(['---S..r-']);
  L.roll(t); assert.strictEqual(t.grid[0].join(''), '---S.r.-');
  L.roll(t); assert.strictEqual(t.grid[0].join(''), '---Sr..-', 'rolled to the crease-side column');
  L.roll(t); assert.strictEqual(t.grid[0].join(''), '---Sr..-', 'and stays there');
  assert.strictEqual(L.passes(85, 90), true); assert.strictEqual(L.passes(90, 95), false); assert.strictEqual(L.passes(90, 85), true); assert.strictEqual(L.passes(0, 180), true);
  // a loose stone blocks, shades and crushes like a stone; glue holds it as a fixed stone
  const u = mk(['.S..-..r', 'g---..-r']);
  assert.strictEqual(L.cellBlock(u, 7, 0, 'open'), 'stone');
  assert.deepStrictEqual([...L.shadows(u, 140).keys()].sort(), ['1,0', '1,1']);
  assert.strictEqual(L.crushCause(u, { c: 0, r: 0 }, 180), 'stone');
  L.stamp(u);
  assert.strictEqual(u.grid[1].join(''), 'x---..-.', 'the glue took the loose stone and holds it: a fixed stone now');
  // after the turn, the third page's loose stones roll and the right page's do not
  const v = mk(['S---.-r-' + '-.r-']);
  v.face = 1;
  L.roll(v);
  assert.strictEqual(v.grid[0].join(''), 'S---.-r-' + '-r.-', 'the facing (third) page rolled; the right page, on the back of the leaf, did not');
}
console.log('loose stone tests passed');

// Paper crane (vol. 3 ch. 10 「鹤」): at every press each crane flies to its mirror cell and carries whoever stands on it.
{
  const s = mk(['S.h--...',     // row 0: the crane at (2,0) faces a gap (5,0): it lands there (the gap is its floor), (2,0) is paper
                '....h.x.',     // row 1: the crane at (4,1) faces paper (3,1): it flies across
                'h......x',     // row 2: the crane faces a stone: it cannot fly
                '.I....h.',     // row 3: the crane faces wet ink: soaked — it stays, as wet ink, and will not fly again
                '........',     // row 4: paper stops the bleed (wet ink bleeds into glue BEFORE the cranes fly: a glue beside wet ink would soak the crane facing it)
                '.g....h.']);   // row 5: the crane faces glue: stuck — it carries over one last time, both squares plain paper
  s.char = { c: 2, r: 0 };
  const ev = L.stamp(s);
  assert.strictEqual(s.grid.map((r) => r.join('')).join('/'), 'S..--h../...h..x./h......x/.I....I./......../........');
  assert.strictEqual(ev.filter((e) => e.type === 'crane').length, 4, 'four cranes did something; the one facing the stone did not');
  assert.deepStrictEqual(L.carried(ev, { c: 2, r: 0 }), { c: 5, r: 0 }, 'standing on the crane you fly with it to the other page');
  assert.deepStrictEqual(L.carried(ev, { c: 6, r: 5 }), { c: 1, r: 5 }, 'the glued crane carries you one last time');
  assert.deepStrictEqual(L.carried(ev, { c: 6, r: 3 }), { c: 6, r: 3 }, 'the soaked crane carries no one');
  assert.deepStrictEqual(L.carried(ev, { c: 0, r: 2 }), { c: 0, r: 2 }, 'a crane facing a stone carries no one');
  // order within a press: the roll of the sweep comes first (a loose stone that rolled into the landing stops the crane);
  // glue comes before the flight (glue that takes the stone off the landing frees the crane)
  const t = mk(['..h.-.r.', 'g.h.x...']);
  L.roll(t); L.stamp(t);
  assert.strictEqual(t.grid[0].join(''), '..h.-r..', 'row 0: the stone rolled onto the landing first — the crane stays');
  assert.strictEqual(t.grid[1].join(''), 'g...xh..', 'row 1: NOTE (design-vol3 §1.2 says glue can free a landing — it cannot: the glue that would pull the stone off the landing m stands at mirror(m) = the crane\'s own square). The only glue–crane interaction is landing ON glue: stuck');
  // a crane stops a loose stone like any non-paper square
  const u = mk(['....hr..']);
  L.roll(u); assert.strictEqual(u.grid[0].join(''), '....hr..', 'a loose stone does not roll onto a crane');
  // the turn is a press: a crane on the left page flies to the THIRD page's mirror cell, with you; a crane on the right page, now on the back of the leaf, does not fly
  const v = L.create({ map: ['S.h...h..-..'] });
  v.char = { c: 2, r: 0 };
  const { crush } = L.flip(v);
  assert.strictEqual(crush, null);
  assert.strictEqual(v.grid[0].join(''), 'S.....h..h..', 'the left crane landed in the third page\'s gap; the right page\'s crane stayed');
  assert.deepStrictEqual(v.char, { c: 5, r: 0 }, 'carried to the third page (visible column 6)');
}

// vol. 3 ch. 11 「来回」 (docs/design-ch11.md): a lean that comes back is two passes and no press. Every loose stone rolls twice;
// the glue facing the stone's first stop never fires, because nothing was pressed. The same two passes bought with a close
// (close from flat, open again) press in between: the glue takes the stone at its first stop and the gap is never filled.
{
  const L = require('../logic.js');
  const mk = (map) => L.create({ map });
  const fro = mk(['..g.-.rS', '-x--G--.']);
  const sweep = (s, a0, a1) => { const ev = []; const step = a1 > a0 ? 5 : -5; for (let a = a0 + step; step > 0 ? a <= a1 : a >= a1; a += step) if (L.passes(a - step, a)) ev.push(...L.roll(s)); return ev; };
  assert.strictEqual(sweep(fro, 0, 130).length, 1, 'lean: one pass, the stone rolls once');
  assert.strictEqual(sweep(fro, 130, 0).length, 1, 'back flat: a second pass, it rolls again');
  assert.strictEqual(fro.grid[0].join(''), '..g....S', 'the stone dropped into the gap: paper now, the glue untouched');
  const press = mk(['..g.-.rS', '-x--G--.']);
  sweep(press, 0, 180); L.stamp(press); sweep(press, 180, 0);
  assert.strictEqual(press.grid[0].join(''), '..x.-..S', 'close + open: the same two passes, but the press between them let the glue take the stone at its first stop');
  assert.strictEqual(sweep(mk(['....-.rS']), 0, 90).length + sweep(mk(['....-.rS']), 0, 85).length, 1, 'standing (90°) is a pass; 85° is not');
}
console.log('to-and-fro tests passed');

// Trifold (vol. 3 ch. 12 「三折」, docs/design-ch12.md §1): the views of the two-crease book.
{
  const C = require('./check.js');
  const s = L.create({ trifold: true, map: ['S..r.--.-G-x'] });
  assert.strictEqual(s.w, 12); assert.strictEqual(L.flipBlock(s, 180), 'single', 'a trifold cannot be turned over');
  assert.strictEqual(L.at(s, 9, 0), 'G', 'face 0 shows all three pages');
  s.face = 2; assert.strictEqual(L.at(s, 0, 0), '.', 'face 2: visible 0 is the right page'); assert.strictEqual(L.at(s, 5, 0), 'G');
  s.face = 3;
  assert.strictEqual(L.at(s, 6, 0), 'G', 'face 3: third-page column 9 lies over right-page column 6');
  assert.strictEqual(L.at(s, 7, 0), '.', 'through the hole at third-page column 8 you see right-page column 7');
  assert.strictEqual(L.at(s, 5, 0), '-', 'a gap over a gap is a gap');
  assert.strictEqual(L.at(s, 4, 0), 'x', 'a stone in either layer is a stone');
  // two mirrors bring a column home: left column 1 meets third-page column 9 when the folded book closes
  assert.strictEqual(L.at(s, L.mirror(1), 0), 'G');
  // the flap view is an ordinary book: crossing the second crease while flat is refused; standing on it when the book closes is off the book
  const f = L.create({ trifold: true, map: ['S.......G...'] });
  assert.strictEqual(L.stepBlock(f, { c: 7, r: 0 }, 1, 0, 'open').why, 'crease');
  assert.strictEqual(L.crushCause(f, { c: 9, r: 0 }, 180), 'off');
  // solver: the letter on the third page, home column 1 — fold the flap, close the book, walk the stack
  const r = C.solve({ trifold: true, map: ['S---.--.-G--'] });
  assert.ok(r && r.cost === 2 && r.steps.some((x) => x.startsWith('flap180')), 'flap, then close');
  assert.ok(!C.solve({ trifold: true, map: ['S---.--.-G--'] }, C.ANGLES, null, { noFlap: true }), 'needs the second crease');
  // with the flap folded and the book lifted, a third-page loose stone rolls AWAY from its own crease (column 9 → 10)
  const g = L.create({ trifold: true, map: ['S.......-r..'] }); g.face = 3;
  const ev = L.roll(g); assert.strictEqual(ev.length, 1); assert.strictEqual(g.grid[0][10], 'r'); assert.strictEqual(g.grid[0][9], '.');
  // lead's call (10/29): folding the flap while you stand on it over a right-page stone is REFUSED (flapBlock), not a death
  const q = L.create({ trifold: true, map: ['S......x.G..'] }); q.face = 2; q.char = { c: 4, r: 0 };   // third-page col 8 over right col 7
  assert.strictEqual(L.flapBlock(q), 'stone'); q.char = { c: 5, r: 0 }; assert.strictEqual(L.flapBlock(q), null);
  assert.ok(C.solve({ trifold: true, map: ['S..-...x.G..', '......-.....'] }), 'the refused fold is not a kill: the solver steps off first');
  // creative review (10/29): the third page never folds down ONTO you — under its paper the fold is refused ('cover'); under a hole
  // you stay on the right page, seen through it; a crane under a hole flies up into it with you (the only one-press way up)
  const u = L.create({ trifold: true, map: ['S.....h.G-..', '......-.-..x'] }); u.face = 2; u.char = { c: 3, r: 0 };   // right col 7 under third col 8 ('G': paper)
  assert.strictEqual(L.flapBlock(u), 'cover'); u.char = { c: 2, r: 0 }; assert.strictEqual(L.flapBlock(u), null, 'right col 6 under the hole at third col 9');
  u.char = { c: 0, r: 1 }; assert.strictEqual(L.flapBlock(u), null, 'under a stone the fold is not refused (it crushes, as every press does)');
  assert.strictEqual(C.flapOf(C.grids({ trifold: true, map: ['S.....h.G-..', '......-.-..x'] }), { c: 4, r: 1, a: 0, face: 0, g: 0 }, 180), null, 'a third-page stone comes down on you: a death');
  assert.strictEqual(C.flapOf(C.grids({ trifold: true, map: ['S.....h.G-..', '......-.-..x'] }), { c: 7, r: 0, a: 0, face: 0, g: 0 }, 180), undefined, 'under paper: refused');
  const lvUp = { trifold: true, map: ['S.....h.G-..', '......-.-..x'] }, Bup = C.grids(lvUp), up = C.flapOf(Bup, { c: 6, r: 0, a: 0, face: 0, g: 0 }, 180);
  const wUp = { ...L.create(lvUp), grid: Bup.grids[up.g], face: 3 };
  assert.ok(up.face === 3 && L.colOf(wUp, up.c, 0) === 9 && L.at(wUp, up.c, 0) === 'h', 'on a crane under the hole you fly up onto the third page');
  assert.ok(C.flaps(C.grids({ trifold: true, map: ['....S...G...'] }), { c: 4, r: 0, a: 0, face: 0, g: 0 }).every((n) => n && n.face !== 3), 'on the right page under a third page without holes, folding it all the way is never a move (leaning it is)');
}
  // the left page lies aside while the flap turns: a figure there (visible column −1) has no moves — it must not step onto the right page
  const aside = L.create({ trifold: true, map: ['S.......G...'] }); aside.face = 2; aside.char = { c: -1, r: 0 };
  assert.strictEqual(L.neighbours(aside, aside.char, 'open', new Map()).length, 0, 'aside: no step onto the right page across the open crease');
console.log('trifold tests passed');

// vol. 4 ch. 13 「冰」 (docs/design-ch13.md): ice is paper while frozen; the REST in the lamp window melts the lit page's
// unshadowed ice; flat or pressed it freezes back; a stone facing it at the press crushes it for good.
{
  const C = require('./check.js');
  const s = mk(['S~~~.-.x',     // row 0: the stone at (7,0) shades column 1 at fold 130 (physical 50°): that ice stays, the rest melts
                '.~~~....',     // row 1: no stone in the row: every ice square melts
                '-~.-....']);   // row 2
  assert.ok(L.isFloor('~') && !L.isFloor('u') && !L.isBlock('~') && !L.isOpaque('~'), 'ice is floor, lets the light through, blocks nothing');
  assert.deepStrictEqual(L.melt(s, 60), [], 'standing (fold 60) is not the lamp window: nothing melts');
  const ev = L.melt(s, 130);
  assert.strictEqual(s.grid.map((r) => r.join('')).join('/'), 'S~uu.-.x/.uuu..../-u.-....', 'the shaded square (1,0) is still ice; every other ice square on the lit (left) page is water');
  assert.strictEqual(ev.length, 6);
  assert.strictEqual(L.cellBlock(s, 2, 0, 'open'), 'gap', 'water is a gap');
  assert.strictEqual(L.meltCause(s, { c: 2, r: 0 }), 'melt'); assert.strictEqual(L.meltCause(s, { c: 1, r: 0 }), null);
  assert.deepStrictEqual(L.melt(s, 100), [{ c: 1, r: 0 }], 'resting at another angle the shadow has moved: the ice it left melts; water does not freeze between rests');
  assert.strictEqual(L.freeze(s).length, 7, 'laid flat, all of it freezes back');
  assert.strictEqual(s.grid.map((r) => r.join('')).join('/'), 'S~~~.-.x/.~~~..../-~.-....');
  // the player model without shelter: shadows protect nothing
  const n = mk(['S~~~.-.x']); L.melt(n, 130, { noShelter: true }); assert.strictEqual(n.grid[0].join(''), 'Suuu.-.x');
  // lamp L: the LIFTED page is the lit one; the left page's stones shade it. Under the right-bank lamp the right page never melts.
  const l = L.create({ map: ['x...~~~S'], lamp: 'L' }); L.melt(l, 130);   // x at (0,0): shadowColumnL d=4 → e=3 → col 6 shaded
  assert.strictEqual(l.grid[0].join(''), 'x...uu~S', 'left lamp: the lifted page melts except under the left stone\'s shadow');
  const rr = mk(['x...~~~S']); L.melt(rr, 130); assert.strictEqual(rr.grid[0].join(''), 'x...~~~S', 'right lamp: the right page faces away from it — frozen');
  // the press: a stone (fixed or loose) facing ice or water crushes it into a gap for good; then the water freezes
  const p = mk(['~~~.x..r',     // (0,0) faces the loose stone (7,0), (3,0) faces the stone (4,0): no — (3,0) is paper; (0,0) crushed
                'u~.-.-x.',     // (1,1) faces the stone (6,1): crushed; the water at (0,1) faces paper: it freezes back
                '~..-..g.']);   // glue at (6,2) faces (1,2) paper: nothing; ice (0,2) faces (7,2) paper: stays
  const pe = L.stamp(p);
  assert.strictEqual(p.grid.map((r) => r.join('')).join('/'), '-~~.x..r/~-.-.-x./~..-..g.', 'crushed squares are gaps; the other water froze');
  assert.ok(pe.some((e) => e.type === 'crack' && e.cells.length === 2) && pe.some((e) => e.type === 'freeze'), 'crack and freeze events');
  const q = mk(['-~~.x..r']); L.freeze(q); L.melt(q, 130); L.stamp(q); L.stamp(q);
  assert.strictEqual(q.grid[0].join(''), '-~~.x..r', 'a second press crushes nothing new (idempotent); the gap stays a gap');
  // spring (thaw): water never freezes
  const t = L.create({ map: ['S~~~.-.x'], thaw: true }); L.melt(t, 130); assert.strictEqual(L.freeze(t).length, 0); assert.strictEqual(t.grid[0].join(''), 'S~uu.-.x');
  // the solver: the rest melts — standing on unshadowed ice at the rest = the move is a death; under the shadow it stands
  // the gate (2,0) wants a lean; the ice (1,0) before it is under the (7,0) stone's shadow at fold 130 (physical 50°), the ice (3,0)
  // beyond it under the (5,0) stone's; the ice (3,1) has no shadow and is water until the book lies flat again. So the lean must
  // be RESTED ON while standing on sheltered ice, and then laid flat with you still on the river: that is the umbrella.
  const lv1 = { map: ['S~A~.x.x', '---~----', '---G----'] };
  const B = C.grids(lv1), st = { c: 1, r: 0, a: 0, face: 0, g: 0 };
  assert.strictEqual(C.move(B, st, 100), null, 'resting at fold 100 the shadows are on column 3 only: the ice under you melts, you fall');
  const ok = C.move(B, st, 130); assert.ok(ok && B.grids[ok.g][0][1] === '~' && B.grids[ok.g][0][3] === '~' && B.grids[ok.g][1][3] === 'u', 'resting at fold 130 the shadows cover (1,0) and (3,0): they stay; (3,1) is water');
  const back = C.move(B, { ...ok, c: 3 }, 0); assert.ok(back && back.g === 0, 'flat again, still on the river: frozen back, the drawn board (grid 0)');
  const r = C.report(lv1, false); assert.ok(r.needsIce && r.needsShelter, 'needs the ice (the paper-reader drowns) and the shelter (a shadow over water carries, but you cannot lay the book flat on it)');
  assert.strictEqual(C.solve(lv1).cost, 2);
}
console.log('ice tests passed');

// vol. 4 ch. 14 「滑」 (docs/design-ch14.md): a loose stone that rolls onto ice does not stop — it slides along the ice to the
// first square that is not ice: paper stops it, a gap it fills, water sinks it (paper for good); blocked on the ice, it breaks
// through the last ice square (paper too). A loose stone never rests on ice.
{
  const C = require('./check.js');
  const roll = (map, fig = null, opts = {}) => { const s = mk(map); const ev = L.roll(s, fig, opts); return { s, ev, row: s.grid.map((r) => r.join('')).join('/') }; };
  // onto paper beyond the ice: it rests there, the ice it crossed is still ice
  let x = roll(['S...~.~r']);
  assert.strictEqual(x.row, 'S...~r~.', 'one ice square, then paper: slides over the ice and rests on the paper (the ice stays ice)');
  assert.deepStrictEqual(x.ev[0], { type: 'roll', cells: [{ c: 7, r: 0 }, { c: 5, r: 0 }], filled: false, slid: 1, sank: null });
  x = roll(['S...-~~r']);
  assert.strictEqual(x.row, 'S....~~.', 'two ice squares, then a gap: slides over both and drops in — the gap is paper, the stone is gone');
  assert.deepStrictEqual(x.ev[0], { type: 'roll', cells: [{ c: 7, r: 0 }, { c: 4, r: 0 }], filled: true, slid: 2, sank: null });
  x = roll(['S...~~~r']);
  assert.strictEqual(x.row, 'S....~~.', 'ice to the crease: it breaks through the last ice square beside the crease and sinks — paper there');
  assert.deepStrictEqual(x.ev[0].cells[1], { c: 4, r: 0 }); assert.strictEqual(x.ev[0].sank, 'ice'); assert.strictEqual(x.ev[0].slid, 2); assert.ok(x.ev[0].filled);
  x = roll(['S...x~~r']);
  assert.strictEqual(x.row, 'S...x.~.', 'a stone ahead of the ice: it breaks through the ice square before the stone');
  x = roll(['S..~u~~r']);
  assert.strictEqual(x.row, 'S..~.~~.', 'water in the ice: it sinks in the first water — that square is paper for good');
  assert.strictEqual(x.ev[0].sank, 'water'); assert.strictEqual(x.ev[0].slid, 2);
  x = roll(['S.....ur']);
  assert.strictEqual(x.row, 'S.......', 'rolling straight into water (no ice first) sinks it too');
  assert.strictEqual(x.ev[0].sank, 'water'); assert.strictEqual(x.ev[0].slid, 0);
  // the body is the brake: the figure on the ice stops the slide — the stone breaks through the square before her
  x = roll(['S...~~~r'], { c: 4, r: 0 });
  assert.strictEqual(x.row, 'S...~.~.', 'the figure on (4,0): the stone sinks in (5,0), the ice square before her');
  x = roll(['S...~~~r'], { c: 6, r: 0 });
  assert.strictEqual(x.row, 'S...~~~r', 'the figure right in front of it: it does not roll at all (ch. 9)');
  // a line of stones: the nearer one slides first, the next rolls onto the paper it left and stops there (ch. 9: a line rolls together)
  x = roll(['S...-~rr']);
  assert.strictEqual(x.row, 'S....~r.', 'the first drops into the gap through the ice; the second rolls one square onto paper');
  // the ch. 9 model (noSlide): ice is paper to the stone — one square and stop
  x = roll(['S...~~~r'], null, { noSlide: true });
  assert.strictEqual(x.row, 'S...~~r.');
  // a sunk stone is paper: the press crushes nothing there; the water around it freezes back
  const p = mk(['x...~u~r']); L.roll(p); assert.strictEqual(p.grid[0].join(''), 'x...~.~.'); L.stamp(p);
  assert.strictEqual(p.grid[0].join(''), 'x...~.~.', 'the sunk square faces nothing (the stone x at (0,0) faces (7,0), paper): nothing crushed');
  const q = mk(['...x~~~r']); L.roll(q); assert.strictEqual(q.grid[0].join(''), '...x.~~.', 'ice to the crease: breaks through at (4,0)');
  L.stamp(q); assert.strictEqual(q.grid[0].join(''), '...x.~~.', 'the left stone (3,0) faces the sunk square (4,0): it is paper now, nothing to crush');
  const q2 = mk(['...x~~~.']); L.stamp(q2); assert.strictEqual(q2.grid[0].join(''), '...x-~~.', 'without the sunk stone the same press crushes (4,0)');
  // solver: the slide happens in the sweep (the stone rolls one square onto paper on the first pass; on the second it slides)
  const lv = { map: ['S..-~~.r', 'G-------'] };
  const B = C.grids(lv), st = { c: 0, r: 0, a: 0, face: 0, g: 0 };
  const n1 = C.move(B, st, 130); assert.strictEqual(B.grids[n1.g][0].join(''), 'S..-~~r.', 'first pass: onto paper, one square');
  const n2 = C.move(B, n1, 0); assert.strictEqual(B.grids[n2.g][0].join(''), 'S..-.~..', 'second pass: onto the ice, slides to the crease and breaks through at (4,0)');
}
console.log('slide tests passed');

// ch. 14: `trap: [...]` — declared trap pieces leave the noise count only when the board without them proves they were a
// trap (tempting: a wrong hinge move at a decision point goes; fatal / irreversible: a crush, a dead basin or `before` goes)
{
  const G = require('./gen.js');
  const map = ['-gx-.~r-', '-g--.-x-', '----.-.-', '----S-.G'];   // 14-3 brake: the four trap pieces never change the shortest solution
  const r0 = G.roles({ map });
  assert.deepStrictEqual(r0.decoys, ['g@1,0', 'x@2,0', '~@5,0', 'r@6,0'], 'undeclared, the trap counts as four decoys');
  const r1 = G.roles({ map, trap: ['g@1,0', 'x@2,0', '~@5,0', 'r@6,0'] });
  assert.strictEqual(r1.noise, 0, 'declared and proven, none is noise'); assert.deepStrictEqual(r1.traps, ['g@1,0', 'x@2,0', '~@5,0', 'r@6,0']); assert.deepStrictEqual(r1.fakeTraps, []);
  assert.strictEqual(r0.irrelevant, 4); assert.strictEqual(r1.irrelevant, 1, 'a proven trap piece is not an idle cell either (three of the four read as idle undeclared; the ice as a gap changes the roll)');
  const r2 = G.roles({ map: ['-gx-.~r-', '-g--.-x-', 'x---.-.-', '----S-.G'], trap: ['g@1,0', 'x@2,0', '~@5,0', 'r@6,0', 'x@0,2', 'x@6,1'] });   // (0,2) faces a gap: pure clutter; (6,1) is the stone the glue takes: load-bearing
  assert.deepStrictEqual(r2.fakeTraps, ['x@0,2', 'x@6,1(not a decoy)'], 'a declared piece that proves nothing stays noise and is reported; one that is not a decoy is reported too');
  assert.strictEqual(r2.noise, 1);
}
console.log('trap tests passed');

// ch. 15 「镜」: a shadow that lands on a mirror (m) is bent down the mirror's column
{
  const sh = (map, a, lamp) => L.shadows(L.create({ map, lamp }), a);
  // lamp R, the stone at (7,0) shades q1 at 130° (q3 at 100°): the mirror at (1,0) bends it down to the first block
  const map = ['.m.....x', '.~......', '.-......', '.x......', '........'];
  let h = sh(map, 130);
  assert.strictEqual(h.get('1,0'), 7, 'the mirror itself takes the direct shadow');
  assert.strictEqual(h.get('1,1'), 'm'); assert.strictEqual(h.get('1,2'), 'm', 'bent down over ice and over a gap');
  assert.strictEqual(h.has('1,3'), false, 'the stone stops it'); assert.strictEqual(h.has('1,4'), false);
  h = sh(map, 100);
  assert.strictEqual(h.get('3,0'), 7); assert.strictEqual(h.has('1,1'), false, 'the mirror is not hit: no bend');
  // no block below: the bend runs to the page edge
  h = sh(['.m.....x', '........', '........'], 130);
  assert.strictEqual(h.get('1,1'), 'm'); assert.strictEqual(h.get('1,2'), 'm');
  // a direct shadow wins over a bent one (ride slides it with the angle)
  h = sh(['.m.....x', '.......x'], 130);
  assert.strictEqual(h.get('1,1'), 7);
  // the mirror is a stone for everything else: it blocks, it shades on its own, it stops a slide
  assert.strictEqual(L.isBlock('m') && L.isOpaque('m'), true);
  h = sh(['S......m'], 130); assert.strictEqual(h.get('1,0'), 7, 'a mirror on the lifted page shades like a stone');
  // lamp L: a left-page stone at (0,0) hits the lifted page's mirror; the bend runs down the right-page column
  h = sh(['x.....m.', '........'], 130, 'L');
  assert.strictEqual(h.get('6,0'), 0); assert.strictEqual(h.get('6,1'), 'm');
  // melt: the bent column shelters the ice; the angle that misses the mirror melts it
  const s1 = L.create({ map }); L.melt(s1, 130); assert.strictEqual(s1.grid[1][1], '~', 'sheltered');
  const s2 = L.create({ map }); L.melt(s2, 100); assert.strictEqual(s2.grid[1][1], 'u', 'bare');
  // ride: on a bent shadow over a gap the figure stays while the mirror is hit, falls when the hit ends or the book closes
  const s3 = L.create({ map });
  assert.deepStrictEqual(L.ride(s3, { c: 1, r: 2 }, 'm', 130), { c: 1, r: 2 });
  assert.deepStrictEqual(L.ride(s3, { c: 1, r: 2 }, 'm', 140), { c: 1, r: 2 }, 'still hit at 140');
  assert.strictEqual(L.ride(s3, { c: 1, r: 2 }, 'm', 100), null, 'the lean that misses the mirror: she falls');
  assert.strictEqual(L.ride(s3, { c: 1, r: 2 }, 'm', 160), null, 'closed: gone');
  // glue takes a mirror as a mirror
  const s4 = L.create({ map: ['g......m'] }); const ev = L.stamp(s4);
  assert.strictEqual(s4.grid[0].join(''), 'm.......'); assert.strictEqual(ev.some((e) => e.type === 'glue'), true);
  // roll: a loose stone stops before a mirror (paper) / breaks through the ice square before it
  const s5 = L.create({ map: ['S..-m.r.'] }); L.roll(s5); assert.strictEqual(s5.grid[0].join(''), 'S..-mr..'); L.roll(s5); assert.strictEqual(s5.grid[0].join(''), 'S..-mr..');
  const s6 = L.create({ map: ['S..-m~~r'] }); L.roll(s6); assert.strictEqual(s6.grid[0].join(''), 'S..-m.~.');
  // the press: a mirror crushes the ice it faces, and is crushed-on like a stone
  const s7 = L.create({ map: ['~......m'] }); L.stamp(s7); assert.strictEqual(s7.grid[0][0], '-');
  assert.strictEqual(L.crushCause(L.create({ map: ['S......m'] }), { c: 0, r: 0 }, 180), 'stone');
  // solver: the sweep rides a bent shadow (the figure stands on the gap under the mirror while the lean holds)
  const C = require('./check.js');
  const lv = { map: ['.m.....x', '.-......', 'S-.....G'] };
  const B = C.grids(lv);
  const n1 = C.move(B, { c: 1, r: 2, a: 0, face: 0, g: 0 }, 130);   // from (1,2)? that is a gap when flat — start elsewhere
  assert.strictEqual(n1, null, 'standing on a gap when the lean begins: nothing carries her');
  const n2 = C.move(B, { c: 1, r: 1, a: 130, face: 0, g: 0 }, 140); assert.deepStrictEqual([n2.c, n2.r], [1, 1], 'on the bent shadow, the lean deepens, the mirror is still hit: she stays');
  const n3 = C.move(B, { c: 1, r: 1, a: 130, face: 0, g: 0 }, 100); assert.strictEqual(n3, null, 'the lean that frees the mirror drops her');
  // needsMirror: with the mirror read as a plain stone the teach board has no route
  const r15 = C.report({ map: ['Sm..---x', '~~------', '--------', '-G------'] }, false);
  assert.strictEqual(r15.needsMirror, true); assert.strictEqual(r15.solvable, true);
  assert.strictEqual(C.report({ map: ['S......x', '.-------', '-G------'] }, false).needsMirror, undefined, 'no mirror on the board: no flag');
}
console.log('mirror tests passed');

// vol. 4 ch. 16 「融」 (docs/design-ch16.md): spring — level.thaw. Water never freezes back: not when the book lies flat, not at a
// press. So a rest is a move the player cannot take back, and a melted square is a HOLE in the closed stacks (the ch. 6 rule:
// a stack whose square under you is a gap drops you onto the facing page).
{
  const C = require('./check.js');
  const lv = { map: ['S~~~...x', '---xG---'], thaw: true };   // 16-1: rest (two of the three ice squares melt; the (7,0) shadow keeps one), close, fall through a hole onto the right page, open, step to her
  const B = C.grids(lv);
  const r1 = C.move(B, { c: 0, r: 0, a: 0, face: 0, g: 0 }, 130); assert.strictEqual(B.grids[r1.g][0].join(''), 'S~uu...x', 'the rest melts (2,0) and (3,0); (1,0) is under the (7,0) shadow');
  const r2 = C.move(B, r1, 0); assert.ok(r2 && r2.g === r1.g, 'flat again: in spring the water stays water (the grid does not go back to 0)');
  assert.strictEqual(C.move(B, r2, 180), null, 'closing on the start: the (7,0) stone comes down on you');
  const r3 = C.move(B, { ...r2, c: 1 }, 180); assert.strictEqual(B.grids[r3.g][0].join(''), 'S~uu...x', 'closing on the sheltered ice: the press freezes nothing either');
  const w3 = C.worldOf(B, r3);
  assert.deepStrictEqual(L.neighbours(w3, { c: 1, r: 0 }, 'fold', null).map((n) => n.c + ',' + n.r), ['5,0'], 'closed, standing on the ice (1,0): the stack over the water (2,0) is a hole — you land on the facing page (5,0); the stack of the stone (3,1) is blocked');
  assert.strictEqual(C.solve(lv).cost, 3, 'lean, close, open: par 3');
  assert.strictEqual(C.solve({ ...lv, thaw: false }), null, 'with the water freezing back at the press (ch. 13) every stack is ice over paper — no way onto the right page');
  const rep = C.report(lv, false); assert.strictEqual(rep.needsThaw, true); assert.strictEqual(rep.needsIce, true);
  assert.strictEqual(C.report({ map: lv.map }, false).needsThaw, undefined, 'no thaw flag: no needsThaw');
  // gen.js: in spring two boards that differ only in water are two ideas (dry() folds them only in ch. 13–15)
  const G = require('./gen.js'); const m = G.measure(lv); assert.ok(m.solvable && m.needsThaw && m.rests >= 1 && m.melts >= 2, 'gen.js measure: needsThaw, a rest, at least two squares melted');
  assert.strictEqual(G.measure({ map: lv.map }).solvable, false, 'the same board without the flag is unsolvable');
}
console.log('thaw tests passed');

// vol. 5 ch. 17 「应」 (docs/design-vol5.md §1.1): reply — she walks the mirror of your step. 'G' is only where she starts; a step
// she cannot take (gap / stone / page edge / crease ahead) she WAITS, and that is the only way walking changes the distance.
{
  const s = L.create({ map: ['.S..', '....'].map((r) => r + r.split('').reverse().join('').replace('S', 'G')), reply: true });   // 17-1 teach: '.S....G.' / '........'
  assert.deepStrictEqual(s.her, { c: 6, r: 0 }, 'she starts on G');
  assert.strictEqual(L.isWin(s, 'open'), false, 'standing on the start square is not standing on her');
  let e = L.echo(s, { c: 1, r: 0 }, { c: 2, r: 0 }, 'open', new Map()); assert.deepStrictEqual(e, { c: 5, r: 0, waited: false }, 'you step towards the crease, she steps towards the crease');
  e = L.echo(s, { c: 1, r: 0 }, { c: 0, r: 0 }, 'open', new Map()); assert.deepStrictEqual(e, { c: 7, r: 0, waited: false }, 'you step away, she steps away');
  s.her = { c: 7, r: 0 }; e = L.echo(s, { c: 1, r: 0 }, { c: 0, r: 0 }, 'open', new Map()); assert.deepStrictEqual(e, { c: 7, r: 0, waited: true }, 'the page edge: she waits');
  e = L.echo(s, { c: 0, r: 0 }, { c: 0, r: 1 }, 'open', new Map()); assert.deepStrictEqual(e, { c: 7, r: 1, waited: false }, 'down is down for both');
  // distance: you (0,0) her (7,1) — stacks 0 and 0: closed, the same stack = met
  s.her = { c: 7, r: 1 }; s.char = { c: 0, r: 1 }; assert.strictEqual(L.isWin(s, 'fold'), true, 'closed on the same stack and row: met');
  s.char = { c: 1, r: 1 }; assert.strictEqual(L.isWin(s, 'fold'), false);
  // closed: the same stack step; she lands by the stack rule
  s.her = { c: 6, r: 1 }; e = L.echo(s, { c: 1, r: 1 }, { c: 2, r: 1 }, 'fold', null); assert.deepStrictEqual(e, { c: 5, r: 1, waited: false }, 'closed, your stack 1 → 2 is her stack 1 → 2 (map 6 → 5)');
  const t = L.create({ map: ['S..x...G'], reply: true });
  e = L.echo(t, { c: 0, r: 0 }, { c: 1, r: 0 }, 'open', new Map()); assert.deepStrictEqual(e, { c: 6, r: 0, waited: false });
  t.her = { c: 4, r: 0 }; e = L.echo(t, { c: 0, r: 0 }, { c: 1, r: 0 }, 'open', new Map()); assert.deepStrictEqual(e, { c: 4, r: 0, waited: true }, 'the crease ahead of her: she waits');
  t.her = { c: 5, r: 0 }; e = L.echo(t, { c: 1, r: 0 }, { c: 0, r: 0 }, 'open', new Map()); assert.deepStrictEqual(e, { c: 6, r: 0, waited: false });
  // her hazards at the hinge: a left-page stone under her right-page square only blocks (the stone's back, as for you); on glue it crushes her
  const u = L.create({ map: ['x...G..S', 'x......g'], reply: true });
  assert.strictEqual(L.herCause(u, 180), null, 'she stands on paper over a left stone: the stone\'s back');
  u.her = { c: 7, r: 1 }; assert.strictEqual(L.herCause(u, 180), 'herGlue');
  u.her = { c: 0, r: 1 }; u.grid[1][0] = 'S'; u.grid[1][7] = 'x'; assert.strictEqual(L.herCause(u, 180), 'herStone', 'on the left page under a right-page stone she is crushed');
  const v = L.create({ map: ['S......x', '.u....G.'], reply: true }); v.her = { c: 1, r: 1 }; assert.strictEqual(L.herCause(v, 120), 'herMelt');
  // restart puts her back on G
  L.restart(u); assert.deepStrictEqual(u.her, { c: 4, r: 0 });
  // no reply flag: nothing changes for the 96 levels before this chapter
  const w = L.create({ map: ['S......G'] }); assert.strictEqual(w.her, null); assert.strictEqual(L.echo(w, { c: 0, r: 0 }, { c: 1, r: 0 }, 'open', new Map()), null); w.char = { c: 7, r: 0 }; assert.strictEqual(L.isWin(w, 'open'), true);
}
console.log('reply tests passed');

// vol. 5 ch. 18 「渡」 (docs/design-ch18.md §1): the hinge moves one of you at a time — she is a brake for a loose stone on her page;
// the solver's ch. 17-reader models: she does not ride (noHerRide), cranes do not carry her (noHerFly), a closed step never changes her page ('swap').
{
  const C = require('./check.js');
  const s = L.create({ map: ['S.....Gr'], reply: true });
  assert.deepStrictEqual(L.roll(s), [], 'the loose stone behind her does not roll: she is a brake');
  const t = L.create({ map: ['S....G.r'], reply: true });
  const ev = L.roll(t); assert.strictEqual(ev.length, 1); assert.deepStrictEqual(ev[0].cells[1], { c: 6, r: 0 }, 'it rolls one square and stops in front of her');
  assert.deepStrictEqual(L.roll(t), [], 'and stays there as long as she stands');
  // check.js roll memo: her square is part of the key (the same grid rolls differently with her elsewhere)
  const B = C.grids({ map: ['S.....r.', '......G.'], reply: true });
  const g1 = B.roll(0, 0, { c: 0, r: 0 }, false, { c: 5, r: 0 }), g2 = B.roll(0, 0, { c: 0, r: 0 }, false, { c: 6, r: 1 });
  assert.strictEqual(g1, 0, 'she stands in front of it: nothing rolls'); assert.notStrictEqual(g2, 0, 'she is elsewhere: it rolls');
  // stepTo 'swap': in the closed book a one-sided stack would put her on your page — in the ch. 17 reader's model she waits instead
  const lv = { map: ['S.....-G'], reply: true }, Bs = C.grids(lv), st = { c: 0, r: 0, a: 0, face: 0, g: 0, hc: 7, hr: 0 }, w = { ...Bs.base, grid: Bs.grids[0], char: { c: 0, r: 0 }, her: { c: 7, r: 0 }, reply: true };
  const real = C.stepTo(w, st, { c: 1, r: 0 }, 'fold', new Map()), model = C.stepTo(w, st, { c: 1, r: 0 }, 'fold', new Map(), 'swap');
  assert.deepStrictEqual([real.hc, real.hr], [1, 0], 'her side of stack 2 is a gap: she lands on your page'); assert.deepStrictEqual([model.hc, model.hr], [7, 0], 'the model keeps her on her page');
}
console.log('ferry tests passed');

// vol. 5 ch. 19 「封」 (docs/design-ch19.md §1): wax 's' is paper; the FIRST press seals it to the square facing it ('w', a sealed pair);
// from then on the pair is one square across the crease, no press touches it, a sealed stone casts no shadow, and the meeting is
// you on the wax with her on its mate — stepping in together in the same beat is a pass.
{
  const C = require('./check.js');
  const s = L.create({ map: ['S..s....', '......G.'], reply: true });
  assert.strictEqual(L.isFloor('s') && L.isFloor('w'), true, 'wax is paper');
  assert.deepStrictEqual(L.neighbours(s, { c: 3, r: 0 }, 'open', new Map()).map((p) => p.c + ',' + p.r).sort(), ['2,0', '3,1'], 'before the press the wax is paper: no crossing');
  const ev = L.stamp(s); const se = ev.find((e) => e.type === 'seal');
  assert.deepStrictEqual(se && se.cells, [{ c: 3, r: 0 }, { c: 4, r: 0 }], 'the first press seals the wax to its mate'); assert.strictEqual(s.grid[0][3], 'w');
  assert.strictEqual(L.stamp(s).some((e) => e.type === 'seal'), false, 'the seal happens once');
  assert.ok(L.neighbours(s, { c: 3, r: 0 }, 'open', new Map()).some((p) => p.c === 4 && p.r === 0), 'sealed: from the wax you step across the crease');
  assert.ok(L.neighbours(s, { c: 4, r: 0 }, 'open', new Map()).some((p) => p.c === 3 && p.r === 0), 'and back');
  assert.ok(L.sealedAt(s, 4, 0) && L.sealedAt(s, 3, 0) && !L.sealedAt(s, 2, 0));
  // meeting: you on the wax, she on its mate — not the other way round
  s.char = { c: 3, r: 0 }; s.her = { c: 4, r: 0 }; assert.strictEqual(L.isWin(s, 'open'), true, 'you on the wax, she on its mate: met');
  s.char = { c: 4, r: 0 }; s.her = { c: 3, r: 0 }; assert.strictEqual(L.isWin(s, 'open'), false, 'swapped: a pass, not a meeting');
  // one at a time: you at (2,0) step onto the wax while she at (5,0) would answer onto its mate in the same beat → the step is refused
  s.char = { c: 2, r: 0 }; s.her = { c: 5, r: 0 };
  assert.strictEqual(L.neighbours(s, s.char, 'open', new Map()).some((p) => p.c === 3 && p.r === 0), false, 'the same beat: the wax takes neither of you');
  assert.deepStrictEqual(L.stepBlock(s, s.char, 1, 0, 'open', new Map()), { why: 'together', c: 3, r: 0 }, 'and the game says why');
  assert.strictEqual(L.neighbours({ ...s, meet: true }, s.char, 'open', new Map()).some((p) => p.c === 3 && p.r === 0), true, 'the ch. 18 reader\'s model (meet): both go in');
  s.her = { c: 6, r: 0 }; assert.strictEqual(L.neighbours(s, s.char, 'open', new Map()).some((p) => p.c === 3 && p.r === 0), true, 'her answer lands elsewhere: you go in');
  // one of you first: she already stands on the mate, you step onto the wax — her answer is one step towards the crease = across onto the wax: the same square
  s.her = { c: 4, r: 0 }; let e = L.echo(s, { c: 2, r: 0 }, { c: 3, r: 0 }, 'open', new Map()); assert.deepStrictEqual(e, { c: 3, r: 0, waited: false }, 'she was in the pair: she steps across onto the wax');
  // a step through the wax is one step towards the crease for her
  const t = L.create({ map: ['S.s.....', '.......G'], reply: true }); L.stamp(t); t.char = { c: 2, r: 0 }; t.her = { c: 7, r: 1 };
  e = L.echo(t, { c: 2, r: 0 }, { c: 5, r: 0 }, 'open', new Map()); assert.deepStrictEqual(e, { c: 6, r: 1, waited: false }, 'you cross (2,0)→(5,0): she takes one step towards the crease');
  // a sealed stone: no crush on the wax, no shadow from the stone
  const u = L.create({ map: ['.s....x.', 'S.....G.'], reply: true });
  assert.strictEqual(L.crushed(u, { c: 1, r: 0 }, 180), true, 'the first press: a stone comes down on the wax like on any paper');
  assert.ok(L.shadows(u, 120).size > 0, 'before the seal the stone casts');
  L.stamp(u);
  assert.strictEqual(L.crushed(u, { c: 1, r: 0 }, 180), false, 'sealed: the stack never presses');
  assert.strictEqual(L.shadows(u, 120).size, 0, 'sealed: the stone casts no shadow');
  assert.strictEqual(L.neighbours(u, { c: 1, r: 0 }, 'open', new Map()).some((p) => p.c === 6), false, 'the mate is a stone: no crossing');
  // nothing happens in a sealed stack at later presses: a crane facing the wax stays; ink does not bleed in; a loose stone stops before it
  const v = L.create({ map: ['Ss.-..hG'], reply: true }); L.stamp(v); assert.strictEqual(v.grid[0][6], 'h', 'a crane does not land on the wax');
  const x = L.create({ map: ['S.s.-.rG'], reply: true }); L.stamp(x); assert.deepStrictEqual(L.roll(x), [], 'a sealed pair is a wall to a rolling stone');
  // check.js: the pass is in the solver's step; needsSeal / needsPass in report
  const lv = { map: ['S..s....', '......G.', '.-......'], reply: true }, B = C.grids(lv), g1 = B.press(0, 0);
  assert.strictEqual(B.grids[g1][0][3], 'w', 'the grid chain carries the seal');
  const w = { ...C.worldOf(B, { c: 2, r: 0, a: 0, face: 0, g: g1, hc: 5, hr: 0 }) };
  assert.strictEqual(L.neighbours(w, w.char, 'open', new Map()).some((p) => p.c === 3), false, 'solver world: the same-beat step is not a neighbour');
  assert.strictEqual(L.neighbours({ ...w, meet: true }, w.char, 'open', new Map()).some((p) => p.c === 3), true, 'solver model meet: it is');
  const rep = C.report({ map: ['.-.S.x..', '.x.s..G.'], reply: true }, false); assert.strictEqual(rep.needsSeal, true, 'the bridge board needs the seal (closed, every stack walk to her is blocked; sealed, you cross at the wax)'); assert.strictEqual(typeof rep.needsPass, 'boolean');
  assert.strictEqual(C.report({ map: ['S......G'], reply: true }, false).needsSeal, undefined, 'no wax: no needsSeal');
  // solver = engine on her crush (design-hard-pass.md §8.3): she stands on the shadow of the (5,1) stone, rides it left to the cell the stone lands on, and the close crushes her
  const lv17 = { map: ['---Gx-S.', '--.--x..', '-.-x--.x'], reply: true, lamp: 'R' }, B17 = C.grids(lv17);
  const wh = L.create(lv17); wh.char = { c: 6, r: 2 }; wh.her = { c: 3, r: 1 };
  assert.strictEqual(L.crushed(wh, { c: 2, r: 1 }, 155), true, 'engine: the landing cell of the (5,1) stone crushes her');
  assert.strictEqual(C.move(B17, { c: 6, r: 2, a: 120, face: 0, g: 0, hc: 3, hr: 1 }, 180), null, 'solver: riding into the landing during the close kills her too');
  assert.strictEqual(C.move(B17, { c: 6, r: 2, a: 125, face: 0, g: 0, hc: 3, hr: 1 }, 180), null, 'solver: same from 125');
}
console.log('seal tests passed');

// tools/engine.js: the order things happen in while the hinge turns (docs/trace-format.md).
{
  const E = require('./engine.js'), types = (r) => r.ev.map((x) => x.type);
  // sub-steps: 5° at a time from where the hinge is, the last one shorter; a refused action leaves nothing to undo
  let e = E.create({ map: ['S..-x...'] });
  E.act(e, ['a', 123.5]); assert.strictEqual(e.angle, 123.5); assert.deepStrictEqual([...E.shade(e).keys()], ['3,0']);
  assert.strictEqual(E.act(e, ['s', -1, 0]).no, 'edge'); assert.strictEqual(e.undo.length, 1);
  E.act(e, ['u']); assert.strictEqual(e.angle, 0); assert.strictEqual(E.act(e, ['u']).no, 'empty');
  // a death sends you home and the page goes on, pressing; stopOnDeath leaves it where it happened, unpressed
  const lv = { map: ['S.kD..x.'] };
  e = E.create(lv); e.s.char = { c: 1, r: 0 };
  assert.deepStrictEqual(types(E.turn(e, 180)), ['die', 'press']); assert.deepStrictEqual([e.angle, e.s.char.c, e.pressed], [180, 0, true]);
  e = E.create(lv); e.s.char = { c: 1, r: 0 };
  assert.deepStrictEqual(types(E.turn(e, 180, { stopOnDeath: true })), ['die']); assert.deepStrictEqual([e.angle, e.s.char.c, e.pressed], [155, 0, false]);
  // one press per shutting, however the shut book is moved
  e = E.create({ map: ['S..I-...', '........'] }); assert.ok(types(E.turn(e, 160)).includes('press')); assert.ok(!types(E.turn(e, 180)).includes('press'));
  // with her in it a death starts the level over: board as drawn, both at home, flat, and the turn ends. Whoever dies, and at a rest too; undo goes back to before it
  const her = { map: ['--G.-x.-', '.s-.x.x-', '--x-..Sx', '.----..-'], reply: true }, rows = (x) => x.s.grid.map((row) => row.join(''));   // roof19
  e = E.create(her); E.act(e, ['s', 0, 1]); const from = [{ ...e.s.char }, { ...e.s.her }];
  assert.deepStrictEqual(types(E.act(e, ['a', 180])), ['die']); assert.deepStrictEqual([e.angle, e.mode, e.pressed, e.s.char, e.s.her, rows(e)], [0, 'open', false, { c: 6, r: 2 }, { c: 2, r: 0 }, her.map], 'no wax sticks, no book stays shut');
  E.act(e, ['u']); assert.deepStrictEqual([e.angle, e.s.char, e.s.her], [0, ...from]);
  e = E.create({ map: ['S.k---.-', '-~-D--.G', '--.....-'], reply: true }); e.s.char = { c: 1, r: 1 }; assert.deepStrictEqual(types(E.act(e, ['a', 120])), ['melt', 'die']); assert.deepStrictEqual([e.angle, e.s.char, rows(e)], [0, { c: 0, r: 0 }, e.s.init], 'melted at a rest');
  // undo brings both back from a step
  e = E.create({ map: ['.S.....G', '........'], reply: true });
  E.act(e, ['s', 0, 1]); assert.deepStrictEqual([e.s.char, e.s.her], [{ c: 1, r: 1 }, { c: 7, r: 1 }]);
  E.act(e, ['u']); assert.deepStrictEqual([e.s.char, e.s.her], [{ c: 1, r: 0 }, { c: 7, r: 0 }]);
  // a trifold is laid out flat by a death, and the turn ends there
  e = E.create({ map: ['...-----...S'], trifold: true }); assert.strictEqual(E.act(e, ['a', 180]).ev[0].cause, 'off'); assert.deepStrictEqual([e.angle, e.pressed], [0, false]);
}
console.log('engine tests passed');

// The rules of volume five where the solver, the engine and the page once disagreed (docs/design-ch3/12/13/15/17/19/20, lines of 2026-12-22).
{
  const E = require('./engine.js'), C = require('./check.js'), P = require('./parity.js'), LEVELS = require('../levels.js');
  const byId = (id) => LEVELS.find((l) => l.id === id), types = (r) => r.ev.map((x) => x.type);
  const named = (name, fn) => { try { fn(); } catch (e) { e.message = `[${name}] ${e.message}`; throw e; } };
  const world = (lv, over) => { const B = C.grids(lv); B.level = lv; const s = { c: 0, r: 0, a: 0, face: 0, g: 0, ...over }; return { B, s, e: P.load(B, s) }; };

  named('findPath shut = single steps', () => {   // D1: a tap in the shut book walks what single steps walk, square by square
    let n = 0;
    for (const lv of LEVELS) {
      const s = L.create(lv); L.stamp(s);
      const at = new Map([[s.char.c + ',' + s.char.r, 0]]), queue = [s.char];   // steps to every real square
      while (queue.length) { const cur = queue.shift(); for (const t of L.neighbours(s, cur, 'fold')) if (!at.has(t.c + ',' + t.r)) { at.set(t.c + ',' + t.r, at.get(cur.c + ',' + cur.r) + 1); queue.push(t); } }
      for (let r = 0; r < s.h; r++) for (let q = 0; q < L.N; q++) {
        const d = Math.min(...[q, L.mirror(q)].map((c) => at.get(c + ',' + r) ?? Infinity)), path = L.findPath(s, { c: q, r }, 'fold');
        assert.strictEqual(path ? path.length : Infinity, d, `${lv.id} stack ${q},${r}`);
        let cur = s.char; for (const t of path || []) { assert.ok(L.neighbours(s, cur, 'fold').some((x) => x.c === t.c && x.r === t.r)); cur = t; n++; }
      }
    }
    assert.ok(n > 500);
  });
  named('shut wobble holds', () => {   // D2, 15-2: the press crushed the ice under you; the shut book holds you until it opens
    const lv = { map: ['Sx....~.'] }, B = C.grids(lv); B.level = lv;
    const s = { c: 6, r: 0, a: 180, face: 0, g: B.press(0, 0) }, e = P.load(B, s);
    assert.strictEqual(B.grids[s.g][0][6], '-');
    assert.deepStrictEqual(types(E.turn(e, 160)), []); assert.deepStrictEqual(types(E.turn(e, 180)), []);
    assert.deepStrictEqual([e.s.char.c, e.angle], [6, 180]);
    assert.deepStrictEqual(types(E.turn(e, 150)), ['die'], 'it opens: nothing under you');
    assert.strictEqual(C.move(B, s, 165).a, 165, 'the solver holds too'); assert.strictEqual(C.move(B, s, 150), null);
  });
  named('no re-press shut to shut', () => {   // D3: one press per shutting
    const lv = { map: ['S..I-...', '...-....', '...-....'] }, B = C.grids(lv);
    const shut = C.move(B, { c: 0, r: 0, a: 0, face: 0, g: 0 }, 165), on = C.move(B, shut, 180);
    assert.notStrictEqual(shut.g, 0); assert.strictEqual(on.g, shut.g);
    assert.deepStrictEqual(['print', 'over'].map((id) => C.solve(byId(id), C.STEPPED).cost), [3, 5], 'no level is cheaper in 15° steps for a press that is not there');
  });
  named('herOff on a flat close', () => {   // D4: the open third page takes her off the book: the level starts again
    const lv = byId('send20'), e = E.create(lv), r = E.act(e, ['a', 180]);
    assert.deepStrictEqual(r.ev.map((x) => x.cause), ['herOff']); assert.deepStrictEqual([e.angle, e.s.face, e.pressed], [0, 0, false]);
    assert.strictEqual(L.herCause({ ...L.create(lv) }, 180), 'herOff');
  });
  named('win after a ride', () => {   // D5: her shadow brings her onto your square, the book still leaning
    const { e } = world({ map: ['-S-...Gx'], reply: true }, { c: 1, a: 120, hc: 2, hr: 0 });
    assert.deepStrictEqual(types(E.turn(e, 140)), ['herSlide', 'win']); assert.strictEqual(e.mode, 'open');
  });
  named('export ships gen needsPass', () => {   // D6
    const { expect } = require('./export.js');
    for (const id of ['pass19', 'far19', 'first20']) assert.strictEqual(expect(byId(id)).needsPass, true, id);
  });
  named('slip: what it says about distance', () => {   // D8: slip.send.body, measured (docs/design-ch20.md §1)
    const gap = (e) => L.proj(e.s.her.c) - L.proj(e.s.char.c), lv = { map: ['.S..----..G.', '....--------'], trifold: true, reply: true };
    const fold = (e) => { E.act(e, ['c']); E.act(e, ['a', 180]); E.act(e, ['c']); assert.strictEqual(e.s.face, 3); return gap(e); };
    const a = E.create(lv), d0 = fold(a);
    E.act(a, ['s', -1, 0]); assert.strictEqual(gap(a), d0, 'folded, walking changes nothing');
    const b = E.create(lv); E.act(b, ['s', -1, 0]); assert.strictEqual(Math.abs(fold(b) - d0), 2, 'a step taken flat: two stacks');
    const waits = (flat) => { const e = E.create(lv); e.s.her = { c: 8, r: 0 }; if (flat) { E.act(e, ['s', 1, 0]); return fold(e); } fold(e); const ev = E.act(e, ['s', -1, 0]).ev; return [types({ ev }), gap(e)]; };
    const base = E.create(lv); base.s.her = { c: 8, r: 0 }; const at8 = fold(base);
    assert.strictEqual(Math.abs(waits(true) - at8), 1, 'a wait while flat: one'); const w = waits(false);
    assert.ok(w[0].includes('herWait')); assert.strictEqual(Math.abs(w[1] - at8), 1, 'a wait while folded: one');
  });

  named('N1 a pause keeps the shadow', () => {   // the stone that began to carry you goes on carrying you, wherever the hinge rests
    const lv = { map: ['S..-xx..'] }, B = C.grids(lv), s = { c: 3, r: 0, a: 110, face: 0, g: 0 };
    const straight = C.move(B, s, 140), paused = C.move(B, C.move(B, s, 125), 140);
    assert.strictEqual(paused.c, straight.c);
    const e = P.load(Object.assign(B, { level: lv }), s); E.turn(e, 125); E.rest(e); E.turn(e, 140); assert.strictEqual(e.s.char.c, straight.c);
  });
  named('undo gives the shadow back', () => {   // a turn, undone and done again, ends as it did: reachable states of all levels, and every one where the remembered shadow is not the one a fresh look finds
    const G = require('./gen.js'), every = process.argv.includes('--all-edges') ? 7 : 61, seen = { all: 0, you: 0, her: 0 };
    const snap = (e) => JSON.stringify([e.s.grid.map((row) => row.join('')), e.s.char, e.s.her, e.s.face, e.angle, e.mode, e.pressed, e.won, e.src, e.herSrc]);
    let i = 0;
    for (const lv of LEVELS) {
      const pr = G.prep(lv), B = { grids: pr.G, level: lv }, g = G.explore(pr);
      for (const [k, s] of g.nodes) {
        const own = s.src != null || s.hsrc != null;
        if (g.wins.has(k) || (i++ % every && !own)) continue;
        if (s.src != null) seen.you++; if (s.hsrc != null) seen.her++;
        const e = P.load(B, s), was = snap(e);
        for (const x of [...C.ANGLES.filter((a) => a !== s.a).map((a) => ['a', a]), ['r'], ['f'], ['c']]) {
          const no = E.act(e, x).no, first = snap(e);
          if (!e.undo.length) { assert.ok(no); continue; }
          E.act(e, ['u']); assert.strictEqual(snap(e), was, `${lv.id} ${k}: undo of ${x}`);
          E.act(e, x); assert.strictEqual(snap(e), first, `${lv.id} ${k}: ${x} again`);
          E.act(e, ['u']); seen.all++;
        }
      }
    }
    assert.ok(seen.you > 100 && seen.her > 10, JSON.stringify(seen));
    const T = require('./trace-cases.js').filter((k) => k.again), end = (k, forget) => {
      const e = E.create(byId(k.level)); k.do.slice(0, -1).forEach((x) => E.act(e, x));
      if (forget) e.src = e.herSrc = null;
      E.act(e, k.do[k.do.length - 1]); return snap(e);
    };
    for (const id of ['take16', 'bend', 'late', 'stoneRain', 'pressedFlower']) assert.ok(T.some((k) => k.level === id), id);
    assert.ok(T.some((k) => k.name === 'her'));
    for (const k of T) {
      const e = E.create(byId(k.level)); k.do.slice(0, -2).forEach((x) => E.act(e, x));
      assert.strictEqual(end(k, false), snap(e), `${k.level} ${k.name}`); assert.notStrictEqual(end(k, true), snap(e), `${k.level} ${k.name}: the case tells them apart`);
    }
  });
  named('every refusal and death has its text', () => {   // what the page says (i18n.js refusal, DEATHS), in all four languages, for everything the engine answers on any level
    const fs = require('fs'), path = require('path'), G = require('./gen.js'), ctx = { window: {}, localStorage: { getItem: () => null }, navigator: { languages: ['en'] } };
    require('vm').runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'i18n.js'), 'utf8'), ctx);
    const { refusal, death, DEATHS, strings } = ctx.window.I18N, seen = new Set(), silent = ['won', 'empty', 'crease:single'];   // nothing to say: the level is over, there is nothing to undo, a book without a third page has no such button
    const has = (key, from) => { for (const l of ['zh', 'en', 'ja', 'ko']) assert.ok(typeof strings[l][key] === 'string' && strings[l][key], `${l} has no text ${key} (${from})`); };
    const no = (x, how, shut) => { if (!x || silent.includes(x)) return; seen.add(how ? `${how} ${x}` : x); const { key, why } = refusal(x, how, shut); has(key, x); if (why) has(why, x); };
    // `flap:her` is told in two ways (main.js flapWhy), and logic.js must know which
    const her = (e, x) => { if (x !== 'flap:her') return x; const why = { stone: 'flap:herStone', cover: 'flap:herCover' }[L.flapBlock(e.s, e.s.her)]; assert.ok(why, 'flap:her for no reason'); return why; };
    let i = 0;
    for (const lv of LEVELS) {
      const pr = G.prep(lv), B = { grids: pr.G, level: lv };
      for (const s of G.explore(pr).nodes.values()) {
        if (i++ % 41) continue;
        const shut = s.a >= L.FOLD_MIN, at = () => P.load(B, s);
        for (const [c, r] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) no(E.step(at(), c, r).no, 'step');
        for (let r = 0; r < pr.h; r++) for (let c = 0; c < L.vw(at().s); c++) no(E.walk(at(), { c, r }).no, 'tap', shut);
        for (const a of [0, 100, 130, 180]) { const e = at(), r = E.turn(e, a); no(her(e, r.no)); for (const x of [...r.ev, ...E.rest(e).ev]) if (x.type === 'die') { assert.ok(DEATHS[x.cause], x.cause); has(DEATHS[x.cause], x.cause); } }
        no(E.flip(at()).no); { const e = at(); no(her(e, E.crease(e).no)); }
        if (L.trifold(at().s) && s.face !== 2 && s.a === 0) { const e = at(); E.crease(e); for (const [c, r] of [[1, 0], [0, 1]]) { no(E.step(e, c, r).no, 'step'); no(E.walk(e, { c: 0, r: 0 }).no, 'tap'); } no(her(e, E.turn(e, 180).no)); no(her(e, E.crease(e).no)); no(E.step(e, 1, 0).no, 'step'); E.turn(e, 90); no(her(e, E.crease(e).no)); }
      }
    }
    // the ones the source can give, whether the sample met them or not
    for (const x of ['edge', 'stone', 'card', 'door', 'gap', 'crease', 'together', 'folded', 'aside']) { no(x, 'step'); no(x, 'tap', false); no(x, 'tap', true); }
    for (const x of ['flap:stone', 'flap:cover', 'flap:gap', 'flap:herStone', 'flap:herCover', 'crease:bookFirst', 'crease:flapFirst', 'flip:open', 'flip:leaf', 'flip:single']) no(x);
    for (const x of ['off', 'glue', 'stone', 'fell', 'melt', 'herFell', 'herStone', 'herGlue', 'herOff', 'herMelt']) has(DEATHS[x], x);
    for (const [x, w] of [['stone', 'crushed'], ['fell', 'fell'], ['melt', 'melted'], ['glue', 'crushedGlue'], ['off', 'fellOff']]) { assert.deepStrictEqual([death(x, false), death(x, true)], [w, w + '.over']); has(w + '.over', x); }   // with her the whole level starts over, and it says so
    const over = { zh: /整关重来$/, en: /The level starts over\.$/, ja: /このステージは最初から$/, ko: /이 단계는 처음부터 다시 해요$/ };
    for (const x of Object.keys(DEATHS)) for (const l of Object.keys(over)) { assert.match(strings[l][death(x, true)], over[l], `${l} ${x}`); if (!x.startsWith('her')) assert.doesNotMatch(strings[l][death(x, false)], over[l]); }   // hers and yours, in the same words
    for (const k of ['crushedFlip', 'covered', 'coveredKeys', 'cantReachWhy']) has(k, 'page');
    assert.ok(seen.has('tap together') && seen.has('step together'), [...seen].join());
    assert.strictEqual(seen.size, 28, [...seen].join());   // 9 for a step, 9 for a tap, 10 for the third page, the creases and the turn: a new reason is added to the lists above
  });
  named('N2 the opening shadow catches', () => {   // river: the press crushed the ice under you; at 150° a shadow lies there
    const lv = { map: ['Sx.--.~.'], lamp: 'L' }, B = C.grids(lv); B.level = lv;
    const s = { c: 6, r: 0, a: 180, face: 0, g: B.press(0, 0) }, e = P.load(B, s), r = E.turn(e, 150);
    assert.strictEqual(B.grids[s.g][0][6], '-'); assert.ok(!types(r).includes('die'));
    const n = C.move(B, s, 150); assert.deepStrictEqual([n.c, n.r], [e.s.char.c, e.s.char.r]);
  });
  named('N3 a meeting in mid-turn wins', () => {
    const lv = { map: ['-.---.xG', 'S.......'], reply: true }, B = C.grids(lv); B.level = lv;
    const s = { c: 1, r: 0, a: 130, face: 0, g: 0, hc: 2, hr: 0 }, e = P.load(B, s); E.turn(e, 180);
    assert.strictEqual(e.won, true); assert.strictEqual(C.isWin(B, C.move(B, s, 180)), true, 'the solver: the turn past it is a win too');
  });
  named('N4 ride, then the third page stops', () => {   // refused only where it would come down on you: before that you ride, and may fall
    const lv = { map: ['S----x--.-x-'], trifold: true }, { B, s, e } = world(lv, { c: 3, a: 110, face: 2 });
    assert.deepStrictEqual(types(E.turn(e, 180)), ['slide', 'die']); assert.strictEqual(C.move(B, s, 180), null, 'the solver: a death, not a refusal');
    const on = world({ map: ['S----x--.-.-'], trifold: true }, { c: 6, a: 110, face: 2 }), no = E.turn(on.e, 180);   // on its paper over a stone: refused, and you stand
    assert.deepStrictEqual([types(no), no.no, on.e.angle], [[], 'flap:stone', 150]); assert.strictEqual(C.move(on.B, on.s, 180), undefined);
  });
  named('N5 pathBlock says together', () => {   // wax19 sealed: the wax is the step you are refused, not the stone beside it
    const s = L.create(byId('wax19')); L.stamp(s); s.char = { c: 7, r: 0 }; s.her = { c: 2, r: 1 };
    assert.deepStrictEqual(L.pathBlock(s, { c: 0, r: 0 }, 'open', new Map()), { why: 'together', c: 4, r: 1 });
  });
  named('a stone sealed to wax is a stone', () => {   // her answer would land on the wax, but your way is not open
    const s = L.create({ map: ['S..s....', '......G.'], reply: true }); s.grid[0][3] = 'w'; s.grid[0][4] = 'x'; s.char = { c: 5, r: 0 }; s.her = { c: 2, r: 0 };
    assert.strictEqual(L.together(s, 5, 0, { c: 4, r: 0 }, 'open', new Map()), true);
    assert.deepStrictEqual(L.stepBlock(s, s.char, -1, 0, 'open', new Map()), { why: 'stone', c: 4, r: 0 });
    s.grid[0][4] = '.'; assert.strictEqual(L.stepBlock(s, s.char, -1, 0, 'open', new Map()).why, 'together', 'on paper it is the beat');
  });
  // A sealed pair is two squares of the paper. The third page unfolded from between them, or folded in between, parts them: the seal does
  // nothing then, touches no other page, and holds again when they face each other again.
  const third = (e, a) => { for (const x of [['c'], ['a', a], ['c']]) assert.ok(!E.act(e, x).no, `the third page to ${a}`); }, shut = (e) => { E.act(e, ['a', 180]); E.act(e, ['a', 0]); };
  const ways = (e) => E.steps(e).map((n) => n.c + ',' + n.r), pair = (e, r = 0) => [...Array(L.vw(e.s)).keys()].filter((c) => L.sealedAt(e.s, c, r));
  named('the seal stays on the page it was made on: first20', () => {   // as it was reported: the wax took the third page's paper, and the right page's gap said it was sealed
    const e = E.create(byId('first20')); third(e, 180); shut(e);
    assert.deepStrictEqual([e.s.grid[2][3], pair(e, 2)], ['W', [3, 4]], 'sealed to the third page (map column 11)');
    third(e, 0); assert.deepStrictEqual([e.s.face, e.s.grid[2][3], e.s.grid[2][4], pair(e, 2)], [0, 'W', '-', []], 'unfolded: a gap no wax ever touched');
    third(e, 180); assert.deepStrictEqual(pair(e, 2), [3, 4], 'folded back, it is still sealed');
  });
  named('no way across onto a page the wax never touched', () => {
    const e = E.create({ map: ['..Ss........', '-----------G'], trifold: true }); third(e, 180); shut(e); E.act(e, ['s', 1, 0]);
    assert.ok(ways(e).includes('4,0'), 'over the wax onto the third page'); third(e, 0);
    assert.deepStrictEqual([ways(e), E.act(e, ['s', 1, 0]).no], [['2,0'], 'crease'], 'the right page has paper there, and no way to it');
    third(e, 180); assert.ok(ways(e).includes('4,0'), 'and folded back there is one again');
  });
  named('nor onto the third page folded in between', () => {
    const e = E.create({ map: ['..Ss........', '-----------G'], trifold: true }); shut(e); E.act(e, ['s', 1, 0]);
    assert.deepStrictEqual([e.s.grid[0][3], pair(e)], ['w', [3, 4]], 'sealed to the right page'); third(e, 180); shut(e);
    assert.deepStrictEqual([e.s.grid[0][3], pair(e), ways(e)], ['w', [], ['2,0']], 'the third page lies over the mate, and another press does not seal it anew');
    third(e, 0); assert.ok(ways(e).includes('4,0'), 'taken away again');
    const hole = E.create({ map: ['..Ss.......-', '...........G'], trifold: true }); shut(hole); third(hole, 180); assert.deepStrictEqual(pair(hole), [3, 4], 'through a hole of the third page the two still face each other');
  });
  named('wax on the right and on the third page', () => {
    const sealedTo = (map, how) => { const e = E.create({ map: [map, 'S.........G.'], trifold: true }); for (const x of how) E.act(e, x); return e; }, flap = [['c'], ['a', 180], ['c']];
    for (const [map, how, c, letter, mate] of [
      ['....s.......', [['a', 180]], 4, 'w', 3], ['....s.......', flap, 4, 'W', 11],            // the right page's: to the left page, to the third page
      ['...........s', [...flap, ['a', 180]], 11, 'W', 4], ['....-......s', [...flap, ['a', 180]], 11, 'W', 4],   // the third page's: folding it in is a press already
    ]) { const e = sealedTo(map, how); assert.deepStrictEqual([e.s.grid[0][c], L.waxMate(e.s, c, letter)], [letter, mate], map + how.length); }
    const e = sealedTo('....s.......', flap); assert.deepStrictEqual(pair(e), [], 'shut on each other, those two are one layer to the left page'); E.act(e, ['c']); assert.deepStrictEqual(pair(e), [0, 7], 'in the third page’s own view they are the pair');
    for (const [c, t, m] of [[3, 'w', 4], [3, 'W', 11], [11, 'w', 3], [11, 'W', 4], [0, 'W', 8], [7, 'W', 8]]) assert.strictEqual(L.waxMate({ w: 12 }, c, t), m);
  });
  named('parted, a sealed stone shades and presses again, and nobody meets there', () => {
    const lv = { map: ['...s.......x', 'S..........G'], trifold: true }, dark = (e) => { let n = 0; for (const a of [120, 140]) { E.act(e, ['a', a]); n += E.shade(e).size; } E.act(e, ['a', 0]); return n; };
    const e = E.create(lv); third(e, 180); assert.ok(dark(e) > 0); shut(e); assert.strictEqual(dark(e), 0, 'the wax shuts out the light');
    third(e, 0); assert.ok(dark(e) > 0, 'its stone out in the open casts a shadow'); third(e, 180); assert.strictEqual(dark(e), 0);
    e.s.char = { c: 3, r: 0 }; assert.ok(!types(E.act(e, ['a', 180])).includes('die'), 'the roof');
    const o = E.create(lv); shut(o); assert.strictEqual(o.s.grid[0][3], 'w'); third(o, 180); o.s.char = { c: 3, r: 0 }; assert.ok(types(E.act(o, ['a', 180])).includes('die'), 'sealed to the right page, the third page’s stone comes down as on any paper');
    const m = E.create({ map: ['..Ss.......G'], trifold: true, reply: true }); third(m, 180); shut(m); m.won = false; m.s.char = { c: 3, r: 0 }; m.s.her = { c: 4, r: 0 };
    assert.strictEqual(L.isWin(m.s, 'open'), true, 'you on the wax, she on its mate'); assert.strictEqual(L.isWin({ ...m.s, face: 0 }, 'open'), false, 'she on the right page: another square');
  });
  named('sealed to the third page, the right page’s stone shades as any stone', () => {
    const e = E.create({ map: ['...s........', 'S..........G'], trifold: true }), dark = () => { let n = 0; for (const a of [120, 140]) { E.act(e, ['a', a]); n += E.shade(e).size; } E.act(e, ['a', 0]); return n; };
    third(e, 180); shut(e); assert.deepStrictEqual([e.s.grid[0][3], pair(e)], ['W', [3, 4]]); third(e, 0);
    e.s.grid[0][4] = 'x';   // a stone that came there later: one drawn there would show through the third page's paper and be the mate itself
    assert.ok(dark() > 0, 'the square facing the wax now is not the one it is stuck to');
  });
  named('parted, the two squares take you both at once', () => {   // it is the wax that takes one at a time
    const s = L.create({ map: ['..Ss.G......', '............'], trifold: true, reply: true }); s.grid[0][3] = 'W'; const both = () => L.together(s, 2, 0, { c: 3, r: 0 }, 'open', new Map());
    s.face = 3; assert.strictEqual(both(), true, 'facing each other'); s.face = 0; assert.strictEqual(both(), false, 'parted');
    assert.ok(L.neighbours(s, s.char, 'open', new Map()).some((n) => n.c === 3 && n.r === 0), 'and the step is not refused');
  });
  named('the seal in a book of three pages that turns over', () => {   // no level has one: left | right, and turned, left | third
    const board = (map, face) => { const s = L.create({ map: [map, 'S.........G.'] }); s.face = face; L.seal(s); return s; }, on = (s, face) => [0, 1, 2, 3, 4, 5, 6, 7].filter((c) => L.sealedAt({ ...s, face }, c, 0));
    for (const [map, face, c, letter, mate] of [['.s..........', 0, 1, 'w', 6], ['......s.....', 0, 6, 'w', 1], ['.s..........', 1, 1, 'W', 10], ['..........s.', 1, 10, 'w', 1]]) {
      const s = board(map, face); assert.deepStrictEqual([s.grid[0][c], L.waxMate(s, c, letter)], [letter, mate], `${map}, face ${face}`);
      assert.deepStrictEqual([on(s, face), on(s, 1 - face)], [[1, 6], []], `${map}, face ${face}: holds there, and not with the book turned over`);
    }
  });
  named('taking the third page’s crease can be the meeting', () => {   // you on the third page's wax, she on the right page's square it is stuck to; laid flat, their own crease between them. The solver used to turn the page first
    const lv = { map: ['......G.WS..', '............'], trifold: true, reply: true }, B = C.grids(lv), s = { c: 8, r: 0, a: 0, face: 0, g: 0, hc: 7, hr: 0 };
    for (const a of C.ANGLES) { const n = C.flapOf(B, s, a); assert.deepStrictEqual([n.face, n.a, n.c, n.hc, C.isWin(B, n)], [2, 0, 4, 3, true], `on the way to ${a}`); }
    const n = C.solve(lv); assert.deepStrictEqual([n.cost, n.walk], [0, 1], 'one step, no turn'); assert.ok(C.survives(lv, n.path));
    const d = P.throughDeaths(lv, C.ANGLES); assert.deepStrictEqual([d.turns, d.steps], [0, 1], 'as in the game');
    const p = require('./gen.js'), g = p.explore(p.prep(lv)), best = p.bestPath(g); assert.deepStrictEqual([best.par, best.steps], [0, 1], 'and in the other search');
    const out = P.run([lv, { ...lv, map: ['.......GW...', 'S...........'] }], {}); assert.deepStrictEqual(out.bad, []); assert.ok(out.edges > 1000);
  });
  named('N6 the third page over the letter is no win', () => {   // hole (12-2): two turns and four steps must not do it
    const e = E.create(byId('hole'));
    for (const x of [['s', 0, 1], ['w', 6, 1], ['c'], ['a', 180], ['c']]) E.act(e, x);
    assert.strictEqual(e.won, false);
    const m = E.create({ map: ['----G------S'], trifold: true }); E.act(m, ['c']); E.act(m, ['a', 180]); assert.strictEqual(m.won, false, 'you on the third page, folded over the letter');
  });
}
{
  // tools/build-vol5.js: the page with volume five alone. Saved progress is a list of level numbers, so their order is fixed; a new level goes at the end
  const fs = require('fs'), path = require('path'), { html, files } = require('./build-vol5.js').page(), LEVELS = require('../levels.js');
  for (const f of ['logic.js', 'tools/engine.js', 'levels.js', 'main.js', 'i18n.js', 'style.css']) assert.ok(files.includes(f), `the volume five page loads ${f}`);
  for (const f of files) assert.ok(fs.existsSync(path.join(__dirname, '..', f)), f);
  assert.ok(html.indexOf('src="levels.js"') < html.indexOf('LEVELS.push(...k)') && html.indexOf('LEVELS.push(...k)') < html.indexOf('src="main.js"'));
  assert.deepStrictEqual(LEVELS.filter((l) => l.chapter >= 17 && !l.optional).map((l) => l.id).slice(0, 24), ['turn17', 'ride17', 'shut17', 'over17', 'kept17', 'ferry18', 'swap18', 'odd18', 'brake18', 'look18', 'wax19', 'pass19', 'dark19', 'once19', 'roof19', 'far19', 'carry19', 'near20', 'under20', 'before20', 'block20', 'last20', 'first20', 'send20']);
}
console.log('rule tests passed');

// The solver against the engine (tools/parity.js): every edge the solver explores ends in the same state in the game. A sample of the states
// here; `node tools/test.js --all-edges` replays every edge of every level (CI).
{
  const P = require('./parity.js'), C = require('./check.js'), LEVELS = require('../levels.js');
  const all = process.argv.includes('--all-edges'), every = all ? 1 : 16, out = { edges: 0, states: 0, bad: [] };
  P.run(LEVELS, { angles: C.ANGLES, every }, out); P.run(LEVELS, { angles: C.STEPPED, every }, out);
  assert.strictEqual(out.bad.length, 0, `solver and engine disagree on ${out.bad.length} edges, the first: ${JSON.stringify(out.bad[0], null, 1)}`);
  // design-hard-pass.md §8.3 (D7): solver and engine agree on her being crushed as the book closes, on the board it was reported for
  // no road through a death is shorter than the solver's (volume five; `press` and `jump` of the shipped volumes still have one)
  const LV5 = LEVELS.filter((l) => l.chapter >= 17), cost = (lv) => { const { acts } = require('./trace.js').solution(lv, C.ANGLES); return [acts.filter((x) => x[0] === 'a').length, acts.filter((x) => x[0] === 's' || x[0] === 'w').length]; };
  for (const lv of all ? LV5 : LV5.filter((l) => l.id === 'roof19')) {
    const got = P.throughDeaths(lv, C.ANGLES), [turns, steps] = cost(lv);
    assert.deepStrictEqual([got.turns, got.steps], [turns, steps], `${lv.id}: won in ${got.turns} turns and ${got.steps} steps with ${got.deaths} deaths, the solver needs ${turns} and ${steps}: ${JSON.stringify(got.acts)}`);
  }
  const d7 = P.run([{ id: 'd7', map: ['---Gx-S.', '--.--x..', '-.-x--.x'], reply: true }], { angles: C.ANGLES });
  assert.strictEqual(d7.bad.length, 0, 'D7: every edge of the board, no disagreement');
  console.log(`solver = engine on ${out.edges} edges (${all ? 'all' : `1 state in ${every}`})`);
}
