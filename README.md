# Jippen Ambience

Mix rain, wind, fire and noise into your own ambience. All sound is generated live in the browser (Web Audio + AudioWorklet), so nothing loops.

## Run

Open `index.html` in Chrome, Edge or Firefox. If the browser refuses audio from a local file, serve the folder:

```
python -m http.server 8000
```

and open http://localhost:8000.

## Testing on a phone

Phones only allow AudioWorklet over **HTTPS** (or `localhost`), so `http://<pc-ip>:8000` does not work. Host it somewhere with HTTPS first.

Output mode for background playback, chosen with a URL parameter (the footer then shows it):

| URL | Mode |
| --- | --- |
| `index.html` or `?out=keepalive` | Default. Web Audio + a looping, near-silent `<audio>` so the phone treats the page as a media player |
| `?out=stream` | The whole mix plays through an `<audio>` element |
| `?out=direct` | Web Audio only (no background tricks), for comparison |

## Controls

- **Start / Stop** button, or **Space**.
- Faders: drag or tap; **↑/↓** = 1 step, **PgUp/PgDn** = 10, **Home/End** = 0 / 100.
- Moving a fader while stopped starts playback. The last mix is remembered.

## Structure

| File | What |
| --- | --- |
| `js/engine.js` | AudioContext, master + soft limiter, one channel per sound (only runs while its fader is above 0) |
| `js/dsp.js` | Shared DSP for the worklets: pink/brown noise, biquad and one-pole filters, slow random drift, Poisson timing |
| `js/sounds/*.js` | One file per sound: an AudioWorklet processor + `registerWorkletSound(...)`. Each has an `amount` detail param (knob comes in backlog #4) |
| `js/ui.js` | Mixer strips, faders, keyboard, saved mix |
| `css/style.css` | Control-deck theme (dark/light follows the OS) |
| `fonts/` | Martian Mono (SIL Open Font License, see `OFL.txt`) |

Requirements and backlog: [requirements.md](requirements.md).
