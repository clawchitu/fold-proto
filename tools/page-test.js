// The page in a real browser, with real clicks and drags. After every action its board, figures, face, angle and win must be the engine's, and
// you, she and every shadow must be DRAWN on their square.
//   npm i --no-save playwright && npx playwright install chromium webkit
//   node tools/page-test.js [chromium|webkit] [--levels vol5|all|none] [--case words] [--phone]
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const pw = require(process.env.PLAYWRIGHT || 'playwright');
const L = require('../logic.js'), LEVELS = require('../levels.js'), C = require('./check.js'), E = require('./engine.js');
const { solution } = require('./trace.js');
const args = process.argv.slice(2), opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const browserName = args.includes('webkit') ? 'webkit' : 'chromium', which = opt('--levels', 'vol5');
const viewport = args.includes('--phone') ? { width: 390, height: 844 } : { width: 1280, height: 800 };
// where a hand can leave the page: not within the magnets
const ANGLES = [0, 30, 35, 40, 45, 50, 55, 60, 65, 75, 90, 100, 105, 110, 115, 120, 125, 130, 135, 140, 145, 150, 155, 160, 180];
const at = (id) => LEVELS.findIndex((l) => l.id === id);
const said = (s, won) => [s.char.c, s.char.r, s.her && [s.her.c, s.her.r], s.face, s.grid.map((r) => r.join('')).join('/'), won].join();
let p, checks = 0;

const get = () => p.evaluate(() => { const s = FoldGame.state; return { char: s.char, her: s.her, face: s.face, grid: s.grid, angle: FoldGame.angle, won: FoldGame.won, toast: document.querySelector('#toast').textContent }; });
async function idle() {
  let last = '', n = 0;
  for (let i = 0; i < 150 && n < 3; i++) {
    await p.waitForTimeout(70);
    const s = await p.evaluate(() => JSON.stringify([FoldGame.state.char, FoldGame.state.her, FoldGame.state.face, FoldGame.state.grid, FoldGame.angle, !!document.querySelector('.fall')]));
    n = s === last ? n + 1 : 0; last = s;
  }
}
const drawn = () => p.evaluate(() => {
  const s = FoldGame.state, cells = FoldGame.cells(), out = [], x = (e) => e.style.getPropertyValue('--x') + ',' + e.style.getPropertyValue('--y');
  const fig = (name, el, f) => {
    if (!f || f.c < 0) return;   // the left page, lying aside in the third page's view, has no visible column
    const c = cells[f.r][f.c], a = el.getBoundingClientRect(), b = c.getBoundingClientRect(), off = Math.hypot(a.x + a.width / 2 - b.x - b.width / 2, a.y + a.height / 2 - b.y - b.height / 2);
    if (el.parentNode !== c.parentNode || x(el) !== x(c) || off > 4) out.push(`${name} (${f.c},${f.r}) is drawn on ${el.parentNode.id} ${x(el)}, ${Math.round(off)} px off`);
  };
  fig('you', document.querySelector('.char:not(.her)'), s.char); fig('she', document.querySelector('.char.her'), s.her);
  const sh = [...document.querySelectorAll('.shadow')], keys = [...FoldGame.shade.keys()];
  if (sh.length !== keys.length) out.push(`${sh.length} shadows drawn, ${keys.length} there`);
  for (const k of keys) { const [q, r] = k.split(',').map(Number), c = cells[r][q]; if (!sh.some((e) => e.parentNode === c.parentNode && x(e) === x(c))) out.push(`no shadow drawn at ${k}`); }
  return out;
});
async function look(what) { checks++; assert.deepStrictEqual(await drawn(), [], what); }

async function level(i) { await p.click('#btn-levels'); await p.locator('#level-grid button.lv').nth(i).click(); await idle(); }
async function board(id, map, fn) {   // a level with another map, for what no level shows
  const swap = (m) => p.evaluate(([i, m]) => { const was = LEVELS[i].map; LEVELS[i].map = m; return was; }, [at(id), m]);
  const was = await swap(map); try { await level(at(id)); await fn(); } finally { await swap(was); }
}
const track = () => p.evaluate(() => { const r = document.querySelector('#fold').getBoundingClientRect(); return [r.left + 11, r.width - 22, r.top + r.height / 2, FoldGame.angle]; });
async function slide(to, { release = true } = {}) {
  const [x, w, y, from] = await track();
  await p.mouse.move(x + (w * from) / 180, y); await p.mouse.down();
  for (let k = 1; k <= 12; k++) await p.mouse.move(x + (w * (from + ((to - from) * k) / 12)) / 180, y);
  if (release) await p.mouse.up();
}
async function pull(to, { release = true } = {}) {   // the crease itself; false when the page covers it
  const g = await p.evaluate(() => { const r = document.querySelector('#grab').getBoundingClientRect(), y = r.top + r.height / 2; const hit = []; for (let x = r.left + 1; x < r.right; x += 2) if (document.elementFromPoint(x, y)?.id === 'grab') hit.push(x); return hit.length ? [hit[hit.length >> 1], y, document.querySelector('#page-left').offsetWidth, FoldGame.angle] : null; });
  if (!g) return false;
  await p.mouse.move(g[0], g[1]); await p.mouse.down();
  for (let k = 1; k <= 15; k++) await p.mouse.move(g[0] - (((to - g[3]) * k) / 15 / 180) * g[2], g[1]);
  if (release) await p.mouse.up(); return true;
}
async function tap(c, r) {   // where the square can be hit; false when the lifted page covers it
  const g = await p.evaluate(([c, r]) => {
    const el = FoldGame.cells()[r][c], b = el.getBoundingClientRect(), q = (n) => FoldLogic.proj(n % 8);
    for (const f of [0.5, 0.3, 0.7, 0.15, 0.85]) for (const k of [0.5, 0.3, 0.7]) {
      const x = b.left + b.width * f, y = b.top + b.height * k, h = document.elementFromPoint(x, y)?.closest('.cell');
      if (h && (h === el || (FoldGame.mode === 'fold' && h.dataset.r === el.dataset.r && q(+h.dataset.c) === q(c)))) return [x, y];
    }
    return null;
  }, [c, r]);
  if (g) await p.mouse.click(g[0], g[1]);
  return !!g;
}
const go = (dc, dr) => p.click(`[data-act="go${dc},${dr}"]`);

