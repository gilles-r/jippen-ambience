/* Jippen Ambience · wind chimes
   Six tubes tuned to a major pentatonic scale (any combination sounds good).
   Each tube rings with the overtones of a free metal bar (1 : 2.756 : 5.404), the
   fundamental doubled with a slight detune for a slow shimmer. Higher overtones die sooner.
   Strikes come in random bursts; their rate follows the WIND fader (some breeze even when
   wind is off). A generated reverb puts them in open air.
   Knob 'amount' = pitch (±1 octave around C5..C6). */
(function () {
  'use strict';
  const A = window.Ambience;

  A.addWorklet(`
const CHIME_NOTES = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];  // C5 D5 E5 G5 A5 C6
const CHIME_MODES = [  // [freq ratio, relative amp, ring time (s)]
  [1, 1, 6], [1.0015, 0.5, 5.5], [2.756, 0.45, 2.6], [5.404, 0.2, 1.1],
];
class ChimesProcessor extends AmbientProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'amount', defaultValue: 0.5, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'wind', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }
  constructor() {
    super();
    this.tubes = CHIME_NOTES.map((f, i) => ({
      g: panGains(0.15 + 0.7 * i / (CHIME_NOTES.length - 1)),
      active: false,
      modes: CHIME_MODES.map(([ratio, amp, ring]) => ({ ratio, amp, d: decayMul(ring / 6.9), x: 1, y: 0, c: 1, s: 0, env: 0, target: 0 })),
      f,
    }));
    this.gust = new Drift(1, 4);
    this.wait = Math.round(0.4 * SR);   // first strike soon after start
    this.last = -1;
  }
  strike(pitch, vel) {
    let i;
    do { i = Math.floor(Math.random() * this.tubes.length); } while (i === this.last && this.tubes.length > 1);
    this.last = i;
    const t = this.tubes[i];
    const f0 = t.f * pitch;
    for (const m of t.modes) {
      const w = TAU * Math.min(f0 * m.ratio, SR * 0.45) / SR;
      m.c = Math.cos(w); m.s = Math.sin(w);
      m.target = m.target * 0.4 + vel * m.amp;   // a new hit adds to a tube still ringing
    }
    t.active = true;
  }
  process(inputs, outputs, params) {
    const out = outputs[0], L = out[0], R = out[1];
    const pitch = Math.pow(2, params.amount[0] * 2 - 1);
    const wind = params.wind[0];
    const g = this.gust.tick();
    const rate = (0.12 + 2.2 * wind) * (0.25 + 1.5 * g * g);
    for (let n = 0; n < L.length; n++) {
      if (--this.wait <= 0) {
        this.strike(pitch, rr(0.25, 1) * (0.5 + 0.5 * g));
        // a gust often knocks a second tube right after the first
        this.wait = Math.random() < 0.35 ? Math.round(rr(0.06, 0.25) * SR) : waitSamples(rate);
      }
      L[n] = 0; R[n] = 0;
    }
    for (const t of this.tubes) {
      if (!t.active) continue;
      let alive = false;
      for (const m of t.modes) {
        if (m.target < 1e-5 && m.env < 1e-5) { m.env = 0; m.target = 0; continue; }
        alive = true;
        let { x, y, c, s, env, target, d } = m;
        for (let n = 0; n < L.length; n++) {
          const nx = x * c - y * s; y = x * s + y * c; x = nx;   // rotating phasor = sine
          target *= d;
          env += (target - env) * 0.02;                      // ~1 ms attack: no click
          const v = y * env * 0.2;
          L[n] += v * t.g[0]; R[n] += v * t.g[1];
        }
        const k = 1 / Math.hypot(x, y);                      // keep the phasor on the unit circle
        m.x = x * k; m.y = y * k; m.env = env; m.target = target;
      }
      t.active = alive;
    }
    return this.alive;
  }
}
registerProcessor('chimes', ChimesProcessor);
`);

  A.registerWorkletSound({
    id: 'chimes',
    label: 'Chimes',
   
    group: 'Weather',
    processor: 'chimes',
    knob: { name: 'amount', label: 'Pitch', value: 0.5 },
    connect(ctx, node, out) {
      const dry = ctx.createGain();
      const wet = ctx.createGain();
      const space = A.space(ctx);
      dry.gain.value = 0.8;
      wet.gain.value = 0.45;
      node.connect(dry).connect(out);
      node.connect(space).connect(wet).connect(out);
      // follow the wind fader
      const windParam = node.parameters.get('wind');
      const follow = () => {
        const w = A.channel('wind');
        windParam.setTargetAtTime(w.active ? w.level : 0, ctx.currentTime, 0.5);   // muted wind = no wind
      };
      follow();
      const timer = setInterval(follow, 250);
      return { stop() { clearInterval(timer); dry.disconnect(); space.disconnect(); wet.disconnect(); } };
    },
  });
})();
