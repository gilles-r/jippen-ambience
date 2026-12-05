/* Jippen Ambience · sci-fi & tonal: ship hum, reactor, static, singing bowl, drone
   Tonal sounds share a key with the chimes (C), so they sound good together.
   Ship hum  low engine tone (a few harmonics, slowly beating) plus air vents. Knob: pitch.
   Reactor   deep drone that pulses, a faint electric whine and buzz. Knob: pulse (rate/depth).
   Static    radio-band hiss that fades in and out, crackles, and now and then a faint
             whistle as if tuning. Knob: crackle.
   Bowl      singing bowl struck every 15-40 s; split overtones give the slow "wah-wah".
             Knob: pitch (G3 .. G4 range around C4).
   Drone     soft pad: root, fifth and octave on C, detuned saws through a slowly moving
             low-pass. Knob: color (dark .. bright). */
(function () {
  'use strict';
  const A = window.Ambience;

  A.addWorklet(`
class ShipHumProcessor extends AmbientProcessor {
  static get parameterDescriptors() { return AMOUNT_PARAM; }
  constructor() {
    super();
    this.ph = [0, 0];
    this.vent = [0, 1].map(() => ({ n: new Pink(), lp: new Biquad('lp', 1800, 0.6) }));
    this.lp = [new Biquad('lp', 320, 0.8), new Biquad('lp', 320, 0.8)];
    this.wob = new Drift(3, 8);
  }
  process(inputs, outputs, params) {
    const L = outputs[0][0], R = outputs[0][1];
    const f0 = 41.2 * Math.pow(2, params.amount[0]);       // E1 .. E2
    const cut = 250 + 150 * this.wob.tick();
    this.lp[0].set('lp', cut, 0.8); this.lp[1].set('lp', cut * 1.05, 0.8);
    for (let n = 0; n < L.length; n++) {
      this.ph[0] += TAU * f0 / SR;
      this.ph[1] += TAU * f0 * 1.004 / SR;                 // slow beating between two "engines"
      for (let c = 0; c < 2; c++) {
        const p = this.ph[c];
        const tone = Math.sin(p) + 0.5 * Math.sin(2 * p) + 0.3 * Math.sin(3 * p) + 0.15 * Math.sin(5 * p);
        const v = this.vent[c];
        (c ? R : L)[n] = this.lp[c].run(tone) * 0.09 + v.lp.run(v.n.next()) * 0.2;
      }
    }
    return this.alive;
  }
}
registerProcessor('ship-hum', ShipHumProcessor);

class ReactorProcessor extends AmbientProcessor {
  static get parameterDescriptors() { return AMOUNT_PARAM; }
  constructor() {
    super();
    this.ph = 0; this.lfo = 0; this.whine = 0; this.buzz = 0;
    this.buzzBp = [new Biquad('bp', 900, 3), new Biquad('bp', 1100, 3)];
    this.whineF = new Drift(4, 12);
  }
  process(inputs, outputs, params) {
    const L = outputs[0][0], R = outputs[0][1];
    const a = params.amount[0];
    const rate = 0.15 + 1.6 * a, depth = 0.25 + 0.55 * a;
    const wf = 4200 + 1200 * this.whineF.tick();
    for (let n = 0; n < L.length; n++) {
      this.ph += TAU * 55 / SR;
      this.lfo += TAU * rate / SR;
      this.whine += TAU * wf / SR;
      this.buzz += 120 / SR; if (this.buzz >= 1) this.buzz -= 1;
      const pulse = 1 - depth * (0.5 + 0.5 * Math.cos(this.lfo));
      const drone = (Math.sin(this.ph) + 0.35 * Math.sin(3 * this.ph) + 0.2 * Math.sin(2 * this.ph)) * pulse * 0.14;
      const whine = Math.sin(this.whine) * 0.004;
      const sq = this.buzz < 0.5 ? 1 : -1;
      L[n] = drone + whine + this.buzzBp[0].run(sq) * 0.03 * pulse;
      R[n] = drone + whine * 0.7 + this.buzzBp[1].run(sq) * 0.03 * pulse;
    }
    return this.alive;
  }
}
registerProcessor('reactor', ReactorProcessor);

class StaticProcessor extends AmbientProcessor {
  static get parameterDescriptors() { return AMOUNT_PARAM; }
  constructor() {
    super();
    this.bp = [new Biquad('bp', 1500, 0.5), new Biquad('bp', 1500, 0.5)];
    this.fade = new Drift(1.5, 6);
    this.tune = new Drift(2, 7);
    this.whistle = 0;
    this.whistleOn = 0;
    this.crack = [];
    this.wait = 1;
  }
  process(inputs, outputs, params) {
    const L = outputs[0][0], R = outputs[0][1];
    const a = params.amount[0];
    const level = 0.35 + 0.65 * this.fade.tick();
    const tune = this.tune.tick();
    // a whistle appears now and then, sliding as if someone is tuning
    const wantWhistle = tune > 0.75 ? (tune - 0.75) * 4 : 0;
    this.whistleOn += (wantWhistle - this.whistleOn) * 0.05;
    const wf = 600 + 1500 * tune;
    for (let n = 0; n < L.length; n++) {
      if (--this.wait <= 0) {
        this.wait = waitSamples(2 + 40 * a * a);
        if (this.crack.length < 16) this.crack.push({ amp: rexp(2) * (0.3 + 0.4 * a), d: decayMul(rr(0.0003, 0.002)), pan: Math.random() });
      }
      let cl = 0, cr = 0;
      for (let k = this.crack.length - 1; k >= 0; k--) {
        const o = this.crack[k];
        const s = rnd() * o.amp;
        cl += s * (1 - o.pan); cr += s * o.pan;
        o.amp *= o.d;
        if (o.amp < 1e-4) this.crack.splice(k, 1);
      }
      this.whistle += TAU * wf / SR;
      const w = Math.sin(this.whistle) * 0.03 * this.whistleOn;
      L[n] = this.bp[0].run(rnd()) * 0.5 * level + cl + w;
      R[n] = this.bp[1].run(rnd()) * 0.5 * level + cr + w;
    }
    return this.alive;
  }
}
registerProcessor('static', StaticProcessor);

// Singing bowl: modal ratios and ring times; each mode is a slightly split pair (beating).
const BOWL_MODES = [[1, 1, 18], [2.71, 0.5, 9], [5.15, 0.25, 4], [8.1, 0.1, 2]];
class BowlProcessor extends AmbientProcessor {
  static get parameterDescriptors() { return AMOUNT_PARAM; }
  constructor() {
    super();
    this.modes = [];
    for (const [ratio, amp, ring] of BOWL_MODES) {
      for (const split of [-1, 1]) {
        this.modes.push({ ratio, split, amp: amp * 0.5, d: decayMul(ring / 6.9), x: 1, y: 0, c: 1, s: 0, env: 0, target: 0 });
      }
    }
    this.wait = Math.round(0.6 * SR);
  }
  strike(pitch) {
    const f0 = 261.63 * pitch;                            // C4, moved by the knob
    const vel = rr(0.6, 1);
    for (const m of this.modes) {
      const f = f0 * m.ratio + m.split * rr(0.4, 1.2) * m.ratio;  // split pair: slow beating
      const w = TAU * Math.min(f, SR * 0.45) / SR;
      m.c = Math.cos(w); m.s = Math.sin(w);
      m.target = m.target * 0.5 + vel * m.amp;
    }
  }
  process(inputs, outputs, params) {
    const L = outputs[0][0], R = outputs[0][1];
    const pitch = Math.pow(2, (params.amount[0] - 0.5) * 1.17);   // about ±7 semitones (G3 .. G4)
    this.wait -= L.length;
    if (this.wait <= 0) { this.strike(pitch); this.wait = Math.round(rr(15, 40) * SR); }
    L.fill(0); R.fill(0);
    for (let k = 0; k < this.modes.length; k++) {
      const m = this.modes[k];
      if (m.target < 1e-5 && m.env < 1e-5) continue;
      let { x, y, c, s, env, target, d } = m;
      const right = k % 2;                                // the two halves of a pair sit apart
      for (let n = 0; n < L.length; n++) {
        const nx = x * c - y * s; y = x * s + y * c; x = nx;
        target *= d;
        env += (target - env) * 0.004;                    // soft mallet: ~5 ms attack
        const v = y * env * 0.28;
        if (right) R[n] += v; else L[n] += v;
        (right ? L : R)[n] += v * 0.6;
      }
      const kk = 1 / Math.hypot(x, y);
      m.x = x * kk; m.y = y * kk; m.env = env; m.target = target;
    }
    return this.alive;
  }
}
registerProcessor('bowl', BowlProcessor);

class DroneProcessor extends AmbientProcessor {
  static get parameterDescriptors() { return AMOUNT_PARAM; }
  constructor() {
    super();
    // C2, G2, C3; three slightly detuned saws each
    this.voices = [];
    for (const [f, amp] of [[65.41, 1], [98.0, 0.7], [130.81, 0.6]]) {
      for (const det of [-0.12, 0, 0.13]) this.voices.push({ f: f * Math.pow(2, det / 12), ph: Math.random(), amp: amp / 3, pan: Math.random() });
    }
    this.lp = [new Biquad('lp', 600, 0.9), new Biquad('lp', 600, 0.9)];
    this.move = new Drift(5, 14);
  }
  process(inputs, outputs, params) {
    const L = outputs[0][0], R = outputs[0][1];
    const color = params.amount[0];
    const cut = (250 + 1600 * color * color) * (0.75 + 0.5 * this.move.tick());
    this.lp[0].set('lp', cut, 0.9); this.lp[1].set('lp', cut * 1.08, 0.9);
    for (let n = 0; n < L.length; n++) {
      let l = 0, r = 0;
      for (const v of this.voices) {
        v.ph += v.f / SR; if (v.ph >= 1) v.ph -= 1;
        const s = (2 * v.ph - 1) * v.amp;
        l += s * (1 - v.pan); r += s * v.pan;
      }
      L[n] = this.lp[0].run(l) * 0.32;
      R[n] = this.lp[1].run(r) * 0.32;
    }
    return this.alive;
  }
}
registerProcessor('drone', DroneProcessor);
`);

  const G = 'Sci-fi & tonal';
  const withSpace = (dryGain, wetGain) => (ctx, node, out) => {
    const dry = ctx.createGain(), wet = ctx.createGain(), space = A.space(ctx);
    dry.gain.value = dryGain; wet.gain.value = wetGain;
    node.connect(dry).connect(out);
    node.connect(space).connect(wet).connect(out);
    return { stop() { dry.disconnect(); space.disconnect(); wet.disconnect(); } };
  };
  const sound = (id, label, processor, knobLabel, connect) =>
    A.registerWorkletSound({ id, label, group: G, processor, connect, knob: { name: 'amount', label: knobLabel, value: 0.5 } });
  sound('shiphum', 'Ship hum', 'ship-hum', 'Pitch');
  sound('reactor', 'Reactor', 'reactor', 'Pulse');
  sound('static', 'Static', 'static', 'Crackle');
  sound('bowl', 'Bowl', 'bowl', 'Pitch', withSpace(0.8, 0.45));
  sound('drone', 'Drone', 'drone', 'Color');
})();
