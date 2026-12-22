// The obvious roads that must not work (docs/design-ch17.md … design-ch20.md, "显眼的路为什么死"), as inputs with the outcome they must have.
// tools/trace.js writes them into vol5.jsonl as `<level>#neg:<name>`, and checks them (--self, and whenever it writes).
// `<level>#undo:<name>`: a turn, undone and done again, ends as it did, because undo brings back whose shadow carries you, or her.
// The last ones (`<level>#case:<name>`): events no other trajectory shows, or hardly any. They stand at the end of the file, after every level.
//   do      actions, docs/trace-format.md `x` (fold angles: 0 flat … 180 shut)
//   ends    the outcome `o` of the last action; every action before it is 'ok' unless `also` says otherwise
//   also    { index: outcome } for actions before the last
//   her     where she stands at the end [c, r]
//   shows   the last event of the last action (docs/trace-format.md §5), without its squares
//   again   true: the last three actions are a turn, undo, the same turn; both turns must leave the same state
//   added   true: a `case:`
//   deadEnd true: from the end the level cannot be won any more (asked of the solver)
'use strict';
const s = (dc, dr) => ['s', dc, dr], a = (deg) => ['a', deg];
const L = s(-1, 0), R = s(1, 0), U = s(0, -1), D = s(0, 1);
// `to` leads to where the shadow remembered is not the one a fresh look finds, and `turn` tells them apart
const w = (c, r) => ['w', c, r], C = ['c'];
const shown = (level, name, to, ends, shows, also) => ({ level, name, added: true, do: to, ends, shows, also });
// the same two boards for a step and for a tap
const PASS = [R, U, U, a(180), L, a(115), D, R, R, a(100)], FAR = [L, U, U, R, a(180), U, D, R, a(140), R, a(105)], ROOF = [a(125), D, a(150), L, R, U, a(180), a(130), L, U, D, R];
const RIDE = [R, R, L, a(115), L, a(0), R, R, D, D, a(180), R, a(115), D], LAST = [D, a(140), R, U, a(0), C, a(180), C, a(180), D];
const again = (level, name, to, turn, ends = 'ok') => ({ level, name, again: true, do: [...to, turn, ['u'], turn], ends, also: { [to.length]: ends } });

