/* Jippen Ambience · mixer UI
   Builds one strip per registered sound, grouped, plus the horizontal master bar.
   Faders: drag or tap (mouse/touch/pen), arrows = 1 step, PgUp/PgDn = 10, Home/End.
   Knobs (one detail setting per sound): drag up/down, wheel, same keys; double-click = default.
   The last mix (levels + knobs) is saved in localStorage (no autoplay on load: browsers block it anyway). */
(function () {
  'use strict';
  const A = window.Ambience;
  const STORE = 'jippen-ambience:v1';

  const saved = load();
  const state = { master: saved.master ?? 0.8, levels: saved.levels || {}, params: saved.params || {}, drift: !!saved.drift, collapsed: saved.collapsed || {} };

  function load() {
    try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; }
  }
  let saveTimer;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* private mode */ }
    }, 250);
  }

  const pct = (v) => Math.round(v * 100);

  // Shared by faders and knobs: arrows = 1 step, PgUp/PgDn = 10, Home/End = min/max.
  function bindKeys(el, get, set) {
    el.addEventListener('keydown', (e) => {
      const step = { ArrowUp: 0.01, ArrowRight: 0.01, ArrowDown: -0.01, ArrowLeft: -0.01, PageUp: 0.1, PageDown: -0.1 }[e.key];
      if (step !== undefined) set(get() + step);
      else if (e.key === 'Home') set(0);
      else if (e.key === 'End') set(1);
      else return;
      e.preventDefault();
    });
  }
  const clamp01 = (v) => Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;

  /* ── Fader ─────────────────────────────────────────────── */
  // horizontal: the master bar (left = 0); sound faders are vertical.
  function createFader({ label, value, onInput, horizontal = false }) {
    const el = document.createElement('div');
    el.className = 'fader' + (horizontal ? ' fader-h' : '');
    el.tabIndex = 0;
    el.setAttribute('role', 'slider');
    el.setAttribute('aria-label', label);
    el.setAttribute('aria-orientation', horizontal ? 'horizontal' : 'vertical');
    el.setAttribute('aria-valuemin', '0');
    el.setAttribute('aria-valuemax', '100');
    el.innerHTML = '<div class="fader-track"><div class="fader-fill"></div></div><div class="fader-cap"></div>';

    let v = value;
    function render() {
      el.style.setProperty('--v', v);
      el.setAttribute('aria-valuenow', pct(v));
      el.setAttribute('aria-valuetext', pct(v) + '%');
      el.classList.toggle('is-off', v === 0);
    }
    function set(nv, fire = true) {
      nv = Math.round(Math.min(1, Math.max(0, nv)) * 100) / 100;
      if (nv === v) return;
      v = nv;
      render();
      if (fire) onInput(v);
    }

    // Value follows the pointer inside the track area (height, or width when horizontal).
    function fromPointer(e) {
      const r = el.getBoundingClientRect();
      const cap = el.querySelector('.fader-cap');
      if (horizontal) {
        const pad = cap.offsetWidth / 2;
        return (e.clientX - r.left - pad) / (r.width - pad * 2);
      }
      const pad = cap.offsetHeight / 2;
      return 1 - (e.clientY - r.top - pad) / (r.height - pad * 2);
    }
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      el.setPointerCapture(e.pointerId);
      el.classList.add('is-dragging');
      el.focus({ preventScroll: true });
      set(fromPointer(e));
    });
    el.addEventListener('pointermove', (e) => {
      if (el.hasPointerCapture(e.pointerId)) set(fromPointer(e));
    });
    const end = () => el.classList.remove('is-dragging');
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);

    bindKeys(el, () => v, set);

    render();
    return { el, set, get: () => v };
  }

  /* ── Knob ──────────────────────────────────────────────── */
  // 270° sweep. Drag up/right = more (150 px = full range), wheel, keys; double-click = default.
  function createKnob({ label, value, initial, onInput }) {
    const wrap = document.createElement('div');
    wrap.className = 'knob-wrap';
    wrap.innerHTML = '<div class="knob" tabindex="0" role="slider" aria-valuemin="0" aria-valuemax="100"><div class="knob-cap"></div></div><span class="knob-label"></span>';
    const el = wrap.querySelector('.knob');
    const text = wrap.querySelector('.knob-label');
    el.setAttribute('aria-label', label);

    let v = value;
    let showing = null;
    function render() {
      el.style.setProperty('--v', v);
      el.setAttribute('aria-valuenow', pct(v));
      el.setAttribute('aria-valuetext', label + ' ' + pct(v) + '%');
      text.textContent = showing ? String(pct(v)) : label;
    }
    // While turning, the label shows the number; it returns to the name shortly after.
    function flash() {
      clearTimeout(showing);
      showing = setTimeout(() => { showing = null; render(); }, 900);
    }
    function set(nv, quiet) {
      nv = clamp01(nv);
      if (!quiet) flash();
      if (nv !== v) { v = nv; onInput(v); }
      render();
    }

    let start = null;
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      el.setPointerCapture(e.pointerId);
      el.focus({ preventScroll: true });
      start = { x: e.clientX, y: e.clientY, v };
      wrap.classList.add('is-dragging');
    });
    el.addEventListener('pointermove', (e) => {
      if (!start || !el.hasPointerCapture(e.pointerId)) return;
      set(start.v + ((start.y - e.clientY) + (e.clientX - start.x)) / 150);
    });
    const end = () => { start = null; wrap.classList.remove('is-dragging'); };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('dblclick', () => set(initial));
    el.addEventListener('wheel', (e) => { e.preventDefault(); set(v - Math.sign(e.deltaY) * 0.05); }, { passive: false });
    bindKeys(el, () => v, set);

    render();
    return { el: wrap, set, get: () => v };
  }

  /* ── Strip ─────────────────────────────────────────────── */
  function createStrip({ id, label, value, onInput, knob, knobValue, onKnob }) {
    const strip = document.createElement('section');
    strip.className = 'strip frame';
    strip.innerHTML = `
      <header class="strip-head">
        <h3 class="strip-name"></h3>
      </header>
      <div class="strip-knob"></div>
      <output class="strip-value" aria-hidden="true"></output>`;
    strip.querySelector('.strip-name').textContent = label;
    const out = strip.querySelector('.strip-value');
    const show = (v) => { out.textContent = String(pct(v)).padStart(3, '0'); strip.classList.toggle('is-off', v === 0); };

    const fader = createFader({
      label: label + ' level',
      value,
      onInput: (v) => { show(v); onInput(v); },
    });
    fader.el.id = 'fader-' + id;
    // Strips without a knob keep the empty slot, so all faders line up.
    let knobCtl = null;
    if (knob) {
      knobCtl = createKnob({ label: knob.label, value: knobValue, initial: knob.value, onInput: onKnob });
      strip.querySelector('.strip-knob').append(knobCtl.el);
    }
    strip.append(fader.el);
    show(value);
    return { strip, fader, knob: knobCtl };
  }

  /* ── Build ─────────────────────────────────────────────── */
  const board = document.getElementById('board');
  const groups = new Map();
  for (const s of A.sounds) {
    if (!groups.has(s.group)) groups.set(s.group, []);
    groups.get(s.group).push(s);
  }

  // Touching a fader while stopped starts playback: the mixer should just respond.
  const ensurePlaying = () => { if (!A.isPlaying()) A.play().catch(showError); };

  // Scenes (scenes.js) need to know when the user changes the mix by hand.
  const controls = {};               // id -> { fader, knob, def }
  const changeListeners = new Set();
  let applying = false;              // true while a scene glides the controls
  let glide = null;                  // running scene glide (requestAnimationFrame id)
  const userChanged = () => {
    if (applying) return;
    cancelAnimationFrame(glide);     // grabbing a control stops a running glide
    for (const fn of changeListeners) fn();
  };

  // Groups fold open/closed from their heading. A closed group is silent (its sounds are
  // muted, faders keep their positions) and is remembered between visits.
  const groupCtl = {};               // name -> { ids, setCollapsed }
  for (const [name, list] of groups) {
    const group = document.createElement('div');
    group.className = 'group';
    group.innerHTML = `<h2 class="divider label"><button type="button" class="group-toggle"><span class="caret" aria-hidden="true"></span><span class="name"></span></button><span class="rule"></span><span class="count">${list.length}</span></h2><div class="strips"></div>`;
    group.querySelector('.name').textContent = name;
    const strips = group.querySelector('.strips');
    strips.id = 'group-' + name.toLowerCase().replace(/[^a-z]+/g, '-');
    const toggle = group.querySelector('.group-toggle');
    toggle.setAttribute('aria-controls', strips.id);
    const setCollapsed = (c) => {
      group.classList.toggle('is-collapsed', c);
      strips.hidden = c;
      toggle.setAttribute('aria-expanded', String(!c));
      toggle.title = c ? 'Open (sounds back on)' : 'Close (sounds off)';
      group.querySelector('.caret').textContent = c ? '▸' : '▾';
      for (const s of list) A.channel(s.id).setMuted(c);
      if (c) state.collapsed[name] = true; else delete state.collapsed[name];
    };
    toggle.addEventListener('click', () => { setCollapsed(!group.classList.contains('is-collapsed')); save(); userChanged(); });
    groupCtl[name] = { ids: list.map((s) => s.id), setCollapsed, isCollapsed: () => group.classList.contains('is-collapsed') };
    for (const s of list) {
      const value = state.levels[s.id] ?? 0;
      const ch = A.channel(s.id);
      const knobValue = s.knob ? (state.params[s.id] ?? s.knob.value) : 0;
      if (s.knob) ch.setParam(s.knob.name, knobValue);
      ch.setLevel(value);
      const { strip, fader, knob } = createStrip({
        ...s,
        value,
        knobValue,
        onKnob: (v) => {
          state.params[s.id] = v;
          ch.setParam(s.knob.name, v);
          save();
          userChanged();
        },
        onInput: (v) => {
          state.levels[s.id] = v;
          A.channel(s.id).setLevel(v);
          save();
          userChanged();
          if (v > 0) ensurePlaying();
        },
      });
      controls[s.id] = { fader, knob, def: s };
      strips.append(strip);
    }
    board.append(group);
    setCollapsed(!!state.collapsed[name]);
  }

  /* ── Mix API for scenes ─────────────────────────────────
     A mix = { levels: { id: 0..1 }, params: { id: 0..1 } } (master volume not included). */
  A.ui = {
    getMix() {
      const mix = { levels: {}, params: {} };
      for (const [id, c] of Object.entries(controls)) {
        const lv = c.fader.get();
        if (lv > 0 && !A.channel(id).muted) mix.levels[id] = lv;   // only what you hear
        if (c.knob) mix.params[id] = c.knob.get();
      }
      return mix;
    },
    // Glide every fader and knob to the mix (sounds not in it go to 0, knobs not in it to default).
    applyMix(mix, ms = 1500) {
      cancelAnimationFrame(glide);
      // A scene opens the groups it uses, so it's never silently half-muted.
      let opened = false;
      for (const g of Object.values(groupCtl)) {
        if (g.isCollapsed() && g.ids.some((id) => (mix.levels[id] || 0) > 0)) { g.setCollapsed(false); opened = true; }
      }
      if (opened) save();
      const moves = [];
      for (const [id, c] of Object.entries(controls)) {
        moves.push([c.fader, c.fader.get(), mix.levels[id] ?? 0]);
        if (c.knob) moves.push([c.knob, c.knob.get(), mix.params?.[id] ?? c.def.knob.value]);
      }
      const t0 = performance.now();
      const step = (now) => {
        const x = Math.min(1, (now - t0) / ms);
        const k = x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;   // ease in-out
        applying = true;
        for (const [ctl, from, to] of moves) ctl.set(from + (to - from) * k, true);
        applying = false;
        if (x < 1) glide = requestAnimationFrame(step);
      };
      glide = requestAnimationFrame(step);
    },
    onUserChange: (fn) => changeListeners.add(fn),
    ensurePlaying,
  };

  /* ── Master bar (horizontal, under the header) ─────────── */
  A.setMaster(state.master);
  const masterOut = document.querySelector('.master-value');
  const showMaster = (v) => { masterOut.textContent = String(pct(v)).padStart(3, '0'); masterOut.classList.toggle('is-off', v === 0); };
  const masterFader = createFader({
    label: 'Master volume',
    value: state.master,
    horizontal: true,
    onInput: (v) => { state.master = v; A.setMaster(v); showMaster(v); save(); },
  });
  masterFader.el.id = 'fader-master';
  document.getElementById('master').append(masterFader.el);
  showMaster(state.master);

  /* ── Theme toggle (same behaviour as jippen.be) ──────────── */
  const root = document.documentElement;
  const themeBtn = document.querySelector('[data-theme-toggle]');
  function syncTheme() {
    const next = root.dataset.theme === 'light' ? 'dark' : 'light';
    themeBtn.textContent = '◐ ' + next;
    themeBtn.setAttribute('aria-label', 'Switch to ' + next + ' mode');
  }
  themeBtn.addEventListener('click', () => {
    root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light';
    try { localStorage.setItem('theme', root.dataset.theme); } catch { /* private mode */ }
    syncTheme();
  });
  syncTheme();

  /* ── Drift mode ────────────────────────────────────────── */
  const driftBtn = document.querySelector('.drift-btn');
  const showDrift = () => driftBtn.setAttribute('aria-pressed', String(state.drift));
  driftBtn.addEventListener('click', () => {
    state.drift = !state.drift;
    A.setDrift(state.drift);
    showDrift();
    save();
  });
  A.setDrift(state.drift);
  showDrift();

  /* ── Sleep timer ───────────────────────────────────────── */
  const sleepBox = document.getElementById('sleep');
  const sleepBtn = sleepBox.querySelector('.sleep-btn');
  const sleepOpts = sleepBox.querySelector('.sleep-options');
  const SLEEP_MINUTES = [15, 30, 60, 90];
  const clock = (sec) => {
    sec = Math.ceil(sec);
    const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
  };
  function openSleep(open) {
    sleepOpts.hidden = !open;
    sleepBtn.setAttribute('aria-expanded', String(open));
  }
  function renderSleepOptions() {
    const on = A.sleepRemaining() !== null;
    sleepOpts.replaceChildren(...SLEEP_MINUTES.map((m) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = m + ' min';
      b.addEventListener('click', async () => {
        openSleep(false);
        try { if (!A.isPlaying()) await A.play(); } catch (err) { showError(err); return; }
        A.sleep(m);
      });
      return b;
    }));
    if (on) {
      const off = document.createElement('button');
      off.type = 'button';
      off.className = 'chip chip-accent';
      off.textContent = 'Off';
      off.addEventListener('click', () => { openSleep(false); A.sleep(0); });
      sleepOpts.append(off);
    }
  }
  function showSleep(rem) {
    const on = rem !== null;
    sleepBtn.textContent = on ? '◔ ' + clock(rem) : '◔ Sleep';
    sleepBtn.setAttribute('aria-pressed', String(on));
    sleepBtn.setAttribute('aria-label', on ? 'Sleep timer: ' + clock(rem) + ' left. Change' : 'Sleep timer');
  }
  let sleepTick = null;
  A.onSleepChange((rem) => {
    clearInterval(sleepTick);
    if (rem !== null) sleepTick = setInterval(() => showSleep(A.sleepRemaining()), 1000);
    showSleep(rem);
  });
  sleepBtn.addEventListener('click', () => {
    const open = sleepOpts.hidden;
    if (open) renderSleepOptions();
    openSleep(open);
  });
  document.addEventListener('click', (e) => { if (!sleepBox.contains(e.target)) openSleep(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') openSleep(false); });
  showSleep(null);

  /* ── Transport ─────────────────────────────────────────── */
  const power = document.getElementById('power');
  const status = document.getElementById('status');
  const LABELS = {
    playing: ['Stop', 'On air'],
    standby: ['Start', 'Standby'],
    interrupted: ['Resume', 'Paused by system'],
  };
  function showState(st) {
    const on = st === 'playing';
    power.setAttribute('aria-pressed', String(on));
    power.querySelector('.power-text').textContent = LABELS[st][0];
    status.textContent = LABELS[st][1];
    document.body.classList.toggle('is-playing', on);
  }
  function showError(err) {
    console.error(err);
    status.textContent = 'Audio error: serve over http (see README)';
  }
  A.onStateChange(showState);
  power.addEventListener('click', () => A.toggle().catch(showError));

  // Space toggles anywhere, except where space already means something.
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || e.repeat) return;
    if (e.target.closest('button, input, textarea, select, a')) return;
    e.preventDefault();
    A.toggle().catch(showError);
  });

  showState(A.state());

  // Test builds (?out=keepalive|stream|direct) show which output mode is active.
  if (A.outputModeForced) {
    const tag = document.createElement('span');
    tag.textContent = 'Out mode: ' + A.outputMode;
    document.querySelector('.foot').append(tag);
  }
})();
