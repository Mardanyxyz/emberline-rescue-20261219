// Synthesised sound: rotor chop, turbine whine, wind, winch motor, radio
// squelch, pickup chime and warning klaxon — no audio files, all WebAudio.
// Starts on the first user gesture; M mutes. Everything is best-effort so
// the game also runs silent in a headless screenshot.

export class RescueAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.rotorGain = null;
    this.windGain = null;
    this.winchOsc = null;
  }

  ensure() {
    if (this.ctx || typeof AudioContext === 'undefined') return;
    try {
      this.ctx = new AudioContext();
      const ctx = this.ctx;
      this.master = ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(ctx.destination);
      // Rotor: filtered noise chopped by a low LFO — the whop-whop.
      const noise = this.noiseSource();
      const chop = ctx.createGain(); chop.gain.value = 0.5;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 13.5;
      const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.42;
      lfo.connect(lfoGain); lfoGain.connect(chop.gain); lfo.start();
      const rotorFilter = ctx.createBiquadFilter();
      rotorFilter.type = 'lowpass'; rotorFilter.frequency.value = 420;
      this.rotorGain = ctx.createGain(); this.rotorGain.gain.value = 0.0;
      noise.connect(rotorFilter); rotorFilter.connect(chop);
      chop.connect(this.rotorGain); this.rotorGain.connect(this.master);
      // Wind: separate noise through a bandpass that opens with airspeed.
      const wind = this.noiseSource();
      this.windFilter = ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass'; this.windFilter.frequency.value = 700; this.windFilter.Q.value = 0.6;
      this.windGain = ctx.createGain(); this.windGain.gain.value = 0.0;
      wind.connect(this.windFilter); this.windFilter.connect(this.windGain);
      this.windGain.connect(this.master);
      // Turbine whine.
      this.turbine = ctx.createOscillator();
      this.turbine.type = 'sawtooth'; this.turbine.frequency.value = 1180;
      const tGain = ctx.createGain(); tGain.gain.value = 0.012;
      const tFilter = ctx.createBiquadFilter();
      tFilter.type = 'bandpass'; tFilter.frequency.value = 2400;
      this.turbine.connect(tFilter); tFilter.connect(tGain); tGain.connect(this.master);
      this.turbine.start();
    } catch { this.ctx = null; }
  }

  noiseSource() {
    const ctx = this.ctx;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer; src.loop = true; src.start();
    return src;
  }

  // Per-frame levels from flight state.
  update(speed01, climb01, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const base = flying && !this.muted ? 0.16 : 0;
    this.rotorGain.gain.setTargetAtTime(base + climb01 * 0.05, t, 0.12);
    this.windGain.gain.setTargetAtTime(flying && !this.muted ? speed01 * 0.20 : 0, t, 0.18);
    this.windFilter.frequency.setTargetAtTime(500 + speed01 * 1500, t, 0.2);
    this.turbine.frequency.setTargetAtTime(1120 + climb01 * 260, t, 0.25);
  }

  blip(freq, dur = 0.14, type = 'sine', gain = 0.16, when = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const t0 = ctx.currentTime + when;
    osc.type = type; osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }

  radioSquelch() { this.blip(1560, 0.06, 'square', 0.05); this.blip(1180, 0.05, 'square', 0.04, 0.07); }
  attachedChime() { this.blip(880, 0.16); this.blip(1318, 0.22, 'sine', 0.16, 0.13); }
  deliveredFanfare() { [659, 880, 1046, 1318].forEach((f, i) => this.blip(f, 0.24, 'triangle', 0.18, i * 0.11)); }
  warningKlaxon() { this.blip(520, 0.18, 'square', 0.07); this.blip(392, 0.18, 'square', 0.07, 0.2); }
  scrapeThud() { this.blip(74, 0.3, 'sine', 0.34); this.blip(180, 0.12, 'sawtooth', 0.08); }
  flarePop() { this.blip(240, 0.1, 'triangle', 0.2); this.blip(920, 0.3, 'sine', 0.05, 0.05); }

  setWinch(on) {
    if (!this.ctx) return;
    if (on && !this.winchOsc) {
      this.winchOsc = this.ctx.createOscillator();
      this.winchOsc.type = 'triangle';
      this.winchOsc.frequency.value = 196;
      const g = this.ctx.createGain(); g.gain.value = this.muted ? 0 : 0.045;
      this.winchOsc.connect(g); g.connect(this.master);
      this.winchOsc.start();
    } else if (!on && this.winchOsc) {
      try { this.winchOsc.stop(); } catch { /* already stopped */ }
      this.winchOsc = null;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }
}
