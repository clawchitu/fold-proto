// The zh hints of volumes 1–5 (not block20 and last20, whose hints are outlines), followed word by word in the engine: node tools/hints.js [level id …] [-v]
// tools/hint-moves.js ties every move to the words that say it. A hint is wrong when a move has no words, when words of doing have no move,
// when the words name another square, side or angle than the moves reach, when a walk in the shut book works by one way there and not by
// another (single steps, or a tap), or when the letter is not reached. en / ja / ko are compared with zh by squares, angles, columns, rows, counts of two and more, left and right.
// Volume 5: she is followed too. Where the words put her, how often she waits and which square is said to stop her are held against the engine,
// and so is every stack and every square a hint names. A hint there may end in the two of you meeting.
// Not seen: up and down between the languages, an action a translation leaves out, two different ways inside one quote that names neither, how far the last walk in the open book is when the hint gives no count.
'use strict';
const L = require('../logic.js');
const E = require('./engine.js');
const LEVELS = require('../levels.js');
const MOVES = require('./hint-moves.js');
const vm = require('vm'), fs = require('fs'), path = require('path');

const ctx = { window: {}, localStorage: { getItem: () => null }, navigator: { languages: ['en'] } };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'i18n.js'), 'utf8'), ctx);
const TEXT = ctx.window.I18N.levelTexts;

// ---------- what the words say ----------
// Every word of doing in a hint must lie inside a quote of tools/hint-moves.js: as moves, or under `tells` (it explains, it asks for nothing).
const DOING = /(?<![粘挪拿接送])走(?!廊)|(?<!叠)合(?!拢)|打开|开(?=到|书|一点)|半开|斜|停在|停 ?(?=\d)|翻(?!起)|踩|站[上到]|放平|摊平|折(?=第|到|上来)|往[上下左右]|乘|[上下]到|下去|爬|过桥|过到|穿|退回|挪到|立起|立到|绕|换[到回]|换页|抬起|回到|\d+°/g;
// What a move needs in the words before it, unless they name the square it ends on.
const GROUND = {
  u: /上|顶/, d: /下/, l: /左|往外|第 \d 叠/, r: /右|往折痕|第 \d 叠|^\d$/, f: /翻/, '@': /走|到|踩|站|过|绕|穿|回|下去|上去|沿/,
  shut: /合/, flat: /打开|开书|放平|摊平|合两次|再打开/, lean: /半开|一半|立起|斜|开一点|抬起一点/, flap: /第三页|折/,
};
// Volume 5 also asks with one bare word (右、右、左), and says what she does.
const DOING5 = /(?<![\u4e00-\u9fff]|\) )再?[上下左右](?=[、（，。：；到回—]|一步|$)|等|她(?:先|也|又|每步都)?[到回踏落进跨]|(?<=：|、)\d(?=[、。])/g;
const OUTLINE = ['block20', 'last20'];
const TIMES = { 一: 1, 两: 2, 三: 3, 四: 4, 五: 5 };
const DIR = { 上: 'u', 下: 'd', 左: 'l', 右: 'r' };
// The ways a phrase asks for, in order: 往左, 右、右, 左到, and in the shut book 往折痕 / 往外.
const waysOf = (q) => [...q.matchAll(/往([上下左右])|(?<![\u4e00-\u9fff]|\) )再?([上下左右])(?=[、（，。：；到回—]|一步|$)|往(折痕|外)/g)].map((m) => DIR[m[1] || m[2]] || (m[3] === '外' ? 'l' : 'r'));
const angles = (q) => [...q.matchAll(/(\d+)°(?:–(\d+)°)?/g)].map((m) => [m[1], m[2] || m[1]].map(Number).sort((x, y) => x - y));
// The squares a phrase names, as tests on (column, row), both from 1. A column counts on its page or over the whole book.
const places = (q, h, shut) => [
  ...[...q.matchAll(/((?:\(\d+,\d+\))+)/g)].flatMap((m) => m[1].match(/\d+,\d+/g)).map((k) => [`(${k})`, (c, r) => `${c},${r}` === k]),
  ...[...q.matchAll(/第 (\d) 列/g)].map((m) => [m[0], (c) => [c, (c - 1) % L.N + 1, shut && L.mirror(c - 1) + 1].includes(+m[1])]),
  ...[...q.matchAll(/第 (\d) 行/g)].map((m) => [m[0], (c, r) => r === +m[1]]),
  ...[...q.matchAll(/([左右])([上下])角/g)].map((m) => [m[0], (c, r) => ((c - 1) % L.N < L.N / 2) === (m[1] === '左') && (r <= h / 2) === (m[2] === '上')]),
  ...[...q.matchAll(/(?<!折|折到|把|放平|过来)(左页|右页|第三页)(?!是|石头|那块|角石头|的?石头|的胶|自己|和|对着|摊着|折着)/g)].map((m) => [m[0], (c) => Math.floor((c - 1) / L.N) === ['左页', '右页', '第三页'].indexOf(m[1])]),
  ...[...q.matchAll(/([顶底])行/g)].map((m) => [m[0], (c, r) => r === (m[1] === '顶' ? 1 : h)]),
];
// How many squares: 往上两格, 一步 (第 3 格 is a place, not a count).
const NUMBER = { 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, two: 2, three: 3, four: 4, 두: 2, 세: 3, 네: 4 };
const counts = (t) => [...t.matchAll(/(?<!第 ?|最[上下后]|那)([一两二三四])[格步](?!都)/g)].map((m) => NUMBER[m[1]]);
const phrases = (script) => {
  const out = [];
  for (const t of script.match(/「[^」]*」|\S+/g)) if (t[0] === '「') out.push({ quote: t.slice(1, -1), moves: [] }); else if (out.length) out[out.length - 1].moves.push(t); else return null;
  return out;
};

