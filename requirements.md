# Jippen Ambience: requirements & backlog

Working notes. Last updated: 2026-12-05.

## Context

- **Jippen Ambience**: ambience/noise mixer: one fader per sound, mix them into a scene (rain + fire + wind chimes…).
- Main use: focus/work and relax/atmosphere.
- Starts as a single-page browser app. Later: a dedicated Raspberry Pi box with physical faders, touch screen, amp and speakers.
- Status: backlog #1–3 done, #2b built and waiting for a phone test (2026-12-05); next up #4 (detail knobs). Local only (no hosting decision).

## Requirements (decided)

### Platform
- Single page, plain HTML/CSS/JS, no build step, no libraries. Web Audio API + AudioWorklet.
- Each sound is a module with `start / stop / setLevel / setParam`. A channel only runs while its fader is above 0 (low CPU, it runs next to other tabs).
- DSP written as small pure functions, so a later port to C stays possible (not a goal now).
- Runs in desktop Chrome/Firefox, on phones, and in Chromium on a Raspberry Pi 4/5 (Pi 3: should work, test later).
- Input: mouse, touch, keyboard, MIDI CC (one CC per fader).

### Sound generation: hybrid
- **Procedural** (generated live, never loops, no audio files) for noise-like sounds.
- **Samples** (CC0, credits listed in the app) only where synthesis can't fake it well, e.g. later café, owl, frogs.
- Decided 2026-12-05: birds and thunder are **generated** too (Claude can't pick recordings by ear). Recordings can still replace them later if birds sound too synthetic.

| Sound | Method | Detail knob |
| --- | --- | --- |
| Rain | Procedural: pink noise, high-passed, + random droplet clicks | Intensity |
| Thunder | Procedural: 2–5 overlapping distant rolls (low-passed brown noise, slow rise, long tail), drifting across the stereo field; never louder than steady sounds | How often / distance |
| Wind | Procedural: band-pass noise, random LFO gusts | Gustiness |
| Forest birds | Procedural: flock of up to 6 birds, 5 generic song patterns (fluty phrase, trill, two-note call, chirps, low cooing), own pitch/position/distance, forest reverb | Density |
| Fireplace | Procedural: brown-noise rumble + crackles + pops | Size |
| Waves | Procedural: noise with an 8–12 s swell, filter opens on the crash | Size |
| River | Procedural: band-pass noise + tiny rising sine "bubbles" | Flow |
| Wind chimes | Procedural: inharmonic additive partials, pentatonic notes; strike rate follows the wind fader | Tone / pitch |
| White / pink / brown noise | Procedural | n/a |

### Features
- Master volume + one fader per sound + per-sound detail knob.
- Presets/scenes: save/recall mixes (localStorage), a few built-in ones.
- Sleep timer with slow fade out.
- Drift mode (optional, off by default): levels and details slowly wander around the user's settings so the mix feels alive.
- Gentle cap on sudden events (thunder, birds) so nothing startles during work. **Thunder is always soft**: distant rumble, no sharp loud cracks.
- Offline installable (PWA).

### Design
- Same "Control Deck" look as jippen.be: retro sci-fi, monospace, amber on dark, mixing-desk faders.
- Every element has a purpose, no fake UI, short copy.

### Hardware path (later, TBD)
- Raspberry Pi 4 or 5 (Zero 2 W as a low-cost test) running the same web app in Chromium kiosk mode.
- Touch screen; audio via I²S: MAX98357A (cheap, mono) or a HiFiBerry DAC+/Amp HAT (stereo).
- Physical faders: a Pico (RP2040) with slide pots acting as a USB-MIDI controller (CircuitPython `usb_midi` or TinyUSB). Also works with the app on a desktop via Web MIDI.
- RP2040/ESP32 as the sound engine itself: dropped for now (would need a full C/C++ rewrite).

## Backlog (prioritized)

| # | Item | Done when |
| --- | --- | --- |
| 1 | DONE 2026-12-05 · Engine + mixer UI | Page loads, white/pink/brown noise faders + master volume work, channels idle at 0, control-deck styling |
| 2 | DONE 2026-12-05 · Procedural sounds | Rain, wind, waves, river, fireplace, wind chimes playable; no audible loop or clicks over 30 min; chimes react to the wind fader |
| 2b | BUILT 2026-12-05, needs phone test · Background playback | Plays 30 min with the screen off on Fairphone 5 (Chrome) and iPhone SE (Safari + home screen); lock-screen controls pause/resume; recovers after a call |
| 3 | DONE 2026-12-05 (generated instead of samples) · Birds + thunder | Birds and thunder play from CC0 samples with random timing/variation; credits list in the app |
| 4 | Detail knobs | Each sound has its knob (see table), changes are smooth (no zipper noise) |
| 5 | Presets / scenes | Save, load, rename, delete in localStorage; 3–5 built-in scenes (e.g. "Cabin in a storm", "Beach at night") |
| 6 | Sleep timer | 15/30/60/90 min options, fades out over the last minute, visible countdown |
| 7 | Drift mode | Toggle; levels and knobs wander within a set range around the user's values; off by default |
| 8 | PWA | Installs on phone/desktop, works fully offline including samples |
| 9 | Web MIDI | Any MIDI CC can be mapped to a fader (learn mode), mapping is remembered |
| 10 | Extra sounds | Night (crickets, frogs, owl) · Indoor/travel (rain on window/tent, café, fan, clock, cat purr, train, airplane cabin) · Sci-fi/tonal (spaceship hum, reactor drone, radio static, singing bowl, drone pad) |
| 11 | Pi kiosk | Pi boots straight into the app full screen, audio over I²S, touch works, no desktop visible |
| 12 | Pico fader box | Pico + slide pots shows up as a USB-MIDI device and drives the faders on PC and Pi |

**Notes on #2b: background playback**
- Test phones: Fairphone 5 (Android, Chrome) and iPhone SE (Safari).
- Three output modes, picked with `?out=`: `keepalive` (default: Web Audio + looping near-silent `<audio>`), `stream` (whole mix through an `<audio>` element), `direct` (Web Audio only). The footer shows the mode when it is set in the URL.
- Safari: `navigator.audioSession.type = 'playback'` (also ignores the silent switch, iOS 16.4+).
- Lock screen / notification: Media Session with title, active sounds as artist, icon, play/pause/stop.
- System pause (call, other app, headphones out) → "Paused by system" + Resume; tries to continue when the app comes back to the front.
- Phones need **HTTPS** (AudioWorklet and Media Session only work in a secure context); `http://<pc-ip>:8000` will not work. Hosting decision needed to test.
- Sleep timer (#6) must schedule its fade on the audio clock, not with JS timers (throttled when locked).
- Test per phone and per mode: lock 30 min · other app in front · battery saver · Bluetooth headphones · incoming call · silent switch (iPhone) · lock-screen pause/play.

### Smaller polish
- [ ] Phones: master fader sits at the bottom after scrolling; consider a compact master in the header
- [ ] Listening pass on real speakers/headphones: tune each sound by ear

## Open questions

- [x] App name: **Jippen Ambience**
- [ ] Hardware: TBD (Pi model, screen size, mono/stereo, number of physical faders)
- [x] Thunderclap loudness: must be soft
- [ ] Publish later (own GitHub Pages repo, listed on jippen.be)?

## Done

| Date | Change |
| --- | --- |
| 2026-12-05 | #3: birds and soft thunder generated; groups now Weather (rain, thunder, wind, chimes) and Nature (birds, river, waves, fire); thunder's loudest 100 ms stays at or below pink noise level |
| 2026-12-05 | #2b: background playback built (3 output modes, audio session, Media Session with icon, system-pause handling, generated app icon); all modes pass start/stop/interrupt/resume in headless Edge; phone test pending (needs HTTPS) |
| 2026-12-05 | #2: rain, wind, waves, river, fire, chimes generated live (shared `dsp.js`); chimes follow the wind fader and have a generated reverb; levels balanced (defaults −21..−25 dB RMS, pink −19); 30 s offline renders at 3 knob settings: no NaN, no clipping, 15×+ faster than real time; desktop fits one row, phones 4 strips per row |
| 2026-12-05 | #1: engine (worklet noise, soft limiter, idle channels), white/pink/brown + master faders, Start/Stop + Space, last mix remembered, control-deck theme with light mode; checked in headless Edge (levels, start/stop, desktop + 390/360 px phones) |
| 2026-12-05 | Name: Jippen Ambience; thunder must be soft; hardware TBD |
| 2026-12-05 | Requirements drafted: hybrid sound generation, Raspberry Pi path, features and backlog decided |
