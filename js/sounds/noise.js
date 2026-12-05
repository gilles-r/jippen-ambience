/* Jippen Ambience · noise colors (white, pink, brown)
   Generated live in an AudioWorklet: never loops. Left and right are independent noise
   sources; the Width knob blends them from mono (centered) to fully wide. */
(function () {
  'use strict';
  const A = window.Ambience;

  A.addWorklet(`
class NoiseProcessor extends AmbientProcessor {
  static get parameterDescriptors() {
    return [{ name: 'width', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' }];
  }
  constructor(options) {
    super();
    const color = options.processorOptions.color;
    const src = () => color === 'pink' ? new Pink() : color === 'brown' ? new Brown() : { next: () => rnd() * 0.12 };
    this.src = [src(), src()];
  }
  process(inputs, outputs, params) {
    const L = outputs[0][0], R = outputs[0][1];
    const w = params.width[0];
    const a = this.src[0], b = this.src[1];
    for (let n = 0; n < L.length; n++) {
      const l = a.next(), r = b.next(), m = (l + r) * 0.5;
      // mono needs a little boost: two independent sources summed lose 3 dB
      const k = 1 + 0.41 * (1 - w);
      L[n] = (m + (l - m) * w) * k;
      R[n] = (m + (r - m) * w) * k;
    }
    return this.alive;
  }
}
registerProcessor('noise', NoiseProcessor);
`);

  const colors = [
    ['white', 'White', 'Bright hiss'],
    ['pink', 'Pink', 'Soft, balanced'],
    ['brown', 'Brown', 'Deep rumble'],
  ];

  for (const [id, label, hint] of colors) {
    A.registerWorkletSound({
      id, label, hint,
      group: 'Noise',
      processor: 'noise',
      options: { color: id },
      knob: { name: 'width', label: 'Width', value: 1 },
    });
  }
})();
