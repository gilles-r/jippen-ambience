/* Jippen Ambience · noise colors (white, pink, brown)
   Generated live in an AudioWorklet: never loops. Left and right are independent noise
   sources, so the sound is wide instead of sitting in the middle. */
(function () {
  'use strict';
  const A = window.Ambience;

  A.addWorklet(`
class NoiseProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.color = options.processorOptions.color;
    this.alive = true;
    // Per output channel: 7 pink filter states + 1 brown integrator.
    this.state = [new Float64Array(8), new Float64Array(8)];
    this.port.onmessage = (e) => { if (e.data === 'stop') this.alive = false; };
  }

  process(inputs, outputs) {
    const out = outputs[0];
    for (let c = 0; c < out.length; c++) {
      const buf = out[c];
      const s = this.state[c] || (this.state[c] = new Float64Array(8));
      if (this.color === 'white') {
        for (let i = 0; i < buf.length; i++) buf[i] = (Math.random() * 2 - 1) * 0.12;
      } else if (this.color === 'pink') {
        // Paul Kellet's refined pink filter (-3 dB/octave)
        for (let i = 0; i < buf.length; i++) {
          const w = Math.random() * 2 - 1;
          s[0] = 0.99886 * s[0] + w * 0.0555179;
          s[1] = 0.99332 * s[1] + w * 0.0750759;
          s[2] = 0.969 * s[2] + w * 0.153852;
          s[3] = 0.8665 * s[3] + w * 0.3104856;
          s[4] = 0.55 * s[4] + w * 0.5329522;
          s[5] = -0.7616 * s[5] - w * 0.016898;
          const p = s[0] + s[1] + s[2] + s[3] + s[4] + s[5] + s[6] + w * 0.5362;
          s[6] = w * 0.115926;
          buf[i] = p * 0.0625;
        }
      } else {
        // Brown: leaky integrator of white noise (-6 dB/octave)
        for (let i = 0; i < buf.length; i++) {
          s[7] = (s[7] + 0.02 * (Math.random() * 2 - 1)) / 1.02;
          buf[i] = s[7] * 2.8;
        }
      }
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
    A.registerSound({
      id,
      label,
      hint,
      group: 'Noise',
      create(ctx, out) {
        const node = new AudioWorkletNode(ctx, 'noise', {
          numberOfInputs: 0,
          numberOfOutputs: 1,
          outputChannelCount: [2],
          processorOptions: { color: id },
        });
        node.connect(out);
        return {
          stop() { node.port.postMessage('stop'); node.disconnect(); },
        };
      },
    });
  }
})();
