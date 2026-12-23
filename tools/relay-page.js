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
  // What the review of 12-22 found on the page (docs/design-vol6.md has the rules)
  {
    const open = async (id) => { await p.goto(`${root0}?level=${id}`); await p.evaluate(() => I18N.setLang('en')); await p.waitForTimeout(400); }, cell = () => p.evaluate(() => document.documentElement.style.getPropertyValue('--cell'));
    const at = () => p.evaluate(() => { const s = FoldGame.state; return [s.phase, s.char.c, s.char.r, Math.round(FoldGame.angle)]; });
    // the finger is taken off the slider without a word (a call, another app): the actions after it are undone one by one
    for (const lost of ['pointercancel', 'hidden']) {
      await open('bridge21');
      await p.evaluate((how) => { const s = document.querySelector('#fold'); s.dispatchEvent(new PointerEvent('pointerdown')); s.value = 45; s.dispatchEvent(new Event('input')); if (how === 'hidden') { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; } else s.dispatchEvent(new PointerEvent(how)); }, lost);
      await p.waitForTimeout(400); for (const c of [1, 2]) { await p.evaluate((x) => FoldGame.tap(x, 0), c); await p.waitForTimeout(400); }
      for (const want of [[0, 1, 0, 45], [0, 0, 0, 45], [0, 0, 0, 0]]) { await p.evaluate(() => FoldGame.undo()); assert.deepStrictEqual(await at(), want, lost + ': one undo, one action'); }
    }
    // an undo keeps the hint open; the dawn puts it away, and the book takes its room back
    await open('bridge21'); const size = await cell(); await p.evaluate(() => FoldGame.tap(1, 0)); await p.waitForTimeout(400); await p.click('#btn-hint'); await p.click('#btn-hint'); await p.click('#btn-undo'); await p.waitForTimeout(500);
    assert.ok(await p.isVisible('#hint'), 'the hint stays through an undo');
    await p.evaluate(() => FoldGame.foldTo(90)); await p.waitForTimeout(700); await p.evaluate(() => FoldGame.tap(7, 1)); await p.waitForFunction(() => FoldGame.state.phase === 1 && !document.querySelector('.char.gone') && I18N.t('relay.day') === document.querySelector('#level-line').textContent.split(' · ')[0]);
    assert.ok(!(await p.isVisible('#hint'))); assert.strictEqual(await cell(), size, 'the book is as large as before the hint');
    // a tap through the margin of the leaning page reaches the square under it
    await open('bridge21'); await p.evaluate(() => FoldGame.foldTo(145)); await p.waitForTimeout(1200);
    const m = await p.evaluate(() => { const b = FoldGame.cells()[1][1].getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height / 2; return [x, y, document.elementFromPoint(x, y).id]; });
    assert.strictEqual(m[2], 'page-right'); await p.mouse.click(m[0], m[1]); await p.waitForTimeout(700); assert.deepStrictEqual(await at(), [0, 1, 1, 145], 'the margin lets the tap through');
    // what is shown is said: the stone that rolled as the page came to stand, at the end of the turn's own line — and a hand that never stands still does not keep it back
    await open('bridge21'); await p.click('.presets [data-a="90"]'); await p.waitForTimeout(1100);
    const [shown, said] = await p.evaluate(() => [document.querySelector('#toast').textContent, document.querySelector('#live').textContent]); assert.ok(shown && said.includes(shown), `shown: ${shown} said: ${said}`);
    await open('bridge21'); assert.ok(await p.evaluate(async () => { const s = document.querySelector('#fold'), said = []; s.dispatchEvent(new PointerEvent('pointerdown')); for (let i = 0; i < 60; i++) { s.value = 95 + (i % 2); s.dispatchEvent(new Event('input')); await new Promise((ok) => setTimeout(ok, 50)); said.push(document.querySelector('#live').textContent); } s.dispatchEvent(new Event('change')); return said.some((x) => x.includes(I18N.t('relay.filled', { pos: I18N.t('pos', { r: 2, c: 6 }) }))); }), 'said while the hand still trembles');
    // under the night lamp a stone on the right page casts no shadow, and is not said to
    await p.goto(`${root0}?board=S.....xG`); await p.evaluate(() => I18N.setLang('en')); await p.waitForTimeout(400);
    { const said = await p.evaluate(() => FoldA11y.label(6, 0)); assert.ok(/stone/.test(said) && !/shadow/.test(said), said); }
    // the squares a screen reader touches, and the ring of the keyboard, lie on the squares that are drawn
    await open('road22'); const off = () => p.evaluate(() => Math.max(...[...document.querySelectorAll('#a11y-grid [role=gridcell]')].map((e) => { const a = e.getBoundingClientRect(), b = FoldGame.cells()[e.dataset.r][e.dataset.c].getBoundingClientRect(); return Math.hypot(a.x - b.x, a.y - b.y); })));
    for (const a of [90, 125, 150, 180, null, 90]) { await p.evaluate((x) => (x == null ? FoldGame.undo() : FoldGame.foldTo(x)), a); await p.waitForTimeout(1100); assert.ok((await off()) < 2, `at ${a}: ${await off()} px off`); }
    // tilting: an undo is not taken back by the phone that has not moved
    if (phone) {
      await open('bridge21'); await p.evaluate(() => { DeviceOrientationEvent.requestPermission = undefined; });
      const tilt = (g) => p.evaluate(async (gamma) => { for (let i = 0; i < 25; i++) { window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { gamma })); await new Promise((ok) => setTimeout(ok, 16)); } }, g);
      await p.click('#btn-tilt'); await tilt(20); await p.evaluate(() => FoldGame.tap(1, 0)); await p.waitForTimeout(400); await tilt(50); assert.strictEqual((await at())[3], 129); await p.click('#btn-undo'); await tilt(50); assert.deepStrictEqual(await at(), [0, 0, 0, 51], 'undone, and it stays so');
      await tilt(20); await tilt(40); assert.strictEqual((await at())[3], 103, 'the phone takes hold again where the book lies');
      // … nor is a new start, a death or a dawn: the book stays where they laid it until the phone has come past there. fold: what the tilt is asked for
      const lean = (fold) => tilt((fold / 180) * 70), lie = async (what, want) => { for (let i = 0; i < 4; i++) await lean(lie.at); assert.deepStrictEqual(await at(), want, what); }, tiltOn = async () => { await p.evaluate(() => { DeviceOrientationEvent.requestPermission = undefined; window.deaths = 0; FoldGame.bus.on('crush', () => window.deaths++); }); await p.click('#btn-tilt'); }, deaths = () => p.evaluate(() => window.deaths);
      await open('crane21'); await tiltOn(); lie.at = 180;
      await lie('dead in the night', [0, 2, 2, 0]); assert.strictEqual(await deaths(), 1, 'dead once');
      await lean(3); await lean(60); assert.strictEqual((await at())[3], 60, 'taken up again'); lie.at = 60;
      await p.click('#btn-reset'); await lie('begun again', [0, 2, 2, 0]);
      await p.click('.presets [data-a="90"]'); await lie('a button turns it past the phone', [0, 2, 2, 90]);
      await lean(120); await p.waitForTimeout(100); assert.strictEqual((await at())[3], 120, 'taken up as the phone comes past');
      await p.evaluate(() => FoldGame.go(FoldGame.levels.findIndex((l) => l.id === 'shut21'))); lie.at = 120; await lie('the next level', [0, 0, 0, 0]);
      // a morning that begins at 150: the phone goes six degrees on, the book shuts on her; it is not shut again from there
      await p.goto(`${root0}?board=G.S..x..`); await p.waitForTimeout(400); await tiltOn(); await lean(150); await p.evaluate(() => FoldGame.tap(0, 0)); await p.waitForTimeout(700); assert.strictEqual((await at())[0], 1);
      lie.at = 120; await lean(120); await p.waitForTimeout(2500); await lie('across the dawn', [1, 2, 0, 150]);
      await lean(150); lie.at = 156; await lie('dead in the morning', [1, 2, 0, 150]); assert.strictEqual(await deaths(), 1, 'dead once, in the morning too');
      await lean(120); assert.strictEqual((await at())[3], 120, 'and taken up again');
      await p.click('#btn-reset'); await p.click('#reset-morning'); await lie('the morning again', [1, 2, 0, 150]);
      await lean(120); await p.click('#btn-reset'); await p.click('#reset-whole'); await lie('the whole letter again', [0, 2, 0, 0]);
    }
  }
  console.log('the hint, the lost finger, the margin, the spoken line');
  // The page with volume six alone: what it remembers, what it calls its levels, and the double tap on 「下一关」
  {
    const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'vol6-')); require('child_process').execFileSync('node', [path.join(__dirname, 'build-vol6.js'), dir]);
    const url = 'file://' + path.join(dir, 'index.html'), start = async () => { await p.goto(url); await p.waitForTimeout(500); }, where = () => p.evaluate(() => { const g = FoldGame; return [g.levels[g.index].id, g.state.phase, Math.round(g.angle), g.canUndo()]; });
    await start(); assert.deepStrictEqual(await where(), ['bridge21', 0, 0, false], 'the first visit begins at the first level');
    // numbers of the page before, and an id from another one
    await p.evaluate(() => localStorage.setItem('fold.done', '[0,4,5,12,99,"elsewhere"]')); await start();
    const ids = ['bridge21', 'crane21', 'hold21', 'stay23'], ticks = () => p.evaluate(() => [...document.querySelectorAll('#level-grid .lv')].flatMap((b, i) => (b.classList.contains('done') ? [FoldGame.levels[i].id] : [])));
    for (let i = 0; i < 2; i++) { assert.deepStrictEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('fold.done'))), [...ids, 'elsewhere']); await p.click('#btn-levels'); assert.deepStrictEqual(await ticks(), ids); await start(); }
    // one number for a level: the title, the list, the list read aloud, the level read aloud
    for (const l of ['zh', 'en', 'ja', 'ko']) {
      await p.evaluate((x) => I18N.setLang(x), l); await p.click('#btn-levels'); await p.waitForTimeout(50);
      const list = await p.evaluate(() => [...document.querySelectorAll('#level-grid .lv')].map((b) => [b.querySelector('span').textContent, b.getAttribute('aria-label')])); await p.keyboard.press('Escape');
      let n = 0, dark = 0;
      for (const [i, lv] of LEVELS.filter((x) => x.chapter >= 21).entries()) {
        const k = lv.optional ? ++dark : ++n; await p.evaluate((x) => FoldGame.go(x), i); await p.waitForTimeout(80);
        const got = await p.evaluate(() => [document.querySelector('#level-name').textContent, document.querySelector('#live').textContent]);
        const want = await p.evaluate(({ k, id, dark }) => { const { name, line } = I18N.level(id), T = I18N.t, s = FoldGame.state, at = (c, r) => T('pos', { r: r + 1, c: c + 1 }), g = s.grid.findIndex((row) => row.includes('G')); const up = (x) => x[0].toUpperCase() + x.slice(1);
          return { tag: dark ? T('darkTag') : String(k), aria: up(T(dark ? 'darkHead' : 'lvAria', { n: k, name })), head: T(dark ? 'darkHead' : 'levelHead', { n: k, total: 12, name }), said: up(T(dark ? 'introDark' : 'intro', { n: k, name, line, you: at(s.char.c, s.char.r), goal: at(s.grid[g].indexOf('G'), g) })) }; }, { k, id: lv.id, dark: !!lv.optional });
        assert.strictEqual(list[i][0], want.tag, lv.id); assert.ok(list[i][1].startsWith(want.aria), `${list[i][1]} / ${want.aria}`); assert.deepStrictEqual(got, [want.head, want.said], `${l} ${lv.id}`);
      }
    }
    // left in the middle of a morning, the page comes back to that level, from its evening
    await p.evaluate(() => FoldGame.go(1)); await p.evaluate(() => FoldGame.go(0)); await p.waitForTimeout(300); await p.evaluate(() => FoldGame.foldTo(90)); await p.waitForTimeout(700); await p.evaluate(() => FoldGame.tap(7, 1)); await p.waitForFunction(() => FoldGame.state.phase === 1); await p.waitForTimeout(2000);
    // … and the win, with a double tap on what follows
    await p.evaluate(() => FoldGame.tap(7, 1)); await p.waitForSelector('#sheet-win:not([hidden])'); await p.waitForTimeout(600);
    const b = await p.evaluate(() => { const r = document.querySelector('#btn-next').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }), press = (x, y) => (phone ? p.touchscreen.tap(x, y) : p.mouse.click(x, y));
    await press(...b); await p.waitForTimeout(90); await press(...b); await p.waitForTimeout(1100); assert.deepStrictEqual(await where(), ['shut21', 0, 0, false], 'the second tap does nothing');
    await p.click('.presets [data-a="180"]'); await p.waitForTimeout(900); assert.strictEqual((await where())[2], 180, 'and the buttons work again');
    await p.evaluate(() => FoldGame.go(7)); await p.waitForTimeout(700); await p.evaluate(() => FoldGame.foldTo(90)); await p.waitForTimeout(600); await start(); assert.deepStrictEqual(await where(), ['carry22', 0, 0, false], 'back at the level it was left at');
    await p.goto(url + '?level=bridge21'); await p.waitForTimeout(300); assert.strictEqual((await where())[0], 'bridge21', 'a link names its level');
    fs.rmSync(dir, { recursive: true });
  }
  console.log('what the page remembers, its numbers, the double tap');
  assert.deepStrictEqual(errors, []);
  await browser.close(); server.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
