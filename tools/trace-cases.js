// The obvious roads that must not work (docs/design-ch17.md … design-ch20.md, "显眼的路为什么死"), as inputs with the outcome they must have.
// tools/trace.js writes them into vol5.jsonl as `<level>#neg:<name>`, and checks them (--self, and whenever it writes).
// The last ones (`<level>#undo:<name>`): a turn, undone and done again, ends as it did, because undo brings back whose shadow carries you, or her.
//   do      actions, docs/trace-format.md `x` (fold angles: 0 flat … 180 shut)
//   ends    the outcome `o` of the last action; every action before it is 'ok' unless `also` says otherwise
//   also    { index: outcome } for actions before the last
//   her     where she stands at the end [c, r]
//   again   true: the last three actions are a turn, undo, the same turn; both turns must leave the same state
//   deadEnd true: from the end the level cannot be won any more (asked of the solver)
'use strict';
const s = (dc, dr) => ['s', dc, dr], a = (deg) => ['a', deg];
const L = s(-1, 0), R = s(1, 0), U = s(0, -1), D = s(0, 1);
// `to` leads to where the shadow remembered is not the one a fresh look finds, and `turn` tells them apart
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
];
