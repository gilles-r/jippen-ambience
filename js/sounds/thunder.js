/* Jippen Ambience · thunder (always soft: distant rolls, no cracks)
   Every 15-70 s a storm event: 2-5 overlapping rolls of low-passed brown noise, each with a
   slow rise and a long tail, an irregular rumble on top, drifting across the stereo field
   as if it rolls over the sky. The first one comes a few seconds after the fader goes up.
   Knob 'amount' = activity: how often, and a little closer (brighter) when higher. */
(function () {
  'use strict';
  const A = window.Ambience;

  A.addWorklet(`
class ThunderProcessor extends AmbientProcessor {
  static get parameterDescriptors() {
    return [{ name: 'amount', defaultValue: 0.5, minValue: 0, maxValue: 1, automationRate: 'k-rate' }];
  }
  constructor() {
    super();
    this.ch = [0, 1].map(() => ({ n: new Brown(), lp: new Biquad('lp', 250, 0.6) }));
    this.flutter = new Drift(0.12, 0.45);
    this.events = [];
    this.next = rr(2, 5);
  }
  newEvent(a) {
    const rolls = [];
    let start = 0;
    const count = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < count; i++) {
      rolls.push({ start, attack: rr(0.4, 1.6), decay: rr(0.8, 2.5), amp: rr(0.4, 1) * (i ? 0.8 : 1) });
      start += rr(0.5, 2.2);
    }
    const end = start + 12;
    const p0 = rr(0.15, 0.85);
    this.events.push({
      t: 0, rolls, end,
      p0, p1: Math.min(0.95, Math.max(0.05, p0 + rr(-0.5, 0.5))),
      fc: rr(140, 260) * (1 + 0.8 * a),       // distance: darker = further away
      amp: rr(0.6, 1) * (0.85 + 0.15 * a),
    });
  }
  process(inputs, outputs, params) {
    const out = outputs[0], L = out[0], R = out[1];
    const a = params.amount[0];
    this.next -= BLOCK_DT;
    if (this.next <= 0) {
      if (this.events.length < 2) this.newEvent(a);
      this.next = (70 - 55 * a) * rr(0.6, 1.4);
    }
    const fl = 0.55 + 0.45 * this.flutter.tick();
    let env = 0, fc = 200, gl = 0, gr = 0;
    for (let k = this.events.length - 1; k >= 0; k--) {
      const e = this.events[k];
      e.t += BLOCK_DT;
      if (e.t > e.end) { this.events.splice(k, 1); continue; }
      let s = 0;
      for (const r of e.rolls) {
        const t = e.t - r.start;
        if (t <= 0) continue;
        s += r.amp * (t < r.attack ? Math.pow(t / r.attack, 2) : Math.exp(-(t - r.attack) / r.decay));
      }
      s *= e.amp;
      const [pl, pr] = panGains(e.p0 + (e.p1 - e.p0) * Math.min(1, e.t / e.end));
      gl += s * pl; gr += s * pr;
      if (s > env) { env = s; fc = e.fc; }
    }
    const g = 1.25 * fl;   // soft cap: the loudest roll stays below steady sounds like pink noise
    const cut = fc * (0.7 + 0.6 * Math.min(1, env));     // louder moments are a bit brighter
    this.ch[0].lp.set('lp', cut, 0.6);
    this.ch[1].lp.set('lp', cut, 0.6);
    for (let n = 0; n < L.length; n++) {
      L[n] = this.ch[0].lp.run(this.ch[0].n.next()) * gl * g;
      R[n] = this.ch[1].lp.run(this.ch[1].n.next()) * gr * g;
    }
    return this.alive;
  }
}
registerProcessor('thunder', ThunderProcessor);
`);

  A.registerWorkletSound({ id: 'thunder', label: 'Thunder', hint: 'Distant, soft', group: 'Weather', processor: 'thunder', knob: { name: 'amount', label: 'Activity', value: 0.5 } });
})();