// follow(level, text, script) → null, or what went wrong. opts.dirs: the screen's directions as [dc, dr] (the app's portrait book turns them).
// opts.walk: how the n-th walk to a square of the shut book is made: 'tap' = the way a tap there goes, 'other' = so that it ends on the other page.
const DIRS = { u: [0, -1], d: [0, 1], l: [-1, 0], r: [1, 0] };
function follow(level, text, script, opts = {}) {
  const two = !!level.reply;
  const e = E.create(level), s = e.s, dirs = opts.dirs || DIRS, trail = [], walks = opts.walks || [];
  const here = () => [E.mapCol(s, s.char.c, s.char.r) + 1, s.char.r + 1], at = () => here().join();
  // the square as the engine sees it, from its column on the map
  const seen = (c, r) => { for (let v = E.onFlap(e) ? -L.N : 0; v < (L.trifold(s) && !s.face ? 3 : 2) * L.N; v++) if (E.mapCol(s, v, r) === c) return v; return null; };
  const cell = (t) => { const [c, r] = t.slice(1).split(/[,:]/).map((n) => n - 1); return { c, r }; };
  // her: where she is, and since the last turn of a page (or the last phrase that spoke of her) every wait with the squares she could not enter
  const her = () => [E.mapCol(s, s.her.c, s.her.r) + 1, s.her.r + 1], stack = (c) => Math.min(...[c, 2 * L.N + 1 - c, c - 2 * L.N].filter((n) => n > 0 && n <= L.N));
  let waits = [], fresh = false;
  const stopped = (dc, dr) => {
    const [c, r] = her(), way = e.mode === 'fold' || E.onFlap(e) || s.face ? dc : -dc;
    if (e.mode === 'fold') { const k = stack(c) + dc; return { edge: k < 1 || r + dr < 1 || r + dr > s.h, crease: k > L.N, at: [k, 2 * L.N + 1 - k].concat(L.trifold(s) ? 2 * L.N + k : []).map((v) => [v, r + dr]) }; }
    const to = c + way;
    return { edge: r + dr < 1 || r + dr > s.h || to < 1 || to > s.w || (dc && Math.max(c, to) === 2 * L.N + 1 && Math.min(c, to) === 2 * L.N), crease: dc && Math.min(c, to) % L.N === 0, at: [[to, r + dr]] };
  };
  const kept = opts.kept || [];   // the map after every turn
  let from = 0, quote = '', died = false, n = 0, steps = 0;
  kept.push(s.grid.map((row) => row.slice()));
  const bad = (what) => `「${quote}」 ${what} (at ${at()}, page ${180 - e.angle}°; so far: ${trail.join(' ')})`;
  const act = (x) => {
    const by = x[0] === 's' ? x.slice(1) : x[0] === 'w' && [Math.sign(x[1] - s.char.c), Math.sign(x[2] - s.char.r)];   // a walk: only of one step, or she may be elsewhere by then
    const n0 = two && by && !(by[0] && by[1]) && stopped(...by);
    const r = E.act(e, x);
    if (two && 'ac'.includes(x[0])) waits = [];
    if (two) for (const v of r.ev) if (v.type === 'herWait') { if (fresh) { waits = []; fresh = false; } waits.push((x[0] === 's' || r.ev.filter((k) => k.type === 'step').length === 1) && n0 || { at: [] }); } else if (v.type === 'her' && fresh) { waits = []; fresh = false; }
    if ('sw'.includes(x[0])) steps += r.ev.filter((v) => v.type === 'step').length; died = died || r.ev.some((v) => v.type === 'die');
    return r;
  };
  const reach = (x) => act(x).no;
  // ch. 12: a third page folded down is left alone before she walks: the hand goes back to the book's crease
  const flapDown = () => E.onFlap(e) && e.mode === 'fold' && reach(['c']);
  // shut, a stack is two squares: the route that ends on the page meant
  const shutTo = (c, r) => {
    const key = (p) => p.c + ',' + p.r, prev = new Map([[key(s.char), null]]), queue = [{ ...s.char }];
    for (const p of queue) for (const q of L.neighbours(s, p, e.mode)) if (!prev.has(key(q))) { prev.set(key(q), p); queue.push(q); }
    const path = [];
    for (let p = prev.has(`${c},${r}`) && { c, r }; p; p = prev.get(key(p))) path.unshift(p);
    return path.length ? path : null;
  };
  const walkShut = (c, r, names) => {
    const how = opts.walk && opts.walk[n], other = shutTo(L.mirror(c), r);
    n++;
    walks.push(other && !names ? 'tap other' : 'tap');
    if (how === 'tap') return reach(['w', c, r]);
    const path = how === 'other' ? other : shutTo(c, r);
    if (!path) return 'no way there while the book is shut';
    for (let i = 1; i < path.length; i++) reach(['s', L.proj(path[i].c) - L.proj(path[i - 1].c), path[i].r - path[i - 1].r]);
    return null;
  };
  const walk = (x) => flapDown() || reach(x());
  const list = phrases(script);
  if (!list) return 'a move stands before the first quote';
  for (const p of list) {
    quote = p.quote;
    const i = text.indexOf(quote, from);
    if (i < 0) return `the hint does not say 「${quote}」 (after character ${from}): read it again and correct tools/hint-moves.js`;
    from = i + quote.length;
    const named = places(quote, s.h, e.mode === 'fold' || /a0/.test(p.moves)), start = here(), squares = [], turned = [], stacks = [];
    let spoke = false;
    steps = 0;
    const note = (c, r) => squares.push([c, r]);
    if (!p.moves.some((t) => /^([udlr@]|go)/.test(t))) note(...start);
    for (const t of p.moves) {
      if (died) return bad(`${t}: dead before it`);
      if (e.won && !/^[=*#&^]/.test(t)) return bad(`${t}: already won`);
      const says = (what, re) => (opts.loose || re.test(quote) ? null : bad(`${t}: these words do not say ${what}`));
      let m, no;
      if ((m = /^([udlr])(\d*|\*)$/.exec(t))) {
        const [dc, dr] = dirs[m[1]], max = m[2] === '*' ? 99 : +(m[2] || 1);
        let k = 0;
        while (k < max && !e.won && !(no = walk(() => ['s', dc, dr]))) { k++; note(...here()); }
        if (m[2] === '*' ? k === 0 : k < max) return bad(`${t}: step ${k + 1} ${no || 'is past the letter'}`);
        if (!quote.includes(`(${at()})`) && (no = says('that way', GROUND[m[1]]))) return no;
      } else if (t[0] === '@') {
        const { c, r } = cell(t), page = named.some(([w]) => /页|^\(/.test(w));
        if (at() !== t.slice(1)) {
          no = flapDown() || (e.mode === 'fold' ? walkShut(seen(c, r), r, page) : reach(['w', seen(c, r) ?? 99, r]));
          if (no) return bad(`${t}: ${no}`);
        }
        if (!quote.includes(`(${t.slice(1)})`) && (no = says('to walk', GROUND['@']))) return no;
        note(c + 1, r + 1);
      } else if (t === 'go') {
        const r = s.grid.findIndex((row) => row.includes('G')), c = s.grid[r].indexOf('G');
        if (e.mode === 'fold' && (no = says('where the letter is', /信|她|终点|那个人|盖住缺口|右下角/))) return no;
        no = walk(() => ['w', seen(c, r) ?? 99, r]);
        if (no) return bad(`the letter is not in reach: ${no}`);
        note(c + 1, r + 1);
      } else if (t[0] === 'a' || t[0] === 'p') {
        const a = +t.slice(1), said = angles(quote);
        if ((t[0] === 'p') !== (s.face === 2 && L.trifold(s)) && (no = reach(['c']))) return bad(`${t}: ${no}`);
        const was = 180 - e.angle;
        if (said.length && (/开到/.test(quote) ? a <= was : /合[到回]/.test(quote) && a >= was)) return bad(`${t}: that is the other way (the page stands at ${was}°)`);
        if ((no = reach(['a', 180 - a]))) return bad(`${t}: ${no}`);
        if (!said.some(([x, y]) => x <= a && a <= y) && (no = says(`page angle ${a}°`, t[0] === 'p' ? GROUND.flap : a === 0 ? GROUND.shut : a === 180 ? GROUND.flat : said.length ? /^$/ : GROUND.lean))) return no;
        turned.push(a);
        note(...here());
        kept.push(s.grid.map((row) => row.slice()));
      } else if (t === 'f') {
        if ((no = reach(['f']) || says('to turn the book over', GROUND.f))) return bad(`f: ${no}`);
        turned.push('f'); note(...here());
      } else if ((m = /^&w(\d*)$/.exec(t))) {
        const want = +(m[1] || 1), said = [...quote.matchAll(/([一两三四五])次都?等|等([一两三四五])次/g)].map((w) => TIMES[w[1] || w[2]]);
        if (waits.length !== want) return bad(`${t}: she waits ${waits.length} times`);
        if (said.length && !said.includes(want)) return bad(`${t}: the words count her waits another way`);
        if (!/等|答不上|挡/.test(quote)) return bad(`${t}: these words do not say that she waits`);
        for (const w of waits) for (const q of w.at) { note(...q); if (e.mode === 'fold') stacks.push(stack(q[0])); }
        if (/页边|书边|叶边/.test(quote) && !waits.some((w) => w.edge)) return bad(`${t}: no edge stops her`);
        if (/（折痕/.test(quote) && !waits.some((w) => w.crease)) return bad(`${t}: the crease does not stop her`);
        spoke = true;
      } else if (t[0] === '&') {
        if (her().join() !== t.slice(1)) return bad(`${t}: she is at ${her()}`);
        const leaf = /第 (\d) 格/.exec(quote);
        if (leaf && !s.face) return bad(`${t}: the third page is not folded`);
        if (leaf && 4 * L.N + 1 - her()[0] !== +leaf[1]) return bad(`says ${leaf[0]}, and she lies on square ${4 * L.N + 1 - her()[0]}`);
        note(...her()); spoke = true;
      } else if (t[0] === '^') {
        const [you, she] = t.slice(1).split(','), is = [stack(here()[0]), stack(her()[0])];
        if (+you !== is[0] || (she && +she !== is[1])) return bad(`${t}: you are in stack ${is[0]}, she is in stack ${is[1]}`);
        stacks.push(+you, ...(she ? [+she] : []));
        const pair = /第 (\d) 叠对第 (\d) 叠/.exec(quote);
        if (pair && (+pair[1] !== is[0] || +pair[2] !== is[1])) return bad(`says ${pair[0]}, and it is ${is[0]} and ${is[1]}`);
      } else if (t[0] === '=') {
        if (at() !== t.slice(1)) return bad(`she is not at ${t.slice(1)}`);
      } else if (t[0] === '*') {
        const { c, r } = cell(t);
        if (!E.shade(e).has(`${seen(c, r)},${r}`)) return bad(`no shadow at ${t.slice(1)}`);
        note(c + 1, r + 1);
      } else if (t[0] === '#') {
        const { c, r } = cell(t), want = t.slice(-1);
        if (s.grid[r][c].replace('W', 'w') !== want) return bad(`${t.slice(1, -2)} holds ${s.grid[r][c]}, not ${want}`);
        note(c + 1, r + 1);
      } else return `unknown move ${t}`;
      trail.push(t);
    }
    if (spoke) fresh = true;
    // and back: what the words name was done
    if (opts.loose) continue;
    if (!p.moves.length) return bad('has no moves (words that ask for nothing go under `tells`)');
    for (const [x, y] of angles(quote)) if (!turned.some((a) => x <= a && a <= y)) return bad(`says ${x}°, and the moves do not turn there`);
    for (const [w, is] of named) if (!squares.some(([c, r]) => is(c, r))) return bad(`says ${w}, and the moves are at ${squares.map((q) => `(${q})`).join(' ')}`);
    if (two) {
      for (const [w, n] of quote.matchAll(/第 (\d) 叠/g)) if (!stacks.includes(+n)) return bad(`says ${w}, and no ^ stands there`);
      const asked = waysOf(quote), went = p.moves.flatMap((t) => (/^[udlr]\d*$/.test(t) ? Array(+(t.slice(1) || 1)).fill(t[0]) : []));
      const many = [...quote.matchAll(/([一两三四])[叠步]/g)].map((m) => TIMES[m[1]])[0];
      if (asked.length && (many && asked.length === 1 ? Array(many).fill(asked[0]) : asked).join('') !== went.join('')) return bad(`asks for ${asked.join(' ')}, and the moves go ${went.join(' ')}`);
      if (/等|答不上/.test(quote) && !p.moves.some((t) => /^&w/.test(t))) return bad('says that she waits, and no &w stands there');
    }
    const walks = p.moves.filter((t) => /^([udlr](\d*|\*)|@.*|go)$/.test(t)), ways = [...quote.matchAll(/往([上下左右])/g)].map((m) => ({ 上: 'u', 下: 'd', 左: 'l', 右: 'r' })[m[1]]), once = (a) => a.join('').replace(/(.)\1+/g, '$1');
    const count = /各一格/.test(quote) ? ways.length : counts(quote).reduce((a, b) => a + b, 0);
    if (count && walks.length && steps !== count) return bad(`says ${count} squares, and the moves walk ${steps}`);
    if (ways.length && walks.every((t) => /^[udlr]/.test(t)) && once(walks.map((t) => t[0])) !== once(ways)) return bad(`says the ways ${ways.join(' ')}, and the moves go ${walks.join(' ')}`);
    for (const [, w] of quote.matchAll(/往([上下左右])/g)) { const k = { 上: 'u', 下: 'd', 左: 'l', 右: 'r' }[w]; if (!p.moves.some((t) => t[0] === k) && !squares.some(([c, r]) => (w === '上' ? r < start[1] : w === '下' ? r > start[1] : w === '左' ? c < start[0] : c > start[0]))) return bad(`says 往${w}, and no move goes there`); }
    if (/翻(过|书|回|$|，|：|来)/.test(quote) && !turned.includes('f')) return bad('says to turn the book over, and no move does');
    if (/合着/.test(quote) && e.mode !== 'fold' && !turned.length) return bad('says the book is shut, and it is not');
  }
  if (opts.dies) return died ? null : bad('she lives');
  if (died) return bad('she dies');
  return e.won || opts.stops ? null : bad('the hint ends, and the letter is not reached');
}
// Every walk in the shut book is tried again on its own, the way a tap goes and — when the words leave the page open — ending on the other page; then all by taps.
function everyWay(level, text, script, opts = {}) {
  const walks = [], first = follow(level, text, script, { ...opts, walks });
  if (first) return [first];
  const runs = walks.flatMap((w, i) => w.split(' ').map((how) => [`walk ${i + 1} of the shut book by ${how === 'tap' ? 'a tap' : 'a way that ends on the other page'}`, { [i]: how }]));
  if (walks.length > 1) runs.push(['every walk by taps', walks.map(() => 'tap')]);
  tried.walks += walks.length; tried.runs += 1 + runs.length;
  return runs.map(([name, walk]) => { const no = follow(level, text, script, { ...opts, walk }); return no && `${name}: ${no}`; }).filter(Boolean);
}
const tried = { walks: 0, runs: 0 };
// 「石头 (8,1)」: at some time in the plays of a hint the square must have held what the words call it.
const THINGS = { 石头: 'xrm', 松石: 'r', 左石: 'x', 冰: '~', 胶: 'g', 镜: 'm', 镜子: 'm', 左镜: 'm', 缺口: '-', 水: 'u', 鹤: 'h', 门: 'DAo', 钥匙: 'k', 蜡: 'swW' };
const IS = { ...THINGS, 纸: '.SG', 空格: '.' };
const things = (text, kept) => [...text.matchAll(new RegExp(`(${Object.keys(THINGS).sort((a, b) => b.length - a.length).join('|')}) ((?:\\(\\d+,\\d+\\))+)`, 'g'))].flatMap(([, w, run]) => run.match(/\d+,\d+/g)
  .filter((k) => { const [c, r] = k.split(','); return !kept.some((g) => THINGS[w].includes(g[r - 1][c - 1])); }).map((k) => `calls (${k}) ${w}, and it never is`)).concat([...text.matchAll(/\((\d+),(\d+)\) ?(?:现在)?是(石头|缺口|纸|冰|水)(?! \()/g)]
  .filter(([, c, r, w]) => !kept.some((g) => IS[w].includes(g[r - 1][c - 1]))).map(([, c, r, w]) => `says (${c},${r}) is ${w}, and it never is`));
// 「第 4 叠第 2 行上面 (5,2) 是纸、下面 (4,2) 是缺口」: the squares lie in that stack and row, the upper one on the right page.
const inStacks = (text) => [...text.matchAll(/第 (\d) 叠(?:第 (\d) 行)?([^，。；（）]*?)(?=第 \d 叠|[，。；（）]|$)/g)].flatMap(([, k, row, rest]) => [...rest.matchAll(/(上面|下面)?[^()]*?\((\d+),(\d+)\)/g)].flatMap(([, side, c, r]) => [
  Math.min(c, 2 * L.N + 1 - c) !== +k && `(${c},${r}) is not in stack ${k}`, row && r !== row && `(${c},${r}) is not in row ${row}`,
  side && (c > L.N) !== (side === '上面') && `(${c},${r}) is not ${side}`]).filter(Boolean));
// en / ja / ko beside zh: the same squares and angles; left and right in the same order (said twice in a row counts once); the same columns and rows;
// no angle opened to that zh closes to, or the other way. Up and down have too many words for a table like this. `reads` in tools/hint-moves.js: what a
// language says instead where a person has read that it means the same.
const WORDS = {
  zh: { L: /左(?!右)/g, R: /(?<!左)右/g, c: /第 (\d) 列/g, r: /第 (\d) 行/g, open: /开到 ?(\d+)°/g, close: /合[到回] ?(\d+)°/g, count: /(?<!第 ?)([两二三四])[格步](?!都)/g },
  en: { L: /\bleft\b/gi, R: /\bright\b/gi, c: /\bcolumn[ -](\d)/gi, r: /\brow[ -](\d)/gi, open: /\bopen (?:only |again |the book )*to(?: about)? (\d+)°/gi, close: /\bclose (?:back )?to(?: about)? (\d+)°/gi, count: /\b(?:(two|three|four)(?= (?:steps?|squares?|up|down|left|right)\b)|(?<=\b(?:up|down|left|right|step|on) )(two|three|four)(?! (?:steps?|squares?|stacks?|up|down|left|right)\b))/gi },
  ja: { L: /左/g, R: /右/g, c: /(\d)列目/g, r: /(\d)行目/g, open: /(\d+)°(?:ほど)?まで(?:もう一度)?開/g, close: /(\d+)°(?:ほど)?まで閉/g, count: /([二三四])(?:マス|歩|つ(?=[上下左右]))/g },
  ko: { L: /왼/g, R: /오른/g, c: /(\d)열/g, r: /(\d)행/g, open: /(\d+)°(?:쯤)?까지만?(?: 더| 다시)? (?:펼|열|펴)/g, close: /(\d+)°(?:쯤)?까지 (?:천천히 )?닫/g, count: /(두|세|네) (?:칸|걸음)/g },
};
const found = (t, re) => [...t.matchAll(re)];
const numbers = (t, re) => found(t, re).map((m) => m[1]);
const sides = (t, w) => [...found(t, w.L).map((m) => [m.index, 'L']), ...found(t, w.R).map((m) => [m.index, 'R'])].sort((a, b) => a[0] - b[0]).map((m) => m[1]).join('').replace(/(.)\1+/g, '$1');
const lines = (t, w) => [...new Set(['c', 'r'].flatMap((k) => numbers(t, w[k]).map((n) => k + n)))].sort().join(' ');
function compare(zh, text, lang, reads = {}) {
  const a = WORDS.zh, b = WORDS[lang], out = [];
  const named = (t) => [...new Set((t.match(/\(\d+, ?\d+\)|\d+(?=°)/g) || []).map((n) => n.replace(' ', '')))].sort().join(' ');
  if (named(text) !== named(zh)) out.push(`${lang} names ${named(text)}, zh ${named(zh)}`);
  for (const [what, f] of [['sides', sides], ['lines', lines]]) {
    const own = f(text, b), want = reads[`${lang} ${what}`] ?? f(zh, a);
    if (own !== want) out.push(`${lang} says ${own || 'no ' + what}, zh ${f(zh, a) || 'none'}${`${lang} ${what}` in reads ? ` (read by hand: ${want})` : ''}`);
  }
  const many = (t, w) => found(t, w.count).map((m) => NUMBER[(m[1] || m[2]).toLowerCase()]).sort().join(' ');   // one step has too many words to count
  if (many(text, b) !== many(zh, a)) out.push(`${lang} counts ${many(text, b) || 'no more than one'} squares, zh ${many(zh, a) || 'no more than one'}`);
  for (const [k, other, verb] of [['open', 'close', 'closes'], ['close', 'open', 'opens']]) for (const n of numbers(zh, a[k])) if (numbers(text, b[other]).includes(n) && !numbers(zh, a[other]).includes(n)) out.push(`${lang} ${verb} to ${n}°, zh does not`);
  return out;
}
// Words of doing that no quote holds.
function unread(text, entry, two) {
  const held = new Array(text.length).fill(false), wrong = [];
  for (const script of [entry.hint, ...(entry.more || []), ...(entry.not || []), ...(entry.also || []), (entry.tells || []).map((t) => `「${t}」`).join(' ')]) {
    let from = 0;
    for (const [, q] of script.matchAll(/「([^」]*)」/g)) {
      const i = text.indexOf(q, from);
      if (i < 0) { wrong.push(`the hint does not say 「${q}」 in this order`); continue; }
      held.fill(true, i, from = i + q.length);
    }
  }
  const out = new Set();
  // volume 5: a square is never only told: it stands where the moves can be held against it
  if (two) for (const t of entry.tells || []) if (/\(\d+,\d+\)/.test(t)) wrong.push(`「${t}」 names a square and is only told`);
  for (const m of [...text.matchAll(DOING), ...(two ? [...text.matchAll(DOING5), ...text.matchAll(/\(\d+,\d+\)/g)] : [])]) if (!held.slice(m.index, m.index + m[0].length).every(Boolean)) {
    const cut = /[，。：；—（）]/, a = [...text.slice(0, m.index)].reverse().findIndex((ch) => cut.test(ch)), b = text.slice(m.index).search(cut);
    out.add(text.slice(a < 0 ? 0 : m.index - a, b < 0 ? text.length : m.index + b));
  }
  return [...wrong, ...[...out].map((c) => `no move follows 「${c}」`)];
}
module.exports = { follow, unread, compare };
if (require.main !== module) return;

const args = process.argv.slice(2), only = args.filter((a) => a[0] !== '-');
const levels = LEVELS.filter((lv) => !OUTLINE.includes(lv.id) && (!only.length || only.includes(lv.id)));
let wrong = 0;
for (const lv of levels) {
  const text = TEXT.zh[lv.id][2], entry = MOVES[lv.id];
  const all = !entry ? null : typeof entry === 'string' ? { hint: entry } : entry;
  const kept = [];
  const say = !all ? ['no moves in tools/hint-moves.js']
    : [...unread(text, all, !!lv.reply), ...(lv.reply ? inStacks(text) : []), ...[all.hint, ...(all.more || [])].flatMap((m) => everyWay(lv, text, m, { kept })),
      ...(all.not || []).map((m) => follow(lv, text, m, { dies: true, loose: true, kept })), ...(all.also || []).map((m) => follow(lv, text, m, { stops: true, loose: true, kept })), ...things(text, kept)].filter(Boolean);
  for (const l of ['en', 'ja', 'ko']) say.push(...compare(text, TEXT[l][lv.id][2], l, (all && all.reads) || {}));
  if (say.length) { wrong++; console.log(`${lv.id}\n  ${say.join('\n  ')}`); } else if (args.includes('-v')) console.log(`${lv.id} ok`);
}
console.log(`hints: ${levels.length} levels followed, ${tried.runs} ways (${tried.walks} walks in the shut book, by taps and by single steps), ${wrong} wrong`);
process.exitCode = wrong ? 1 : 0;
