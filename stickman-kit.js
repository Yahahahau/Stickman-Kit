/*!
 * Stickman Kit v1.2.0
 * Reusable stickman characters, animation, ragdolls, effects and sound for HTML5 canvas games.
 * Extracted from "Stickman Bomb" by Nooby4.
 *
 * One file, no dependencies. Load with <script src="stickman-kit.js"></script>
 * and use the global `StickmanKit` (or `require()` it in a bundler).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StickmanKit = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TAU = Math.PI * 2;
  const abs = Math.abs, sgn = Math.sign;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /* ------------------------------------------------------------------ */
  /* Random                                                              */
  /* ------------------------------------------------------------------ */

  /** Seeded random generator (mulberry32). Returns a function like Math.random. */
  function rng(seed) {
    let s = seed | 0;
    return function () {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ------------------------------------------------------------------ */
  /* Constants                                                           */
  /* ------------------------------------------------------------------ */

  const DEFAULTS = {
    gravity: 2100,
    jump: -760,
    run: 300,
    dashSpeed: 820,
    dashTime: 0.16,
    dashCooldown: 1.3,
    pushCooldown: 0.9,
    pushRange: 48,
    pushPower: 520,
    maxFall: 1500,
    sneakSpeed: 0.42,
  };

  const HATS = ['none', 'top', 'cap', 'beanie', 'crown', 'party', 'cowboy', 'wizard', 'propeller', 'headphones', 'bow',
    'viking', 'halo', 'chef', 'beret', 'antenna', 'bucket', 'pirate', 'flower', 'santa'];

  const FACES = ['normal', 'cool', 'dumb', 'coward', 'clown', 'shy'];

  const ICE_W = 15, ICE_H = 31, ICE_ANG = Math.atan2(ICE_W, ICE_H);

  /* Ragdoll rig: 11 points. 0 neck, 1 hip, 2-3 arm A, 4-5 arm B, 6-7 leg A, 8-9 leg B, 10 head */
  const RIG_LINKS = [[0, 1, 15], [0, 2, 9], [2, 3, 9], [0, 4, 9], [4, 5, 9], [1, 6, 11], [6, 7, 11], [1, 8, 11], [8, 9, 11],
    [0, 10, 7.5], [10, 1, 21.5, 1], [6, 8, 4, 1], [3, 1, 9, 1]]; // 4th value 1 = soft link (only keeps points apart)
  const RIG_POSE = [[0, -37], [0, -22], [5, -30], [9, -24], [-4, -30], [-7, -23], [3, -12], [3, -1], [-3, -12], [-4, -1], [1, -44.5]];

  /*
   * Joint limits for the ragdoll. [parent, joint, [child points], min, max]
   * Angle = direction(joint->child) minus direction(parent->joint), for a body facing right (+x).
   * Negative = rotate toward the front/up, positive = toward the back. Mirrored for bodies facing left.
   */
  const RIG_JOINTS = [
    [1, 0, [10], -0.75, 0.75],        // neck: head can nod, never folds back
    [1, 0, [2, 3], -Math.PI, Math.PI], // shoulder A: free (muscle tone only)
    [1, 0, [4, 5], -Math.PI, Math.PI], // shoulder B
    [0, 2, [3], -2.6, 0.12],           // elbow A: bends forward only
    [0, 4, [5], -2.6, 0.12],           // elbow B
    [0, 1, [6, 7], -2.2, 0.75],        // hip A: leg swings forward a lot, back a little
    [0, 1, [8, 9], -2.2, 0.75],        // hip B
    [1, 6, [7], -0.28, 2.5],           // knee A: bends backward only
    [1, 8, [9], -0.28, 2.5],           // knee B
  ];
  const wrapA = a => a - TAU * Math.round(a / TAU);
  // rest angle of every joint, taken from the standing pose
  for (const J of RIG_JOINTS) {
    const P = RIG_POSE, a = P[J[0]], b = P[J[1]], c = P[J[2][0]];
    J.push(wrapA(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])));
  }

  /* ------------------------------------------------------------------ */
  /* Colour helpers                                                      */
  /* ------------------------------------------------------------------ */

  const _inkCache = {};
  /** Lightness 0..1 of a CSS colour (#rgb, #rrggbb, rgb(), hsl()). Unknown formats count as light. */
  function lightness(c) {
    let r, g, b;
    c = String(c).trim();
    let m;
    if (c[0] === '#') {
      let h = c.slice(1);
      if (h.length === 3 || h.length === 4) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      r = parseInt(h.slice(0, 2), 16); g = parseInt(h.slice(2, 4), 16); b = parseInt(h.slice(4, 6), 16);
    } else if ((m = c.match(/^hsla?\(\s*([\d.]+)[^\d.]+([\d.]+)%[^\d.]+([\d.]+)%/i))) {
      const H = +m[1] / 360, S = +m[2] / 100, L = +m[3] / 100;
      const q = L < 0.5 ? L * (1 + S) : L + S - L * S, p = 2 * L - q;
      const f = t => { t = (t % 1 + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
      r = f(H + 1 / 3) * 255; g = f(H) * 255; b = f(H - 1 / 3) * 255;
    } else if ((m = c.match(/^rgba?\(\s*([\d.]+)[^\d.]+([\d.]+)[^\d.]+([\d.]+)/i))) { r = +m[1]; g = +m[2]; b = +m[3]; }
    else return 0.8;
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  }
  /** Eye / mouth colour that contrasts with the body colour: near-black on light bodies, white on dark ones. */
  function inkFor(c) {
    if (_inkCache[c]) return _inkCache[c];
    return (_inkCache[c] = lightness(c) > 0.42 ? '#12142a' : '#ffffff');
  }

  /* ------------------------------------------------------------------ */
  /* Hats                                                                */
  /* ------------------------------------------------------------------ */

  /** Draws a hat. The origin must be the stickman's feet (head centre at y = -44). */
  function drawHat(ctx, h, c, time) {
    const Y = -44;
    time = time || 0;
    ctx.lineWidth = 2;
    switch (h) {
      case 'top': ctx.fillStyle = '#1b1b24'; ctx.fillRect(-9, Y - 8, 18, 3); ctx.fillRect(-6, Y - 21, 12, 14); ctx.fillStyle = '#ff4d6d'; ctx.fillRect(-6, Y - 11, 12, 3); break;
      case 'cap': ctx.fillStyle = c; ctx.beginPath(); ctx.arc(0, Y - 4, 7.5, Math.PI, 0); ctx.fill(); ctx.fillRect(2, Y - 5, 11, 3); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, Y - 11, 1.6, 0, TAU); ctx.fill(); break;
      case 'beanie': ctx.fillStyle = '#3fb0ff'; ctx.beginPath(); ctx.arc(0, Y - 3, 8, Math.PI, 0); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillRect(-8.5, Y - 5, 17, 4); ctx.beginPath(); ctx.arc(0, Y - 13, 3.2, 0, TAU); ctx.fill(); break;
      case 'crown': ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.moveTo(-8, Y - 5); ctx.lineTo(-8, Y - 15); ctx.lineTo(-4, Y - 10); ctx.lineTo(0, Y - 17); ctx.lineTo(4, Y - 10); ctx.lineTo(8, Y - 15); ctx.lineTo(8, Y - 5); ctx.fill(); ctx.fillStyle = '#ff4d6d'; ctx.beginPath(); ctx.arc(0, Y - 8, 1.6, 0, TAU); ctx.fill(); break;
      case 'party': ctx.fillStyle = '#ff4fa3'; ctx.beginPath(); ctx.moveTo(-6, Y - 5); ctx.lineTo(1, Y - 24); ctx.lineTo(7, Y - 5); ctx.fill(); ctx.fillStyle = '#ffe14d'; ctx.fillRect(-3, Y - 12, 7, 2); ctx.beginPath(); ctx.arc(1, Y - 25, 2.6, 0, TAU); ctx.fill(); break;
      case 'cowboy': ctx.fillStyle = '#a5622b'; ctx.beginPath(); ctx.ellipse(0, Y - 5, 15, 3.5, 0, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.moveTo(-7, Y - 5); ctx.quadraticCurveTo(-8, Y - 17, 0, Y - 14); ctx.quadraticCurveTo(8, Y - 17, 7, Y - 5); ctx.fill(); ctx.fillStyle = '#4a2a12'; ctx.fillRect(-7, Y - 8, 14, 2); break;
      case 'wizard': ctx.fillStyle = '#5b3fd6'; ctx.beginPath(); ctx.ellipse(0, Y - 5, 13, 3, 0, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.moveTo(-7, Y - 5); ctx.quadraticCurveTo(0, Y - 20, -6, Y - 30); ctx.lineTo(7, Y - 5); ctx.fill(); ctx.fillStyle = '#ffe14d'; ctx.beginPath(); ctx.arc(0, Y - 11, 1.6, 0, TAU); ctx.arc(-2, Y - 17, 1.1, 0, TAU); ctx.fill(); break;
      case 'propeller': {
        ctx.fillStyle = '#ff4d6d'; ctx.beginPath(); ctx.arc(0, Y - 4, 7.5, Math.PI, Math.PI * 1.5); ctx.lineTo(0, Y - 4); ctx.fill();
        ctx.fillStyle = '#3fb0ff'; ctx.beginPath(); ctx.arc(0, Y - 4, 7.5, Math.PI * 1.5, 0); ctx.lineTo(0, Y - 4); ctx.fill();
        ctx.strokeStyle = '#ddd'; ctx.beginPath(); ctx.moveTo(0, Y - 11); ctx.lineTo(0, Y - 15); ctx.stroke();
        const pr = Math.cos(time * 30) * 8; ctx.strokeStyle = '#ffe14d'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(-pr, Y - 15); ctx.lineTo(pr, Y - 15); ctx.stroke(); break;
      }
      case 'headphones': ctx.strokeStyle = '#222'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, Y, 9, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); ctx.fillStyle = '#ff4d6d'; ctx.fillRect(-10, Y - 3, 4, 7); ctx.fillRect(6, Y - 3, 4, 7); break;
      case 'bow': ctx.fillStyle = '#ff6fb5'; ctx.beginPath(); ctx.moveTo(-1, Y - 7); ctx.lineTo(-9, Y - 12); ctx.lineTo(-9, Y - 3); ctx.fill(); ctx.beginPath(); ctx.moveTo(-1, Y - 7); ctx.lineTo(6, Y - 12); ctx.lineTo(6, Y - 3); ctx.fill(); ctx.beginPath(); ctx.arc(-1, Y - 7, 2, 0, TAU); ctx.fill(); break;
      case 'viking': ctx.fillStyle = '#9aa3b5'; ctx.beginPath(); ctx.arc(0, Y - 3, 8, Math.PI, 0); ctx.fill(); ctx.fillStyle = '#f3e6c8'; ctx.beginPath(); ctx.moveTo(-7, Y - 6); ctx.quadraticCurveTo(-15, Y - 9, -13, Y - 18); ctx.quadraticCurveTo(-11, Y - 10, -5, Y - 9); ctx.fill(); ctx.beginPath(); ctx.moveTo(7, Y - 6); ctx.quadraticCurveTo(15, Y - 9, 13, Y - 18); ctx.quadraticCurveTo(11, Y - 10, 5, Y - 9); ctx.fill(); break;
      case 'halo': ctx.strokeStyle = '#ffe14d'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(0, Y - 14 + Math.sin(time * 3) * 1.5, 8, 2.5, 0, 0, TAU); ctx.stroke(); break;
      case 'chef': ctx.fillStyle = '#fff'; ctx.fillRect(-6, Y - 9, 12, 5); ctx.beginPath(); ctx.arc(-4, Y - 12, 4.5, 0, TAU); ctx.arc(4, Y - 12, 4.5, 0, TAU); ctx.arc(0, Y - 16, 5, 0, TAU); ctx.fill(); break;
      case 'beret': ctx.fillStyle = '#d63b4a'; ctx.beginPath(); ctx.ellipse(-1, Y - 6, 10, 4, -0.15, 0, TAU); ctx.fill(); ctx.fillRect(-1, Y - 12, 2, 3); break;
      case 'antenna': ctx.strokeStyle = '#ccc'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-3, Y - 6); ctx.lineTo(-6, Y - 17); ctx.moveTo(3, Y - 6); ctx.lineTo(6, Y - 17); ctx.stroke(); ctx.fillStyle = Math.floor(time * 3) % 2 ? '#ff4d6d' : '#7dffb0'; ctx.beginPath(); ctx.arc(-6, Y - 18, 2.2, 0, TAU); ctx.arc(6, Y - 18, 2.2, 0, TAU); ctx.fill(); break;
      case 'bucket': ctx.fillStyle = '#e7c86b'; ctx.beginPath(); ctx.moveTo(-11, Y - 4); ctx.lineTo(-6, Y - 14); ctx.lineTo(6, Y - 14); ctx.lineTo(11, Y - 4); ctx.fill(); break;
      case 'pirate': ctx.fillStyle = '#1b1b24'; ctx.beginPath(); ctx.moveTo(-12, Y - 5); ctx.quadraticCurveTo(0, Y - 22, 12, Y - 5); ctx.quadraticCurveTo(0, Y - 9, -12, Y - 5); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, Y - 11, 1.8, 0, TAU); ctx.fill(); break;
      case 'flower': ctx.fillStyle = '#ffe14d'; for (let i = 0; i < 5; i++) { const a = i * 1.256 + time; ctx.beginPath(); ctx.arc(-4 + Math.cos(a) * 3, Y - 9 + Math.sin(a) * 3, 2, 0, TAU); ctx.fill(); } ctx.fillStyle = '#ff7a2b'; ctx.beginPath(); ctx.arc(-4, Y - 9, 1.6, 0, TAU); ctx.fill(); break;
      case 'santa': ctx.fillStyle = '#e53945'; ctx.beginPath(); ctx.moveTo(-8, Y - 5); ctx.quadraticCurveTo(0, Y - 20, 11, Y - 12); ctx.lineTo(7, Y - 5); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillRect(-9, Y - 7, 17, 3.5); ctx.beginPath(); ctx.arc(11, Y - 12, 2.8, 0, TAU); ctx.fill(); break;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Audio                                                               */
  /* ------------------------------------------------------------------ */

  /** Default sound groups. Each group is a list of files; one is picked at random without quick repeats. */
  const SOUNDS = {
    tick: ['tick.wav'], boom: ['boom1.wav', 'boom2.mp3', 'boom3.mp3'], pass: ['pass1.mp3', 'pass2.mp3', 'pass3.mp3', 'pass4.mp3'],
    jump: ['jump1.wav', 'jump2.mp3'], land: ['land.mp3'], dash: ['dash.mp3'], spring: ['spring.mp3'], splat: ['splat.wav'],
    win: ['victory.wav'], bass: ['bass.wav'], die: ['die1.mp3', 'die2.mp3', 'die3.mp3', 'die4.mp3', 'hurt6.mp3'],
    hurt: ['ouch.mp3', 'hurt1.mp3', 'hurt2.mp3', 'hurt3.mp3', 'hurt4.mp3', 'hurt5.mp3'], fall: ['fall.mp3'],
    grunt: ['grunt1.mp3', 'grunt2.mp3', 'grunt3.mp3'], scream: ['scream.mp3'], whistle: ['whistle.mp3'], ping: ['ping.mp3'],
    freeze: ['freeze.mp3'], slap: ['slap1.mp3', 'slap2.mp3', 'slap3.mp3'],
    mfade: ['m_fading.mp3'], mfah: ['m_fahhh.mp3'], mlong: ['m_aaah.mp3', 'm_nuagh.mp3'], mshort: ['m_emoji.mp3'],
  };
  /** Groups that are human voices get a wider random pitch, so repeats sound like different people. */
  const VOICES = { die: 1, hurt: 1, grunt: 1, scream: 1, slap: 1, fall: 1 };
  const MEME_VOL = { mfade: 0.8, mfah: 0.8, mlong: 0.7, mshort: 0.6 };

  class Audio {
    /**
     * @param {object} [o]
     * @param {string} [o.base='snd/'] folder holding the sound files
     * @param {object} [o.sounds] sound groups (defaults to SOUNDS)
     * @param {number} [o.volume=0.8] master volume 0..1
     * @param {boolean} [o.memes=true] allow meme screams
     * @param {function} [o.random] random source (Math.random by default)
     */
    constructor(o) {
      o = o || {};
      this.base = o.base == null ? 'snd/' : o.base;
      this.sounds = o.sounds || SOUNDS;
      this.volume = o.volume == null ? 0.8 : o.volume;
      this.memes = o.memes !== false;
      this.muted = false;
      this.random = o.random || Math.random;
      this.ctx = null;
      this.buffers = {};
      this.loaded = 0;
      this.total = 0;
      this._last = {};
      this._hist = {};
      this._memeAt = -1e9;
      /** Set these to fade distant sounds: listenerX = camera centre x, hearing = half the visible width. */
      this.listenerX = null;
      this.hearing = 400;
    }

    /** Call from a user gesture (tap / key press). Browsers block audio until then. Safe to call many times. */
    unlock() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { this.ctx = null; return; }
      this._load();
    }

    _load() {
      for (const k in this.sounds) {
        this.buffers[k] = [];
        for (const f of this.sounds[k]) {
          this.total++;
          fetch(this.base + f)
            .then(r => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
            .then(b => new Promise((res, rej) => this.ctx.decodeAudioData(b, res, rej)))
            .then(buf => { this.buffers[k].push(buf); this.loaded++; })
            .catch(() => { this.loaded++; });
        }
      }
    }

    _r(a, b) { return a + this.random() * (b - a); }

    /** Volume multiplier from distance between x and the listener. */
    distance(x) {
      if (x == null || this.listenerX == null) return 1;
      const hw = this.hearing, d = abs(x - this.listenerX);
      return d < hw ? 1 : Math.max(0, 1 - (d - hw) / (hw * 1.5));
    }

    /**
     * Plays one random file from a group.
     * @param {string} k group name
     * @param {object} [o] {vol, x, rate, jit (0 = no pitch jitter), gap (min seconds between plays), delay}
     * @returns {boolean} true if the group exists and is loaded (even if it was skipped by gap/mute)
     */
    play(k, o) {
      o = o || {};
      if (!this.ctx) return false;
      const L = this.buffers[k];
      if (!L || !L.length) return false;
      if (this.muted) return true;
      const now = this.ctx.currentTime;
      if (this._last[k] && now - this._last[k] < (o.gap || 0.03)) return true;
      const v = (o.vol == null ? 0.6 : o.vol) * this.distance(o.x) * this.volume;
      if (v < 0.02) return true;
      this._last[k] = now;
      const hist = this._hist[k] || (this._hist[k] = []);
      let i = (this.random() * L.length) | 0;
      for (let t = 0; t < L.length && hist.indexOf(i) >= 0 && hist.length < L.length; t++) i = (i + 1) % L.length;
      hist.push(i);
      if (hist.length > Math.min(2, L.length - 1)) hist.shift();
      try {
        const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
        src.buffer = L[i];
        src.playbackRate.value = (o.rate || 1) * (o.jit === 0 ? 1 : VOICES[k] ? this._r(0.82, 1.22) : this._r(0.94, 1.07));
        g.gain.value = v;
        src.connect(g); g.connect(this.ctx.destination);
        src.start(o.delay ? now + o.delay : 0);
      } catch (e) { /* ignore */ }
      return true;
    }

    /** Synth beep, used as a fallback when a file is missing. */
    tone(f1, f2, d, type, vol) {
      const A = this.ctx;
      if (!A || this.muted) return;
      try {
        const o = A.createOscillator(), g = A.createGain();
        o.type = type || 'sine';
        o.frequency.setValueAtTime(f1, A.currentTime);
        o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), A.currentTime + d);
        g.gain.setValueAtTime(Math.max(0.0001, (vol || 0.08) * this.volume), A.currentTime);
        g.gain.exponentialRampToValueAtTime(0.0001, A.currentTime + d);
        o.connect(g); g.connect(A.destination); o.start(); o.stop(A.currentTime + d + 0.02);
      } catch (e) { /* ignore */ }
    }

    arp(notes, step, type, vol) { notes.forEach((f, i) => setTimeout(() => this.tone(f, f * 1.01, step * 1.6, type || 'triangle', vol || 0.06), i * step * 1000)); }

    /* ---- ready-made sounds (same tuning as Stickman Bomb) ---- */
    jump(x, dbl, loud) { return this.play('jump', { vol: loud ? 0.5 : 0.12, x, rate: dbl ? 1.25 : 1, gap: loud ? 0.03 : 0.09 }) || (loud && this.tone(300, 520, 0.08, 'sine', 0.04)); }
    land(x, loud) { return this.play('land', { vol: loud ? 0.45 : 0.12, x, gap: loud ? 0.03 : 0.1 }); }
    dash(x, loud) { if (loud || this.random() < 0.4) this.play('grunt', { vol: loud ? 0.45 : 0.12, x, gap: 0.12 }); return this.play('dash', { vol: loud ? 0.6 : 0.15, x }) || (loud && this.tone(200, 500, 0.12, 'sawtooth', 0.05)); }
    die(x) { setTimeout(() => this.play('die', { vol: 0.85, x, gap: 0.05 }), 120); }
    hurt(x, loud) { return this.play('hurt', { vol: loud ? 0.7 : 0.3, x, gap: loud ? 0.05 : 0.45 }); }
    slap(x) { return this.play('slap', { vol: 0.6, x }); }
    pass(x) { return this.play('pass', { vol: 0.75, x }) || this.tone(480, 820, 0.1, 'square', 0.05); }
    /** Bomb tick. fuse = seconds left; it ticks higher as the fuse runs out. */
    tick(x, fuse, loud) { return this.play('tick', { vol: loud ? 0.9 : 0.45, x, rate: fuse < 1.5 ? 1.45 : fuse < 3 ? 1.25 : 1.05, jit: 0, gap: 0.02 }) || this.tone(1000, 900, 0.04, 'square', 0.04); }
    boom(x, near) {
      if (!this.play('boom', { vol: near ? 1 : 0.85, x, gap: 0.05 })) this._noiseBoom();
      if (near) this.play('bass', { vol: 0.8, rate: 0.8, jit: 0 });
    }
    mini(x) { return this.play('boom', { vol: 0.3, x, rate: 1.8, gap: 0.06 }) || this.tone(160, 40, 0.25, 'sine', 0.12); }
    whistle(x) { return this.play('whistle', { vol: 0.3, x, rate: this._r(0.9, 1.25), gap: 0.2 }); }
    spring(x) { return this.play('spring', { vol: 0.7, x }) || this.tone(250, 900, 0.16, 'sine', 0.07); }
    splat(x) { if (this.random() < 0.25) this.play('fall', { vol: 0.4, x, gap: 4 }); return this.play('splat', { vol: 0.7, x, gap: 0.5 }) || this.tone(300, 80, 0.2, 'sawtooth', 0.05); }
    item() { return this.play('ping', { vol: 0.6 }) || this.arp([880, 1175, 1568], 0.05, 'triangle', 0.07); }
    freeze() { if (!this.play('freeze', { vol: 0.8, jit: 0 })) this.arp([2093, 1760, 2349, 1976, 2637], 0.035, 'sine', 0.05); }
    scream(x) { return this.play('scream', { vol: 0.7, x, gap: 1 }); }
    win() { return this.play('win', { vol: 0.9, jit: 0 }) || this.arp([523, 659, 784, 1047], 0.12, 'triangle', 0.08); }
    lose() { this.arp([392, 370, 349, 262], 0.22, 'sawtooth', 0.05); }
    combo(n) { const b = 523 * Math.pow(1.122, Math.min(10, n)); this.arp([b, b * 1.26, b * 1.5], 0.045, 'square', 0.04); }

    /**
     * Meme scream with a shared cooldown so they stay funny instead of spammy.
     * @param {string|string[]} kinds 'mfade' (long falling), 'mfah' (FAHHH), 'mlong' (aaah / nuagh), 'mshort' (quick scream)
     * @param {object} [o] {x, chance (0..1, default 1), cooldown (seconds, default 2.5), delay (seconds)}
     * @returns {boolean} true if a scream was played
     */
    meme(kinds, o) {
      o = o || {};
      const r = this.random(), r2 = this.random();
      if (!this.ctx) return false;
      const now = this.ctx.currentTime;
      if (now - this._memeAt < (o.cooldown == null ? 2.5 : o.cooldown)) return false;
      if (r >= (o.chance == null ? 1 : o.chance)) return false;
      const k = typeof kinds === 'string' ? kinds : kinds[(r2 * kinds.length) | 0];
      if (!this.memes) return false;
      this._memeAt = now;
      this.play(k, { vol: (MEME_VOL[k] || 0.7) * (o.vol == null ? 1 : o.vol), x: o.x, jit: 0, gap: 0.01, delay: o.delay || 0 });
      return true;
    }

    _noiseBoom() {
      const A = this.ctx;
      if (!A || this.muted) return;
      try {
        const n = A.sampleRate * 0.6, b = A.createBuffer(1, n, A.sampleRate), d = b.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.2);
        const s = A.createBufferSource(), g = A.createGain();
        s.buffer = b; g.gain.value = 0.35 * this.volume; s.connect(g); g.connect(A.destination); s.start();
      } catch (e) { /* ignore */ }
      this.tone(120, 30, 0.5, 'sine', 0.25);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Stickman                                                            */
  /* ------------------------------------------------------------------ */

  let nextId = 0;

  class Stickman {
    /**
     * @param {object} [o] {x, y, color, hat, face, name, player, showName}
     */
    constructor(o) {
      o = o || {};
      this.id = nextId++;
      this.x = o.x || 0; this.y = o.y || 0; this.vx = 0; this.vy = 0;
      this.face = 1; // facing: 1 right, -1 left
      this.color = o.color || 'hsl(' + ((this.id * 47) % 360) + ',85%,66%)';
      this.hat = o.hat || 'none';
      this.mood = o.face || 'normal'; // face style, see FACES
      this.name = o.name || '';
      this.player = !!o.player;
      this.showName = o.showName != null ? o.showName : this.player;
      this.alive = true;
      this.onGround = false; this.standing = null; this.jumps = 1; this.coyote = 0;
      this.jcd = 0; this.dash = 0; this.dashCd = 0; this.pushCd = 0; this.pushA = 0;
      this.stun = 0; this.land = 0; this.scared = 0; this.dance = 0;
      this.shield = 0; this.boost = 0;
      this.bomb = null;    // {fuse, max} shows a held bomb + countdown ring
      this.frozen = 0; this.ang = 0; this.av = 0; this._fz = null;
      this.rag = 0; this.rg = null;
      this.text = ''; this.textT = 0;
      this.wt = Math.random() * 6; // walk-cycle phase
      this.input = { dir: 0, jump: false, dash: false, push: false, sneak: false };
      this.sneak = false; // tiptoe walk (set from input.sneak, or directly for bots)
      this.scene = null;
      this.speed = 1; this.jumpPower = 1;
      this.size = o.size || 1; // 0.4 .. 2.5 works well; scales the body, hitbox and ragdoll
      this.held = false;       // true while dragged by the mouse / finger (physics paused)
      this.eyes = o.eyes || null; // eye/mouth colour; null = automatic contrast
    }

    /** Shows a speech bubble. */
    say(text, dur) { this.text = text; this.textT = dur || 1.4; }

    /** Turns the character into a ragdoll for `dur` seconds, then it gets back up by itself. */
    ragdoll(dur, vx, vy) {
      if (!this.alive || this.frozen > 0) return;
      vx = vx || 0; vy = vy || 0;
      const R = this.scene ? this.scene.random : Math.random;
      if (this.rg && this.rag > 0) { rigKick(this.rg, vx * 0.6, vy * 0.6, R); this.rag = Math.max(this.rag, dur); this.rg.d = Math.max(this.rg.d, this.rag); this.vx += vx; this.vy += vy; if (vy < 0) { this.onGround = false; this.standing = null; } this.stun = Math.max(this.stun, dur * 0.8); return; }
      this.rag = dur;
      this.rg = rigMake(this.x, this.y, this.face, this.vx + vx, this.vy + vy, (R() * 14 - 7) * (this.player ? 0.6 : 1) / this.size, 110, true, R, this.size);
      this.rg.d = dur;
      this.vx += vx; this.vy += vy; this.onGround = false; this.standing = null;
      this.stun = Math.max(this.stun, dur * 0.8);
    }

    /** Traps the character in an ice block. fromX pushes it away from that point. */
    freeze(dur, fromX) {
      const R = this.scene ? this.scene.random : Math.random;
      if (!(this.frozen > 0)) { this.ang = 0; this.av = 0; this._fz = { vx: this.vx, vy: this.vy, g: this.onGround, t: this.scene ? this.scene.time : 0 }; }
      this.frozen = Math.max(this.frozen, dur); this.stun = Math.max(this.stun, dur); this.rag = 0; this.rg = null;
      const d = fromX == null ? 0 : sgn(this.x - fromX) || 1;
      if (d) { this.vx += d * (140 + R() * 180); this.vy = Math.min(this.vy, -(120 + R() * 140)); this.av += d * (0.5 + R() * 4.5); this.onGround = false; this.standing = null; }
      if (this.scene && this.scene.audio) this.scene.audio.freeze();
    }

    /** Kills the character: ragdoll corpse, detached head, colour splatter, sounds. */
    kill(vx, vy, opt) {
      if (!this.alive) return;
      if (this.scene) this.scene._kill(this, vx || 0, vy == null ? -300 : vy, opt || {});
      else this.alive = false;
    }

    /** Box size of the ice block (rotated). */
    iceBox() { const a = this.ang || 0, sa = abs(Math.sin(a)), ca = abs(Math.cos(a)), z = this.size; return { w: (ICE_W * ca + ICE_H * sa) * z, h: 2 * (ICE_W * sa + ICE_H * ca) * z }; }
  }

  /* ------------------------------------------------------------------ */
  /* Ragdoll (verlet)                                                    */
  /* ------------------------------------------------------------------ */

  function rigMake(x, y, f, vx, vy, spin, jit, head, R, s) {
    const n = head ? 11 : 10, p = [], dt = 1 / 60;
    f = f || 1; s = s || 1;
    for (let i = 0; i < n; i++) {
      const X = x + RIG_POSE[i][0] * f * s, Y = y + RIG_POSE[i][1] * s;
      const pvx = vx + spin * (Y - (y - 22 * s)) + (R() * 2 - 1) * jit, pvy = vy - spin * (X - x) + (R() * 2 - 1) * jit;
      p.push(X, Y, X - pvx * dt, Y - pvy * dt);
    }
    return { p, d: 1, f, s };
  }

  function rigKick(r, vx, vy, R) {
    const p = r.p, dt = 1 / 60;
    r.sleep = false; r.still = 0;
    for (let j = 0; j < p.length; j += 4) { p[j + 2] -= vx * dt * (0.7 + R() * 0.6); p[j + 3] -= vy * dt * (0.7 + R() * 0.6); }
  }

  /**
   * One fixed step (1/60 s) of the ragdoll.
   * When `e` is given the rig is a live character: its hip is pinned to `e` and muscles pull it back to standing.
   * Without `e` it is a limp body that settles and then sleeps until something hits it.
   */
  function rigStep(r, dt, e, scene) {
    const p = r.p, n = p.length >> 2, g = scene.gravity * 0.714 * dt * dt, s = r.s || 1;
    if (!e && r.sleep) return;
    for (let j = 0; j < p.length; j += 4) {
      const x = p[j], y = p[j + 1], vx = (x - p[j + 2]) * 0.993, vy = (y - p[j + 3]) * 0.993;
      p[j + 2] = x; p[j + 3] = y; p[j] = x + vx; p[j + 1] = y + vy + g;
    }
    let ax = 0, ay = 0, u = 0, musc = r.tone || 0;
    if (e) {
      const t = clamp(1 - e.rag / r.d, 0, 1);
      musc = Math.max(musc, 0.015 + 0.3 * t * t); // muscles wake up as the character recovers
      ax = e.x; ay = e.y - (e.onGround ? 9 + 13 * t * t : 22) * s; u = 0.025 + 0.42 * t * t * t;
      const jx = ax - p[4], jy = ay - p[5];
      if (jx * jx + jy * jy > 3600 * s * s) for (let j = 0; j < p.length; j += 4) { p[j] += jx; p[j + 1] += jy; p[j + 2] += jx; p[j + 3] += jy; }
    }
    const f = r.f < 0 ? -1 : 1, contact = r._c || (r._c = new Array(n));
    contact.fill(null);
    for (let it = 0; it < 5; it++) {
      if (e) {
        p[4] += (ax - p[4]) * 0.45; p[5] += (ay - p[5]) * 0.45;
        p[0] += (p[4] - p[0]) * u; p[1] += (p[5] - 15 * s - p[1]) * u;
        if (n > 10) { p[40] += (p[0] - p[40]) * u; p[41] += (p[1] - 7.5 * s - p[41]) * u; }
      }
      for (const c of RIG_LINKS) {
        if (c[0] >= n || c[1] >= n) continue;
        const a = c[0] * 4, b = c[1] * 4, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], d = Math.hypot(dx, dy) || 0.001;
        const L = c[2] * s;
        if (c[3] && d >= L) continue; // soft links: only keep apart
        const k = (d - L) / d * 0.5;
        p[a] += dx * k; p[a + 1] += dy * k; p[b] -= dx * k; p[b + 1] -= dy * k;
      }
      rigJoints(p, n, f, it === 4 ? musc : 0, it < 4 ? 0.6 : 1);
      // ground and walls are solved inside the loop so the body can't be pushed through the floor
      for (let j = 0, q = 0; j < p.length; j += 4, q++) {
        const x = p[j], y = p[j + 1], rad = (j === 40 ? 7 : 2) * s;
        if (x < 5) p[j] = 5; else if (x > scene.width - 5) p[j] = scene.width - 5;
        const pl = contact[q] || rigFloor(scene, x, y, rad, p[j + 3]);
        if (pl && x > pl.x - 1 && x < pl.x + pl.w + 1 && y + rad > pl.y) { p[j + 1] = pl.y - rad; contact[q] = pl; }
      }
    }
    for (let j = 0; j < p.length; j += 4) { // leash: limbs never stretch away from the hip
      if (j === 4) continue;
      const dx = p[j] - p[4], dy = p[j + 1] - p[5], d = Math.hypot(dx, dy), mx = (j === 40 ? 24 : j === 0 ? 16 : 30) * s;
      if (d > mx) { const k = mx / d; p[j] = p[4] + dx * k; p[j + 1] = p[5] + dy * k; p[j + 2] = p[j]; p[j + 3] = p[j + 1]; }
    }
    // contact response: small bounce on hard hits, otherwise stick to the floor with friction
    let mv = 0;
    for (let j = 0, q = 0; j < p.length; j += 4, q++) {
      const pl = contact[q];
      if (pl) {
        const vy = p[j + 1] - p[j + 3], vx = p[j] - p[j + 2] - (pl.dx || 0);
        p[j + 3] = vy > 4 * s ? p[j + 1] + vy * 0.25 : p[j + 1] - (pl.dy || 0);
        p[j + 2] = p[j] - vx * (abs(vx) < 0.6 * s ? 0 : 0.6) - (pl.dx || 0);
      }
      mv = Math.max(mv, abs(p[j] - p[j + 2]), abs(p[j + 1] - p[j + 3]));
    }
    // resting on the floor and slow: damp strongly so constraints settle instead of buzzing
    let nc = 0; for (const c of contact) if (c) nc++;
    if (nc >= 3 && mv < 4 * s && !e) {
      mv = 0;
      for (let j = 0; j < p.length; j += 4) { p[j + 2] = p[j] - (p[j] - p[j + 2]) * 0.3; p[j + 3] = p[j + 1] - (p[j + 1] - p[j + 3]) * 0.3; mv = Math.max(mv, abs(p[j] - p[j + 2]), abs(p[j + 1] - p[j + 3])); }
    }
    if (!e) { // settle: a body that stays still for half a second goes to sleep (costs nothing)
      const moving = contact.some(c => c && (c.dx || c.dy));
      r.still = mv < 0.35 * s && !moving ? (r.still || 0) + 1 : 0;
      if (r.still > 30) r.sleep = true;
    }
  }

  function rigFloor(scene, x, y, rad, prevY) {
    for (const pl of scene.platforms) {
      if (x > pl.x && x < pl.x + pl.w && y + rad > pl.y && prevY + rad <= pl.y + 7 + Math.max(0, -(pl.dy || 0))) return pl;
    }
    return null;
  }

  /** Wakes a sleeping body and adds velocity to it. */
  function rigWake(r) { r.sleep = false; r.still = 0; }

  /** Rotates point j of p around (cx, cy) by angle d. */
  function rotPt(p, j, cx, cy, cs, sn) {
    const dx = p[j] - cx, dy = p[j + 1] - cy;
    p[j] = cx + dx * cs - dy * sn; p[j + 1] = cy + dx * sn + dy * cs;
  }

  /** Keeps every joint inside its angle range. musc > 0 also pulls joints toward the standing pose. */
  function rigJoints(p, n, f, musc, k) {
    k = k || 1;
    for (const J of RIG_JOINTS) {
      const ch = J[2];
      if (J[0] >= n || J[1] >= n || ch[0] >= n) continue;
      const a = J[0] * 4, b = J[1] * 4, c = ch[0] * 4;
      const bx = p[b], by = p[b + 1];
      const rel = wrapA(Math.atan2(p[c + 1] - by, p[c] - bx) - Math.atan2(by - p[a + 1], bx - p[a]));
      const lo = f > 0 ? J[3] : -J[4], hi = f > 0 ? J[4] : -J[3];
      let d = rel < lo ? lo - rel : rel > hi ? hi - rel : 0;
      if (musc) d += wrapA(J[5] * f - (rel + d)) * musc;
      if (!d) continue;
      d = clamp(d * k, -0.5, 0.5);
      let cs = Math.cos(d * 0.75), sn = Math.sin(d * 0.75);
      for (const q of ch) rotPt(p, q * 4, bx, by, cs, sn);          // child side takes most of the fix
      cs = Math.cos(-d * 0.25); sn = Math.sin(-d * 0.25);
      rotPt(p, a, bx, by, cs, sn);                                     // parent side takes the rest
    }
  }

  function rigLines(ctx, p) {
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]); ctx.lineTo(p[4], p[5]);
    ctx.moveTo(p[0], p[1]); ctx.lineTo(p[8], p[9]); ctx.lineTo(p[12], p[13]);
    ctx.moveTo(p[0], p[1]); ctx.lineTo(p[16], p[17]); ctx.lineTo(p[20], p[21]);
    ctx.moveTo(p[4], p[5]); ctx.lineTo(p[24], p[25]); ctx.lineTo(p[28], p[29]);
    ctx.moveTo(p[4], p[5]); ctx.lineTo(p[32], p[33]); ctx.lineTo(p[36], p[37]);
    ctx.stroke();
  }

  /* ------------------------------------------------------------------ */
  /* Drawing                                                             */
  /* ------------------------------------------------------------------ */

  function limb(ax, ay, a1, a2, l1, l2) {
    const kx = ax + Math.sin(a1) * l1, ky = ay + Math.cos(a1) * l1;
    return [kx, ky, kx + Math.sin(a2) * l2, ky + Math.cos(a2) * l2];
  }

  function drawBomb(ctx, b, time, s) {
    const f = b.fuse, fl = f < 3 && Math.floor(time * (f < 1.5 ? 14 : 8)) % 2 === 0, bs = (s || 1) * (1 + (f < 3 ? Math.sin(time * 25) * 0.08 : 0));
    ctx.save(); ctx.scale(bs, bs);
    ctx.fillStyle = fl ? '#ff3b3b' : '#15151c'; ctx.strokeStyle = '#8a8aa8'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(0, 0, 9, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff55'; ctx.beginPath(); ctx.arc(-3, -3, 2.6, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#caa'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(3, -8); ctx.quadraticCurveTo(8, -14, 5, -18); ctx.stroke();
    ctx.fillStyle = Math.floor(time * 20) % 2 ? '#ffe14d' : '#ff8a2b'; ctx.beginPath(); ctx.arc(5, -19, 3 + Math.random() * 1.5, 0, TAU); ctx.fill();
    ctx.restore();
  }

  /** Draws the head and face. Origin = feet-space translated so head centre is at (0,-44). */
  function drawFace(ctx, e, col, time) {
    const ink = e.eyes || inkFor(col);
    ctx.fillStyle = col; ctx.lineWidth = 3; ctx.strokeStyle = col;
    ctx.beginPath(); ctx.arc(0, -44, 7.5, 0, TAU); ctx.fill(); ctx.stroke(); // solid head, same colour as the body
    const T = e.mood;
    const blink = (Math.floor(time * 10 + e.id * 7) % 40) === 0;
    col = ink;
    ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = 1.4;
    const scared = (e.bomb && e.bomb.fuse < 3) || e.scared > 0;
    if (e.stun > 0) { ctx.beginPath(); ctx.moveTo(1, -47); ctx.lineTo(4, -44); ctx.moveTo(4, -47); ctx.lineTo(1, -44); ctx.stroke(); }
    else if (T === 'cool') { ctx.fillStyle = '#111'; ctx.fillRect(0, -47.5, 7, 3); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.strokeRect(0, -47.5, 7, 3); ctx.strokeStyle = col; ctx.fillStyle = col; }
    else if (T === 'dumb') { ctx.beginPath(); ctx.arc(2, -46, 1.8, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.arc(5.5, -45, 0.9, 0, TAU); ctx.fill(); }
    else if (blink) { ctx.fillRect(1, -45.5, 5, 1.2); }
    else if (e.sneak && e.onGround && !scared) { const g = Math.sin(time * 1.7 + e.id) > 0 ? 1.2 : -0.4; ctx.beginPath(); ctx.ellipse(2.6 + g, -45.6, 1.4, 0.9, 0, 0, TAU); ctx.ellipse(5.8 + g, -45.6, 1.4, 0.9, 0, 0, TAU); ctx.fill(); ctx.fillRect(1, -47.6, 6.6, 0.9); }
    else { const r = scared || T === 'coward' ? 1.9 : 1.3; ctx.beginPath(); ctx.arc(2.5, -45.5, r, 0, TAU); ctx.arc(5.5, -45.5, r, 0, TAU); ctx.fill(); }
    ctx.lineWidth = 1.3;
    if (scared) { ctx.beginPath(); ctx.ellipse(4, -40.5, 1.6, 1.9, 0, 0, TAU); ctx.fill(); }
    else { ctx.beginPath(); ctx.arc(3.5, -42.5, 2.2, 0.2, Math.PI - 0.2); ctx.stroke(); }
    if (T === 'clown') { ctx.fillStyle = '#ff3b3b'; ctx.beginPath(); ctx.arc(7.5, -43.5, 2.4, 0, TAU); ctx.fill(); }
    if (T === 'coward') { ctx.fillStyle = '#7dd3ff'; ctx.beginPath(); ctx.ellipse(-6, -48, 1.5, 2.4, 0, 0, TAU); ctx.fill(); }
    if (T === 'shy') { ctx.fillStyle = '#ff5f8a99'; ctx.beginPath(); ctx.arc(5, -42, 1.8, 0, TAU); ctx.fill(); }
  }

  /** Ragdoll pose of a live stickman (X X eyes, hat and bomb stay on). */
  function drawRagLive(ctx, e, time) {
    const p = e.rg.p, col = e.color, z = e.size || 1, ink = e.eyes || inkFor(col);
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = col; ctx.lineWidth = 3.4 * z; rigLines(ctx, p);
    const hx = p[40], hy = p[41], ang = Math.atan2(hy - p[1], hx - p[0]) + Math.PI / 2;
    ctx.translate(hx, hy); ctx.rotate(ang); ctx.scale((e.rg.f || 1) * z, z); ctx.translate(0, 44);
    ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, -44, 7.5, 0, TAU); ctx.fill(); ctx.stroke();
    xEyes(ctx, ink);
    ctx.beginPath(); ctx.ellipse(4, -40.6, 1.5, 1.8, 0, 0, TAU); ctx.fillStyle = ink; ctx.fill();
    drawHat(ctx, e.hat, col, time); ctx.restore();
    if (e.bomb) { ctx.save(); ctx.translate(hx, hy - 15 * z); ctx.scale(z, z); drawBomb(ctx, e.bomb, time); ctx.restore(); }
  }

  function xEyes(ctx, col) {
    ctx.strokeStyle = col; ctx.lineWidth = 1.4; ctx.beginPath();
    ctx.moveTo(0.8, -47); ctx.lineTo(3.4, -44.4); ctx.moveTo(3.4, -47); ctx.lineTo(0.8, -44.4);
    ctx.moveTo(4.6, -47); ctx.lineTo(7.2, -44.4); ctx.moveTo(7.2, -47); ctx.lineTo(4.6, -44.4); ctx.stroke();
  }

  /**
   * Draws one stickman with full procedural animation (idle, run, jump, fall, dash, push, stun,
   * holding a bomb, dancing, ragdoll, frozen). Works without a Scene too.
   */
  function drawStickman(ctx, e, time, run) {
    time = time || 0;
    run = run || DEFAULTS.run;
    if (e.frozen > 0) return drawFrozen(ctx, e, time);
    if (e.rg && e.rag > 0) return drawRagLive(ctx, e, time);
    const sp = Math.min(1, abs(e.vx) / run), running = e.onGround && sp > 0.08, ph = e.wt * 1.15;
    let bob = 0, lean = 0, sqx = 1, sqy = 1;
    if (running) { bob = -Math.abs(Math.sin(ph)) * 2.6 * sp; lean = 0.18 * sp * (e.vx * e.face > 0 ? 1 : -1); }
    else if (e.onGround) bob = Math.sin(time * 3 + e.id) * 0.8;
    if (e.land > 0) { const k = e.land / 0.15; sqy = 1 - 0.2 * k; sqx = 1 + 0.15 * k; }
    if (!e.onGround) { sqy = 1 + Math.min(0.12, abs(e.vy) / 5000); sqx = 1 / sqy; }
    const sneaking = e.sneak && e.onGround && e.dash <= 0 && !(e.stun > 0);
    if (sneaking) { bob = running ? -Math.abs(Math.sin(ph)) * 1.6 : Math.sin(time * 2 + e.id) * 0.5; lean = 0.36; }
    if (e.dash > 0) { lean = 0.45; sqx = 1.15; sqy = 0.9; }
    if (e.pushA > 0) lean = Math.max(lean, 0.35);
    ctx.save(); ctx.translate(e.x, e.y); if (e.size && e.size !== 1) ctx.scale(e.size, e.size);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(0, 1, 11, 3, 0, 0, TAU); ctx.fill();
    if (e.stun > 0) ctx.rotate(Math.sin(time * 18 + e.id) * 0.25);
    ctx.scale((e.face || 1) * sqx, sqy);
    const col = e.color;
    ctx.strokeStyle = col; ctx.lineWidth = 3.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const hipY = (sneaking ? -17 : -22) + bob;
    // legs
    let L = [];
    if (sneaking && running) { // tiptoe: slow, knees lifted high
      for (let i = 0; i < 2; i++) { const p = ph + i * Math.PI, lift = Math.max(0, Math.cos(p)), a1 = Math.sin(p) * 0.55 + lift * 0.75 + 0.1; L.push(limb(0, hipY, a1, a1 - 0.35 - lift * 1.7, 11, 11)); }
    }
    else if (sneaking) { const s = Math.sin(time * 2 + e.id) * 0.04; L = [limb(0, hipY, 0.8 + s, -0.25, 11, 11), limb(0, hipY, -0.1 - s, -0.8, 11, 11)]; }
    else if (e.onGround && !running) { const s = Math.sin(time * 3 + e.id) * 0.04; L = [limb(0, hipY, 0.18 + s, 0.08, 11, 11), limb(0, hipY, -0.18 - s, -0.08, 11, 11)]; }
    else if (running) { for (let i = 0; i < 2; i++) { const p = ph + i * Math.PI, th = Math.sin(p) * 0.85 * sp, kb = Math.max(0, Math.cos(p)) * 1.3 * sp + 0.1; L.push(limb(0, hipY, th, th - kb, 11, 11)); } }
    else if (e.vy < 0) L = [limb(0, hipY, 0.9, -0.2, 11, 11), limb(0, hipY, -0.3, -1.2, 11, 11)];
    else { const f = Math.sin(time * 16 + e.id) * 0.3; L = [limb(0, hipY, 0.5 + f, 0.1 + f, 11, 11), limb(0, hipY, -0.4 - f, -0.1 - f, 11, 11)]; }
    ctx.beginPath(); for (const l of L) { ctx.moveTo(0, hipY); ctx.lineTo(l[0], l[1]); ctx.lineTo(l[2], l[3]); } ctx.stroke();
    // torso
    const nx = Math.sin(lean) * 15, ny = hipY - Math.cos(lean) * 15;
    ctx.beginPath(); ctx.moveTo(0, hipY); ctx.lineTo(nx, ny); ctx.stroke();
    const sx = nx * 0.92, sy = ny + 1.5;
    // arms
    let A;
    if (e.bomb) { const w = Math.sin(time * (e.bomb.fuse < 3 ? 22 : 10)) * 0.15; A = [limb(sx, sy, Math.PI - 0.35 + w, Math.PI - 0.05, 9, 9), limb(sx, sy, Math.PI + 0.3 - w, Math.PI + 0.05, 9, 9)]; }
    else if (e.stun > 0 || (!e.onGround && e.vy > 200)) { const f = time * 20 + e.id; A = [limb(sx, sy, Math.PI * 0.75 + Math.sin(f) * 0.6, Math.PI * 0.6 + Math.sin(f + 1) * 0.8, 9, 9), limb(sx, sy, -Math.PI * 0.75 + Math.cos(f) * 0.6, -Math.PI * 0.6 + Math.cos(f + 1) * 0.8, 9, 9)]; }
    else if (!e.onGround) A = [limb(sx, sy, 2.3, 2.8, 9, 9), limb(sx, sy, -2.0, -2.6, 9, 9)];
    else if (running) { A = []; for (let i = 0; i < 2; i++) { const p = ph + i * Math.PI, a = -Math.sin(p) * 1.0 * sp; A.push(limb(sx, sy, a, a + 0.9 * sp + 0.2, 9, 9)); } }
    else { const s = Math.sin(time * 3 + e.id) * 0.05; A = [limb(sx, sy, 0.25 + s, 0.1, 9, 9), limb(sx, sy, -0.2 - s, -0.05, 9, 9)]; }
    if (sneaking && !e.bomb && !(e.pushA > 0)) { // sneaky hands held up in front of the chest
      const w = running ? Math.sin(ph) * 0.18 : Math.sin(time * 2 + e.id) * 0.06;
      A = [limb(sx, sy, 0.45 + w, 2.55 + w, 9, 9), limb(sx, sy, 0.15 - w, 2.85 - w, 9, 9)];
    }
    if (e.pushA > 0) { const k = e.pushA / 0.24; A = [limb(sx, sy, Math.PI / 2 - 0.15, Math.PI / 2 - 0.05, 9, 9 * (0.7 + 0.3 * k)), limb(sx, sy, Math.PI / 2 + 0.1, Math.PI / 2, 9, 9 * (0.7 + 0.3 * k))]; }
    else if (e.dance > 0 && !e.bomb) { const d = Math.sin(time * 12); A = [limb(sx, sy, Math.PI * 0.8 + d * 0.5, Math.PI * 0.9, 9, 9), limb(sx, sy, -Math.PI * 0.8 + d * 0.5, -Math.PI * 0.9, 9, 9)]; }
    ctx.beginPath(); for (const a of A) { ctx.moveTo(sx, sy); ctx.lineTo(a[0], a[1]); ctx.lineTo(a[2], a[3]); } ctx.stroke();
    // head
    const hx = nx * 1.05, hy = ny - 7.5;
    ctx.save(); ctx.translate(hx, hy + 44);
    drawFace(ctx, e, col, time);
    drawHat(ctx, e.hat, col, time);
    ctx.restore();
    if (e.bomb) { ctx.save(); ctx.translate(hx + 1, hy - 14); drawBomb(ctx, e.bomb, time); ctx.restore(); }
    if (e.shield > 0) { ctx.strokeStyle = '#7dd3ffcc'; ctx.fillStyle = '#7dd3ff22'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, -28, 30, 0, TAU); ctx.fill(); ctx.stroke(); }
    if ((e.boost > 0 || e.dash > 0) && abs(e.vx) > run * 0.9) { // speed lines
      const k = Math.min(1, (abs(e.vx) - run * 0.9) / (run * 0.6)), c = e.dash > 0 ? '255,255,255' : '255,225,77';
      ctx.lineCap = 'round'; ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const o = (time * 5 + i * 0.37 + e.id * 0.13) % 1, x0 = -11 - o * 18, len = (7 + 12 * k) * (1 - o * 0.6);
        ctx.strokeStyle = 'rgba(' + c + ',' + ((1 - o) * 0.65 * k).toFixed(3) + ')';
        ctx.beginPath(); ctx.moveTo(x0, -38 + i * 9); ctx.lineTo(x0 - len, -38 + i * 9); ctx.stroke();
      }
    }
    ctx.restore();
  }

  function rrect(ctx, x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); }

  /** Stickman inside a tumbling ice block. */
  function drawFrozen(ctx, e, time) {
    const b = e.iceBox(), z = e.size || 1;
    ctx.save(); ctx.translate(e.x, e.y - b.h / 2); ctx.rotate(e.ang || 0); ctx.scale(z, z);
    const fz = e._fz || { vx: 0, vy: 0, g: true, t: 0 };
    const sv = [e.x, e.y, e.vx, e.vy, e.onGround, e.stun, e.land, e.dash, e.frozen, e.size];
    e.x = 0; e.y = ICE_H - 1; e.vx = fz.vx; e.vy = fz.vy; e.onGround = fz.g; e.stun = 0; e.land = 0; e.dash = 0; e.frozen = 0; e.size = 1;
    try { drawStickman(ctx, e, fz.t); } finally { [e.x, e.y, e.vx, e.vy, e.onGround, e.stun, e.land, e.dash, e.frozen, e.size] = sv; }
    ctx.fillStyle = 'rgba(160,220,255,0.4)'; rrect(ctx, -ICE_W, -ICE_H, ICE_W * 2, ICE_H * 2, 7); ctx.fill();
    ctx.fillStyle = 'rgba(90,170,255,0.35)'; ctx.fillRect(-ICE_W + 2, ICE_H - 9, ICE_W * 2 - 4, 6);
    ctx.fillStyle = '#ffffff66'; ctx.fillRect(-ICE_W + 5, -ICE_H + 2, ICE_W * 2 - 10, 3);
    ctx.strokeStyle = '#e8f7ff'; ctx.lineWidth = 1.6; rrect(ctx, -ICE_W, -ICE_H, ICE_W * 2, ICE_H * 2, 7); ctx.stroke();
    ctx.strokeStyle = '#ffffff99'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(-ICE_W + 5, -ICE_H + 14); ctx.lineTo(-ICE_W + 12, -ICE_H + 7); ctx.moveTo(-ICE_W + 5, -ICE_H + 26); ctx.lineTo(-ICE_W + 20, -ICE_H + 11); ctx.stroke();
    if (e.frozen < 1) { ctx.strokeStyle = '#ffffffdd'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(-4, -ICE_H); ctx.lineTo(1, -14); ctx.lineTo(-5, -2); ctx.lineTo(3, 10); ctx.moveTo(1, -14); ctx.lineTo(10, -8); ctx.stroke(); }
    ctx.restore();
  }

  /** Name tag, bomb countdown ring and speech bubble above a stickman. */
  function drawLabels(ctx, e) {
    ctx.textAlign = 'center';
    const z = e.size || 1;
    let top = e.y - 74 * z;
    if (e.bomb) {
      const f = Math.max(0, e.bomb.fuse), k = f / (e.bomb.max || 10), cy = e.y - 100 * z, danger = f < 3;
      ctx.fillStyle = danger ? '#ff3b5ccc' : '#0b0d1ecc'; ctx.beginPath(); ctx.arc(e.x, cy, 15, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#ffffff33'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(e.x, cy, 15, 0, TAU); ctx.stroke();
      ctx.strokeStyle = danger ? '#fff' : k < 0.5 ? '#ffb34d' : '#46e0a0'; ctx.beginPath(); ctx.arc(e.x, cy, 15, -Math.PI / 2, -Math.PI / 2 + TAU * k); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = 'bold ' + (danger ? 13 : 12) + 'px system-ui'; ctx.fillText(f < 3 ? f.toFixed(1) : Math.ceil(f), e.x, cy + 4.5);
      top = cy - 22;
    }
    if (e.showName && e.name) { ctx.font = 'bold 12px system-ui'; ctx.fillStyle = e.player ? '#ffe14d' : e.color; ctx.fillText(e.name, e.x, top); top -= 16; }
    if (e.textT > 0 && e.text) {
      ctx.font = '13px system-ui';
      const tw = ctx.measureText(e.text).width + 14, yy = top - 4;
      ctx.fillStyle = '#fffffff0'; rrect(ctx, e.x - tw / 2, yy - 14, tw, 20, 8); ctx.fill();
      ctx.fillStyle = '#14163a'; ctx.fillText(e.text, e.x, yy);
    }
  }

  /** Detached head (after death). */
  function drawHead(ctx, d, time) {
    ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(d.a); if (d.s && d.s !== 1) ctx.scale(d.s, d.s); ctx.globalAlpha = Math.min(1, d.life);
    ctx.fillStyle = d.c; ctx.strokeStyle = d.c; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 7.5, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = d.ink || inkFor(d.c); ctx.lineWidth = 1.3; ctx.beginPath();
    ctx.moveTo(0.6, -3.2); ctx.lineTo(3.4, -0.4); ctx.moveTo(3.4, -3.2); ctx.lineTo(0.6, -0.4);
    ctx.moveTo(4.4, -3.2); ctx.lineTo(7, -0.4); ctx.moveTo(7, -3.2); ctx.lineTo(4.4, -0.4); ctx.stroke();
    ctx.beginPath(); ctx.arc(3.8, 3.4, 1.8, Math.PI + 0.3, -0.3); ctx.stroke();
    ctx.fillStyle = d.c; ctx.fillRect(-1.5, 7, 3, 3);
    ctx.strokeStyle = d.c;
    ctx.translate(0, 44); drawHat(ctx, d.hat, d.c, time); ctx.restore(); ctx.globalAlpha = 1;
  }

  /* ------------------------------------------------------------------ */
  /* Scene: world + physics + effects                                    */
  /* ------------------------------------------------------------------ */

  class Scene {
    /**
     * @param {object} [o]
     * @param {number} [o.width=2000] world width (x is clamped to 0..width)
     * @param {Array}  [o.platforms] [{x, y, w, h, solid, move:{dx, dy, speed}}]; solid = blocks from the sides
     * @param {Audio}  [o.audio] an Audio instance for automatic sounds
     * @param {function} [o.random] random source; pass StickmanKit.rng(seed) for repeatable results
     * @param {boolean} [o.splatter=true] colour splatter + ground stains
     * @param {number} [o.killY] y below which characters fall out of the world and die
     */
    constructor(o) {
      o = o || {};
      Object.assign(this, DEFAULTS, o.physics || {});
      this.width = o.width || 2000;
      this.platforms = [];
      this.sticks = [];
      this.parts = [];
      this.stains = [];
      this.corpses = [];
      this.heads = [];
      this.time = 0;
      this.audio = o.audio || null;
      this.random = o.random || Math.random;
      this.splatter = o.splatter !== false;
      this.killY = o.killY == null ? 1400 : o.killY;
      this.shake = 0;
      this.onDeath = null; // callback(stick)
      this._acc = 0;
      for (const p of o.platforms || []) this.addPlatform(p);
    }

    r(a, b) { return a + this.random() * (b - a); }

    addPlatform(p) {
      const q = Object.assign({ h: 16, solid: false, dx: 0, dy: 0 }, p);
      if (q.move) { q._ox = q.x; q._oy = q.y; q._t = 0; }
      this.platforms.push(q);
      return q;
    }

    /** Adds a stickman (or creates one from options). */
    add(s) {
      if (!(s instanceof Stickman)) s = new Stickman(s);
      s.scene = this;
      this.sticks.push(s);
      return s;
    }

    remove(s) { const i = this.sticks.indexOf(s); if (i >= 0) this.sticks.splice(i, 1); s.scene = null; }

    /** Advances the scene by real elapsed seconds (runs fixed 1/60 steps inside). */
    update(dt) {
      this._acc = Math.min(this._acc + dt, 0.1);
      while (this._acc >= 1 / 60) { this.step(1 / 60); this._acc -= 1 / 60; }
    }

    /** One fixed step. Call this yourself if you run your own fixed loop. */
    step(dt) {
      this.time += dt;
      for (const p of this.platforms) {
        if (!p.move) continue;
        const m = p.move, ox = p.x, oy = p.y;
        p._t += dt * (m.speed || 1);
        p.x = p._ox + Math.sin(p._t) * (m.dx || 0);
        p.y = p._oy + Math.sin(p._t) * (m.dy || 0);
        p.dx = p.x - ox; p.dy = p.y - oy;
      }
      for (const s of this.sticks) if (s.alive) this._physics(s, dt);
      this._pushes();
      for (let i = this.corpses.length - 1; i >= 0; i--) {
        const c = this.corpses[i];
        c.life -= dt;
        rigStep(c.rg, dt, null, this);
        if (c.life <= 0 || c.rg.p[5] > this.killY) this.corpses.splice(i, 1);
      }
      this._heads(dt);
      this._particles(dt);
      if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 30);
    }

    _physics(e, dt) {
      const I = e.input, A = this.audio, loud = e.player, z = e.size || 1;
      if (e.held) { // dragged by the pointer: only timers and the ragdoll run
        e.textT -= dt; e.stun = Math.max(e.stun, 0.1); e.onGround = false; e.standing = null; e._fs = 0;
        I.jump = I.dash = I.push = false;
        if (e.rg && e.rag > 0) { e.rag = Math.max(e.rag, 0.3); rigStep(e.rg, dt, e, this); }
        return;
      }
      e.wt += dt * Math.max(2, abs(e.vx) / 34);
      e.coyote = e.onGround ? 0.1 : e.coyote - dt;
      e.jcd -= dt; e.dashCd -= dt; e.pushCd -= dt; e.pushA -= dt; e.land -= dt; e.textT -= dt;
      e.shield -= dt; e.boost -= dt; e.scared -= dt; e.dance -= dt;
      if (e.frozen > 0) { e.frozen -= dt; if (e.frozen <= 0) this._unfreeze(e); }
      if (e.rag > 0) { e.rag -= dt; if (e.rag <= 0) { e.rag = 0; e.rg = null; } }
      if (e.standing && e.onGround) { e.x += e.standing.dx || 0; e.y += e.standing.dy || 0; }
      e.sneak = !!I.sneak && e.dash <= 0;
      const run = this.run * e.speed * (e.boost > 0 ? 1.45 : 1) * (e.sneak && e.onGround ? this.sneakSpeed : 1);
      if (e.stun > 0) { e.stun -= dt; if (e.onGround) e.vx *= Math.max(0, 1 - (e.frozen > 0 ? 0.3 : 3) * dt); }
      else {
        if (I.dir) e.face = I.dir > 0 ? 1 : -1;
        e.vx += ((I.dir || 0) * run - e.vx) * Math.min(1, (e.onGround ? 16 : 6) * dt);
        if (I.jump && e.jcd <= 0) {
          if (e.onGround || e.coyote > 0) { e.vy = this.jump * e.jumpPower; e.onGround = false; e.coyote = 0; e.jumps = 1; e.standing = null; e.jcd = 0.12; this.puff(e.x, e.y, 4); if (A) A.jump(e.x, false, loud); }
          else if (e.jumps > 0) { e.vy = this.jump * 0.92 * e.jumpPower; e.jumps--; e.jcd = 0.12; this.puff(e.x, e.y, 3); if (A) A.jump(e.x, true, loud); }
        }
        if (I.push && e.pushCd <= 0) { e.pushCd = this.pushCooldown; e.pushA = 0.24; e._wantPush = true; }
        if (I.dash && e.dashCd <= 0) { e.dash = this.dashTime; e.dashCd = this.dashCooldown; if (A) A.dash(e.x, loud); }
        if (e.dash > 0) { e.dash -= dt; e.vx = e.face * this.dashSpeed; if (e.vy > 0) e.vy *= 0.5; }
      }
      // input is edge-triggered: clear one-shot buttons after use
      I.jump = false; I.dash = false; I.push = false;
      e.vy = Math.min(this.maxFall, e.vy + this.gravity * dt);
      const py = e.y, px0 = e.x;
      e.x += e.vx * dt; e.y += e.vy * dt;
      const wasG = e.onGround, vyPre = e.vy;
      e.onGround = false; e.standing = null;
      if (e.vy >= 0) {
        for (const p of this.platforms) {
          if (py <= p.y + 3 + Math.max(0, -(p.dy || 0)) && e.y >= p.y && e.x > p.x - 5 && e.x < p.x + p.w + 5) {
            e.y = p.y; e.vy = 0; e.onGround = true; e.standing = p; e.jumps = 1;
            if (!wasG && vyPre > 350) { e.land = 0.15; if (vyPre > 600 && A && !e.sneak) A.land(e.x, loud); if (vyPre > 800) this.puff(e.x, e.y, 3); }
            break;
          }
        }
        if (!e.onGround) for (const f of this.sticks) { // stand on frozen ice blocks
          if (f === e || !f.alive || !(f.frozen > 0)) continue;
          const b = f.iceBox(), top = f.y - b.h;
          if (py <= top + 3 && e.y >= top && abs(e.x - f.x) < b.w + 3) { e.y = top; e.vy = 0; e.onGround = true; e.standing = { dx: f.vx / 60 }; e.jumps = 1; break; }
        }
      }
      const hw = e.frozen > 0 ? e.iceBox().w : 9 * z;
      for (const p of this.platforms) {
        if (!p.solid) continue;
        if (e.y > p.y + 4 && e.y - 40 * z < p.y + p.h && e.x + hw > p.x && e.x - hw < p.x + p.w) {
          if (px0 + hw <= p.x + 3) { e.x = p.x - hw; if (e.vx > 0) { if (e.frozen > 0) { e.av -= Math.min(6, e.vx * 0.012); e.vx *= -0.3; } else e.vx = 0; } }
          else if (px0 - hw >= p.x + p.w - 3) { e.x = p.x + p.w + hw; if (e.vx < 0) { if (e.frozen > 0) { e.av += Math.min(6, -e.vx * 0.012); e.vx *= -0.3; } else e.vx = 0; } }
          else if (py - 40 * z >= p.y + p.h - 3 && e.vy < 0) { e.vy = 0; e.y = p.y + p.h + 41 * z; }
          else { e.y = p.y; e.vy = 0; e.onGround = true; e.standing = p; }
        }
      }
      if (e.frozen > 0) this._iceSpin(e, dt, wasG, vyPre);
      if (e.x < 20) { e.x = 20; e.vx = 0; } if (e.x > this.width - 20) { e.x = this.width - 20; e.vx = 0; }
      if (e.y > this.killY - 600 && e.vy > 500 && !e._fs) { e._fs = 1; if (A) A.meme('mfade', { x: e.x, chance: e.player ? 0.6 : 0.2 }); }
      if (e.onGround) e._fs = 0;
      if (e.rg && e.rag > 0) rigStep(e.rg, dt, e, this);
      if (e.y > this.killY) this._kill(e, 0, 0, { fell: true });
    }

    _iceSpin(e, dt, wasG, vyPre) {
      if (e.onGround) {
        const sp = e.standing;
        if (sp && sp.w) { const over = e.x < sp.x + 6 ? -1 : e.x > sp.x + sp.w - 6 ? 1 : 0; if (over) e.av += over * 10 * dt; }
        if (!wasG && vyPre > 450) e.av += this.r(-1, 1) * vyPre * 0.005;
        const a = e.ang, up = Math.round(a / Math.PI) * Math.PI, rest = abs(a - up) < ICE_ANG ? up : up + sgn(a - up) * Math.PI / 2;
        e.av += ((rest - a) * 32 - e.av * 4.5) * dt;
        if (abs(e.vx) > 60) e.av += sgn(e.vx) * abs(e.vx) * 0.0006;
      } else e.av *= 1 - 0.3 * dt;
      e.ang += e.av * dt;
    }

    _unfreeze(e) {
      e.frozen = 0; e.ang = 0; e.av = 0; e.stun = Math.max(e.stun, 0.15);
      for (let i = 0; i < 14; i++) {
        const a = this.random() * TAU, v = this.r(80, 320);
        this.parts.push({ x: e.x + this.r(-12, 12), y: e.y - this.r(5, 55), vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, life: this.r(0.4, 0.8), max: 0.8, s: this.r(3, 6), c: this.random() < 0.5 ? '#e8f7ff' : '#9fd8ff', g: 900, k: 'spark' });
      }
      if (this.audio) this.audio.tone(2400, 900, 0.12, 'triangle', 0.03 * this.audio.distance(e.x));
    }

    /** Resolves pushes requested this step: shove the nearest character in front into a ragdoll. */
    _pushes() {
      for (const e of this.sticks) {
        if (!e._wantPush) continue;
        e._wantPush = false;
        if (!e.alive) continue;
        let best = null, bd = 1e9;
        for (const o of this.sticks) {
          if (o === e || !o.alive) continue;
          const dx = o.x - e.x, dy = o.y - e.y;
          const z = Math.max(e.size || 1, o.size || 1);
          if (abs(dy) > 50 * z || dx * e.face < -10) continue;
          const d = abs(dx);
          if (d < this.pushRange * z + (e.dash > 0 ? 30 : 0) && d < bd) { bd = d; best = o; }
        }
        if (!best) { if (this.audio) this.audio.play('dash', { vol: 0.2, x: e.x, rate: 1.4 }); continue; }
        const ratio = clamp((e.size || 1) / (best.size || 1), 0.4, 2.5); // big pushes small harder
        this.shove(best, e.face * this.pushPower * ratio, -260 * Math.sqrt(ratio), e);
      }
    }

    /**
     * Shoves a character: ragdoll + knockback + splatter + sound.
     * @param {Stickman} o victim
     * @param {number} vx horizontal impulse
     * @param {number} vy vertical impulse
     * @param {Stickman} [by] attacker
     */
    shove(o, vx, vy, by) {
      if (!o.alive) return;
      if (o.shield > 0) { o.shield = 0; this.sparks(o.x, o.y - 28, 12, '#7dd3ff'); return; }
      if (o.frozen > 0) { o.vx += vx * 0.8; o.vy += vy * 0.6; o.av += sgn(vx) * 3; return; }
      o.ragdoll(o.player ? 0.65 : 1.15, vx, vy);
      if (o.bomb) o.scared = 1;
      const z = o.size || 1;
      this.splat(o.x, o.y - 28 * z, o.color, 6, sgn(vx), 260);
      this.sparks(o.x, o.y - 30 * z, 6, '#fff', 260);
      const A = this.audio;
      if (A) {
        A.slap(o.x);
        A.hurt(o.x, o.player);
        if (by && by.player) A.meme('mlong', { x: o.x, chance: 0.12 });
        else if (o.player) A.meme('mshort', { x: o.x, chance: 0.2 });
      }
      this.shake = Math.max(this.shake, by && by.player ? 4 : 2);
    }

    /**
     * Explosion with knockback. Characters inside `radius` are thrown; inside `killRadius` they die.
     * @returns {Stickman[]} the characters that died
     */
    explode(x, y, o) {
      o = o || {};
      const radius = o.radius || 170, killR = o.killRadius == null ? 45 : o.killRadius, power = o.power || 900, big = o.big !== false;
      this.boomFx(x, y, big);
      if (this.audio) this.audio.boom(x, o.near != null ? o.near : true);
      this.shake = Math.max(this.shake, big ? 14 : 7);
      const dead = [];
      for (const c of this.corpses) { // bodies on the floor get thrown too
        const q = c.rg.p, dx = q[4] - x, dy = q[5] - y, d = Math.hypot(dx, dy);
        if (d < radius) { const k = 1 - d / radius, dir = sgn(dx) || 1; rigKick(c.rg, dir * power * k * 0.9, -power * k * 0.8, this.random); c.life = Math.max(c.life, 3); }
      }
      for (const e of this.sticks) {
        if (!e.alive) continue;
        const dx = e.x - x, dy = (e.y - 25 * (e.size || 1)) - y, d = Math.hypot(dx, dy) / Math.sqrt(e.size || 1);
        if (d > radius) continue;
        const k = 1 - d / radius, dir = sgn(dx) || 1;
        if (d < killR && o.kill !== false && !(e.shield > 0)) { dead.push(e); this._kill(e, dir * power * 0.6, -power * 0.7, { boom: true }); continue; }
        if (e.shield > 0 && k > 0.4) { e.shield = 0; this.sparks(e.x, e.y - 28, 12, '#7dd3ff'); continue; }
        e.vx += dir * power * k * 0.8; e.vy = Math.min(e.vy, -power * k * 0.75); e.onGround = false; e.standing = null;
        if (k > 0.25 && !(e.frozen > 0)) {
          e.ragdoll(0.7 + k * 0.7, dir * power * k * 0.3, -power * k * 0.3);
          if (k > 0.4) { this.splat(e.x, e.y - 28, e.color, 4 + ((k * 8) | 0), dir, 340); if (this.audio) { this.audio.hurt(e.x, e.player); this.audio.meme('mlong', { x: e.x, chance: 0.3 }); } }
        }
      }
      return dead;
    }

    /**
     * Drops a limp ragdoll body (no character) - handy for testing physics or as props.
     * @param {object} [o] {color, size, vx, vy, face, life (seconds, default 30), head (default true)}
     */
    addBody(x, y, o) {
      o = o || {};
      const z = o.size || 1, f = o.face || (this.random() < 0.5 ? -1 : 1);
      const rg = rigMake(x, y, f, o.vx || 0, o.vy || 0, this.r(-4, 4) / z, 40, o.head !== false, this.random, z);
      const body = { rg, c: o.color || 'hsl(' + ((this.random() * 360) | 0) + ',85%,66%)', life: o.life || 30, s: z, hat: o.hat || 'none' };
      this.corpses.push(body);
      if (this.corpses.length > 36) this.corpses.shift();
      return body;
    }

    _kill(e, vx, vy, opt) {
      if (!e.alive) return;
      e.alive = false; e.bomb = null;
      const A = this.audio;
      if (!opt.fell) {
        const z = e.size || 1;
        const rg = rigMake(e.x, e.y, e.face, e.vx * 0.5 + vx, e.vy * 0.3 + vy, this.r(-9, 9) / z, 260, false, this.random, z);
        this.corpses.push({ rg, c: e.color, life: opt.life || 6, s: z });
        if (this.corpses.length > 36) this.corpses.shift();
        this.heads.push({ s: z, ink: e.eyes || null, x: e.x, y: e.y - 44 * z, vx: vx * 0.6 + this.r(-120, 120), vy: Math.min(-350, vy * 0.9) - this.r(0, 200), a: 0, av: this.r(-12, 12), life: opt.headLife || 8, kc: 0.3, c: e.color, hat: e.hat });
        this.splat(e.x, e.y - 30 * z, e.color, Math.round(16 * Math.sqrt(z)), sgn(vx), 420);
        this.sparks(e.x, e.y - 30 * z, 10, e.color, 380);
        if (A) { if (!A.meme(e.player ? 'mfah' : ['mfah', 'mlong'], { x: e.x, chance: e.player ? 1 : 0.35, delay: e.player ? 0.35 : 0.25 })) A.die(e.x); }
      } else if (A) A.splat(e.x);
      if (this.onDeath) this.onDeath(e, opt);
    }

    _heads(dt) {
      for (let i = this.heads.length - 1; i >= 0; i--) {
        const d = this.heads[i];
        d.life -= dt; d.kc -= dt;
        if (d.life <= 0 || d.y > this.killY) { this.heads.splice(i, 1); continue; }
        d.vy = Math.min(1600, d.vy + this.gravity * 0.81 * dt);
        const ox = d.x, oy = d.y;
        d.x += d.vx * dt; d.y += d.vy * dt;
        let g = false;
        const hr = 7.5 * (d.s || 1);
        for (const p of this.platforms) {
          if (d.vy >= 0 && d.x > p.x - 3 && d.x < p.x + p.w + 3 && oy + hr <= p.y + 5 && d.y + hr >= p.y) {
            d.y = p.y - hr;
            if (d.vy > 240) { d.vy *= -0.45; d.vx *= 0.85; if (d.vy < -180 && this.audio) this.audio.play('land', { vol: 0.25, x: d.x, gap: 0.12, rate: 1.6 }); } else d.vy = 0;
            d.x += p.dx || 0; g = true; break;
          }
        }
        for (const p of this.platforms) {
          if (p.solid && d.y > p.y + 2 && d.y < p.y + p.h && d.x + 7 > p.x && d.x - 7 < p.x + p.w) {
            if (ox + 7 <= p.x + 3) { d.x = p.x - 7; d.vx = -d.vx * 0.5; } else if (ox - 7 >= p.x + p.w - 3) { d.x = p.x + p.w + 7; d.vx = -d.vx * 0.5; }
          }
        }
        if (d.x < 10) { d.x = 10; d.vx = abs(d.vx) * 0.5; } if (d.x > this.width - 10) { d.x = this.width - 10; d.vx = -abs(d.vx) * 0.5; }
        if (g) { d.vx *= Math.max(0, 1 - 1.1 * dt); d.av = d.vx / hr; } else d.av *= 1 - 0.3 * dt;
        d.a += d.av * dt;
        if (d.kc <= 0) for (const e of this.sticks) { // kick the head by running into it
          if (!e.alive || e.frozen > 0) continue;
          const ez = e.size || 1, dx = d.x - e.x, dy = d.y - (e.y - 10 * ez);
          if (abs(dx) < 8 * ez + hr && abs(dy) < 10 * ez + hr && (abs(e.vx) > 40 || e.dash > 0)) {
            const dir = sgn(dx) || e.face || 1;
            d.vx = dir * (240 + abs(e.vx) * 1.15); d.vy = -300 - abs(e.vx) * 0.7 - (e.dash > 0 ? 250 : 0); d.kc = 0.25; d.life = Math.max(d.life, 4);
            if (this.audio) { this.audio.play('slap', { vol: e.player ? 0.35 : 0.15, x: d.x, gap: 0.1 }); if (e.player) this.audio.meme('mshort', { x: d.x, chance: 0.35 }); }
            break;
          }
        }
      }
    }

    _particles(dt) {
      const P = this.parts;
      for (let i = P.length - 1; i >= 0; i--) {
        const p = P[i];
        p.life -= dt;
        if (p.life <= 0) { P.splice(i, 1); continue; }
        const oy = p.y;
        p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.k === 'drop' && p.vy > 0) {
          for (const pl of this.platforms) {
            if (p.x > pl.x && p.x < pl.x + pl.w && p.y >= pl.y && oy <= pl.y + 3) { this.stainAt(p.x, pl.y, p.c, p.s * this.r(1.6, 2.8), this.r(10, 16)); P.splice(i, 1); break; }
          }
        }
      }
      for (let i = this.stains.length - 1; i >= 0; i--) if ((this.stains[i].life -= dt) <= 0) this.stains.splice(i, 1);
    }

    /* ---- effects ---- */

    /** Small dust cloud (jumps, landings). */
    puff(x, y, n) { if (this.parts.length > 700) return; for (let i = 0; i < n; i++) this.parts.push({ x: x + this.r(-8, 8), y: y - 2, vx: this.r(-70, 70), vy: this.r(-90, -10), life: 0.4, max: 0.4, s: this.r(3, 6), c: '#cfd3ff', g: 200, k: 'smoke' }); }

    sparks(x, y, n, c, sp) { if (this.parts.length > 700) n = Math.min(n, 4); for (let i = 0; i < n; i++) { const a = this.random() * TAU, v = this.r(60, sp || 360); this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80, life: this.r(0.3, 0.8), max: 0.8, s: this.r(2, 5), c: c || '#ffb34d', g: 600, k: 'spark' }); } }

    confetti(x, y, n) { if (this.parts.length > 800) return; for (let i = 0; i < n; i++) this.parts.push({ x: x + this.r(-80, 80), y: y - this.r(0, 120), vx: this.r(-120, 120), vy: this.r(-300, -60), life: this.r(1.5, 2.6), max: 2.6, s: this.r(4, 7), c: 'hsl(' + ((this.random() * 360) | 0) + ',90%,62%)', g: 380, k: 'conf' }); }

    /** Colour drops that fly out and leave stains where they land. dir: -1 / 0 / 1. */
    splat(x, y, c, n, dir, sp) {
      if (this.parts.length > 760) n = Math.min(n, 6);
      for (let i = 0; i < n; i++) {
        const a = dir ? (dir > 0 ? this.r(-1.2, 0.3) : Math.PI + this.r(-0.3, 1.2)) : this.r(-Math.PI, 0) - this.r(0, 0.4) * (this.random() < 0.5 ? -1 : 1);
        const v = this.r(80, sp || 300);
        this.parts.push({ x: x + this.r(-4, 4), y: y + this.r(-4, 4), vx: Math.cos(a) * v, vy: Math.sin(a) * v - this.r(60, 180), life: this.r(1.2, 2), max: 2, s: this.r(2.2, 4.8), c, g: 1400, k: 'drop' });
      }
    }

    /** Puts a stain on the platform under (x, y). Stains ride along with moving platforms. */
    stainAt(x, y, c, w, life) {
      let best = null;
      for (const pl of this.platforms) if (x >= pl.x && x <= pl.x + pl.w && abs(pl.y - y) < 10) { best = pl; break; }
      if (!best) return;
      this.stains.push({ pl: best, ox: x - best.x, w, c, life, max: life });
      if (this.stains.length > 260) this.stains.splice(0, this.stains.length - 260);
    }

    /** Explosion visuals only: flash, 2 shock rings, fireballs, embers, scorch mark. */
    boomFx(x, y, big) {
      const P = this.parts;
      P.push({ x, y, vx: 0, vy: 0, life: 0.14, max: 0.14, s: big ? 120 : 80, c: '#fff8d8', g: 0, k: 'flash' });
      P.push({ x, y, vx: 0, vy: 0, life: 0.42, max: 0.42, s: big ? 190 : 130, c: '#ffe7a0', g: 0, k: 'ring' });
      P.push({ x, y, vx: 0, vy: 0, life: 0.6, max: 0.6, s: big ? 120 : 90, c: '#ff8a2b', g: 0, k: 'ring' });
      const FC = ['#fff2a8', '#ffd24d', '#ff8a2b', '#ff4d3d', '#ff8a2b'];
      for (let i = 0; i < (big ? 18 : 12); i++) { const a = this.random() * TAU, v = this.r(40, big ? 320 : 240); P.push({ x: x + this.r(-8, 8), y: y + this.r(-8, 8), vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.8 - 60, life: this.r(0.3, 0.7), max: 0.7, s: this.r(9, big ? 24 : 18), c: FC[(this.random() * FC.length) | 0], g: -160, k: 'fire' }); }
      for (let i = 0; i < 8; i++) P.push({ x, y, vx: this.r(-520, 520), vy: this.r(-640, -120), life: this.r(0.6, 1.1), max: 1.1, s: this.r(2, 3.5), c: '#ffd24d', g: 900, k: 'ember' });
      for (let dy = 0; dy < 60; dy += 6) { const n = this.stains.length; this.stainAt(x, y + dy, '#000000', this.r(34, 48), 9); if (this.stains.length > n) break; }
    }

    /* ---- drawing ---- */

    /** Simple default platform look. Replace with your own art if you like. */
    drawPlatforms(ctx, o) {
      o = o || {};
      for (const p of this.platforms) {
        ctx.fillStyle = p.color || (p.solid ? (o.ground || '#2a2f5a') : (o.plank || '#4a4f86'));
        ctx.fillRect(p.x, p.y, p.w, p.h);
        ctx.fillStyle = p.top || (o.top || '#7d86ff');
        ctx.fillRect(p.x, p.y, p.w, 3);
      }
    }

    /** Draws stains, corpses, heads, stickmen, labels and particles in the right order. */
    draw(ctx, o) {
      o = o || {};
      const t = this.time;
      if (this.splatter) for (const st of this.stains) {
        const x = st.pl.x + st.ox;
        ctx.globalAlpha = Math.min(1, st.life / 2.5) * (st.c === '#000000' ? 0.45 : 0.9);
        ctx.fillStyle = st.c; ctx.beginPath(); ctx.ellipse(x, st.pl.y + 1.2, st.w, Math.max(1.6, st.w * 0.22), 0, 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (const r of this.corpses) {
        const p = r.rg.p;
        ctx.globalAlpha = Math.min(1, r.life); ctx.strokeStyle = r.c; ctx.lineWidth = 3.4 * (r.s || 1); rigLines(ctx, p);
        if (p.length > 40) { // body with a head (from addBody)
          const z = r.s || 1, ang = Math.atan2(p[41] - p[1], p[40] - p[0]) + Math.PI / 2;
          ctx.save(); ctx.translate(p[40], p[41]); ctx.rotate(ang); ctx.scale((r.rg.f || 1) * z, z); ctx.translate(0, 44);
          ctx.fillStyle = r.c; ctx.strokeStyle = r.c; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, -44, 7.5, 0, TAU); ctx.fill(); ctx.stroke();
          xEyes(ctx, inkFor(r.c)); drawHat(ctx, r.hat, r.c, t); ctx.restore();
        } else if (this.splatter) { ctx.fillStyle = r.c; ctx.beginPath(); ctx.arc(p[0], p[1], 3.2 * (r.s || 1), 0, TAU); ctx.fill(); }
      }
      ctx.globalAlpha = 1;
      for (const d of this.heads) drawHead(ctx, d, t);
      const order = this.sticks.filter(s => s.alive).sort((a, b) => (a.player ? 1 : 0) - (b.player ? 1 : 0));
      for (const s of order) drawStickman(ctx, s, t, this.run);
      if (o.labels !== false) for (const s of order) drawLabels(ctx, s);
      for (const p of this.parts) {
        const k = Math.max(0, p.life / p.max);
        ctx.globalAlpha = k; ctx.fillStyle = p.c;
        if (p.k === 'smoke') { ctx.beginPath(); ctx.arc(p.x, p.y, p.s * (2 - k), 0, TAU); ctx.fill(); }
        else if (p.k === 'drop') { if (!this.splatter) continue; ctx.globalAlpha = Math.min(1, k * 2); ctx.beginPath(); ctx.arc(p.x, p.y, p.s * 0.55, 0, TAU); ctx.fill(); }
        else if (p.k === 'fire') { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = k * 0.85; ctx.beginPath(); ctx.arc(p.x, p.y, p.s * (0.5 + (1 - k) * 0.9), 0, TAU); ctx.fill(); ctx.globalCompositeOperation = 'source-over'; }
        else if (p.k === 'flash') { ctx.globalCompositeOperation = 'lighter'; const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.s); g.addColorStop(0, 'rgba(255,248,216,' + k.toFixed(3) + ')'); g.addColorStop(1, 'rgba(255,160,60,0)'); ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(p.x - p.s, p.y - p.s, p.s * 2, p.s * 2); ctx.globalCompositeOperation = 'source-over'; }
        else if (p.k === 'ring') { const tt = 1 - k; ctx.strokeStyle = p.c; ctx.lineWidth = 2 + 7 * k; ctx.globalAlpha = k * 0.9; ctx.beginPath(); ctx.arc(p.x, p.y, 8 + p.s * (1 - (1 - tt) * (1 - tt)), 0, TAU); ctx.stroke(); }
        else ctx.fillRect(p.x, p.y, p.s, p.s);
      }
      ctx.globalAlpha = 1;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Camera                                                              */
  /* ------------------------------------------------------------------ */

  class Camera {
    constructor(o) { o = o || {}; this.x = 0; this.y = 0; this.zoom = o.zoom || 1; this.smooth = o.smooth == null ? 6 : o.smooth; this.offsetY = o.offsetY == null ? -60 : o.offsetY; }
    /** Moves smoothly toward a target (centre of screen). */
    follow(tx, ty, dt, snap) { const k = snap ? 1 : Math.min(1, this.smooth * dt); this.x += (tx - this.x) * k; this.y += (ty + this.offsetY - this.y) * k; }
    /**
     * Sets the canvas transform. viewW/viewH are CSS pixels, dpr the device pixel ratio. shake from scene.shake.
     */
    apply(ctx, viewW, viewH, dpr, shake) {
      const s = this.zoom * (dpr || 1);
      const sx = shake ? (Math.random() * 2 - 1) * shake : 0, sy = shake ? (Math.random() * 2 - 1) * shake : 0;
      ctx.setTransform(s, 0, 0, s, (viewW / 2 - this.x * this.zoom + sx) * (dpr || 1), (viewH / 2 - this.y * this.zoom + sy) * (dpr || 1));
    }
    screenToWorld(px, py, viewW, viewH) { return { x: (px - viewW / 2) / this.zoom + this.x, y: (py - viewH / 2) / this.zoom + this.y }; }
  }

  /* ------------------------------------------------------------------ */
  /* Input: keyboard + touch buttons                                     */
  /* ------------------------------------------------------------------ */

  class Input {
    /** Keys: arrows / A D move, Up / W / Space jump, Shift / K dash, J / E push, Down / S / C sneak (hold). */
    constructor(o) {
      o = o || {};
      this.left = false; this.right = false;
      this._jump = false; this._dash = false; this._push = false;
      this.sneakKey = false; this.sneakToggle = false;
      this.onFirstInput = o.onFirstInput || null;
      const kd = ev => this._key(ev, true), ku = ev => this._key(ev, false);
      if (typeof window !== 'undefined') { window.addEventListener('keydown', kd); window.addEventListener('keyup', ku); window.addEventListener('blur', () => { this.left = this.right = false; }); }
    }
    _first() { if (this.onFirstInput) { const f = this.onFirstInput; f(); } }
    _key(ev, down) {
      const k = ev.key;
      let used = true;
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') this.left = down;
      else if (k === 'ArrowRight' || k === 'd' || k === 'D') this.right = down;
      else if (k === 'ArrowUp' || k === 'w' || k === 'W' || k === ' ') { if (down && !ev.repeat) this._jump = true; }
      else if (k === 'Shift' || k === 'k' || k === 'K') { if (down && !ev.repeat) this._dash = true; }
      else if (k === 'j' || k === 'J' || k === 'e' || k === 'E') { if (down && !ev.repeat) this._push = true; }
      else if (k === 'ArrowDown' || k === 's' || k === 'S' || k === 'c' || k === 'C') this.sneakKey = down;
      else used = false;
      if (used) { ev.preventDefault(); if (down) this._first(); }
    }
    /** Makes an element act as a hold/tap button. action: 'left' | 'right' | 'jump' | 'dash' | 'push' | 'sneak' (tap to toggle). */
    bind(el, action) {
      if (action === 'sneak') {
        el.addEventListener('pointerdown', ev => { ev.preventDefault(); this._first(); this.sneakToggle = !this.sneakToggle; el.classList.toggle('on', this.sneakToggle); });
        el.addEventListener('contextmenu', e => e.preventDefault());
        return;
      }
      const on = ev => { ev.preventDefault(); this._first(); el.classList.add('on'); if (action === 'left' || action === 'right') this[action] = true; else this['_' + action] = true; };
      const off = ev => { if (ev) ev.preventDefault(); el.classList.remove('on'); if (action === 'left' || action === 'right') this[action] = false; };
      el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off); el.addEventListener('pointerleave', off);
      el.addEventListener('contextmenu', e => e.preventDefault());
    }
    /** Copies the current input into a stickman's input (one-shot buttons are consumed). */
    apply(stick) {
      const I = stick.input;
      I.dir = (this.right ? 1 : 0) - (this.left ? 1 : 0);
      I.sneak = this.sneakKey || this.sneakToggle;
      if (this._jump) I.jump = true; if (this._dash) I.dash = true; if (this._push) I.push = true;
      this._jump = this._dash = this._push = false;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Canvas auto-fit (any window size / aspect, Rezona & iframes)        */
  /* ------------------------------------------------------------------ */

  /**
   * Keeps a canvas filling its window (or parent) at a safe resolution.
   * @param {HTMLCanvasElement} canvas
   * @param {object} [o] {maxDpr=2, budget=3.6e6 pixels, parent, onResize({w,h,dpr})}
   * @returns {{w:number,h:number,dpr:number,refresh:function}}
   */
  function fitCanvas(canvas, o) {
    o = o || {};
    const view = { w: 0, h: 0, dpr: 1, refresh: null };
    let key = '';
    function refresh() {
      const par = o.parent;
      const w = Math.round(par ? par.clientWidth : window.innerWidth), h = Math.round(par ? par.clientHeight : window.innerHeight);
      if (w < 40 || h < 40) return;
      let d = Math.min(o.maxDpr || 2, window.devicePixelRatio || 1);
      const budget = o.budget || 3.6e6;
      if (w * h * d * d > budget) d = Math.max(1, Math.sqrt(budget / (w * h)));
      const k = w + 'x' + h + '@' + d;
      if (k === key) return;
      key = k;
      view.w = w; view.h = h; view.dpr = d;
      canvas.width = Math.round(w * d); canvas.height = Math.round(h * d);
      canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
      if (o.onResize) o.onResize(view);
    }
    view.refresh = refresh;
    window.addEventListener('resize', refresh);
    window.addEventListener('orientationchange', () => setTimeout(refresh, 120));
    window.addEventListener('pageshow', refresh);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', refresh);
    if (window.ResizeObserver) new ResizeObserver(refresh).observe(o.parent || document.documentElement);
    refresh();
    return view;
  }

  return {
    version: '1.2.0',
    rng, HATS, FACES, SOUNDS, DEFAULTS,
    Stickman, Scene, Audio, Camera, Input, fitCanvas,
    drawStickman, drawHat, drawLabels, drawHead, drawFrozen, inkFor,
    /** Low-level ragdoll access for custom use. */
    ragdoll: { make: rigMake, kick: rigKick, step: rigStep, lines: rigLines, joints: RIG_JOINTS, wake: rigWake },
  };
});
