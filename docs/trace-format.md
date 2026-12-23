# Trace fixtures: format and engine contract

`node tools/trace.js <dir>` writes `vol1.jsonl` … `vol5.jsonl`: inputs, and what `tools/engine.js` did with each. The native engine replays them (`TraceReplayTests`) and must arrive at the same outcome, events and state after every line. This file is meant to be enough to write that replayer. Plan: letterfold `docs/plan-1.2.md` §3.

Same commit, same bytes. `node tools/trace.js --self` writes nothing and checks the source instead: every level's shortest solution wins in the engine through the solver's own states, and the cases in `tools/trace-cases.js` come out as declared.

## 1. Lines

One JSON object per line, ASCII, `\n` after each. Three kinds:

| Line | Has | Meaning |
|---|---|---|
| header | `v` | first line of the file: `{"v":1,"proto":"<commit>","sub":5}`. `v` format version, `proto` the fold-proto commit (`+changes` appended if its rules, levels or tools were edited and not committed), `sub` the largest sub-step in degrees |
| opening | `t` | a new trajectory. `t` = `<level id>#<name>`; `level` = `{id, map}` plus `lamp`, `trifold`, `thaw`, `reply` when set; `s` = the state before any action. Start a fresh game from `level` |
| action | `x` | one action, applied to the game as the previous line left it |

An action line leaves out what says nothing:

- `x` the action (§2), always there.
- `o` the outcome (§3). **Absent = `"ok"`.**
- `e` the events, in order (§5). **Absent = none.**
- `s` the state after the action (§4). **Absent = the same ten values as on the line before.** The replayer must still compare: nothing may have changed.
- `g` the whole map after the action, an array of rows. **Absent = the map has not changed.** The opening's map is `level.map`.

A trajectory ends at the next opening, at the end of the file, or with the action that wins.

## 2. Actions `x`

Angles are **fold** angles: 0 flat, 90 upright, 180 shut (180 − the physical angle). They are JSON numbers, not always multiples of 5 (one decimal). They belong to the crease in view: the book's, or in face 2 the third page's.

| `x` | The player | Engine |
|---|---|---|
| `["a",deg]` | turns to `deg` and lets go | turn (§6), then rest (§7) — also when the turn was refused or killed someone, and when it was there already |
| `["m",deg]` | is still dragging | turn only: nothing melts or freezes |
| `["s",dc,dr]` | one step | §8 |
| `["w",c,r]` | taps the square at visible column `c`, row `r` | §8 |
| `["f"]` | turns the shut book over | §9 |
| `["c"]` | takes the other crease (trifold) | §9 |
| `["u"]` | undo | §10 |
| `["r"]` | starts again | §10 |

## 3. Outcome `o`

The first that applies: **`win`**, **`dead:<cause>`**, **`no:<reason>`**, `ok`. A turn can hold more than one (a refused fold after a death; a death whose start squares meet as the page shuts, which is a win).

`dead:<cause>` is the first `die:` event of the action:

| You | She | |
|---|---|---|
| `fell` | `herFell` | the shadow went, or a gate lay down |
| `stone` | `herStone` | the closing page's stone |
| `glue` | `herGlue` | the glue underfoot pulled the stone up |
| `off` | `herOff` | the third page lay flat as the book shut |
| `melt` | `herMelt` | the ice underfoot melted at a rest |

`no:<reason>`:

| Action | Reasons |
|---|---|
| `s`, `w` | `edge` `stone` `card` `door` `gap` `crease` `together` (`logic.js` `stepBlock` / `pathBlock`); `folded` `aside` (§8) |
| `a`, `m` | `flap:stone` `flap:cover` `flap:her`: the third page stopped at 150° |
| `f` | `flip:single` `flip:open` `flip:leaf` |
| `c` | `crease:single` (no trifold), `crease:bookFirst`, `crease:flapFirst`, `flap:stone` `flap:cover` `flap:her`, `flap:gap` (the folded leaf has no floor under you) |
| `u` | `empty` |

