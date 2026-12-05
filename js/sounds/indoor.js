/* Jippen Ambience · indoor & travel: window rain, fan, clock, purr, train, airplane
   Window    rain against glass: close, dull taps on the pane plus the rain outside, muffled.
             Knob: intensity.
   Fan       air with a soft pulse at the blade rate and a little motor hum. Knob: speed.
   Clock     soft tick-tock. Knob: size (small fast ticker .. slow pendulum clock).
   Purr      a cat purring: pulses at ~25/s, on the in- and out-breath. Knob: size (pitch).
   Train     inside a carriage: low rumble plus "da-dum ... da-dum" from rail joints, paced
             by the speed. Knob: speed.
   Airplane  cabin roar: steady broad noise with a faint engine drone. Knob: tone. */
(function () {
  'use strict';
  const A = window.Ambience;

  A.addWorklet(`
class WindowRainProcessor extends AmbientProcessor {
  static get parameterDescriptors() { return AMOUNT_PARAM; }
  constructor() {
    super();
    this.bed = [0, 1].map(() => ({ n: new Pink(), lp: new Biquad('lp', 1400, 0.7) }));
    this.voices = [];
    this.wait = 1;
  }
  process(inputs, outputs, params) {
    const L = outputs[0][0], R = outputs[0][1];
    const i = params.amount[0];
    const rate = 15 + 110 * i;
    const bedG = 0.45 + 0.8 * i;
    for (let n = 0; n < L.length; n++) {
      if (--this.wait <= 0) {
        this.wait = waitSamples(rate);
        if (this.voices.length < 40) {
          const [gl, gr] = panGains(Math.random());
          // a tap: low knock on the glass plus a short tick
          this.voices.push({ ph: 0, f: rr(250, 700), amp: rexp(2) * 0.28, d: decayMul(rr(0.006, 0.015)),
            tick: rexp(2) * 0.12, td: decayMul(0.0008), gl, gr });
        }
      }
      let l = 0, r = 0;
      for (let v = this.voices.length - 1; v >= 0; v--) {
        const o = this.voices[v];
        o.ph += TAU * o.f / SR;
        const s = Math.sin(o.ph) * o.amp + rnd() * o.tick;
        l += s * o.gl; r += s * o.gr;
        o.amp *= o.d; o.tick *= o.td;
        if (o.amp < 1e-4) { this.voices[v] = this.voices[this.voices.length - 1]; this.voices.pop(); }
      }
      L[n] = this.bed[0].lp.run(this.bed[0].n.next()) * bedG + l;
      R[n] = this.bed[1].lp.run(this.bed[1].n.next()) * bedG + r;
    }
    return this.alive;
  }
}
registerProcessor('window-rain', WindowRainProcessor);

class FanProcessor extends AmbientProcessor {
  static get parameterDescriptors() { return AMOUNT_PARAM; }
  constructor() {
    super();
    this.ch = [0, 1].map(() => ({ n: new Pink(), lp: new Biquad('lp', 1500, 0.6), hp: new OnePole(60) }));
    this.blade = 0; this.hum = 0;
  }
  process(inputs, outputs, params) {
    const L = outputs[0][0], R = outputs[0][1];
    const sp = params.amount[0];
    const bladeHz = 14 + 26 * sp;                    // blade passes per second
    const cut = 700 + 2300 * sp;
    const g = 0.9 + 0.9 * sp;
    for (const o of this.ch) o.lp.set('lp', cut, 0.6);
    for (let n = 0; n < L.length; n++) {
      this.blade += TAU * bladeHz / SR;
      this.hum += TAU * 100 / SR;                    // motor hum (mains-ish)
      const puls = 0.85 + 0.15 * Math.sin(this.blade);
      const hum = Math.sin(this.hum) * 0.006;
      for (let c = 0; c < 2; c++) {
        const o = this.ch[c];
        const s = o.hp.hp(o.lp.run(o.n.next())) * g * puls + hum;
        (c ? R : L)[n] = s;
      }
    }
    return this.alive;
  }
}
registerProcessor('fan', FanProcessor);

class ClockProcessor extends AmbientProcessor {
  static get parameterDescriptors() { return AMOUNT_PARAM; }
  constructor() {
    super();
    this.t = 0; this.tock = false; this.burst = 0;
    this.voices = [];
    this.body = [new Biquad('bp', 1000, 8), new Biquad('bp', 1000, 8)];
    this.click = [new Biquad('bp', 3000, 4), new Biquad('bp', 3000, 4)];
  }
  process(inputs, outputs, params) {
    const L = outputs[0][0], R = outputs[0][1];
    const size = params.amount[0];
    const interval = 1 / (4 - 3 * size);             // 4 ticks/s (small) .. 1 tick/s (pendulum)
    const bodyF = 1600 - 900 * size;
    for (let n = 0; n < L.length; n++) {
      this.t += 1 / SR;
      let ex = 0;
      if (this.t >= interval) {
        this.t -= interval;
        this.tock = !this.tock;
        ex = this.tock ? 0.8 : 1;                    // tock is a touch softer and lower
        const f = bodyF * (this.tock ? 0.88 : 1);
        this.body[0].set('bp', f, 8); this.body[1].set('bp', f * 1.01, 8);
        this.burst = 1;
      }
      // excitation: a 1.5 ms noise burst
      let x = 0;
      if (this.burst > 0) { x = rnd() * this.burst * ex; this.burst -= 1 / (0.0015 * SR); }
      const gain = 0.5 + 0.4 * size;
      L[n] = (this.body[0].run(x) * 21 + this.click[0].run(x) * 5) * gain;
      R[n] = (this.body[1].run(x) * 21 + this.click[1].run(x) * 5) * gain * 0.9;
    }
    return this.alive;
  }
}
registerProcessor('clock', ClockProcessor);

class PurrProcessor extends AmbientProcessor {
  static get parameterDescriptors() { return AMOUNT_PARAM; }
  constructor() {
    super();
    this.breath = 0; this.breathLen = rr(1.8, 2.6);
    this.pulse = 0;
    this.form = new Biquad('bp', 300, 1.5);
    this.lp = new Biquad('lp', 700, 0.7);
    this.env = 0;
    this.burst = 0;
  }
  process(inputs, outputs, params) {
    const L = outputs[0][0], R = outputs[0][1];
    const size = params.amount[0];
    const rate = 29 - 8 * size;                      // pulses per second
    this.form.set('bp', 380 - 160 * size, 1.5);
    for (let n = 0; n < L.length; n++) {
      // breathing: inhale 40%, exhale 60%, a short quiet turn between them
      this.breath += 1 / SR;
      if (this.breath >= this.breathLen) { this.breath -= this.breathLen; this.breathLen = rr(1.8, 2.6); }
      const x = this.breath / this.breathLen;
      const inhale = x < 0.4;
      const local = inhale ? x / 0.4 : (x - 0.4) / 0.6;
      const target = Math.pow(Math.sin(Math.PI * local), 0.6) * (inhale ? 0.7 : 1);
      this.env += (target - this.env) * 0.002;
      this.pulse += (rate * (inhale ? 1.06 : 1)) / SR;
      if (this.pulse >= 1) { this.pulse -= 1; this.burst = 1; }
      const ex = rnd() * this.burst;
      this.burst *= 0.9965;                           // ~6 ms decay
      const s = this.lp.run(this.form.run(ex) * 2.2 + ex * 0.15) * this.env * 1.6;
      L[n] = s; R[n] = s;
    }
    return this.alive;
  }
}
registerProcessor('purr', PurrProcessor);

class TrainProcessor extends AmbientProcessor {
  static get parameterDescriptors() { return AMOUNT_PARAM; }
  constructor() {
    super();
    this.ch = [0, 1].map(() => ({ n: new Brown(), lp: new Biquad('lp', 140, 0.8), mid: new Pink(), midLp: new Biquad('lp', 900, 0.6) }));
    this.sway = new Drift(1, 3);
    this.t = 0;
    this.hits = [];
  }
  process(inputs, outputs, params) {
    const L = outputs[0][0], R = outputs[0][1];
    const v = 10 + 25 * params.amount[0];           // speed, m/s
    const joint = 25 / v;                            // a rail joint every 25 m
    const axle = 2.5 / v;                            // two axles per bogie
    const bogie = 15 / v;                            // the carriage's second bogie
    const sw = 0.85 + 0.15 * this.sway.tick();
    const rumbleG = (0.6 + 0.5 * (v - 10) / 25) * sw;
    for (let n = 0; n < L.length; n++) {
      const before = this.t;
      this.t += 1 / SR;
      if (this.t >= joint) this.t -= joint;
      // "da-dum" at each bogie: front bogie (2 axles), then rear bogie (2 axles)
      for (const at of [0, axle, bogie, bogie + axle]) {
        if ((before < at && this.t >= at) || (this.t < before && at === 0)) {
          if (this.hits.length < 8) this.hits.push({ ph: 0, f: rr(80, 110), amp: (at >= bogie ? 0.5 : 0.7) * rr(0.8, 1), d: decayMul(0.04), click: 0.12, cd: decayMul(0.006) });
        }
      }
      let h = 0;
      for (let k = this.hits.length - 1; k >= 0; k--) {
        const o = this.hits[k];
        o.ph += TAU * o.f / SR;
        h += Math.sin(o.ph) * o.amp + rnd() * o.click;
        o.amp *= o.d; o.click *= o.cd;
        if (o.amp < 1e-4) this.hits.splice(k, 1);
      }
      for (let c = 0; c < 2; c++) {
        const o = this.ch[c];
        (c ? R : L)[n] = (o.lp.run(o.n.next()) * rumbleG * 2.2 + o.midLp.run(o.mid.next()) * 0.35 * rumbleG + h * 0.5) * 0.42;
      }
    }
    return this.alive;
  }
}
registerProcessor('train', TrainProcessor);

class AirplaneProcessor extends AmbientProcessor {
  static get parameterDescriptors() { return AMOUNT_PARAM; }
  constructor() {
    super();
    this.ch = [0, 1].map(() => ({ b: new Brown(), p: new Pink(), lp: new Biquad('lp', 900, 0.6) }));
    this.e1 = 0; this.e2 = 0;
    this.breath = new Drift(4, 10);
  }
  process(inputs, outputs, params) {
    const L = outputs[0][0], R = outputs[0][1];
    const tone = params.amount[0];
    const cut = 400 + 1400 * tone;
    for (const o of this.ch) o.lp.set('lp', cut, 0.6);
    const g = 0.95 + 0.1 * this.breath.tick();
    for (let n = 0; n < L.length; n++) {
      this.e1 += TAU * 118 / SR; this.e2 += TAU * 118.7 / SR;   // two engines, slowly beating
      const drone = (Math.sin(this.e1) + Math.sin(this.e2)) * 0.006;
      for (let c = 0; c < 2; c++) {
        const o = this.ch[c];
        (c ? R : L)[n] = ((o.b.next() * 0.7 + o.lp.run(o.p.next()) * 1.4) * g + drone) * 0.5;
      }
    }
    return this.alive;
  }
}
registerProcessor('airplane', AirplaneProcessor);
`);

  const G = 'Indoor & travel';
  const sound = (id, label, processor, knobLabel) =>
    A.registerWorkletSound({ id, label, group: G, processor, knob: { name: 'amount', label: knobLabel, value: 0.5 } });
  sound('window', 'Window', 'window-rain', 'Intensity');
  sound('fan', 'Fan', 'fan', 'Speed');
  sound('clock', 'Clock', 'clock', 'Size');
  sound('purr', 'Purr', 'purr', 'Size');
  sound('train', 'Train', 'train', 'Speed');
  sound('airplane', 'Airplane', 'airplane', 'Tone');
})();