async function play(lv) {
  await level(LEVELS.indexOf(lv)); await look(`${lv.id} at the start`);
  const e = E.create(lv), { acts } = solution(lv, ANGLES) || solution(lv, C.STEPPED);
  let turns = 0;
  for (const [i, x] of acts.entries()) {
    const what = `${lv.id}, action ${i + 1} ${JSON.stringify(x)}`;
    if (x[0] === 'c' && (await get()).face !== e.s.face) { E.act(e, x); continue; }   // folded down, the third page hands the crease back by itself
    const n = x[0] === 's' && E.way(e, x[1], x[2]).n;
    E.act(e, x);
    if (x[0] === 'a') { if (turns++ % 2 || [110, 120, 155].includes(x[1]) || !(await pull(x[1]))) await slide(x[1]); }   // on the edge of a rule only whole degrees are exact: the slider's
    else if (x[0] === 's') { if (!(await tap(n.c, n.r))) await go(x[1], x[2]); }
    else if (x[0] === 'w') assert.ok(await tap(x[1], x[2]), what);
    else await p.click(x[0] === 'c' ? '#btn-crease' : '#btn-flip');
    await idle(); await look(what);
    const s = await get();
    if (e.s.face === 2 && s.face !== 2) continue;   // it did, already
    assert.strictEqual(said(s, s.won), said(e.s, e.won), what); assert.ok(Math.abs(s.angle - e.angle) < 0.6, `${what}: ${s.angle}°`);
  }
  await p.waitForSelector('#sheet-win:not([hidden])');
}