## 4. State `s`

`[c, r, hc, hr, a, face, gh, sh, nb, flags]`

- `c`, `r`: you, in **visible** columns of the current view (`logic.js` `state.char`; −4…−1 in face 2 = the left page lying aside).
- `hc`, `hr`: she, likewise. −1, −1 on a level without `reply`. (`hc` can be −1 in face 2 too; only `reply` tells the two apart.)
- `a`: fold angle of the crease in view. The turn's exact target, never an accumulated sum: compare for equality.
- `face`: 0 right page, 1 third page turned to face the left one, 2 the third page's own crease, 3 third page folded onto the right one.
- `gh`: hash of the map: its rows (map columns, the third page included, whatever the face), joined with `/`. Sealed wax is `w` or `W`, by the square it is stuck to (§6, the press).
- `sh`: hash of the shadow table at this angle, or **0 when it is empty**. One entry `c,r>src` per shaded square, sorted by `c` then `r` (as numbers), joined with `;`. `src` is the visible column of the stone that casts it, `A` for an open gate, `m` for a square below a mirror (native `Rules.gateSource`, `Rules.mirrorSource`).
- `nb`: the squares one step may land on now, `c,r`, sorted by `c` then `r`, joined with `;`. Empty while walking is refused as `folded` or `aside` (§8), whatever `Rules.neighbours` says. Computed after a win as well.
- `flags`: 1 won · 2 pressed (native `closedOnce`) · 4 the book, or the third page in face 2, is shut (`a` ≥ 155).

Hashes are FNV-1a, 32 bits, over the ASCII bytes: start 2166136261; for each byte xor, then multiply by 16777619 mod 2³². Written as unsigned decimal numbers. Check: `"S..G"` → 174202171.

## 5. Events `e`

Squares are visible columns at the moment of the event. Several squares are joined with `;`.

| Event | |
|---|---|
| `roll:c,r>c,r` + suffix | a loose stone rolled. Suffix: `:s<n>` if it slid over n ice squares, then one of `:w` sank in water, `:i` broke through the last ice, `:f` filled a gap |
| `slide:c,r` | a shadow carried you here |
| `herSlide:c,r` | … her |
| `die:<cause>` | someone died (§3); from here on you, or both of you, stand at home |
| `bleed:n` | wet ink spread over n squares |
| `crack:squares` | ice crushed into gaps |
| `door:c,r>c,r` | key square, door square |
| `ink:c,r>c,r` + `:wet` | ink square, printed square |
| `glue:c,r>c,r` | where the stone was, the glue it is on now |
| `crane:c,r>c,r` + `:g` | the crane flew; `:g` onto glue |
| `crane:c,r:i` | the crane was soaked and stays |
| `freeze:n` | the press froze n squares of water |
| `seal:c,r\|c,r` (a plain bar in the file) | wax, and the square it is stuck to |
| `carry:c,r` | the crane under you carried you here |
| `herCarry:c,r` | … her |
| `melt:squares` | a rest melted these |
| `froze:n` | a rest on the flat book froze n squares |
| `step:c,r` | you stepped here |
| `her:c,r` | she answered with a step to here |
| `herWait` | she could not answer |

A win has no event (`o` says it). Native events without a counterpart are to be left out of the comparison: posture, shade, connection, dead-end, `blocked`, `flipped`, `creased`, `laidFlat` and `flapRefused`.

## 6. A turn

The hinge moves from its angle to the target in sub-steps of at most 5°: `next = min(target, a + 5)` (or `max(target, a − 5)`), so the last may be shorter. No sub-step if it is there already.

**Third page (face 2), before each sub-step whose `next` ≥ 155**, unless won: if it would fold onto a stone under you or its paper onto you (`flapBlock` of you: `stone`, `cover`), else of her (`her`), the target becomes 150 and `next` = 150; if it is at 150 already the turn ends. The outcome is `no:flap:…`.

**In each sub-step**, from `a0` to `a`:

