# Jippen Ambience

Mix rain, wind, fire and noise into your own ambience. All sound is generated live in the browser (Web Audio + AudioWorklet), so nothing loops.

## Run

Open `index.html` in Chrome, Edge or Firefox. If the browser refuses audio from a local file, serve the folder:

```
python -m http.server 8000
```

and open http://localhost:8000.

## Background playback test modes

Output mode for background playback, chosen with a URL parameter (the footer then shows it):

| URL | Mode |
| --- | --- |
| `index.html` or `?out=keepalive` | Default. Web Audio + a looping, near-silent `<audio>` so the phone treats the page as a media player |
| `?out=stream` | The whole mix plays through an `<audio>` element |
| `?out=direct` | Web Audio only (no background tricks), for comparison |

## Install on your phone

Live at **https://gilles-r.github.io/jippen-ambience/** (GitHub Pages). Installed, it gets its own icon, opens full screen and works offline.

- **Android (Chrome):** open the address, tap **⋮** → **Install app** (or **Add to Home screen**).
- **iPhone (Safari):** open the address, tap **Share** → **Add to Home Screen**.

Open it once with internet so everything is stored. When a new version is published, the app shows **"New version available — tap to reload"** (if not, close it fully and open it again).

## Releasing

Commit and push `main`; GitHub Pages updates within a minute or two. **With every release, change `CACHE` in `sw.js`** (for example `jippen-ambience-1.2.0`), or installed apps keep the old version. New files must also be added to `FILES` in `sw.js`.

## Controls

- **Start / Stop** button, or **Space**.
- Faders: drag or tap; **↑/↓** = 1 step, **PgUp/PgDn** = 10, **Home/End** = 0 / 100.
- Knobs (one detail setting per sound, e.g. rain intensity): drag up/down, mouse wheel or the same keys; double-click resets.
- Moving a fader while stopped starts playback. The last mix, knobs included, is remembered.
- **Groups**: click a group's name to fold it. A folded group is silent (its faders keep their positions); a scene that needs it opens it again.
- **Master**: the horizontal bar under the header; it stays at the top while you scroll. **All to 0** next to it pulls every sound fader down.
- **Scenes**: click one to glide the mixer there (master volume stays). **+ Save mix** stores what you hear (same name overwrites); **Manage** to rename or delete. Click the Scenes heading to fold the row away (the sound doesn't change).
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
| `sw.js`, `manifest.webmanifest`, `js/pwa.js` | Offline cache, install info, "new version" bar |
| `fonts/` | Martian Mono (SIL Open Font License, see `OFL.txt`) |

