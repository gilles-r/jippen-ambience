/* Jippen Ambience · rain
   Bed: pink noise, band-limited, slowly breathing.
   Drops: hundreds to thousands of tiny noise ticks per second, random level and position.
   Plinks: a few drops land in water: a short sine that rises in pitch (a bubble).
   Knob 'amount' = intensity (drizzle .. downpour). */
(function () {
  'use strict';
  const A = window.Ambience;

  A.addWorklet(`
class RainProcessor extends AmbientProcessor {
  static get parameterDescriptors() {
    return [{ name: 'amount', defaultValue: 0.5, minValue: 0, maxValue: 1, automationRate: 'k-rate' }];
  }
  constructor() {
    super();
    this.bed = [0, 1].map(() => ({ n: new Pink(), hp: new Biquad('hp', 500, 0.7), lp: new Biquad('lp', 7000, 0.7) }));
    this.dropTone = [new OnePole(5000), new OnePole(5000)];
    this.breath = new Drift(2, 6);
    this.voices = [];
    this.wait = 1;
  }
  spawn(i) {
    if (this.voices.length >= 96) return;
    const [gl, gr] = panGains(Math.random());
    if (Math.random() < 0.06) {
      // plink: rising sine, 1.2-3.5 kHz, ~3-10 ms
      const f = rr(1200, 3500);
      this.voices.push({ plink: true, amp: rexp(2) * 0.12 * (0.5 + i), d: decayMul(rr(0.003, 0.01)),
        ph: 0, f, df: f * rr(20, 60) / SR, gl, gr });
    } else {
      // tick: decaying noise burst, 0.3-1.5 ms
      this.voices.push({ plink: false, amp: rexp(3) * 0.5, d: decayMul(rr(0.0003, 0.0015)), gl, gr });
    }
  }
  process(inputs, outputs, params) {
    const out = outputs[0], L = out[0], R = out[1];
    const i = params.amount[0];
    const rate = 250 + 3000 * i * i;
    const bedGain = (0.6 + 1.5 * i) * (0.85 + 0.3 * this.breath.tick());
    const dropGain = 0.8 + 0.5 * i;
    for (let n = 0; n < L.length; n++) {
      if (--this.wait <= 0) { this.spawn(i); this.wait = waitSamples(rate); }
      let dl = 0, dr = 0;
      for (let v = this.voices.length - 1; v >= 0; v--) {
        const o = this.voices[v];
        let s;
        if (o.plink) { o.ph += TAU * o.f / SR; o.f += o.df; s = Math.sin(o.ph) * o.amp; }
        else s = rnd() * o.amp;
        dl += s * o.gl; dr += s * o.gr;
        o.amp *= o.d;
        if (o.amp < 1e-4) { this.voices[v] = this.voices[this.voices.length - 1]; this.voices.pop(); }
      }
      const b0 = this.bed[0], b1 = this.bed[1];
      L[n] = b0.lp.run(b0.hp.run(b0.n.next())) * bedGain + this.dropTone[0].run(dl) * dropGain;
      R[n] = b1.lp.run(b1.hp.run(b1.n.next())) * bedGain + this.dropTone[1].run(dr) * dropGain;
    }
    return this.alive;
  }
}
registerProcessor('rain', RainProcessor);
`);

  A.registerWorkletSound({ id: 'rain', label: 'Rain', hint: 'Steady shower', group: 'Weather', processor: 'rain', knob: { name: 'amount', label: 'Intensity', value: 0.5 } });
})();
