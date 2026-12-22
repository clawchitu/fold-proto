// Levels as data; names, lines and hints live in i18n.js under each id. Each map row is 8 columns: 4 on the left page | 4 on the right page.
// Column c on the right lands on column 7-c on the left when the book closes.
// From chapter 6 a row may be 12 columns: a third page (the back of the right leaf) follows the right page; turned, it faces the left page the same way.
// Legend: - empty  . paper  S start  G goal  x stone  k key  D door  i ink  p pop-up tab
// A stone on the right page casts a shadow onto the left page while the book leans (91°–154°);
// the shadow is walkable and slides towards the stone's mirror cell as the book closes.
// Glue (vol. 2) is walkable paper; when the book closes it pulls the stone facing it onto itself, once.
// tier: the difficulty band the level must meet (tools/check.js GATES: minimal solution length, wrong turns, decoys;
//       docs/difficulty-postmortem.md §6). Vol. 1 was retuned 2026-10-19 (postmortem §6): every chapter's first level
//       is still a ≤ 30 s teach, the second ~1 min, and from the third on each level needs thought (mid → hard → final).
// len:  the measured minimal solution (posture changes + steps); check.js fails if an edit changes it.
// needs: solver flags the level must keep true, so a later edit cannot quietly remove the mechanic it teaches.
const LEVELS = [
  // ---- Chapter 1 「对页」: close = mirror. Stones stay on the left page (no shadows yet). 1-1 teaches; 1-2 ~1 min; 1-3…1-5 are
  // stack-walking puzzles: which stack you close over and which page you are on when you open (postmortem P5).
  {
    id: 'bridge', tier: 'teach', needs: ['needsFold'],
    map: [
      '-S------',
      '-.------',
      '------.-',
      '-.------',
      '-G------',
    ],
  },
  {
    id: 'facing', tier: 'easy', len: 13, needs: ['needsFold'],   // 1-2 · retuned 2026-10-19 (postmortem §6) · start and letter on the same page, the straight stack is walled: which stack do you close over?
    map: [
      '----....',
      '---x.-..',
      '---.-.-.',
      '---xG.-S',
    ],
  },
  {
    id: 'back', tier: 'mid', len: 16, needs: ['needsFold'],   // 1-3 · two closes; the stack walk ends on the far page, one step up, and the second close brings you home
    map: [
      'G---S.--',
      '.--.-.--',
      'x---..-.',
      '----.-..',
      '--.x.-..',
    ],
  },
  {
    id: 'key', tier: 'mid', len: 16, needs: ['needsFold', 'needsKey'],   // 1-4 · the first close opens the door you walk through on the far page; the door at (5,1) has no key in this letter — it is a wall that reads as a door (postmortem §6, to revisit)
    map: [
      '---G-.-.',
      '.D.--Dk-',
      '.---.S--',
      'x-.-.-..',
      '.---...-',
    ],
  },
  {
    id: 'ink', tier: 'hard', len: 17, needs: ['needsFold', 'needsInk'],   // 1-5 · chapter end · two closes; the ink printed by the first is the one rung of the stack that leads down to the letter
    map: [
      '........',
      '......-.',
      'i--x.-.-',
      '---.---.',
      'Sx--..G-',
    ],
  },
  // ---- Chapter 2 「立」: stand the page (60°–120°), tabs on the crease make a bridge. 8 levels (design-review-2 §5).
  {
    id: 'stand', tier: 'teach', needs: ['needsPop'],
    map: [
      '-----..G',
      '--x--.--',
      'S..pp.--',
      '--------',
    ],
  },
  {
    id: 'twoBridges', tier: 'easy', needs: ['needsPop'],        // 2-2 · 1 posture change · tabs only (design-review-2 §5)
    map: [
      'S..pp..-',
      '-x----.-',
      '------.-',
      'G..pp..-',
    ],
  },
  {
    id: 'standClose', tier: 'mid', len: 17, needs: ['needsFold', 'needsPop'],   // 2-3 · stand, cross, walk the standing page to its far corner, close, and open on the other page beside the letter
    map: [
      '...pp...',
      'S------.',
      'x.x--G-.',
      '-.---.--',
    ],
  },
  {
    id: 'doorBridge', tier: 'mid', len: 17, needs: ['needsFold', 'needsPop', 'needsKey'],   // 2-4 · close once for the door, cross the bridge, then close again over the stone's back to drop onto the left page
    map: [
      '..kppD..',
      '.-..---.',
      'S---.--.',
      'x.G----.',
    ],
  },
  {
    id: 'inkBridge', tier: 'mid', len: 18, needs: ['needsFold', 'needsPop', 'needsInk'],   // 2-5 · the ink beside the start prints across; after the bridge it is the one square that joins the far page to the stone's back you close over
    map: [
      '...pp..-',
      '.x----.-',
      '.iS--.--',
      '--xG-.-.',
    ],
  },
  {
    id: 'inkTwice', tier: 'hard', len: 18, needs: ['needsFold', 'needsPop', 'needsInk'],   // 2-6 · the ink prints the one square that joins the bridge to the far shore; the second close is from the corner
    map: [
      '--xS...-',
      '---i--..',
      '-.-pp--.',
      '------..',
      '--xG-..-',
    ],
  },
  {
    id: 'crease', tier: 'hard', len: 19, needs: ['needsFold', 'needsPop', 'needsKey', 'needsInk'],   // 2-7 · the first close (over the stone's back at the foot of the bridge) opens the door and prints the ink; the stack walk ends at the door, and the second close is from beyond it
    map: [
      'G-S.----',
      'xk-.--D.',
      '-.-.--.-',
      '-i-.---.',
      '-.xpp.--',
    ],
  },
  {
    id: 'rightBank', tier: 'hard', len: 20, needs: ['needsFold', 'needsPop'],   // 2-8 · chapter end · two bridges, two closes, two page changes; the door at (7,0) has no key — a wall that reads as a door (postmortem §6)
    map: [
      '...pp..D',
      '-----.-.',
      'x--S..-.',
      'G--..---',
      '--.pp---',
    ],
  },
  // ---- Chapter 3 「影」 (docs/design-ch3.md): the right page leans towards the lamp (fold 91°–154°), its stones cast
  // walkable shadows on the left page that slide outward as the book closes. No new tile: one rule, six faces.
  {
    id: 'shadow', tier: 'teach', needs: ['needsShade'],   // 3-1 · teaching, no instructions · 1 change · the shadow drops into the gap at 129°–154°
    map: [
      '-S------',
      '-.------',
      '-------x',
      '-.------',
      '-G------',
    ],
  },
  {
    id: 'press', tier: 'mid', len: 13, needs: ['needsShade'],   // 3-2 · retuned: a stone hangs over the start (close there and it crushes you); the far stone's shadow is the bridge to the corner you close from
    map: [
      '.-..--x-',
      '---.---.',
      '---.---.',
      '-S...-xG',
    ],
  },
  {
    id: 'lock', tier: 'hard', len: 16, needs: ['needsShade'],   // 3-3 · near and far: at 100° only the far stone's shadow reaches; at 140° the near one's does. No ride needed
    map: [
      'G-.---.-',
      '---.-x--',
      '.S-----x',
      '.-..--.-',
      '...-----',
    ],
  },
  {
    id: 'ride', tier: 'mid', len: 17, needs: ['needsShade', 'needsRide'],   // 3-4 · the ride is taught here: step on the far shadow at 130° and OPEN to 110°: it carries you to the strip you close from
    map: [
      '--.-x-.-',
      '--.-Gx.-',
      '.---...x',
      '.-------',
      '...S----',
    ],
  },
  {
    id: 'rideBack', tier: 'hard', len: 16, needs: ['needsFold', 'needsShade', 'needsRide'],   // 3-5 · the one square of shore is an island only the shadow reaches; ride it towards the crease, step off, close
    map: [
      '...--.--',
      '.-.S----',
      '.-.-----',
      '.--.----',
      '.---..Gx',
    ],
  },
  {
    id: 'lamp', tier: 'hard', len: 18, needs: ['needsFold', 'needsShade', 'needsRide'],   // 3-6 · close over a stone's back to reach the left page; two shadows at two angles; the last close is from the corner, not from under the stone
    map: [
      '-..--.x-',
      '-.x...--',
      '---..---',
      '.--.S--x',
      '.---.-G-',
    ],
  },
  // ---- Chapter 4 「岸」 (docs/design-ch4.md): no new tile, no new posture. Every level needs two or three of the
  // earlier mechanics at once, and the thing you learned in one chapter is the trap in the next.
  {
    id: 'twoShades', tier: 'easy', len: 11, needs: ['needsShade', 'needsRide'],   // 4-1 · quick: one stone, one gap two squares wide; ride its shadow OUT by opening the book, walk back along the far strip
    map: [
      '-.---.x-',
      '..-.--.-',
      '..-.----',
      'S-G..---',
    ],
  },
  {
    id: 'bridgeShade', tier: 'easy', len: 12, needs: ['needsPop', 'needsShade', 'needsRide'],   // 4-2 · ride the shadow towards the crease by opening to 100°: at that angle the tabs stand too
    map: [
      'S--.----',
      '..-pp---',
      '-.x..G--',
      '..-----x',
    ],
  },
  {
    id: 'inkShore', tier: 'hard', len: 18, needs: ['needsFold', 'needsShade', 'needsRide', 'needsInk'],   // 4-3 · the close prints the shore between two shadows; close over the stone's back, ride one shadow, cross the ink to the other
    map: [
      '----...-',
      '.x--.-.-',
      '.---..-x',
      '-----iS-',
      '-.-.G-x-',
    ],
  },
  {
    id: 'stoneRain', tier: 'hard', len: 19, needs: ['needsFold', 'needsShade', 'needsRide'],   // 4-4 · three stones hang over the stack; the only way to the left page is over the fourth stone's back, then a ride and a long walk to the one safe close
    map: [
      '--.---G-',
      '--.--xx-',
      '-......-',
      '.x-..-.-',
      '..--S-x-',
    ],
  },
  {
    id: 'shadeDoor', tier: 'final', len: 20, needs: ['needsFold', 'needsShade', 'needsRide', 'needsKey'],   // 4-5 · the ride ends at the door the first close opened; the stone over the top row makes the last close safe from one square only
    map: [
      '--..x-G-',
      '---..---',
      '..xDkSx-',
      'x.--.x..',
      '.---...-',
    ],
  },
  {
    id: 'twoFigures', tier: 'final', len: 18, backs: 1, needs: ['needsFold', 'needsShade', 'needsRide', 'needsKey'],   // 4-6 · vol. 1 finale · reworked 2026-10-25 under difficulty-v3.md §6 (batch 1, candidate B): the right page you start on reaches the left page only through the stack over the left-page stone (2,2) — stand on its back and close (that close also opens the door with the key in the corner); the open left page reaches the doorway only along two shadows at two angles (80°, then 55°), and the doorway is the one square the last close carries into her stack. Glance test: one-shot 2/3 over fresh readers (not at the vol. 1 bar of ≤ 1/2; adopted as the best candidate, par-5 variant tf5 also fell 2/2)
    map: [
      '-...----',
      '..-----x',
      '-.x.S.--',
      '---..--G',
      'D.-...xk',
    ],
  },
  // ---- Vol. 2 「翻页」 · Chapter 5 「胶」 (docs/design-v2c1.md): letter paper with glue on it. One new tile, one sentence:
  // when the book closes, glue pulls the stone facing it onto itself. A stone that changes page takes its shadow and
  // its weight with it — so the first close now rearranges the board, and the question is what to do before it.
  {
    id: 'glue', tier: 'teach', needs: ['needsFold', 'needsGlue'],   // 5-1 · teaching · the stone on your road is gone after one close: the glue across the crease took it
    map: [
      '------S-',
      '------.-',
      '-g----x-',
      '------.-',
      '------G-',
    ],
  },
  {
    id: 'lend', tier: 'easy', needs: ['needsFold', 'needsShade', 'needsGlue'],   // 5-2 · no stone on the far page, so no shadow — until you glue one across. Close, open, lean 30°–50°
    map: [
      '-S------',
      '-.------',
      'x------g',
      '-.------',
      '-G------',
    ],
  },
  {
    id: 'bridgeGlue', tier: 'easy', needs: ['needsFold', 'needsPop', 'needsShade', 'needsGlue'],   // 5-3 · 4-2 again, but you build the shadow: glue the stone across, then 70°–80° has bridge and shadow at once
    map: [
      '---pp..S',
      'x------g',
      '-G..----',
    ],
  },
  // ---- 5-4 … 5-7 redesigned 2026-10-19 (docs/difficulty-postmortem.md): the owner solved the first cut of this chapter
  // (v2 scores 8 · 8 · 9 · 14) in seconds. These four come out of tools/gen.js (search + polish, then hand-curated):
  // minimal solutions of 17–20 actions (chapter average was 7), no decoy elements, every stone with two jobs,
  // one close that rearranges the board and a chain of shadows you can only read after it.
  {
    id: 'oldHome', tier: 'hard', len: 17, needs: ['needsFold', 'needsShade', 'needsRide', 'glueFires'],   // (wiping the glue opens a shortcut over the stone's back, so needsGlue is false by construction)   // 5-4 · no stone on the far page until you send two across; the shadow of one leads back to where it stood
    map: [
      '----S...',
      '-------.',
      'x----..g',
      'G-x.-g--',
      '---.-.--',
    ],
  },
  {
    id: 'ferry', tier: 'hard', len: 17, needs: ['needsFold', 'needsPop', 'needsShade', 'needsRide', 'needsGlue'],   // 5-5 · cross the stack through a hole, then open the book FURTHER to ride the shadow to the bridge: at 70° the tabs stand and both shadows are there
    map: [
      '.-----..',
      '.x--S.g.',
      '.-x---.x',
      '.--.G-.-',
      '---pp---',
    ],
  },
  {
    id: 'twiceClosed', tier: 'hard', len: 18, needs: ['needsFold', 'needsShade', 'needsRide', 'needsGlue'],   // 5-6 · three elements, two closes; the second close is only safe from one cell, reached by two shadows
    map: [
      '-----...',
      'x--...-g',
      '.-.--S-.',
      '.-.--x--',
      '---.G---',
    ],
  },
  {
    id: 'twoLamps', tier: 'final', len: 20, needs: ['needsFold', 'needsShade', 'needsRide', 'needsGlue'],   // ink: without it the road still exists but costs 5 postures   // 5-7 · finale · two stones four columns out throw shadows into the same column; the ink patch printed by the close is the only link between them. Open to 60°, then close back to 40°
    map: [
      'G--x---x',
      '--..S.--',
      '---..--.',
      'x---i..g',
      '.------.',
      '.-------',
    ],
  },
  // ---- 「暗信」 hidden letters of chapter 5: optional, par ≤ 6, closes ≤ 3 (check.js PAR_MAX.dark). Not on the main path.
  {
    id: 'darkBack', tier: 'final', optional: true, len: 20, needs: ['needsFold', 'needsShade', 'needsRide', 'glueFires'],   // 暗一 · the stack over a left-page stone cannot be entered — but you can stand on the stone's back from the open page and close
    map: [
      '.g-...x-',
      '-.-x.---',
      '..-.----',
      'S--.----',
      '---.--x-',
      '-G------',
    ],
  },
  {
    id: 'darkDoor', tier: 'final', optional: true, len: 19, needs: ['needsFold', 'needsShade', 'needsKey', 'glueFires'],   // 暗二 · ride the shadow down onto paper as the book closes; then a stacked walk with four page changes to a door that was locked
    map: [
      '..----x-',
      '.-D--k--',
      '.x---.G-',
      '-.-S---.',
      '---.--.-',
      'g.-.---x',
    ],
  },
  {
    id: 'darkInk', tier: 'final', optional: true, len: 22, needs: ['needsFold', 'needsShade', 'needsRide', 'needsInk', 'needsGlue'],   // 暗三 · three closes; the ink prints the hole you cross and the cell you close from; the last close stands on a stone's back
    map: [
      '-----xi.',
      '---..S-.',
      'x-....-.',
      '.--xg-G-',
      '----i---',
      '---.-.--',
    ],
  },
  // ---- Vol. 2 · Chapter 6 「翻」 (docs/design-ch6.md): the book has a third page. Rows are 12 columns: left page | right
  // page | third page (the back of the right leaf). 「翻」 turns the CLOSED book over: the third page now faces the left
  // page, the right page is away. You can only turn while standing on the left page (the leaf under your feet will not
  // turn); the press stamps like a close (keys / ink / glue between the two pages now touching); a third-page stone over
  // your square comes down on you. Each turn is one posture change (par). Main path: `chapter: 6` — unlocked only when
  // all seven main levels of chapter 5 are cleared (the 暗信 above are not required); the 暗信 of this chapter come later.
  {
    id: 'turn', tier: 'teach', chapter: 6, needs: ['needsFold', 'needsFlip'],   // 6-1 · teaching · the letter is not on this spread: close, turn the book over, and the stack leads onto the third page
    map: [
      '-S----------',
      '-.----------',
      '-.----------',
      '-.----------',
      '----------G-',
    ],
  },
  {
    id: 'overleaf', tier: 'easy', chapter: 6, len: 9, needs: ['needsFold', 'needsFlip'],   // 6-2 · you start on the right leaf, and the leaf under your feet will not turn: closed, step into the one stack whose right-page cell is a gap, land on the left page, then turn
    map: [
      '-..--S..----',
      '-.----------',
      '-.----------',
      '-...--------',
      '---.----G---',
    ],
  },
  {
    id: 'twoFaces', tier: 'mid', chapter: 6, len: 16, needs: ['needsFold', 'needsShade', 'needsFlip'],   // 6-3 · the right page's stone throws the shadow you walk to the one square you can close from; the third page's stone is the wall that makes it the only one
    map: [
      'S-----..-.Gx',
      '.-------..--',
      '.--.--..----',
      '..----x.----',
      '-...--------',
    ],
  },
  {
    id: 'inlay', tier: 'hard', chapter: 6, len: 16, needs: ['needsFold', 'needsShade', 'needsFlip'],   // 6-4 · two shadows at one angle pave the top row; close in the corner, turn, and the third page's stone is a wall beside the two-step stack walk down to the letter
    map: [
      '-.-.--x..-..',
      '-.--.-.-..x-',
      '.----.-x-G-.',
      '.x-.....--..',
      '...S....-.--',
    ],
  },
  {
    id: 'bleed', tier: 'hard', chapter: 6, len: 18, needs: ['needsFold', 'needsShade', 'needsRide', 'needsFlip'],   // 6-5 · replaced 「页边」 after the 10/24 blind playtest (two samplers solved it in 3 calls) · closing first glues the top-left stone away and with it the only shadow (before): lean 55° at the top-left, ride OUT to 70° onto column 4, step down, close, turn
    map: [
      '.g----x--G--',
      '.x--.--x-.--',
      '.--..-.--.--',
      '.-------.---',
      '...S..--x.--',
    ],
  },
  {
    id: 'pressedFlower', tier: 'hard', chapter: 6, len: 19, needs: ['needsFold', 'needsShade', 'needsRide', 'needsFlip'],   // 6-6 · closing first glues a stone across and breaks the road (before): lean 40°, ride the shadow out at 60°, then close in the one safe square and turn
    map: [
      '-.S---------',
      '..-..-------',
      '.x--.x-x.---',
      '.-.--..-.x--',
      'g------x.G--',
    ],
  },
  {
    id: 'lastPage', tier: 'final', chapter: 6, len: 18, phases: 2, backs: 1, needs: ['needsFold', 'needsShade', 'needsFlip'],   // (the glue fires at the turn, not at the first close, so glueFires is not asserted) 6-7 · chapter end · reworked 2026-10-25 under difficulty-v3.md §6 (batch 1, candidate lp2): the only way onto the left page is to close standing on the back of the left-page stone (top-right paper over (0,1)); then the stone travels three pages — the turn lets the left page's glue (1,2) pull the third page's stone across, turning back lets the right page's glue (6,2) take it on — and only then does a shadow fall on the gap beside her. Glance test: 0/2 one-shot, 1/2 two-shot; text samplers 11 / 12 calls, 0 hints
    map: [
      '.--.-..-----',
      'xGx-.-x.----',
      '-g--.-gS--x-',
      '--.i-.-.-.--',
      '--..---..x--',
      '...----x....',
    ],
  },
  // ---- Chapter 7 「墨晕」 (vol. 2, docs/design-ch7.md): wet ink I. Every press (close or turn) first bleeds each wet square one ring
  // into the gaps and glue beside it on its own page, then prints the grown blot onto the facing gaps — and the print is wet too.
  // Closes are the chapter's resource (check.js CLOSES_MAX.wet = 3). Main path: `chapter: 7`.
  {
    id: 'wet', tier: 'teach', chapter: 7, needs: ['needsFold', 'needsWet'],   // 7-1 · teaching · one close: the blot bleeds one ring and the gap beside the start is ink; the right-page stone keeps the closed stack walk from reaching her
    map: [
      'S-I-----',
      '-G----x-',
    ],
  },
  {
    id: 'print', tier: 'easy', chapter: 7, needs: ['needsFold', 'needsWet'],   // 7-2 · you start on the right page; the blot prints across wet, and the print grows a ring at the second close — two closes to reach the corner
    map: [
      '-----S--',
      '-I---.--',
      '--------',
      '-------G',
    ],
  },
  {
    id: 'ring', tier: 'mid', chapter: 7, backs: 1, needs: ['needsFold', 'needsShade', 'needsRide', 'needsWet'],   // 7-3 · one ring is enough: close once from the stone's back to cross to the left page, lean 40° onto the shadow and ride out to 80°; a second close would fill the gap the ride needs (before)
    map: [
      '.-----.-',
      '-.-Gx..-',
      '-.--.-xI',
      '-x--S..-',
    ],
  },
  {
    id: 'spoiled', tier: 'hard', chapter: 7, phases: 2, needs: ['needsFold', 'needsShade', 'needsGlue', 'needsWet'],   // 7-4 · the glue beside the blot never pulls: the ring covers it at the first press (bleed comes before glue) — and that is the point: ink bleeds THROUGH glue where paper would stop it, and the second ring runs along the bottom row to her. gen.js B2 #2 (seed 23): len 18, wrong 14, dead 38% / 2 basins, before, phases 2, backs 1
    map: [
      '-------.',
      '-I-..---',
      'g.x--.-x',
      '-x-S.I.-',
      'G-x.-g--',
    ],
  },
  {
    id: 'pocket', tier: 'hard', chapter: 7, phases: 2, needs: ['needsFold', 'needsShade', 'needsRide', 'needsWet'],   // 7-5 · v4 (retune 2026-10-27, after the owner's playtest: 7-4's reversal held, everything else was cleared in one pass). 7-4 taught "ink spoils glue". Here the blot (7,2) is TWO squares from the glue (6,1), so the player reads the glue as dead and the (6,1) square as the paper doorway to her — close once, walk the stacks to the bottom-right ink, open, walk up. But the glue fires at the first press, before the ring arrives: the stone it pulls lands ON the doorway, and the ring that reaches (6,1) at the second press stops against it. Her only door is (4,1), entered from the (3,1)|(4,1) stack — so: close at the start (the stack walk crosses pages three times, through the right-edge prints and the (0,0)|(7,0) window that the second press shuts: before), lean to 50° at the top-left: the glued stone's NEW shadow (made) lies at (2,1) past the hole it left at (1,1); ride it to 80° onto (3,1), step to the island (3,2), close again and walk the stack to her door. Hunt from a hand seed (pred: glue fires before the ring, the glue-dead reading has its own shorter route, the real solution differs; glueFires but not needsGlue — the glue-dead board is solvable, that is the point): len 17, wrong 10, dead 41% / 1 basin, before, made, ride, phases 2, idle 68%, noise 1 (the (2,4) stone: a stone's back for the first close, decorative). A (2,0) paper variant (idle 60%) lets you walk onto the shadow at 80° without the ride — kept as a gap
    map: [
      '..-.xx.-',
      '-x--.Gg-',
      '-.-.--.I',
      '.-.---.-',
      '.-x-S.-.',
    ],
  },
  {
    id: 'through', tier: 'final', chapter: 7, backs: 2, phases: 3, needs: ['needsFold', 'needsFlip', 'needsWet'],   // 7-7 · final · v3 (retune 2026-10-26, after the owner's playtest cleared v2 in one pass): her letter is on the RIGHT page, so the turn is not the way to her — it is a press, and the third page's face is the only one whose stacks drop you onto the left page's far columns (7-5's window: the closed walk changes page only where the facing half is a gap; which half faces is yours to choose). Close on the back of the left stone (5,2); the stack walk lands on the left page through the (4,3) window — paper after any later press (before) — turn, walk the third page, open, close on the SAME stone's back from the third page, walk the stacks to the far corner (the (10,2) gap puts you on the left page where the right page's (6,2) paper would not), turn back, and the closed walk from (1,0) ends on her stack. Hunt from a hand seed (tools: /tmp/fold-tools/hunt.js, pred goal on the first spread + two turns): len 18, wrong 12, dead 42% / 2 basins, before, phases 4, backs 2, switches 4, noise 0
    map: [
      '..-.xG.-.--.',
      '.-x-Ix-x.---',
      '..x--...-.--',
      '.x-.--.S-.--',
    ],
  },
  // ---- Chapter 8 「灯位」 (docs/design-ch8.md): the lamp is on the LEFT bank — level.lamp 'L' (the flat left page's stones shade the
  // lifted page; shadows slide outward towards column 8 as the book closes) or 'LR' (two lamps, both sets). Tile A = angle gate: floor
  // only while the page leans. Vol. 2 finale: pays off the turn (6), glue (5) and wet ink (7) together. Main path: `chapter: 8`.
  {
    id: 'leftLamp', tier: 'teach', chapter: 8, lamp: 'L', needs: ['needsShade', 'needsLamp'],   // 8-1 · teaching · lean to 60°: the left page's stone shades the gap beside you on the lifted page — walk across it to her (a ride version, G one square further, scores 3 = easy; the slip 'lamp' shows the outward slide instead)
    map: [
      'x---S-G-',
      '--------',
    ],
  },
  {
    id: 'lift', tier: 'easy', chapter: 8, lamp: 'L', needs: ['needsFold', 'needsShade', 'needsRide', 'needsLamp'],   // 8-2 · the reverse ride: step onto the left stone's shadow at 50°, then OPEN to 70° — the shadow slides back towards the hinge and sets you on the hinge-side paper; close from there and the stack walk ends on her. gen.js S2 #1 (seed 2): len 8, wrong 11, backs 1
    map: [
      '..-.--..',
      '...x.-.S',
      '.x-G--.-',
    ],
  },
  {
    id: 'banks', tier: 'mid', chapter: 8, lamp: 'LR', needs: ['needsFold', 'needsShade', 'needsRide', 'needsLamp'],   // 8-3 · two lamps: the right page's stones shade the left page as always, the left page's stones shade the lifted page. The right-lamp shadows are the trap; the road is the left stone's shadow at 30°, ridden back to the hinge by opening to 60°, then one close and three stack switches to her. gen.js S3 #1 (seed 3): len 12, wrong 10, switches 3
    map: [
      '.-G----S',
      '.--.-.-.',
      '...x.x-.',
      '..x.--..',
    ],
  },
  {
    id: 'gate', tier: 'mid', chapter: 8, lamp: 'L', backs: 1, needs: ['needsFold', 'needsShade', 'needsLamp', 'needsGate'],   // 8-4 · the angle gate (A) stands only while the page leans: at 40° walk over the left stone's shadow and through the gate onto the paper above — in ONE lean, since the gate drops you if the lean ends — and close from there: that square is the back of the left page's stone, so you are inside a blocked stack and walk out of it. gen.js S4 #2 (seed 4): len 11, wrong 11, backs 1
    map: [
      'G.x.-.Ax',
      'x--.---.',
      '-..---.-',
      '....S...',
    ],
  },
  {
    id: 'taken', tier: 'hard', chapter: 8, lamp: 'LR', phases: 1, needs: ['needsFold', 'needsShade', 'needsRide', 'needsGlue', 'needsWet', 'needsLamp'],   // 8-6 · v2 (retune 2026-10-26): the glue takes the right stone — and the road you came on, the right-lamp shadow at (1,1) (before) — but under two lamps a stone that changes page changes bank: the same stone, now at (0,1), shades the LIFTED page at (6,1) (made, on the right page), and the first close also prints the ink onto (5,4), the last square before her. Ride the right stone's shadow up to (1,0) first, close there (the (0,0)|(7,0) stack is the only one that switches page), walk the hole the stone left at (7,1), ride the new shadow back towards the hinge to (5,1), down the paper to the print. Hunt from v1 (pred: a made shadow on the lifted page + wet): len 18, wrong 18 (first 7), dead 33% / 2 basins, before, made, phases 1, noise 0, irrelevant 0
    map: [
      '-.-----.',
      'g--.---x',
      '...--.--',
      '--.--.--',
      'S.IxG-.-',
    ],
  },
  {
    id: 'twolamps', tier: 'final', chapter: 8, lamp: 'LR', phases: 3, backs: 2, needs: ['needsFold', 'needsShade', 'needsGlue', 'needsFlip', 'needsWet', 'needsLamp'],   // 8-7 · final · v2 (retune 2026-10-26) · 卷二 finale. Close at once on the start — the back of the left stone (3,3): the glue (3,2) pulls the (4,2) stone across, and the hole it leaves is the road up the lifted page; at 50° the (1,0) stone's shadow waits at (5,0) and closing carries you out to (6,0) — the back of THAT stone — close there, walk out to (0,0) and turn. The turn is a press: the third page's glue (10,0) takes the (1,0) stone — the stone whose shadow you rode and whose back you closed on — so its shadow never appears on the third page; the shadow that bridges the third page's gap (8,2) is cast by the stone the FIRST close glued in at (3,2). The left-page ink (printed at the first close from (7,3)) climbs column 0 and keeps the (0,1)|(11,1) stack open after the turn. Hunt from v1 (pred: the turn fires a glue that takes a left stone): len 19, wrong 10, dead 20% / 10 basins, made, phases 3, backs 2, switches 4, noise 0, irrelevant 0
    map: [
      '.xx-.-.-G-g-',
      '----.-.-.---',
      '-A-gx--x--.-',
      '-.-xS-.I..-.',
    ],
  },
  // ---- vol. 3 「倾」 · Chapter 9 「滚」 (docs/design-vol3.md, docs/design-ch9.md): card paper. The loose stone `r` rolls one cell towards the crease
  // each time the lifted page passes upright (the hinge crosses 90°, closed or not); into a gap it drops and the gap is paper. Levels 9-1…9-7.
  {
    id: 'roll', tier: 'teach', chapter: 9, needs: ['needsRoll'],   // 9-1 · teaching · lean: the page passes upright and the loose stone rolls into the gap beside you — walk across to her. No close needed
    map: [
      '----G-rS',
      '--------',
    ],
  },
  {
    id: 'twice', tier: 'easy', chapter: 9, needs: ['needsRoll'],   // 9-2 · a lean that comes back is two passes: the stone is two squares from the gap beside you. Lean (it rolls one), flatten (it drops into the gap): the bridge to her is there without a close — and closing then opening would have been the same two passes
    map: [
      '-----.r-',
      '----S-.G',
    ],
  },
  {
    id: 'jump', tier: 'mid', chapter: 9, needs: ['needsFold', 'needsShade', 'needsRoll'],   // 9-3 · the shadow is where the stone WILL be: on the way to 50° the page passes upright and the far stone (7,3) rolls to (6,3), so its shadow falls on (2,3) — the gap you need — not on the paper at (1,3) the drawn stone would shade. Walk (3,2) over the near stone's shadow, down to (2,3), across to (1,3); flatten and close (passes 2 and 3 bring the far stone to (4,3)) and the stacks lead to her. hunt.js jump (seed 9): len 14, wrong 10, made, switches 3, noise 1 (the (5,1) stone drops into (4,1) at the first pass: visible, irrelevant)
    map: [
      '-S..--xG',
      '---.-r-.',
      '.---r---',
      '-.-....r',
    ],
  },
  {
    id: 'hold', tier: 'mid', chapter: 9, needs: ['needsFold', 'needsRoll'],   // 9-4 · your body holds a stone: stand at (5,0), crease-side of the upper loose stone, and lean and flatten — the LOWER stone rolls two squares to the crease while the upper one waits behind you; then step down to (6,1), close, and the stacks lead to her. Stand anywhere else and the upper stone rolls to (5,0)…(4,0) and walls the corridor. hunt.js hold (seed 10) #1, the left-page loose stone removed: len 13, wrong 11, rolls 3, noise 1
    map: [
      '-x-...r-',
      '......r-',
      '----.--.',
      '.---S-G-',
    ],
  },
  {
    id: 'late', tier: 'hard', chapter: 9, backs: 1, needs: ['needsFold', 'needsShade', 'needsRoll'],   // 9-5 · the crush map is the rolled board's, and so is the shadow map: at 60° the square (3,2) is shaded by the FAR stone — (7,2) after its roll to (6,2) — not by the near one (5,2 → 4,2, one square from the crease: no shadow yet at 60°). Stand on that shadow and close: the drawn board says the near stone comes down on you; the far stone's shadow carries you one square out, onto (2,2), and the near stone lands beside you. The stack walk puts you on the right page; flatten (the far stone rolls on), close again on the left stone's back, and the bottom stacks lead to her. hunt.js late (seed 9) #1: len 15, wrong 12, backs 1, made, noise 1 (the (6,0) stone: it drops into (5,0) at the first pass — visible, irrelevant)
    map: [
      '-..---rr',
      '..-.--.-',
      'Sx.-.r.r',
      '-----.--',
      '-.x.-.-G',
    ],
  },
  {
    id: 'order', tier: 'hard', chapter: 9, phases: 2, needs: ['needsFold', 'needsGlue', 'needsRoll'],   // 9-6 · the roll comes before the glue in the same close (7-4's reversal, on the hinge path): the glue at (2,0) faces paper, so it reads as dead; the glue at (1,0) faces the fixed stone (6,0) and takes it at the first close — and that opens the lane for the loose stone (7,0), which rolls to (6,0) on the way open and to (5,0) on the way to the SECOND close, where the "dead" glue takes it. Only then is the top stack (2,0)|(5,0) a wall that makes the stack walk land you on the right page's top corner, from which the bottom-right paper leads to her. hunt.js order (seed 9) #2, the left-page loose stone fixed as x (it never rolled): len 19, wrong 10, before, phases 2, rolls 3, fills 1, noise 0
    map: [
      '-ggS..xr',
      '..-..-x-',
      '---..-.-',
      '.--x-.r.',
      '---.---G',
    ],
  },
  {
    id: 'settle', tier: 'final', chapter: 9, phases: 1, needs: ['needsFold', 'needsShade', 'needsRide', 'needsGlue', 'needsRoll'],   // 9-7 · final · the glue (0,3) faces the loose stone (7,3): everyone who played chapter 5 expects the first close to take it. The roll comes first: on the way to the close the stone rolls to (6,3) and the glue takes nothing — it is the right page's glue (6,2) that fires, pulling the left stone (1,2) across (before: close anywhere first and that pull is spent in the wrong place). Walk the stacks to the left page's top corner, lean to 40°: the glued-in stone's new shadow (made) carries you down the left page; close from (3,4), walk the stacks to the right page's bottom row — and then OPEN FLAT: that opening is one more pass, and the far stone drops into (5,3), the last square of the road to her. Open only partway and the road never appears. gen.js E #1 (seed 95), the (1,0) stone stripped: len 21, wrong 12, before, made, ride, phases 1, rolls 2, fills 1, noise 1
    map: [
      '...-...-',
      '..-..xr-',
      'rx--S-gG',
      'gr----.r',
      '.--.-.--',
    ],
  },
  // ---- vol. 3 「倾」 · Chapter 10 「鹤」 (docs/design-vol3.md §1.2, docs/design-ch10.md): the paper crane `h` is floor; at EVERY press it flies to its
  // mirror cell (after the roll of the sweep, the bleed, the keys, the ink and the glue) and carries whoever stands on it. Levels 10-1…10-6.
  {
    id: 'crane', tier: 'teach', chapter: 10, needs: ['needsFold', 'needsCrane'],   // 10-1 · teaching · stand on the crane and close: at the press it flies to the mirror square on the facing page and you with it; open, and she is one step below you. Every stack is two-sided, so the stack walk never changes page: only the crane does
    map: [
      'S.h.....',
      '--x--G--',
    ],
  },
  {
    id: 'land', tier: 'easy', chapter: 10, needs: ['needsFold', 'needsCrane'],   // 10-2 · the crane comes to you: you are on the left page, it is on the right. Close (standing anywhere but (2,0): the (5,0) stone comes down there): it flies to its mirror square on YOUR page — the gap between you and her — and where it lands is floor. Open and walk across. The (5,0) stone blocks the (2,0) stack and the (1,1) stone the (1,1) stack, so the closed walk never reaches her corner; the (5,0) stone's shadow only ever falls on paper
    map: [
      'G-...xh.',
      '-x.S....',
    ],
  },
  {
    id: 'cross', tier: 'mid', chapter: 10, needs: ['needsFold', 'needsShade', 'needsRide', 'needsCrane'],   // 10-3 · fly first, then ride: the crane puts you on the LEFT page, where the right page's stones throw their shadows. Close on the crane (6,2) → (1,2); lean to 50°: the (6,1) stone shades the gap (2,1), step on; open to 80° and the shadow carries you to (3,1), one step below her (her stack is blocked by the (4,0) stone). gen.js search (seed 7) #1, the (0,2) decoy stone stripped: len 16, wrong 13, ride, noise 0
    map: [
      '---Gx...',
      '-.--..x.',
      '----.-h.',
      '.---.S--',
    ],
  },
  {
    id: 'ground', tier: 'hard', chapter: 10, phases: 1, needs: ['needsFold', 'needsRoll', 'needsCrane'],   // 10-4 · hard · the landing is free before the close; at the press the stone gets there first. The crane (2,0) faces (5,0), paper, with the loose stone (6,0) one square outward: close on the crane from flat and the pass of that close rolls the stone onto the landing — the crane stays and the stone comes down on you. Lean to 55° (pass 1: every loose stone rolls one; the rolled (4,4) stone's shadow at (3,4) and the (5,2) stone's at (3,2) lead round to the top-left corner), stand on the crane, FLATTEN (pass 2: the (5,0) stone drops into the (4,0) gap, the one behind rolls to (5,0)), then close (pass 3: it rolls on to (4,0), the landing is free, the crane carries you to (5,0)); walk the stacks to (6,2), open, one step down to her. The second crane (3,0) is the decoy whose landing (4,0) the stones fill and then occupy. hunt.js ground (seed 11) #2, the left-page loose stone fixed as x: len 18, wrong 22, before, made, rolls 3, noise 1
    map: [
      '..hh-.rr',
      '..--.--r',
      '...-.x.-',
      '-x-..-G-',
      'S..-.r--',
    ],
  },
  {
    id: 'soak', tier: 'hard', chapter: 10, phases: 2, needs: ['needsFold', 'needsWet', 'needsCrane'],   // 10-5 · hard · ink is faster than the crane (7-4's order, with a new victim): the left crane (2,3) faces the gap (5,3), and 10-2 says it will land there — but the wet ink (5,4) bleeds into that gap at the same press, before the crane flies: the crane is soaked and stays, as wet ink. Ride the right crane (7,1) to (0,1), cross the (7,0) stone's 30° shadow at (1,0) to (2,0) and close again: the soaked crane bleeds a ring — (3,3) is paper now — and the 70° shadow at (3,0) leads down column 3 to her. hunt.js soak (seed 3) #1: len 19, wrong 12, phases 2, carries 1, noise 0
    map: [
      '.-.-...x',
      '---..-.h',
      '---..S--',
      'x-h-.---',
      '.x-GxI.-',
    ],
  },
  {
    id: 'over', tier: 'final', chapter: 10, phases: 3, backs: 1, needs: ['needsFold', 'needsFlip', 'needsCrane'],   // 10-6 · final · the turn is a press too. Close on the back of the left stone (3,3) from (4,3): the crane (2,0) flies to (5,0) on the right page; walk the stacks to that stack and you stand on it. Open a little and close again: it carries you BACK to the left page (2,0) — the book can only be turned from the left page (ch. 6), and the crane is the only way there. Turn: the turn is a press, the crane flies to the third page's (5,0)·T — a gap, so it is floor — with you; open and walk to her. hunt.js over (seed 3) #1, the (0,1) and (8,2) decoy stones stripped: len 19, wrong 11, carries 2, phases 3, backs 1, noise 0
    map: [
      '.xh-.--S--.-',
      '.---..-.--..',
      '..-.--...--G',
      '.--x....-..-',
    ],
  },
  // ---- vol. 3 「倾」 · Chapter 11 「来回」 (docs/design-vol3.md §1.3, docs/design-ch11.md): no new tile. Passes (the hinge crossing 90°) and presses (a close or a
  // turn) are bought apart: a lean that comes back is two passes and no press (fro); opening a closed book only to a lean and closing it again is two presses and no pass (hover). Levels 11-1…11-5.
  {
    id: 'fro', tier: 'easy', chapter: 11, fros: 1, needs: ['needsRoll', 'needsFro'],   // 11-1 · easy (scores 6: the glue trap is a dead state, 33%) · lean and lay it flat: two passes, no press — the stone rolls to (5,0), the square the glue (2,0) faces, and on into the gap (4,0). Close and open instead and the press between the two passes glues it at its first stop: the gap stays a gap. Hand-drawn (the fro slip)
    map: [
      '.-g--.rS',
      '----G--.',
    ],
  },
  {
    id: 'still', tier: 'mid', chapter: 11, lamp: 'L', needs: ['needsFold', 'needsLamp', 'needsRoll'],   // 11-2 · the left lamp's shadows do not move: they are cast by left-page stones, which never roll, onto the lifted page, where the loose stones do. Lean to 50° on (5,0): the shadows on the right page are where the drawn board puts them, and the road along them to (6,2) is clear only because the (6,2) stone rolled off it at the same pass; flatten (pass 2), close from (5,2), the stacks lead to her. hunt.js still (seed 1) #1, left-page loose stones drawn as x: len 12, wrong 11, noise 0
    map: [
      'x---S.-.',
      '..-----.',
      'x.x-..r.',
      '.-.-G---',
    ],
  },
  {
    id: 'hover', tier: 'hard', chapter: 11, needs: ['needsFold', 'needsRoll', 'needsCrane', 'needsHover'],   // 11-3 · hard · open a little and close again: two presses, NO pass. Lean (the one pass of the level), walk onto the crane (7,2), close: it carries you to (0,2). Every opening since chapter 9 went flat — here opening flat rolls the loose stones onto the squares you need. Open only to 30°, walk to the crane that flew to (2,3), close again: it carries you to (5,3); open to 55° and step down to her. Two hovers, one pass. hunt.js hover (seed 2) #1, the left-page loose stone drawn as x: len 17, wrong 17, noise 0
    map: [
      '----..-r',
      '---..--.',
      '----S--h',
      '.-..xhr.',
      '-.x-G.--',
    ],
  },
  {
    id: 'past', tier: 'hard', chapter: 11, fros: 1, needs: ['needsFold', 'needsRoll', 'needsFro'],   // 11-4 · hard · the press is the trap: the right page's glue (7,0)/(7,2) faces left stones, and every close takes them. The stones (6,3)(7,3) must roll before the first press — lean to 55° from (7,2), walk down to (7,3), lay it flat (two passes, nothing pressed), then close once from (6,3) and walk the stacks to (1,2); lean to 80°, and she is two steps away. hunt.js frog (seed 1) #1: len 19, wrong 18, before, made, backs 1, noise 1 (the (1,3) stone)
    map: [
      'x..--..g',
      '.--GxS-.',
      'x.-----g',
      '-x-.--rr',
    ],
  },
  {
    id: 'park', tier: 'final', chapter: 11, needs: ['needsFold', 'needsFlip', 'needsRoll', 'needsFro'],   // 11-5 · final · after the turn the lifted page is the THIRD page: its loose stones roll and the right page's stand still (the back of the leaf never stands up). Stand the book up once at (6,2) (90°: the right page's stones roll one), close from (5,1), walk the stacks to (3,0), turn; open flat, lean to 30° and lay it flat again — two more passes, all of them the third page's — and the road to her (6,2)·T is filled. hunt.js turn (seed 2) #1, left-page loose stones drawn as x: len 20, wrong 11, backs 1, noise 0
    map: [
      '.....-.r-..r',
      '.-x--.-r.--.',
      'x-----...-G.',
      'x-.--S.---.-',
    ],
  },
  // ---- vol. 3 chapter 12 「三折」 (docs/design-ch12.md): the third page on its own crease at the right page's outer edge ----
  {
    id: 'home', tier: 'teach', chapter: 12, trifold: true, needs: ['needsTrifold'],   // 12-1 · teach · two mirrors bring a column home: she is on the third page at (9,1), home column 1. Close the book as it is and the third page swings out past your page onto the table — she goes with it. Fold the third page onto the right page first, then close: the left page meets the third page, and stack 1 row 1 has her on top. The single mirror (6,1) is paper on the right page — the vol. 1 answer, and she is not there. The loose stone (8,2) is the chapter's second lesson, shown, not needed: on that first, failing close the third page lifts WITH the right page (one stiff leaf) and the stone rolls over the second crease into the right page's gap (7,2); fold the third page first and the same close rolls it the other way, to (9,2) — 12-3 「回」 is built on both. Hand-drawn
    map: [
      'S..--..-.--.',
      '-.-..-.-.G-.',
      '..-.-..-r..-',
    ],
  },
  {
    id: 'hole', tier: 'mid', chapter: 12, trifold: true, needs: ['needsTrifold'],   // 12-2 · the folded third page covers the right page — except through its holes. She is on the right page at (4,1) and the right page is in pieces. Fold the third page over: it bridges the gaps, and standing on (11,1) you are right over her — on the third page, under which she is. Lay it flat from there and you are out on the third page. The way is round the folded leaf to (6,2), which is the RIGHT page seen through the third page's hole (9,2): lay the third page flat from there and you are on the right page, past its gaps; close, the stacks lead to her. hunt.js hole seed 2 #4 (start moved by the hunt to (7,0)): len 17, wrong 13, dead 22%, noise 1 (the (0,1) stone makes the crush basin)
    map: [
      '...--..S.---',
      'x.x-G--.x-..',
      '.x-.--.-.--.',
      '-..-.----...',
    ],
  },
  {
    id: 'return', tier: 'mid', chapter: 12, trifold: true, needs: ['needsTrifold', 'needsRoll'],   // 12-3 · the stone on your column rolls away and comes BACK. She is on the third page at (8,3); you close from stack 1 — (1,1) — and the loose stone (9,1) sits on that very column. The 12-1 habit: fold the third page first — it rolls to its own crease, (8,1), off your column. But with the third page folded the low side is the BOOK's crease, which on the third page is to the right: the close rolls it back to (9,1), onto you (play.js: 'stone'). Close from (0,0) or (1,0) instead and it rolls on to (10,1), (11,1) — the edge of the page, where it sits on the only path: dead end. The way: with the third page lying FLAT (one stiff leaf with the right page, 12-1) close and open — two passes, (9,1) → (8,1) → over the second crease into the right page's gap (7,1), gone; only then fold the third page, close on (1,1), and the stacks walk you along the third page's edge to her. No fixed stone: the page's own edge stops the stone where it hurts (noise 0). Hand-drawn (design-ch12.md §3.1); len 13 (par 4 + 9) wrong 5 idle 81% — mid under the ch. 12 par (PAR_MAX_CH) and the trifold idle gate
    map: [
      'S.------.---',
      '..------.r..',
      '-----------.',
      '--------G...',
    ],
  },
  {
    id: 'drop', tier: 'hard', chapter: 12, trifold: true, needs: ['needsTrifold', 'needsRoll'],   // 12-4 · the stone falls through the third page onto a page it was never drawn on. She is on the right page at (7,3), in a pocket whose only door is the gap (4,1); the loose stone (10,1) is on the third page. Every crease the player knows rolls it LEFT — the third page's own (a lean of the flap, or its fold) and the book's with the flap flat (12-1's rigid leaf) — and two squares left is the hole (8,1): it drops in, the level is dead. Folded, the third page rolls the other way (12-3): fold it (the fold itself rolls the stone to (9,1)), close the book from (1,0) — (2,1) is the square it rolls onto, 'stone' — it rolls to (10,1); closed, stack 1 row 1 lands you on the third page at (9,1); open, and it rolls on into the hole (11,1), THROUGH it, onto the right page's gap (4,1): paper. Walk the folded leaf — (10,1), the right page through the hole at (4,1), down its column and along row 4 to (7,4) — lift the third page a little (you are on the right page) and step to her. play.js: rigid close+open / flap lean = stone swallowed at (8,1), dead end; fold + close at (2,1) = crushed. Hand-drawn; len 15 (par 4 + 11) wrong 21 dead 32% noise 0 idle 80%
    map: [
      'S..---------',
      '--.------.r-',
      '----.-------',
      '----.--G.---',
      '----....----',
    ],
  },
  {
    id: 'twofold', tier: 'final', chapter: 12, trifold: true, needs: ['needsTrifold', 'needsRoll', 'needsCrane'],   // 12-6 · final · 卷三 finale · fold it — and lay it flat again. She is on the right page at (7,3); her mirror (0,3) is a stone, and the right page's path to her ((6,0) … (4,0), (4,1), (4,2), (4,3) … (7,3)) has an exact paper copy on the left page, the one you start on — so no stack ever switches page: only the crane (1,0) gets you across, at a close with the third page FLAT (left meets right, 10-1). The bridge is the right page's gap (4,1), under the third page's hole (11,1). Fold the third page (its loose stone (10,1) rolls to (9,1)); folded, lean the book and lay it flat again (11-1: two passes, no press) — the stone rolls RIGHT (12-3), to (10,1), into the hole (11,1), through it onto (4,1): paper (12-4). Then LAY THE THIRD PAGE FLAT and close on the crane: it carries you to (6,0); closed, the stacks walk you down the copy to (7,3). play.js: fold first and close on the crane (the whole chapter's habit) = the crane's landing is the third page's stone (9,0), crushed ('stone'); close on the crane at once (10-1's habit) = carried, but the third page lifts with the right page and the stone rolls left into the hole (8,1): DEAD END. Fold, close anywhere else, open also drops the stone (the same two passes with a press between, par 6): the press is free here, the aha is the same. Core verified in design-ch12.md §3.2, lengthened by the left copy (start at its far end); len 21 (par 6 + 15) wrong 27 dead 45% noise 0
    map: [
      '-h.....--x--',
      '-...-----.r-',
      '---..-------',
      'xS.....G----',
    ],
  },
  // ---- vol. 4 《冰》 chapter 13 「冰」 (docs/design-ch13.md): the frozen river. Ice ~ is paper while the book lies flat or is closed;
  // when the hinge comes to REST in the lamp window every ice square on the lit page (right-bank lamp: the left page) that no
  // shadow covers melts into water (a gap; standing on it you fall); laid flat again it all freezes back; a stone that comes
  // down on ice when the book closes crushes it: a gap for good. The shadow that blocked you for three books is an umbrella now.
  {
    id: 'ice', tier: 'teach', chapter: 13, needs: ['needsShade'],   // 13-1 · teach · lying flat, ice is paper: walk (1,0) to (2,0). The gap (3,0) wants the (7,0) stone's shadow (70°); lean standing on the paper and the ice behind you melts — harmless; lean standing ON the ice and it melts under you (back to the start, the book as it is: lay it flat and the river is ice again). Hand-drawn: par 1, len 5, dead 0; the (4,1) stone only walls the stacks so that closing does nothing
    map: [
      'S~.--..x',
      '---Gx---',
    ],
  },
  {
    id: 'thaw', tier: 'mid', chapter: 13, needs: ['needsFold', 'needsShade', 'needsIce'],   // 13-2 · mid · melt it on purpose: a shadow over ICE carries no one (ice is paper), a shadow over the WATER it became does. Walk flat to (3,2); stop at 55°: the (4,2) stone covers you, the (5,1) stone's shadow bridges the gap (3,1), and the ice (3,0) — no shadow on it at 55° — melts. Up to (3,1); stop at 70°: the (7,0) stone's shadow now lies on that water: step on, close the book, and the shadow carries you down the row to (1,0) as the page comes down; the stacks lead to her (4,1). The reader who takes ice for paper stops at 70° first: (3,0) stays ice, nothing carries, and the close from (1,2) is a dead end. hunt.js thaw seed 1 #1: len 12, wrong 6, dead 23%, noise 0
    map: [
      '-.-~-..x',
      'S---Gx-.',
      '..~~x---',
    ],
  },
  {
    id: 'shade', tier: 'mid', chapter: 13, needs: ['needsFold', 'needsShade', 'needsIce', 'needsShelter'],   // 13-3 · mid · the umbrella: stand on the ice (1,0) and stop at 50° — the (7,0) stone's shadow covers you, the (4,0) stone's covers (3,0) beyond the gate; the ice (3,1) has no shadow and is water. Through the gate to (3,0), then LAY THE BOOK FLAT with the river under you: on sheltered ice you stand, on a shadow over water you would drop; flat, (3,1) is ice again — walk it, close, the stacks lead to (1,3). Stop at 80°–60° instead and the ice under you melts (the (7,0) shadow is on column 3 or 2 then). hunt.js shade seed 1 #1: len 13, wrong 9, dead 31%; the two 'decoys' are the sheltered squares themselves (as paper they would never bite — ice-as-paper is always easier, roles() cannot tell a trap from a decoy here)
    map: [
      '.~A~x--x',
      '..-~.--.',
      'S---.--.',
      '-G-.-.--',
    ],
  },
  {
    id: 'crack', tier: 'hard', chapter: 13, needs: ['needsFold', 'needsGlue', 'needsIce'],   // 13-4 · hard · the press crushes the ice under the stones AS THEY LIE AFTER THE ROLL — and for good. The stone (3,1) walls your column; the glue (4,1) will take it at the first close, so a close is the way out. But the loose stone (6,0) rolls to (5,0) on that same sweep, and the press crushes the ice it then faces, (2,0): the only road to her is a gap for good (close first: DEAD END; the roll of the opening leaves it at (4,0), facing paper, no shadow helps). The way: a lean that comes back first (11-1: two passes, no press — the stone rolls (6,0) → (5,0) → (4,0), facing your paper, not the river), THEN close: the glue takes the wall, nothing is crushed; open, up the column, across the ice to (0,0), down to her. Drawn from the design-vol4 §1.1 sketch, lengthened by hand (hunts from it found only glue traps): par 4 (lean, flat, close, open), len 15, wrong 13, dead 38%, noise 0, fros 1
    map: [
      '.~~...r.',
      'G--xg---',
      '---.----',
      '-...----',
      'S.------',
    ],
  },
  {
    id: 'take', tier: 'hard', chapter: 13, needs: ['needsFold', 'needsShade', 'needsIce', 'needsShelter'],   // 13-5 · hard · the glue takes the umbrella. The glue (0,0) faces the (7,0) stone — the one whose shadow does everything on this board — so the first close pulls it onto the left page and no shadow ever reaches row 0 again: close first to look (the habit since vol. 2) and the level is dead (before). The way is three rests before any press: on the glue, stop at 80° — the ice (1,0) has no shadow and melts (the (5,0) stone covers (3,0)); stop at 50° — the (7,0) shadow lies on that water: step onto it; back to 80° — the shadow slides over the gap (2,0) and carries you onto the ice (3,0), which it covers at that angle (sheltered: you stand); close from there and the stacks lead to her (3,3). Flat onto the ice (1,0) and lean: it melts under you. hunt.js take seed 5 #1 (from seed 1 #1), start moved one square for hard length: len 15, wrong 17, dead 25%, basins 2, noise 1 (the glue is the trap, not a decoy)
    map: [
      'g~-~-x-x',
      '.-~-.---',
      '.----.-.',
      '.-.G.---',
      '.S------',
    ],
  },
  {
    id: 'slide', tier: 'teach', chapter: 14, needs: ['needsFold', 'needsRoll', 'needsIce', 'needsSlide'],   // 14-1 · teach · on ice the loose stone does not stop. Close: on the pass the stone (7,0) rolls onto the ice (6,0) and slides on across (5,0) into the gap (4,0), which is paper now; the stacks 0 → 3 and one down lead to her (4,1). The chapter-9 reader has it stop at (6,0): stack 1 is then blocked by the stone and he needs three more passes (lean, flat, lean) to roll it home — the one-square model is dearer, not dead (needsSlide). Hand-drawn: par 1, len 5, wrong 2, dead 0, noise 0; the stone's shadow over the left gaps (2,0) / (3,0) is a ride to nowhere
    map: [
      'S.---~~r',
      '----G---',
    ],
  },
  {
    id: 'aim', tier: 'mid', chapter: 14, lamp: 'L', needs: ['needsFold', 'needsRoll', 'needsIce', 'needsSlide', 'needsFro'],   // 14-2 · mid · rest first, pass second: the water is the brake, and it must be there BEFORE the pass. Walk to (1,2). Lean to 55° (pass 1: the stone (7,2) rolls onto the paper (6,2) and stays; the rest melts the unshaded ice (5,2) — the left lamp lights the lifted page). Lay flat (pass 2: the stone rolls into that water and sinks: (5,2) is paper for good; then the river freezes). Close: stack 1 → stack 2 switches you to the right page onto (5,2); open to 80° — paper under you, the gate (5,1) stands — through it to (5,0), (6,0) is her. The chapter-9 order (close first, open flat) passes with no water on the board: the stone slides over the ice and drops into the gap (4,2), (5,2) stays ice and melts under you at the rest the gate needs — DEAD (the stone is gone). Closing from the lean (no pass) puts the stone (6,2) over your square (1,2): crushed. Par 4 = lean, flat, close, lean (PAR_MAX_CH[14].mid = 4, the chapter's beat). Hand-drawn from the design-vol4 §1.2 sketch; the gate replaces 'aim by angle' (see design-ch14.md §3.2): len 11, wrong 4, dead 40%, noise 2 (the gate and the ice itself)
    map: [
      'Sx---.G-',
      '.----A--',
      '..---~.r',
    ],
  },
  {
    id: 'brake', tier: 'mid', chapter: 14, trap: ['g@1,0', 'x@2,0', '~@5,0', 'r@6,0'], needs: ['needsFold', 'needsRoll', 'needsGlue', 'needsIce', 'needsSlide'],   // 14-3 · mid · your body is the brake, and where it sinks at your feet is paper the press cannot crush. The left stone (2,0) faces the ice (5,0), the only link between your column and the corridor (6,0)–(6,3) to her (7,3); the glue (1,1) opens that corridor at the first close (it takes the wall (6,1)). Walk up to (4,0) and close: the loose stone (6,0) rolls onto the ice, you stand in its way, it breaks through at (5,0) and sinks — paper; the press crushes nothing; open (flat or to a lean) and walk the corridor. Close from anywhere else and it slides past (5,0) onto (4,0): the ice is crushed, the road is gone (before). Stand ON the ice to hold it (the ch. 9 habit) and it does not move: the ice under you is crushed and the glue (1,0) takes the stone — nothing can fill the gap (without that glue it is finding A: the stone drops in later and the one-square model is as cheap). Hand-drawn (design-ch14.md §3.2): par 2, len 11, wrong 8, dead 34%, basins 2, before. The four pieces of the trap never change the shortest solution — that is what a trap is — so they are declared `trap` and the decoy gate takes gen.js roles()' proof instead (removing any one of them drops a wrong turn and a dead basin, or the before twist)
    map: [
      '-gx-.~r-',
      '-g--.-x-',
      '----.-.-',
      '----S-.G',
    ],
  },
  {
    id: 'pave', tier: 'hard', chapter: 14, fros: 1, needs: ['needsFold', 'needsRoll', 'needsIce', 'needsSlide', 'needsFro'],   // 14-4 · hard · the stone must pave the square before the press comes down. The left stone (3,0) faces the ice (4,0), the glue (1,0) faces the paper (6,0), and the loose stone (7,0) is one square short of the ice. Close at once (the habit since ch. 9) and the first pass rolls it only to (6,0): the press crushes (4,0) and the glue takes the stone — nothing can ever fill that gap (finding A needs the stone; the glue removes it): DEAD. The way: a lean that comes back first (11-1: two passes, no press) — the stone rolls to (6,0), then onto the ice, slides across (5,0) and breaks through at (4,0) against the crease: paper for good, in front of the crusher; THEN close (nothing crushed, the glue faces nothing), walk stack 1 → stack 0 at row 1 (left gap, right paper) onto the right page, open flat and walk the river and column 4 to her (7,3). Closing from the lean (no flat between) is the same as closing at once. Lamp on the right bank: the right page never melts and no shadow helps (finding C: under a left lamp the crusher (3,0) would bridge its own crushed square at 55–30°, and (4,1) had to be ice to kill that). Hand-drawn from lead B2/B3 (design-ch14.md §3.2): par 4 (lean, flat, close, open), len 17, wrong 24, dead 32%, basins 1, noise 1 (the ice (5,0): the slide's second square; as paper the stone would rest there)
    map: [
      '.g.x~~.r',
      '-....--.',
      '.....---',
      'xS.....G',
    ],
  },
  // ---- vol. 4 ch. 15 「镜」 (docs/design-ch15.md): a shadow that lands on a mirror is bent down the mirror's column ----
  {
    id: 'mirror', tier: 'teach', chapter: 15, needs: ['needsShade', 'needsShelter', 'needsMirror'],   // 15-1 · teach · a shadow is one square wide; set a mirror in it and it runs down the river. Step onto the ice (1,1) and lean to 50°: the stone (7,0)'s shadow slides along the top row (3 → 2 → 1) and lands on the mirror (1,0) — and does not stop there: it is bent down the column, over the ice under you (sheltered; the bare ice (0,1) beside you melts), over the gap (1,2) (floor while it lasts) to her (1,3). Walk down. Stop short (80°–60°: the shadow on paper, nothing bent) and the ice under your feet melts. Hand-drawn: par 1, len 5, dead 0, noise 2 (the two ice squares: the melt is the lesson's contrast, not its lock)
    map: [
      'Sm..---x',
      '~~------',
      '--------',
      '-G------',
    ],
  },
  {
    id: 'bend', tier: 'mid', chapter: 15, needs: ['needsFold', 'needsShade', 'needsIce', 'needsShelter', 'needsMirror'],   // 15-2 · mid · the bent shadow is a ladder: you arrive UNDER the mirror's column by the stacks and climb it. Walk to the right-page ice (5,3) and close: the left stone (2,3) comes down on it (crushed, a gap for good) but you are on the stacks — walk them to (3,3) on the left page, the foot of column 3. Lean to 60°: the stone (5,0)'s shadow lands on the mirror (3,0) and runs down over the gaps (3,2) (3,1) to your square: climb it to the ice (2,1) (the mirror (7,1), a stone on the lifted page, shades it; the bare ice (1,1) melts). Lean on to 30°: the stone's shadow moves to the next mirror (2,0), whose column keeps your ice, and (7,1)'s shadow now lies on the water (1,1) — cross it to (0,1), down to the gate (0,3) (open while you lean) and her (0,4). Stop between (50°–40°) and neither mirror is hit: (2,1) melts under you. hunt `bend` seed 1 #1, one decoy ice stripped: par 3, len 17, wrong 11, dead 34%, basins 1, before, made, bends 2, noise 1 (the ice (5,3): as paper the press crushes nothing and the route is the same)
    map: [
      '--mm.x.-',
      '.~~-S..m',
      '.-----..',
      'A-x.-~.-',
      'G---.---',
    ],
  },
  {
    id: 'glued', tier: 'mid', chapter: 15, needs: ['needsFold', 'needsPop', 'needsShade', 'needsRide', 'needsGlue', 'needsIce', 'needsMirror'],   // 15-3 · mid · the glue delivers the umbrella (the reverse of 13-5 / 13-6, where the glue took it). The mirror (6,0) sits on the lifted page, where under the right-bank lamp it is only a stone; the glue (1,0) faces it. Walk to (7,2) and close: the glue takes the mirror — it arrives as a MIRROR at (1,0). Walk the stacks to (1,1). Lean to 50°: the stone (7,0)'s shadow lands on the mirror that was not there and runs down column 1 over the gap (1,2): walk down to (1,3) (the ice (2,3) melts). Lay flat (it freezes), cross it to (3,3). Lean to 70°: the same stone's shadow lands on the other mirror (3,0) and runs down over the gap (3,2) to you: climb to her (3,1). Lean before the close (the habit: look first) and nothing lands anywhere — the mirror is on the wrong page. hunt `glued` seed 1 #1, two decoy ice and two decoy stones stripped: par 4 (close, lean, flat, lean — PAR_MAX_CH[15].mid = 4), len 17, wrong 7, bends 2, noise 0
    map: [
      '.g-m--mx',
      '..-Gx---',
      '----S.-.',
      '-.~.....',
    ],
  },
  {
    id: 'slide15', tier: 'mid', chapter: 15, needs: ['needsFold', 'needsShade', 'needsRoll', 'needsFro', 'needsIce', 'needsSlide', 'needsMirror'],   // 15-4 · mid · roll the lamp into place: on the drawn board no stone's shadow reaches the mirror (3,0) at any angle. Walk to the ice (3,3). Lean to 55°: on the pass the loose stone (6,0) rolls onto the right-page ice (5,0) (lamp R: it never melts) and slides on to (4,0) at the crease — and from THERE its shadow lands on the mirror in the same sweep (roll before shadow, ch. 9): the column runs down over the gaps (3,1) (3,2) to your ice. Climb it to (1,1). Lay flat and close (two more passes: the other loose stone (7,1) rolls to (6,1), then (5,1)), walk the stacks to (6,1) on the right page, open to 40° and step to her (7,2). The ch. 9 reader has the stone stop on the ice (5,0): its shadow hits the mirror too, but on the real board a stone never rests on ice (needsSlide: his route fails in replay). hunt `slide15` seed 2 #1, one decoy ice and one decoy loose stone stripped: par 4 (lean, flat, close, lean), len 13, wrong 7, bends 1, fros 1, noise 2 (the ice (5,0) the stone slides over; the ice (3,3) under your feet)
    map: [
      '-..m.~r-',
      '-......r',
      'x------G',
      'S..~-.--',
    ],
  },
  {
    id: 'take15', tier: 'mid', chapter: 15, needs: ['needsFold', 'needsPop', 'needsShade', 'needsRide', 'needsGlue', 'needsIce', 'needsMirror'],   // 15-5 · mid · let the glue take the mirror: on the left bank nothing shines on it (no stone at (7,0)); on the lifted page it is the lamp's stone, three times. Cross the ice (0,4) to (2,4) BEFORE the press (the stone (7,4) crushes it). Close: the glue (6,0) takes the mirror (1,0). Open to 50°: the right-page mirror (6,1) — a stone there — shades the left mirror (2,1); its column shelters your ice (2,4) and bridges (2,2) (2,3): climb to (3,2). Lean back to 60°: the taken mirror (6,0)'s ordinary shadow lies on the gate (3,0) and (6,1)'s on the water (3,1): up to the gate. Lean to 50° again: (6,0)'s shadow moves onto the gap (2,0): cross to where the mirror stood (1,0), down to her (1,1). Lean first (keep the mirror) and (3,1) and (0,4) melt for nothing — the left mirror is never hit; close from the start and the crushed ice (0,4) cuts you off from the river (before). hunt `take15` seed 1 #1, one decoy ice stripped: par 4 (close, lean, lean, lean), len 16, wrong 5, dead 11%, basins 1, before, made, bends 1, noise 2 (the ice (0,4): the before twist's lock, idle to the shortest route; the stone (7,4): the crusher)
    map: [
      '-m-A--g-',
      '-Gm~--m-',
      'S--.----',
      '.--.----',
      '~.~----x',
    ],
  },
  // ---- vol. 4 ch. 16 「融」 (docs/design-ch16.md): spring — `thaw: true`. Melted water never freezes back (not flat, not at a press);
  // crushed stays crushed, sunk stays paper. Every rest in the lamp window is spent. The whole volume returns (ice, slide, mirror) and the turn (ch. 6). ----
  {
    id: 'spring', tier: 'easy', chapter: 16, thaw: true, needs: ['needsFold', 'needsShade', 'needsIce', 'needsThaw'],   // 16-1 · easy (hand-drawn; scores 4 — par 3 is the floor of the idea: lean, close, open) · spring: what melts stays melted — and a melted square is a HOLE in the closed stacks (ch. 6: a stack whose square under you is a gap drops you onto the facing page). Her stack (3,1)|(4,1) is blocked by the left stone, so the right page can only be reached through a hole. Walk to (3,0) and lean to 80° (or 30°): the (6,0) stone's shadow is NOT on the ice (2,0), so both squares melt; lay the book flat if you like — the water stays. Close: stack 3 is paper over paper (you stay left), stack 2 is water over paper — you land on (5,0), the right page; open and step to her. The ch. 13 reader rests at 60°–40° to keep the ice under the umbrella: (2,0) stays ice, every stack is floor over floor, and no close ever changes page (the umbrella is in the way this time); closing on (1,0) under the (6,0) stone is a crush. In ch. 13 the press froze everything back: no way across at all.
    map: [
      'S~~...x.',
      '---xG---',
    ],
  },
  {
    id: 'hole16', tier: 'mid', chapter: 16, thaw: true, rests: 1, needs: ['needsFold', 'needsShade', 'needsIce', 'needsShelter', 'needsThaw'],   // 16-2 · mid · the umbrella chooses the door. Her stack (3,2)|(4,2) is blocked by the left stone; the only way onto the right page is a hole in the stacks — the ice (2,1), melted, over the paper (5,1). To melt it you must rest, and the rest melts (3,1) too, the only square from which the water stack can be entered — unless you are standing on it under the one shadow that reaches row 1 (the (7,1) stone's, at 80°–70°). Walk (0,0) (0,1) (0,2) (1,2) (2,2) (2,1) (3,1); rest at 80°: (2,1) (2,2) melt, (3,1) under you stays. Close: stack 3 is ice over a gap (you stay), stack 2 is water over paper — you land on (5,1). Open and walk (6,1) (6,2) (6,3) (5,3) (4,3) to her (4,2). A rest from ANY other square (or at 60°–30° on (3,1): the shadow is on (2,1) or (1,1), the ice under you melts) is dead: the hole exists, but nothing can ever stand beside it. hunt.js hole16 seed 1 #1 with (0,0) (0,1) ice → paper: len 17, wrong 12, noise 1
    map: [
      '.S------',
      '.x~~-..x',
      '..~xG-.-',
      '-......-',
    ],
  },
  {
    id: 'look', tier: 'hard', chapter: 16, thaw: true, rests: 3, needs: ['needsFold', 'needsShade', 'needsRide', 'needsIce', 'needsShelter', 'needsThaw'],   // 16-3 · hard · the first look must be aimed for the last. Three rests, and the first one — from the start, before anything — has exactly one good angle: 50°, where the (7,1) stone shades the ice (1,1) and the (5,3) stone shades the ice (3,3), the two squares you will be standing on at rests two and three, while (2,0) (2,1) — the squares that must become water — melt. Walk (1,0) (a shadow over the gap) to (1,1); close (the (5,0) stone crushes the water (2,0): a gap for good); open to 50° again, step back to (1,0), and move to 60°: the (7,0) shadow slides to (2,0) and carries you; its rest melts (1,1) behind you, but (2,1) is water under the (7,1) shadow — floor — so walk (2,1) (2,2) (2,3) (3,3), still ice under the (5,3) shadow; close there and walk the stacks (3,2)→(4,2), (5,2), (4,4), (5,4), (1,4), (6,3), (7,3), (0,2) to her. Every OTHER first angle is dead on the spot (play.js: 80°–55° and 40°–30° from the start all leave no route): in ch. 13 a look cost nothing — lie flat and it froze back — here the first rest is the whole plan. hunt.js look seed 2 #1 with the gate (2,2) → paper: len 18, wrong 11, noise 0
    map: [
      'S-~x-x-x',
      '-~~----x',
      'G-.-..--',
      '.-.~-x..',
      '-.--..--',
    ],
  },
  {
    id: 'take16', tier: 'hard', chapter: 16, thaw: true, rests: 3, needs: ['needsFold', 'needsShade', 'needsRide', 'needsGlue', 'needsIce', 'needsMirror', 'needsThaw'],   // 16-4 · hard · (ch. 15 §3.2's lead, under spring) the water you spill at the first rest is the door at the end. Walk (2,4) (2,3). Rest at 40°: the (6,1) shadow lands on the mirror (2,1) and bends down the column — the ice (2,3) under you stays, the gap (2,2) is floor — while the ice (0,1) and (3,3) melt, far from anything. Up to (2,2) (the (5,2) shadow lies there too); move to 70° and that ordinary shadow carries you to (3,2); its rest melts (2,3) behind you. Walk (3,1) (3,0); close: the glue (5,1) takes the mirror (the press, 15-5). Open to 70°: the moved mirror is a plain stone on the lifted page now, its shadow and the (6,1) shadow on (3,1), the (5,2) shadow on (3,2): walk (3,1) (2,1) — the mirror's old square, paper — (1,1), the gate (1,0), (0,0). Close: stack 0 zigzags down to her — (0,1) is WATER over paper (7,1), (0,2) paper over a gap, (0,3) a gap over paper (7,3), (0,4) her. Close first (the vol. 2 habit; before) and the glue takes the mirror before it ever bent a shadow: the ice (2,3) has no umbrella, no rest can be taken on the river, dead. hunt.js take16 round 2 seed 2 #1 with (7,3) ice → paper: len 19, wrong 10, noise 0
    map: [
      '.A-...--',
      '~.m--gx.',
      '.----x--',
      '--~~---.',
      'G-.S..--',
    ],
  },
  {
    id: 'river', tier: 'final', chapter: 16, thaw: true, lamp: 'LR', rests: 2, needs: ['needsFold', 'needsShade', 'needsRoll', 'needsIce', 'needsSlide', 'needsMirror', 'needsThaw'],   // 16-5 · final · 卷四 finale · let the river go. Two lamps: both pages melt. Her stack (3,0)|(4,0) is reached only from a square you can stand on when the book closes, and (4,0) is ice that every rest on this page melts. Walk (5,4); close at once: the loose stone (7,0) slides across the ice (6,0) and stops on the paper (5,0); the press crushes (6,0) under the left loose stone (1,0) and (5,4) under you. Walk the stacks (3,4) (3,3) (2,3) onto the left river. Rest at 30°: the stone you parked at (5,0) throws its shadow onto the mirror (2,0), and the bent column keeps the ice (2,3) under you while the right river (4,0) (4,1) melts; cross (2,2) (the gap, in the bent shade) (1,2) (0,2) (0,1). Close: stack 0 drops you onto (7,0); open flat: the pass rolls the (5,0) stone into the water (4,0) — it SINKS: the one square of paper the river will ever have again, beside her. Rest at 30° once more (the mirror's stone is gone, so (2,3) melts now — you are not there) and walk (6,0) (the crushed gap, under the (1,0) stone's shadow), (5,0), (4,0); close: her stack. Nothing can be sheltered on her page — the two lamps see to that — so the only floor is the one you sink. hunt.js river seed 2 #1: len 18, wrong 17, noise 0, closes 3
    map: [
      '-rmG~.~r',
      '.-.-~.-.',
      '..----..',
      '.-~...--',
      '--x.-~Sr',
    ],
  },
  // ---- vol. 5 ch. 17 「应」 (docs/design-ch17.md): she walks — `reply: true`. G is only where she starts; every step you COMPLETE she answers with its mirror
  // on her own page (the same stack step in the shut book); where her square ahead is not ground she WAITS — the one way walking changes the distance.
  // Win = reach HER: closed the same stack, open the same square. No `r` (she is no brake yet), two pages only. ----
  {
    id: 'turn17', tier: 'teach', chapter: 17, reply: true, waits: 1, needs: ['needsFold', 'needsWait'],   // 17-1 · teach (hand-drawn, design-vol5.md §1.1) · turn your back. You (1,1), she (7,1): stack 1 facing stack 0. Walk towards her to (3,1) and she walks to (5,1): stack 3 facing stack 2 — in the shut book you step, she steps, one stack apart for ever. Step LEFT to (0,1): her mirror step is (8,1), off the page, she waits; stack 0 facing stack 0 — close. needsReply is honestly false here (the vol. 1 reader aiming at her start stack 0 also walks left), so the level ships on needsWait: the lesson is the wait itself.
    map: [
      '........',
      '.S.....G',
      '........',
    ],
  },
  {
    id: 'ride17', tier: 'mid', chapter: 17, reply: true, waits: 9, needs: ['needsFold', 'needsShade', 'needsReply', 'needsWait'],   // 17-2 · mid · the shadow carries HER. You (4,0) on the right page, she (0,3) under the two stones' row. Right, right (she waits twice at the page edge), left (she steps to (1,3)); lean to 55° (logic 125): the (6,3) (7,3) stones shade row 3 of the left page; step left to (4,0): she steps onto the gap (2,3) — floor while the shadow lies on it; lay the book flat and the sliding shadow carries her to (3,3), paper. Now walk (5,0) (6,0) (6,1) (6,2): the gap and the page edge answer every step for her (four waits). Close: stack 1 facing stack 3; walk the stacks (2,2) → (5,3) → (3,3): she is off the page at each of them. Walk towards her first and you only move the same distance to the crease; without the lean she never leaves (1,3) — (2,3) is a gap. hunt.js wall seed 1 #1: len 14, wrong 12, noise 0
    map: [
      '.--.S..-',
      '---.--.-',
      '.x.---.-',
      'G.-.-.xx',
    ],
  },
  {
    id: 'shut17', tier: 'mid', chapter: 17, reply: true, waits: 4, needs: ['needsFold', 'needsShade', 'needsReply', 'needsWait'],   // 17-3 · mid · in the shut book you walk, she walks: let the page edge stop her. You (4,0), she (0,2). Down, down, right, down, up: three waits (the bottom edge, the left edge) bring her back to (0,2) one row lower than you need — no: back to (0,2) with you at (5,2). Lean to 30° (logic 150): left, up — she walks the shaded gaps (1,2) (1,1); lean to 50° and the shadow carries her to (2,1); up to (4,0), she to (2,0). Close: stack 3 facing stack 2. Walk LEFT three stacks: she walks three too — (6,0), (0,0) — and the third is off the page: she waits. Meet in stack 0 on (0,0). Close at the start and chase her: one stack apart stays one stack apart (every closed step is answered). hunt.js shut seed 1 #1: len 14, wrong 10, noise 0
    map: [
      '.-.xS-.-',
      '----.-x-',
      'G--x...x',
      '.-x.-.--',
    ],
  },
  {
    id: 'over17', tier: 'mid', chapter: 17, reply: true, waits: 10, needs: ['needsFold', 'needsShade', 'needsRide', 'needsKey', 'needsReply', 'needsWait'],   // 17-4 · mid (hunted as hard; two sonnet one-shots solved it 2/2 — design-ch17.md §3.3 — so it ships honestly as mid) · in the open book only you walk: she stands at (1,0) with gaps on both sides and below, so no open step of yours is ever answered — the stacks are the only thing that moves her, and two closes have to leave her one closed walk from you. You (4,3) right page. Right, up (two waits). Close: the key (1,2) opens the door (6,2); walk the stacks: stack 2 → 1 (the open door, she lands on (7,0)), 1 → 0 (she waits at the edge), 0 → 1 (she is back on (1,0)). Open to 55° (logic 125): down, right onto the (6,3) stone's shadow over the gap (2,3); at 60° (120) it carries you to (3,3); up, up, up to (3,0). Close: stack 3 facing stack 1; left, left, left — she steps to (7,0), then waits twice — you meet on (7,0), stack 0. The decoy door (4,0) faces no key. hunt.js over seed 1 #1: len 17, wrong 10, noise 1 (D@4,0)
    map: [
      '-G-.D.-.',
      '--...x--',
      '.kx...D-',
      '-.--S.x.',
    ],
  },
  {
    id: 'kept17', tier: 'mid', chapter: 17, reply: true, waits: 8, needs: ['needsFold', 'needsShade', 'needsGlue', 'needsReply', 'needsWait'],   // 17-5 · hard · the stone the glue takes lands on HER page. You (0,0), she (4,2) beside the crease with the stone (4,3) under her. Down: she waits against that stone. Close: the glue (3,3) takes it — her way down is open — and the glue (6,1) takes the (1,1) stone: a stone on her page now, her new wall. Open to 50° (logic 130): right, right (the crease answers for her), down (she to (4,3)), right (wait), left, up, left (she to (6,2)), up (the glued stone (6,1) stops her). Lean to 55° (125): the (7,0) stone's shadow carries you from (1,0) to (2,0); down, down (the gap (6,3) and the page edge: two waits), right (she to (5,2)). Close: stack 3 facing stack 2; one step left — her stack ahead holds the (1,2) stone, she waits — meet in stack 2 on (2,2). Close first and walk later and the two waits you need are gone with the stones; walk first without the press and she never leaves (4,2). hunt.js kept seed 1 #1: len 17, wrong 6, noise 0
    map: [
      'S--...-x',
      '.x----g-',
      '-x..G..x',
      '-.xgx.-.',
    ],
  },
  {
    id: 'ferry18', tier: 'easy', chapter: 18, reply: true, lamp: 'L', waits: 3, needs: ['needsFold', 'needsShade', 'needsLamp', 'needsReply', 'needsWait', 'needsHerRide'],   // 18-1 · easy (hand-drawn; a lean scores v2 ≥ 5, so like ch. 17's ride it cannot sit under the teach ceiling) · the lamp is on YOUR bank, so the shadow falls on HER page: a lean carries her, never you. You (0,3), she (7,1) boxed in by the stones (7,0) (7,2) (6,0) (6,2) and the gaps (5,1) (6,1); your stone (1,1) is the only one that casts. Up (she waits: the stone (7,0)). Lean to 30°: the (1,1) stone shades (6,1). Right (she steps onto the shaded gap (6,1)), right (the gap (5,1) is unlit: she waits). Lean on to 50°: the shadow slides one square towards the crease and carries her to (5,1). Up (she to (5,0)), up (the page edge: a wait). Close: stack 3 facing stack 3. Without the second lean she stands on the shadow for ever — (5,1) is a gap in every other light; close from 30° and the shadow goes out under her. hunt.js ferry seeds 1–2 found nothing (the annealer never made her ride necessary); drawn by hand from the lamp-L shadow table (play.js: a left stone at col c shades map col 6 at 30°, 5 at 40–50°, 4 at 60°+)
    map: [
      'x.....xx',
      '-x...--G',
      '....-.xx',
      'S-x.....',
    ],
  },
  {
    id: 'swap18', tier: 'mid', chapter: 18, reply: true, waits: 10, needs: ['needsFold', 'needsReply', 'needsWait', 'needsSwap'],   // 18-4 · mid (hunted as hard; two sonnet one-shots solved it 2/2 — design-ch18.md §3.3 — so by the ch18 gate it ships as mid) · a one-sided stack switches whoever WALKS it: her too. You (5,0) on the right page, she (0,2) on the left. Left, down, down (the stone (1,2), the gap (0,3), the page edge: three waits), up (she to (0,1)). Close: stack 3 facing stack 0. One closed step UP: stack 0's upper square (7,0) is paper and its lower (0,0) a gap — she lands on (7,0), YOUR page. Open to 70°: down, down (she walks (7,1) (7,2) with you, face to face), down (the gap (7,3): a wait), right (she to (6,2)). Close: stack 2 facing stack 1; walk up, up, up (the stone (1,1) over the gap (6,1) blocks her stack ahead: three waits), right (stack 1 → 2 for her: (5,2) is a gap, she lands on (2,2) — the left page again), left, down, down (the stone (2,3) under her: three waits) — meet in stack 2 on (2,2). Chase her in the open book and she walks away at the same speed; close at the start without the wait at (0,1) and her stack-0 step lands on (7,1)/(0,1), not (7,0): the rows never line up. hunt.js swap seed 1 #2: len 19, wrong 9, noise 0
    map: [
      '-....Sx.',
      '.-.x.--.',
      'Gx.x.-..',
      '-.x...--',
    ],
  },
  {
    id: 'odd18', tier: 'mid', chapter: 18, reply: true, waits: 10, needs: ['needsFold', 'needsShade', 'needsReply', 'needsWait', 'needsCrane', 'needsHerFly', 'needsSwap'],   // 18-3 · mid · the crane carries HER — to the page you are not on; the shut book is how you follow, and on one page the mirror step is face to face (an odd distance needs one wait of hers). You (4,1) and she (7,3), both on the right page. Up (the gap (7,2): she waits), right (she onto the crane (6,3)). Close: stack 2 facing stack 1 — every crane flies, hers carries her to (1,3), the LEFT page. Shut: stack 3 (she waits: (2,3)/(5,3) gap over stone), down (edge), up (she to (1,2)), stack 2 (she to (0,2)), stack 1 (edge), stack 0 — (7,0) gap over (0,0) paper: YOU land on the left page, stack 1 (she to (1,2)). Open to 50°: right (she to (0,2) face to face), right (edge: wait), down, down, down (the gap (0,3): three waits; the (5,3) stone's shadow holds you on (3,3)). Lean back to 40°: the shadow carries you to (2,3). Left (she to (1,2)), up (the gap (1,1): she waits) — (1,2), the same square. hunt.js odd seed 4 #1 (default seed, 1500 s): len 19, wrong 10, waits 10, noise 0, dead 0
    map: [
      '.h....--',
      '---.S---',
      'h.-..-.-',
      '----.xhG',
    ],
  },
  {
    id: 'brake18', tier: 'mid', chapter: 18, reply: true, waits: 8, needs: ['needsFold', 'needsReply', 'needsWait', 'needsRoll', 'needsSwap', 'needsHerRide'],   // 18-4 · mid · loose stones roll only on the lifted page — hers — and wherever she stands one stops short: SHE is the brake. You (7,3) on the right page, she (3,0) on the left. Up (edge: she waits), down (she to (3,1)). Close (the pass rolls (7,0)→(6,0), (6,2)→(5,2)): stack 0 facing stack 3. Shut: stack 1 ((6,3) gap over (1,3) paper: YOU land on the left; she waits: no stack past the crease), up ((1,2) gap under (6,2): you are back on the right; she waits: the stone (4,1)), down (she to stack 3 row 2: (3,2) gap, (4,2) paper — SHE lands on the right page), back to stack 0 (she waits: the loose stones (2,2)/(5,2)). Lay flat — the pass drops (6,0) into the gap (5,0) and (5,2) should roll onto (4,2): she stands there, it stays. Up (she to (4,1)), left (the stone (5,1): wait), up, up (the loose stone (4,0): two waits), down, down (she to (4,2), (4,3)). Lean to 30° — now (5,2) rolls onto (4,2), the square she just left. Left (she to (5,3), face to face), down (edge: wait) — (5,3), the same square. Without her on (4,2) at the flat pass the stone takes her road and she never comes down. hunt.js brake seed 3 #1 (boxed seed, 1500 s): len 17, wrong 11, waits 8, noise 0, swaps 1, rolls 3
    map: [
      '---Gr-.r',
      '-x...x.-',
      'r-r-..r.',
      '-.x-..-S',
    ],
  },
  {
    id: 'look18', tier: 'hard', chapter: 18, reply: true, lamp: 'L', waits: 8, needs: ['needsFold', 'needsShade', 'needsLamp', 'needsReply', 'needsWait', 'needsHerRide', 'needsIce'],   // 18-5 · hard · ice is floor: a shadow over ice carries no one — the river must be WATER before the shadow is her ferry, and the rest that melts it drowns whoever stands on ice. You (0,3), she (7,1). Up (she to (7,0)), right (she to (6,0), ice), right (the gap (5,0): she waits), left (she back to (7,0) — she must stand on paper when the river melts). Close: stack 1 facing stack 0. One closed step down: stack 1 is a gap below (1,3) and ice above (6,3) — YOU land on (6,3), her page (she to (7,1)); the press crushed (5,3) (it faced the stone (2,3)). Up (the stone (0,0) in her stack ahead: she waits), one stack towards the crease to (5,2) (she waits: (6,1)/(1,1) are gaps). Open to 70°: the rest melts (6,0) (6,2) (6,3) — you stand on paper, she on paper. Lean back to 40°: the (0,0) stone shades the water (6,0), the (2,3) stone the crushed (5,3). Down (onto that shaded gap; she waits: the stone (7,2)), up (she to (7,0)), left (the page edge: she waits), right (she steps onto the shaded water (6,0)). Lean to 70°: the shadow slides to (4,0) and carries her. Left (the gap (5,0): she waits), up (the edge: she waits), up — (4,0), the same square, on the shadow. Rest at 40° first and the (0,0) stone shelters (6,0): it stays ice, she stands on it and never slides; close with her on (6,0) and the first rest melts it under her. mut.js look seed 12 (from the ferry18 box with the ice column) #20: len 18, wrong 11, waits 8, noise 0, v2 13. Sonnet one-shots 1/2 (design-ch18.md §3.3): A fell (rested on her page while standing on ice), B solved by a 5-change detour (melt at 80° from the start, shade at 50°, slide her at 80°, lay flat, close) — hard holds by the gate
    map: [
      'x.-.--~.',
      '---x.x-G',
      '...~..~x',
      'S-xxx~~x',
    ],
  },
  // ---- Chapter 19 「封」 (docs/design-ch19.md, design-vol5.md §1.3): wax `s` on the left page. The FIRST press seals it to the square
  // facing it for good: one square across the crease (walk across with the book open), never pressed again, its stone casts no shadow.
  // Meeting at the wax = you on the wax, she on its mate; stepping in together on the same beat = you pass each other.
  {
    id: 'wax19', tier: 'teach', chapter: 19, reply: true, needs: ['needsFold', 'needsReply', 'needsSeal'],   // 19-1 · teaching · close once; after that the book opens and you walk across at the wax. You (3,0), the wax (3,1) under you, she (6,1). Down (there is no row below her: she waits), left (she to (7,1)). Close: the wax (3,1) seals onto (4,1); the closed walk cannot reach her (stacks 1–2 of row 1 hold the stones (1,1) (2,1)). One closed step towards the crease to stack 3 (the page edge: she waits). Open to 60°: right — from the wax straight across the crease onto (4,1) (she to (6,1)), right (she to (5,1)): the same square. hunt.js bridge seed (brute-forced 2-row board): len 7, wrong 0, v2 2, noise 0
    map: [
      '.-.S.x..',
      '.x.s..G.',
    ],
  },
  {
    id: 'pass19', tier: 'mid', chapter: 19, reply: true, waits: 6, needs: ['needsFold', 'needsShade', 'needsReply', 'needsWait', 'needsSeal', 'needsPass'],   // 19-2 · mid · the wax takes ONE of you at a time: stepping into the two halves of the sealed pair on the same beat is refused — one of you must be there first, and only a wait of hers makes the distance odd. You (5,2) on the right page, she (4,1) beside the crease; the wax (3,0) faces (4,0). Right (the crease: she waits), up (she to (4,0)), up (the edge: she waits). Close: the wax seals onto (4,0) — she is standing on it. One closed step away from the crease: stack 0 is a gap above (7,0) and paper below (0,0) — you land on the left page. Lean to 55°: down (she to (4,1)), down (the gap (4,2): she waits), up (she back to (4,0)), right (she steps from the mate ACROSS onto the wax (3,0) — she is in first), right onto the (7,1) stone's shadow at (2,1) (the gap (2,0) ahead of her: she waits). Lean on to 80°: the shadow carries you to (3,1). Up — (3,0), her square. Skip the down-and-up and the last step is refused: you into the wax, she into its mate, the same beat. hunt.js pass seed 2 #1: len 13, wrong 9, waits 6, noise 0
    map: [
      '.x-s.-.-',
      '..--G-.x',
      '.-.--S..',
    ],
  },
  {
    id: 'dark19', tier: 'mid', chapter: 19, reply: true, waits: 7, needs: ['needsFold', 'needsShade', 'needsReply', 'needsWait', 'needsSeal'],   // 19-3 · mid · a sealed stone casts no shadow: the shadow you climb is cast by the stone the wax will seal, so it exists only BEFORE the first press (before). You (0,2), she (6,0); the wax (2,2) faces the stone (5,2). Down, right, right, right to (3,3) (she waits four times: the gap under her, the stone (5,0)). Lean to 50°: the stones (5,2) (5,1) shade (3,2) (3,1) — up, up, up to (3,0) (the edge: she waits). Close: the wax seals onto (5,2) — that stone is dark from now on. Closed step down: stack 3 row 1 is paper above (4,1), a gap below — you land on the right page; her stack 1 row 1 is a gap above (6,1), paper below — she lands on the LEFT page (1,1). Up: (4,0) is a gap, (3,0) paper — you are back on the left; she to (1,0). Open to 40°: the (5,0) stone shades (2,0). Left — (2,0), she steps onto it too. Close first (the vol. 2 habit) and column 3 is never climbed. hunt.js dark seed 2 #1 with the (0,0) decoy stone made paper: len 13, wrong 10, waits 7, noise 0
    map: [
      '..-.-xG.',
      '-.x-.x--',
      'S-s--x--',
      '....----',
    ],
  },
  {
    id: 'once19', tier: 'mid', chapter: 19, reply: true, waits: 6, needs: ['needsFold', 'needsShade', 'needsReply', 'needsWait', 'needsSeal'],   // 19-4 · mid (the design's 「只封一次」; hunted as hard, len 12 is under the hard gate) · the level has ONE press and it does three things at once — two glues and the seal — so everything that needs the unsealed board (where she stands, you on the wax) must be arranged before it (before: pressed at the start, the board is dead). You (0,3), she (4,0); the wax (1,1) faces (6,1); the glue (4,1) faces the stone (3,1), the glue (1,2) the stone (6,2). Up (the edge: she waits), right onto the glue (1,2) (the crease: she waits), up onto the wax (she waits), down (she to (4,1), the glue). Lean to 40°: right onto the (6,2) stone's shadow at (2,2) (the stone (3,1): she waits), left (she to (5,1)), up onto the wax (the gap (5,0): she waits). Close — the one close: the glue (4,1) pulls the stone (3,1) onto her page, the glue (1,2) pulls (6,2) onto yours, and the wax seals onto (6,1). Open to 70°: step across the crease onto (6,1) (her step towards the crease is the glued stone (4,1): she waits), step back across onto the wax (she to (6,1), its mate) — met. hunt.js once seed 1 #1: len 12, wrong 8, waits 6, noise 0, before
    map: [
      '-x--G-.-',
      '-sxxg..-',
      '.g-.--x-',
      'S-..----',
    ],
  },
  {
    id: 'roof19', tier: 'mid', chapter: 19, reply: true, waits: 5, needs: ['needsFold', 'needsShade', 'needsReply', 'needsWait', 'needsSeal', 'needsSwap'],   // 19-5 · mid (hunted as hard; two sonnet one-shots solved it 2/2 — design-ch19.md §3.3: the sealed board and the crush map are both printed on the sheet, so 「封住的叠不压」 is a one-action consequence (ch18 §0) — by the gate it ships as mid) · a sealed stack never presses: the wax under the stone (6,1) is the one square of her row where the SECOND close does not crush her — but the FIRST close presses it like any paper, and the press that seals is the one you cannot skip. You (6,2) on the right page, she (2,0); the wax (1,1) faces the stone (6,1). Left (she to (3,0)), left (the crease: she waits), right (she back to (2,0)). Lean to 40°: down (she onto the (6,1) stone's shadow at (2,1)), right (she onto the wax), up (the gap (1,0): she waits), down (she onto the (7,2) stone's shadow at (1,2)), left (the stone (2,2): she waits), up (she back onto the wax), right (she to (0,1)). Close: the wax seals onto the stone (6,1) — nobody under it. Stand the book at 90°: left (she steps back onto the wax). Close again: the stone (6,1) comes down on the wax — sealed, it does not press; anywhere else in her row (3,1) it would have. Closed: down (her stack 1 row 2 is paper above (6,2) only: she lands on the right page), one stack away from the crease (the stone (7,2) ahead of her: she waits), up (the stone (6,1): she waits) — meet in stack 1 on (6,2). Close first with her on the wax and the sealing press crushes her. hunt.js roof seed 2 #1: len 18, wrong 11, waits 5, noise 0, before, swaps 1, v2 15
    map: [
      '--G.-x.-',
      '.s-.x.x-',
      '--x-..Sx',
      '.----..-',
    ],
  },
  {
    id: 'far19', tier: 'mid', chapter: 19, reply: true, waits: 1, needs: ['needsFold', 'needsShade', 'needsReply', 'needsWait', 'needsSeal', 'needsPass'],   // 19-6 · mid (hunted as hard; two sonnet one-shots solved it 2/2 — design-ch19.md §3.3: her waits are all printed as geometry (the gap (5,4), the page edge), so the dance is countable; by the ch18 §0 gate it ships as mid) · the pass reversal with a longer road: her parity wait comes AFTER a ride / page switch, so where she stands at the wait is not on the sheet (design-ch18.md §0). hunt.js pass2 seed 1 #1: len 16, par 3, steps 13, wrong 10, ride 1, switches 1, noise 0
    map: [
      '.--sG-.-',
      '..--.x..',
      '.x--.-.x',
      '..---..S',
    ],
  },
  {
    id: 'carry19', tier: 'mid', chapter: 19, reply: true, lamp: 'L', waits: 6, needs: ['needsFold', 'needsShade', 'needsReply', 'needsWait', 'needsHerRide', 'needsSeal'],   // 19-7 · hand-drawn (design-hard-pass.md §8.2): her only ferry out of the pocket is the shadow of the stone the wax will seal — the close that builds your bridge burns hers; carry her first (the closing sweep itself is the last stretch of the ride), then the other stone's shadow lays the mate for her. Sampler label: see design-hard-pass.md §8.2 (tier here is what check.js accepts)
    map: [
      'S.--G-xx',
      '-.x--sx-',
      'x.s---x-',
    ],
  },
  // ---- vol. 5 ch. 20 「寄」 (docs/design-ch20.md): she is on the third page; the flap carries her; two mirrors are none ----
  {
    id: 'near20', tier: 'easy', chapter: 20, trifold: true, reply: true, waits: 4, needs: ['needsFold', 'needsTrifold', 'needsReply', 'needsWait'],   // 20-1 · warm-up · fold the third page first: she lies on the right leaf beside the crease, and every step you take towards her she must wait (the crease) — down (she waits: a gap under her), fold, three steps right (three waits), one close. Hand-drawn (design-ch20.md §3)
    map: [
      'S...-...-..-',
      '...........G',
      '....x...x..-',
    ],
  },
  {
    id: 'under20', tier: 'easy', chapter: 20, trifold: true, reply: true, waits: 3, needs: ['needsFold', 'needsTrifold', 'needsReply', 'needsWait'],   // 20-2 · the third page will not fold down onto a stone under HER: she stands on the third page right over the right-page stone (6,2), and one step right walks her over the other stone (7,2). Left (she to (12,2), over paper), fold, then three steps right (she waits at the crease three times), close. Hand-drawn
    map: [
      '.S........x.',
      '.....xx...G.',
      '....-.....-.',
    ],
  },
  {
    id: 'before20', tier: 'easy', chapter: 20, trifold: true, reply: true, waits: 1, needs: ['needsFold', 'needsTrifold', 'needsReply', 'needsWait'],   // 20-3 · hunted as hard (design-ch20.md §0 #1: the sheet prints the folded board, not where she is after a flat step and THEN the fold) · fold first and the level is dead (the gap (4,2) stops you one stack short, and she stands over the stone (6,2) anyway); down, then one step towards the crease while the third page lies flat — her mirror is across HER crease, so after the fold she is two stacks over — then fold, then two steps away from the crease (she waits once at the leaf's edge), close. Hand-drawn
    map: [
      '.S.--.------',
      '...-.x....G.',
      '.----.------',
    ],
  },
  {
    id: 'block20', tier: 'mid', chapter: 20, trifold: true, reply: true, waits: 5, needs: ['needsFold', 'needsTrifold', 'needsReply', 'needsWait'],   // 20-4 · mid (design-hard-pass.md §7: long, not a reversal; relabelled from hard) · mut20 from the 20-A seed (design-hard-pass.md): lean the book to 70° and walk the left page (she answers, four waits at the gaps and the crease), lay it flat, fold the third page with her on it, one step, lay it back, close, three steps down the stacks. One-shot gate 0/2 (design-ch20.md §3.3). Not the 20-A concept as drawn: the flap refusal is not the trick, the long lean-walk is
    map: ['xS--.x.--x.-','--...x--.G.x','x-...xx-....','------------'],
  },
  {
    id: 'last20', tier: 'mid', chapter: 20, trifold: true, reply: true, waits: 6, needs: ['needsFold', 'needsTrifold', 'needsReply', 'needsWait'],   // 20-5 · mid (re-gated 11/04 with the fixed sheet: 2/2 sonnet one-shots solved it, docs/hunts/samplers/last20.*; was hard on a poisoned 0/2) · mut20 from the 20-A seed: lean to 40° and walk the left page a long way (a dozen steps, five waits of hers), lay flat, fold the third page onto the right page, close, then down, down in the stacks (the closed step down also switches page; the sixth wait is the last step). Fixed 11/04: the old note said three waits and right, down. One-shot gate 0/2 (design-ch20.md §3.3)
    map: ['xS-..x--.-.-','-.--.xxx.G..','.--...----x.','------------'],
  },
  {
    id: 'first20', tier: 'easy', chapter: 20, trifold: true, reply: true, waits: 5, needs: ['needsFold', 'needsTrifold', 'needsReply', 'needsWait', 'needsShade', 'needsSeal', 'needsPass'],   // 20-6 · tier easy is PROVISIONAL (check.js gate: easy passes; mid TOO SHORT 9<11; hard/final TOO SHORT + TOO READABLE) — sampler label hard, 2/2 failed on the natural same-beat entry (docs/hunts/samplers/first20.*) · hand-drawn (design-hard-pass.md §8.1): the one close seals the wax (3,2) onto an EMPTY square (third page (11,2), two mirrors home); the meeting is after it, open, through the sealed pair — and she must be in first
    map: ['---.--------', '-..-----S-xG', '---s-------.', '------------'],
  },
  {
    id: 'send20', tier: 'easy', chapter: 20, trifold: true, reply: true, waits: 2, needs: ['needsFold', 'needsTrifold', 'needsReply', 'needsWait'],   // 20-7 · the last letter (moved to the end 11/04, design-hard-pass.md §7: no 20-B was buildable, the wax letter closes the volume) · this letter closes once: with the third page flat a close throws her off the book; up (she waits: the page edge), fold it first, three steps out along the top row to the wax (she waits twice at the leaf's edge), then the one close — the wax (1,1) seals onto her square (third page (9,1), through the right page's hole (8,1)): the two of you in one stack, sealed. Walk flat first and she stands over the right page's stones (5,1) (6,1): the fold is refused until you walk her back. Hand-drawn
    map: [
      's...xx.-.G..',
      '---S..---...',
      '------------',
    ],
  },
  // ---- vol. 6 「过年」 · Chapter 21 「留」 (docs/design-vol6.md): one sheet, walked twice. relay: true — he walks S → G on New Year's Eve, the
  // day breaks, and she walks S → G on the sheet exactly as he left it (squares, hinge). lamp is [night, morning]: the light changes
  // sides. Solved and sampled by tools/relay.js, not by check.js's one-pass metrics. 
  {
    id: 'bridge21', tier: 'teach', chapter: 21, relay: true, lamp: ['L', 'R'],   // 21-1 · teaching · stand the page: the stone rolls into the river and the tabs rise. He walks out; the day breaks; the stone is still in the river and the book still stands — she walks straight across on what he did
    map: [
      'S....-..',
      'x..pp-rG',
      '.....-..',
    ],
  },
  {
    id: 'shut21', tier: 'teach', chapter: 21, relay: true, lamp: ['L', 'R'],   // 21-2 · teaching · the door has water on every side: the night ends in the shut book, and the morning begins in it
    map: [
      'S...----',
      '-.-.-G--',
      '....----',
    ],
  },
  {
    id: 'door21', tier: 'easy', chapter: 21, relay: true, lamp: ['L', 'R'], relayNeeds: true,   // 21-3 · easy · one loose stone stands in the only way to the door across the river, one drop of glue on the only square outside the house. Close at once and the glue takes the stone out of his way — onto her doorstep. Stand the page and lay it flat first: the stone rolls into the river
    map: [
      'x-----xG',
      'Sg...-.r',
      '-x--...-',
    ],
  },
  {
    id: 'habit21', tier: 'mid', chapter: 21, relay: true, lamp: ['L', 'R'], relayNeeds: true,   // 21-4 · the turn · the stone has two squares left to roll and he needs only one of them. Close, walk down, lay it flat, out of the door — the habit of twenty chapters — uses both: it stops against the crease on the one stack she has to walk through. Open only half way, step along the bottom row, close again over the left stone's back, and leave by the shut book: the last roll is hers
    map: [
      '---S--..',
      '-x....rG',
      '..x-..-.',
    ],
  },
  {
    id: 'crane21', tier: 'mid', chapter: 21, relay: true, lamp: ['L', 'R'], relayNeeds: true, gift: true,   // 21-5 · mid · the chapter's end (design: 「鹤要回来」) · the crane carries him over; at home every square but the crane's lies under a stone, and a crane does not come down where somebody stands (logic.js fly), so in the morning she can neither shut the book from her door nor call the crane. Once he is off it he closes the book one more time: no use to him, it sends the crane home empty.
    map: [
      '----...-',
      '---x....',
      'x.Sh.xxG',
    ],
  },
  {
    id: 'hold21', tier: 'mid', chapter: 21, optional: true, relay: true, lamp: ['L', 'R'], relayNeeds: true, gift: true,   // 21 · 暗信 · crane21 with a loose stone at (8,2): he sends the crane home standing in front of the stone, and leaves by the half-open book, so that it never passes upright again
    map: [
      '----...-',
      '---x...r',
      'x.Sh.xxG',
    ],
  },

  // ---- Chapter 22 「晨」: the light changes sides, and the shadows change pages with it
  {
    id: 'swap22', tier: 'teach', chapter: 22, relay: true, lamp: ['L', 'R'], needsNight: true, needsMorning: true,   // 22-1 · teaching · he crosses on the shadow of the left stone; the same lean, the other lamp: hers lies on the left page
    map: [
      '--....G-',
      '--x--x-.',
      'S..pp--.',
    ],
  },
  {
    id: 'carry22', tier: 'teach', chapter: 22, relay: true, lamp: ['L', 'R'], needsNight: true, needsMorning: true,   // 22-2 · teaching · the stone that shaded him casts nothing in the morning; she shuts the book once, the glue takes it across, and there it shades her
    map: [
      '-S.pp..-',
      'x------g',
      '-..pp..G',
    ],
  },
  {
    id: 'road22', tier: 'mid', chapter: 22, relay: true, lamp: ['L', 'R'], relayNeeds: true, needsNight: true,   // 22-3 · the crane lands on glue: it flies once. He does not ride it, he takes the road of shadow only the night lamp makes; the crane is hers
    map: [
      '.x..-.G-',
      '.hS---g-',
      '-x.pp--.',
    ],
  },
  {
    id: 'hold22', tier: 'mid', chapter: 22, relay: true, lamp: ['L', 'R'], relayNeeds: true, needsNight: true, needsMorning: true,   // 22-4 · one step more before he leans the book: he stands in front of the second stone, it stays high, and in the morning its shadow reaches her water
    map: [
      '..-S--G-',
      '-.-.-.rr',
      '--x-.-..',
    ],
  },
  {
    id: 'steal22', tier: 'hard', chapter: 22, relay: true, lamp: ['L', 'R'], relayNeeds: true, needsNight: true, needsMorning: true,   // 22-5 · the chapter's end · shutting the book is the short way over, and the glue clears the road for him with it — the stone whose shadow she needs. He goes by the tabs and rides a shadow instead; not one close
    map: [
      '.-S-...-',
      'g-.pp.-x',
      '.x...--G',
    ],
  },

  // ---- Chapter 23 「羊」: the paper goat climbs one square each time the page passes upright. Two boards, to see whether the rule holds
  {
    id: 'up23', tier: 'teach', chapter: 23, relay: true, lamp: ['L', 'R'],   // 23-1 · teaching · one stand of the page: the goat climbs out of the way, the stone rolls down, and they hold each other
    map: [
      '----...G',
      '---xy..r',
      '--Spp---',
    ],
  },
  {
    id: 'stay23', tier: 'hard', chapter: 23, relay: true, lamp: ['L', 'R'], relayNeeds: true,   // 23-5 · the chapter's end · the stone needs two passes to fill the river, the goat may climb once: he stands above it, lays the book flat and shuts it again, and goes out by the shut book
    map: [
      '----G-.r',
      '-------.',
      '-----y..',
      'S...----',
    ],
  },
];

if (typeof module !== 'undefined') module.exports = LEVELS;
