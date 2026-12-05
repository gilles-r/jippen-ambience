/* Jippen Ambience · shared DSP toolkit
   Loaded once into the AudioWorklet scope, before every sound processor.
   Plain functions and small classes, so they could be ported to C later. */
(function () {
  'use strict';
  window.Ambience.addWorklet(`
const SR = sampleRate;
const TAU = Math.PI * 2;
const BLOCK_DT = 128 / SR;                          // seconds per render quantum
const rnd = () => Math.random() * 2 - 1;           // white, -1..1
const rr = (a, b) => a + Math.random() * (b - a);  // uniform a..b
const rexp = (k) => Math.pow(Math.random(), k);    // 0..1, mostly small for k > 1
const decayMul = (tau) => Math.exp(-1 / (tau * SR)); // per-sample multiplier for a time constant (s)
const panGains = (p) => [Math.cos(p * Math.PI / 2), Math.sin(p * Math.PI / 2)]; // p: 0 = left, 1 = right
const waitSamples = (ratePerSec) => Math.max(1, Math.round(-Math.log(1 - Math.random()) / ratePerSec * SR)); // Poisson gap

// Pink noise, Paul Kellet's refined filter. rms ~ 0.11
class Pink {
  constructor() { this.b = new Float64Array(7); }
  next() {
    const b = this.b, w = rnd();
    b[0] = 0.99886 * b[0] + w * 0.0555179;
    b[1] = 0.99332 * b[1] + w * 0.0750759;
    b[2] = 0.969 * b[2] + w * 0.153852;
    b[3] = 0.8665 * b[3] + w * 0.3104856;
    b[4] = 0.55 * b[4] + w * 0.5329522;
    b[5] = -0.7616 * b[5] - w * 0.016898;
    const p = b[0] + b[1] + b[2] + b[3] + b[4] + b[5] + b[6] + w * 0.5362;
    b[6] = w * 0.115926;
    return p * 0.0625;
  }
}

// Brown noise, leaky integrator. rms ~ 0.16
class Brown {
  constructor() { this.v = 0; }
  next() { this.v = (this.v + 0.02 * rnd()) / 1.02; return this.v * 2.8; }
}

// RBJ biquad (transposed direct form II). 'bp' has 0 dB peak gain.
class Biquad {
  constructor(type, f, q) { this.z1 = 0; this.z2 = 0; this.set(type || 'lp', f || 1000, q || 0.707); }
  set(type, f, q) {
    const w = TAU * Math.min(Math.max(f, 10), SR * 0.45) / SR;
    const cw = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
    let b0, b1, b2;
    if (type === 'lp') { b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; }
    else if (type === 'hp') { b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; }
    else { b0 = al; b1 = 0; b2 = -al; }
    this.type = type;
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0;
    this.a1 = -2 * cw / a0; this.a2 = (1 - al) / a0;
    return this;
  }
  run(x) {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }
}

// One-pole low-pass; hp(x) = x - lp(x).
class OnePole {
  constructor(f) { this.y = 0; this.set(f); }
  set(f) { this.a = 1 - Math.exp(-TAU * f / SR); return this; }
  run(x) { return (this.y += this.a * (x - this.y)); }
  hp(x) { return x - this.run(x); }
}

// Smooth random wander in 0..1. A new target every minP..maxP seconds, eased (cosine).
// Call tick() once per block.
class Drift {
  constructor(minP, maxP) {
    this.minP = minP; this.maxP = maxP;
    this.from = Math.random(); this.to = Math.random();
    this.len = rr(minP, maxP); this.t = Math.random() * this.len;
    this.value = this.from;
  }
  tick() {
    this.t += BLOCK_DT;
    if (this.t >= this.len) {
      this.from = this.to; this.to = Math.random();
      this.t -= this.len; this.len = rr(this.minP, this.maxP);
    }
    const k = 0.5 - 0.5 * Math.cos(Math.PI * this.t / this.len);
    return (this.value = this.from + (this.to - this.from) * k);
  }
}

// The usual single detail knob, as an AudioParam.
const AMOUNT_PARAM = [{ name: 'amount', defaultValue: 0.5, minValue: 0, maxValue: 1, automationRate: 'k-rate' }];

// Base class: every processor stops cleanly when the engine sends 'stop'.
class AmbientProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.alive = true;
    this.port.onmessage = (e) => { if (e.data === 'stop') this.alive = false; };
  }
}
`);
})();
