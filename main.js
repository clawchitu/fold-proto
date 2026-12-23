// Fold — rendering, input and sound. Game rules live in logic.js, the order they run in lives in tools/engine.js (the hinge, the figures,
// the presses, undo: the same engine the solver is checked against and the native fixtures come from), levels in levels.js.
(() => {
  const F = window.FoldLogic, E = window.FoldEngine;
  const { N } = F;
  const $ = (s) => document.querySelector(s);
  const I18N = window.I18N, { t } = I18N, lvText = (i) => window.I18N.level(LEVELS[i].id);

  const ui = {
    book: $('#book'), left: $('#page-left'), right: $('#page-right'), grab: $('#grab'),
    slider: $('#fold'), modeWord: $('#mode-word'), angleNum: $('#angle-num'),
    name: $('#level-name'), line: $('#level-line'), toast: $('#toast'), hint: $('#hint'), hintText: $('#hint-text'),
    sheetLevels: $('#sheet-levels'), sheetWin: $('#sheet-win'), levelGrid: $('#level-grid'),
    winText: $('#win-text'), next: $('#btn-next'), tilt: $('#btn-tilt'),
  };

  const STEP = 15;                                   // keyboard / button fold step, degrees
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const opts = Object.assign({ audio: false, speak: false, hc: matchMedia('(prefers-contrast: more)').matches, big: false, motor: true },
    JSON.parse(localStorage.getItem('fold.a11y') || '{}'));
  // tiny event bus: a11y.js listens to the game through it
  const bus = (() => { const m = {}; return { on: (e, f) => (m[e] ||= []).push(f), emit: (e, d) => (m[e] || []).forEach((f) => f(d)) }; })();
  const done = new Set(JSON.parse(localStorage.getItem('fold.done') || '[]'));

  // g: the game (tools/engine.js); state = g.s, its board. `angle` is the hinge as DRAWN: g.angle, except while a new level's book still
  // swings open and for the moment a fall is shown that starts the level over (the engine has already laid it flat).
  let index = 0, g, state, angle = 0;
  const mode = () => g.mode;
  const intro = () => LEVELS[index].id === 'bridge';   // the first level of the whole game: the one with the ghost hand. The page also runs with volume five alone (tools/build-vol5.js), so what belongs to a level goes by the level, not by its number
  let cells = [], els = [], charEl, herEl = null, tabs = [], walkTimer = null, tween = null;   // vol. 5 ch. 17: herEl — she walks (state.her)
  // vol. 3 ch. 12 「三折」 (docs/design-ch12.md §1): a trifold's third page hangs off the right page's outer edge on a crease of
  // its own. It is drawn as a child of the right page (so flat, it lifts with it: one rigid leaf) and swings on its own
  // left edge while the book lies flat. `angle` is always the hinge IN VIEW: the book's, or (face 2) the third page's —
  // logic.js reads face 2 as an ordinary book right | third, so every rule below applies unchanged.
  const tri = () => !!state && F.trifold(state);
  const startsOver = () => !!state && E.startsOver(state);   // a death lays this level out flat, as it began (volume five, trifolds)
  ui.third = document.createElement('div'); ui.third.className = 'page third'; ui.third.id = 'page-third'; ui.third.hidden = true;
  ui.third.innerHTML = '<div class="light"></div>'; ui.right.appendChild(ui.third);
  ui.book.addEventListener('click', (e) => { if (!e.target.closest('.cell') && e.target !== ui.grab && state && !g.won && !demo) { const u = underneath(e); if (covered(u)) { if (E.route(g, u).path) onTap(u.c, u.r); else sayCovered(u.c, u.r); } } });   // on its margin, over a square of the flat page: there is nothing else it could mean
  ui.crease = document.createElement('button'); ui.crease.id = 'btn-crease'; ui.crease.className = 'crease'; ui.crease.hidden = true;
  ui.crease.setAttribute('aria-keyshortcuts', 'P'); ui.crease.setAttribute('aria-pressed', 'false');
  $('#btn-flip').after(ui.crease);
  ui.bbCrease = document.createElement('button'); ui.bbCrease.id = 'bb-crease'; ui.bbCrease.hidden = true; ui.bbCrease.setAttribute('aria-keyshortcuts', 'P');
  $('#bb-flip').after(ui.bbCrease);
  // the map column (0–11) behind a visible column — what the trifold's texts and hints count in
  const mapCol = (c, r) => (!tri() ? c : c < 0 ? c + N : F.colOf(state, c, r));
  let shade = new Map(), shadowEls = new Map();

  // ---------- sound: tiny WebAudio synth ----------
  const sound = (() => {
    let ctx, noise, rustleGain;
    let rustlePan;
    function ensure() {
      if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      noise = buf;
      // continuous paper rustle, gain driven by fold speed
      const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 0.7;
      rustleGain = ctx.createGain(); rustleGain.gain.value = 0;
      rustlePan = ctx.createStereoPanner();
      src.connect(bp).connect(rustleGain).connect(rustlePan).connect(ctx.destination); src.start();
      return ctx;
    }
    function burst(freq, q, dur, vol, type = 'bandpass') {
      if (!ctx) return;
      const t = ctx.currentTime, src = ctx.createBufferSource(); src.buffer = noise;
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f).connect(g).connect(ctx.destination); src.start(t, Math.random()); src.stop(t + dur);
    }
    function tone(freq, dur, vol, at = 0, type = 'sine') {
      if (!ctx) return;
      const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur + 0.02);
    }
    return {
      ensure,
      pan(p) { if (rustlePan) rustlePan.pan.setTargetAtTime(p, ctx.currentTime, 0.05); },
      rustle(speed) { if (rustleGain) rustleGain.gain.setTargetAtTime(Math.min(0.22, speed * 0.004), ctx.currentTime, 0.05); },
      crease() { burst(900, 0.9, 0.12, 0.5, 'lowpass'); tone(110, 0.12, 0.35); burst(4200, 2, 0.05, 0.12); },
      unfold() { burst(1600, 0.8, 0.09, 0.2); },
      tick() { if (opts.audio) return; tone(1320, 0.05, 0.05, 0, 'triangle'); },
      step() { if (opts.audio) return; tone(520 + Math.random() * 60, 0.05, 0.05, 0, 'triangle'); },
      nope() { if (opts.audio) return; tone(180, 0.08, 0.08, 0, 'triangle'); },
      stamp() { tone(82, 0.22, 0.45); burst(500, 1, 0.18, 0.4, 'lowpass'); tone(990, 0.3, 0.06, 0.05); },
      win() { [523.3, 659.3, 784, 1046.5].forEach((f, i) => tone(f, 0.7, 0.09, i * 0.09)); },
      slide() { burst(700, 1.2, 0.08, 0.18, 'lowpass'); },
      fall() { tone(300, 0.25, 0.12, 0, 'triangle'); tone(150, 0.3, 0.1, 0.12, 'triangle'); },
    };
  })();

  // ---------- layout ----------
  const HINT_MIN = 96, LIFT = .95;   // px: three lines; cells
  let hintRung = 0, hintShown = null, hintAt = -1;   // presses, which text is open ('hint1' | 'hint'), of which level
  function layout() {
    const h = state.h;
    const availW = Math.min(window.innerWidth - 24, 1100);
    const free = window.innerHeight - document.querySelector('.top').offsetHeight - document.querySelector('.controls').offsetHeight - 40;
    const k = opts.big ? 0.15 : 0.35;                // page margin, in cells
    const pages = state && F.trifold(state) ? 3 : 2;   // ch. 12: the third page lies beside the right page
    // An open hint takes the height the book leaves over, and the book gives way only for its first lines. The page rises
    // above the flat book as it turns: LIFT cells stay free under the hint, so that no square goes behind it.
    const open = !ui.hint.hidden, lift = open ? LIFT : 0, room = free + (open ? 12 : 0), css = document.documentElement.style;
    const fit = (availH) => Math.floor(Math.min(availW / (pages * N + 2 * pages * k), availH / (h + 2 * k + lift), opts.big ? 150 : 92));
    if (open) css.setProperty('--hint', Math.max(HINT_MIN, room - fit(room) * (h + 2 * k + lift)) + 'px');
    const cell = fit(room - (open ? ui.hint.offsetHeight : 0));
    css.setProperty('--lift', Math.max(0, cell * lift - 20) + 'px');
    document.documentElement.style.setProperty('--cell', cell + 'px');
    document.documentElement.style.setProperty('--pad-k', k);
    bus.emit('layout');
    document.documentElement.style.setProperty('--rows', h);
    document.documentElement.style.setProperty('--controls', document.querySelector('.controls').offsetHeight + 'px');
  }

  // ---------- rendering ----------
  const SVG = {
    G: '<svg viewBox="0 0 40 40"><path d="M14 33V8" stroke="#2b2a28" stroke-width="2.2" stroke-linecap="round"/><path d="M15 8.5l13 5-13 5z" fill="var(--accent)"/></svg>',
    k: '<svg viewBox="0 0 40 40"><circle cx="14" cy="20" r="6" fill="none" stroke="var(--accent)" stroke-width="3"/><path d="M20 20h13M28 20v5M32 20v4" stroke="var(--accent)" stroke-width="3" stroke-linecap="round"/></svg>',
    D: '<svg viewBox="0 0 40 40"><circle cx="20" cy="17" r="3.6" fill="var(--accent)"/><path d="M20 19v8" stroke="var(--accent)" stroke-width="3" stroke-linecap="round"/></svg>',
    i: '<svg viewBox="0 0 40 40"><path d="M20 7c6 1 12 5 12 12 1 7-5 13-12 13-8 0-13-5-13-12 0-6 4-9 6-10 2-2 4-3 7-3z" fill="#2b2a28"/><circle cx="33" cy="9" r="2" fill="#2b2a28"/></svg>',
    // glue (vol. 2): a wet drop with a highlight; the amber smear itself is the tile background (style.css)
    h: '<svg viewBox="0 0 40 40"><path d="M6 25l10-4 4-13 4 13 10 4-12 2-2 7-2-7z" fill="none" stroke="#4a433b" stroke-width="2" stroke-linejoin="round"/><path d="M16 21l4 2 4-2" fill="none" stroke="#4a433b" stroke-width="1.4" stroke-linecap="round"/></svg>',   // vol. 3 ch. 10: the paper crane (an outline + one fold line; design-vol3.md §1.2)
    g: '<svg viewBox="0 0 40 40"><path d="M20 9c4 6 8 10 8 15a8 8 0 0 1-16 0c0-5 4-9 8-15z" fill="none" stroke="#8a5a14" stroke-width="2.2" stroke-linejoin="round"/><path d="M16 24a4 4 0 0 0 3 4" fill="none" stroke="#8a5a14" stroke-width="1.6" stroke-linecap="round"/></svg>',
    // vol. 4 ch. 13 「冰」 (docs/design-ch13.md, design-vol4.md §3): ice = a pale translucent square with one slanting crack; water = three ripples in the gap
    '~': '<svg viewBox="0 0 40 40"><path d="M9 31L31 9M20 20l4 7M20 20l-7-3" fill="none" stroke="#6f8fa6" stroke-width="1.6" stroke-linecap="round"/></svg>',
    u: '<svg viewBox="0 0 40 40"><path d="M7 15q4-4 8 0t8 0 8 0M7 22q4-4 8 0t8 0 8 0M7 29q4-4 8 0t8 0 8 0" fill="none" stroke="#6f8fa6" stroke-width="1.8" stroke-linecap="round"/></svg>',
    // vol. 4 ch. 15 「镜」 (docs/design-ch15.md, objects.md B.3 #4): mirror = a stone with one bright diagonal (╲) — the face that bends the shadow down the column
    m: '<svg viewBox="0 0 40 40"><path d="M11 9L31 29" fill="none" stroke="#fbf6ea" stroke-width="3.4" stroke-linecap="round"/><path d="M15 7l18 18" fill="none" stroke="#fbf6ea" stroke-opacity=".45" stroke-width="1.4" stroke-linecap="round"/></svg>',
    s: '<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="9" fill="#b8342a"/><rect x="16.5" y="16.5" width="7" height="7" fill="none" stroke="#fbf6ea" stroke-width="1.4"/></svg>',   // vol. 5 ch. 19: a drop of sealing wax with a small seal mark (objects.md B.3 #6) — the volume's one vermilion
    w: '<svg viewBox="0 0 40 40"><path d="M2 20H38" stroke="#b8342a" stroke-width="3.2" stroke-linecap="round"/><circle cx="20" cy="20" r="9" fill="#b8342a"/><rect x="16.5" y="16.5" width="7" height="7" fill="none" stroke="#fbf6ea" stroke-width="1.4"/></svg>',   // sealed: the same drop with the bridge bar that continues onto its mate (.sealed-mate)
    v: '<svg viewBox="0 0 40 40"><path d="M5 20H10M30 20H35" stroke="#b8342a" stroke-width="3.2" stroke-linecap="round"/><circle cx="20" cy="20" r="9" fill="#b8342a"/><rect x="16.5" y="16.5" width="7" height="7" fill="none" stroke="#fbf6ea" stroke-width="1.4"/></svg>',   // sealed, but the square it is stuck to is not the one it faces now (vol. 5 ch. 20, the third page moved): the bridge is broken off
    b: '<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="13" fill="none" stroke="#b8342a" stroke-width="1.6"/><circle cx="20" cy="20" r="9" fill="#b8342a"/><rect x="16.5" y="16.5" width="7" height="7" fill="none" stroke="#fbf6ea" stroke-width="1.4"/></svg>',   // sealed to the square right below it (the third page folded in): pressed down in a ring, and no bridge, broken or whole
  };

  function build() {
    hintRung = 0; if (hintAt !== index) closeHint();   // a level started over keeps its hint open
    const lv = LEVELS[index];
    clearTimeout(fallT); fallT = null; letGo = false; tiltHold = tiltOn; cancelTween();
    g = E.create(lv); state = g.s;
    // paper per volume: vol. 1 xuan paper (levels 1–25), vol. 2 letter paper with a printed grid (design-v2c1.md §2)
    document.body.dataset.paper = lv.chapter || index >= 25 ? 'letter' : 'xuan';
    document.body.dataset.face = 0;
    // from chapter 3 the lamp is lit: a Lean preset (135°) lands where the shadows show (Half, 90°, casts none)
    $('#btn-lean').hidden = !lv.chapter && index < 13;
    // from chapter 6 the book has a third page: 「翻」 turns the closed book over (logic.js flip)
    $('#btn-flip').hidden = state.pages < 3 || tri();
    // ch. 12: the second crease — the 「第三页」 toggle switches which hinge the slider and the buttons drive
    ui.crease.hidden = ui.bbCrease.hidden = !tri(); ui.third.hidden = !tri();
    document.body.classList.toggle('trifold', tri());
    ui.crease.setAttribute('aria-pressed', 'false'); ui.bbCrease.setAttribute('aria-pressed', 'false'); ui.crease.classList.remove('on');
    stopWalk();
    for (const page of [ui.left, ui.right, ui.third]) page.querySelectorAll('.cell, .char, .tab, .shadow').forEach((e) => e.remove());
    shadowEls = new Map(); shade = E.shade(g);
    // one element per visible column: the right page shows whichever face of the leaf is turned towards the left page.
    // Trifold: one element per MAP column (left | right | third page); viewCells() says which one each visible column is.
    els = Array.from({ length: state.h }, (_, r) => Array.from({ length: tri() ? 3 * N : 2 * N }, (_, m) => {
      const el = document.createElement('div');
      el.className = 'cell';
      el.style.setProperty('--x', m % N); el.style.setProperty('--y', r);
      el.dataset.c = m; el.dataset.r = r;
      el.addEventListener('click', (e) => { const v = visOf(m); if (v != null) onTap(v, r, underneath(e)); });
      (m < N ? ui.left : m < 2 * N ? ui.right : ui.third).appendChild(el);
      return el;
    }));
    viewCells();
    buildTabs();
    charEl = document.createElement('div');
    charEl.className = 'char';
    charEl.innerHTML = '<i></i>' + (intro() ? `<b class="tag" data-i18n="you">${t('you')}</b>` : '');
    // vol. 5 ch. 17 「应」: her sprite — the figure's mirror, a woman with a letter (state.her; the G tile is only where she started)
    if (herEl && herEl.parentNode) herEl.remove();
    herEl = state.her ? document.createElement('div') : null;
    if (herEl) { herEl.className = 'char her'; herEl.innerHTML = '<i></i>'; }
    header();
    layout();
    paintTiles();
    placeChar(true);
    placeHer(true);
    applyAngle();
    hideSheets();
    coachMarks();
    bus.emit('build');
  }

  // ch. 12: visible column ↔ element. Face 0 shows all twelve map columns; face 2 (the third page on its own crease) shows the
  // right page as the flat page and the third page as the lifted one; face 3 reads the folded leaf through the right page's squares.
  function visOf(m) {
    if (!tri()) return m;
    if (state.face === 2) return m < N ? null : m - N;
    if (state.face === 3) return m < 2 * N ? m : null;
    return m;
  }
  function viewCells() {
    if (!tri()) { cells = els; return; }
    const w = F.vw(state), off = state.face === 2 ? N : 0;
    cells = els.map((row) => Array.from({ length: w }, (_, v) => row[v + off]));
  }
  // the face changed (a crease was switched, a death laid the letter flat, undo): redraw what each element shows
  function refreshView() {
    document.body.dataset.face = state.face;
    viewCells();
    shadowEls.forEach((el) => el.remove()); shadowEls = new Map();
    els.flat().forEach((el) => { delete el.dataset.kind; el.classList.remove('through'); });
    shade = E.shade(g);
    ui.third.hidden = !tri() || state.face === 3;
    const flap = tri() && state.face === 2;
    ui.crease.setAttribute('aria-pressed', String(flap)); ui.bbCrease.setAttribute('aria-pressed', String(flap));
    ui.crease.classList.toggle('on', flap);
    paintTiles(); buildTabs(); applyAngle(); placeChar(true); placeHer(true);   // vol. 5 ch. 20: her square is re-read with the view too
    bus.emit('view', { face: state.face });
  }
  const KIND = { '-': 'empty', '.': 'floor', S: 'floor', G: 'goal', x: 'stone', r: 'loose', k: 'key', D: 'door', o: 'open', i: 'ink', I: 'wet', p: 'pop', g: 'glue', A: 'gate', h: 'crane', '~': 'ice', u: 'water', m: 'mirror', s: 'wax', w: 'sealed', v: 'parted', b: 'below' };   // vol. 4: ice (floor while frozen), water (a gap), mirror (ch. 15: a stone that bends a shadow down its column). vol. 5 ch. 19: wax (paper until the first press), sealed wax (one square with its mate across the crease)
  // Sealed wax by what logic.js sealView says of it: 'w' holding, 'b' stuck to the square right below it, 'v' while the two are apart.
  const drawn = (c, r) => F.sealView(state, c, r) || F.at(state, c, r);
  function paintEl(el, t) {
    const kind = KIND[t];
    if (el.dataset.kind === kind) return;
    el.dataset.kind = kind;
    el.innerHTML = kind === 'empty' ? '' : `<div class="tile">${SVG[t === 'S' ? '' : t === 'I' ? 'i' : t === 'A' ? 'o' : t === 'r' ? 'x' : t] || ''}</div>`;
  }
  function paintTiles() {
    if (tri()) {
      // face 2: the left page lies flat aside, out of reach — drawn as it is; face 3: the right leaf has two layers, and a
      // square showing the right page through a hole of the third page is marked (.through)
      if (state.face === 2) for (let r = 0; r < state.h; r++) for (let m = 0; m < N; m++) { const t = state.grid[r][m]; paintEl(els[r][m], F.isSeal(t) ? 'v' : t); els[r][m].classList.remove('sealed-mate'); }   // no page faces it
      if (state.face === 3) cells.forEach((row, r) => row.forEach((el, c) => el.classList.toggle('through', c >= N && F.colOf(state, c, r) < 2 * N && F.at(state, c, r) !== '-')));
    }
    cells.forEach((row, r) => row.forEach((el, c) => paintEl(el, drawn(c, r))));
    cells.forEach((row, r) => row.forEach((el, c) => { el.classList.toggle('sealed-mate', c < 2 * N && !F.sealed(state, c, r) && F.sealedAt(state, c, r)); el.classList.toggle('past-crease', c >= N); }));   // vol. 5 ch. 19: the square the wax is stuck to carries the other half of the bridge
  }
  function buildTabs() {
    tabs.forEach((t) => t.remove()); tabs = [];
    for (let r = 0; r < state.h; r++) {
      if (F.at(state, N - 1, r) === 'p' && F.at(state, N, r) === 'p') {
        const t = document.createElement('div');
        t.className = 'tab'; t.style.setProperty('--y', r);
        ui.left.appendChild(t); tabs.push(t);
      }
    }
  }

  // 「翻」: turn the closed book over. The page facing the left page changes; keys, ink and glue between the two now
  // pressed pages fire; a stone on the new facing page over your square comes down on you (design-ch6.md §1).
  function flipBook() {
    sound.ensure();
    if (g.won || demo) return;
    catchUp();
    const why = F.flipBlock(state, g.angle);
    if (why) { sound.nope(); const text = t(I18N.refusal('flip:' + why).key); toast(text); bus.emit('blocked', { why: 'flip', reason: why, text }); return; }
    stopWalk();
    save();
    const turned = { ...state, grid: state.grid.map((row) => row.slice()), char: { ...state.char } };   // the page as it comes over: after a crush the engine has already started the level again
    F.flip(turned);
    const { ev } = E.flip(g), dead = ev.find((x) => x.type === 'die'), events = stampsOf(ev), real = state;
    state = dead ? turned : real;
    document.body.dataset.face = state.face;
    ui.right.classList.remove('turned'); void ui.right.offsetWidth; ui.right.classList.add('turned');
    sound.crease();
    lastStamp = events;
    paintTiles(); buildTabs(); applyAngle();
    if (!dead) { placeChar(true); placeHer(true); }   // vol. 3 ch. 10: the turn is a press — a crane under your feet flew to the third page with you
    if (events.length) { setTimeout(() => sound.stamp(), 120); events.forEach((e) => e.cells.forEach(({ c, r }) => flash(cells[r][c]))); }
    pulseLinks();
    bus.emit('flip', { face: state.face, events, crush: dead && dead.cause });
    state = real;
    if (dead) fall(dead.cause, true);
    if (ev.some((x) => x.type === 'win')) celebrate();
  }

  // the page a visible column is drawn on, and its column there
  function spotOf(c) {
    const flap = tri() && state.face === 2;   // the flap's view: right | third, the left page aside
    return { page: [ui.left, ui.right, ui.third][Math.floor(c / N) + (flap ? 1 : 0)], x: (c + N) % N };
  }
  function placeChar(instant) {
    const { c, r } = state.char, { page, x } = spotOf(c);
    if (charEl.parentNode !== page) { page.appendChild(charEl); instant = true; }
    charEl.classList.toggle('instant', !!instant);
    charEl.style.setProperty('--x', x); charEl.style.setProperty('--y', r);
    if (!instant) { charEl.classList.remove('hop'); void charEl.offsetWidth; charEl.classList.add('hop'); }
  }
  // vol. 5 ch. 17: where she stands
  function placeHer(instant) {
    if (!herEl || !state.her) return;
    const { c, r } = state.her, { page, x } = spotOf(c);
    if (herEl.parentNode !== page) { page.appendChild(herEl); instant = true; }
    herEl.classList.toggle('instant', !!instant);
    herEl.style.setProperty('--x', x); herEl.style.setProperty('--y', r);
    if (!instant) { herEl.classList.remove('hop'); void herEl.offsetWidth; herEl.classList.add('hop'); }
  }

  // What the player reads is the page's angle, as the hints count it: 180° flat, 90° standing, 0° shut. The game and the slider count the fold.
  const pageAngle = () => 180 - Math.round(angle);
  function applyAngle() {
    const mode = F.modeOf(angle);   // of the hinge as drawn
    const a = angle, rad = (a * Math.PI) / 180;
    // ch. 12: in the flap's view (face 2) the book lies flat and the third page turns on its own crease
    const flap = tri() && state.face === 2, lifted = flap ? ui.third : ui.right, still = flap ? ui.right : ui.third;
    lifted.style.transform = `rotateY(${-a}deg) translateZ(${-(a / 180) * 2}px)`;
    still.style.transform = '';
    // the camera orbits a little mid-fold so the standing page faces you, and recentres when closed
    const pw = ui.left.offsetWidth, shift = (pw / 2) * (1 - Math.cos(rad)) / 2 + (tri() && state.face !== 3 ? -pw / 2 : 0);   // ch. 12: three pages wide, centred
    ui.book.style.transform = `rotateX(16deg) translateX(${shift}px) rotateY(${24 * Math.sin(rad)}deg)`;
    // tracing paper: the closing page's paper turns see-through, its tiles stay solid
    const veil = a < 110 ? 1 : 1 - 0.62 * Math.min(1, (a - 110) / 70);
    lifted.style.backgroundColor = `rgba(247, 244, 238, ${veil.toFixed(3)})`; still.style.backgroundColor = '';
    ui.left.querySelector('.shade').style.opacity = flap ? '0' : (Math.sin(rad) * 0.55).toFixed(3);
    lifted.querySelector('.light').style.opacity = (Math.sin(rad) * 0.12).toFixed(3);
    still.querySelector('.light').style.opacity = '0';
    const pop = Math.max(0, Math.sin(rad)) * (a < 180 ? 1 : 0);
    tabs.forEach((t) => {
      t.style.transform = `rotateY(${-a / 2}deg)`;
      t.classList.toggle('up', mode === 'pop');
      t.style.opacity = (0.35 + 0.65 * pop).toFixed(3);
    });
    paintShadows();
    ui.book.dataset.mode = mode;
    ui.slider.value = Math.round(a);
    ui.angleNum.textContent = pageAngle() + '°';
    ui.modeWord.textContent = t('mode.' + (mode !== 'fold' && a >= F.SHADE_MIN ? 'lean' : mode));
    ui.slider.setAttribute('aria-valuetext', `${ui.modeWord.textContent} ${pageAngle()}°`);
    bus.emit('angle');
  }

  // Shadows, foreshortened by the lean of the page. Each lies on the page of its own column: under lamp L that is the lifted one (ferry18).
  function paintShadows() {
    const squash = Math.max(0.3, -Math.cos((angle * Math.PI) / 180));
    for (const [key, el] of shadowEls) if (!shade.has(key)) { el.remove(); shadowEls.delete(key); }
    for (const [key, src] of shade) {
      let el = shadowEls.get(key);
      const [q, r] = key.split(',').map(Number), { page, x } = spotOf(q);
      if (!el) {
        el = document.createElement('div'); el.className = 'shadow';
        el.style.setProperty('--y', r); page.appendChild(el); shadowEls.set(key, el);
      }
      el.style.setProperty('--x', x); el.style.setProperty('--squash', squash.toFixed(3));
      el.dataset.src = src;
    }
  }

  // What the engine did, shown and said. `was`: where you, she, the posture and the shadows were before it.
  const before = () => ({ char: state.char, her: state.her, mode: g.mode, shade });
  const same = (a, b) => (!a && !b) || (a && b && a.c === b.c && a.r === b.r);
  const stampsOf = (ev) => ev.filter((x) => x.cells && !['roll', 'melt', 'froze'].includes(x.type));   // what a press did to the pages
  function show(ev, was) {
    const has = (type) => ev.some((x) => x.type === type), dead = ev.find((x) => x.type === 'die');
    const rolls = ev.filter((x) => x.type === 'roll'), events = stampsOf(ev);
    shade = E.shade(g);
    if (dead && startsOver()) return fall(dead.cause);   // the level has started again, laid out flat: shown once the fall is over
    // Loose stones (vol. 3 ch. 9): the page passed upright and they rolled. Say what moved.
    if (rolls.length) {
      paintTiles(); sound.slide();
      rolls.forEach((e) => flash(cells[e.cells[1].r][e.cells[1].c]));
      const last = rolls[rolls.length - 1];
      toast(t(last.sank ? 'rolledSank' : last.slid ? 'rolledSlid' : last.filled ? 'rolledIn' : 'rolled', { col: t('col', { c: last.map[1].c + 1 }) }));   // vol. 4 ch. 14: on ice it slid, or sank
      bus.emit('roll', rolls);
    }
    const slid = !dead && has('slide'), herSlid = !dead && has('herSlide');
    if (!dead && !fallT) {   // a fall is shown where it happened; landed() puts them home
      if (!same(was.char, state.char)) placeChar(!slid);
      if (!same(was.her, state.her)) placeHer(!herSlid);
    }
    if (slid) { sound.slide(); bus.emit('slide'); }
    if (herSlid) bus.emit('herSlide');
    if ([...shade.keys()].join() !== [...was.shade.keys()].join()) { if (shade.size) sound.tick(); bus.emit('shade', was.shade); }
    if (has('press')) {
      if (state.pages > 2 && !tri() && !localStorage.getItem('fold.layerRule')) { localStorage.setItem('fold.layerRule', '1'); toast(t('layerRule')); }
      if (has('carry')) toast(t('carried', { col: t('col', { c: mapCol(state.char.c, state.char.r) + 1 }) }));   // vol. 3 ch. 10: the crane under your feet flew, with you
      else if (has('herCarry')) toast(t(F.isRight(state.her.c) === F.isRight(state.char.c) ? 'herFlew' : 'herFlewAway'));   // vol. 5 ch. 18: the crane under hers: to your page, or off it
      if (has('herCarry')) bus.emit('herCarry');
      const sealEv = events.find((e) => e.type === 'seal');   // vol. 5 ch. 19: the first press sealed the wax — the one vermilion beat of the volume
      if (sealEv) { toast(t('sealed', { a: t('col', { c: mapCol(sealEv.cells[0].c, sealEv.cells[0].r) + 1 }), b: t('col', { c: mapCol(sealEv.cells[1].c, sealEv.cells[1].r) + 1 }) })); bus.emit('sealed', sealEv.cells); }
      if (events.length) {
        paintTiles();
        setTimeout(() => sound.stamp(), 120);
        events.forEach((e) => e.cells.forEach(({ c, r }) => flash(cells[r][c])));
      }
      pulseLinks();
    }
    if (g.mode !== was.mode) {
      if (g.mode === 'fold') { sound.crease(); lastStamp = events; } else if (was.mode === 'fold') sound.unfold(); else sound.tick();
      bus.emit('mode', { prev: was.mode, next: g.mode });
    }
    if (dead) fall(dead.cause);
    if (has('win')) celebrate();
  }

  // Someone died (vol. 5: you or HER) and the level starts again. The engine has it at its start already; here it is said why, and shown for
  // a moment before the figures stand at home. A trifold, and every level with her, starts over laid out flat, and the hand on the crease lets go of it.
  let fallT = null, letGo = false;
  function fall(cause, turned = false) {
    stopWalk();
    const her = cause.startsWith('her'), el = her ? herEl : charEl, flat = startsOver();
    const text = t(turned && cause === 'stone' ? 'crushedFlip' : I18N.death(cause, state.reply));
    if (flat) { cancelTween(); letGo = true; tiltHold = tiltOn; }
    sound.fall();
    el.classList.remove('fall'); void el.offsetWidth; el.classList.add('fall');
    toast(text);
    bus.emit('crush', { cause, her, text });
    clearTimeout(fallT);
    fallT = setTimeout(landed, 260);
  }
  function landed() {
    clearTimeout(fallT); fallT = null;
    for (const f of [charEl, herEl]) if (f) f.classList.remove('fall');
    document.body.dataset.face = state.face; angle = g.angle;
    if (tri()) refreshView(); else { shade = E.shade(g); paintTiles(); buildTabs(); placeChar(true); placeHer(true); applyAngle(); }
    bus.emit('fall');
  }
  // Before the next action: the drawing catches up with the engine (a fall being shown, a new level's book still opening). A turn on its way
  // goes on to where it was going: cut short, the page would lie at an angle nobody chose, without its magnet and without its rest (ice!).
  function catchUp() {
    if (fallT) landed();
    if (opening()) { cancelTween(); angle = g.angle; applyAngle(); bus.emit('settle'); }
  }
  function finishTurn() {   // …at once, for what needs the page at rest: taking the other crease
    catchUp();
    if (tween) { cancelTween(); setAngle(tweenTarget, false); bus.emit('settle'); if (fallT) landed(); }
  }
  // Saved in the middle of a turn (a step taken while the page moves, a hand that stops it): undo does not come back to such a moment, where the
  // page never rested, but to the one before the turn.
  const turning = () => (!!tween && !opening()) || sliding || dragging;
  function save(mid = turning()) { E.pushUndo(g); g.undo[g.undo.length - 1].mid = mid; }

  // ---------- fold angle ----------
  let lastA = 0, lastT = 0;
  function setAngle(a, fromUser = true) {
    a = Math.max(0, Math.min(180, a));
    if (fromUser) cancelTween();
    const now = performance.now(), dt = Math.max(1, now - lastT);
    sound.rustle(Math.abs(a - lastA) / dt * 16);
    lastA = a; lastT = now;
    clearTimeout(setAngle.quiet); setAngle.quiet = setTimeout(() => sound.rustle(0), 90);
    if (fromUser) { if (letGo) return; if (angle !== g.angle && !fallT) angle = g.angle; }
    const was = before(), { ev, no } = E.turn(g, a);
    // ch. 12: the third page will not fold down onto a stone under your feet, nor its paper onto you (vol. 5 ch. 20: nor onto her) — it stops short, with a toast (not a death)
    if (no) {
      if (!setAngle.blocked) {
        setAngle.blocked = true; sound.nope();
        const reason = no.slice(5), text = t(I18N.refusal(flapWhy(no)).key);
        toast(text); bus.emit('blocked', { why: 'flap', reason, text });
      }
    } else if (a < F.FOLD_MIN - 10) setAngle.blocked = false;
    show(ev, was);
    if (fallT && startsOver()) return;   // the letter as it was, until the fall is over
    angle = g.angle;
    if (g.mode === 'fold' && !demo) document.body.classList.remove('coach-fold');
    applyAngle();
  }
  // The book of a new level swings open from where the last one stood: drawn only, the level itself begins flat.
  function drawAngle(a) { angle = a; applyAngle(); }

  // Ice (vol. 4 ch. 13 「冰」, docs/design-ch13.md): the hinge came to REST (the finger let go and the magnet settled, a button
  // landed, the slider was released) — the same beat on every device; the hinge of a folding phone is not an input (design-duo.md).
  // Leaning, the lit page's unshadowed ice melts (under your feet: you fall); laid flat, the water freezes back. Moving melts nothing.
  function rest() {
    if (!state || g.won || demo || angle !== g.angle || (fallT && startsOver())) return;
    const { ev } = E.rest(g), melted = ev.find((x) => x.type === 'melt'), froze = ev.find((x) => x.type === 'froze'), dead = ev.find((x) => x.type === 'die');
    if (melted) { const at = melted.cells; if (!dead || !startsOver()) paintTiles(); sound.slide(); at.forEach(({ c, r }) => flash(cells[r][c])); toast(t('melted.n', { n: at.length })); bus.emit('melt', at); }
    if (froze) { paintTiles(); sound.tick(); toast(t('froze')); bus.emit('freeze', froze.cells); }
    else if (angle === 0 && !E.onFlap(g) && state.thaw && state.grid.some((row) => row.includes('u'))) toast(t('thawed'));   // vol. 4 ch. 16: spring — the water stays
    if (dead) fall(dead.cause);
  }
  bus.on('settle', rest);

  function pulseLinks() {
    for (let r = 0; r < state.h; r++) for (let q = 0; q < N; q++) {
      const L = F.at(state, q, r), R = F.at(state, F.mirror(q), r);
      if (F.isFloor(L) && F.isFloor(R) && !F.isBlock(L) && !F.isBlock(R)) flash(cells[r][q], 'link');
    }
  }

  function flash(el, cls = 'flash') {
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), 900);
  }

  let sliding = false, dragging = false, held = null;   // a hand is on the slider, on the crease; what was saved when it came down
  let lastStamp = [], tweenTarget = 0;
  const opening = () => angle !== g.angle;   // a new level's book, still swinging open
  function tweenTo(target, ms = 650, draw = (a) => setAngle(a, false)) {
    cancelTween();
    if (reduced.matches && !demo) ms = 1;
    tweenTarget = target;
    const from = angle, t0 = performance.now();
    const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const step = (now) => {
      const t = Math.max(0, Math.min(1, (now - t0) / ms));   // a first frame can carry a time before t0: from 90° that went back under it, and a loose stone rolled once more
      tween = null; draw(from + (target - from) * ease(t));
      if (letGo) return;   // a fall laid the letter flat: the turn is over
      if (t < 1) tween = requestAnimationFrame(step); else { tween = null; bus.emit('settle'); autoCrease(); }
    };
    tween = requestAnimationFrame(step);
  }
  function cancelTween() { if (tween) cancelAnimationFrame(tween); tween = null; }
  // ch. 12 (creative review 10/29): once the third page lies folded all the way onto the right page there is nothing left to do
  // on its crease (no walking on a folded flap — tri.walkFolded), so the control goes back to the book's crease by itself, after
  // the magnet has settled (never mid-drag: the finger that folded the flap must not start closing the book). Laid FLAT again it
  // stays on the flap's crease: that view is still a book you can walk (right page | third page).
  function autoCrease() { if (state && tri() && state.face === 2 && angle >= F.FOLD_MIN && !g.won && !demo) switchCrease(); }

  // Gentle magnets at the three postures. The one at 90 is narrow: hints ask for 80° and 70° of page angle (fold 100, 110: pass19, look18), and
  // both must hold after a drag; a bridge stands from fold 60 to 120, so it does not need the magnet.
  function snap() {
    if (angle > 165) tweenTo(180, 260);
    else if (Math.abs(angle - 90) <= 7) tweenTo(90, 260);
    else if (angle < 22) tweenTo(0, 260);
  }

  // ---------- movement ----------
  // The lifted page stands over part of the flat one at a steep lean. The square of the flat page under a click that landed on the lifted one:
  function underneath(e) {
    const on = e.target.closest('.cell'), hit = document.elementsFromPoint(e.clientX, e.clientY).map((x) => x.closest('.cell')).filter((x) => x && x !== on)[0];
    if (!hit) return null;
    for (let r = 0; r < state.h; r++) { const c = cells[r].indexOf(hit); if (c >= 0) return { c, r }; }
    return null;
  }
  // …is it what the player meant? The click found no way on the lifted page, and there is one down there, or nothing up here to mean.
  function covered(u, c, r) {
    if (!u || mode() === 'fold') return false;
    const paper = F.isFloor(F.at(state, u.c, u.r)) || shade.has(u.c + ',' + u.r), empty = c == null || F.at(state, c, r) === '-';
    return paper && (empty || !!E.route(g, u).path);
  }
  function sayCovered(c, r) {
    sound.nope();
    const text = t($('#bigbar').hidden ? 'coveredKeys' : 'covered');
    toast(text); bus.emit('blocked', { c, r, why: 'path', reason: 'covered', text });
  }
  function onTap(c, r, under = null) {
    sound.ensure();
    document.body.classList.remove('coach-tap');
    if (g.won || demo) return;
    stopWalk(); catchUp();
    const { path, no, at: b } = E.route(g, { c, r }), fold = mode() === 'fold';
    if (no) {
      if (covered(under, c, r)) return sayCovered(under.c, under.r);
      sound.nope(); flash(cells[r][c], 'nope');
      const { key, why } = I18N.refusal(no, 'tap', fold);
      const text = t(key, why && { why: t(why), pos: t('pos', { r: b.r + 1, c: (fold ? b.c : mapCol(b.c, b.r)) + 1 }) });
      toast(text);
      bus.emit('blocked', { c, r, why: 'path', reason: no, text });
      return;
    }
    if (!path.length) { bus.emit('arrive', { already: true }); return; }
    save();
    walk(path);
  }

  // One step in a screen direction (D-pad, Shift+arrows). Folded, the pages are stacked, so
  // left/right is measured on the projected column.
  function stepDir(dc, dr) {
    sound.ensure();
    if (g.won || demo) return;
    stopWalk(); catchUp();
    const { n, no } = E.way(g, dc, dr);
    if (no) {
      sound.nope();
      const ch = state.char, text = t(I18N.refusal(no, 'step').key);
      toast(text);
      bus.emit('blocked', { c: (mode() === 'fold' ? F.proj(ch.c) : ch.c) + dc, r: ch.r + dr, why: 'step', reason: no, dc, dr, text });
      return;
    }
    save();
    walk([n]);
  }

  function walk(path) {
    const next = () => {
      if (!path.length) { walkTimer = null; bus.emit('arrive', {}); return; }
      const n = path.shift(), { ev, no } = E.follow(g, [n]);   // one step, and her answer to it
      if (no) { walkTimer = null; bus.emit('arrive', {}); return; }
      if (ev.some((x) => x.type === 'herWait')) { toast(t('herWaits')); bus.emit('herWait', state.her); }
      else if (ev.some((x) => x.type === 'her')) { placeHer(false); bus.emit('herStep', state.her); }
      placeChar(false);
      sound.step();
      bus.emit('step', n);
      if (ev.some((x) => x.type === 'win')) { walkTimer = null; celebrate(); return; }
      walkTimer = setTimeout(next, 190);
    };
    walkTimer = setTimeout(next, 10);
  }
  function stopWalk() { clearTimeout(walkTimer); walkTimer = null; }

  function celebrate() {
    if (demo) return;
    done.add(index); localStorage.setItem('fold.done', JSON.stringify([...done]));
    setTimeout(() => {
      sound.win();
      charEl.classList.add('joy'); if (herEl) herEl.classList.add('joy');
      winTexts();
      setTimeout(() => (ui.sheetWin.hidden = false), 300);
      bus.emit('win', { text: ui.winText.textContent, next: ui.next.textContent });
    }, 180);
  }

  function winTexts() {
    const last = index === LEVELS.length - 1;
    ui.winText.textContent = last ? t('allDone') : t('levelDone', { name: lvText(index).name });
    ui.next.textContent = t(last ? 'first' : 'next');
  }
  function header() {
    const lv = LEVELS[index], main = LEVELS.filter((l) => !l.optional), mainCount = main.length;
    ui.name.textContent = lv.optional
      ? t('darkHead', { n: LEVELS.slice(0, index + 1).filter((l) => l.optional).length, name: lvText(index).name })
      : t('levelHead', { n: main.indexOf(lv) + 1, total: mainCount, name: lvText(index).name });
    ui.line.textContent = lvText(index).line;
  }

  function go(i) { if (demo) endDemo(false); index = (i + LEVELS.length) % LEVELS.length; build(); if (angle) tweenTo(0, 500, drawAngle); }

  // ---------- undo, stepped folding (no precision or timing needed) ----------
  function undo() {
    if (!g.undo.length) return false;
    stopWalk();
    for (let mid = true; mid && g.undo.length;) { mid = g.undo[g.undo.length - 1].mid; E.undo(g); }
    putBack(); bus.emit('undo');
    return true;
  }
  // The engine has gone back: the page shows it, at once.
  function putBack() {
    cancelTween(); clearTimeout(fallT); fallT = null; letGo = false;
    for (const f of [charEl, herEl]) if (f) f.classList.remove('fall');
    angle = g.angle; shade = E.shade(g); tiltHold = tiltOn;
    document.body.dataset.face = state.face;
    ui.sheetWin.hidden = true; charEl.classList.remove('joy'); if (herEl) herEl.classList.remove('joy');
    if (tri()) refreshView(); else { paintTiles(); buildTabs(); placeChar(true); placeHer(true); applyAngle(); }
  }
  function foldTo(a) { const mid = hold(); if (Math.round(a) === Math.round(angle)) return bus.emit('settle'); save(mid); tweenTo(a, 380); }
  // A hand takes the hinge, wherever it is: whatever was still being shown is over. Returns whether it was moving.
  function hold() { sound.ensure(); if (demo) endDemo(true); catchUp(); const mid = turning(); cancelTween(); letGo = false; return mid; }
  function foldBy(dir) {
    const now = tween && !opening() ? tweenTarget : g.angle;
    const a = dir > 0 ? Math.floor(now / STEP + 1e-6) * STEP + STEP : Math.ceil(now / STEP - 1e-6) * STEP - STEP;
    foldTo(Math.max(0, Math.min(180, a)));
  }
  // the 「?」 ladder: the level's hint1 first (if it has one), then its hint. It stays under the title until it is tapped or 「?」 is pressed again
  function hint() {
    const tx = lvText(index);
    if (intro() && !opts.audio) return playDemo();
    if (hintShown === 'hint' && !opts.audio) { closeHint(); layout(); return bus.emit('toast', t('hintClosed')); }   // in sound mode the key says it again
    hintShown = !hintShown && tx.hint1 && hintRung++ === 0 ? 'hint1' : 'hint'; hintAt = index;
    ui.hintText.textContent = tx[hintShown]; ui.hint.hidden = false; ui.hintText.scrollTop = 0;
    layout(); bus.emit('toast', tx[hintShown]);
  }
  function closeHint() {
    if (ui.hint.contains(document.activeElement)) $('#btn-hint').focus();
    hintShown = null; ui.hint.hidden = true;
  }

  // ---------- ch. 12: the second crease ----------
  // The engine says `flap:her`; the words tell the two reasons apart (logic.js flapBlock): she stands on it over a stone, or its paper would lie on her.
  const flapWhy = (no) => (no === 'flap:her' ? { stone: 'flap:herStone', cover: 'flap:herCover' }[F.flapBlock(state, state.her)] : no);
  // 「第三页」: take hold of the other crease. Only one moves at a time — the third page only while the book lies flat, the
  // book only while the third page lies flat or folded all the way onto the right page (logic.js flapIn / flapOut).
  function switchCrease() {
    sound.ensure();
    if (g.won || demo || !tri()) return;
    stopWalk(); finishTurn();
    if (g.won) return;
    const why = E.creaseBlock(g);
    if (why) {
      const { key } = I18N.refusal(flapWhy(why)), text = t(key);
      sound.nope(); toast(text); bus.emit('blocked', { why: 'crease', reason: key, text });
      return;
    }
    save();
    const { ev } = E.crease(g);
    angle = g.angle;
    refreshView();
    toast(t(state.face === 2 ? 'tri.onFlap' : state.face === 3 ? 'tri.onBookFolded' : 'tri.onBookFlat'));
    bus.emit('crease', { face: state.face });
    if (ev.some((x) => x.type === 'win')) celebrate();
  }
  function creaseLabels() {
    for (const b of [ui.crease, ui.bbCrease]) { b.textContent = t('pre.third'); b.setAttribute('aria-label', t('pre.thirdLabel')); }
  }
  ui.crease.onclick = switchCrease; ui.bbCrease.onclick = switchCrease;
  creaseLabels();

  // ---------- onboarding (level 1): a ghost hand plays the level once, ~4 s, any tap skips ----------
  let demo = false, demoTimers = [], swallowClick = false;
  const finger = document.createElement('div');
  finger.className = 'finger'; document.body.appendChild(finger);

  function coachMarks() {
    document.querySelectorAll('.coach').forEach((e) => e.remove());
    const show = intro() && !demo && !done.has(0);
    document.body.classList.toggle('coach-tap', show); document.body.classList.toggle('coach-fold', show);
    if (!intro()) return;
    const goal = cells.flat().find((el) => el.dataset.kind === 'goal');
    goal.insertAdjacentHTML('beforeend', `<b class="tag" data-i18n="goalTag">${t('goalTag')}</b>`);
    cells[1][1].insertAdjacentHTML('beforeend', `<b class="tag coach tap-tip" data-i18n="tapTip">${t('tapTip')}</b>`);
  }
  function centerOf(el) { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }
  function thumbAt(a) {
    const r = ui.slider.getBoundingClientRect();
    return [r.left + 11 + (r.width - 22) * (a / 180), r.top + r.height / 2];
  }
  function moveFinger([x, y], ms) {
    finger.style.transitionDuration = ms + 'ms, ' + ms + 'ms, 200ms, 200ms';
    finger.style.left = x + 'px'; finger.style.top = y + 'px';
  }

  function playDemo() {
    if (index !== 0) go(0);
    endDemo(false);
    build(); drawAngle(0);
    demo = true;
    document.body.classList.remove('coach-tap', 'coach-fold');
    const at = (ms, fn) => demoTimers.push(setTimeout(fn, ms));
    moveFinger(thumbAt(0), 0);
    at(30, () => finger.classList.add('on'));
    at(350, () => { moveFinger(thumbAt(180), 1100); tweenTo(180, 1100); });
    at(1480, () => cells[2][6].classList.add('glow'));
    at(1750, () => moveFinger(centerOf(cells[4][1]), 520));
    at(2320, () => {
      finger.classList.add('tap');
      sound.ensure();
      walk(E.route(g, { c: 1, r: 4 }).path || []);
    });
    at(3450, () => finger.classList.remove('on', 'tap'));
    at(3600, () => { build(); demo = true; tweenTo(0, 600, drawAngle); });
    at(4250, () => endDemo(true));
    window.addEventListener('pointerdown', skipDemo, true);
  }
  function skipDemo(e) { e.stopPropagation(); e.preventDefault(); swallowClick = true; endDemo(true); }
  function endDemo(finished) {
    demoTimers.forEach(clearTimeout); demoTimers = [];
    window.removeEventListener('pointerdown', skipDemo, true);
    finger.classList.remove('on', 'tap');
    if (!demo) return;
    demo = false;
    cancelTween(); stopWalk();
    if (finished) {
      build(); drawAngle(0);
      localStorage.setItem('fold.intro', '1');
      document.body.classList.add('coach-tap', 'coach-fold');
    }
  }
  window.addEventListener('click', (e) => { if (swallowClick) { swallowClick = false; e.stopPropagation(); e.preventDefault(); } }, true);

  // ---------- UI wiring ----------
  function toast(text) {
    bus.emit('toast', text);
    ui.toast.textContent = text; ui.toast.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(() => ui.toast.classList.remove('show'), 4200);
  }
  function hideSheets() { document.querySelectorAll('.sheet').forEach((el) => (el.hidden = true)); }

  // chapter headings in the Levels sheet: first level index of each chapter (tools/check.js CHAPTER_START), its volume
  const CHAPTERS = [...(LEVELS[0].chapter ? [] : [{ at: 0, vol: 1, ch: 1 }, { at: 5, ch: 2 }, { at: 13, ch: 3 }, { at: 19, ch: 4 }, { at: 25, vol: 2, ch: 5 }]),
    { at: LEVELS.findIndex((l) => l.chapter === 6), ch: 6 }, { at: LEVELS.findIndex((l) => l.chapter === 7), ch: 7 }, { at: LEVELS.findIndex((l) => l.chapter === 8), ch: 8 },
    { at: LEVELS.findIndex((l) => l.chapter === 9), vol: 3, ch: 9 }, { at: LEVELS.findIndex((l) => l.chapter === 10), ch: 10 }, { at: LEVELS.findIndex((l) => l.chapter === 11), ch: 11 },
    { at: LEVELS.findIndex((l) => l.chapter === 12), ch: 12 },
    { at: LEVELS.findIndex((l) => l.chapter === 13), vol: 4, ch: 13 }, { at: LEVELS.findIndex((l) => l.chapter === 14), ch: 14 }, { at: LEVELS.findIndex((l) => l.chapter === 15), ch: 15 }, { at: LEVELS.findIndex((l) => l.chapter === 16), ch: 16 },
    { at: LEVELS.findIndex((l) => l.chapter === 17), vol: 5, ch: 17 }, { at: LEVELS.findIndex((l) => l.chapter === 18), ch: 18 }, { at: LEVELS.findIndex((l) => l.chapter === 19), ch: 19 }, { at: LEVELS.findIndex((l) => l.chapter === 20), ch: 20 }];   // vol. 5 ch. 17 「应」 · ch. 18 「渡」 · ch. 19 「封」 · ch. 20 「寄」
  function openLevels() {
    ui.levelGrid.innerHTML = '';
    const head = (cls, text) => { const h = document.createElement('h3'); h.className = cls; h.textContent = text; ui.levelGrid.appendChild(h); };
    const firstDark = LEVELS.findIndex((l) => l.optional);
    LEVELS.forEach((lv, i) => {
      const chap = CHAPTERS.find((x) => x.at === i);
      if (chap && chap.vol) head('lv-vol', t('vol.' + chap.vol));
      if (chap) head('lv-ch', t('chHead.' + chap.ch));
      if (i === firstDark) head('lv-ch', t('chHead.dark'));
      const b = document.createElement('button');
      b.className = 'lv' + (done.has(i) ? ' done' : '') + (i === index ? ' current' : '');
      b.innerHTML = `<span>${lv.optional ? t('darkTag') : i + 1}</span>${lvText(i).name}`;
      b.onclick = () => go(i);
      ui.levelGrid.appendChild(b);
    });
    ui.sheetLevels.hidden = false;
  }

  $('#btn-levels').onclick = openLevels;
  $('#btn-hint').onclick = hint;
  ui.hint.onclick = () => { closeHint(); layout(); };
  $('#btn-reset').onclick = () => go(index);
  ui.next.onclick = () => go(index + 1);
  document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = hideSheets));
  document.querySelectorAll('.sheet').forEach((s) => s.addEventListener('click', (e) => { if (e.target === s && s.id !== 'sheet-win') hideSheets(); }));
  document.querySelectorAll('.presets [data-a]').forEach((b) => (b.onclick = () => { save(hold()); tweenTo(+b.dataset.a); }));
  $('#btn-flip').onclick = flipBook;

  // the hand lets go of the hinge: the magnets, then it rests. After a fall that laid the letter flat there is nothing left to let go of.
  function letDown() { if (letGo) { if (!fallT) applyAngle(); return; } snap(); if (!tween) bus.emit('settle'); }   // a magnet pulling it settles when it gets there
  ui.slider.addEventListener('input', () => { const a = +ui.slider.value; if (!sliding) { save(hold()); held = g.undo[g.undo.length - 1]; sliding = true; } setAngle(a); });
  // `change` ends a drag, but the browser leaves it out when the slider is back at the value it began with (a fall lays the letter flat: 0 again).
  // So lifting the pointer ends it too, and pressing it down always begins a new one.
  const slideEnd = () => { if (sliding) { sliding = false; letDown(); } };
  ui.slider.addEventListener('change', slideEnd);
  ui.slider.addEventListener('pointerup', slideEnd);
  ui.slider.addEventListener('pointerdown', () => { sliding = false; });
  // A call, a swipe from the edge, another app: the finger is gone without a word. That is no letting go (the magnets could shut the book on you):
  // everything is put back as it was when the finger came down, and nothing is left to undo. The app does the same.
  let creaseEnd = null;
  function lost() {
    if (!sliding && !dragging) return;
    if (creaseEnd) creaseEnd(); sliding = false;
    if (g.won) return bus.emit('settle');   // the letter was reached on the way: it stays so
    if (!g.undo.includes(held)) return;
    stopWalk();
    for (let u; u !== held;) { u = g.undo[g.undo.length - 1]; E.undo(g); }
    putBack(); bus.emit('takenBack');
    if (held.mid) bus.emit('settle');   // the finger had stopped a turning page: it lies there now, and rests
  }
  ui.slider.addEventListener('pointercancel', lost);
  window.addEventListener('blur', lost);
  document.addEventListener('visibilitychange', () => { if (document.hidden) lost(); });

  // drag the crease: pull left to close
  ui.grab.addEventListener('pointerdown', (e) => {
    const mid = hold();
    ui.grab.setPointerCapture(e.pointerId);
    save(mid); held = g.undo[g.undo.length - 1]; dragging = true;
    const x0 = e.clientX, a0 = angle, pageW = ui.left.offsetWidth;
    const move = (ev) => setAngle(a0 + ((x0 - ev.clientX) / pageW) * 180);
    const off = () => { ui.grab.removeEventListener('pointermove', move); ui.grab.removeEventListener('pointerup', up); ui.grab.removeEventListener('pointercancel', lost); dragging = false; creaseEnd = null; };
    const up = () => { off(); letDown(); };
    creaseEnd = off;
    ui.grab.addEventListener('pointermove', move);
    ui.grab.addEventListener('pointerup', up);
    ui.grab.addEventListener('pointercancel', lost);
  });

  // letter shortcuts (F / Shift+F / H / R / U …) live in a11y.js
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideSheets(); });

  // phones: tilt left/right as a stand-in for the hinge sensor
  let tiltOn = false, tiltA = 0, tiltHold = false;   // tiltHold: an undo, a level begun or a fall has laid the page elsewhere; the phone takes hold of it again when it comes past there
  function onTilt(e) {
    if (e.gamma == null) return;
    const target = Math.min(1, Math.abs(e.gamma) / 70) * 180;
    const was = tiltA;
    tiltA += (target - tiltA) * 0.25;
    if (letGo && fallT) return;
    if (tiltHold) { if (Math.abs(tiltA - g.angle) > 8 && (was - g.angle) * (tiltA - g.angle) > 0) return; tiltHold = letGo = false; }
    setAngle(tiltA);
  }
  if ('DeviceOrientationEvent' in window && matchMedia('(pointer: coarse)').matches) {
    ui.tilt.hidden = false;
    ui.tilt.onclick = async () => {
      sound.ensure();
      if (!tiltOn && typeof DeviceOrientationEvent.requestPermission === 'function') {
        try { if ((await DeviceOrientationEvent.requestPermission()) !== 'granted') return toast(t('tiltDenied')); }
        catch { return toast(t('tiltDenied')); }
      }
      tiltOn = !tiltOn;
      ui.tilt.classList.toggle('on', tiltOn);
      ui.tilt.textContent = t(tiltOn ? 'tiltOn' : 'tilt');
      if (tiltOn) { hold(); tiltHold = false; tiltA = angle; window.addEventListener('deviceorientation', onTilt); toast(t('tiltHow')); }
      else window.removeEventListener('deviceorientation', onTilt);
    };
  }

  window.FoldGame = {
    bus, opts, sound, STEP, reduced,
    get state() { return state; }, get angle() { return angle; }, get mode() { return g.mode; },
    get index() { return index; }, get won() { return g.won; }, get shade() { return shade; }, get demo() { return demo; },
    get lastStamp() { return lastStamp; }, get tabs() { return tabs; },
    cells: () => cells, levels: LEVELS,
    tap: onTap, step: stepDir, foldBy, foldTo, flip: flipBook, crease: switchCrease, mapCol, undo, hint, go, layout, endDemo, toast,
    reset: () => go(index), canUndo: () => g.undo.length > 0,
  };

  // ---------- language: switch in place, keep the level, the angle and the moves ----------
  document.querySelectorAll('[data-lang]').forEach((b) => (b.onclick = () => window.I18N.setLang(b.dataset.lang)));
  window.I18N.onChange(() => {
    header(); applyAngle(); creaseLabels();
    if (hintShown) ui.hintText.textContent = lvText(index)[hintShown] || lvText(index).hint;
    if (!ui.sheetWin.hidden || g.won) winTexts();
    if (!ui.sheetLevels.hidden) { const f = ui.levelGrid.contains(document.activeElement); openLevels(); if (f) ui.levelGrid.querySelector('.current')?.focus(); }
    ui.tilt.textContent = t(tiltOn ? 'tiltOn' : 'tilt');
    requestAnimationFrame(layout);
  });
  window.I18N.applyStatic();

  window.addEventListener('resize', layout);
  build();
  // the ghost-hand demo is a visual lesson: skip it for audio mode and reduced motion
  if (intro() && !localStorage.getItem('fold.intro') && !opts.audio && !reduced.matches) setTimeout(() => { if (!opts.audio) playDemo(); }, 500);
})();
