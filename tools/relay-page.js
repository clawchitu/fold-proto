// Relay levels on the real page, with real clicks: the solver's route is walked in a browser, and after every action the board, the figure, the
// angle, the pass and the win must be the engine's, and the figure must be drawn on its square. Then undo, all the way back to the first evening.
//   npm i --no-save playwright && npx playwright install chromium
//   node tools/relay-page.js [level id …] [--phone] [--webkit]          PLAYWRIGHT / BROWSER_PATH: another copy of either
'use strict';
const assert = require('assert'), fs = require('fs'), http = require('http'), path = require('path');
const pw = require(process.env.PLAYWRIGHT || 'playwright');
const L = require('../logic.js'), E = require('./engine.js'), R = require('./relay.js'), LEVELS = require('../levels.js');
const args = process.argv.slice(2), phone = args.includes('--phone'), ids = args.filter((a) => !a.startsWith('--'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }, root = path.join(__dirname, '..');
const server = http.createServer((q, r) => { const f = path.join(root, q.url.split('?')[0].replace(/\.\./g, '')); fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': TYPES[path.extname(f)] || 'text/plain' }); r.end(b); }); });

(async () => {
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const browser = await pw[args.includes('--webkit') ? 'webkit' : 'chromium'].launch(process.env.BROWSER_PATH ? { executablePath: process.env.BROWSER_PATH } : {});
  const ctx = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: !args.includes('--webkit') } : { viewport: { width: 1350, height: 700 } });
  const p = await ctx.newPage(), errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript(() => localStorage.setItem('fold.dawn', '1'));
  const page = () => p.evaluate(() => { const g = FoldGame, s = g.state; return [s.phase, s.char.c, s.char.r, Math.round(g.angle), s.lamp, g.won, s.grid.map((r) => r.join('')).join('/')].join(' '); });
  const engine = (e) => [e.s.phase, e.s.char.c, e.s.char.r, e.angle, e.s.lamp, e.won, e.s.grid.map((r) => r.join('')).join('/')].join(' ');
  const settle = async (want) => { let got; for (let i = 0; i < 60; i++) { got = await page(); if (got === want) break; await p.waitForTimeout(100); } return got; };
  const root0 = `http://127.0.0.1:${server.address().port}/index.html`;
  for (const lv of LEVELS.filter((l) => l.relay && (!ids.length || ids.includes(l.id)))) {
    await p.goto(`http://127.0.0.1:${server.address().port}/index.html?level=${lv.id}`); await p.waitForTimeout(400);
    const A = R.analyse(lv), sol = R.solution(A), e = E.create(lv), seen = [engine(e)];
    // one action per tap: a run of steps is one tap on its last square
    const acts = []; for (const [P, route] of [[A.night, sol.night], [A.day, sol.day]]) route.forEach((x, i) => { if (x.e.step && i && route[i - 1].e.step) acts.pop(); acts.push(x.e.step ? { to: P.node.get(x.k) } : { fold: x.e.hinge }); });
    for (const a of acts) {
      if (a.to) {
        E.pushUndo(e); const r = E.walk(e, a.to); assert.ok(!r.no, lv.id + ' walk ' + r.no);
        const at = await p.evaluate(({ c, r }) => { const g = FoldGame, b = g.cells()[r][g.mode === 'fold' && c > 3 ? 7 - c : c].getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }, a.to);
        await p.mouse.click(at[0], at[1]);
      } else { E.pushUndo(e); const r = E.turn(e, a.fold); E.rest(e); assert.ok(!r.ev.some((x) => x.type === 'die')); await p.evaluate((n) => FoldGame.foldTo(n), a.fold); }
      const want = engine(e); assert.strictEqual(await settle(want), want, `${lv.id} after ${JSON.stringify(a.to ? { c: a.to.c, r: a.to.r } : a)}`);
      seen.push(want);
      await p.waitForTimeout(e.s.phase && seen.length > 1 && seen[seen.length - 2][0] === '0' ? 1900 : 420);   // the dawn runs out, the figure arrives
      const off = await p.evaluate(() => { const g = FoldGame, s = g.state, a = document.querySelector('.char').getBoundingClientRect(), b = g.cells()[s.char.r][s.char.c].getBoundingClientRect(); return Math.hypot(a.x + a.width / 2 - b.x - b.width / 2, a.y + a.height / 2 - b.y - b.height / 2); });
      assert.ok(off < 8, `${lv.id}: the figure is drawn ${Math.round(off)} px off its square`);
    }
    assert.ok(e.won); await p.waitForTimeout(700); assert.ok(await p.evaluate(() => !document.querySelector('#sheet-win').hidden), lv.id + ': the end is shown');
    for (let i = seen.length - 2; i >= 0; i--) { await p.evaluate(() => FoldGame.undo()); assert.strictEqual(await settle(seen[i]), seen[i], lv.id + ': undo'); }
    console.log(`${lv.id}: ${acts.length} actions and back, page = engine`);
  }
  // A shadow brings the figure to the door in mid-turn: the night ends there and the page stops; in the morning it is the win, and nothing after it counts.
  for (const [q, to, lamp] of [['..x.-G--,----S---&lamp=LR', 150, ['L', 'R']], ['--G-.x..,---S----&lamp=RL', 180, ['R', 'L']], ['--G-.x..,---S----&lamp=RR', 180, ['R', 'R']]]) {
    await p.goto(`${root0}?board=${q}`); await p.waitForTimeout(400);
    const e = E.create({ map: q.split('&')[0].split(','), relay: true, lamp }), up = { c: e.s.start.c, r: 0 };
    const pass = async () => {
      E.turn(e, 110); await p.evaluate(() => FoldGame.foldTo(110)); await settle(engine(e));
      E.walk(e, up); await p.evaluate(({ c, r }) => FoldGame.tap(c, r), up); await settle(engine(e)); await p.waitForTimeout(250);
      E.turn(e, to); await p.evaluate((a) => FoldGame.foldTo(a), to); const want = engine(e); assert.strictEqual(await settle(want), want, q);
      await p.waitForTimeout(2000); assert.strictEqual(await page(), want, q + ': and it stays so');
    };
    await pass(); assert.strictEqual(e.s.phase, 1, q); if (lamp.join() === 'R,R') { E.turn(e, 0); await p.evaluate(() => FoldGame.foldTo(0)); await p.waitForTimeout(600); await pass(); assert.ok(e.won); assert.ok(await p.evaluate(() => !document.querySelector('#sheet-win').hidden)); }
  }
  console.log('carried to the door: page = engine');
  // The hand leaves the book between two marks and he walks out: the angle she gets keeps the posture, and nothing passes upright by it
  const slide = async (v) => { await p.evaluate((x) => { const s = document.querySelector('#fold'); s.value = x; s.dispatchEvent(new Event('input')); s.dispatchEvent(new Event('change')); }, v); await p.waitForTimeout(450); };
  for (const [from, v, want, mode] of [[130, 152, 150, 'open'], [0, 58, 55, 'open'], [130, 121, 125, 'open'], [0, 63, 65, 'pop']]) {
    await p.goto(`${root0}?board=....S..G,--------`); await p.waitForTimeout(400); await p.evaluate((a) => FoldGame.foldTo(a), from); await p.waitForTimeout(600); await slide(v);
    await p.evaluate(() => FoldGame.tap(7, 0)); await p.waitForTimeout(2800);
    assert.deepStrictEqual(await p.evaluate(() => [FoldGame.state.phase, FoldGame.angle, FoldGame.mode, FoldGame.state.morning.angle]), [1, want, mode, want], 'left at ' + v);
  }
  // … and a turn is judged at the marks only, as the engine does it: here the shadow is gone by the next one
  {
    await p.goto(`${root0}?board=x---..-G,----S...`); await p.waitForTimeout(400); const e = E.create({ map: ['x---..-G', '----S...'], relay: true, lamp: ['L', 'R'] });
    for (const a of [150, { c: 6, r: 0 }, 180]) { if (a.c) { E.walk(e, a); await p.evaluate(({ c, r }) => FoldGame.tap(c, r), a); } else { E.turn(e, a); await p.evaluate((x) => FoldGame.foldTo(x), a); } await settle(engine(e)); await p.waitForTimeout(700); }
    assert.strictEqual(await page(), engine(e), 'between the marks nothing is judged');
  }
  // Leaning low, the squares that hide the figure or a shadow are glass once the camera has come round — and none when the page is up again
  await p.goto(`${root0}?level=road22`); await p.waitForTimeout(400); await p.evaluate(() => FoldGame.foldTo(150)); await p.waitForTimeout(1200);
  const glass = () => p.evaluate(() => { const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > a.width * 0.2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > a.height * 0.2, you = document.querySelector('.char').getBoundingClientRect(); const right = FoldGame.cells().flatMap((row) => row.slice(4)); return [right.filter((el) => el.classList.contains('glass')).length, right.filter((el) => hit(you, el.getBoundingClientRect()) && !el.classList.contains('glass')).length]; });
  { const [n, hidden] = await glass(); assert.ok(n > 0 && hidden === 0, `glass ${n}, still hiding ${hidden}`); }
  await p.evaluate(() => FoldGame.foldTo(60)); await p.waitForTimeout(700); assert.strictEqual((await glass())[0], 0);
  console.log('between the marks: page = engine');
  // A hand on the crease, trembling round 90°: the page passes upright once, whichever way it came; stones and goats move one square for it.
  const base = root0, loose = LEVELS.find((l) => l.chapter === 9).id;
  for (const [url, relay] of [[`${base}?board=S......G,....-..r,....y...`, true], [`${base}?level=${loose}`, false]]) {
    const open = async (from) => { await p.goto(url); await p.waitForTimeout(400); if (from) { await p.evaluate((a) => FoldGame.foldTo(a), from); await p.waitForTimeout(700); } await p.evaluate(() => { window.passes = 0; FoldGame.bus.on('roll', () => window.passes++); }); };
    // fold angles, by the drag handle; the hand trembles t degrees to either side of the last one, then lets go
    const drag = async (to, t) => {
      const [x, y, w, a0] = await p.evaluate(() => { const b = document.querySelector('#grab').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2, document.querySelector('.page.left').offsetWidth, FoldGame.angle]; });
      const go = (a) => p.mouse.move(x - ((a - a0) / 180) * w, y);
      await p.mouse.move(x, y); await p.mouse.down();
      for (let i = 1; i <= 8; i++) await go(a0 + ((to - a0) * i) / 8);
      for (let i = 0; i < 12; i++) await go(to + (i % 2 ? t : -t));
      await go(to); await p.mouse.up(); await p.waitForTimeout(600);
      return p.evaluate(() => [window.passes, Math.round(FoldGame.angle), FoldGame.state.grid.map((r) => r.join('')).join('/')]);
    };
    await open(0); let got = await drag(90, 0.7); assert.deepStrictEqual(got.slice(0, 2), [1, 90], 'from flat, trembling at 90°');
    if (relay) assert.strictEqual(got[2], 'S......G/....-.r./.....y..', 'one square each');
    await open(180); got = await drag(relay ? 84 : 89.2, relay ? 3 : 0.2); assert.deepStrictEqual(got.slice(0, 2), [0, 90], 'from shut, let go near 90°: it stands, nothing has passed');
    got = await drag(74, 1); assert.deepStrictEqual(got.slice(0, 2), [relay ? 1 : 0, 74], 'laid back past it: once (that level’s stone has nowhere left to roll), and the magnet does not pull it through again');
    { const at = await p.evaluate(() => { const b = document.querySelector('#grab').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }); await p.mouse.move(...at); await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(500); assert.strictEqual(await p.evaluate(() => Math.round(FoldGame.angle)), 74, 'a touch without a move does nothing'); }
    if (relay) { await open(180); await p.evaluate(() => FoldGame.foldTo(90)); await p.waitForTimeout(600); await p.evaluate(() => FoldGame.foldTo(180)); await p.waitForTimeout(600); assert.strictEqual(await p.evaluate(() => window.passes), 0, 'shut, 90°, shut: never past upright'); }
  }
  console.log('a trembling hand: one pass');
  assert.deepStrictEqual(errors, []);
  await browser.close(); server.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
