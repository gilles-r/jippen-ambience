/* Jippen Ambience · thunder (soft: distant rolls, no cracks)
   Every 15-70 s a storm event: 2-5 overlapping rolls of low-passed brown noise, each with a
   slow rise and a long tail, plus a deep sub layer. Two layers of irregular movement make it
   rumble: a slow swell and a fast grumble. It drifts across the stereo field as if it rolls
   over the sky. The first one comes a few seconds after the fader goes up.
   Knob 'amount' = activity: how often, and a little closer (brighter, louder) when higher. */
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
    this.ch = [0, 1].map(() => ({
      n: new Brown(), lp: new Biquad('lp', 250, 0.6),
      sub: new Brown(), subLp: new Biquad('lp', 70, 0.7),
    }));
    this.flutter = new Drift(0.12, 0.45);
    this.grumble = new Drift(0.03, 0.1);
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
      amp: rr(0.6, 1) * (0.75 + 0.45 * a),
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
    const fl = (0.5 + 0.5 * this.flutter.tick()) * (0.55 + 0.45 * this.grumble.tick());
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
    const g = 1.9 * fl;
    const cut = fc * (0.7 + 0.6 * Math.min(1, env));     // louder moments are a bit brighter
    this.ch[0].lp.set('lp', cut, 0.6);
    this.ch[1].lp.set('lp', cut, 0.6);
    for (let n = 0; n < L.length; n++) {
      const c0 = this.ch[0], c1 = this.ch[1];
      L[n] = (c0.lp.run(c0.n.next()) + c0.subLp.run(c0.sub.next()) * 1.4) * gl * g;
      R[n] = (c1.lp.run(c1.n.next()) + c1.subLp.run(c1.sub.next()) * 1.4) * gr * g;
    }
    return this.alive;
  }
}
registerProcessor('thunder', ThunderProcessor);
`);

  A.registerWorkletSound({ id: 'thunder', label: 'Thunder', group: 'Weather', processor: 'thunder', knob: { name: 'amount', label: 'Activity', value: 0.5 } });
})();