1. After a win: only the angle moves.
2. If exactly one of `a0`, `a` is ≥ 90, the loose stones roll, both of you acting as brakes. The ridden shadows are forgotten.
3. **You.** Crushed or off the book → die. On floor → nothing, forget the ridden shadow. Otherwise you ride: the shadow remembered; if none, the one on your square at `a0` (on the board as it is after the roll), else the one at `a`. `ride` gives the square, or you die (`fell`).
4. **She**, by the same rule, with her own remembered shadow — not judged if you just died.
5. If someone died, both shadows are forgotten and you go home; the turn goes on with this sub-step. **In a trifold, and on every level with `reply`, the level starts again instead: map as drawn, both at home, face 0, angle 0, not pressed, and the turn ends here** (so there is one `die:` in it, and no press after it).
6. If nobody died and someone changed column: win?
7. If the posture changed (open / standing 60–120 / shut ≥ 155): on shutting, the press; then win?

Without `reply`, and not in a trifold, a death does not stop the page. If the home square is under a stone too, `die:` comes again at each further sub-step.

**The press**: wet ink bleeds, ice is crushed, keys / ink / glue square by square, cranes fly, water freezes, wax seals; then the crane under you carries you, then the one under her. In face 2, both are then read again on the folded leaf (`flapOut` folded, then `flapIn` from face 3), with no event. It happens once per shutting: moving a shut book does not press again.

**Sealed wax** is two fixed squares of the paper: the wax and the one it stuck to at its first press. On a trifold a square can face two others, so the letter in the map says which. `c` is the wax's own map column:

| | wax on the left page (0–3) | on the right page (4–7) | on the third page (8–11) |
|---|---|---|---|
| `w` | right page, 7 − `c` | left page, 7 − `c` | left page, `c` − 8 |
| `W` | third page, `c` + 8 | third page, 15 − `c` | right page, 15 − `c` |

There is no other field. A book of two pages only ever has `w`; both letters are floor. (A book of three pages that turns over, no level with wax yet: the left page's `W` and the third page's `w` are 11 − `c`.) The pair counts as sealed only while the wax faces that very square (`logic.js` `sealed`: the map column behind the visible square opposite is the one in the table). While the third page is unfolded from between them, or folded in between, the seal does nothing: no way across, no meeting across it, a stone in it casts its shadow and the press crushes there. Facing again, it holds again. A seal between the right page and the third one holds in the third page's own view (face 2); with the third page folded (face 3) those two lie on each other and it does nothing for the left page. A later press never changes the letter.

The shadow remembered lasts from sub-step to sub-step and from action to action. It is set when you ride, or when a step (yours, or her answer) lands on a square that is only shadow. A step onto floor, a pass through 90°, a death, `f`, `c`, `r`, and a sub-step in which the figure stands on floor or is held by the shut book forget it. `u` brings back the one that was remembered then (§10).

## 7. Rest

Nothing after a win or in face 2. In the lamp window (91 ≤ `a` < 155): the lit page's ice under no shadow melts (`melt:`, row by row, columns ascending). Then, new melt or not: you on water → `die:melt`; else she on water → `die:herMelt`. A death leaves the hinge where it is, except in a trifold and with `reply`: laid out flat as in §6, with the ice as drawn and no `froze:`. At `a` = 0: water freezes back (`froze:`), unless the level has `thaw`.

## 8. Steps and taps

Refused before anything else, in face 2: `no:folded` while the third page is folded down (`a` ≥ 155), `no:aside` while you stand on the left page (`c` < 0). Both apps refuse these in their UI, not in the native `FoldGame`: the replayer does it.

**`s`**: the neighbour whose column is yours + `dc` (shut: whose *stack* is yours + `dc`) and whose row is yours + `dr`. If there is none, the book is not shut, `dr` = 0, `dc` points at the crease and you stand on half of a sealed pair: the other half. If there is none either, `no:` + `stepBlock`.

