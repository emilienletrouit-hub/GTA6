// Audio 100% synthétisé via Web Audio API (moteurs, sirènes, pluie, pas, ambiance, musique)
export class AudioSys {
  constructor() {
    this.ctx = null;
    this.volumes = { master: 0.8, sfx: 1, music: 0.6, ambient: 0.8 };
    this.engines = new Map(); // id -> {osc, gain, filter, osc2}
    this.siren = null;
  }

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    this.sfx = this.ctx.createGain();
    this.music = this.ctx.createGain();
    this.ambient = this.ctx.createGain();
    this.sfx.connect(this.master); this.music.connect(this.master); this.ambient.connect(this.master);
    this.noiseBuf = this._makeNoise(2);
    this._startAmbience();
    this._startMusic();
  }

  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }
  setVolumes(v) {
    this.volumes = { ...this.volumes, ...v };
    if (!this.ctx) return;
    this.master.gain.value = this.volumes.master;
    this.sfx.gain.value = this.volumes.sfx;
    this.music.gain.value = this.volumes.music;
    this.ambient.gain.value = this.volumes.ambient;
  }

  _makeNoise(sec) {
    const buf = this.ctx.createBuffer(1, this.ctx.sampleRate * sec, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  _noiseSrc(loop = true) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf; s.loop = loop;
    return s;
  }

  _startAmbience() {
    // vent
    const wind = this._noiseSrc();
    const lf = this.ctx.createBiquadFilter(); lf.type = 'lowpass'; lf.frequency.value = 320;
    this.windGain = this.ctx.createGain(); this.windGain.gain.value = 0.08;
    wind.connect(lf).connect(this.windGain).connect(this.ambient); wind.start();
    // circulation / rumeur urbaine
    const city = this._noiseSrc();
    const bf = this.ctx.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = 140; bf.Q.value = 0.6;
    this.cityGain = this.ctx.createGain(); this.cityGain.gain.value = 0.10;
    city.connect(bf).connect(this.cityGain).connect(this.ambient); city.start();
    // pluie (silencieuse par défaut)
    const rain = this._noiseSrc();
    const rf = this.ctx.createBiquadFilter(); rf.type = 'highpass'; rf.frequency.value = 1200;
    this.rainGain = this.ctx.createGain(); this.rainGain.gain.value = 0;
    rain.connect(rf).connect(this.rainGain).connect(this.ambient); rain.start();
  }

  setRain(v) { if (this.ctx) this.rainGain.gain.setTargetAtTime(v * 0.35, this.ctx.currentTime, 1.2); }
  setWind(v) { if (this.ctx) this.windGain.gain.setTargetAtTime(0.04 + v * 0.15, this.ctx.currentTime, 1.5); }

  _startMusic() {
    // nappes synthwave : accord toutes les 8s
    const chords = [[220, 277.2, 329.6], [196, 246.9, 293.7], [174.6, 220, 261.6], [164.8, 207.7, 246.9]];
    let idx = 0;
    const playChord = () => {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.05, t + 2.5);
      g.gain.linearRampToValueAtTime(0, t + 8.4);
      g.connect(this.music);
      for (const f of chords[idx % chords.length]) {
        for (const det of [-3, 3]) {
          const o = this.ctx.createOscillator();
          o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
          const flt = this.ctx.createBiquadFilter(); flt.type = 'lowpass'; flt.frequency.value = 900;
          o.connect(flt).connect(g); o.start(t); o.stop(t + 8.5);
        }
      }
      idx++;
      this._musicTimer = setTimeout(playChord, 8000);
    };
    playChord();
  }

  // ---- Moteur de véhicule (id unique par véhicule piloté) ----
  ensureEngine(id) {
    if (!this.ctx || this.engines.has(id)) return this.engines.get(id);
    const osc = this.ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 60;
    const osc2 = this.ctx.createOscillator(); osc2.type = 'square'; osc2.frequency.value = 30;
    const flt = this.ctx.createBiquadFilter(); flt.type = 'lowpass'; flt.frequency.value = 500;
    const g = this.ctx.createGain(); g.gain.value = 0;
    osc.connect(flt); osc2.connect(flt); flt.connect(g).connect(this.sfx);
    osc.start(); osc2.start();
    const e = { osc, osc2, gain: g, filter: flt };
    this.engines.set(id, e);
    return e;
  }

  engineUpdate(id, on, speed01, throttle) {
    const e = this.engines.get(id); if (!e) return;
    const t = this.ctx.currentTime;
    const rpm = 55 + speed01 * 180 + throttle * 40;
    e.osc.frequency.setTargetAtTime(rpm, t, 0.08);
    e.osc2.frequency.setTargetAtTime(rpm * 0.5, t, 0.08);
    e.filter.frequency.setTargetAtTime(300 + speed01 * 1400 + throttle * 500, t, 0.1);
    e.gain.gain.setTargetAtTime(on ? 0.06 + speed01 * 0.08 + throttle * 0.05 : 0, t, 0.15);
  }

  stopEngine(id) {
    const e = this.engines.get(id);
    if (e) { e.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1); }
  }

  disposeEngine(id) {
    const e = this.engines.get(id);
    if (e) { try { e.osc.stop(); e.osc2.stop(); } catch (err) { /* noop */ } this.engines.delete(id); }
  }

  // ---- Sirène de police, spatialisée (pan + gain selon distance/angle) ----
  ensureSiren() {
    if (!this.ctx || this.siren) return;
    const o1 = this.ctx.createOscillator(); o1.type = 'triangle';
    const g = this.ctx.createGain(); g.gain.value = 0;
    const pan = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    o1.connect(g);
    if (pan) { g.connect(pan); pan.connect(this.sfx); } else g.connect(this.sfx);
    o1.start();
    this.siren = { o1, gain: g, pan, phase: 0 };
  }

  sirenUpdate(dt, active, dist, side) {
    if (!this.siren) return;
    const s = this.siren, t = this.ctx.currentTime;
    s.phase += dt * 3.2;
    const f = 660 + (Math.sin(s.phase) > 0 ? 220 : 0);
    s.o1.frequency.setTargetAtTime(f, t, 0.03);
    const vol = active ? Math.max(0, 0.14 * (1 - dist / 160)) : 0;
    s.gain.gain.setTargetAtTime(vol, t, 0.2);
    if (s.pan) s.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, side)), t, 0.1);
  }

  // ---- Effets ponctuels ----
  blip(freq = 880, dur = 0.09, vol = 0.12, type = 'sine') {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.sfx); o.start(t); o.stop(t + dur + 0.02);
  }

  pickup() { this.blip(660, 0.08); setTimeout(() => this.blip(990, 0.12), 70); }

  footstep() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const s = this._noiseSrc(false);
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 300 + Math.random() * 200; f.Q.value = 1;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    s.connect(f).connect(g).connect(this.sfx); s.start(t); s.stop(t + 0.12);
  }

  thud(v) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, vol = Math.min(0.4, v * 0.04);
    if (vol < 0.02) return;
    const s = this._noiseSrc(false);
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 200;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    s.connect(f).connect(g).connect(this.sfx); s.start(t); s.stop(t + 0.3);
    const o = this.ctx.createOscillator(), og = this.ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.2);
    og.gain.setValueAtTime(vol, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    o.connect(og).connect(this.sfx); o.start(t); o.stop(t + 0.3);
  }

  horn(on) {
    if (!this.ctx) return;
    if (on && !this._horn) {
      const o = this.ctx.createOscillator(); o.type = 'square'; o.frequency.value = 420;
      const o2 = this.ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 330;
      const g = this.ctx.createGain(); g.gain.value = 0.07;
      o.connect(g); o2.connect(g); g.connect(this.sfx); o.start(); o2.start();
      this._horn = { o, o2, g };
    } else if (!on && this._horn) {
      const h = this._horn; this._horn = null;
      h.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
      setTimeout(() => { try { h.o.stop(); h.o2.stop(); } catch (e) { /* noop */ } }, 150);
    }
  }

  thunder() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const s = this._noiseSrc(false);
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(400, t);
    f.frequency.exponentialRampToValueAtTime(60, t + 2.5);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 3);
    s.connect(f).connect(g).connect(this.sfx); s.start(t); s.stop(t + 3.2);
  }

  crash(v) { this.thud(v); this.blip(140, 0.15, Math.min(0.3, v * 0.03), 'square'); }
}
