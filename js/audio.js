/**
 * Procedural Web Audio Engine for TEMPLE RELIC
 * Generates tribal drum pulse, footsteps, jump/slide whooshes, escalating coin chimes, and powerup chords.
 */
class TempleAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.coinCombo = 0;
    this.lastCoinAt = 0;
    this.lastBeatAt = 0;
    this.lastStepAt = 0;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.38;
    this.master.connect(this.ctx.destination);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.38, this.ctx.currentTime, 0.05);
    }
    return this.muted;
  }

  tickMusic(speed, playing) {
    if (!this.ctx || !playing || this.muted) return;
    const now = performance.now();
    const beatMs = Math.max(220, 480 - (speed - 12) * 14);
    if (now - this.lastBeatAt >= beatMs) {
      this.lastBeatAt = now;
      this._drumHit(now % 2 === 0 ? 78 : 62, 0.11);
    }
  }

  playFootstep(speed, grounded, sliding) {
    if (!this.ctx || !grounded || sliding || this.muted) return;
    const now = performance.now();
    const stepMs = Math.max(135, 290 - (speed - 12) * 8);
    if (now - this.lastStepAt < stepMs) return;
    this.lastStepAt = now;
    this._drumHit(130 + Math.random() * 25, 0.055);
  }

  _drumHit(freq, vol) {
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(28, t + 0.09);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.12);
  }

  playCoin() {
    if (!this.ctx || this.muted) return;
    const now = performance.now();
    this.coinCombo = now - this.lastCoinAt < 450 ? Math.min(10, this.coinCombo + 1) : 0;
    this.lastCoinAt = now;

    const t = this.ctx.currentTime;
    const base = 740 * Math.pow(1.06, this.coinCombo);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.exponentialRampToValueAtTime(base * 1.48, t + 0.10);
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.17);
  }

  playJump() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(190, t);
    osc.frequency.exponentialRampToValueAtTime(420, t + 0.14);
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.17);
  }

  playSlide() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(240, t);
    osc.frequency.exponentialRampToValueAtTime(75, t + 0.18);
    g.gain.setValueAtTime(0.07, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.20);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.21);
  }

  playTurn() {
    if (!this.ctx || this.muted) return;
    this._drumHit(170, 0.12);
  }

  playPowerup() {
    if (!this.ctx || this.muted) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      const t = this.ctx.currentTime + idx * 0.045;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(n, t);
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.23);
    });
  }

  playStumble() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(125, t);
    osc.frequency.exponentialRampToValueAtTime(36, t + 0.35);
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.40);
  }

  playCrash() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(110, t);
    osc.frequency.exponentialRampToValueAtTime(24, t + 0.55);
    g.gain.setValueAtTime(0.28, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.58);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.60);
  }
}

window.TempleAudio = TempleAudio;
