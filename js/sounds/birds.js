/* Jippen Ambience · forest birds
   A small flock of synthesized birds. Each bird has a species (song pattern), its own pitch,
   a fixed spot left/right and a distance (further = quieter and duller). A song is a list of
   notes: a sine (plus a little 2nd harmonic) with a pitch glide, optional vibrato and smooth
   edges. Birds sing at random intervals and sometimes another bird moves in.
   Species are generic patterns, not imitations of specific birds:
     flute    slow fluty phrase that ends in a quick high twitter
     trill    fast run of short notes sliding down, with a flourish at the end
     pair     a repeated high-low two-note call
     chirp    a few buzzy chirps with fast vibrato
     coo      low, soft cooing (sparse)
   Knob 'amount' = density (a few birds, sparse .. many birds, chatty). */
(function () {
  'use strict';
  const A = window.Ambience;

  A.addWorklet(`
// note: [start s, duration s, f0, f1, amp, vibrato Hz, vibrato depth (ratio), fMid or 0]
const BIRD_SONGS = {
  flute(p) {
    const notes = []; let t = 0;
    const n = 3 + Math.floor(Math.random() * 5);
    for (let i = 0; i < n; i++) {
      const d = rr(0.08, 0.26), f0 = rr(1800, 3200) * p;
      notes.push([t, d, f0, f0 * rr(0.75, 1.3), rr(0.6, 1), 0, 0, Math.random() < 0.3 ? f0 * rr(1.1, 1.3) : 0]);
      t += d + rr(0.03, 0.09);
    }
    if (Math.random() < 0.7) {
      const m = 3 + Math.floor(Math.random() * 4);
      for (let i = 0; i < m; i++) {
        const f0 = rr(4000, 6000) * p;
        notes.push([t, 0.03, f0, f0 * 0.8, 0.45, 0, 0, 0]);
        t += rr(0.04, 0.06);
      }
    }
    return notes;
  },
  trill(p) {
    const notes = []; let t = 0;
    const n = 10 + Math.floor(Math.random() * 14);
    const hi = rr(5500, 6800) * p, lo = rr(3400, 4200) * p;
    for (let i = 0; i < n; i++) {
      const f0 = hi + (lo - hi) * i / n, d = rr(0.025, 0.04);
      notes.push([t, d, f0, f0 * 0.75, 0.55 + 0.3 * i / n, 0, 0, 0]);
      t += d + rr(0.012, 0.025) * (1 - 0.4 * i / n);
    }
    notes.push([t + 0.02, rr(0.12, 0.2), lo * 1.25, lo * 0.7, 0.8, 0, 0, lo * 1.4]);
    return notes;
  },
  pair(p) {
    const notes = []; let t = 0;
    const a = rr(4300, 5200) * p, b = rr(2900, 3500) * p;
    const n = 3 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) {
      notes.push([t, 0.09, a, a * 0.97, 0.8, 0, 0, 0]); t += 0.12;
      notes.push([t, 0.13, b, b * 0.95, 0.9, 0, 0, 0]); t += 0.13 + rr(0.05, 0.09);
    }
    return notes;
  },
  chirp(p) {
    const notes = []; let t = 0;
    const n = 2 + Math.floor(Math.random() * 5);
    for (let i = 0; i < n; i++) {
      const f0 = rr(3000, 4500) * p, d = rr(0.05, 0.09);
      notes.push([t, d, f0, f0 * rr(0.85, 1.15), rr(0.5, 0.9), rr(25, 40), rr(0.06, 0.14), f0 * 1.2]);
      t += d + rr(0.1, 0.3);
    }
    return notes;
  },
  coo(p) {
    const notes = []; let t = 0;
    const f = rr(430, 560) * Math.sqrt(p);
    const n = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const d = i === 1 ? rr(0.45, 0.6) : rr(0.25, 0.38);
      notes.push([t, d, f * 1.05, f * 0.92, 0.7, 5, 0.01, 0]);
      t += d + rr(0.12, 0.2);
    }
    return notes;
  },
};
const BIRD_SPECIES = ['flute', 'trill', 'pair', 'chirp', 'coo'];
const BIRD_WEIGHTS = [3, 2, 2, 3, 1];      // coo is rarer

function pickSpecies() {
  let r = Math.random() * BIRD_WEIGHTS.reduce((s, w) => s + w, 0);
  for (let i = 0; i < BIRD_SPECIES.length; i++) { r -= BIRD_WEIGHTS[i]; if (r <= 0) return BIRD_SPECIES[i]; }
  return BIRD_SPECIES[0];
}
const smooth = (x) => x * x * (3 - 2 * x);

class BirdsProcessor extends AmbientProcessor {
  static get parameterDescriptors() {
    return [{ name: 'amount', defaultValue: 0.5, minValue: 0, maxValue: 1, automationRate: 'k-rate' }];
  }
  constructor() {
    super();
    this.birds = [];
    for (let i = 0; i < 6; i++) this.birds.push(this.newBird(i < 2 ? rr(0.3, 2.5) : rr(2, 12)));
  }
  newBird(wait) {
    const species = pickSpecies();
    const dist = Math.random();                          // 0 = close, 1 = far
    const [gl, gr] = panGains(rr(0.05, 0.95));
    return {
      species, wait, notes: null, t: 0, idx: 0, ph: 0,
      pitch: rr(0.9, 1.1),
      gain: (species === 'coo' ? 0.22 : 0.31) * (1 - 0.65 * dist),
      lp: new OnePole(9000 - 5500 * dist), gl, gr,
    };
  }
  process(inputs, outputs, params) {
    const out = outputs[0], L = out[0], R = out[1];
    const a = params.amount[0];
    const active = 2 + Math.round(4 * a);               // how many of the 6 birds sing
    L.fill(0); R.fill(0);
    for (let b = 0; b < this.birds.length; b++) {
      let bird = this.birds[b];
      if (!bird.notes) {
        if (b >= active) continue;
        bird.wait -= BLOCK_DT;
        if (bird.wait > 0) continue;
        bird.notes = BIRD_SONGS[bird.species](bird.pitch);
        bird.t = 0; bird.idx = 0;
      }
      const notes = bird.notes;
      for (let n = 0; n < L.length; n++) {
        bird.t += 1 / SR;
        let note = notes[bird.idx];
        while (note && bird.t > note[0] + note[1]) note = notes[++bird.idx];
        if (!note) break;
        if (bird.t < note[0]) { bird.lp.run(0); continue; }
        const [st, d, f0, f1, amp, vr, vd, fm] = note;
        const x = (bird.t - st) / d;
        let f = fm ? (x < 0.5 ? f0 + (fm - f0) * x * 2 : fm + (f1 - fm) * (x - 0.5) * 2) : f0 * Math.pow(f1 / f0, x);
        if (vr) f *= 1 + vd * Math.sin(TAU * vr * (bird.t - st));
        bird.ph += TAU * f / SR;
        if (bird.ph > TAU) bird.ph -= TAU;
        const atk = Math.min(1, x / 0.15), rel = Math.min(1, (1 - x) / 0.25);
        const env = smooth(atk) * smooth(rel) * amp;
        const s = bird.lp.run((Math.sin(bird.ph) + 0.12 * Math.sin(2 * bird.ph)) * env * bird.gain);
        L[n] += s * bird.gl; R[n] += s * bird.gr;
      }
      if (bird.idx >= notes.length) {
        // song over: rest, and now and then another bird takes this spot
        const rest = rr(2, 9) * (1.7 - 1.2 * a) * (bird.species === 'coo' ? 2.5 : 1);
        if (Math.random() < 0.12) this.birds[b] = this.newBird(rest);
        else { bird.notes = null; bird.wait = rest; }
      }
    }
    return this.alive;
  }
}
registerProcessor('birds', BirdsProcessor);
`);

  A.registerWorkletSound({
    id: 'birds',
    label: 'Birds',
    hint: 'Forest at dawn',
    group: 'Nature',
    processor: 'birds',
    knob: { name: 'amount', label: 'Density', value: 0.5 },
    connect(ctx, node, out) {
      // forest: a fair amount of reverb
      const dry = ctx.createGain();
      const wet = ctx.createGain();
      const space = A.space(ctx);
      dry.gain.value = 0.75;
      wet.gain.value = 0.5;
      node.connect(dry).connect(out);
      node.connect(space).connect(wet).connect(out);
      return { stop() { dry.disconnect(); space.disconnect(); wet.disconnect(); } };
    },
  });
})();