module.exports = [
  { level: 'turn17', name: 'towards-her', do: [R, R, a(180), L, R, R], ends: 'no:edge', deadEnd: false },   // walking towards her carries the distance along: shut, one stack apart, she keeps step until the edge
  { level: 'ferry18', name: 'close-from-30', do: [U, a(150), R, R, a(180)], ends: 'dead:herFell' },   // 18-1: she stands on the shadow at 30°; closing from there puts it out under her
  { level: 'wax19', name: 'no-seal-no-crossing', do: [D, R], ends: 'no:crease' },   // 19-1: before the first press the wax is only paper
  { level: 'roof19', name: 'first-close-on-wax', do: [a(180)], ends: 'dead:herStone' },   // 19-5: the press that seals still presses
  { level: 'carry19', name: 'seal-first', do: [R, D, D, R, a(180), a(120), L, U, D, R], ends: 'ok', her: [4, 0], deadEnd: true },   // 19-7: sealed first, the stone that was her ferry casts no shadow any more
  { level: 'under20', name: 'fold-over-a-stone', do: [['c'], a(180), a(0), ['c'], R, ['c'], a(180)], also: { 1: 'no:flap:her' }, ends: 'no:flap:her' },   // 20-2: the third page does not fold her onto a stone: it stops at 150°, and one step to the right she is over the other stone
  { level: 'first20', name: 'same-beat', do: [['c'], a(180), ['c'], a(180), R, a(130), R, R, D], ends: 'no:together' },   // 20-6: both into the sealed pair in one beat
  { level: 'send20', name: 'close-lying-flat', do: [a(180)], ends: 'dead:herOff' },   // 20-7: the third page swings out past the left page, with her on it
  again('stoneRain', 'you', [U, U, R, R, D, a(180), L, a(125), D, R, R, a(100), U, U, U, a(110)], a(100)),   // forgotten: you fall
  again('pressedFlower', 'you', [a(130), L, D, L, D, D, D, R, a(120), U, U, a(110)], a(100)),   // forgotten: you fall
  again('twolamps', 'you', [a(180), a(125), U, U, U, R, a(140)], a(125)),   // forgotten: another square
  again('late', 'you', [a(100), U, R, U, R, R, D, a(0), a(110), D, a(125)], a(110)),   // forgotten: you fall
  again('settle', 'you', [a(180), U, U, L, L, L, a(125), R, R, D, a(140)], a(125)),   // forgotten: another square
  again('bend', 'you', [R, R, D, D, L, a(180), R, a(120), U, U, a(100)], a(120)),   // forgotten: the ice melts under you
  again('take16', 'you', [a(125), L, U, U, a(140)], a(110), 'dead:fell'),   // forgotten: you live
  again('ride17', 'her', [a(120), R, R, L, L, a(125)], a(120)),   // forgotten: another square
  again('ride17', 'you', [a(120), R, R, L, L, a(0), R, R, D, D, a(180), R, a(120), D, a(125)], a(120)),   // forgotten: another square
  again('block20', 'you', [['c'], a(180), ['c'], a(125), R, a(110)], a(100)),   // forgotten: you fall
  again('last20', 'you', [a(120), D, R, a(100)], a(120)),   // forgotten: another square

  // someone dies, and the level starts over
  shown('shut17', 'her-shadow-goes', [D, D, R, D, U, a(130), L, a(0)], 'dead:herFell', 'die:herFell'),   // she rides a shadow; laid flat there is none
  shown('kept17', 'her-glue', [a(130), R, a(0), a(115), L, a(130), L, D, U, R, a(0), a(180)], 'dead:herGlue', 'die:herGlue'),   // the glue under her pulls the stone up
  shown('once19', 'her-glue', [U, D, a(180)], 'dead:herGlue', 'die:herGlue'),
  shown('shut17', 'her-shadow-goes-leaning', [D, D, R, D, U, a(130), L, a(100)], 'dead:herFell', 'die:herFell'),   // the book was to stay leaning: it lies flat
  shown('odd18', 'her-shadow-goes-leaning', [U, R, a(180), a(140), L, a(100)], 'dead:herFell', 'die:herFell'),
  shown('carry19', 'her-shadow-goes-leaning', [R, a(105), D, a(100)], 'dead:herFell', 'die:herFell'),
  shown('look18', 'her-ice-melts', [U, R, a(100)], 'dead:herMelt', 'die:herMelt'),   // at the rest. The ice is back, and nothing freezes
  shown('look18', 'your-ice-melts', [U, R, a(180), D, a(100)], 'dead:melt', 'die:melt'),
  shown('roof19', 'closed-on-her', [a(180), D, U, a(0), D, L, U, U, D, L, R, D], 'ok', 'herWait', { 0: 'dead:herStone' }),   // these moves won in two turns while a death left the book shut and the wax stuck
  shown('last20', 'you-off-the-book', [...LAST, a(0), C, a(0), C, a(180)], 'dead:off', 'die:off'),
  shown('send20', 'you-off-the-book', [C, a(180), C, a(180), L, a(0), C, a(0), C, a(180)], 'dead:off', 'die:off'),
  // a shadow, or a crane, brings you together: a win with the book open or leaning (only the cranes: as it shuts)
  shown('ride17', 'slide-to-her', [...RIDE, a(0)], 'win', 'slide'),
  shown('ride17', 'she-slides-to-you', [...RIDE, R, a(0)], 'win', 'herSlide'),
  shown('ferry18', 'slide-to-her', [a(180), R, a(125), L, U, U, a(150), R, a(0), a(150), L, a(0)], 'win', 'slide'),
  shown('ferry18', 'she-slides-to-you', [a(180), R, a(150), R, a(125), L, L, U, U, L, U, D, a(0)], 'win', 'herSlide'),
  shown('odd18', 'carried-to-her', [U, R, a(180), a(140), L, D, D, D, a(105), U, U, U, R, R, a(180)], 'win', 'carry'),
  shown('odd18', 'she-is-carried-to-you', [U, R, a(180), L, L, R, R, R, D, D, a(105), D, a(140), L, U, L, a(180)], 'win', 'herCarry'),
  shown('pass19', 'slide-to-her', [R, U, U, a(180), L, a(115), D, D, U, R, R, D, a(180), L, U, a(0), U, a(180), L, a(100), D, R, a(115), R, a(130)], 'win', 'slide'),
  shown('pass19', 'she-slides-to-you', [R, U, U, a(180), L, a(115), D, D, U, R, R, D, a(180), L, U, a(0), U, a(180), L, a(100), D, R, a(130)], 'win', 'herSlide'),
  shown('carry19', 'she-slides-onto-the-mate', [R, D, a(105), D, R, a(180), a(115), L, U, D, a(100), R, a(125)], 'win', 'herSlide'),   // you wait on the wax
  shown('first20', 'slide-to-her', [C, a(180), C, a(180), R, a(105), R, R, U, D, L, R, U, a(140), a(105), D, a(140)], 'win', 'slide'),
  shown('first20', 'she-slides-to-you', [C, a(180), C, a(180), R, a(105), R, R, U, D, L, R, U, a(140), a(105), D, L, a(140)], 'win', 'herSlide'),
  // the same square with the book open
  shown('ride17', 'step-to-her-open', [...RIDE, a(130), R], 'win', 'her'),
  shown('ride17', 'tap-to-her-open', [...RIDE, a(130), w(2, 2)], 'win', 'her'),
  shown('first20', 'met-in-the-other-view', [C, a(180), C, a(180), R, a(0), R, C, a(0), C, a(100), R, D, a(0), C, a(180), C], 'win'),   // the third page let go of, folded: you on the wax, she on its mate
  // both into the sealed pair in one beat
  shown('wax19', 'same-beat-tap', [D, a(180), a(0), R, R, R, R, w(0, 0)], 'no:together'),
  shown('pass19', 'same-beat', [...PASS, U], 'no:together'),
  shown('pass19', 'same-beat-tap', [...PASS, w(0, 0)], 'no:together'),
  shown('far19', 'same-beat', [...FAR, U], 'no:together'),
  shown('far19', 'same-beat-tap', [...FAR, w(0, 0)], 'no:together'),
  shown('far19', 'same-beat-on-the-way', [...FAR, D, w(3, 0)], 'no:together', 'her'),   // the tap walks one square, she answers it, and now the next step would be the same beat
  shown('first20', 'same-beat-tap', [C, a(180), C, a(180), R, a(105), w(3, 2)], 'no:together'),
  shown('send20', 'same-beat', [C, a(180), C, a(180), a(0), U, L, C, a(0), C, L, C, a(180), C, L], 'no:together'),
  shown('send20', 'same-beat-tap', [C, a(180), C, a(180), a(0), w(0, 0)], 'no:together'),
  // a stone sealed to wax is a stone
  shown('roof19', 'sealed-stone', [...ROOF, U], 'no:stone'),   // her answer would land on the wax: still the stone, not `together`
  shown('roof19', 'sealed-stone-tap', [...ROOF, w(6, 1)], 'no:stone'),
  shown('roof19', 'sealed-stone-in-the-way', [...ROOF, w(6, 0)], 'no:stone'),
  shown('pass19', 'sealed-stone-tap', [R, U, U, a(180), L, a(0), w(3, 0)], 'no:stone'),
  // the third page will not fold
  shown('near20', 'fold-onto-her', [R, R, R, D, C, a(180), C, U, C, a(0), C, D, C, a(180)], 'no:flap:her'),
  shown('before20', 'fold-onto-her', [C, a(180)], 'no:flap:her'),
  shown('block20', 'fold-onto-her', [a(110), D, a(0), C, a(180)], 'no:flap:her'),
  shown('send20', 'fold-onto-her', [U, L, C, a(180)], 'no:flap:her'),
  shown('last20', 'fold-onto-her-after-a-ride', [...LAST, U, a(0), C, a(125), D, D, R, R, a(180)], 'no:flap:her', 'slide'),   // the shadow carries you on the way to where it stops
  shown('last20', 'fold-its-paper-onto-you', [...LAST, U, a(0), C, a(0), D, a(180)], 'no:flap:cover'),
  shown('last20', 'fold-you-onto-a-stone', [...LAST, a(0), C, a(0), L, a(180)], 'no:flap:stone'),
  shown('send20', 'fold-you-onto-a-stone', [C, a(180), C, a(180), L, a(0), C, a(0), U, a(180)], 'no:flap:stone'),
  shown('near20', 'tap-the-third-page-folded', [D, C, a(180), C, a(180), U, a(0), C, a(0), C, a(180), w(8, 0)], 'no:edge'),   // the shut book has no such column
];