const CASES = {
  async 'a tap in mid-turn lets the turn finish'() {
    await level(at('turn17'));   // the page taps by itself, at the first frame past 5°: a turn lasts 380 ms, and a click from here can come too late
    await p.evaluate(() => { window.tappedAt = null; const step = document.querySelector('#bigbar [data-act="go-1,0"]'), look = () => { if (FoldGame.angle > 5) { window.tappedAt = FoldGame.angle; step.click(); } else requestAnimationFrame(look); }; look(); });
    await p.click('.presets [data-a="180"]'); await p.waitForFunction(() => window.tappedAt != null); const mid = await p.evaluate(() => window.tappedAt);
    assert.ok(mid > 5 && mid < 180, `tapped at ${mid}°`);
    await idle(); assert.strictEqual((await get()).angle, 180);
    await p.click('[data-act="undo"]'); await idle(); const s = await get(); assert.deepStrictEqual([s.angle, s.char.c], [0, 1], 'undo goes back to before the turn, not to the angle in passing');
    await level(at('thaw')); for (const d of [[0, 1], [1, 0], [1, 0], [1, 0]]) { await go(...d); await idle(); }
    const from = await get(); await p.click('.presets [data-a="135"]'); await p.waitForFunction(() => FoldGame.angle > 104); await go(0, -1); await idle();
    const now = await get(), ice = (g) => g.flat().filter((t) => t === 'u').length;
    assert.strictEqual(now.angle, 135); assert.strictEqual(ice(now.grid) - ice(from.grid), 2, 'it came to rest, and the ice melted');
    await go(0, -1); await idle(); await slide(180); await idle(); for (const d of [[0, 1], [0, -1]]) { await go(...d); await idle(); } assert.strictEqual((await get()).won, false, 'no way round the melting');
  },
  async 'the slider works again after a fall'() {
    await level(at('first20'));
    for (let i = 0; i < 2; i++) {
      await slide(180, { release: false }); await p.waitForTimeout(500); await p.mouse.up(); await idle(); assert.strictEqual((await get()).angle, 0, 'the letter starts again, flat');
      await slide(60); await idle(); assert.ok(Math.abs((await get()).angle - 60) < 1.1, `the next drag turns the page: ${(await get()).angle}°`);
      await slide(0); await idle();
    }
  },
  async 'a drag the system breaks off has not been'() {   // a call, another app: no pointerup comes. No letting go (a magnet could shut the book on you): all is as when the finger came down
    const where = async () => { const s = await get(); return [s.char, s.her, s.angle, s.grid.map((r) => r.join('')), s.won]; };
    for (const [id, from, to] of [
      ['press', 0, 170],       // let go there, the book shuts on you
      ['hold', 50, 130],       // a loose stone has rolled on the way
      ['kept17', 50, 180],     // you are dead already, and the level has begun again
    ]) for (const by of [slide, pull]) for (const lost of ['pointercancel', 'blur', 'hidden']) {
      const what = `${id}, ${by.name}, ${lost}`; await level(at(id)); const start = await where();
      if (from) { await slide(from); await idle(); }
      const down = await where(); if ((await by(to, { release: false })) === false) continue;
      assert.notDeepStrictEqual(await where(), down, `${what}: the drag has done something`);
      await p.evaluate(([lost, grab]) => {
        if (lost === 'pointercancel') document.querySelector(grab ? '#grab' : '#fold').dispatchEvent(new PointerEvent('pointercancel', { bubbles: true }));
        else if (lost === 'blur') window.dispatchEvent(new Event('blur'));
        else { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; }
      }, [lost, by === pull]);
      await idle(); assert.deepStrictEqual(await where(), down, `${what}: as when the finger came down`); await look(what);
      await p.mouse.up(); await idle(); assert.deepStrictEqual(await where(), down, `${what}: lifted later`);
      const free = [[0, 1], [0, -1], [1, 0], [-1, 0]].find(([c, r]) => { const f = E.create(LEVELS[at(id)]); E.act(f, ['a', from]); return !E.act(f, ['s', c, r]).no; });
      const undo = async () => { await p.evaluate(() => FoldGame.undo()); await idle(); return where(); };
      await p.evaluate(([x, y]) => FoldGame.step(x, y), free); await idle(); assert.notDeepStrictEqual(await where(), down, what);
      assert.deepStrictEqual(await undo(), down, `${what}: one undo, one step`);
      if (from) assert.deepStrictEqual(await undo(), start, `${what}: then the turn before it`);
      assert.strictEqual(await p.evaluate(() => FoldGame.canUndo()), false, `${what}: the broken drag left nothing to undo`);
    }
  },
  async 'a tilted phone does not take an undo, a new start or a death back'() {
    const ctx = await p.context().browser().newContext({ viewport, hasTouch: true }), was = p;
    p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
    try {
      await p.addInitScript(() => {
        for (const [k, v] of [['fold.intro', '1'], ['fold.layerRule', '1'], ['fold.lang', 'en']]) localStorage.setItem(k, v);
        const mm = window.matchMedia.bind(window); window.matchMedia = (q) => (q === '(pointer: coarse)' ? { matches: true, addEventListener() {} } : mm(q));   // a desktop engine has no coarse pointer, nor (WebKit) the sensor
        window.DeviceOrientationEvent = class extends Event {};
      });
      await p.goto('file://' + path.join(__dirname, '..', 'index.html')); await idle();
      const tilt = async (fold) => { await p.evaluate(async (gamma) => { for (let i = 0; i < 30; i++) { window.dispatchEvent(Object.assign(new Event('deviceorientation'), { gamma })); await new Promise((ok) => setTimeout(ok, 8)); } }, (fold / 180) * 70); await idle(); };
      const board = async () => { const s = await get(); return [s.char, s.her, Math.round(s.angle), s.grid.map((r) => r.join(''))]; };
      for (const id of ['hold', 'brake18']) {   // a loose stone rolls when the page stands up
        await level(at(id)); const [dc, dr] = [[0, -1], [0, 1], [1, 0], [-1, 0]].find(([c, r]) => !E.act(E.create(LEVELS[at(id)]), ['s', c, r]).no);
        await p.click('#btn-tilt'); await tilt(0); const start = await board(); await p.evaluate(([c, r]) => FoldGame.step(c, r), [dc, dr]); await idle();
        await tilt(120); const turned = await board(); assert.ok(Math.abs(turned[2] - 120) < 2, `${id}: the phone turns the page`); assert.notDeepStrictEqual(turned[3], start[3], `${id}: the stone has rolled`);
        await p.evaluate(() => FoldGame.undo()); await idle(); assert.deepStrictEqual(await board(), start, id);
        await tilt(120); assert.deepStrictEqual(await board(), start, `${id}: undone, and it stays so while the phone is held as it was`);
        await tilt(2); await tilt(120); await p.click('#btn-reset'); await idle(); const again = await board();
        await tilt(120); assert.deepStrictEqual([await board(), again[2]], [again, 0], `${id}: started over, and it stays so`);
        await tilt(2); await tilt(60); assert.ok(Math.abs((await board())[2] - 60) < 2, `${id}: the phone takes hold again where the page lies`);
        await p.click('#btn-tilt');
      }
      // a death that lays the letter flat: the phone, still held as it was, does not take you into the next one
      await p.evaluate(() => { window.deaths = 0; FoldGame.bus.on('crush', () => window.deaths++); });
      for (const id of ['kept17', 'shut17', 'first20']) {   // you, she, off with the third page
        await level(at(id)); await p.click('#btn-tilt'); await tilt(0); const start = await board(); await p.evaluate(() => { window.deaths = 0; });
        for (let i = 0; i < 5; i++) await tilt(180);
        assert.strictEqual(await p.evaluate(() => window.deaths), 1, `${id}: dead once`); assert.deepStrictEqual(await board(), start, `${id}: begun again, and it stays so`);
        await tilt(2); await tilt(60); assert.ok(Math.abs((await board())[2] - 60) < 2, `${id}: the phone takes hold again where the page lies`);
        await p.click('#btn-tilt');
      }
      assert.deepStrictEqual(errs, []);
    } finally { p = was; await ctx.close(); }
  },
  async 'a seal is drawn only where its two squares face each other'() {
    const seen = () => p.evaluate(() => { const c = FoldGame.cells(), at = (n) => c[2][n].dataset.kind + (c[2][n].classList.contains('sealed-mate') ? '+mate' : ''); return [at(3), at(4), document.querySelector('#a11y-grid [data-c="3"][data-r="2"]').getAttribute('aria-label')]; });
    const third = async (a) => { await p.click('#btn-crease'); await slide(a); await idle(); if ((await get()).face === 2) { await p.click('#btn-crease'); await idle(); } };
    const words = (k) => p.evaluate((k) => I18N.t(k), k);
    await level(at('first20')); await third(180); await slide(180); await idle(); await slide(0); await idle();
    const on = await seen(); assert.deepStrictEqual(on.slice(0, 2), ['sealed', 'floor+mate']); assert.ok(on[2].includes(await words('kind.w')) && !on[2].includes(await words('kind.v')), on[2]);
    await third(0); const off = await seen(); assert.deepStrictEqual(off.slice(0, 2), ['parted', 'empty'], 'unfolded: no bridge onto a gap'); assert.ok(off[2].includes(await words('kind.v')), off[2]);
    await third(180); assert.deepStrictEqual(await seen(), on, 'folded back');
  },
  async 'the bridge of a seal comes from the crease, whichever page the wax is on and whichever crease is in view'() {
    // where the mate's half of the bridge lies on the screen: on the side its wax is on
    const bridge = (r) => p.evaluate((r) => FoldGame.cells()[r].flatMap((el, c, row) => {
      if (!el.classList.contains('sealed-mate')) return [];
      const s = getComputedStyle(el, '::after'), mid = parseFloat(s.left) + parseFloat(s.width) / 2, x = (k) => row[k].getBoundingClientRect().left;
      return [[c, row[7 - c].dataset.kind, (mid < el.offsetWidth / 2) === (x(7 - c) < x(c)) ? 'to the wax' : 'away from it']];
    }), r);
    const crease = async () => { await p.click('#btn-crease'); await idle(); }, shut = async () => { await slide(180); await idle(); await slide(0); await idle(); };
    await board('wax19', ['.-.S.x..', '.x.s..G.'], async () => { await shut(); assert.deepStrictEqual(await bridge(1), [[4, 'sealed', 'to the wax']], 'wax on the left'); });
    await board('wax19', ['.-.S.x..', '.x..s.G.'], async () => { await shut(); assert.deepStrictEqual(await bridge(1), [[3, 'sealed', 'to the wax']], 'wax on the right'); });
    // folded in by its own crease, the third page seals onto the right one: that crease's view, wax on either side of it
    for (const [row, want, say] of [['-------.s---', 3, 'wax on the third page'], ['-------s.---', 4, 'wax on the right page']]) await board('first20', ['---.--------', '-..-----S-xG', row, '------------'], async () => {
      await crease(); await slide(180); await idle(); assert.strictEqual((await get()).face, 3, 'folded, the book’s crease is in view again');
      await crease(); await slide(0); await idle(); assert.deepStrictEqual(await bridge(2), [[want, 'sealed', 'to the wax']], say);
      await crease(); assert.deepStrictEqual(await bridge(2), [], say + ', in the book’s own view: the two do not face each other');
      await crease(); assert.deepStrictEqual(await bridge(2), [[want, 'sealed', 'to the wax']], say + ', back at its crease');
    });
  },
  async 'a sealed stone is read as one that neither crushes nor shades, until the two are parted'() {
    const said = (c, r) => p.evaluate(([c, r]) => { const has = (k, v) => document.querySelector(`#a11y-grid [data-c="${c}"][data-r="${r}"]`).getAttribute('aria-label').includes(I18N.t(k, v)); return [has('crushedHere'), has('stoneShadow', { col: I18N.t('col', { c: 8 - c }) })]; }, [c, r]);
    const both = async (r) => [(await said(3, r))[0], (await said(4, r))[1]];
    await board('first20', ['---.--------', '-..-----S-xG', '---sx------x', '------------'], async () => {   // a stone on the right page and one on the third, both to face the wax
      const third = async (a) => { await p.click('#btn-crease'); await slide(a); await idle(); if ((await get()).face === 2) { await p.click('#btn-crease'); await idle(); } };
      assert.deepStrictEqual(await both(2), [true, true], 'before the seal');
      await third(180); await slide(180); await idle(); await slide(0); await idle(); assert.deepStrictEqual(await both(2), [false, false], 'sealed');
      await third(0); assert.deepStrictEqual(await both(2), [true, true], 'parted: the right page’s stone is any stone');
      await third(180); assert.deepStrictEqual(await both(2), [false, false], 'folded back');
    });
  },
  async 'sealed wax in the third page’s view: the left page’s is parted, the third page’s, folded in, is not said to be away'() {
    const crease = async () => { await p.click('#btn-crease'); await idle(); }, left = () => p.evaluate(() => [...document.querySelectorAll('#book .page.left .cell')].map((e) => e.dataset.kind).filter((k) => /sealed|parted|wax/.test(k)));
    await board('wax19', ['.-.S.x..', '.x.s..G.'], async () => { await slide(180); await idle(); assert.deepStrictEqual(await left(), ['sealed']); });
    await level(at('first20')); await crease(); await slide(180); await idle(); if ((await get()).face === 2) await crease(); await slide(180); await idle(); await slide(0); await idle(); assert.deepStrictEqual(await left(), ['sealed']);
    await crease(); assert.strictEqual((await get()).face, 2); assert.deepStrictEqual(await left(), ['parted'], 'the left page lies aside: no page faces it');
    await board('first20', ['---.--------', '-..-----S-xG', '---s---.s---', '------------'], async () => {   // the third page's wax onto the right page's square under it
      await crease(); await slide(180); await idle(); const s = await get(); assert.deepStrictEqual([s.face, s.grid[2][8]], [3, 'W']);
      const said = await p.evaluate(() => ['kind.w', 'kind.v'].map((k) => document.querySelector('#a11y-grid [data-c="7"][data-r="2"]').getAttribute('aria-label').includes(I18N.t(k))));
      assert.deepStrictEqual(said, [true, false], 'its square lies right under it');
      const kind = (c) => p.evaluate((c) => { const e = FoldGame.cells()[2][c]; return [e.dataset.kind, !!e.querySelector('svg path'), !!document.querySelector('.sealed-mate')]; }, c);   // the bridge, whole or broken, is the one path in these drawings
      assert.deepStrictEqual(await kind(7), ['below', false, false], 'drawn so too: no broken bridge, and none to the left page');
      await crease(); await slide(0); await idle(); assert.deepStrictEqual(await kind(4), ['sealed', true, true], 'across their own crease');
      await crease(); assert.strictEqual((await get()).face, 0); assert.deepStrictEqual(await kind(8), ['parted', true, false], 'laid flat they are apart');
    });
  },
  async 'the squares a screen reader touches lie on the squares drawn'() {
    const off = () => p.evaluate(() => Math.max(...[...document.querySelectorAll('#a11y-grid [role=gridcell]')].map((e) => { const a = e.getBoundingClientRect(), b = FoldGame.cells()[e.dataset.r][e.dataset.c].getBoundingClientRect(); return Math.max(Math.abs(a.left - b.left), Math.abs(a.top - b.top), Math.abs(a.width - b.width), Math.abs(a.height - b.height)); })));
    for (const id of ['press', 'shadow', 'turn17', 'near20']) {
      await level(at(id)); await p.waitForTimeout(400); assert.ok((await off()) < 1.5, `${id}, flat: ${await off()} px off`);
      await slide(60); await idle(); await p.waitForTimeout(400); assert.ok((await off()) < 1.5, `${id}, leaning: ${await off()} px off`);
      await p.evaluate(() => FoldGame.undo()); await idle(); await p.waitForTimeout(400); assert.ok((await off()) < 1.5, `${id}, undone: ${await off()} px off`);
    }
  },
  async 'a tap on the margin of the leaning page goes to the open square under it'() {
    let met = 0;
    for (const id of ['press', 'shadow', 'stand', 'turn17', 'ferry18', 'dark19']) {
      await level(at(id)); await slide(145); await idle();
      const e = E.create(LEVELS[at(id)]); E.act(e, ['a', 145]);
      const spots = (await p.evaluate(() => {
        const out = {}, b = document.querySelector('#book').getBoundingClientRect(), cells = FoldGame.cells();
        for (let y = Math.max(0, Math.round(b.top) - 60); y < Math.min(innerHeight, b.bottom + 60); y += 3) for (let x = Math.max(0, Math.round(b.left) - 60); x < Math.min(innerWidth, b.right + 60); x += 3) {
          const on = document.elementFromPoint(x, y); if (!on || !on.closest('#book') || on.closest('.cell') || on.id === 'grab') continue;
          const hit = document.elementsFromPoint(x, y).map((k) => k.closest('.cell')).find(Boolean); if (!hit) continue;
          for (let r = 0; r < cells.length; r++) { const c = cells[r].indexOf(hit); if (c >= 0) (out[c + ',' + r] ||= []).push([x, y, c, r]); }
        }
        return Object.values(out).map((k) => k[k.length >> 1]);   // not on an edge: WebKit rounds a click to whole pixels
      })).filter(([, , c, r]) => (E.route(e, { c, r }).path || []).length);
      if (!spots.length) continue;
      const [x, y, c, r] = spots[0]; met++; await p.mouse.click(x, y); await idle(); const s = await get();
      assert.deepStrictEqual(s.char, { c, r }, `${id}: ${s.toast}`);
    }
    assert.ok(met >= 2, `the margin lies over a way on ${met} levels`);
  },
  async 'both of you into the wax: said in words'() {
    await level(at('first20')); await p.click('#btn-crease'); await slide(180); await idle(); await slide(180); await idle(); await go(1, 0); await idle(); await slide(130); await idle(); for (const i of [1, 2]) { await go(1, 0); await idle(); }
    for (const l of ['zh', 'en', 'ja', 'ko']) { await p.click(`[data-lang="${l}"]`); await p.evaluate(() => FoldGame.tap(3, 2)); assert.strictEqual((await get()).toast, await p.evaluate(() => I18N.t('no.together'))); }
    await p.click('[data-lang="en"]');
  },
  async 'magnets, and the angle that is read'() {
    await level(at('turn17'));
    for (const [to, rest] of [[84, 90], [96, 90], [80, 80], [99, 99], [100, 100], [105, 105], [110, 110], [170, 180], [15, 0]]) for (const by of [slide, pull]) {
      if ((await by(to)) === false) continue;
      await idle(); const { angle } = await get(); assert.ok(Math.abs(angle - rest) < 1.1, `let go at ${to}°: ${angle}°`);
      assert.strictEqual(await p.textContent('#angle-num'), `${180 - Math.round(angle)}°`);
    }
  },
  async 'a tap on a covered square says so'() {
    await level(at('ferry18')); await go(0, -1); await idle(); await slide(150); await idle();
    const [x, y] = await p.evaluate(() => { const b = FoldGame.cells()[2][1].getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }), was = await get();
    await p.mouse.click(x, y); await idle(); const s = await get();
    assert.deepStrictEqual(s.char, was.char); assert.strictEqual(s.toast, await p.evaluate(() => I18N.t('covered')));
  },
  async 'the hint stays open, off the squares, until it is put away'() {
    const seen = () => p.evaluate(() => { const h = document.querySelector('#hint'), q = document.querySelector('#hint-text'), b = h.getBoundingClientRect(); return { open: !h.hidden, text: q.textContent, bottom: b.bottom, top: b.top, all: q.scrollHeight <= q.clientHeight + 1, scrolls: getComputedStyle(q).overflowY === 'auto',
      title: document.querySelector('.top').getBoundingClientRect().bottom, squares: Math.min(...[...document.querySelectorAll('.page .cell')].map((e) => e.getBoundingClientRect()).filter((x) => x.width).map((x) => x.top)), controls: document.querySelector('.controls').getBoundingClientRect().bottom <= innerHeight + 1 }; });
    const text = (id, n, l = 'en') => p.evaluate(([id, n, l]) => I18N.levelTexts[l][id][n], [id, n, l]);
    await level(at('look18')); assert.strictEqual((await seen()).open, false);
    await p.click('#btn-hint'); assert.strictEqual((await seen()).text, await text('look18', 3), 'the first line first');
    await p.click('#btn-hint'); assert.strictEqual((await seen()).text, await text('look18', 2), 'then all of it');
    for (const to of [0, 70, 90, 110, 125, 150]) { await slide(to); await idle(); const s = await seen(); assert.ok(s.top >= s.title && s.bottom <= s.squares + 1 && s.controls, `turned to ${to}°: ${JSON.stringify(s)}`); }
    if (!(await seen()).all) { assert.ok((await seen()).scrolls); assert.ok(await p.evaluate(() => { const q = document.querySelector('#hint-text'); q.scrollTop = 1e4; return q.scrollTop > 0; }), 'a long one scrolls'); }
    await p.waitForTimeout(4600); assert.strictEqual((await seen()).open, true, 'it does not go away by itself');
    for (const l of ['zh', 'ja', 'ko', 'en']) { await p.click(`[data-lang="${l}"]`); assert.strictEqual((await seen()).text, await text('look18', 2, l)); }
    await p.click('#btn-reset'); await idle(); assert.strictEqual((await seen()).open, true, 'the level started over keeps it');
    await p.click('#btn-hint'); assert.strictEqual((await seen()).open, false, 'pressed again');
    await p.click('#btn-hint'); await p.click('#hint-text'); assert.strictEqual((await seen()).open, false, 'tapped');
    await p.click('#btn-hint'); await p.click('#hint-close'); assert.strictEqual((await seen()).open, false, 'the ×');
    await p.click('#btn-hint'); await level(at('carry19')); assert.strictEqual((await seen()).open, false, 'the next level starts without it');
  },
  async 'a loose stone rolls once for each time the page passes upright'() {
    const lv = at('hold'), rows = async () => (await get()).grid.map((r) => r.join('')), after = (...to) => { const e = E.create(LEVELS[lv]); for (const a of to) E.act(e, ['a', a]); return e.s.grid.map((r) => r.join('')); };
    assert.notDeepStrictEqual(after(90, 135), after(90, 89.9, 135), 'one roll more can be seen here');
    // the first frame of a turn that starts at 90° carries a time from before the turn
    for (const motion of ['no-preference', 'reduce']) {
      await p.emulateMedia({ reducedMotion: motion }); await level(lv); await p.click('.presets [data-a="90"]'); await idle(); assert.strictEqual((await get()).angle, 90);
      await p.evaluate(() => { const raf = window.requestAnimationFrame; window.requestAnimationFrame = (f) => { window.requestAnimationFrame = raf; return raf(() => { window.early = true; f(performance.now() - 60); }); }; });
      await p.click('.presets [data-a="135"]'); await p.waitForFunction(() => FoldGame.angle === 135, null, { timeout: 10000 }).catch(() => {}); await idle(); assert.strictEqual(await p.evaluate(() => window.early), true);
      assert.deepStrictEqual([(await get()).angle, await rows()], [135, after(90, 135)], motion);
    }
    await p.emulateMedia({ reducedMotion: 'no-preference' });
    // a finger that trembles about 90°: every pass counts, as in the engine, no more and no fewer
    await level(lv); const [x, w, y] = await track(), X = (a) => x + (w * a) / 180, way = [30, 60, 86, 94, 86, 94, 105]; await p.mouse.move(X(0), y); await p.mouse.down();
    for (const a of way) { await p.mouse.move(X(a), y); await p.waitForTimeout(40); } await p.mouse.up(); await idle();
    assert.deepStrictEqual(await rows(), after(...way)); assert.deepStrictEqual(after(...way), after(94, 86, 94), 'three passes');
    await p.click('[data-act="undo"]'); await idle(); assert.deepStrictEqual(await rows(), after(), 'one undo takes the whole drag back');
  },
  async 'a death starts a level with her over, laid out flat'() {
    const lv = at('roof19'), start = E.create(LEVELS[lv]).s, board = (s) => s.grid.map((r) => r.join('')), fresh = async (why) => { const s = await get(); assert.deepStrictEqual([s.angle, s.char, s.her, board(s), s.won], [0, start.char, start.her, board(start), false], why); await look(why); };
    // the way round it that used to win in two turns: shut the book on her, and walk on with the wax stuck
    await level(lv); await go(0, 1); await idle(); const was = await get(); await p.click('.presets [data-a="180"]'); await p.waitForFunction(() => document.querySelector('#toast').textContent === I18N.t('herCrushed'), null, { timeout: 10000 }); await idle(); await fresh('shut by a button');
    assert.strictEqual(await p.textContent('#angle-num'), '180°');
    await p.click('[data-act="undo"]'); await idle(); const back = await get(); assert.deepStrictEqual([back.angle, back.char, back.her], [0, was.char, was.her], 'undo: before the death');
    await p.click('#btn-reset'); await idle();
    for (const by of [slide, pull]) { if ((await by(180)) === false) continue; await idle(); await fresh('shut by hand'); }
    await slide(60); await idle(); assert.ok(Math.abs((await get()).angle - 60) < 1.1, 'the next drag turns the page');
    // …and at a rest: the ice under you
    const ice = at('look18'), river = E.create(LEVELS[ice]).s; await level(ice);
    for (const x of [['s', 0, -1], ['s', 1, 0], ['a', 180], ['s', 0, 1], ['a', 100]]) { if (x[0] === 'a') await slide(x[1]); else await go(x[1], x[2]); await idle(); }
    const s = await get(); assert.deepStrictEqual([s.angle, s.char, board(s)], [0, river.char, board(river)], 'the ice is back as well'); await look('after the ice');
    await slide(60); await idle(); assert.ok(Math.abs((await get()).angle - 60) < 1.1, 'and the hinge can be taken again');
  },
  async 'why the third page stops because of her'() {
    for (const [id, key, acts] of [
      ['under20', 'no.flapHerStone', [['c'], ['a', 180]]],   // she stands on it, over the stone (6,2)
      ['near20', 'no.flapHerCover', [['s', 1, 0], ['s', 1, 0], ['s', 1, 0], ['s', 0, 1], ['c'], ['a', 180], ['c'], ['s', 0, -1], ['c'], ['a', 0], ['c'], ['s', 0, 1], ['c'], ['a', 180]]],   // she walked off it onto the right page
    ]) for (const l of ['zh', 'en', 'ja', 'ko']) {
      await level(at(id)); await p.click(`[data-lang="${l}"]`); const e = E.create(LEVELS[at(id)]);
      for (const x of acts) {
        const skip = x[0] === 'c' && (await get()).face !== e.s.face, { no } = E.act(e, x);   // folded down, the third page hands the crease back by itself
        assert.strictEqual(no || null, x === acts[acts.length - 1] ? 'flap:her' : null, `${id} ${x}`);
        if (skip) continue;
        if (x[0] === 'c') await p.click('#btn-crease'); else if (x[0] === 'a') await slide(x[1]); else await go(x[1], x[2]);
        await idle();
      }
      const text = await p.evaluate((k) => I18N.strings[I18N.lang][k], key); assert.ok(text);
      assert.strictEqual((await get()).toast, text, `${id} ${l}`);
    }
    await p.click('[data-lang="en"]');
  },
  async 'where the crane took her'() {   // 18-3: the first close takes her off your page, the next one brings her back to it
    for (const l of ['zh', 'en', 'ja', 'ko']) {
      await level(at('odd18')); await p.click(`[data-lang="${l}"]`); await go(0, -1); await idle(); await go(1, 0); await idle();
      for (const key of ['herFlewAway', 'herFlew']) {
        await slide(180); await idle();
        const text = await p.evaluate((k) => I18N.strings[I18N.lang][k], key); assert.ok(text);
        assert.strictEqual((await get()).toast, text, `${key} ${l}`); await look(`${key} ${l}`);
        await slide(0); await idle();
      }
    }
    await p.click('[data-lang="en"]');
  },
  async 'your own death says what starts again'() {   // with her in it the whole level; before volume five only you
    for (const [id, key, acts] of [['press', 'crushed', [180]], ['shadow', 'fell', [[0, 1], 140, [0, 1], 60]], ['kept17', 'crushed.over', [180]], ['block20', 'fell.over', [150, [1, 0], 60]],
      ['once19', 'crushed.over', [[0, -1], [1, 0], 180]], ['look18', 'melted.over', [[0, -1], [1, 0], 180, [0, 1], 100]]]) for (const l of ['zh', 'en', 'ja', 'ko']) {
      await level(at(id)); await p.click(`[data-lang="${l}"]`);
      for (const x of acts) { if (Array.isArray(x)) await go(...x); else await slide(x); await idle(); }
      const text = await p.evaluate((k) => I18N.strings[I18N.lang][k], key); assert.ok(text);
      assert.strictEqual((await get()).toast, text, `${id} ${l}`);
    }
    await p.click('[data-lang="en"]');
  },
  async 'the big buttons hold their words'() {
    for (const id of ['first20', 'far19', 'home', 'turn17']) { await level(at(id)); for (const l of ['zh', 'ja', 'ko', 'en']) {
      await p.click(`[data-lang="${l}"]`);
      assert.deepStrictEqual(await p.evaluate(() => [...document.querySelectorAll('#bigbar button')].filter((b) => b.offsetWidth).filter((b) => { const r = document.createRange(); r.selectNodeContents(b); const t = r.getBoundingClientRect(), o = b.getBoundingClientRect(); return t.left < o.left || t.right > o.right || t.top < o.top || t.bottom > o.bottom; }).map((b) => b.textContent)), [], `${id} ${l}`);
    } }
    const heard = () => p.evaluate(() => ['row', 'where'].map((a) => document.querySelector(`#bigbar [data-act="${a}"]`).offsetWidth > 0));
    assert.deepStrictEqual(await heard(), [false, false]);
    await p.click('#btn-a11y'); await p.click('[data-opt="audio"]'); assert.deepStrictEqual(await heard(), [true, true], 'sound mode');
    await p.click('[data-opt="audio"]'); assert.deepStrictEqual(await heard(), [false, false]); await p.keyboard.press('Escape');
  },
};

