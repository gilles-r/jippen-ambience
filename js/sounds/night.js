/* Jippen Ambience · night: crickets, frogs, owl
   Crickets  1 to 4 crickets, each chirping a few quick high pulses at its own pitch and
             pace; at higher density also a faint distant trill. Knob: density (how many).
   Frogs     low croaks: a buzzy pulse train through two low resonances, at each frog's
             own pitch, dull and slightly distant. Knob: density.
   Owl       soft low hoots ("hoo ... hoo-hoo-hoo") from one or two owls, now and then.
             Knob: activity (how often).
   Cars      now and then a car passes on a wet road nearby: a "woosh" with water spray hiss
             and a slight doppler slide. Knob: frequency (one per minute .. every few seconds).
   Night reverb on frogs, owl and cars. */
(function () {
  'use strict';
  const A = window.Ambience;

  A.addWorklet(`
class CricketsProcessor extends AmbientProcessor {
  static get parameterDescriptors() {
    return [{ name: 'amount', defaultValue: 0.5, minValue: 0, maxValue: 1, automationRate: 'k-rate' }];
  }
  constructor() {
    super();
    this.crickets = [];
    for (let i = 0; i < 9; i++) {
      const dist = Math.random();
      const [gl, gr] = panGains(rr(0.05, 0.95));
      this.crickets.push({
        f: rr(4200, 5400), ph: 0, t: Math.random() * 2,
        period: rr(0.45, 0.9),            // one chirp per period
        pulses: 2 + Math.floor(Math.random() * 3), pulse: rr(0.012, 0.02), gap: rr(0.012, 0.02),
        gain: 0.45 * (1 - 0.7 * dist), gl, gr,
      });
    }
    this.trill = { ph: 0, am: 0, f: rr(2600, 3000) };
    this.fade = new Drift(3, 9);
  }
  process(inputs, outputs, params) {
    const L = outputs[0][0], R = outputs[0][1];
    const a = params.amount[0];
    const active = 1 + Math.round(3 * a);           // 1 .. 4 crickets
    const trillGain = 0.035 * a * a * this.fade.tick();   // no trill at the lowest setting
    L.fill(0); R.fill(0);
    const tr = this.trill;
    for (let n = 0; n < L.length; n++) {
      tr.ph += TAU * tr.f / SR; tr.am += TAU * 38 / SR;     // distant trill: 38 pulses/s
      const s = Math.sin(tr.ph) * Math.pow(Math.max(0, Math.sin(tr.am)), 2) * trillGain;
      L[n] = s * 0.8; R[n] = s * 0.6;
    }
    for (let c = 0; c < active; c++) {
      const k = this.crickets[c];
      const step = k.pulse + k.gap;
      for (let n = 0; n < L.length; n++) {
        k.t += 1 / SR;
        if (k.t >= k.period) k.t -= k.period;
        const idx = Math.floor(k.t / step);
        if (idx >= k.pulses) continue;
        const x = (k.t - idx * step) / k.pulse;
        if (x >= 1) continue;
        k.ph += TAU * k.f / SR;
        const env = Math.sin(Math.PI * x);
        const s = Math.sin(k.ph) * env * env * k.gain;
        L[n] += s * k.gl; R[n] += s * k.gr;
      }
    }
    return this.alive;
  }
}
registerProcessor('crickets', CricketsProcessor);

class FrogsProcessor extends AmbientProcessor {
  static get parameterDescriptors() {
    return [{ name: 'amount', defaultValue: 0.5, minValue: 0, maxValue: 1, automationRate: 'k-rate' }];
  }
  constructor() {
    super();
    this.frogs = [];
    for (let i = 0; i < 6; i++) this.frogs.push(this.newFrog(rr(0.3, 4)));
  }
  newFrog(wait) {
    const dist = Math.random();
    const pitch = rr(0.7, 1.0);
    const [gl, gr] = panGains(rr(0.1, 0.9));
    return {
      wait, on: false, t: 0, dur: 0, pulsePh: 0,
      rate: rr(13, 22), pitch,
      f1: new Biquad('bp', 300 * pitch, 7), f2: new Biquad('bp', 760 * pitch, 6),
      lp: new OnePole(2600 - 1200 * dist),         // dull: no bright edge
      gain: 0.75 * (1 - 0.5 * dist), gl, gr,
    };
  }
  process(inputs, outputs, params) {
    const L = outputs[0][0], R = outputs[0][1];
    const a = params.amount[0];
    const active = 2 + Math.round(4 * a);
    L.fill(0); R.fill(0);
    for (let i = 0; i < this.frogs.length; i++) {
      const f = this.frogs[i];
      if (!f.on) {
        if (i >= active) continue;
        f.wait -= BLOCK_DT;
        if (f.wait > 0) continue;
        f.on = true; f.t = 0;
        f.dur = rr(0.22, 0.6);
      }
      for (let n = 0; n < L.length; n++) {
        f.t += 1 / SR;
        const x = f.t / f.dur;
        if (x >= 1) break;
        const env = Math.sin(Math.PI * Math.min(1, x * 1.3)) * (1 - x * 0.3);
        // buzzy croak: a pulse train through two resonances
        f.pulsePh += f.rate / SR;
        let imp = 0;
        if (f.pulsePh >= 1) { f.pulsePh -= 1; imp = 1; }
        let s = (f.f1.run(imp) + f.f2.run(imp) * 0.6) * env * 110;
        s = f.lp.run(s) * f.gain;
        L[n] += s * f.gl; R[n] += s * f.gr;
      }
      if (f.t >= f.dur) {
        f.on = false;
        // frogs croak in bouts: often again soon, sometimes a long pause
        const rest = Math.random() < 0.6 ? rr(0.25, 0.9) : rr(2, 7) * (1.6 - a);
        if (Math.random() < 0.05) this.frogs[i] = this.newFrog(rest);
        else f.wait = rest;
      }
    }
    return this.alive;
  }
}
registerProcessor('frogs', FrogsProcessor);

class OwlProcessor extends AmbientProcessor {
  static get parameterDescriptors() {
    return [{ name: 'amount', defaultValue: 0.5, minValue: 0, maxValue: 1, automationRate: 'k-rate' }];
  }
  constructor() {
    super();
    this.owls = [0, 1].map((i) => {
      const [gl, gr] = panGains(i ? rr(0.6, 0.9) : rr(0.1, 0.4));
      return { notes: null, t: 0, idx: 0, ph: 0, wait: i ? rr(8, 20) : rr(1.5, 4),
        f: i ? rr(330, 380) : rr(390, 440), gain: i ? 0.17 : 0.3, lp: new OnePole(i ? 1200 : 2500), gl, gr };
    });
  }
  song(o) {
    // "hoo ..... hoo-hoo-hoo" (the tail is sometimes left out)
    const notes = [[0, rr(0.45, 0.6), 1]];
    let t = rr(1.2, 1.8);
    if (Math.random() < 0.75) {
      const n = 2 + Math.floor(Math.random() * 2);
      for (let i = 0; i < n; i++) { const d = rr(0.18, 0.26); notes.push([t, d, 0.8]); t += d + rr(0.1, 0.16); }
    }
    return notes;
  }
  process(inputs, outputs, params) {
    const L = outputs[0][0], R = outputs[0][1];
    const a = params.amount[0];
    L.fill(0); R.fill(0);
    for (const o of this.owls) {
      if (!o.notes) {
        o.wait -= BLOCK_DT;
        if (o.wait > 0) continue;
        o.notes = this.song(o); o.t = 0; o.idx = 0;
      }
      for (let n = 0; n < L.length; n++) {
        o.t += 1 / SR;
        let note = o.notes[o.idx];
        while (note && o.t > note[0] + note[1]) note = o.notes[++o.idx];
        if (!note) break;
        if (o.t < note[0]) { o.lp.run(0); continue; }
        const x = (o.t - note[0]) / note[1];
        const f = o.f * (1 + 0.06 * Math.sin(Math.PI * x));          // slight rise and fall
        o.ph += TAU * f / SR;
        const env = Math.min(1, x / 0.12) * Math.min(1, (1 - x) / 0.35);
        const s = o.lp.run((Math.sin(o.ph) + 0.15 * Math.sin(2 * o.ph)) * env * env * note[2] * o.gain);
        L[n] += s * o.gl; R[n] += s * o.gr;
      }
      if (o.idx >= o.notes.length) { o.notes = null; o.wait = rr(10, 35) * (1.6 - 1.2 * a); }
    }
    return this.alive;
  }
}
registerProcessor('owl', OwlProcessor);

// A car on a road some distance away: it comes in from far, swells to a "woosh" while
// passing (closest point), and fades out the other way. The road is wet: on top of the tyre
// roar there is a smooth hiss of water spray. A little engine hum underneath; the
// doppler shift makes it all slide down slightly as it passes.
const CAR_SPAN = 320;                                 // heard from 320 m away
const SOUND_SPEED = 343;
class CarsProcessor extends AmbientProcessor {
  static get parameterDescriptors() { return AMOUNT_PARAM; }
  constructor() {
    super();
    this.cars = [];
    this.wait = rr(1, 4);                             // the first one comes soon
  }
  newCar() {
    return {
      v: rr(21, 32),                                  // 75 .. 115 km/h
      d0: rr(12, 35),                                 // distance from the road
      x: -CAR_SPAN, dir: Math.random() < 0.5 ? 1 : -1,
      level: rr(1.9, 2.5), g: 0,
      tire: new Pink(), rumble: new Brown(), ph: 0, f0: rr(70, 105),
      bp: new Biquad('bp', 800, 0.6), low: new Biquad('lp', 160, 0.7),
      spray: new Biquad('hp', 1600, 0.7), sprayBp: new Biquad('bp', 3200, 0.6), grain: new OnePole(6),
      air: [new Biquad('lp', 2000, 0.6), new Biquad('lp', 2000, 0.6)], gl: 0.7, gr: 0.7,
    };
  }
  process(inputs, outputs, params) {
    const L = outputs[0][0], R = outputs[0][1];
    const a = params.amount[0];
    L.fill(0); R.fill(0);
    this.wait -= BLOCK_DT;
    if (this.wait <= 0) {
      if (this.cars.length < 4) this.cars.push(this.newCar());
      this.wait = 60 * Math.pow(0.1, a) * rr(0.4, 1.6);   // mean gap 60 s .. 6 s
    }
    for (let k = this.cars.length - 1; k >= 0; k--) {
      const c = this.cars[k];
      c.x += c.v * BLOCK_DT;
      if (c.x > CAR_SPAN) { this.cars.splice(k, 1); continue; }
      const r = Math.hypot(c.x, c.d0);
      const near = c.d0 / r;                          // 1 at the closest point
      const edge = Math.min(1, (CAR_SPAN - Math.abs(c.x)) / 100);  // slow fade at the ends
      const g0 = c.g, g1 = Math.min(1, Math.pow(12 / r, 0.8)) * c.level * edge;   // gentle distance curve: small dynamic range
      const dop = SOUND_SPEED / (SOUND_SPEED + c.v * c.x / r);     // >1 coming, <1 going
      c.bp.set('bp', 650 * dop * (0.7 + 0.6 * near), 0.6);
      c.spray.set('hp', 1600 * dop, 0.7); c.sprayBp.set('bp', 3200 * dop, 0.6);
      const cut = 700 + 10000 * Math.pow(near, 1.5); // far = muffled
      c.air[0].set('lp', cut, 0.6); c.air[1].set('lp', cut * 1.05, 0.6);
      [c.gl, c.gr] = panGains(0.5 + 0.42 * c.dir * c.x / r);
      const fe = c.f0 * dop;
      for (let n = 0; n < L.length; n++) {
        const g = g0 + (g1 - g0) * n / L.length;
        c.ph += TAU * fe / SR;
        const engine = (Math.sin(c.ph) + 0.4 * Math.sin(2 * c.ph) + 0.2 * Math.sin(3 * c.ph)) * 0.02;
        const swell = 1 + 10 * c.grain.run(rnd());    // spray swells gently, no crackle
        const spray = c.sprayBp.run(c.spray.run(rnd())) * 0.38 * swell;
        const s = (c.bp.run(c.tire.next()) * 2.4 + c.low.run(c.rumble.next()) * 0.5 + spray + engine) * g;
        L[n] += c.air[0].run(s) * c.gl; R[n] += c.air[1].run(s) * c.gr;
      }
      c.g = g1;
    }
    return this.alive;
  }
}
registerProcessor('cars', CarsProcessor);
`);

  // Night air: frogs and owls get some reverb.
  const withSpace = (dryGain, wetGain) => (ctx, node, out) => {
    const dry = ctx.createGain(), wet = ctx.createGain(), space = A.space(ctx);
    dry.gain.value = dryGain; wet.gain.value = wetGain;
    node.connect(dry).connect(out);
    node.connect(space).connect(wet).connect(out);
    return { stop() { dry.disconnect(); space.disconnect(); wet.disconnect(); } };
  };

  A.registerWorkletSound({ id: 'crickets', label: 'Crickets', group: 'Night', processor: 'crickets',
    knob: { name: 'amount', label: 'Density', value: 0.5 } });
  A.registerWorkletSound({ id: 'frogs', label: 'Frogs', group: 'Night', processor: 'frogs',
    knob: { name: 'amount', label: 'Density', value: 0.5 }, connect: withSpace(0.85, 0.35) });
  A.registerWorkletSound({ id: 'owl', label: 'Owl', group: 'Night', processor: 'owl',
    knob: { name: 'amount', label: 'Activity', value: 0.5 }, connect: withSpace(0.7, 0.6) });
  A.registerWorkletSound({ id: 'cars', label: 'Cars', group: 'Night', processor: 'cars',
    knob: { name: 'amount', label: 'Frequency', value: 0.5 }, connect: withSpace(0.8, 0.42) });
})();
