/* Закат: 5 на 5 — процедурный звук (Web Audio) */
(function (ZK) {
  'use strict';

  const A = {
    ctx: null, master: null, noise: null, volume: ZK.settings.volume,
    ready() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return true; }
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return false;
      this.ctx = new C();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume * 0.65;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 2;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      return true;
    },
    setVolume(v) {
      this.volume = ZK.clamp(v, 0, 1);
      if (this.master) this.master.gain.value = this.volume * 0.65;
    },
    spatial(opts) {
      const g = this.ctx.createGain();
      let panVal = 0;
      if (opts && opts.x !== undefined && opts.lx !== undefined) {
        const dx = opts.x - opts.lx, dz = opts.z - opts.lz;
        const dist = Math.hypot(dx, dz);
        g.gain.value = ZK.clamp(1 - dist / 62, 0, 1) * Math.pow(ZK.clamp(1 - dist / 75, 0, 1), 0.5);
        const yaw = opts.yaw || 0;
        const right = Math.cos(yaw) * dx - Math.sin(yaw) * dz;
        panVal = ZK.clamp(right / Math.max(6, dist), -1, 1) * 0.8;
      } else g.gain.value = 1;
      if (this.ctx.createStereoPanner) {
        const p = this.ctx.createStereoPanner();
        p.pan.value = panVal;
        g.connect(p); p.connect(this.master);
      } else g.connect(this.master);
      return g;
    },
    burst(out, dur, freq, q, gain, type) {
      const c = this.ctx, t = c.currentTime;
      const src = c.createBufferSource();
      src.buffer = this.noise;
      const f = c.createBiquadFilter();
      f.type = type || 'bandpass';
      f.frequency.setValueAtTime(freq, t);
      f.frequency.exponentialRampToValueAtTime(Math.max(80, freq * 0.35), t + dur);
      f.Q.value = q;
      const g = c.createGain();
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(f); f.connect(g); g.connect(out);
      src.start(t, Math.random() * 1.2);
      src.stop(t + dur + 0.02);
    },
    tone(out, dur, f0, f1, gain, wave) {
      const c = this.ctx, t = c.currentTime;
      const o = c.createOscillator();
      o.type = wave || 'sine';
      o.frequency.setValueAtTime(f0, t);
      if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      const g = c.createGain();
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(out);
      o.start(t); o.stop(t + dur + 0.02);
    },
    play(id, opts) {
      if (!this.ready() || this.volume <= 0) return;
      const out = this.spatial(opts);
      const cfg = {
        pistol:  [0.12, 1500, 0.8, 0.55, 170],
        magnum:  [0.28, 900,  0.7, 0.95, 110],
        smg:     [0.08, 1900, 1.0, 0.36, 210],
        rifle:   [0.15, 1300, 0.8, 0.62, 150],
        ak:      [0.18, 1050, 0.7, 0.75, 125],
        lmg:     [0.17, 980,  0.7, 0.7,  130],
        sniper:  [0.42, 700,  0.5, 1.0,  80],
        shotgun: [0.34, 620,  0.5, 0.95, 90],
        knife:   [0.09, 2400, 1.5, 0.16, 600]
      }[id];
      if (cfg) {
        this.burst(out, cfg[0], cfg[1], cfg[2], cfg[3]);
        this.tone(out, cfg[0] * 1.1, cfg[4], 42, cfg[3] * 0.55, 'triangle');
        return;
      }
      switch (id) {
        case 'step': this.burst(out, 0.055, 420, 1.2, opts && opts.silent ? 0.045 : 0.11, 'lowpass'); break;
        case 'hit': this.tone(out, 0.055, 1700, 1100, 0.16, 'triangle'); break;
        case 'head': this.tone(out, 0.11, 2400, 1600, 0.22, 'sine'); break;
        case 'hurt': this.burst(out, 0.16, 300, 0.8, 0.38, 'lowpass'); this.tone(out, 0.18, 120, 55, 0.3); break;
        case 'reload': this.burst(out, 0.045, 2600, 2, 0.18); break;
        case 'buy': this.tone(out, 0.09, 880, 1320, 0.16, 'triangle'); break;
        case 'pickup': this.tone(out, 0.12, 620, 980, 0.16, 'sine'); break;
        case 'beep': this.tone(out, 0.09, 1480, 1480, 0.16, 'square'); break;
        case 'plant': this.tone(out, 0.15, 520, 780, 0.2, 'square'); break;
        case 'defuse': this.tone(out, 0.2, 1100, 1650, 0.2, 'sine'); break;
        case 'explosion':
          this.burst(out, 1.25, 360, 0.4, 1.0, 'lowpass');
          this.tone(out, 0.85, 95, 26, 0.85, 'sine');
          break;
        case 'ui': this.tone(out, 0.05, 720, 920, 0.1, 'sine'); break;
        case 'win':
          this.tone(out, 0.25, 520, 520, 0.2, 'triangle');
          setTimeout(() => this.tone(out, 0.45, 780, 780, 0.22, 'triangle'), 140);
          break;
        case 'lose':
          this.tone(out, 0.35, 340, 260, 0.2, 'triangle');
          setTimeout(() => this.tone(out, 0.5, 240, 160, 0.18, 'triangle'), 180);
          break;
      }
    }
  };
  ZK.Audio = A;
})(window.ZK = window.ZK || {});
