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
  // Progress: the ids of the levels solved. It used to be their numbers: those are read once, in the order of this page, and written back as ids,
  // so that a level put in between later moves nothing. An id this page does not have is kept.
  const done = new Set(JSON.parse(localStorage.getItem('fold.done') || '[]').map((x) => (typeof x === 'number' ? LEVELS[x]?.id : x)).filter(Boolean));
  const keepDone = () => localStorage.setItem('fold.done', JSON.stringify([...done]));
  if (done.size) keepDone();
  // What a level is called by number, in the title, the list and aloud: hidden letters count among themselves.
  const numberOf = (i) => ({ dark: !!LEVELS[i].optional, n: LEVELS.slice(0, i + 1).filter((l) => !l.optional === !LEVELS[i].optional).length });

  // g: the game (tools/engine.js); state = g.s, its board. `angle` is the hinge as DRAWN: g.angle, except while a new level's book still
  // swings open and for the moment a fall is shown on a trifold (the engine has already laid it flat).
  let index = 0, g, state, angle = 0;
  const mode = () => g.mode;
  const intro = () => LEVELS[index].id === 'bridge';   // the first level of the whole game: the one with the ghost hand. The page also runs with volume five alone (tools/build-vol5.js), so what belongs to a level goes by the level, not by its number
  let cells = [], els = [], charEl, herEl = null, tabs = [], walkTimer = null, tween = null;   // vol. 5 ch. 17: herEl — she walks (state.her)
  // vol. 3 ch. 12 「三折」 (docs/design-ch12.md §1): a trifold's third page hangs off the right page's outer edge on a crease of
  // its own. It is drawn as a child of the right page (so flat, it lifts with it: one rigid leaf) and swings on its own
  // left edge while the book lies flat. `angle` is always the hinge IN VIEW: the book's, or (face 2) the third page's —
  // logic.js reads face 2 as an ordinary book right | third, so every rule below applies unchanged.
  const tri = () => !!state && F.trifold(state);
  ui.third = document.createElement('div'); ui.third.className = 'page third'; ui.third.id = 'page-third'; ui.third.hidden = true;
  ui.third.innerHTML = '<div class="light"></div>'; ui.right.appendChild(ui.third);
  ui.book.addEventListener('click', (e) => { if (!e.target.closest('.cell') && e.target !== ui.grab && state && !g.won && !demo) { const u = underneath(e); if (covered(u)) { if (relay() && (dawnSteps || E.route(g, u).path)) onTap(u.c, u.r); else sayCovered(u.c, u.r); } } });   // on its margin, over a square of the flat page
  ui.crease = document.createElement('button'); ui.crease.id = 'btn-crease'; ui.crease.className = 'crease'; ui.crease.hidden = true;
  ui.crease.setAttribute('aria-keyshortcuts', 'P'); ui.crease.setAttribute('aria-pressed', 'false');
  $('#btn-flip').after(ui.crease);
  ui.bbCrease = document.createElement('button'); ui.bbCrease.id = 'bb-crease'; ui.bbCrease.hidden = true; ui.bbCrease.setAttribute('aria-keyshortcuts', 'P');
  $('#bb-flip').after(ui.bbCrease);
  // the map column (0–11) behind a visible column — what the trifold's texts and hints count in
  const mapCol = (c, r) => (!tri() ? c : c < 0 ? c + N : F.colOf(state, c, r));
  // vol. 6 「过年」 (docs/design-vol6.md): one sheet walked twice. trail = the red line of the pass being walked, strokes in page cells
  // ({ page, pts }); nightTrail = his, kept faint through the morning. dawnSteps: what is left of the day breaking (finishDawn runs it out).
  let trail = [], nightTrail = [], dawnSteps = null, tiltHold = false;
  const relay = () => !!state && !!state.relay;
  // the words of the level, of the pass being walked
  const texts = () => { const tx = lvText(index); return relay() && state.phase && tx.day ? tx.day : tx; };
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
      leave() { tone(196, 1.2, 0.06); }, air() { burst(6200, 0.6, 1.1, 0.03); }, morning() { tone(523.3, 1.3, 0.045); tone(784, 1.6, 0.04, 0.4); },   // vol. 6: he goes out · the light comes in · she is there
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
  };

  // vol. 6 「羊」: one sheet folded along the back and stood up like a small tent — an outline, a bent horn, one fold
  SVG.y = '<svg viewBox="0 0 40 40"><ellipse class="ground" cx="18.5" cy="34" rx="14.5" ry="2.6"/><path class="hide" d="M6.5 34L8.5 17.5 5.5 13.5 11 16.5 23.5 16 28.5 9 36 14.5 34 17.5 29.5 18.5 29.5 34H26L22.5 25H14L10 34z"/><path class="fold" d="M8.5 17.5L18 16.7V25H14L10 34H6.5z"/><path class="hide" d="M28.5 9C26.5 2.5 18.5 1.5 13.5 7C18.5 6 22.5 7.5 24.7 13.8z"/><path class="hair" d="M8.5 17.5L29.5 18.5"/></svg>';

  // vol. 6: the two ends of the walk — home (a roof and two walls, lit from inside at night) and the door (one small square of red paper, nothing written on it)
  const RELAY_SVG = {
    S: '<svg viewBox="0 0 40 40"><path class="pane" d="M6.5 15.5L20 4l13.5 11.5V36h-27z"/><path d="M3 18.5L20 4l17 14.5M6.5 15.8V36h27V15.8" fill="none" stroke="#6b5a48" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    G: '<svg viewBox="0 0 40 40"><path d="M10 34V7h20v27" fill="none" stroke="#6b5a48" stroke-width="1.8" stroke-linejoin="round"/><path d="M6 34h28" stroke="#6b5a48" stroke-width="1.8" stroke-linecap="round"/><rect class="redpaper" x="15.5" y="12" width="9" height="9" fill="#b5443a"/></svg>',
  };

  function build() {
    hintRung = 0; if (hintAt !== index) closeHint();   // a level started over keeps its hint open
    const lv = LEVELS[index];
    if (lv.id !== 'draft') localStorage.setItem('fold.last', lv.id);   // the page comes back to it
    clearTimeout(fallT); fallT = null; letGo = false; lag = false; sliding = false; tiltHold = true; cancelTween(); dropDawn();
    g = E.create(lv); state = g.s; trail = []; nightTrail = [];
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
    for (const page of [ui.left, ui.right, ui.third]) page.querySelectorAll('.cell, .char, .tab, .shadow, .trail').forEach((e) => e.remove());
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
    daylight(true);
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
  const KIND = { '-': 'empty', '.': 'floor', S: 'floor', G: 'goal', x: 'stone', r: 'loose', k: 'key', D: 'door', o: 'open', i: 'ink', I: 'wet', p: 'pop', g: 'glue', A: 'gate', h: 'crane', '~': 'ice', u: 'water', m: 'mirror', s: 'wax', w: 'sealed', y: 'goat' };   // vol. 4: ice (floor while frozen), water (a gap), mirror (ch. 15: a stone that bends a shadow down its column). vol. 5 ch. 19: wax (paper until the first press), sealed wax (one square with its mate across the crease)
  function paintEl(el, t) {
    const kind = relay() && t === 'S' ? 'home' : KIND[t];
    if (el.dataset.kind === kind) return;
    el.dataset.kind = kind;
    el.innerHTML = kind === 'empty' ? '' : `<div class="tile">${relay() && RELAY_SVG[t] || SVG[t === 'S' ? '' : t === 'I' ? 'i' : t === 'A' ? 'o' : t === 'r' ? 'x' : t] || ''}</div>`;
  }
  function paintTiles() {
    if (tri()) {
      // face 2: the left page lies flat aside, out of reach — drawn as it is; face 3: the right leaf has two layers, and a
      // square showing the right page through a hole of the third page is marked (.through)
      if (state.face === 2) for (let r = 0; r < state.h; r++) for (let m = 0; m < N; m++) paintEl(els[r][m], state.grid[r][m]);
      if (state.face === 3) cells.forEach((row, r) => row.forEach((el, c) => el.classList.toggle('through', c >= N && F.colOf(state, c, r) < 2 * N && F.at(state, c, r) !== '-')));
    }
    cells.forEach((row, r) => row.forEach((el, c) => {
      const t = F.at(state, c, r);
      paintEl(el, t);
    }));
    if (relay()) cells.forEach((row, r) => row.forEach((el, c) => el.classList.toggle('over-stone', c >= N && 'xrm'.includes(F.at(state, F.mirror(c), r)))));   // shut, the sheet over a stone shows that nobody can be there
    if (relay()) {   // where last night moved a stone, a crane or a goat, the place it stood keeps a faint red ring all morning: it belongs to the red line
      const was = state.phase === 1 && state.morning ? state.morning.grid : null, kin = (t) => (t === 'r' ? 'x' : t);
      const stuck = state.init.join('').split('h').length > state.grid.flat().join('').split('h').length;   // a crane is missing: it lies on the glue it came down on
      cells.forEach((row, r) => row.forEach((el, c) => { const t0 = state.init[r][c]; el.classList.toggle('was-here', !!was && 'xrhy'.includes(t0) && kin(was[r][c]) !== kin(t0)); el.classList.toggle('was-round', t0 === 'r'); el.classList.toggle('flat-crane', stuck && t0 === 'g' && F.at(state, c, r) === '.'); }));
    }
    if (relay()) cells.forEach((row, r) => row.forEach((el, c) => el.classList.toggle('sunk', state.init[r][c] === '-' && F.at(state, c, r) === '.')));   // vol. 6: the stone that filled this gap still shows, a ring in the paper
    cells.forEach((row, r) => row.forEach((el, c) => el.classList.toggle('sealed-mate', c < 2 * N && F.at(state, c, r) !== 'w' && F.sealedAt(state, c, r))));   // vol. 5 ch. 19: the square the wax is stuck to carries the other half of the bridge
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
  function placeChar(instant, at = state.char) {
    const { c, r } = at, { page, x } = spotOf(c);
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
  // How much of the night's own view there is at hinge angle a (0–1). vol. 6: at night the shadows fall on the page that
  // is lifted, and by day the way to the door is on it: while it leans the book turns further and you look onto that page (it would stand edge-on to
  // you at 60°). Below 38° (page angle) you see it through the paper. Night and morning alike, so that at dawn nothing moves but the light.
  const narrow = matchMedia('(max-width: 700px)');   // a phone has room above the book: there it does not step back from the title
  function night(a) {
    const near = relay() && a <= 142.5;
    if (relay() && near !== night.near) {   // the camera changes sides by itself: from facing the lifted page to looking through it
      if (night.near != null) { ui.book.classList.add('swing'); clearTimeout(night.t); night.t = setTimeout(() => ui.book.classList.remove('swing'), 320); }
      night.near = near;
    }
    if (!near || a <= 90) return 0;
    const x = Math.min(1, (a - 90) / 14);
    return x * x * (3 - 2 * x);
  }
  function applyAngle() {
    const mode = F.modeOf(angle);   // of the hinge as drawn
    const a = angle, rad = (a * Math.PI) / 180;
    // ch. 12: in the flap's view (face 2) the book lies flat and the third page turns on its own crease
    const flap = tri() && state.face === 2, lifted = flap ? ui.third : ui.right, still = flap ? ui.right : ui.third;
    lifted.style.transform = `rotateY(${-a}deg) translateZ(${-(a / 180) * 2}px)`;
    still.style.transform = '';
    // the camera orbits a little mid-fold so the standing page faces you, and recentres when closed
    const pw = ui.left.offsetWidth, shift = (pw / 2) * (1 - Math.cos(rad)) / 2 + (tri() && state.face !== 3 ? -pw / 2 : 0);   // ch. 12: three pages wide, centred
    const by = 24 * Math.sin(rad), more = night(a), T = by + (Math.min(62, Math.max(24, a - 72)) - by) * more;   // vol. 6: turned further, and kept in the middle
    const mid = (Math.cos((T * Math.PI) / 180) - Math.max(0, Math.cos(((a - T) * Math.PI) / 180))) * pw / 2;
    ui.book.style.transform = `rotateX(16deg) translateX(${shift + (mid - shift) * more}px) translateZ(${(narrow.matches ? 0 : -0.45 * pw * more * Math.max(0, Math.sin((T * Math.PI) / 180))).toFixed(1)}px) rotateY(${T}deg)`;
    // tracing paper: the closing page's paper turns see-through, its tiles stay solid
    const veil = relay() && a > 142.5 ? 0.4 : a < 110 ? 1 : 1 - 0.62 * Math.min(1, (a - 110) / 70);
    lifted.style.backgroundColor = relay() ? '' : `rgba(247, 244, 238, ${veil.toFixed(3)})`; still.style.backgroundColor = '';
    lifted.style.setProperty('--veil', veil.toFixed(3));   // vol. 6: night and morning paint the paper in style.css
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
    if (glassy.on && (a <= 142.5 || mode === 'fold')) { cells.forEach((row) => row.forEach((el) => el.classList.remove('glass'))); glassy.on = false; }
    ui.book.dataset.mode = mode;
    ui.slider.value = Math.round(a);
    ui.angleNum.textContent = pageAngle() + '°';
    ui.modeWord.textContent = t('mode.' + (mode !== 'fold' && a >= F.SHADE_MIN ? 'lean' : mode));
    ui.slider.setAttribute('aria-valuetext', `${ui.modeWord.textContent} ${pageAngle()}°`);
    bus.emit('angle');
  }

  // vol. 6: below 38° the lifted page lies over the left one. The squares of it that hide the figure, or a shadow on the left page, turn to glass.
  function glassy() {
    if (!relay()) return;
    clearTimeout(glassy.t); glassy.on = true;
    const low = g.mode !== 'fold' && angle > 142.5, hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > a.width * 0.2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > a.height * 0.2;
    const see = low ? [...(F.isRight(state.char.c) ? [] : [charEl]), ...ui.left.querySelectorAll('.shadow')].map((el) => el.getBoundingClientRect()) : [];
    cells.forEach((row) => row.forEach((el, c) => c >= N && el.classList.toggle('glass', see.length > 0 && see.some((b) => hit(b, el.getBoundingClientRect())))));
  }
  ui.book.addEventListener('transitionend', (e) => { if (e.target === ui.book) glassy(); });   // the camera has come round
  bus.on('arrive', glassy); bus.on('dawn', glassy); bus.on('undo', () => setTimeout(glassy, 480)); bus.on('passAgain', () => setTimeout(glassy, 480));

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
      el.dataset.src = src; el.classList.toggle('on-water', relay() && !F.isFloor(F.at(state, q, r)));
    }
  }

  // What the engine did, shown and said. `was`: where you, she, the posture and the shadows were before it.
  const before = () => ({ char: state.char, her: state.her, mode: g.mode, shade });
  const same = (a, b) => (!a && !b) || (a && b && a.c === b.c && a.r === b.r);
  const stampsOf = (ev) => ev.filter((x) => x.cells && !['roll', 'climb', 'climbHeld', 'met', 'melt', 'froze'].includes(x.type));   // what a press did to the pages
  function show(ev, was) {
    const has = (type) => ev.some((x) => x.type === type), dead = ev.find((x) => x.type === 'die');
    const rolls = ev.filter((x) => ['roll', 'climb', 'climbHeld', 'met'].includes(x.type)), events = stampsOf(ev), dawned = has('dawn');
    if (relay() && !dead) { let at = was.char; for (const x of ev) if (['slide', 'step', 'carry'].includes(x.type)) { ink(at, x.to, x.type === 'carry', was.mode); at = x.to; } if (dawned) return breakDay(ev, at); }
    if (!(dead && relay())) shade = E.shade(g);
    if (dead && (tri() || relay())) return fall(dead.cause);   // the level has started again, laid out flat: shown once the fall is over
    // Loose stones (vol. 3 ch. 9): the page passed upright and they rolled. Say what moved.
    if (rolls.length) {
      paintTiles(); sound.slide();
      rolls.forEach((e) => { const to = e.cells[e.cells.length - 1]; flash(cells[to.r][to.c]); });
      const last = rolls[rolls.length - 1];
      if (relay()) { toast(passWords(rolls)); shove(rolls); }
      else toast(t(last.sank ? 'rolledSank' : last.slid ? 'rolledSlid' : last.filled ? 'rolledIn' : 'rolled', { col: t('col', { c: last.map[1].c + 1 }) }));   // vol. 4 ch. 14: on ice it slid, or sank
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
      const held = events.find((e) => e.held), empty = relay() && !has('carry') && events.find((e) => e.type === 'crane' && e.to);
      if (held) toast(t(!relay() ? 'craneStuck' : state.phase ? 'relay.craneHeld' : 'relay.craneHeldHe'));   // it does not come down where somebody stands
      else if (empty) toast(t(F.isRight(empty.to.c) ? 'relay.craneAway' : 'relay.craneEmpty'));   // vol. 6: the most important press of the volume has its own words
      if (relay() && (held || empty)) flyOver(held || empty);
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
  // a moment before the figures stand at home. A trifold starts again laid out flat, and the hand on the crease lets go of it.
  let fallT = null, letGo = false;
  function fall(cause, turned = false) {
    stopWalk();
    const her = cause.startsWith('her'), el = her ? herEl : charEl, flat = tri() || relay();
    const text = t(turned && cause === 'stone' ? 'crushedFlip' : I18N.DEATHS[cause]);
    if (flat) { cancelTween(); letGo = tiltHold = true; }
    sound.fall();
    el.classList.remove('fall'); void el.offsetWidth; el.classList.add('fall');
    toast(text);
    bus.emit('crush', { cause, her, text });
    clearTimeout(fallT);
    fallT = setTimeout(landed, relay() ? 420 : 260);
    if (relay()) landed.words = text;
  }
  function landed() {
    clearTimeout(fallT); fallT = null;
    for (const f of [charEl, herEl]) if (f) f.classList.remove('fall');
    document.body.dataset.face = state.face; angle = g.angle;
    if (relay()) { freshPass(); bus.emit('fall'); bus.emit('passAgain', { text: landed.words }); return; }   // vol. 6: the pass you are in starts again — the evening's sheet, or the morning's as he left it
    if (tri()) refreshView(); else { shade = E.shade(g); paintTiles(); buildTabs(); placeChar(true); placeHer(true); applyAngle(); }
    bus.emit('fall');
  }
  // Before the next action: the drawing catches up with the engine (a fall being shown, a new level's book still opening). A turn on its way
  // goes on to where it was going: cut short, the page would lie at an angle nobody chose, without its magnet and without its rest (ice!).
  function catchUp() {
    if (fallT) landed();
    if (dawnSteps) finishDawn();
    rested(); if (fallT) landed();
    if (opening()) { cancelTween(); angle = g.angle; applyAngle(); bus.emit('settle'); }
  }
  function finishTurn() {   // …at once, for what needs the page at rest: taking the other crease
    catchUp();
    if (tween) { cancelTween(); setAngle(tweenTarget, false); bus.emit('settle'); if (fallT) landed(); }
  }
  // Saved in the middle of a turn (a step taken while the page moves, a hand that stops it): undo does not come back to such a moment, where the
  // page never rested, but to the one before the turn.
  const turning = () => (!!tween && !opening()) || sliding || dragging;
  function save(mid = turning()) {
    if (relay()) ui.toast.classList.remove('show');   // vol. 6: words about the last action do not outlive it
    laidBack = false; E.pushUndo(g); if (relay()) Object.assign(g.undo[g.undo.length - 1], { trail: copyTrail(trail), nightTrail });
    g.undo[g.undo.length - 1].mid = mid;
  }

  // ---------- fold angle ----------
  let lastA = 0, lastT = 0;
  let lag = false, laidBack = false, heading = 1;   // lag: vol. 6 — the page is drawn between two 5° marks, the engine stands at the last one
  // The hinge rests between two marks (or an action comes while it moves): the engine judges that angle too, once.
  function rested() { if (!lag) return; lag = false; if (dawnSteps || fallT) return; const was = before(), { ev } = E.turn(g, angle); show(ev, was); if (!fallT && !dawnSteps) { angle = g.angle; applyAngle(); } }
  function setAngle(a, fromUser = true) {
    a = Math.max(0, Math.min(180, a));
    if (fromUser) {
      cancelTween();
      if (letGo || dawnHeld()) { ui.slider.value = Math.round(angle); return; }
      if (angle !== g.angle && !fallT && !lag) angle = g.angle;
      // A hand cannot stand still at 90°: every tremble across it would roll the stones (and climb the goats) once more. So a page that is
      // upright stays so until the hand has gone clearly back: 1.5°, and in vol. 6, where a book left standing is the answer, 10° — it catches there.
      if (angle >= F.STAND && a < F.STAND && a > F.STAND - (relay() ? 10 : 1.5)) a = F.STAND;
      if (a < F.STAND && angle >= F.STAND) laidBack = true; else if (a >= F.STAND) laidBack = false;
    }
    const now = performance.now(), dt = Math.max(1, now - lastT);
    sound.rustle(Math.abs(a - lastA) / dt * 16);
    lastA = a; lastT = now;
    clearTimeout(setAngle.quiet); setAngle.quiet = setTimeout(() => sound.rustle(0), 90);
    if (a !== angle) heading = Math.sign(a - angle);
    // vol. 6: judged at the 5° marks, as the solver judges — what happens on the way happens at the same angle; between them the page is only drawn
    if (relay() && !demo) {
      const marks = [], up = a > g.angle;
      for (let m = (up ? Math.floor(g.angle / 5 + 1e-9) + 1 : Math.ceil(g.angle / 5 - 1e-9) - 1) * 5; up ? m <= a : m >= a; m += up ? 5 : -5) marks.push(m);
      for (const m of marks) { const was = before(), { ev } = E.turn(g, m); show(ev, was); if (fallT || dawnSteps) return; }
      angle = a; lag = angle !== g.angle;
      applyAngle();
      return;
    }
    const was = before(), { ev, no } = E.turn(g, a);
    // ch. 12: the third page will not fold down onto a stone under your feet, nor its paper onto you (vol. 5 ch. 20: nor onto her) — it stops short, with a toast (not a death)
    if (no) {
      if (!setAngle.blocked) {
        setAngle.blocked = true; sound.nope();
        const reason = no.slice(5), text = t(I18N.refusal(no).key);
        toast(text); bus.emit('blocked', { why: 'flap', reason, text });
      }
    } else if (a < F.FOLD_MIN - 10) setAngle.blocked = false;
    show(ev, was);
    if (fallT && tri()) return;   // the letter as it was, until the fall is over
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
    rested();
    if (!state || g.won || demo || angle !== g.angle || dawnSteps || (fallT && (tri() || relay()))) return;
    const { ev } = E.rest(g), melted = ev.find((x) => x.type === 'melt'), froze = ev.find((x) => x.type === 'froze'), dead = ev.find((x) => x.type === 'die');
    if (melted) { const at = melted.cells; if (!dead || !tri()) paintTiles(); sound.slide(); at.forEach(({ c, r }) => flash(cells[r][c])); toast(t('melted.n', { n: at.length })); bus.emit('melt', at); }
    if (froze) { paintTiles(); sound.tick(); toast(t('froze')); bus.emit('freeze', froze.cells); }
    else if (angle === 0 && !E.onFlap(g) && state.thaw && state.grid.some((row) => row.includes('u'))) toast(t('thawed'));   // vol. 4 ch. 16: spring — the water stays
    if (dead) fall(dead.cause);
  }
  bus.on('settle', rest); bus.on('settle', glassy);

  // vol. 6: one pass of the page, in one line — what filled the river, what rolled and climbed, who held whom
  function passWords(events) {
    const col = (e) => t('col', { c: e.cells[1].c + 1 }), of = (k) => events.filter((e) => e.type === k), out = [];
    for (const e of of('roll')) if (e.filled) out.push(t('relay.filled', { pos: t('pos', { r: e.cells[1].r + 1, c: e.cells[1].c + 1 }) }));
    const r = of('roll').filter((e) => !e.filled), y = of('climb');
    if (r.length && y.length) out.push(t('relay.both', { a: col(r[r.length - 1]), b: col(y[y.length - 1]) }));
    else if (r.length) out.push(t('rolled', { col: col(r[r.length - 1]) }));
    else if (y.length) out.push(t('climbed', { col: col(y[y.length - 1]) }));
    if (of('climbHeld').length) out.push(t('climbHeld'));
    if (of('met').length) out.push(t('relay.met'));
    if (window.I18N.lang === 'en') out.forEach((x, i) => { if (i) out[i] = x[0].toUpperCase() + x.slice(1); });
    return out.map((x) => (out.length > 1 && !/[。.]$/.test(x) ? x + ('zh ja'.includes(window.I18N.lang) ? '。' : '.') : x)).join('zh ja'.includes(window.I18N.lang) ? '' : ' ');
  }
  function shove(events) {   // held: the goat tries the step and the stone stirs
    for (const e of events) if (e.type === 'met' || e.type === 'climbHeld') { const [y, s] = e.cells; flash(cells[y.r][y.c], 'tries'); if (s) flash(cells[s.r][s.c], 'stirs'); }
  }

  // vol. 6: a crane that flies with nobody on it. Shut, both its squares lie on one stack, so it is shown over the table: from (or to) the place its
  // square on the right page has when the book lies open, across the crease. Held, it comes as far as the figure and turns back.
  function flyOver(e) {
    if (reduced.matches) return;
    const [{ c, r }] = e.cells, q = F.proj(c), box = cells[r][q].getBoundingClientRect(), fold = ui.left.getBoundingClientRect().right, x = box.x + box.width / 2, y = box.y + box.height / 2, far = 2 * fold - x;
    const el = document.createElement('div'); el.className = 'flying'; el.innerHTML = SVG.h; el.style.width = el.style.height = box.width + 'px'; document.body.appendChild(el);
    const at = (px, up, s, o = 1) => ({ transform: `translate(${px - box.width / 2}px, ${y - box.height / 2 - up * box.height}px) scale(${s})`, opacity: o });
    const home = F.isRight(c) ? far : x, there = F.isRight(c) ? x : far, mid = (home + there) / 2;
    const path = e.held ? [at(home, 0, 1), at(mid, 0.9, 1.25), at((mid + there) / 2, 0.8, 1.25), at(mid, 0.9, 1.2), at(home, 0, 1), at(home, 0, 1, 0)] : [at(home, 0, 1, 0.4), at(mid, 1, 1.3), at(there, 0, 1), at(there, 0, 1, 0)];
    el.animate(path, { duration: e.held ? 1300 : 1000, easing: 'ease-in-out' }).onfinish = () => el.remove();
  }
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

  let sliding = false, dragging = false;   // a hand is on the slider, on the crease
  let lastStamp = [], tweenTarget = 0;
  const opening = () => angle !== g.angle && !lag && !dawnSteps && !fallT;   // a new level's book, still swinging open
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
    else if (Math.abs(angle - 90) <= (relay() ? 10 : 7) && !(relay() && laidBack && angle < 90)) tweenTo(90, 260);   // laid back past upright by this drag: the magnet does not pull it through again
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
    if (g.won || demo || dawnHeld()) return;
    if (dawnSteps) return finishDawn();   // a tap while the day breaks: get on with it
    stopWalk(); catchUp(); if (dawnSteps) return;
    const { path, no, at: b } = E.route(g, { c, r }), fold = mode() === 'fold';
    if (no) {
      if (covered(under, c, r)) return relay() && E.route(g, under).path ? onTap(under.c, under.r) : sayCovered(under.c, under.r);   // vol. 6: a morning may begin under the leaning page — the tap reaches through it
      sound.nope(); flash(cells[r][c], 'nope');
      const { key, why } = I18N.refusal(no, 'tap', fold);
      const stack = relay() && fold && b && t('relay.stack', { r: b.r + 1, c: b.c + 1 });
      const text = stack ? (no === 'goat' ? t('relay.flatGoat', { pos: stack }) : t(key, why && { why: t(why), pos: stack })) : t(key, why && { why: t(why), pos: t('pos', { r: b.r + 1, c: (fold ? b.c : mapCol(b.c, b.r)) + 1 }) });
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
    if (g.won || demo || dawnHeld()) return;
    if (dawnSteps) return finishDawn();
    stopWalk(); catchUp(); if (dawnSteps) return;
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
      const from = state.char, n = path.shift(), { ev, no } = E.follow(g, [n]);   // one step, and her answer to it
      if (no) { walkTimer = null; bus.emit('arrive', {}); return; }
      if (ev.some((x) => x.type === 'herWait')) { toast(t('herWaits')); bus.emit('herWait', state.her); }
      else if (ev.some((x) => x.type === 'her')) { placeHer(false); bus.emit('herStep', state.her); }
      if (relay() && !no) ink(from, n, false, g.mode);
      if (ev.some((x) => x.type === 'dawn')) { walkTimer = null; sound.step(); breakDay(ev, n); return; }   // vol. 6: he is at the door — the night ends on this step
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
    if (LEVELS[index].id !== 'draft') { done.add(LEVELS[index].id); keepDone(); }
    setTimeout(() => {
      if (!g.won) return;   // undone, or begun again, in the meantime
      sound.win();
      charEl.classList.add('joy'); if (herEl) herEl.classList.add('joy');
      winTexts();
      setTimeout(() => { if (g.won) ui.sheetWin.hidden = false; }, 300);
      bus.emit('win', { text: ui.winText.textContent, next: ui.next.textContent });
    }, 180);
  }

  function winTexts() {
    const last = index === LEVELS.length - 1;
    ui.winText.textContent = last ? t(relay() ? 'relay.allDone' : 'allDone') : t('levelDone', { name: lvText(index).name });
    ui.next.textContent = t(last ? 'first' : 'next');
  }
  function header() {
    const { dark, n } = numberOf(index);
    ui.name.textContent = t(dark ? 'darkHead' : 'levelHead', { n, total: LEVELS.filter((l) => !l.optional).length, name: lvText(index).name });
    ui.line.textContent = relay() ? t(state.phase ? 'relay.day' : 'relay.night') + ' · ' + (texts().line || lvText(index).line) : lvText(index).line;
  }

  function go(i) { if (demo) endDemo(false); index = (i + LEVELS.length) % LEVELS.length; build(); if (angle) tweenTo(0, 500, drawAngle); }

  // ---------- undo, stepped folding (no precision or timing needed) ----------
  function undo() {
    if (dawnHeld()) return true;
    if (dawnSteps) finishDawn();
    if (!g.undo.length) return false;
    lag = false; laidBack = false; if (relay()) { ui.toast.classList.remove('show'); settling(); }
    stopWalk(); cancelTween(); clearTimeout(fallT); fallT = null; letGo = false;
    for (const f of [charEl, herEl]) if (f) f.classList.remove('fall');
    for (let mid = true; mid && g.undo.length;) { const u = g.undo[g.undo.length - 1]; mid = u.mid; if (u.trail) { trail = u.trail; nightTrail = u.nightTrail; } E.undo(g); }
    tiltHold = true; if (relay()) { daylight(); header(); freshHint(); }   // vol. 6: back through the dawn, into the night
    angle = g.angle; shade = E.shade(g);
    document.body.dataset.face = state.face;
    ui.sheetWin.hidden = true; charEl.classList.remove('joy'); if (herEl) herEl.classList.remove('joy');
    if (tri()) refreshView(); else { paintTiles(); buildTabs(); placeChar(true); placeHer(true); applyAngle(); }
    bus.emit('undo');
    return true;
  }
  function foldTo(a) { if (dawnHeld()) return; const mid = hold(); if (dawnSteps) return; if (Math.round(a) === Math.round(angle)) return bus.emit('settle'); save(mid); tweenTo(a, 380); }
  // A hand takes the hinge, wherever it is: whatever was still being shown is over. Returns whether it was moving.
  function hold() { sound.ensure(); if (demo) endDemo(true); catchUp(); const mid = turning(); cancelTween(); letGo = false; hold.at = angle; return mid; }
  function foldBy(dir) {
    const now = tween && !opening() ? tweenTarget : g.angle;
    const a = dir > 0 ? Math.floor(now / STEP + 1e-6) * STEP + STEP : Math.ceil(now / STEP - 1e-6) * STEP - STEP;
    foldTo(Math.max(0, Math.min(180, a)));
  }
  // the 「?」 ladder: the level's hint1 first (if it has one), then its hint. It stays under the title until it is tapped or 「?」 is pressed again
  function hint() {
    const tx = texts();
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
  // vol. 6: the pass may be another one now — a hint for the other one goes, and the book takes its room back
  function freshHint() { if (ui.hint.hidden) return; if (ui.hintText.textContent !== texts()[hintShown]) closeHint(); layout(); }

  // ---------- vol. 6 「过年」: one sheet, walked twice (docs/design-vol6.md) ----------
  const copyTrail = (tr) => tr.map((k) => ({ page: k.page, pts: k.pts.map((p) => p.slice()) }));
  // The red line. A step on one page draws on; changing page starts a stroke on the other one: across the tabs from the crease, in the
  // shut book half way between the two stacks, on the crane's back (flown) where it lands.
  function ink(from, to, flown = false, posture = g.mode) {
    if (!relay()) return;
    const pg = (c) => (c < N ? 0 : 1), x = (c) => (c % N) + 0.5, a = pg(from.c), b = pg(to.c), y0 = from.r + 0.5, y1 = to.r + 0.5;
    let k = trail[trail.length - 1];
    if (!k) { k = { page: a, pts: [[x(from.c), y0]] }; trail.push(k); }
    if (a === b) k.pts.push([x(to.c), y1]);
    else if (flown) trail.push({ page: b, pts: [[x(to.c), y1]] });
    else if (posture === 'fold') {   // half the step on each page
      const hx = (x(F.mirror(from.c)) + x(to.c)) / 2, hy = (y0 + y1) / 2;
      k.pts.push([N - hx, hy]); trail.push({ page: b, pts: [[hx, hy], [x(to.c), y1]] });
    }
    else { const m = 0.35; k.pts.push([a ? -m : N + m, y0]); trail.push({ page: b, pts: [[b ? -m : N + m, y1], [x(to.c), y1]] }); }
    drawTrail();
  }
  function drawTrail() {
    if (!relay()) return;
    [ui.left, ui.right].forEach((page, p) => {
      let el = page.querySelector('.trail');
      if (!el) { el = document.createElement('div'); el.className = 'trail'; page.appendChild(el); }
      const strokes = (tr, cls) => `<g class="${cls}">` + tr.map((k, i) => (k.page !== p ? '' : (i ? '' : `<circle cx="${k.pts[0][0]}" cy="${k.pts[0][1]}" r=".1"/>`) + `<path d="M${k.pts.map((q) => q.join(' ')).join('L')}"/>`)).join('') + '</g>';
      el.innerHTML = `<svg viewBox="0 0 ${N} ${state.h}">${strokes(nightTrail, 'was')}${strokes(trail, 'now')}</svg>`;
    });
  }
  // What time it is, on the page and around it: style.css paints night and morning from body[data-relay]. instant: no sunrise (a level opens, the language changes).
  function daylight(instant = false) {
    const b = document.body, night = relay() && !state.phase;
    if (instant) b.classList.add('no-dawn');
    if (relay()) b.dataset.relay = night ? 'night' : 'day'; else delete b.dataset.relay;
    charEl.classList.toggle('her', relay() && state.phase === 1);
    document.querySelector('meta[name=theme-color]').content = !relay() ? '#ebe7df' : night ? '#2b231c' : '#e6ecf1';
    ui.undo.hidden = !relay();
    drawTrail();
    if (instant) { void b.offsetWidth; requestAnimationFrame(() => requestAnimationFrame(() => b.classList.remove('no-dawn'))); }
  }
  // He is at the door; then the light comes in from the door's side and crosses the sheet towards the house. The words change when she is
  // there, not before the light. The first dawn a player ever sees is the long one (about 3.8 s: the door is lit, the right page turns
  // white while the left is still lamplit, she appears once the light has reached the house) and its first 1.5 s cannot be tapped
  // away; after that a dawn takes about 1.6 s.
  // The engine has ended the night already (she stands at home, the lamp is changed): `at` is where he is, drawn there until he is out of the door.
  function breakDay(ev, at) {
    stopWalk(); cancelTween(); letGo = true; tiltHold = true; lag = false;
    if (ev.some((x) => x.cells)) { paintTiles(); const n = ev.filter((x) => ['roll', 'climb', 'climbHeld', 'met'].includes(x.type)); if (n.length) sound.slide(); }
    placeChar(false, at);
    // she gets the book at a 5° mark, so that hers is a sheet the solver knows — on the side that keeps the posture and passes nothing upright
    let a = g.angle;
    if (a % 5) { const up = Math.ceil(a / 5) * 5, down = Math.floor(a / 5) * 5, keeps = (x) => F.modeOf(x) === g.mode && !F.passes(a, x), one = heading > 0 ? up : down; a = keeps(one) ? one : one === up ? down : up; g.angle = state.morning.angle = a; }
    if (a !== angle) { settling(); angle = a; const drawn = shade; applyAngle(); shade = drawn; }
    const quick = reduced.matches, long = !quick && !localStorage.getItem('fold.dawn'), b = document.body.classList;
    b.toggle('long-dawn', long);
    const door = ui.book.querySelector('.cell[data-kind="goal"]');
    if (long) { localStorage.setItem('fold.dawn', '1'); door.classList.add('lit'); }
    dawnSteps = [
      [long ? 600 : 200, () => { charEl.classList.add('gone'); sound.leave(); }],
      [300, () => {
        sound.air(); ui.toast.classList.remove('show'); door.classList.remove('lit');
        nightTrail = trail; trail = []; hintRung = 0; freshHint();
        b.add('dawning'); clearTimeout(breakDay.t); breakDay.t = setTimeout(() => b.remove('dawning', 'long-dawn'), long ? 3000 : 1900);
        if (!quick) for (const el of shadowEls.values()) { const old = el.cloneNode(); old.classList.add('fades'); el.parentNode.appendChild(old); setTimeout(() => old.remove(), long ? 1400 : 700); }
        shade = E.shade(g); daylight(quick); paintTiles(); settling(); applyAngle();
        if (!quick) for (const el of shadowEls.values()) if (el.parentNode === ui.left) { el.classList.add('grows'); el.style.animationDelay = (long ? 2.3 : 0.95) + 's'; }
      }],
      [long ? 2600 : 1150, () => { header(); placeChar(true); void charEl.offsetWidth; charEl.classList.remove('gone'); sound.morning(); bus.emit('dawn', { text: t('relay.dawn') }); }],
    ];
    dawnSteps.hold = long ? performance.now() + 1500 : 0;
    const next = () => { if (!dawnSteps) return; const [ms] = dawnSteps[0]; dawnSteps.timer = setTimeout(() => { const s = dawnSteps.shift(); s[1](); if (dawnSteps.length) next(); else dawnSteps = null; }, quick ? 1 : ms); };
    next();
  }
  // A tap or a drag while the day breaks gets on with it — but the first dawn holds for its first second and a half.
  const dawnHeld = () => !!dawnSteps && performance.now() < dawnSteps.hold;
  function finishDawn() { const left = dawnSteps; if (!left) return; clearTimeout(left.timer); dawnSteps = null; left.forEach(([, f]) => f()); document.querySelectorAll('.shadow.grows').forEach((el) => el.classList.remove('grows')); document.querySelectorAll('.shadow.fades').forEach((el) => el.remove()); glassy(); }
  function dropDawn() { if (dawnSteps) clearTimeout(dawnSteps.timer); dawnSteps = null; document.body.classList.remove('dawning', 'long-dawn'); if (charEl) charEl.classList.remove('gone', 'joy'); }
  // the book moves to where the sheet was left, without passing anything on the way (undo, a pass started again)
  function settling() { const b = ui.book.classList; b.add('settling'); clearTimeout(settling.t); settling.t = setTimeout(() => b.remove('settling'), 480); }
  // The pass you are in, from its beginning: the evening's sheet, or the morning's as he left it. Undo still steps back before it.
  function restartPass() { save(); cancelTween(); stopWalk(); E.restart(g, false); tiltHold = true; freshPass(); }
  function freshPass() {   // shown: the engine stands there already
    settling(); lag = false; angle = g.angle; shade = E.shade(g); trail = []; hintRung = 0; freshHint();
    charEl.classList.remove('joy', 'fall');
    paintTiles(); buildTabs(); placeChar(true); daylight(); header(); applyAngle();
  }
  function reset() {
    if (dawnHeld()) return;
    if (dawnSteps) finishDawn();
    if (relay() && state.phase === 1 && !g.won) { stopWalk(); ui.sheetReset.hidden = false; return; }   // two ways back: this morning, or the whole letter
    go(index);
  }
  ui.sheetReset = $('#sheet-reset'); ui.undo = $('#btn-undo');
  $('#reset-morning').onclick = () => { hideSheets(); if (fallT) return; restartPass(); bus.emit('fall'); bus.emit('passAgain', { text: t('relay.resetMorningSub') }); };
  $('#reset-whole').onclick = () => { hideSheets(); go(index); };
  ui.undo.onclick = () => { sound.ensure(); if (!undo()) toast(t('nothingToUndo')); };

  // ---------- ch. 12: the second crease ----------
  // 「第三页」: take hold of the other crease. Only one moves at a time — the third page only while the book lies flat, the
  // book only while the third page lies flat or folded all the way onto the right page (logic.js flapIn / flapOut).
  function switchCrease() {
    sound.ensure();
    if (g.won || demo || !tri()) return;
    stopWalk(); finishTurn();
    if (g.won) return;
    const why = E.creaseBlock(g);
    if (why) {
      const { key } = I18N.refusal(why), text = t(key);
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
    const show = intro() && !demo && !done.has('bridge');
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
    { at: LEVELS.findIndex((l) => l.chapter === 17), vol: 5, ch: 17 }, { at: LEVELS.findIndex((l) => l.chapter === 18), ch: 18 }, { at: LEVELS.findIndex((l) => l.chapter === 19), ch: 19 }, { at: LEVELS.findIndex((l) => l.chapter === 20), ch: 20 },
    { at: LEVELS.findIndex((l) => l.chapter === 21), vol: 6, ch: 21 }, { at: LEVELS.findIndex((l) => l.chapter === 22), ch: 22 }, { at: LEVELS.findIndex((l) => l.chapter === 23), ch: 23 }];   // vol. 5 ch. 17 「应」 · ch. 18 「渡」 · ch. 19 「封」 · ch. 20 「寄」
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
      b.className = 'lv' + (done.has(lv.id) ? ' done' : '') + (i === index ? ' current' : '');
      b.innerHTML = `<span>${lv.optional ? t('darkTag') : numberOf(i).n}</span>${lvText(i).name}`;
      b.onclick = () => go(i);
      ui.levelGrid.appendChild(b);
    });
    ui.sheetLevels.hidden = false;
  }

  $('#btn-levels').onclick = openLevels;
  $('#btn-hint').onclick = hint;
  ui.hint.onclick = () => { closeHint(); layout(); };
  $('#btn-reset').onclick = reset;
  // A second tap on 「下一关」 would fall on the button that lay under it: for a moment nothing takes one.
  ui.next.onclick = () => { go(index + 1); const b = document.body.classList; b.add('just-next'); clearTimeout(ui.next.t); ui.next.t = setTimeout(() => b.remove('just-next'), 450); };
  window.addEventListener('click', (e) => { if (document.body.classList.contains('just-next')) { e.stopPropagation(); e.preventDefault(); } }, true);
  document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = hideSheets));
  document.querySelectorAll('.sheet').forEach((s) => s.addEventListener('click', (e) => { if (e.target === s && s.id !== 'sheet-win') hideSheets(); }));
  document.querySelectorAll('.presets [data-a]').forEach((b) => (b.onclick = () => { if (dawnHeld() || (relay() && +b.dataset.a === angle && !tween)) return; const mid = hold(); if (dawnSteps) return; save(mid); tweenTo(+b.dataset.a); }));
  $('#btn-flip').onclick = flipBook;

  // the hand lets go of the hinge: the magnets, then it rests. After a fall that laid a trifold flat there is nothing left to let go of.
  function letDown() { if (letGo) { if (!fallT) applyAngle(); return; } if (angle !== hold.at) snap(); if (!tween) bus.emit('settle'); }   // touched and let go without moving: the magnet leaves it alone
    // a magnet pulling it settles when it gets there
  ui.slider.addEventListener('input', () => { const a = +ui.slider.value; if (dawnHeld()) { ui.slider.value = Math.round(angle); return; } if (!sliding) { const mid = hold(); if (!dawnSteps) save(mid); else letGo = true; sliding = true; } setAngle(a); });
  // `change` ends a drag, but the browser leaves it out when the slider is back at the value it began with (a fall lays the letter flat: 0 again).
  // So lifting the pointer ends it too, and pressing it down always begins a new one.
  const slideEnd = () => { if (sliding) { sliding = false; letDown(); } };
  ui.slider.addEventListener('change', slideEnd);
  ui.slider.addEventListener('pointerup', slideEnd);
  // A call, a swipe from the edge, another app: the finger is gone without a word. Left “held”, every later action would count as part of this drag, and one undo would take them all.
  ui.slider.addEventListener('pointercancel', slideEnd);
  document.addEventListener('visibilitychange', () => { if (document.hidden) slideEnd(); });
  ui.slider.addEventListener('pointerdown', () => { sliding = false; });

  // drag the crease: pull left to close
  ui.grab.addEventListener('pointerdown', (e) => {
    if (dawnHeld()) return;
    const mid = hold(); if (dawnSteps) return;
    ui.grab.setPointerCapture(e.pointerId);
    save(mid); dragging = true;
    const x0 = e.clientX, a0 = angle, pageW = ui.left.offsetWidth;
    const move = (ev) => setAngle(a0 + ((x0 - ev.clientX) / pageW) * 180);
    const up = () => { ui.grab.removeEventListener('pointermove', move); ui.grab.removeEventListener('pointerup', up); ui.grab.removeEventListener('pointercancel', up); dragging = false; letDown(); };
    ui.grab.addEventListener('pointermove', move);
    ui.grab.addEventListener('pointerup', up);
    ui.grab.addEventListener('pointercancel', up);
  });

  // letter shortcuts (F / Shift+F / H / R / U …) live in a11y.js
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideSheets(); });

  // phones: tilt left/right as a stand-in for the hinge sensor
  let tiltOn = false, tiltA = 0;
  // tiltHold: an undo, a level or a pass begun, a death or the dawn has laid the page where the phone is not. It stays there, and the phone takes hold
  // of it again when it comes past. Beside the page is not past it: from the morning's 30° a phone at 24° would shut the book and kill her again. Only at
  // the two ends, where nothing is judged on the way, is near enough.
  const tiltTakes = (was) => { const at = g.angle, near = at < 8 || at > 172 ? 8 : 2; return !tween && !sliding && !dragging && (Math.abs(tiltA - at) <= near || (was - at) * (tiltA - at) < 0); };
  function onTilt(e) {
    if (e.gamma == null) return;
    const target = Math.min(1, Math.abs(e.gamma) / 70) * 180, was = tiltA;
    tiltA += (target - tiltA) * 0.25;
    if (dawnSteps || (letGo && fallT) || (tiltHold && !tiltTakes(was))) return;   // vol. 6: the phone is no finger — it does not hurry the dawn
    tiltHold = letGo = false;
    setAngle(tiltA);
    clearTimeout(glassy.t); glassy.t = setTimeout(() => { if (relay() && !dawnSteps && !fallT) { rested(); glassy(); } }, 350);   // a tilting phone sends no word when it rests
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
    cells: () => cells, levels: LEVELS, numberOf,
    tap: onTap, step: stepDir, foldBy, foldTo, flip: flipBook, crease: switchCrease, mapCol, undo, hint, go, layout, endDemo, toast,
    reset, canUndo: () => g.undo.length > 0,
  };

  // ---------- language: switch in place, keep the level, the angle and the moves ----------
  document.querySelectorAll('[data-lang]').forEach((b) => (b.onclick = () => window.I18N.setLang(b.dataset.lang)));
  window.I18N.onChange(() => {
    header(); applyAngle(); creaseLabels();
    if (hintShown) ui.hintText.textContent = texts()[hintShown] || texts().hint;
    if (!ui.sheetWin.hidden || g.won) winTexts();
    if (!ui.sheetLevels.hidden) { const f = ui.levelGrid.contains(document.activeElement); openLevels(); if (f) ui.levelGrid.querySelector('.current')?.focus(); }
    ui.tilt.textContent = t(tiltOn ? 'tiltOn' : 'tilt');
    requestAnimationFrame(layout);
  });
  window.I18N.applyStatic();

  window.addEventListener('resize', layout);
  // a draft board of a relay level, for trying one out: ?board=row,row,row[&lamp=LR] (tools/relay.js takes the same rows)
  const board = new URLSearchParams(location.search).get('board');
  if (board) LEVELS.push({ id: 'draft', relay: true, lamp: [...(new URLSearchParams(location.search).get('lamp') || 'LR')], map: board.split(',') });
  const byId = (id) => LEVELS.findIndex((l) => l.id === id), asked = board ? LEVELS.length - 1 : byId(new URLSearchParams(location.search).get('level'));
  index = Math.max(0, asked >= 0 ? asked : byId(localStorage.getItem('fold.last')));   // …or the level the page was left at
  build();
  // the ghost-hand demo is a visual lesson: skip it for audio mode and reduced motion
  if (intro() && !localStorage.getItem('fold.intro') && !opts.audio && !reduced.matches) setTimeout(() => { if (!opts.audio) playDemo(); }, 500);
})();