**`w`**: `findPath` (breadth first; neighbours in the order right, left, down, up, then across the wax), then the path step by step. Each step is checked again as it is taken, because she has moved: if it is refused now the walk ends there with `no:together`, and the steps taken stay. It also ends with a win. A tap on your own square (shut: your stack) is `ok` and does nothing. Without a path: `no:` + `pathBlock`.

**One step**: you move (`step:`), she answers (`her:` or `herWait`), win? A refused step moves nobody.

## 9. Flip, crease

**`f`**: refused per `flipBlock`. The other page presses on the left one. If it crushes you, or her, that is a `die:` and the level starts again under the shut book: map as drawn, face 0, both at home, not pressed, the angle as it is (with `reply` 0, the book flat; no level has both a page to turn and `reply`). Otherwise the press of §6, then win?

**`c`**: from face 0 or 3, only at `a` ≤ 3 (`crease:bookFirst`): face 2, at 0 from face 0 and at 180 from face 3. From face 2, only at `a` ≤ 3 or ≥ 155 (`crease:flapFirst`): face 0 or face 3, at 0. Folded, the refusals of the third page apply here too. You and she are read again in the new view, then win?

## 10. Undo, restart

Every action except `u` first saves map, face, both figures, the shadow each of them rides (§6), angle and the pressed flag. The save is dropped again if the action was refused before anything moved: `f`, `c`, `s` with `no:`, and `w` with `no:` and no `step:`. `a` and `m` always keep it, even when refused or already there; so does `r`.

`u` takes the last save back (also across deaths and restarts), or is `no:empty`. The ridden shadows come back as they were, none if none was remembered: a turn, undone and done again, ends as it did.

**Only in the native app, not in the fixtures** (2026-12-22): an undo that lands on a position which never had its rest owes it that rest (§7: ice melts, water kills). If the owed rest would kill you or her, undo goes on to the position before, in the same press. A cancelled drag returns exactly to where the finger came down. `u` is always exactly one save and no rest. The web page owes no rest after an undo, so it has no such case.

`r`: the level as at its opening, history kept.

## 11. Trajectories

| Name | |
|---|---|
| `best` | the shortest solution (`gen.js` `bestPath`: fewest turns, then fewest steps), one step at a time |
| `s15` | the shortest with turns to multiples of 15° only — the buttons |
| `rnd0`… | a random player: 3 × 60 actions on the levels without `reply`, 8 × 62 on those with it. Odd-numbered ones first follow `best` part of the way. mulberry32, seeded with FNV-1a(level id) + number |
| `neg:<name>` | the obvious road that must not work, from `tools/trace-cases.js` |
| `undo:you`, `undo:her` | a turn, `u`, the same turn, from where the shadow remembered is not the one a fresh look finds (`tools/trace-cases.js`) |
| `case:<name>` | events the others show hardly or not at all, from `tools/trace-cases.js` |
| `walk0`… | 3 × up to 30 actions on each level with `reply`; about a third of them are taps that walk two steps or more. Odd-numbered ones first follow `best` part of the way. mulberry32, seeded with FNV-1a(level id + `#walk`) + number |

The kinds above `case:` stand level by level. `case:` and `walk` stand after them at the end of `vol5.jsonl`, again level by level.

Files by volume: chapters 1–4, 5–8, 9–12, 13–16, 17–20.

## 12. The files

Written with the rules of volume five as they are since 2026-12-22 (A2). The solver and the engine agree on every edge (`tools/parity.js`), so nothing here is provisional. The first line of each file names the commit, so the checksum leaves it out: `tail -n +2 vol1.jsonl | shasum -a 256`.

| File | Lines | Bytes | SHA-256 without the first line, 16 digits |
|---|---|---|---|
| `vol1.jsonl` | 5348 | 322879 | `941b78c80630ecd9` |
| `vol2.jsonl` | 5963 | 376933 | `cf1c57441447349e` |
| `vol3.jsonl` | 4682 | 313840 | `a6bbf1025d065643` |
| `vol4.jsonl` | 3950 | 263165 | `fb66a323c1d12fb6` |
| `vol5.jsonl` | 15022 | 969149 | `89f8554239864f34` |