// the page with volume five alone, and progress saved by the page that is live
async function vol5(browser, errors) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vol5-'));
  require('child_process').execFileSync('node', [path.join(__dirname, 'build-vol5.js'), dir]);
  const ctx = await browser.newContext({ viewport }), q = await ctx.newPage(); q.on('pageerror', (e) => errors.push('vol5: ' + e));
  await q.addInitScript(() => { if (!localStorage.getItem('fold.done')) { localStorage.setItem('fold.done', '[0,5,22]'); localStorage.setItem('fold.lang', 'en'); localStorage.setItem('fold.a11y', '{"audio":false,"speak":false,"hc":false,"big":false,"motor":false}'); } });
  await q.goto('file://' + path.join(dir, 'index.html')); await q.waitForTimeout(900);
  assert.deepStrictEqual(await q.evaluate(() => [FoldGame.levels.length, FoldGame.levels[0].id, FoldGame.demo]), [24, 'turn17', false]);
  assert.strictEqual(await q.isVisible('#bigbar'), false, 'a saved choice is kept'); assert.strictEqual(await q.isVisible('#btn-lean'), true);
  await q.click('#btn-hint'); assert.ok((await q.textContent('#hint-text')).length > 20 && !(await q.evaluate(() => FoldGame.demo)), 'the hint, not the ghost hand');
  await q.click('#btn-levels'); assert.deepStrictEqual(await q.evaluate(() => [...document.querySelectorAll('#level-grid .lv')].map((b, i) => (b.classList.contains('done') ? i : -1)).filter((i) => i >= 0)), [0, 5, 22], 'old progress is read at the same levels');
  assert.strictEqual(await q.evaluate(() => document.querySelectorAll('#level-grid h3').length), 5, 'one volume, four chapters');
  await ctx.close(); fs.rmSync(dir, { recursive: true });
}

