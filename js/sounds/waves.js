/* Jippen Ambience · waves
   A low surf bed, plus waves every ~6-13 s. Each wave: swell (noise, low-pass opening up),
   crash, then a long wash with foam hiss. Waves can overlap and land at different spots.
   Knob 'amount' = size (lapping .. big surf). */
(function () {
  'use strict';
  const A = window.Ambience;

  A.addWorklet(`
class WavesProcessor extends AmbientProcessor {
  static get parameterDescriptors() {
    return [{ name: 'amount', defaultValue: 0.5, minValue: 0, maxValue: 1, automationRate: 'k-rate' }];
  }
  constructor() {
    super();
    this.bed = [0, 1].map(() => ({ n: new Brown(), lp: new Biquad('lp', 350, 0.7) }));
    this.waves = [];
    this.next = 0.3;                              // seconds until the next wave
    this.first = true;
  }
  newWave(size) {
    const T = rr(5, 8) * (0.8 + 0.5 * size);
    const pan = rr(0.2, 0.8), spread = rr(0.25, 0.45);
    const w = {
      t: this.first ? T * 0.25 : 0,               // the first wave starts mid-swell, so sound comes right away
      rise: T * rr(0.3, 0.42),
      wash: rr(1.2, 2.2) * (0.8 + 0.4 * size),
      amp: rr(0.55, 1) * (0.5 + 0.5 * size),
      bright: rr(0.6, 1),
      ch: [0, 1].map((c) => ({
        n: new Pink(), lp: new Biquad('lp', 300, 0.6),
        foamLp: new OnePole(2500),
        g: panGains(Math.min(1, Math.max(0, pan + (c ? spread : -spread))))[c],
      })),
    };
    this.first = false;
    this.waves.push(w);
  }
  process(inputs, outputs, params) {
    const out = outputs[0], L = out[0], R = out[1];
    const size = params.amount[0];
    this.next -= BLOCK_DT;
    if (this.next <= 0 && this.waves.length < 3) {
      this.newWave(size);
      this.next = rr(6, 11) * (0.85 + 0.35 * size);
    }
    const bedGain = 0.1 + 0.1 * size;
    for (let n = 0; n < L.length; n++) {
      L[n] = this.bed[0].lp.run(this.bed[0].n.next()) * bedGain;
      R[n] = this.bed[1].lp.run(this.bed[1].n.next()) * bedGain;
    }
    for (let k = this.waves.length - 1; k >= 0; k--) {
      const w = this.waves[k];
      w.t += BLOCK_DT;
      // envelope: quadratic swell, exponential wash
      const after = w.t - w.rise;
      const body = after < 0 ? Math.pow(w.t / w.rise, 2) : Math.exp(-after / w.wash);
      const foam = after < 0 ? 0.15 * Math.pow(w.t / w.rise, 4) : Math.exp(-after / (w.wash * 1.4)) * Math.min(1, after / 0.5);
      if (after > w.wash * 6) { this.waves.splice(k, 1); continue; }
      const fc = 200 + body * (900 + 3200 * size) * w.bright;
      const bodyGain = body * w.amp * 2.6, foamGain = foam * w.amp * 0.8;
      for (let c = 0; c < 2; c++) {
        const o = w.ch[c], buf = out[c];
        o.lp.set('lp', fc, 0.6);
        for (let n = 0; n < buf.length; n++) {
          const x = o.n.next();
          buf[n] += (o.lp.run(x) * bodyGain + o.foamLp.hp(rnd() * 0.25) * foamGain) * o.g;
        }
      }
    }
    return this.alive;
  }
}
registerProcessor('waves', WavesProcessor);
`);

  A.registerWorkletSound({ id: 'waves', label: 'Waves', hint: 'Shore break', group: 'Nature', processor: 'waves', knob: { name: 'amount', label: 'Size', value: 0.5 } });
})();
