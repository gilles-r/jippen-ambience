/* Jippen Ambience · wind
   Noise through a band-pass whose center and level follow the gust strength
   (stronger wind = louder and higher), a faint whistle an octave and a bit above,
   and some low body. Left and right wander a little apart, so it moves around you.
   Knob 'amount' = gustiness (steady breeze .. gusty). */
(function () {
  'use strict';
  const A = window.Ambience;

  A.addWorklet(`
class WindProcessor extends AmbientProcessor {
  static get parameterDescriptors() {
    return [{ name: 'amount', defaultValue: 0.5, minValue: 0, maxValue: 1, automationRate: 'k-rate' }];
  }
  constructor() {
    super();
    this.slow = new Drift(6, 15);
    this.gust = new Drift(1.2, 4);
    this.ch = [0, 1].map(() => ({
      howl: new Biquad('bp', 500, 1.1),
      whistle: new Biquad('bp', 1200, 7),
      body: new Brown(),
      bodyLp: new Biquad('lp', 120, 0.7),
      wobble: new Drift(0.4, 1.5),
    }));
    this.s = 0.4;
  }
  process(inputs, outputs, params) {
    const out = outputs[0];
    const a = params.amount[0];
    const g = this.gust.tick(), slow = this.slow.tick();
    const target = (1 - a) * (0.3 + 0.3 * slow) + a * (0.08 + 0.92 * g * g);
    this.s += (target - this.s) * 0.05;          // extra smoothing between blocks
    const s = this.s;
    const level = (0.2 + 0.8 * s) * 1.35;
    for (let c = 0; c < 2; c++) {
      const o = this.ch[c], buf = out[c];
      const w = o.wobble.tick() * 2 - 1;
      const f = (220 + 650 * s) * (1 + 0.12 * w);
      o.howl.set('bp', f, 1.1);
      o.whistle.set('bp', f * 2.4, 7);
      const side = 1 + 0.2 * w;                  // small left/right movement
      for (let n = 0; n < buf.length; n++) {
        const x = rnd();
        buf[n] = (o.howl.run(x) * 1.1 + o.whistle.run(x) * 0.35 * s + o.bodyLp.run(o.body.next()) * 0.5) * level * side;
      }
    }
    return this.alive;
  }
}
registerProcessor('wind', WindProcessor);
`);

  A.registerWorkletSound({ id: 'wind', label: 'Wind', hint: 'Through the trees', group: 'Weather', processor: 'wind', knob: { name: 'amount', label: 'Gusts', value: 0.5 } });
})();
