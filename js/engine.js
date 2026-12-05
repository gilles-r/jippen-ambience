/* Jippen Ambience · audio engine
   One AudioContext, a master gain into a soft limiter, and one channel per sound.
   A channel only runs (and uses CPU) while its fader is above 0.

   Sound modules register themselves with:
     Ambience.addWorklet(code)   // AudioWorkletProcessor source, as a string
     Ambience.registerSound({ id, label, group, create(ctx, out) -> { stop(), setParam?(name, v) } })
*/
(function () {
  'use strict';
  const A = (window.Ambience = window.Ambience || {});

  const worklets = [];
  const sounds = [];
  const channels = new Map();

  const SMOOTH = 0.06;       // s, time constant for level changes (no zipper noise)
  const FADE = 0.25;         // s, master fade on start/stop
  const IDLE_AFTER = 600;    // ms at level 0 before a channel is torn down

  // Faders are 0..1; ears are logarithmic. x^2 gives a usable taper without a dead zone.
  const toGain = (v) => v * v;

  let ctx = null;
  let master = null;
  let limiter = null;
  let sleepGain = null;        // sleep timer fade, between master and limiter
  let mediaEl = null;          // the <audio> element phones see as "the player" (null in direct mode)
  let workletsReady = null;
  let ready = false;           // worklets loaded: channels may start
  let masterLevel = 0.8;
  let state = 'standby';       // 'standby' | 'playing' | 'interrupted' (paused by the system)
  const listeners = new Set();

  A.addWorklet = (code) => worklets.push(code);
  A.registerSound = (def) => sounds.push(def);
  A.sounds = sounds;

  A.onStateChange = (fn) => listeners.add(fn);
  A.state = () => state;
  A.isPlaying = () => state === 'playing';
  function setState(s) {
    state = s;
    for (const fn of listeners) fn(state);
    updateMediaSession();
  }

  /* ── Output and background playback ──────────────────────
     Phones keep a page playing with the screen off (and show lock-screen controls) when it
     plays through a media element. Web Audio alone is often suspended, especially on iOS.
     Three modes, switchable with ?out=... for testing on devices:
       keepalive (default)  Web Audio to the speakers + a looping, practically silent <audio>
                            element, so the page counts as a media player.
       stream               the whole mix goes through an <audio> element (MediaStream).
       direct               Web Audio only, no media element. */
  const MODES = ['keepalive', 'stream', 'direct'];
  const askedMode = new URLSearchParams(location.search).get('out');
  A.outputMode = MODES.includes(askedMode) ? askedMode : 'keepalive';
  A.outputModeForced = MODES.includes(askedMode);

  // 10 s mono WAV of ±1 LSB noise (about -90 dB): inaudible, but not digital silence,
  // which some browsers treat as "not playing".
  function quietWavUrl(seconds = 10, rate = 8000) {
    const n = seconds * rate, v = new DataView(new ArrayBuffer(44 + n * 2));
    const str = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
    str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE');
    str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(Math.random() * 2 - 1), true);
    return URL.createObjectURL(new Blob([v.buffer], { type: 'audio/wav' }));
  }

  // Everything here is synchronous, so play() can start audio inside the user's tap
  // (iOS only allows that there). Only loading the worklets is async.
  function ensureContext() {
    if (ctx) return;
    // Safari 16.4+: declare this as media playback (also plays with the silent switch on).
    if (navigator.audioSession) { try { navigator.audioSession.type = 'playback'; } catch { /* older */ } }

    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' });

    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 6;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.3;

    master = ctx.createGain();
    master.gain.value = 0;
    sleepGain = ctx.createGain();
    master.connect(sleepGain).connect(limiter);

    if (A.outputMode === 'stream' && ctx.createMediaStreamDestination) {
      const dest = ctx.createMediaStreamDestination();
      limiter.connect(dest);
      mediaEl = new Audio();
      mediaEl.srcObject = dest.stream;
    } else {
      limiter.connect(ctx.destination);
      if (A.outputMode === 'keepalive') {
        mediaEl = new Audio(quietWavUrl());
        mediaEl.loop = true;
      }
    }
    if (mediaEl) {
      mediaEl.setAttribute('playsinline', '');
      // Paused by someone else (a call, headphones unplugged, another app taking audio)
      mediaEl.addEventListener('pause', () => interrupted());
    }

    // The OS or browser can also suspend the audio context itself.
    ctx.addEventListener('statechange', () => { if (ctx.state !== 'running') interrupted(); });

    // Load every registered processor in one module. A Blob URL keeps this working from file://.
    workletsReady = (async () => {
      const url = URL.createObjectURL(new Blob(worklets, { type: 'text/javascript' }));
      try { await ctx.audioWorklet.addModule(url); }
      finally { URL.revokeObjectURL(url); }
      ready = true;
      for (const ch of channels.values()) ch.apply();
    })();
  }

  function fadeTo(v, tau) {
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setTargetAtTime(v, ctx.currentTime, tau);
  }

  function interrupted() {
    if (state !== 'playing') return;      // our own stop() already moved on
    setState('interrupted');
    fadeTo(0, 0.05);
    setTimeout(() => {
      if (state !== 'interrupted') return;
      if (mediaEl) mediaEl.pause();
      ctx.suspend();
    }, 300);
  }

  // Coming back to the app after an interruption: try to continue. If the browser wants a
  // tap first, the UI keeps showing Resume.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state === 'interrupted') A.play().catch(() => {});
  });

  /* ── Lock screen / notification (Media Session) ───────── */
  function activeLabels() {
    return [...channels.values()].filter((c) => c.active).map((c) => c.def.label);
  }
  let lastArtist = null;
  function updateMediaSession() {
    const ms = navigator.mediaSession;
    if (!ms || !ctx) return;
    const artist = activeLabels().join(' · ') || 'Ambience mixer';
    if (artist !== lastArtist && window.MediaMetadata) {
      lastArtist = artist;
      ms.metadata = new MediaMetadata({
        title: 'Jippen Ambience',
        artist,
        artwork: [{ src: new URL('icons/icon-512.png', location.href).href, sizes: '512x512', type: 'image/png' }],
      });
    }
    ms.playbackState = state === 'playing' ? 'playing' : 'paused';
  }
  if (navigator.mediaSession) {
    const on = (action, fn) => { try { navigator.mediaSession.setActionHandler(action, fn); } catch { /* unsupported action */ } };
    on('play', () => A.play().catch(() => {}));
    on('pause', () => A.stop());
    on('stop', () => A.stop());
  }

  class Channel {
    constructor(def) {
      this.def = def;
      this.level = 0;
      this.muted = false;          // its group is collapsed: silent, but the fader keeps its level
      this.params = {};
      this.voice = null;
      this.gain = null;            // the fader level
      this.driftGain = null;       // drift mode: slow level wander around the fader level
      this.offsets = {};           // drift mode: offset per param, around the knob setting
      this.nextDrift = 0;
      this.idleTimer = null;
    }

    // What a param actually gets: the knob setting, plus the drift offset when drifting.
    paramValue(name) {
      const v = this.params[name] + (drifting ? this.offsets[name] || 0 : 0);
      return Math.min(1, Math.max(0, v));
    }

    // Audible: fader up and group open.
    get active() { return this.level > 0 && !this.muted; }

    setLevel(v) {
      const was = this.active;
      this.level = Math.min(1, Math.max(0, v));
      if (ready) this.apply();
      if (was !== this.active) updateMediaSession();   // lock screen lists the sounds in the mix
    }

    setMuted(m) {
      const was = this.active;
      this.muted = !!m;
      if (ready) this.apply();
      if (was !== this.active) updateMediaSession();
    }

    setParam(name, v) {
      this.params[name] = v;
      if (this.voice && this.voice.setParam) this.voice.setParam(name, this.paramValue(name));
    }

    apply() {
      const t = ctx.currentTime;
      if (this.active) {
        clearTimeout(this.idleTimer);
        this.idleTimer = null;
        if (!this.voice) {
          this.gain = ctx.createGain();
          this.gain.gain.value = 0;
          this.driftGain = ctx.createGain();
          this.gain.connect(this.driftGain).connect(master);
          this.nextDrift = 0;
          this.voice = this.def.create(ctx, this.gain);
          for (const k of Object.keys(this.params)) this.voice.setParam && this.voice.setParam(k, this.paramValue(k), true);
        }
        this.gain.gain.setTargetAtTime(toGain(this.level), t, SMOOTH);
      } else if (this.voice) {
        this.gain.gain.setTargetAtTime(0, t, SMOOTH);
        if (!this.idleTimer) this.idleTimer = setTimeout(() => this.teardown(), IDLE_AFTER);
      }
    }

    teardown() {
      this.idleTimer = null;
      if (!this.voice || this.active) return;
      this.voice.stop();
      this.gain.disconnect();
      this.driftGain.disconnect();
      this.voice = null;
      this.gain = null;
      this.driftGain = null;
    }

    // Drift mode, called about once a second: every 10-30 s pick a new level (-6..+2 dB,
    // mostly dips so the mix never creeps louder) and new knob offsets (±0.15), and let the
    // audio glide there over several seconds.
    driftStep(now) {
      if (!this.voice || now < this.nextDrift) return;
      this.nextDrift = now + 10 + Math.random() * 20;
      const db = -6 + Math.random() * 8;
      this.driftGain.gain.setTargetAtTime(Math.pow(10, db / 20), ctx.currentTime, 3 + Math.random() * 5);
      for (const k of Object.keys(this.params)) {
        this.offsets[k] = (Math.random() * 2 - 1) * 0.15;
        if (this.voice.setParam) this.voice.setParam(k, this.paramValue(k), false, 4 + Math.random() * 6);
      }
    }

    driftReset() {
      this.offsets = {};
      this.nextDrift = 0;
      if (!this.voice) return;
      this.driftGain.gain.setTargetAtTime(1, ctx.currentTime, 1.5);
      for (const k of Object.keys(this.params)) if (this.voice.setParam) this.voice.setParam(k, this.params[k], false, 1.5);
    }
  }

  /* ── Drift mode ───────────────────────────────────────── */
  let drifting = false;
  let driftTimer = null;
  A.isDrifting = () => drifting;
  A.setDrift = (on) => {
    drifting = !!on;
    clearInterval(driftTimer);
    if (drifting) {
      // A slowed-down timer (locked phone) only means fewer, longer glides.
      driftTimer = setInterval(() => {
        if (!ready) return;
        const now = performance.now() / 1000;
        for (const ch of channels.values()) ch.driftStep(now);
      }, 1000);
    } else if (ready) {
      for (const ch of channels.values()) ch.driftReset();
    }
  };

  /* Most sounds are one AudioWorkletNode (stereo out). This wraps the boilerplate:
       processor  name passed to registerProcessor
       connect    optional (ctx, node, out) -> { stop() }; default: node -> out
     Detail knobs are AudioParams on the processor, set with setParam(name, v). */
  A.registerWorkletSound = (def) => A.registerSound({
    ...def,
    create(ctx, out) {
      const node = new AudioWorkletNode(ctx, def.processor, {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        processorOptions: def.options || {},
      });
      let extra = null;
      if (def.connect) extra = def.connect(ctx, node, out);
      else node.connect(out);
      return {
        // immediate: on start (saved setting); otherwise glide, so turning a knob never clicks
        setParam(name, v, immediate, tau = 0.1) {
          const p = node.parameters.get(name);
          if (!p) return;
          if (immediate) p.setValueAtTime(v, ctx.currentTime);
          else p.setTargetAtTime(v, ctx.currentTime, tau);
        },
        stop() {
          node.port.postMessage('stop');
          node.disconnect();
          if (extra && extra.stop) extra.stop();
        },
      };
    },
  });

  /* A small generated room/outdoor reverb: stereo decaying noise that darkens over time.
     The impulse response is made once per context and shared. */
  const spaces = new WeakMap();
  A.space = (ctx, seconds = 2.4) => {
    let buf = spaces.get(ctx);
    if (!buf) {
      const len = Math.round(seconds * ctx.sampleRate);
      buf = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = buf.getChannelData(c);
        let lp = 0;
        for (let i = 0; i < len; i++) {
          const t = i / len;
          const a = 0.5 + 0.45 * t;                  // low-pass gets darker toward the tail
          lp = lp * a + (Math.random() * 2 - 1) * (1 - a);
          d[i] = lp * Math.pow(1 - t, 3) * (i < 64 ? i / 64 : 1);
        }
      }
      spaces.set(ctx, buf);
    }
    const conv = ctx.createConvolver();
    conv.buffer = buf;
    return conv;
  };

  A.channel = (id) => {
    if (!channels.has(id)) {
      const def = sounds.find((s) => s.id === id);
      if (!def) throw new Error('Unknown sound: ' + id);
      channels.set(id, new Channel(def));
    }
    return channels.get(id);
  };

  A.setMaster = (v) => {
    masterLevel = Math.min(1, Math.max(0, v));
    if (ctx && state === 'playing') master.gain.setTargetAtTime(toGain(masterLevel), ctx.currentTime, SMOOTH);
  };

  A.play = async () => {
    ensureContext();
    // Start the media element and the context before any await: still inside the tap.
    const elPlay = mediaEl ? mediaEl.play() : null;
    const resumed = ctx.resume();
    if (elPlay) {
      elPlay.catch((err) => {
        console.warn('Media element did not start:', err);
        // Stream mode without its element is silent: fall back to direct output.
        if (A.outputMode === 'stream') { limiter.disconnect(); limiter.connect(ctx.destination); }
      });
    }
    await workletsReady;
    await resumed;
    fadeTo(toGain(masterLevel), FADE / 3);
    setState('playing');
  };

  A.stop = async () => {
    if (!ctx || state === 'standby') return;
    if (sleepSrc) cancelSleep();          // stopping by hand cancels the sleep timer
    setState('standby');
    fadeTo(0, FADE / 4);
    await new Promise((r) => setTimeout(r, FADE * 1000));
    if (state !== 'standby') return;     // started again during the fade
    if (mediaEl) mediaEl.pause();
    await ctx.suspend();
  };

  A.toggle = () => (state === 'playing' ? A.stop() : A.play());

  /* ── Sleep timer ─────────────────────────────────────────
     Scheduled on the audio clock, not with JS timers: a locked phone throttles timers, but
     the audio keeps its own time. The fade (last minute) is an automation on sleepGain; the
     end is signalled by a silent ConstantSource whose 'ended' event stops playback.
     While the system has paused the audio, the audio clock (and so the countdown) pauses too. */
  let sleepSrc = null;
  let sleepEnd = null;
  const sleepListeners = new Set();
  const emitSleep = () => { for (const fn of sleepListeners) fn(A.sleepRemaining()); };
  A.onSleepChange = (fn) => sleepListeners.add(fn);
  A.sleepRemaining = () => (sleepEnd === null || !ctx ? null : Math.max(0, sleepEnd - ctx.currentTime));

  function cancelSleep() {
    if (sleepSrc) {
      const src = sleepSrc;
      sleepSrc = null;
      src.onended = null;
      try { src.stop(); } catch { /* already stopped */ }
    }
    sleepEnd = null;
    if (sleepGain) {
      const g = sleepGain.gain, now = ctx.currentTime;
      if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(now); else g.cancelScheduledValues(now);
      g.setTargetAtTime(1, now, 0.3);    // cancelled mid-fade: come back up gently
    }
    emitSleep();
  }

  // minutes: number (fractions allowed), or 0/null to cancel. Only while playing.
  A.sleep = (minutes) => {
    if (!ctx || state === 'standby') return;
    cancelSleep();
    if (!minutes) return;
    const now = ctx.currentTime;
    const end = now + minutes * 60;
    const fade = Math.min(60, minutes * 15);
    const g = sleepGain.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(1, now);
    g.setValueAtTime(1, end - fade);
    g.exponentialRampToValueAtTime(0.001, end);   // exponential sounds like an even fade
    g.setValueAtTime(0, end);

    const src = ctx.createConstantSource();
    const mute = ctx.createGain();
    mute.gain.value = 0;
    src.connect(mute).connect(ctx.destination);  // connected, so the audio thread runs it
    src.onended = async () => {
      if (sleepSrc !== src) return;
      sleepSrc = null;
      sleepEnd = null;
      mute.disconnect();
      emitSleep();
      await A.stop();
      sleepGain.gain.cancelScheduledValues(0);
      sleepGain.gain.value = 1;                  // ready for next time (context is suspended now)
    };
    src.start(now);
    src.stop(end);
    sleepSrc = src;
    sleepEnd = end;
    emitSleep();
  };

  // For tests and debugging in the console.
  A._debug = { get ctx() { return ctx; }, get mediaEl() { return mediaEl; }, get sleepGain() { return sleepGain; } };
})();