What A2 changed in them, against the ones written by A1:

- The shut book holds whoever stands on it for as long as `a` ≥ 155, also in a later turn.
- `best` rests at another angle in three shipped levels (same squares, turns and steps): `settle`, third lean 110° instead of 100°; `bend`, last lean 140° instead of 150°; `river`, first lean after the close 140° instead of 150°.
- Undo brings back the ridden shadows; the `undo:` trajectories are new.
- `s15` uses 165° again.
- Over the letter in face 2 is not a win: `isWin` reads that view as an open book.
- `pathBlock`: among blockers equally near the target, `together` comes first, then `door`, `card`, `stone`, `crease`, `gap`.

What the death rule changed (2026-12-22, `design-vol5.md` §1: with `reply` a death starts the level again, §6, §7): 65 of the 252 trajectories in `vol5.jsonl`, 20 of chapter 17, 21 of chapter 18, 24 of chapter 19, each from its first death on. Chapter 20 is all trifolds and does not change. `vol1`–`vol4` are the same bytes.

Added after that (2026-12-22): 47 `case:` and 72 `walk` trajectories, 2670 lines at the end of `vol5.jsonl`. No rule changed with them. `vol1`–`vol4` and everything that was in `vol5.jsonl` keep their bytes: `head -n 12352 vol5.jsonl | tail -n +2 | shasum -a 256` gave `1c3cb74f9a1b27f5` before and after (since the seal has two letters, below, it gives `035b3ab7ec8bb5ca`). A replayer that lists the kinds of trajectory it knows has to learn these two names.

What the seal's second letter changed (2026-12-22, §6): 184 lines of `vol5.jsonl`, in 19 trajectories, all on `first20` and `send20`, and in them only the map: `gh`, and `g` where a line prints the map (`w` → `W`). No action, position, event, shadow or flag. `vol1`–`vol4` are the same bytes. No trajectory here unfolds the third page after a seal and then goes where the old rule had a false bridge, so a replayer passes them with the old rule's moves; the rule itself is tested in `tools/test.js` ("the seal stays on the page it was made on" and the four after it).

How many actions in `vol5.jsonl` show each (before → now):

| | ch. 17 | ch. 18 | ch. 19 | ch. 20 |
|---|---|---|---|---|
| taps that walk two steps or more | 13 → 117 | 19 → 206 | 25 → 271 | 16 → 140 |
| … four or more | 3 → 20 | 7 → 42 | 3 → 24 | 8 → 34 |
| `dead:herFell` | 0 → 2 | 4 → 6 | 3 → 4 | 0 → 0 |
| `dead:herGlue` | 0 → 1 | 0 → 0 | 0 → 2 | 0 → 0 |
| `dead:herMelt` | 0 → 0 | 5 → 6 | 0 → 0 | 0 → 0 |
| `dead:melt` | 0 → 0 | 1 → 3 | 0 → 0 | 0 → 0 |
| `dead:herOff` | 0 → 0 | 0 → 0 | 0 → 0 | 167 → 227 |
| `dead:off` | 0 → 0 | 0 → 0 | 0 → 0 | 36 → 51 |
| won by your slide, book open or leaning | 0 → 1 | 0 → 1 | 0 → 1 | 0 → 1 |
| won by her slide, book open or leaning | 0 → 1 | 0 → 1 | 0 → 2 | 0 → 1 |
| won on the same square, book open or leaning, by a step or tap | 0 → 2 | 6 → 6 | 8 → 10 | 0 → 1 |
| `no:together`, step | 0 → 0 | 0 → 0 | 0 → 2 | 1 → 2 |
| `no:together`, tap | 0 → 0 | 0 → 0 | 0 → 4 | 0 → 2 |
| `no:flap:her` | 0 → 0 | 0 → 0 | 0 → 0 | 48 → 65 |
| `no:flap:cover` | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 1 |
| `no:flap:stone` | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 2 |
