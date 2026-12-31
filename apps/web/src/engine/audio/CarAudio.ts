import type { CarTelemetry } from "@gravelday/shared";

// All continuous voices share one graph. Only short transients schedule a new source.
export class CarAudio {
  private engine: GainNode;
  private tone: BiquadFilterNode;
  private tires: GainNode;
  private scrub: BiquadFilterNode;
  private wind: GainNode;
  private curb: GainNode;
  private noise: AudioBuffer;
  private voices: OscillatorNode[] = [];
  private sources: AudioScheduledSourceNode[] = [];
  private lastHit = -1;
  private lastPop = -1;
  private lastLift = -1;
  constructor(
    private ctx: AudioContext,
    private output: AudioNode,
  ) {
    const c = ctx;
    const level = () => {
      const g = c.createGain();
      g.gain.value = 0;
      g.connect(output);
      return g;
    };
    this.engine = level();
    this.tires = level();
    this.wind = level();
    this.curb = level();
    this.tone = c.createBiquadFilter();
    this.tone.type = "lowpass";
    this.tone.Q.value = 0.64;
    const sat = c.createWaveShaper();
    sat.curve = Float32Array.from({ length: 257 }, (_, i) =>
      Math.tanh((i - 128) * 0.013),
    );
    this.tone.connect(sat).connect(this.engine);
    for (const [n, type] of (
      ["triangle", "sawtooth", "sine"] as const
    ).entries()) {
      const v = c.createOscillator(),
        g = c.createGain();
      v.type = type;
      v.detune.value = [-4, 6, 0][n];
      g.gain.value = [0.54, 0.26, 0.28][n];
      v.connect(g).connect(this.tone);
      v.start();
      this.voices.push(v);
      this.sources.push(v);
    }
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const samples = this.noise.getChannelData(0);
    let seed = 473;
    for (let j = 0; j < samples.length; j++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      samples[j] = seed / 2147483648 - 1;
    }
    const loop = (to: GainNode, hz: number, type: BiquadFilterType) => {
      const f = c.createBiquadFilter(),
        n = c.createBufferSource();
      f.type = type;
      f.frequency.value = hz;
      n.buffer = this.noise;
      n.loop = true;
      n.connect(f).connect(to);
      n.start();
      this.sources.push(n);
      return f;
    };
    this.scrub = loop(this.tires, 1200, "bandpass");
    loop(this.wind, 650, "lowpass");
    const rumble = c.createOscillator();
    rumble.frequency.value = 61;
    rumble.connect(this.curb);
    rumble.start();
    this.sources.push(rumble);
  }
  private burst(hz: number, volume: number, length: number, air = false) {
    const c = this.ctx,
      now = c.currentTime;
    const f = c.createBiquadFilter(),
      g = c.createGain(),
      n = c.createBufferSource();
    f.type = air ? "bandpass" : "lowpass";
    f.Q.value = air ? 5 : 1.2;
    f.frequency.setValueAtTime(hz, now);
    f.frequency.exponentialRampToValueAtTime(hz * 0.34, now + length);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(volume, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + length);
    n.buffer = this.noise;
    n.connect(f).connect(g).connect(this.output);
    n.start(now);
    n.stop(now + length);
  }
  event(s: CarTelemetry) {
    const t = this.ctx.currentTime;
    if (s.impactIntensity > 0.035 && t - this.lastHit > 0.17) {
      this.burst(195, 0.15 + 1.5 * s.impactIntensity, 0.27);
      this.lastHit = t;
    }
    if (s.justShifted === "up" && s.gas > 0.68 && t - this.lastPop > 0.14) {
      this.burst(325, 0.32, 0.092);
      this.lastPop = t;
    }
    if (
      s.boosted &&
      s.offThrottleLift &&
      s.rpm > 3200 &&
      t - this.lastLift > 0.42
    ) {
      this.burst(2900, 0.075, 0.27, true);
      this.lastLift = t;
    }
  }
  update(s?: CarTelemetry) {
    const t = this.ctx.currentTime;
    const fade = (g: GainNode, value: number) =>
      g.gain.setTargetAtTime(value, t, 0.042);
    if (!s) {
      for (const g of [this.engine, this.wind, this.tires, this.curb])
        fade(g, 0);
      return;
    }
    for (let j = 0; j < this.voices.length; j++)
      this.voices[j].frequency.setTargetAtTime(
        (s.rpm / 60) * [1, 2, 0.5][j],
        t,
        0.026,
      );
    this.tone.frequency.setTargetAtTime(
      185 + s.rpm * 0.047 + s.gas * 920,
      t,
      0.05,
    );
    fade(this.engine, 0.045 + 0.076 * s.gas);
    const wet = s.surface === "asphalt_wet",
      loose = s.surface === "gravel" || s.surface === "grass",
      slip = s.driftIntensity;
    this.scrub.Q.setTargetAtTime(loose ? 0.7 : wet ? 1 : 3 + slip * 3, t, 0.05);
    this.scrub.frequency.setTargetAtTime(
      (wet ? 2400 : loose ? 540 : 1040) + slip * 625,
      t,
      0.05,
    );
    const roll = Math.min(1, s.speedMs / 16);
    fade(
      this.tires,
      roll *
        ((wet ? 0.024 : loose ? 0.034 : 0.002) +
          (wet ? 0.1 : loose ? 0.16 : 0.3) * slip +
          (s.absActive ? 0.05 : 0)),
    );
    fade(this.wind, 0.16 * Math.max(0, (s.speedKmh - 90) / 230) ** 1.35);
    fade(
      this.curb,
      s.surface === "curb" ? 0.055 * roll * (0.52 + 0.48 * s.rumble) : 0,
    );
  }
  dispose() {
    for (const node of this.sources) {
      node.stop();
      node.disconnect();
    }
  }
}
