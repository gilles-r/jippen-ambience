/* Jippen Ambience · scenes
   Built-in scenes plus the user's own saved mixes (localStorage). Loading a scene glides all
   faders and knobs there; the master volume stays where it is. The active scene stays lit
   until the mix is changed by hand.
   Own scenes: "+ Save mix" (same name = overwrite), "Manage" shows rename and delete.
   "All to 0" (in the master bar) pulls every sound fader down (knobs and master stay).
   The scenes row folds closed from its heading (only hides it; the sound doesn't change). */
(function () {
  'use strict';
  const A = window.Ambience;
  const UI = A.ui;
  const STORE = 'jippen-ambience:scenes:v1';

  const BUILT_IN = [
    { id: 'storm', name: 'Cabin in a storm', levels: { rain: 0.65, thunder: 0.7, wind: 0.35, fire: 0.5 },
      params: { rain: 0.75, thunder: 0.6, wind: 0.7, fire: 0.45 } },
    { id: 'seaside', name: 'Seaside', levels: { waves: 0.75, wind: 0.3, chimes: 0.15 },
      params: { waves: 0.55, wind: 0.35, chimes: 0.6 } },
    { id: 'forest', name: 'Forest morning', levels: { birds: 0.65, river: 0.3, wind: 0.2 },
      params: { birds: 0.55, river: 0.35, wind: 0.2 } },
    { id: 'campfire', name: 'Campfire by the river', levels: { fire: 0.6, river: 0.45, wind: 0.15 },
      params: { fire: 0.6, river: 0.5, wind: 0.3 } },
    { id: 'focus', name: 'Deep focus', levels: { brown: 0.55, rain: 0.3 },
      params: { brown: 1, rain: 0.25 } },
    { id: 'summer-night', name: 'Summer night', levels: { crickets: 0.55, frogs: 0.45, owl: 0.5, wind: 0.15 },
      params: { crickets: 0.6, frogs: 0.5, owl: 0.4, wind: 0.2 } },
    { id: 'starship', name: 'Starship', levels: { shiphum: 0.6, reactor: 0.35, static: 0.15, drone: 0.3 },
      params: { shiphum: 0.4, reactor: 0.3, static: 0.3, drone: 0.35 } },
    { id: 'meditation', name: 'Meditation', levels: { bowl: 0.6, drone: 0.35, chimes: 0.2, river: 0.2 },
      params: { bowl: 0.5, drone: 0.25, chimes: 0.5, river: 0.3 } },
  ];

  const saved = load();
  let user = saved.user || [];
  let active = saved.active || null;
  let collapsed = !!saved.collapsed;
  let managing = false;
  let form = null;        // null | { type: 'save' } | { type: 'rename', id }
  let confirmDelete = null;

  function load() {
    try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; }
  }
  function persist() {
    try { localStorage.setItem(STORE, JSON.stringify({ user, active, collapsed })); } catch { /* private mode */ }
  }

  const all = () => [...BUILT_IN, ...user];
  const byId = (id) => all().find((s) => s.id === id);

  function loadScene(scene) {
    UI.applyMix(scene);
    UI.ensurePlaying();
    active = scene.id;
    managing = false; form = null; confirmDelete = null;
    persist();
    render();
  }

  function saveScene(name) {
    name = name.trim().slice(0, 32) || 'Mix ' + (user.length + 1);
    const mix = UI.getMix();
    let scene = user.find((s) => s.name.toLowerCase() === name.toLowerCase());
    if (scene) Object.assign(scene, mix, { name });          // same name: overwrite
    else { scene = { id: 'u' + Date.now().toString(36), name, ...mix }; user.push(scene); }
    active = scene.id;
    form = null;
    persist();
    render();
  }

  function renameScene(id, name) {
    const scene = user.find((s) => s.id === id);
    name = name.trim().slice(0, 32);
    if (scene && name) scene.name = name;
    form = null;
    persist();
    render();
  }

  function deleteScene(id) {
    user = user.filter((s) => s.id !== id);
    if (active === id) active = null;
    confirmDelete = null;
    if (!user.length) managing = false;
    persist();
    render();
  }

  // All sound faders down (quick glide); knobs and master stay as they are.
  function allToZero() {
    UI.applyMix({ levels: {}, params: UI.getMix().params }, 500);
    active = null;
    form = null; confirmDelete = null;
    persist();
    render();
  }

  // Changing anything by hand means the mix is no longer that scene.
  UI.onUserChange(() => {
    if (!active) return;
    active = null;
    persist();
    render();
  });

  /* ── Render ─────────────────────────────────────────────── */
  const root = document.getElementById('scenes');
  const h = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  };
  const button = (cls, text, onClick, label) => {
    const b = h('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', onClick);
    if (label) b.setAttribute('aria-label', label);
    return b;
  };

  function nameForm(initial, onSubmit) {
    const f = h('form', 'scene-form');
    const input = h('input', 'scene-input');
    input.value = initial;
    input.maxLength = 32;
    input.placeholder = 'Scene name';
    input.setAttribute('aria-label', 'Scene name');
    const ok = h('button', 'chip chip-accent', 'Save');
    ok.type = 'submit';
    f.append(input, ok, button('chip', 'Cancel', () => { form = null; render(); }));
    f.addEventListener('submit', (e) => { e.preventDefault(); onSubmit(input.value); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { form = null; render(); } });
    requestAnimationFrame(() => { input.focus(); input.select(); });
    return f;
  }

  function render() {
    root.replaceChildren();
    const head = h('h2', 'divider label');
    const toggle = button('group-toggle', '', () => { collapsed = !collapsed; persist(); render(); });
    toggle.append(h('span', 'caret', collapsed ? '▸' : '▾'), h('span', 'name', 'Scenes'));
    toggle.firstChild.setAttribute('aria-hidden', 'true');
    toggle.setAttribute('aria-expanded', String(!collapsed));
    toggle.setAttribute('aria-controls', 'scene-row');
    toggle.title = collapsed ? 'Show scenes' : 'Hide scenes';
    head.append(toggle);
    // Folded: the active scene's name stays visible next to the heading.
    const current = active && byId(active);
    if (collapsed && current) head.append(h('span', 'scene-current', current.name));
    head.append(h('span', 'rule'), h('span', 'count', String(all().length)));
    root.classList.toggle('is-collapsed', collapsed);
    if (collapsed) { root.append(head); return; }
    const row = h('div', 'scene-row');
    row.id = 'scene-row';

    for (const scene of all()) {
      const own = user.includes(scene);
      if (form && form.type === 'rename' && form.id === scene.id) {
        row.append(nameForm(scene.name, (name) => renameScene(scene.id, name)));
        continue;
      }
      if (confirmDelete === scene.id) {
        const c = h('span', 'scene-confirm');
        c.append(h('span', 'label', `Delete “${scene.name}”?`),
          button('chip chip-accent', 'Delete', () => deleteScene(scene.id)),
          button('chip', 'Keep', () => { confirmDelete = null; render(); }));
        row.append(c);
        continue;
      }
      const chip = button('chip', scene.name, () => loadScene(scene));
      chip.setAttribute('aria-pressed', String(scene.id === active));
      if (own) chip.classList.add('chip-own');
      if (own && managing) {
        const g = h('span', 'scene-own');
        g.append(chip,
          button('chip chip-icon', '✎', () => { form = { type: 'rename', id: scene.id }; render(); }, `Rename ${scene.name}`),
          button('chip chip-icon', '×', () => { confirmDelete = scene.id; render(); }, `Delete ${scene.name}`));
        row.append(g);
      } else row.append(chip);
    }

    if (form && form.type === 'save') {
      row.append(nameForm('Mix ' + (user.length + 1), saveScene));
    } else {
      const actions = h('span', 'scene-actions');
      actions.append(button('chip chip-dashed', '+ Save mix', () => { form = { type: 'save' }; confirmDelete = null; render(); }));
      if (user.length) {
        actions.append(button('chip chip-dashed', managing ? 'Done' : 'Manage', () => {
          managing = !managing; form = null; confirmDelete = null; render();
        }));
      }
      row.append(actions);
    }
    root.append(head, row);
  }

  render();
  document.getElementById('master-actions')
    .append(button('chip chip-dashed', 'All to 0', allToZero, 'Set all sound faders to 0'));
})();
