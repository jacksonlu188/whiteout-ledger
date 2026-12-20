// audioSynth — all sound is synthesized: twin-engine drone, wind, stall horn, tower beeps.
export class AudioSynth {
  constructor() { this.ctx = null; this.muted = false; }
  ensure() {
    if (this.ctx || this.muted) return;
    try {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      this.ctx = new C();
      const ctx = this.ctx;
      this.master = ctx.createGain(); this.master.gain.value = 0.5; this.master.connect(ctx.destination);
      // Engine: two detuned saws through a lowpass, gain follows throttle.
      this.engGain = ctx.createGain(); this.engGain.gain.value = 0;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
      this.oscA = ctx.createOscillator(); this.oscA.type = 'sawtooth'; this.oscA.frequency.value = 58;
      this.oscB = ctx.createOscillator(); this.oscB.type = 'square'; this.oscB.frequency.value = 116;
      this.oscA.connect(lp); this.oscB.connect(lp); lp.connect(this.engGain); this.engGain.connect(this.master);
      this.oscA.start(); this.oscB.start();
      // Wind: filtered noise, gain follows airspeed.
      const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource(); noise.buffer = buf; noise.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.6;
      this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
      noise.connect(bp); bp.connect(this.windGain); this.windGain.connect(this.master); noise.start();
    } catch (e) { this.ctx = null; }
  }
  engine(throttle, speed, onGround) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engGain.gain.setTargetAtTime(0.015 + throttle * 0.11, t, 0.1);
    this.oscA.frequency.setTargetAtTime(52 + throttle * 74, t, 0.1);
    this.oscB.frequency.setTargetAtTime(104 + throttle * 148, t, 0.1);
    this.windGain.gain.setTargetAtTime(onGround ? 0.01 : Math.min(0.16, speed * 0.0016), t, 0.2);
  }
  beep(freq = 880, dur = 0.12, vol = 0.12) {
    if (!this.ctx) return;
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.connect(g); g.connect(this.master); o.start(); o.stop(ctx.currentTime + dur);
  }
  chord(notes = [523, 659, 784]) { notes.forEach((n, i) => setTimeout(() => this.beep(n, 0.35, 0.1), i * 110)); }
  thud() { this.beep(64, 0.3, 0.3); }
  toggleMute() { this.muted = !this.muted; if (this.master) this.master.gain.value = this.muted ? 0 : 0.5; return this.muted; }
}