(async () => {
  const browser = await pw[browserName].launch(), errors = [], ctx = await browser.newContext({ viewport }), t0 = Date.now();
  p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(String(e)));
  await p.addInitScript(() => { for (const [k, v] of [['fold.intro', '1'], ['fold.layerRule', '1'], ['fold.lang', 'en']]) localStorage.setItem(k, v); });
  await p.goto('file://' + path.join(__dirname, '..', 'index.html'));
  let bad = 0; const run = async (name, f) => { try { await f(); console.log('ok ' + name); } catch (e) { bad++; console.log('✗ ' + name + '\n  ' + e.message); await p.mouse.up(); } };
  for (const [name, f] of Object.entries(CASES)) if (name.includes(opt('--case', ''))) await run(name, f);
  await run('volume five alone', () => vol5(browser, errors));
  if (which !== 'none') for (const lv of LEVELS) if (which === 'all' || lv.chapter >= 17) await run(lv.id, () => play(lv));
  if (errors.length) { bad++; console.log('page errors:\n  ' + errors.join('\n  ')); }
  await browser.close();
  console.log(`${browserName} ${viewport.width}×${viewport.height}: ${bad ? bad + ' FAILED' : 'all right'}, ${checks} looks at where things are drawn, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  process.exit(bad ? 1 : 0);
})();
