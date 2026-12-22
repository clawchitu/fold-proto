// Fold — rendering, input and sound. Game rules live in logic.js, levels in levels.js.
(() => {
  const F = window.FoldLogic;
  const { N } = F;
  const $ = (s) => document.querySelector(s);
  const { t } = window.I18N, lvText = (i) => window.I18N.level(LEVELS[i].id);

  const ui = {
    book: $('#book'), left: $('#page-left'), right: $('#page-right'), grab: $('#grab'),
    slider: $('#fold'), modeWord: $('#mode-word'), angleNum: $('#angle-num'),
    name: $('#level-name'), line: $('#level-line'), toast: $('#toast'),
    sheetLevels: $('#sheet-levels'), sheetWin: $('#sheet-win'), levelGrid: $('#level-grid'),
    winText: $('#win-text'), next: $('#btn-next'), tilt: $('#btn-tilt'),
  };

  const STEP = 15;                                   // keyboard / button fold step, degrees
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const opts = Object.assign({ audio: false, speak: false, hc: matchMedia('(prefers-contrast: more)').matches, big: false, motor: false },
    JSON.parse(localStorage.getItem('fold.a11y') || '{}'));
  // tiny event bus: a11y.js listens to the game through it
  const bus = (() => { const m = {}; return { on: (e, f) => (m[e] ||= []).push(f), emit: (e, d) => (m[e] || []).forEach((f) => f(d)) }; })();
  const done = new Set(JSON.parse(localStorage.getItem('fold.done') || '[]'));

  let index = 0, state, angle = 0, mode = 'open', won = false;
  let cells = [], els = [], charEl, herEl = null, tabs = [], walkTimer = null, tween = null;   // vol. 5 ch. 17: herEl — she walks (state.her)
  // vol. 3 ch. 12 「三折」 (docs/design-ch12.md §1): a trifold's third page hangs off the right page's outer edge on a crease of
  // its own. It is drawn as a child of the right page (so flat, it lifts with it: one rigid leaf) and swings on its own
  // left edge while the book lies flat. `angle` is always the hinge IN VIEW: the book's, or (face 2) the third page's —
  // logic.js reads face 2 as an ordinary book right | third, so every rule below applies unchanged.
  const tri = () => !!state && F.trifold(state);
  ui.third = document.createElement('div'); ui.third.className = 'page third'; ui.third.id = 'page-third'; ui.third.hidden = true;
  ui.third.innerHTML = '<div class="light"></div>'; ui.right.appendChild(ui.third);
  ui.crease = document.createElement('button'); ui.crease.id = 'btn-crease'; ui.crease.className = 'crease'; ui.crease.hidden = true;
  ui.crease.setAttribute('aria-keyshortcuts', 'P'); ui.crease.setAttribute('aria-pressed', 'false');
  $('#btn-flip').after(ui.crease);
  ui.bbCrease = document.createElement('button'); ui.bbCrease.id = 'bb-crease'; ui.bbCrease.hidden = true; ui.bbCrease.setAttribute('aria-keyshortcuts', 'P');
  $('#bb-flip').after(ui.bbCrease);
  // the map column (0–11) behind a visible column — what the trifold's texts and hints count in
  const mapCol = (c, r) => (!tri() ? c : c < 0 ? c + N : F.colOf(state, c, r));
  // vol. 6 「过年」 (docs/design-vol6.md): one sheet walked twice. trail = the red line of the pass being walked, strokes in page cells
  // ({ page, pts }); nightTrail = his, kept faint through the morning. dawnSteps: what is left of the day breaking (finishDawn runs it out).
  let trail = [], nightTrail = [], dawnSteps = null, dying = false, dragDead = false, dragging = false, tiltHold = false;
  const relay = () => !!state && !!state.relay;
  let shade = new Map(), shadowEls = new Map(), rideSrc = null, herSrc = null;   // vol. 5: herSrc — the shadow she rides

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
      leave() { tone(196, 1.2, 0.06); }, air() { burst(6200, 0.6, 1.1, 0.03); }, morning() { tone(523.3, 1.3, 0.045); tone(784, 1.6, 0.04, 0.4); },   // vol. 6: he goes out · the light comes in · she is there
      win() { [523.3, 659.3, 784, 1046.5].forEach((f, i) => tone(f, 0.7, 0.09, i * 0.09)); },
      slide() { burst(700, 1.2, 0.08, 0.18, 'lowpass'); },
      fall() { tone(300, 0.25, 0.12, 0, 'triangle'); tone(150, 0.3, 0.1, 0.12, 'triangle'); },
    };
  })();

  // ---------- layout ----------
  function layout() {
    const h = state.h;
    const availW = Math.min(window.innerWidth - 24, 1100);
    const availH = window.innerHeight - document.querySelector('.top').offsetHeight -
      document.querySelector('.controls').offsetHeight - 40;
    const k = opts.big ? 0.15 : 0.35;                // page margin, in cells
    const pages = state && F.trifold(state) ? 3 : 2;   // ch. 12: the third page lies beside the right page
    const cell = Math.floor(Math.min(availW / (pages * N + 2 * pages * k), availH / (h + 2 * k), opts.big ? 150 : 92));
    document.documentElement.style.setProperty('--cell', cell + 'px');
    document.documentElement.style.setProperty('--pad-k', k);
    bus.emit('layout');
    document.documentElement.style.setProperty('--rows', h);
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
    hintRung = 0;
    const lv = LEVELS[index];
    dropDawn(); dying = false; if (dragging) dragDead = true;
    state = F.create(lv);
    won = false; trail = []; nightTrail = [];
    // paper per volume: vol. 1 xuan paper (levels 1–25), vol. 2 letter paper with a printed grid (design-v2c1.md §2)
    document.body.dataset.paper = index >= 25 ? 'letter' : 'xuan';
    document.body.dataset.face = 0;
    // from chapter 3 the lamp is lit: a Lean preset (135°) lands where the shadows show (Half, 90°, casts none)
    $('#btn-lean').hidden = index < 13;
    // from chapter 6 the book has a third page: 「翻」 turns the closed book over (logic.js flip)
    $('#btn-flip').hidden = state.pages < 3 || tri();
    // ch. 12: the second crease — the 「第三页」 toggle switches which hinge the slider and the buttons drive
    ui.crease.hidden = ui.bbCrease.hidden = !tri(); ui.third.hidden = !tri();
    document.body.classList.toggle('trifold', tri());
    ui.crease.setAttribute('aria-pressed', 'false'); ui.bbCrease.setAttribute('aria-pressed', 'false'); ui.crease.classList.remove('on');
    stopWalk();
    for (const page of [ui.left, ui.right, ui.third]) page.querySelectorAll('.cell, .char, .tab, .shadow, .trail').forEach((e) => e.remove());
    shadowEls = new Map(); shade = new Map(); rideSrc = null; herSrc = null;
    // one element per visible column: the right page shows whichever face of the leaf is turned towards the left page.
    // Trifold: one element per MAP column (left | right | third page); viewCells() says which one each visible column is.
    els = Array.from({ length: state.h }, (_, r) => Array.from({ length: tri() ? 3 * N : 2 * N }, (_, m) => {
      const el = document.createElement('div');
      el.className = 'cell';
      el.style.setProperty('--x', m % N); el.style.setProperty('--y', r);
      el.dataset.c = m; el.dataset.r = r;
      el.addEventListener('click', (e) => { const v = visOf(m); if (v == null) return; const at = under(e, v, r); if (Array.isArray(at)) onTap(...at); else onTap(v, r); });
      (m < N ? ui.left : m < 2 * N ? ui.right : ui.third).appendChild(el);
      return el;
    }));
    viewCells();
    buildTabs();
    charEl = document.createElement('div');
    charEl.className = 'char';
    charEl.innerHTML = '<i></i>' + (index === 0 ? `<b class="tag" data-i18n="you">${t('you')}</b>` : '');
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
    shade = F.shadows(state, angle);
    applyAngle();
    hideSheets();
    coachMarks();
    undoStack = [];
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
    shade = F.shadows(state, angle); rideSrc = null;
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
    if (won || demo) return;
    const why = F.flipBlock(state, angle);
    if (why) { sound.nope(); const text = t('no.flip.' + why); toast(text); bus.emit('blocked', { why: 'flip', reason: why, text }); return; }
    stopWalk(); cancelTween();
    pushUndo();
    const { events, crush } = F.flip(state);
    document.body.dataset.face = state.face;
    ui.right.classList.remove('turned'); void ui.right.offsetWidth; ui.right.classList.add('turned');
    sound.crease();
    lastStamp = events;
    paintTiles(); buildTabs(); applyAngle(); placeChar(true);   // vol. 3 ch. 10: the turn is a press — a crane under your feet flew to the third page with you (logic.flip moved state.char)
    if (events.length) { setTimeout(() => sound.stamp(), 120); events.forEach((e) => e.cells.forEach(({ c, r }) => flash(cells[r][c]))); }
    pulseLinks();
    bus.emit('flip', { face: state.face, events, crush });
    if (crush) {
      const text = t(crush === 'glue' ? 'crushedGlue' : 'crushedFlip');
      sound.fall(); charEl.classList.remove('fall'); void charEl.offsetWidth; charEl.classList.add('fall');
      toast(text); bus.emit('crush', { cause: crush, text });
      // a crush by the turn starts the level again: grids, face and figure as they began (else on 6-3 the next opening
      // crushes her again under the same third-page stone). The book stays shut; undo still steps back before the turn.
      setTimeout(() => {
        F.restart(state); document.body.dataset.face = state.face; shade = F.shadows(state, angle); rideSrc = null;
        charEl.classList.remove('fall'); paintTiles(); buildTabs(); applyAngle(); placeChar(true); bus.emit('fall');
      }, 260);
      return;
    }
    checkWin();
  }

  function placeChar(instant) {
    const { c, r } = state.char;
    let page = c < N ? ui.left : ui.right, x = c % N;
    if (tri() && state.face === 2) { page = c < 0 ? ui.left : c < N ? ui.right : ui.third; x = (c + N) % N; }   // the flap's view: right | third, the left page aside
    else if (tri() && c >= 2 * N) { page = ui.third; x = c - 2 * N; }
    if (charEl.parentNode !== page) { page.appendChild(charEl); instant = true; }
    charEl.classList.toggle('instant', !!instant);
    charEl.style.setProperty('--x', x); charEl.style.setProperty('--y', r);
    if (!instant) { charEl.classList.remove('hop'); void charEl.offsetWidth; charEl.classList.add('hop'); }
  }
  // vol. 5 ch. 17: where she stands (two-page books only — the trifold does not reply, design-vol5.md §1.1)
  function placeHer(instant) {
    if (!herEl || !state.her) return;
    const { c, r } = state.her, page = c < N ? ui.left : ui.right, x = c % N;
    if (herEl.parentNode !== page) { page.appendChild(herEl); instant = true; }
    herEl.classList.toggle('instant', !!instant);
    herEl.style.setProperty('--x', x); herEl.style.setProperty('--y', r);
    if (!instant) { herEl.classList.remove('hop'); void herEl.offsetWidth; herEl.classList.add('hop'); }
  }
  const herHome = () => { let g = null; state.grid.forEach((row, r) => row.forEach((tile, c) => { if (tile === 'G') g = { c, r }; })); return g; };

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
    if (covered.on && (a <= 142.5 || mode === 'fold')) { cells.forEach((row) => row.forEach((el) => el.classList.remove('glass'))); covered.on = false; }
    ui.book.dataset.mode = mode;
    ui.slider.value = Math.round(a);
    const said = Math.round(relay() ? 180 - a : a);   // vol. 6: the page's angle, the one the texts speak of
    ui.angleNum.textContent = said + '°';
    ui.modeWord.textContent = t('mode.' + (mode !== 'fold' && a >= F.SHADE_MIN ? 'lean' : mode));
    ui.slider.setAttribute('aria-valuetext', `${ui.modeWord.textContent} ${said}°`);
    bus.emit('angle');
  }

  // Shadows of right-page stones, foreshortened by the lean of the page.
  // vol. 6: below 38° the lifted page lies over the left one. The squares of it that hide the figure, or a shadow on the left page, turn to glass.
  function covered() {
    if (!relay()) return;
    clearTimeout(covered.t); covered.on = true;
    const low = mode !== 'fold' && angle > 142.5, hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > a.width * 0.2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > a.height * 0.2;
    const see = low ? [...(F.isRight(state.char.c) ? [] : [charEl]), ...ui.left.querySelectorAll('.shadow')].map((el) => el.getBoundingClientRect()) : [];
    cells.forEach((row) => row.forEach((el, c) => c >= N && el.classList.toggle('glass', see.length > 0 && see.some((b) => hit(b, el.getBoundingClientRect())))));
  }
  ui.book.addEventListener('transitionend', (e) => { if (e.target === ui.book) covered(); });   // the camera has come round
  bus.on('arrive', covered); bus.on('dawn', covered); bus.on('undo', () => setTimeout(covered, 480)); bus.on('passAgain', () => setTimeout(covered, 480));
  function paintShadows() {
    const squash = Math.max(0.3, -Math.cos((angle * Math.PI) / 180));
    for (const [key, el] of shadowEls) if (!shade.has(key)) { el.remove(); shadowEls.delete(key); }
    for (const [key, src] of shade) {
      let el = shadowEls.get(key);
      const [q, r] = key.split(',').map(Number);
      if (!el) {
        el = document.createElement('div'); el.className = 'shadow';
        el.style.setProperty('--y', r); ((tri() && state.face === 2) || q >= N ? ui.right : ui.left).appendChild(el); shadowEls.set(key, el);   // q ≥ N: the left-bank lamp throws them onto the lifted page   // face 2: the right page is the flat page
      }
      el.style.setProperty('--x', q % N); el.style.setProperty('--squash', squash.toFixed(3));
      el.dataset.src = src; el.classList.toggle('on-water', relay() && !F.isFloor(F.at(state, q, r)));
    }
  }

  // The angle moved: shadows shift; a character standing on nothing but shadow goes with them.
  function updateShade() {
    const before = shade, was = state.char, herWas = state.her;
    shade = F.shadows(state, angle);
    const { c, r } = state.char;
    const key = c + ',' + r;
    if (F.crushed(state, state.char, angle) || F.offBook(state, state.char, angle)) return fall();   // ch. 12: closed with the third page open, you on it
    if (state.her && (F.crushed(state, state.her, angle) || F.offBook(state, state.her, angle))) return fall(false, true);   // vol. 5: a stone (or the glue's stone) came down on HER, or (ch. 20) the open third page swung her off the book — the level starts again
    // vol. 4 ch. 15 (15-2 bend): the press crushed the ice under you — a gap now — but the book is SHUT: you stand on the stacks, as in
    // check.js sweep (the press comes after the ride loop) and native FoldCore. A hand wobble on the shut book moves nothing; the ride
    // is judged again only when the book opens (angle < FOLD_MIN: the gap drops you, as the solver's opening sweep does).
    if (mode === 'fold' && angle >= F.FOLD_MIN) { rideSrc = null; return; }
    if (!F.isFloor(F.at(state, c, r))) {
      if (rideSrc == null) rideSrc = before.get(key) ?? shade.get(key) ?? null;
      const to = F.ride(state, state.char, rideSrc, angle);
      if (!to) return fall();
      if (to.c !== c) { ink(state.char, to); state.char = to; placeChar(false); sound.slide(); bus.emit('slide'); }
    } else rideSrc = null;
    if (state.her) {   // vol. 5: she rides a shadow too, and falls with it (check.js sweep judges her at every 5° like you)
      const hk = state.her.c + ',' + state.her.r;
      if (!F.isFloor(F.at(state, state.her.c, state.her.r))) {
        if (herSrc == null) herSrc = before.get(hk) ?? shade.get(hk) ?? null;
        const th = F.ride(state, state.her, herSrc, angle);
        if (!th) return fall(false, true);
        if (th.c !== state.her.c) { state.her = th; placeHer(false); bus.emit('herSlide'); }
      } else herSrc = null;
    }
    if (state.char !== was || state.her !== herWas) checkWin();   // a shadow that brings you to the letter, or the two of you together, wins there
    if ([...shade.keys()].join() !== [...before.keys()].join()) {
      if (shade.size) sound.tick();
      bus.emit('shade', before);
    }
  }

  // her: vol. 5 ch. 17 — the hinge killed HER (herStone / herGlue / herMelt / the shadow under her slid away); the level starts again, as for you
  function fall(melted = false, her = false) {
    stopWalk(); rideSrc = null; herSrc = null;
    sound.fall();
    const el = her ? herEl : charEl;
    el.classList.remove('fall'); void el.offsetWidth; el.classList.add('fall');
    // say why: the glue pulled the stone onto you, a stone came down on you, or the shadow you stood on slid away
    // ch. 12: 'off' — the book closed with the third page lying open; it swung out past the left page, with you on it
    const cause = melted ? 'melt' : F.crushCause(state, her ? state.her : state.char, angle);
    const text = t(her ? (cause === 'off' ? 'herOff' : cause === 'melt' ? 'herMelted' : cause === 'glue' ? 'herGlue' : cause ? 'herCrushed' : 'herFell') : cause === 'melt' ? 'melted' : cause === 'off' ? 'fellOff' : cause === 'glue' ? 'crushedGlue' : cause ? 'crushed' : 'fell');
    toast(text);
    bus.emit('crush', { cause: cause || 'fell', her, text });
    if (relay()) {   // vol. 6: the pass you are in starts again — the evening's sheet, or the morning's as he left it
      if (dying) return;
      dying = true; cancelTween(); dragDead = dragging;
      setTimeout(() => { if (!dying) return; el.classList.remove('fall'); restartPass(); bus.emit('fall'); bus.emit('passAgain', { text }); }, 420);
      return;
    }
    setTimeout(() => {
      el.classList.remove('fall');
      // a trifold starts again laid out flat (the start square may be under the folded third page, or in another view)
      if (tri()) { cancelTween(); F.restart(state); angle = 0; mode = 'open'; refreshView(); bus.emit('fall'); return; }
      state.char = { ...state.start }; placeChar(true);
      if (state.her) { state.her = herHome(); placeHer(true); }   // vol. 5: she goes back to G too (check.js: a death is the start state)
      bus.emit('fall');
    }, 260);
  }

  // ---------- fold angle ----------
  let lastA = 0, lastT = 0;
  // the hinge rests between two marks (or a tap comes while it moves): judge that angle too, once
  function rested() { if (state && relay() && angle % 5 && !won && !dying && !dawnSteps && !demo) { updateShade(); if (!dying && !dawnSteps) paintShadows(); } }
  bus.on('settle', () => { rested(); covered(); });
  function setAngle(a, fromUser = true, onWay = false) {
    a = Math.max(0, Math.min(180, a));
    if (dying || (fromUser && (dragDead || dawnHeld()))) { ui.slider.value = Math.round(angle); return; }   // vol. 6: the pass is starting again; this drag is over
    if (fromUser && dawnSteps) finishDawn();
    if (fromUser) {
      cancelTween();
      // A hand cannot stand still at 90°: every tremble across it would roll the stones (and climb the goats) once more. So a page that is
      // upright stays so until the hand has gone clearly back: 1.5°, and in vol. 6, where a book left standing is the answer, 10° — it catches there.
      if (angle >= F.STAND && a < F.STAND && a > F.STAND - (relay() ? 10 : 1.5)) a = F.STAND;
      if (a < F.STAND && angle >= F.STAND) laidBack = true; else if (a >= F.STAND) laidBack = false;
    }
    // vol. 6: a frame that jumps over a 5° mark stops at it first, as the engine's turn does: what happens on the way happens at the same angle
    if (relay() && !won) for (let up = a > angle; ;) {
      const mark = (up ? Math.floor(angle / 5 + 1e-9) + 1 : Math.ceil(angle / 5 - 1e-9) - 1) * 5;
      if (up ? mark >= a : mark <= a) break;
      setAngle(mark, false, true);
      if (dying || dawnSteps || won) { if (!won) return; break; }
    }
    const now = performance.now(), dt = Math.max(1, now - lastT);
    if (!onWay) { sound.rustle(Math.abs(a - lastA) / dt * 16); lastA = a; lastT = now; }
    clearTimeout(setAngle.quiet); setAngle.quiet = setTimeout(() => sound.rustle(0), 90);
    // ch. 12: the third page will not fold down onto a stone under your feet — the fold stops short, with a toast (not a death)
    const folding = state && tri() && state.face === 2 && a >= F.FOLD_MIN;
    const refused = folding && F.flapBlock(state);   // 'stone' | 'cover' (its paper would lie on you)
    const refusedHer = folding && !refused && state.her && F.flapBlock(state, state.her);   // vol. 5 ch. 20 「寄」: the flap never folds down onto HER either (check.js flapOf)
    if (refused || refusedHer) {
      a = F.FOLD_MIN - 5;
      if (!setAngle.blocked) { setAngle.blocked = true; sound.nope(); const text = t(refused ? (refused === 'cover' ? 'tri.covered' : 'tri.blocked') : 'no.flapHer'); toast(text); bus.emit('blocked', { why: 'flap', reason: refused || 'her', text }); }
    } else if (a < F.FOLD_MIN - 10) setAngle.blocked = false;
    const prevA = angle;
    angle = a;
    const next = F.modeOf(a);
    if (a !== prevA) heading = Math.sign(a - prevA);
    if (won) { shade = F.shadows(state, a); mode = next; applyAngle(); return; }   // nothing moves any more, the page only turns
    if (state && F.passes(prevA, a)) rollStones();   // vol. 3: the lifted page passed upright — loose stones roll before the shadows are read
    if (!demo && state && (!relay() || a % 5 === 0)) updateShade();   // vol. 6: judged where the engine judges — at the 5° marks, and where the hinge comes to rest (rested)
    if (dying || dawnSteps) { applyAngle(); return; }   // crushed or fallen, or he is out of the door: nothing more happens on this sheet
    if (next !== mode) changeMode(mode, next);
    if (next === 'fold' && !demo) document.body.classList.remove('coach-fold');
    applyAngle();
  }

  // Ice (vol. 4 ch. 13 「冰」, docs/design-ch13.md): the hinge came to REST (the finger let go and the magnet settled, a button
  // landed, the slider was released) — the same beat on every device; the hinge of a folding phone is not an input (design-duo.md).
  // Leaning, the lit page's unshadowed ice melts (under your feet: you fall); laid flat, the water freezes back. Moving melts nothing.
  function rest() {
    if (!state || won || demo || (tri() && state.face === 2)) return;
    if (F.lit(angle)) {
      const melted = F.melt(state, angle);
      if (melted.length) { paintTiles(); sound.slide(); melted.forEach(({ c, r }) => flash(cells[r][c])); toast(t('melted.n', { n: melted.length })); bus.emit('melt', melted); }
      if (F.meltCause(state, state.char)) fall(true);
      else if (state.her && F.herCause(state, angle) === 'herMelt') fall(true, true);   // vol. 5: the rest melted the ice under HER
    } else if (angle === 0) {
      const froze = F.freeze(state);
      if (froze.length) { paintTiles(); sound.tick(); toast(t('froze')); bus.emit('freeze', froze); }
      else if (state.thaw && state.grid.some((row) => row.includes('u'))) toast(t('thawed'));   // vol. 4 ch. 16: spring — the water stays
    }
  }
  bus.on('settle', rest);

  // Loose stones (vol. 3 ch. 9): the page passed upright. Roll them, repaint, say what moved.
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
    for (const e of events) if (e.type === 'met' || e.type === 'climbHeld') { const [g, s] = e.cells; flash(cells[g.r][g.c], 'tries'); if (s) flash(cells[s.r][s.c], 'stirs'); }
  }
  function rollStones() {
    const events = F.roll(state);
    if (!events.length) return;
    paintTiles(); sound.slide();
    events.forEach((e) => { const to = e.cells[e.cells.length - 1]; flash(cells[to.r][to.c]); });
    const last = events[events.length - 1];
    if (relay()) { toast(passWords(events)); shove(events); bus.emit('roll', events); return; }
    toast(t(last.sank ? 'rolledSank' : last.slid ? 'rolledSlid' : last.filled ? 'rolledIn' : 'rolled', { col: t('col', { c: mapCol(last.cells[1].c, last.cells[1].r) + 1 }) }));   // vol. 4 ch. 14: on ice it slid, or sank
    bus.emit('roll', events);
  }

  function changeMode(prev, next) {
    mode = next;
    if (next === 'fold') {
      sound.crease();
      if (state.pages > 2 && !tri() && !localStorage.getItem('fold.layerRule')) { localStorage.setItem('fold.layerRule', '1'); toast(t('layerRule')); }
      const events = F.stamp(state);
      const was = state.char; state.char = F.carried(events, state.char); if (state.char !== was) ink(was, state.char, true);   // vol. 3 ch. 10: the crane under your feet flew to its mirror cell, with you (the same stack while closed)
      if (state.her) { const hw = state.her; state.her = F.carried(events, state.her); if (state.her !== hw) placeHer(true); }   // vol. 5: a crane under her carries her the same way
      // ch. 12: the third page pressed down onto the right page. The solver (check.js flapOf) reads a folded flap as the folded
      // leaf at once (face 3): you stand on its top layer, and there is no walking between the right and the third page. Stay in
      // the flap's view but re-read the figure the same way, so opening the flap again matches the solver exactly.
      if (tri() && state.face === 2) {
        const out = F.flapOut(state, state.char, true);
        if (out) { state.face = 3; state.char = F.flapIn(state, out); state.face = 2; placeChar(true); }
        if (state.her) { const ho = F.flapOut(state, state.her, true); if (ho) { state.face = 3; state.her = F.flapIn(state, ho); state.face = 2; placeHer(true); } }   // vol. 5 ch. 20: she is re-read on the folded leaf the same way
      }
      if (state.char !== was) { placeChar(true); toast(t('carried', { col: t('col', { c: mapCol(state.char.c, state.char.r) + 1 }) })); }
      const held = events.find((e) => e.held), empty = relay() && events.find((e) => e.type === 'crane' && e.to && state.char === was);
      if (held) toast(t(!relay() ? 'craneStuck' : state.phase ? 'relay.craneHeld' : 'relay.craneHeldHe'));   // it does not come down where somebody stands
      else if (empty) toast(t(F.isRight(empty.to.c) ? 'relay.craneAway' : 'relay.craneEmpty'));   // vol. 6: the most important press of the volume has its own words
      if (relay() && (held || empty)) flyOver(held || empty);
      lastStamp = events;
      const sealEv = events.find((e) => e.type === 'seal');   // vol. 5 ch. 19: the first press sealed the wax — the one vermilion beat of the volume
      if (sealEv) { toast(t('sealed', { a: t('col', { c: mapCol(sealEv.cells[0].c, sealEv.cells[0].r) + 1 }), b: t('col', { c: mapCol(sealEv.cells[1].c, sealEv.cells[1].r) + 1 }) })); bus.emit('sealed', sealEv.cells); }
      if (events.length) {
        paintTiles();
        setTimeout(() => sound.stamp(), 120);
        events.forEach((e) => e.cells.forEach(({ c, r }) => flash(cells[r][c])));
      }
      pulseLinks();
    } else if (prev === 'fold') sound.unfold();
    else sound.tick();
    bus.emit('mode', { prev, next });
    checkWin();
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

  let lastStamp = [], tweenTarget = 0;
  function tweenTo(target, ms = 650) {
    cancelTween();
    if (reduced.matches && !demo) ms = 1;
    tweenTarget = target;
    const from = angle, t0 = performance.now();
    const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const step = (now) => {
      const t = Math.max(0, Math.min(1, (now - t0) / ms));   // the first frame's time may lie before t0: a turn that starts at 90° must not dip under it, or the stones roll
      setAngle(from + (target - from) * ease(t), false);
      if (dying || dawnSteps) return;   // the turn ends with the pass (tools/engine.js turn)
      if (t < 1) tween = requestAnimationFrame(step); else { tween = null; bus.emit('settle'); autoCrease(); }
    };
    tween = requestAnimationFrame(step);
  }
  function cancelTween() { if (tween) cancelAnimationFrame(tween); tween = null; }
  // ch. 12 (creative review 10/29): once the third page lies folded all the way onto the right page there is nothing left to do
  // on its crease (no walking on a folded flap — tri.walkFolded), so the control goes back to the book's crease by itself, after
  // the magnet has settled (never mid-drag: the finger that folded the flap must not start closing the book). Laid FLAT again it
  // stays on the flap's crease: that view is still a book you can walk (right page | third page).
  function autoCrease() { if (state && tri() && state.face === 2 && angle >= F.FOLD_MIN && !won && !demo) switchCrease(); }

  // gentle magnets at the three postures
  let laidBack = false, heading = 1;
  function snap() {
    if (angle > 165) tweenTo(180, 260);
    else if (angle > 70 && angle < 110 && !(laidBack && angle < 90)) tweenTo(90, 260);   // laid back past upright by this drag: the magnet does not pull it through again
    else if (angle < 22) tweenTo(0, 260);
  }

  // ---------- movement ----------
  // vol. 6: past upright the lifted page lies over the left one, and a morning may begin like that. A tap means the square on top, unless you
  // cannot get there and can get to the one beneath it.
  function under(e, v, r) {
    if (!relay() || mode === 'fold' || angle <= F.STAND || v < N) return v;
    if (F.findPath(state, { c: v, r }, mode, shade)) return [v, r];
    for (const el of document.elementsFromPoint(e.clientX, e.clientY)) {
      const cell = el.closest('.cell'); if (!cell || cell.parentNode !== ui.left) continue;
      const at = [+cell.style.getPropertyValue('--x'), +cell.style.getPropertyValue('--y')];
      if (F.findPath(state, { c: at[0], r: at[1] }, mode, shade)) return at;
    }
    return v;
  }
  function onTap(c, r) {
    sound.ensure();
    document.body.classList.remove('coach-tap');
    if (won || dying) return;
    if (dawnHeld()) return;
    if (dawnSteps) return finishDawn();   // a tap while the day breaks: get on with it
    rested(); if (dying || dawnSteps) return;
    stopWalk();
    if (tri() && state.face === 2 && mode === 'fold') { sound.nope(); const text = t('tri.walkFolded'); toast(text); bus.emit('blocked', { c, r, why: 'path', reason: 'folded', text }); return; }
    if (tri() && state.face === 2 && state.char.c < 0) { sound.nope(); const text = t('tri.aside'); toast(text); bus.emit('blocked', { c, r, why: 'path', reason: 'aside', text }); return; }
    const target = { c, r };
    const path = F.findPath(state, target, mode, shade);
    if (!path) {
      sound.nope(); flash(cells[r][c], 'nope');
      const b = F.pathBlock(state, target, mode, shade) || { why: 'gap', c, r };
      const why = mode === 'fold' && b.why === 'stone' ? 'stoneTop' : mode === 'fold' && b.why === 'card' ? 'stoneUnder' : b.why;
      const stack = relay() && mode === 'fold' && t('relay.stack', { r: b.r + 1, c: b.c + 1 });
      const text = stack ? (b.why === 'goat' ? t('relay.flatGoat', { pos: stack }) : t('cantReachWhy', { why: t('why.' + why), pos: stack })) : t('cantReachWhy', { why: t('why.' + why), pos: t('pos', { r: b.r + 1, c: (mode === 'fold' ? b.c : mapCol(b.c, b.r)) + 1 }) });
      toast(text);
      bus.emit('blocked', { c, r, why: 'path', reason: b.why, text });
      return;
    }
    if (!path.length) { bus.emit('arrive', { already: true }); return; }
    pushUndo();
    walk(path);
  }

  // One step in a screen direction (D-pad, Shift+arrows). Folded, the pages are stacked, so
  // left/right is measured on the projected column.
  function stepDir(dc, dr) {
    sound.ensure();
    if (won || demo || dying) return;
    if (dawnHeld()) return;
    if (dawnSteps) return finishDawn();
    rested(); if (dying || dawnSteps) return;
    stopWalk();
    if (tri() && state.face === 2 && (mode === 'fold' || state.char.c < 0)) { sound.nope(); const text = t(mode === 'fold' ? 'tri.walkFolded' : 'tri.aside'); toast(text); bus.emit('blocked', { why: 'step', reason: 'flap', text }); return; }
    const ch = state.char, col = (p) => (mode === 'fold' ? F.proj(p.c) : p.c);
    const nb = F.neighbours(state, ch, mode, shade);
    let to = nb.find((n) => col(n) === col(ch) + dc && n.r === ch.r + dr);
    if (!to && mode !== 'fold' && dr === 0 && dc === (F.isRight(ch.c) ? -1 : 1) && F.sealedAt(state, ch.c, ch.r)) to = nb.find((n) => n.c === F.mirror(ch.c) && n.r === ch.r);   // vol. 5 ch. 19: from a sealed half, the step towards the crease is the step across it
    if (!to) {
      sound.nope();
      const b = F.stepBlock(state, ch, dc, dr, mode, shade) || { why: 'step' };
      const text = t('no.' + b.why);
      toast(text);
      bus.emit('blocked', { c: mode === 'fold' ? col(ch) + dc : ch.c + dc, r: ch.r + dr, why: 'step', reason: b.why, dc, dr, text });
      return;
    }
    pushUndo();
    walk([to]);
  }

  function walk(path) {
    const next = () => {
      if (!path.length) { walkTimer = null; bus.emit('arrive', {}); return; }
      const n = path.shift();
      const ok = F.neighbours(state, state.char, mode, shade).some((p) => p.c === n.c && p.r === n.r);
      if (!ok) { walkTimer = null; bus.emit('arrive', {}); return; }
      const echo = state.her ? F.echo(state, state.char, n, mode, shade) : null;   // vol. 5 ch. 17: she answers each step you complete (the mirror step on her page; the same stack step when closed)
      ink(state.char, n); state.char = n;
      if (echo) {
        if (echo.waited) { toast(t('herWaits')); bus.emit('herWait', state.her); }
        else { state.her = { c: echo.c, r: echo.r }; herSrc = F.isFloor(F.at(state, echo.c, echo.r)) ? null : shade.get(echo.c + ',' + echo.r) ?? null; placeHer(false); bus.emit('herStep', state.her); }
      }
      rideSrc = F.isFloor(F.at(state, n.c, n.r)) ? null : shade.get(n.c + ',' + n.r) ?? null;
      placeChar(false);
      sound.step();
      bus.emit('step', n);
      if (checkWin()) { walkTimer = null; return; }
      walkTimer = setTimeout(next, 190);
    };
    walkTimer = setTimeout(next, 10);
  }
  function stopWalk() { clearTimeout(walkTimer); walkTimer = null; }

  function checkWin() {
    if (demo || won || dying) return false;
    if (F.dawns(state, mode)) { breakDay(); return true; }   // vol. 6: he is at the door — the night ends on this step, with the book where it is
    if (!F.isWin(state, mode)) return false;
    won = true;
    if (LEVELS[index].id !== 'draft') done.add(index); localStorage.setItem('fold.done', JSON.stringify([...done]));
    setTimeout(() => {
      if (!won) return;   // a pass started again in the meantime
      sound.win();
      charEl.classList.add('joy'); if (herEl) herEl.classList.add('joy');
      winTexts();
      setTimeout(() => { if (won) ui.sheetWin.hidden = false; }, 300);
      bus.emit('win', { text: ui.winText.textContent, next: ui.next.textContent });
    }, 180);
    return true;
  }

  function winTexts() {
    const last = index === LEVELS.length - 1;
    ui.winText.textContent = last ? t(relay() ? 'relay.allDone' : 'allDone') : t('levelDone', { name: lvText(index).name });
    ui.next.textContent = t(last ? 'first' : 'next');
  }
  function header() {
    const lv = LEVELS[index], main = LEVELS.filter((l) => !l.optional), mainCount = main.length;
    ui.name.textContent = lv.optional
      ? t('darkHead', { n: LEVELS.slice(0, index + 1).filter((l) => l.optional).length, name: lvText(index).name })
      : t('levelHead', { n: main.indexOf(lv) + 1, total: mainCount, name: lvText(index).name });
    const tx = lvText(index);
    ui.line.textContent = relay() ? t(state.phase ? 'relay.day' : 'relay.night') + ' · ' + ((state.phase && tx.day && tx.day.line) || tx.line) : tx.line;
  }

  function go(i) { if (demo) endDemo(false); index = (i + LEVELS.length) % LEVELS.length; dragDead = dragging;
    // the fresh letter opens flat at once (the book only glides there): sweeping it open would pass upright and roll the new board's loose stones
    if (angle) { cancelTween(); settling(); angle = 0; mode = 'open'; }
    build(); }

  // ---------- undo, stepped folding (no precision or timing needed) ----------
  let undoStack = [];
  function pushUndo() {
    laidBack = false;
    if (dawnSteps && !dawnHeld()) finishDawn();
    if (relay()) ui.toast.classList.remove('show');   // vol. 6: words about the last action do not outlive it
    undoStack.push({ relay: state.relay && { phase: state.phase, lamp: state.lamp, morning: state.morning, trail: copyTrail(trail), nightTrail }, grid: state.grid.map((row) => row.slice()), char: { ...state.char }, her: state.her && { ...state.her }, angle, face: state.face });   // ch. 12: face 2's angle is the third page's · vol. 5: her square
    if (undoStack.length > 1000) undoStack.shift();
  }
  function undo() {
    if (dying || dawnHeld()) return true;
    if (dawnSteps) finishDawn();
    laidBack = false; if (relay()) ui.toast.classList.remove('show');
    const s = undoStack.pop();
    if (!s) return false;
    cancelTween(); stopWalk();
    if (s.relay) { settling(); Object.assign(state, { phase: s.relay.phase, lamp: s.relay.lamp, morning: s.relay.morning }); trail = s.relay.trail; nightTrail = s.relay.nightTrail; daylight(); header(); }   // vol. 6: back through the dawn, into the night
    state.grid = s.grid; state.char = s.char; state.her = s.her; angle = s.angle; state.face = s.face;
    document.body.dataset.face = state.face;
    mode = F.modeOf(angle); shade = F.shadows(state, angle); rideSrc = null; herSrc = null; won = false;
    ui.sheetWin.hidden = true; charEl.classList.remove('joy'); if (herEl) herEl.classList.remove('joy');
    if (tri()) refreshView(); else { paintTiles(); buildTabs(); placeChar(true); placeHer(true); applyAngle(); }
    bus.emit('undo');
    return true;
  }
  function foldTo(a) { sound.ensure(); if (dying || dawnHeld()) return; if (dawnSteps) finishDawn(); if (demo) endDemo(true); if (Math.round(a) === Math.round(angle)) return bus.emit('settle'); pushUndo(); tweenTo(a, 380); }
  function foldBy(dir) {
    const now = tween ? tweenTarget : angle;
    const a = dir > 0 ? Math.floor(now / STEP + 1e-6) * STEP + STEP : Math.ceil(now / STEP - 1e-6) * STEP - STEP;
    foldTo(Math.max(0, Math.min(180, a)));
  }
  let hintRung = 0;   // the 「?」 ladder: the level's hint1 first (if it has one), then its hint
  function hint() {
    const lt = lvText(index), tx = relay() && state.phase && lt.day ? lt.day : lt;
    if (index === 0 && !opts.audio) playDemo(); else toast(tx.hint1 && hintRung++ === 0 ? tx.hint1 : tx.hint);
  }

  // ---------- vol. 6 「过年」: one sheet, walked twice (docs/design-vol6.md) ----------
  const copyTrail = (tr) => tr.map((k) => ({ page: k.page, pts: k.pts.map((p) => p.slice()) }));
  // The red line. A step on one page draws on; changing page starts a stroke on the other one: across the tabs from the crease, in the
  // shut book half way between the two stacks, on the crane's back (flown) where it lands.
  function ink(from, to, flown = false) {
    if (!relay()) return;
    const pg = (c) => (c < N ? 0 : 1), x = (c) => (c % N) + 0.5, a = pg(from.c), b = pg(to.c), y0 = from.r + 0.5, y1 = to.r + 0.5;
    let k = trail[trail.length - 1];
    if (!k) { k = { page: a, pts: [[x(from.c), y0]] }; trail.push(k); }
    if (a === b) k.pts.push([x(to.c), y1]);
    else if (flown) trail.push({ page: b, pts: [[x(to.c), y1]] });
    else if (mode === 'fold') {   // half the step on each page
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
  function breakDay() {
    // a book still moving stops where it is as he steps out (tools/relay.js ends the night on that step too); shut is shut all the way
    stopWalk(); cancelTween(); dragDead = dragging; tiltHold = true;
    // … on the 5° step the rules look at next, so that the sheet she gets is one the solver knows
    if (mode === 'fold' ? angle < 180 : angle % 5) {
      const up = Math.ceil(angle / 5) * 5, down = Math.floor(angle / 5) * 5, keeps = (x) => F.modeOf(x) === mode && !F.passes(angle, x);
      settling(); angle = mode === 'fold' ? 180 : keeps(heading > 0 ? up : down) ? (heading > 0 ? up : down) : heading > 0 ? down : up; applyAngle();
    }
    const quick = reduced.matches, long = !quick && !localStorage.getItem('fold.dawn'), b = document.body.classList;
    b.toggle('long-dawn', long);
    const door = ui.book.querySelector('.cell[data-kind="goal"]');
    if (long) { localStorage.setItem('fold.dawn', '1'); door.classList.add('lit'); }
    dawnSteps = [
      [long ? 600 : 200, () => { charEl.classList.add('gone'); sound.leave(); }],
      [300, () => {
        F.dawn(state, angle); sound.air(); ui.toast.classList.remove('show'); door.classList.remove('lit');
        nightTrail = trail; trail = []; hintRung = 0; rideSrc = null;
        b.add('dawning'); clearTimeout(breakDay.t); breakDay.t = setTimeout(() => b.remove('dawning', 'long-dawn'), long ? 3000 : 1900);
        if (!quick) for (const el of shadowEls.values()) { const old = el.cloneNode(); old.classList.add('fades'); el.parentNode.appendChild(old); setTimeout(() => old.remove(), long ? 1400 : 700); }
        shade = F.shadows(state, angle); daylight(quick); paintTiles(); settling(); applyAngle();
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
  function finishDawn() { const left = dawnSteps; if (!left) return; clearTimeout(left.timer); dawnSteps = null; left.forEach(([, f]) => f()); document.querySelectorAll('.shadow.grows').forEach((el) => el.classList.remove('grows')); document.querySelectorAll('.shadow.fades').forEach((el) => el.remove()); covered(); }
  function dropDawn() { if (dawnSteps) clearTimeout(dawnSteps.timer); dawnSteps = null; document.body.classList.remove('dawning', 'long-dawn'); if (charEl) charEl.classList.remove('gone', 'joy'); }
  // the book moves to where the sheet was left, without passing anything on the way (undo, a pass started again)
  function settling() { const b = ui.book.classList; b.add('settling'); clearTimeout(settling.t); settling.t = setTimeout(() => b.remove('settling'), 480); }
  // The pass you are in, from its beginning: the evening's sheet, or the morning's as he left it. Undo still steps back before it.
  function restartPass() {
    dying = false; won = false; tiltHold = true; cancelTween(); stopWalk(); settling();
    angle = F.restart(state); mode = F.modeOf(angle); shade = F.shadows(state, angle); rideSrc = null; trail = []; hintRung = 0;
    charEl.classList.remove('joy', 'fall');
    paintTiles(); buildTabs(); placeChar(true); daylight(); header(); applyAngle();
  }
  function reset() {
    if (dawnHeld()) return;
    if (dawnSteps) finishDawn();
    if (relay() && state.phase === 1 && !won) { stopWalk(); ui.sheetReset.hidden = false; return; }   // two ways back: this morning, or the whole letter
    go(index);
  }
  ui.sheetReset = $('#sheet-reset'); ui.undo = $('#btn-undo');
  $('#reset-morning').onclick = () => { hideSheets(); if (dying) return; pushUndo(); restartPass(); bus.emit('fall'); bus.emit('passAgain', { text: t('relay.resetMorningSub') }); };
  $('#reset-whole').onclick = () => { hideSheets(); go(index); };
  ui.undo.onclick = () => { sound.ensure(); if (!undo()) toast(t('nothingToUndo')); };

  // ---------- ch. 12: the second crease ----------
  // 「第三页」: take hold of the other crease. Only one moves at a time — the third page only while the book lies flat, the
  // book only while the third page lies flat or folded all the way onto the right page (logic.js flapIn / flapOut).
  function switchCrease() {
    sound.ensure();
    if (won || demo || !tri()) return;
    stopWalk(); cancelTween();
    const no = (key) => { sound.nope(); const text = t(key); toast(text); bus.emit('blocked', { why: 'crease', reason: key, text }); };
    if (state.face !== 2) {
      if (angle > 3) return no('tri.bookFirst');
      pushUndo();
      const folded = state.face === 3;
      const herIn = state.her && F.flapIn(state, state.her);   // vol. 5 ch. 20 「寄」: she is re-read in the flap's view too (check.js flapOf)
      state.char = F.flapIn(state, state.char); if (herIn) state.her = herIn; state.face = 2; angle = folded ? 180 : 0;
    } else {
      const folded = angle >= F.FOLD_MIN;
      if (!folded && angle > 3) return no('tri.flapFirst');
      const out = F.flapOut(state, state.char, folded);
      const why = folded ? F.flapBlock(state) : null; // laid flat: switching back to the book needs no flap check (native 0.1(26))
      if (!out || why) return no(why === 'cover' ? 'tri.covered' : 'tri.blocked');
      const herOut = state.her ? F.flapOut(state, state.her, folded) : null;   // vol. 5 ch. 20: her square out of the flap's view; the flap never folds down onto her
      if (state.her && (!herOut || (folded && F.flapBlock(state, state.her)))) return no('no.flapHer');
      pushUndo();
      state.char = out; if (herOut) state.her = herOut; state.face = folded ? 3 : 0; angle = 0;
    }
    mode = F.modeOf(angle);
    refreshView();
    toast(t(state.face === 2 ? 'tri.onFlap' : state.face === 3 ? 'tri.onBookFolded' : 'tri.onBookFlat'));
    bus.emit('crease', { face: state.face });
    checkWin();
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
    const show = index === 0 && !demo && !done.has(0);
    document.body.classList.toggle('coach-tap', show); document.body.classList.toggle('coach-fold', show);
    if (index !== 0) return;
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
    build(); setAngle(0, false);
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
      walk(F.findPath(state, { c: 1, r: 4 }, mode) || []);
    });
    at(3450, () => finger.classList.remove('on', 'tap'));
    at(3600, () => { build(); demo = true; tweenTo(0, 600); });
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
      build(); setAngle(0, false);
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
  const CHAPTERS = [{ at: 0, vol: 1, ch: 1 }, { at: 5, ch: 2 }, { at: 13, ch: 3 }, { at: 19, ch: 4 }, { at: 25, vol: 2, ch: 5 },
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
      b.className = 'lv' + (done.has(i) ? ' done' : '') + (i === index ? ' current' : '');
      b.innerHTML = `<span>${lv.optional ? t('darkTag') : i + 1}</span>${lvText(i).name}`;
      b.onclick = () => go(i);
      ui.levelGrid.appendChild(b);
    });
    ui.sheetLevels.hidden = false;
  }

  $('#btn-levels').onclick = openLevels;
  $('#btn-hint').onclick = hint;
  $('#btn-reset').onclick = reset;
  ui.next.onclick = () => go(index + 1);
  document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = hideSheets));
  document.querySelectorAll('.sheet').forEach((s) => s.addEventListener('click', (e) => { if (e.target === s && s.id !== 'sheet-win') hideSheets(); }));
  document.querySelectorAll('.presets [data-a]').forEach((b) => (b.onclick = () => { sound.ensure(); if (dying || dawnHeld()) return; if (relay() && +b.dataset.a === angle && !tween) return; pushUndo(); tweenTo(+b.dataset.a); }));
  $('#btn-flip').onclick = flipBook;

  let sliding = false, slideFrom = 0;
  ui.slider.addEventListener('input', () => { sound.ensure(); if (!sliding) { sliding = dragging = true; slideFrom = angle; dragDead = dying || dawnHeld(); if (!dragDead) pushUndo(); } setAngle(+ui.slider.value); });
  // The drag is over. `change` alone is not enough: a browser sends none when the thumb is let go where it started. Once per drag.
  const endSlide = () => {
    if (!sliding) return;
    sliding = dragging = false;
    if (dragDead) { dragDead = false; ui.slider.value = Math.round(angle); return; }
    if (angle !== slideFrom) snap();   // touched and let go without moving: the magnet leaves it alone
    bus.emit('settle');
  };
  for (const e of ['change', 'pointerup', 'pointercancel', 'touchend', 'blur']) ui.slider.addEventListener(e, endSlide);

  // drag the crease: pull left to close
  ui.grab.addEventListener('pointerdown', (e) => {
    sound.ensure();
    ui.grab.setPointerCapture(e.pointerId);
    dragging = true; dragDead = dying || dawnHeld(); if (!dragDead) pushUndo();
    const x0 = e.clientX, a0 = angle, pageW = ui.left.offsetWidth;
    const move = (ev) => setAngle(a0 + ((x0 - ev.clientX) / pageW) * 180);
    const up = () => { ui.grab.removeEventListener('pointermove', move); ui.grab.removeEventListener('pointerup', up); ui.grab.removeEventListener('pointercancel', up); dragging = false; if (dragDead) { dragDead = false; return; } if (angle !== a0) snap(); bus.emit('settle'); };
    ui.grab.addEventListener('pointermove', move);
    ui.grab.addEventListener('pointerup', up); ui.grab.addEventListener('pointercancel', up);
  });

  // letter shortcuts (F / Shift+F / H / R / U …) live in a11y.js
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideSheets(); });

  // phones: tilt left/right as a stand-in for the hinge sensor
  let tiltOn = false, tiltA = 0;
  function onTilt(e) {
    if (e.gamma == null) return;
    const target = Math.min(1, Math.abs(e.gamma) / 70) * 180;
    tiltA += (target - tiltA) * 0.25;
    if (dying || dawnSteps) return;   // vol. 6: the phone is no finger — it does not hurry the dawn or shut a sheet that has just started again
    if (relay() && tiltHold && Math.abs(tiltA - angle) > 8) return;   // picked up again where the book lies
    tiltHold = false;
    setAngle(tiltA);
    clearTimeout(covered.t); covered.t = setTimeout(() => { rested(); covered(); }, 350);   // a tilting phone sends no word when it rests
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
      if (tiltOn) { tiltA = angle; window.addEventListener('deviceorientation', onTilt); toast(t('tiltHow')); }
      else window.removeEventListener('deviceorientation', onTilt);
    };
  }

  window.FoldGame = {
    bus, opts, sound, STEP, reduced,
    get state() { return state; }, get angle() { return angle; }, get mode() { return mode; },
    get index() { return index; }, get won() { return won; }, get shade() { return shade; }, get demo() { return demo; },
    get lastStamp() { return lastStamp; }, get tabs() { return tabs; },
    cells: () => cells, levels: LEVELS,
    tap: onTap, step: stepDir, foldBy, foldTo, flip: flipBook, crease: switchCrease, mapCol, undo, hint, go, layout, endDemo, toast,
    reset, canUndo: () => undoStack.length > 0,
  };

  // ---------- language: switch in place, keep the level, the angle and the moves ----------
  document.querySelectorAll('[data-lang]').forEach((b) => (b.onclick = () => window.I18N.setLang(b.dataset.lang)));
  window.I18N.onChange(() => {
    header(); applyAngle(); creaseLabels();
    if (!ui.sheetWin.hidden || won) winTexts();
    if (!ui.sheetLevels.hidden) { const f = ui.levelGrid.contains(document.activeElement); openLevels(); if (f) ui.levelGrid.querySelector('.current')?.focus(); }
    ui.tilt.textContent = t(tiltOn ? 'tiltOn' : 'tilt');
    requestAnimationFrame(layout);
  });
  window.I18N.applyStatic();

  window.addEventListener('resize', layout);
  // ?level=<id> opens on that letter (vol. 6 trial: ?level=bridge21), without the first level's demo
  // a draft board of a relay level, for trying one out: ?board=row,row,row[&lamp=LR] (tools/relay.js takes the same rows)
  const board = new URLSearchParams(location.search).get('board');
  if (board) LEVELS.push({ id: 'draft', relay: true, lamp: [...(new URLSearchParams(location.search).get('lamp') || 'LR')], map: board.split(',') });
  const asked = board ? LEVELS.length - 1 : LEVELS.findIndex((l) => l.id === new URLSearchParams(location.search).get('level'));
  if (asked > 0) index = asked;
  build();
  // the ghost-hand demo is a visual lesson: skip it for audio mode and reduced motion
  if (asked <= 0 && !localStorage.getItem('fold.intro') && !opts.audio && !reduced.matches) setTimeout(() => { if (!opts.audio) playDemo(); }, 500);
})();
