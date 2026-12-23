/** Wind that grows with speed, a whoosh for close calls, a thud, a snap. */
export class Sound {
  private ctx?: AudioContext;
  private master?: GainNode;
  private noise?: AudioBuffer;
  private wind?: { gain: GainNode; filter: BiquadFilterNode };
  private birds?: GainNode;
  muted = false;

  start() {
    if (this.ctx) return void this.ctx.resume();
    try { this.ctx = new AudioContext(); } catch { return; }
    const { ctx } = this;
    this.master = new GainNode(ctx, { gain: this.muted ? 0 : 0.5 });
    this.master.connect(ctx.destination);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = new AudioBufferSourceNode(ctx, { buffer: this.noise, loop: true });
    const filter = new BiquadFilterNode(ctx, { type: "bandpass", frequency: 300, Q: 0.5 });
    const gain = new GainNode(ctx, { gain: 0 });
    source.connect(filter).connect(gain).connect(this.master);
    source.start();
    this.wind = { gain, filter };
  }
  mute(muted: boolean) {
    this.muted = muted;
    if (this.ctx) this.master!.gain.setTargetAtTime(muted ? 0 : 0.5, this.ctx.currentTime, 0.05);
  }
  air(level: number) {
    if (!this.ctx || !this.wind) return;
    this.wind.gain.gain.setTargetAtTime(level * 0.5, this.ctx.currentTime, 0.12);
    this.wind.filter.frequency.setTargetAtTime(200 + level * 900, this.ctx.currentTime, 0.12);
  }
  private burst(type: BiquadFilterType, from: number, to: number, seconds: number, level: number, pan = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const source = new AudioBufferSourceNode(this.ctx, { buffer: this.noise });
    const filter = new BiquadFilterNode(this.ctx, { type, frequency: from, Q: 0.9 });
    filter.frequency.exponentialRampToValueAtTime(to, t + seconds);
    const gain = new GainNode(this.ctx, { gain: 0 });
    gain.gain.linearRampToValueAtTime(level, t + seconds * 0.18);
    gain.gain.linearRampToValueAtTime(0, t + seconds);
    source.connect(filter).connect(gain).connect(new StereoPannerNode(this.ctx, { pan: Math.max(-1, Math.min(1, pan)) })).connect(this.master!);
    source.start(t, Math.random());
    source.stop(t + seconds);
  }
  pass(pan: number, level: number) { this.burst("bandpass", 1500, 260, 0.38, level, pan); }
  thud() {
    this.burst("lowpass", 700, 60, 0.4, 1.4);
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = new OscillatorNode(this.ctx, { frequency: 130 });
    osc.frequency.exponentialRampToValueAtTime(34, t + 0.3);
    const gain = new GainNode(this.ctx, { gain: 0.9 });
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    osc.connect(gain).connect(this.master!); osc.start(t); osc.stop(t + 0.4);
  }
  /** Boots on the grass, the wind drops, and there are birds. */
  land() {
    this.thud(); this.burst("highpass", 2600, 900, 0.5, 0.5);
    if (!this.ctx) return;
    this.hush();
    const field = (this.birds = new GainNode(this.ctx, { gain: 1 }));
    field.connect(this.master!);
    const t = this.ctx.currentTime;
    for (const [at, pitch, notes, pan] of [[1, 3100, 3, -0.6], [2.2, 4000, 5, 0.5], [3.5, 3000, 3, -0.5], [4.6, 3600, 2, 0.1], [5.9, 4100, 5, 0.6], [7.6, 3150, 3, -0.6]]) {
      const place = new StereoPannerNode(this.ctx, { pan });
      place.connect(field);
      for (let i = 0; i < notes; i++) {
        const from = t + at + i * 0.13, top = pitch * (1 + (i % 2) * 0.13);
        const osc = new OscillatorNode(this.ctx, { frequency: top * 0.82 }), gain = new GainNode(this.ctx, { gain: 0 });
        osc.frequency.setValueAtTime(top * 0.82, from); osc.frequency.linearRampToValueAtTime(top, from + 0.035); osc.frequency.linearRampToValueAtTime(top * 0.88, from + 0.09);
        gain.gain.setValueAtTime(0, from); gain.gain.linearRampToValueAtTime(0.07, from + 0.02); gain.gain.linearRampToValueAtTime(0, from + 0.09);
        osc.connect(gain).connect(place); osc.start(from); osc.stop(from + 0.1);
      }
    }
  }
  hush() { this.birds?.disconnect(); this.birds = undefined; }
  thunder() { this.burst("lowpass", 240, 45, 2.4, 2.2); }
  zip() { this.burst("bandpass", 500, 3800, 0.28, 1.2); }
  snap() { this.burst("lowpass", 1800, 180, 0.55, 1.1); }
}
