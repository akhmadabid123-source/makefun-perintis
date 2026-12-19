// audio.js — every sound synthesized with WebAudio, no assets:
// a little piston engine whose note follows the throttle, wind that
// rises with speed, a crate chime, thermal shimmer and storm rumble.

export class PerintisAudio {
  constructor() {
    this.ctx = null; this.muted = false;
    this.engine = null; this.windGain = null;
  }

  ensure() {
    if (this.ctx || typeof AudioContext === "undefined") return;
    const ctx = this.ctx = new AudioContext();
    const osc = ctx.createOscillator(); osc.type = "sawtooth";
    const osc2 = ctx.createOscillator(); osc2.type = "square";
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass"; filter.frequency.value = 420;
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0.0;
    osc.connect(filter); osc2.connect(filter);
    filter.connect(this.engineGain).connect(ctx.destination);
    osc.start(); osc2.start();
    this.engine = [osc, osc2];

    const noise = ctx.createBufferSource();
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noise.buffer = buf; noise.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass"; band.frequency.value = 900; band.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0.0;
    noise.connect(band).connect(this.windGain).connect(ctx.destination);
    noise.start();
  }

  update(plane, exposure, running) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const on = running && !this.muted;
    const rpm = 52 + plane.throttle * 68;
    this.engine[0].frequency.setTargetAtTime(rpm, t, 0.08);
    this.engine[1].frequency.setTargetAtTime(rpm * 2.02, t, 0.08);
    this.engineGain.gain.setTargetAtTime(on ? 0.035 + plane.throttle * 0.03 : 0, t, 0.1);
    this.windGain.gain.setTargetAtTime(
      on ? 0.012 + plane.speedKt / 2600 + exposure * 0.09 : 0, t, 0.15);
  }

  blip(freq, dur = 0.16, type = "sine", gain = 0.12, when = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime + when;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  delivered() { this.blip(659, 0.18); this.blip(880, 0.24, "sine", 0.12, 0.13); this.blip(1318, 0.3, "sine", 0.09, 0.27); }
  refused() { this.blip(196, 0.2, "triangle", 0.12); this.blip(147, 0.26, "triangle", 0.1, 0.12); }
  thermal() { this.blip(1175, 0.35, "sine", 0.045); }
  thunder() { this.blip(58, 0.7, "sawtooth", 0.16); this.blip(43, 0.9, "triangle", 0.14, 0.08); }
  fanfare(win) {
    const notes = win ? [523, 659, 784, 1046] : [392, 330, 262, 196];
    notes.forEach((n, i) => this.blip(n, 0.42, "triangle", 0.13, i * 0.17));
  }
}
