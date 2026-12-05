/* Jippen Ambience · mixer UI
   Builds one strip per registered sound, grouped, plus the master strip.
   Faders: drag or tap (mouse/touch/pen), arrows = 1 step, PgUp/PgDn = 10, Home/End.
   The last mix is saved in localStorage (no autoplay on load: browsers block it anyway). */
(function () {
  'use strict';
  const A = window.Ambience;
  const STORE = 'jippen-ambience:v1';

  const saved = load();
  const state = { master: saved.master ?? 0.8, levels: saved.levels || {} };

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

  /* ── Fader ─────────────────────────────────────────────── */
  function createFader({ label, value, onInput }) {
    const el = document.createElement('div');
    el.className = 'fader';
    el.tabIndex = 0;
    el.setAttribute('role', 'slider');
    el.setAttribute('aria-label', label);
    el.setAttribute('aria-orientation', 'vertical');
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

    // Value follows the pointer's height inside the track area.
    function fromPointer(e) {
      const r = el.getBoundingClientRect();
      const pad = el.querySelector('.fader-cap').offsetHeight / 2;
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

    el.addEventListener('keydown', (e) => {
      const step = { ArrowUp: 0.01, ArrowRight: 0.01, ArrowDown: -0.01, ArrowLeft: -0.01, PageUp: 0.1, PageDown: -0.1 }[e.key];
      if (step !== undefined) set(v + step);
      else if (e.key === 'Home') set(0);
      else if (e.key === 'End') set(1);
      else return;
      e.preventDefault();
    });

    render();
    return { el, set, get: () => v };
  }

  /* ── Strip ─────────────────────────────────────────────── */
  function createStrip({ id, label, hint, value, onInput, master }) {
    const strip = document.createElement('section');
    strip.className = 'strip frame' + (master ? ' strip-master' : '');
    strip.innerHTML = `
      <header class="strip-head">
        <h3 class="strip-name"></h3>
        <p class="strip-hint dim"></p>
      </header>
      <output class="strip-value" aria-hidden="true"></output>`;
    strip.querySelector('.strip-name').textContent = label;
    strip.querySelector('.strip-hint').textContent = hint || '';
    const out = strip.querySelector('.strip-value');
    const show = (v) => { out.textContent = String(pct(v)).padStart(3, '0'); strip.classList.toggle('is-off', v === 0); };

    const fader = createFader({
      label: master ? 'Master volume' : label + ' level',
      value,
      onInput: (v) => { show(v); onInput(v); },
    });
    fader.el.id = 'fader-' + id;
    strip.append(fader.el);
    show(value);
    return { strip, fader };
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

  for (const [name, list] of groups) {
    const group = document.createElement('div');
    group.className = 'group';
    group.innerHTML = `<h2 class="divider label"><span class="name"></span><span class="rule"></span><span class="count">${list.length}</span></h2><div class="strips"></div>`;
    group.querySelector('.name').textContent = name;
    const strips = group.querySelector('.strips');
    for (const s of list) {
      const value = state.levels[s.id] ?? 0;
      A.channel(s.id).setLevel(value);
      const { strip } = createStrip({
        ...s,
        value,
        onInput: (v) => {
          state.levels[s.id] = v;
          A.channel(s.id).setLevel(v);
          save();
          if (v > 0) ensurePlaying();
        },
      });
      strips.append(strip);
    }
    board.append(group);
  }

  A.setMaster(state.master);
  const { strip: masterStrip } = createStrip({
    id: 'master',
    label: 'Master',
    hint: 'Output',
    value: state.master,
    master: true,
    onInput: (v) => { state.master = v; A.setMaster(v); save(); },
  });
  document.getElementById('master').append(masterStrip);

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
