/* Jippen Ambience · fireplace
   Roar: low brown noise, flickering. Flames: soft band of noise that licks up and down.
   Hiss: faint high noise. Crackles: clusters of tiny clicks from one spot in the fire.
   Pops: now and then a soft thump. Nothing loud or sudden.
   Knob 'amount' = size (embers .. big fire). */
(function () {
  'use strict';
  const A = window.Ambience;

  A.addWorklet(`
class FireProcessor extends AmbientProcessor {
  static get parameterDescriptors() {
    return [{ name: 'amount', defaultValue: 0.5, minValue: 0, maxValue: 1, automationRate: 'k-rate' }];
  }
  constructor() {
    super();
    this.ch = [0, 1].map(() => ({
      roar: new Brown(), roarLp: new Biquad('lp', 160, 0.7),
      flame: new Pink(), flameBp: new Biquad('bp', 500, 0.7),
      hiss: new OnePole(4000),
      clickHp: new OnePole(1500),
      flick: new Drift(0.15, 0.8),
    }));
    this.flare = new Drift(1.5, 5);
    this.clicks = [];
    this.clusters = [];
    this.waitCluster = 1;
    this.waitPop = waitSamples(0.3);
  }
  process(inputs, outputs, params) {
    const out = outputs[0], L = out[0], R = out[1];
    const size = params.amount[0];
    const flare = this.flare.tick();
    for (let c = 0; c < 2; c++) {
      const o = this.ch[c], buf = out[c];
      const fl = o.flick.tick();
      const roarG = (0.5 + 0.6 * size) * (0.7 + 0.3 * flare);
      const flameG = (0.15 + 0.35 * size) * fl * fl * (0.5 + 0.5 * flare);
      const hissG = 0.05 + 0.04 * fl;
      o.flameBp.set('bp', 350 + 400 * fl, 0.7);
      for (let n = 0; n < buf.length; n++) {
        buf[n] = o.roarLp.run(o.roar.next()) * roarG
               + o.flameBp.run(o.flame.next()) * flameG
               + o.hiss.hp(rnd()) * hissG;
      }
    }
    const clusterRate = 1 + 6 * size;
    for (let n = 0; n < L.length; n++) {
      // a cluster = a burst of 1-12 clicks, 2-40 ms apart, from one spot
      if (--this.waitCluster <= 0) {
        this.waitCluster = waitSamples(clusterRate);
        if (this.clusters.length < 6) this.clusters.push({ left: 1 + Math.floor(rexp(2.2) * 12), wait: 1, pan: rr(0.15, 0.85), loud: rr(0.3, 1) });
      }
      for (let k = this.clusters.length - 1; k >= 0; k--) {
        const cl = this.clusters[k];
        if (--cl.wait > 0) continue;
        if (this.clicks.length < 48) {
          const [gl, gr] = panGains(Math.min(1, Math.max(0, cl.pan + rr(-0.05, 0.05))));
          this.clicks.push({ amp: rexp(2) * 0.55 * cl.loud * (0.6 + 0.4 * size), d: decayMul(rr(0.0001, 0.0006)), gl, gr, tone: 0 });
        }
        cl.wait = Math.round(rr(0.002, 0.04) * SR);
        if (--cl.left <= 0) this.clusters.splice(k, 1);
      }
      // pop: soft low thump with a little noise
      if (--this.waitPop <= 0) {
        this.waitPop = waitSamples(0.1 + 0.35 * size);
        const [gl, gr] = panGains(rr(0.2, 0.8));
        this.clicks.push({ amp: rr(0.1, 0.22), d: decayMul(rr(0.015, 0.035)), gl, gr, tone: rr(120, 320), ph: 0 });
      }
      let l = 0, r = 0, pl = 0, pr = 0;   // crackles get a high-pass, pops stay low
      for (let v = this.clicks.length - 1; v >= 0; v--) {
        const o = this.clicks[v];
        if (o.tone) {
          o.ph += TAU * o.tone / SR;
          const s = (Math.sin(o.ph) + rnd() * 0.15) * o.amp;
          pl += s * o.gl; pr += s * o.gr;
        } else {
          const s = rnd() * o.amp;
          l += s * o.gl; r += s * o.gr;
        }
        o.amp *= o.d;
        if (o.amp < 1e-4) { this.clicks[v] = this.clicks[this.clicks.length - 1]; this.clicks.pop(); }
      }
      L[n] += this.ch[0].clickHp.hp(l) + pl;
      R[n] += this.ch[1].clickHp.hp(r) + pr;
    }
    return this.alive;
  }
}
registerProcessor('fire', FireProcessor);
`);

  A.registerWorkletSound({ id: 'fire', label: 'Fire', hint: 'Crackling logs', group: 'Nature', processor: 'fire', knob: { name: 'amount', label: 'Size', value: 0.5 } });
})();
