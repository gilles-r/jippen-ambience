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

## Offline / install

Served over http(s), the app installs as an app (browser menu → Install / Add to Home Screen) and works offline: `sw.js` caches every file on the first visit and refreshes them in the background. When adding or renaming files, add them to `FILES` in `sw.js`; when removing or renaming, also bump `CACHE`.

## Controls

- **Start / Stop** button, or **Space**.
- Faders: drag or tap; **↑/↓** = 1 step, **PgUp/PgDn** = 10, **Home/End** = 0 / 100.
- Knobs (one detail setting per sound, e.g. rain intensity): drag up/down, mouse wheel or the same keys; double-click resets.
- Moving a fader while stopped starts playback. The last mix, knobs included, is remembered.
- **Scenes**: click one to glide the mixer there (master volume stays). **+ Save mix** stores your own (same name overwrites); **Manage** to rename or delete.
- **≈ Drift**: each sound's level and setting slowly wander around your mix (faders stay put). Off by default.
- **◔ Sleep**: 15/30/60/90 minutes, fades out over the last minute and stops. Stop cancels it.
- **◐** in the header switches light/dark (otherwise follows the system).

## Structure

| File | What |
| --- | --- |
| `js/engine.js` | AudioContext, master + soft limiter, one channel per sound (only runs while its fader is above 0) |
| `js/dsp.js` | Shared DSP for the worklets: pink/brown noise, biquad and one-pole filters, slow random drift, Poisson timing |
| `js/sounds/*.js` | One file per sound: an AudioWorklet processor + `registerWorkletSound(...)`. Its `knob` (name, label, default) becomes the strip's detail knob |
| `js/ui.js` | Mixer strips, faders, knobs, keyboard, saved mix, theme toggle, mix API for scenes |
| `js/scenes.js` | Built-in and own scenes (localStorage) |
| `css/style.css` | Control-deck theme (dark/light follows the OS) |
| `sw.js`, `manifest.webmanifest` | Offline cache and install info |
| `fonts/` | Martian Mono (SIL Open Font License, see `OFL.txt`) |

