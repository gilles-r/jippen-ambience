/* Jippen Ambience · river
   Rushing: band-passed noise with fast, irregular turbulence, plus low rumble.
   Babbling: many small bubbles (short sines that rise in pitch), random position.
   Knob 'amount' = flow (trickle .. rapid). */
(function () {
  'use strict';
  const A = window.Ambience;

  A.addWorklet(`
class RiverProcessor extends AmbientProcessor {
  static get parameterDescriptors() {
    return [{ name: 'amount', defaultValue: 0.5, minValue: 0, maxValue: 1, automationRate: 'k-rate' }];
  }
  constructor() {
    super();
    this.ch = [0, 1].map(() => ({
      rush: new Biquad('bp', 900, 0.8),
      rumble: new Brown(), rumbleLp: new Biquad('lp', 180, 0.7),
      turb: new Drift(0.08, 0.35),
    }));
    this.voices = [];
    this.wait = 1;
  }
  spawn(flow) {
    if (this.voices.length >= 64) return;
    // more small (high) bubbles than big (low) ones; bigger bubbles ring longer
    const size = rexp(1.6);
    const f = 1800 - 1400 * size;
    const [gl, gr] = panGains(rr(0.1, 0.9));
    this.voices.push({ ph: 0, f, df: f * rr(15, 45) / SR, amp: rr(0.3, 1) * 0.1 * (0.6 + 0.6 * flow),
      d: decayMul(0.004 + 0.012 * size), gl, gr });
  }
  process(inputs, outputs, params) {
    const out = outputs[0], L = out[0], R = out[1];
    const flow = params.amount[0];
    const rate = 30 + 220 * flow;
    for (let c = 0; c < 2; c++) {
      const o = this.ch[c], buf = out[c];
      o.rush.set('bp', 500 + 700 * flow, 0.8);
      const level = (0.7 + 0.5 * flow) * (0.7 + 0.3 * o.turb.tick());
      for (let n = 0; n < buf.length; n++) {
        buf[n] = o.rush.run(rnd()) * 0.55 * level + o.rumbleLp.run(o.rumble.next()) * (0.3 + 0.4 * flow);
      }
    }
    for (let n = 0; n < L.length; n++) {
      if (--this.wait <= 0) { this.spawn(flow); this.wait = waitSamples(rate); }
      let l = 0, r = 0;
      for (let v = this.voices.length - 1; v >= 0; v--) {
        const o = this.voices[v];
        o.ph += TAU * o.f / SR; o.f += o.df;
        const s = Math.sin(o.ph) * o.amp;
        l += s * o.gl; r += s * o.gr;
        o.amp *= o.d;
        if (o.amp < 1e-4) { this.voices[v] = this.voices[this.voices.length - 1]; this.voices.pop(); }
      }
      L[n] += l; R[n] += r;
    }
    return this.alive;
  }
}
registerProcessor('river', RiverProcessor);
`);

  A.registerWorkletSound({ id: 'river', label: 'River', hint: 'Mountain brook', group: 'Nature', processor: 'river', knob: { name: 'amount', label: 'Flow', value: 0.5 } });
})();
