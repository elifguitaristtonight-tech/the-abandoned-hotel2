// AudioManager: 5 music tracks with clean crossfades + synthesized SFX.
const TRACKS = {
  exploration: "/audio/exploration.mp3",
  tension: "/audio/tension.mp3",
  combat: "/audio/combat.mp3",
  boss: "/audio/_boss.mp3",
  ending: "/audio/main_ending.mp3",
};

export class AudioManager {
  constructor() {
    this.settings = { masterVolume: 0.9, musicVolume: 0.7, sfxVolume: 0.8, muteMusic: false };
    this.elements = {};
    this.current = null;      // track name currently targeted
    this.fadeTimer = null;
    this.ac = null;
    for (const [name, src] of Object.entries(TRACKS)) {
      const el = new Audio(src);
      el.loop = true;
      el.preload = "auto";
      el.volume = 0;
      this.elements[name] = { el, target: 0 };
    }
  }

  _musicGain() {
    if (this.settings.muteMusic) return 0;
    return Math.max(0, Math.min(1, this.settings.masterVolume * this.settings.musicVolume));
  }

  applySettings(s) {
    this.settings = { ...this.settings, ...s };
    // Immediately reflect volume on the active track
    const g = this._musicGain();
    for (const [name, obj] of Object.entries(this.elements)) {
      if (name === this.current) obj.el.volume = obj.target * g;
      else if (obj.el.volume > 0 && obj.target === 0) { /* fading out; leave */ }
    }
    // ensure non-current tracks respect mute
    if (this.current) {
      this.elements[this.current].el.volume = this.elements[this.current].target * g;
    }
  }

  // Play a track name with a clean crossfade. Others fade to 0 and pause.
  play(name, { fade = 0.6 } = {}) {
    if (!TRACKS[name]) return;
    if (this.current === name && !this.elements[name].el.paused) {
      // already playing this track
      this.elements[name].target = 1;
      this.elements[name].el.volume = this._musicGain();
      return;
    }
    this.current = name;
    const g = this._musicGain();
    // start target track
    const cur = this.elements[name];
    cur.target = 1;
    try {
      cur.el.currentTime = cur.el.currentTime; // keep position for loops except ending/boss? just play
    } catch (e) {}
    const p = cur.el.play();
    if (p && p.catch) p.catch(() => {});
    // set fade targets for all
    for (const [n, obj] of Object.entries(this.elements)) {
      obj.target = n === name ? 1 : 0;
    }
    this._runFade(fade, g);
  }

  stopAll({ fade = 0.5 } = {}) {
    this.current = null;
    for (const obj of Object.values(this.elements)) obj.target = 0;
    this._runFade(fade, this._musicGain());
  }

  _runFade(fade, g) {
    if (this.fadeTimer) clearInterval(this.fadeTimer);
    const step = 0.05;
    const dt = step / Math.max(0.05, fade);
    this.fadeTimer = setInterval(() => {
      let done = true;
      const gain = this._musicGain();
      for (const obj of Object.values(this.elements)) {
        const targetVol = obj.target * gain;
        const v = obj.el.volume;
        if (Math.abs(v - targetVol) > 0.01) {
          done = false;
          const dir = targetVol > v ? 1 : -1;
          let nv = v + dir * dt;
          if (dir > 0 && nv > targetVol) nv = targetVol;
          if (dir < 0 && nv < targetVol) nv = targetVol;
          obj.el.volume = Math.max(0, Math.min(1, nv));
        } else {
          obj.el.volume = targetVol;
          if (obj.target === 0 && !obj.el.paused) {
            obj.el.pause();
          }
        }
      }
      if (done) { clearInterval(this.fadeTimer); this.fadeTimer = null; }
    }, step * 1000);
  }

  // ---- SFX via WebAudio ----
  _ensureAC() {
    if (!this.ac) {
      try { this.ac = new (window.AudioContext || window.webkitAudioContext)(); }
      catch (e) { this.ac = null; }
    }
    if (this.ac && this.ac.state === "suspended") this.ac.resume().catch(() => {});
    return this.ac;
  }

  _sfxGain() {
    return Math.max(0, Math.min(1, this.settings.masterVolume * this.settings.sfxVolume));
  }

  sfx(type) {
    const ac = this._ensureAC();
    if (!ac) return;
    const master = this._sfxGain();
    if (master <= 0.001) return;
    const now = ac.currentTime;
    const g = ac.createGain();
    g.connect(ac.destination);

    const beep = (freq, dur, vol, wave = "square", slideTo = null) => {
      const o = ac.createOscillator();
      const gg = ac.createGain();
      o.type = wave;
      o.frequency.setValueAtTime(freq, now);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + dur);
      gg.gain.setValueAtTime(0.0001, now);
      gg.gain.exponentialRampToValueAtTime(vol * master, now + 0.01);
      gg.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      o.connect(gg); gg.connect(ac.destination);
      o.start(now); o.stop(now + dur + 0.02);
    };
    const noise = (dur, vol, hp = 400) => {
      const n = Math.floor(ac.sampleRate * dur);
      const buf = ac.createBuffer(1, n, ac.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
      const src = ac.createBufferSource(); src.buffer = buf;
      const f = ac.createBiquadFilter(); f.type = "highpass"; f.frequency.value = hp;
      const gg = ac.createGain(); gg.gain.value = vol * master;
      src.connect(f); f.connect(gg); gg.connect(ac.destination);
      src.start(now); src.stop(now + dur);
    };

    switch (type) {
      case "attack": beep(320, 0.09, 0.18, "square", 180); break;
      case "hit": beep(180, 0.07, 0.16, "square", 90); noise(0.06, 0.08, 800); break;
      case "crit": beep(520, 0.1, 0.2, "square", 260); noise(0.08, 0.1, 1200); break;
      case "dodge": beep(600, 0.16, 0.14, "sine", 200); break;
      case "hurt": beep(140, 0.18, 0.22, "sawtooth", 70); break;
      case "special": beep(420, 0.22, 0.16, "triangle", 700); break;
      case "pickup": beep(660, 0.1, 0.16, "square", 990); beep(990, 0.12, 0.12, "square"); break;
      case "coin": beep(880, 0.07, 0.12, "square", 1200); break;
      case "death": beep(220, 0.5, 0.22, "sawtooth", 50); break;
      case "boss": beep(90, 0.6, 0.25, "sawtooth", 60); noise(0.4, 0.12, 200); break;
      case "click": beep(440, 0.05, 0.1, "square"); break;
      case "door": beep(160, 0.4, 0.18, "sine", 320); break;
      default: break;
    }
    void g;
  }

  unlock() {
    // called on first user gesture to unlock audio contexts / playback
    this._ensureAC();
    for (const obj of Object.values(this.elements)) {
      const p = obj.el.play();
      if (p && p.then) p.then(() => { if (obj.target === 0) obj.el.pause(); }).catch(() => {});
    }
  }
}
