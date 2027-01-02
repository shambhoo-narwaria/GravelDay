import {sounds,type VoiceId} from "./audio/EngineVoices";
import type { Settings } from "./InputManager";
import type { CarTelemetry } from "@gravelday/shared";
import { CarAudio } from "./audio/CarAudio";
import { StoryRadio, type RadioLine } from "./audio/StoryRadio";
export const songs = [
  "Afterburn",
  "Dust Radio",
  "Apex Lights",
  "Sunset Slide",
  "Redline Rush",
  "Altitude",
];
export class AudioEngine {
  ctx?: AudioContext;
  stream?: MediaStreamAudioDestinationNode;
  output!: GainNode;
  fx!: GainNode;
  music!: GainNode;
  car?: CarAudio;
  readonly storyRadio = new StoryRadio();
  private motor!: GainNode;
  next = 0;
  index = 0;
  constructor(public options: Settings) {}
  unlock = () => {
    try {
      if (this.ctx) {
        if (this.ctx.state === "suspended")
          void this.ctx.resume().catch(() => {});
        return;
      }
      const c = (this.ctx = new AudioContext());
      this.output = c.createGain();
      this.output.connect(c.destination);
      this.stream = c.createMediaStreamDestination();
      this.output.connect(this.stream);
      const gain = (node: AudioNode) => {
        const g = c.createGain();
        g.connect(node);
        return g;
      };
      this.fx = gain(this.output);
      this.radioFilter = c.createBiquadFilter();
      this.radioFilter.frequency.value = 20000;
      this.radioFilter.connect(this.output);
      this.music = gain(this.radioFilter);
      this.motor = gain(this.fx);
      this.car = new CarAudio(c, this.motor);
      this.next = c.currentTime;
      this.update();
      if (c.state === "suspended") void c.resume().catch(() => {});
    } catch {
      this.dispose();
    }
  };
  beep(
    freq = 740,
    duration = 0.09,
    level = 0.16,
    music = false,
    time = 0,
    type: OscillatorType = "sine",
  ) {
    const c = this.ctx;
    if (!c) return;
    const t = time || c.currentTime,
      o = c.createOscillator(),
      g = c.createGain();
    o.type = type;
    o.frequency.value = freq;
    o.frequency.exponentialRampToValueAtTime(
      freq * (music ? 0.99 : 0.49),
      t + duration,
    );
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    o.connect(g);
    g.connect(music ? this.music : this.fx);
    o.start(t);
    o.stop(t + duration);
  }
  // Short synthesized impacts with a rising pitch and a quiet upper harmonic.
  reward(type: "gate" | "drift" | "finish" | "pb") {
    const c = this.ctx;
    if (!c) return;
    const duration = type === "pb" ? 0.6 : type === "finish" ? 0.36 : 0.14;
    const base = type === "gate" ? 665 : type === "drift" ? 430 : 515;
    for (const n of [1, 2]) {
      const sound = c.createOscillator(),
        gain = c.createGain(),
        time = c.currentTime;
      sound.type = "sine";
      sound.frequency.setValueAtTime(base * n * 0.71, time);
      sound.frequency.exponentialRampToValueAtTime(
        base * n * (type === "pb" ? 1.52 : 1),
        time + duration * 0.22,
      );
      gain.gain.setValueAtTime(0, time);
      gain.gain.linearRampToValueAtTime(
        (duration > 0.2 ? 0.2 : 0.095) / n,
        time + 0.008,
      );
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
      sound.connect(gain);
      gain.connect(this.fx);
      sound.start(time);
      sound.stop(time + duration);
    }
  }
  radio(line: RadioLine) {
    this.storyRadio.transmit(line, this.options, this.ctx, this.fx);
  }
  endRadio(speaker: string) {
    this.storyRadio.endLine(speaker, this.options, this.ctx, this.fx);
  }
  stopRadio() {
    this.storyRadio.stop();
  }
  private radioFilter?: BiquadFilterNode;
  private radioLevel = 1;
  private noise?: AudioBuffer;
  private bed?: {
    node: AudioBufferSourceNode;
    gain: GainNode;
    filter: BiquadFilterNode;
  };
  private nextBird = 0;
  private nextSiren = 0;
  private air() {
    const c = this.ctx!;
    if (!this.noise) {
      this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
      const samples = this.noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++)
        samples[i] = Math.random() * 2 - 1;
    }
    const node = c.createBufferSource(),
      gain = c.createGain(),
      filter = c.createBiquadFilter();
    node.buffer = this.noise;
    node.connect(filter).connect(gain).connect(this.fx);
    return { node, gain, filter };
  }
  private hiss(freq: number, level: number, duration: number) {
    if (!this.ctx) return;
    const { node, gain, filter } = this.air(),
      t = this.ctx.currentTime;
    filter.type = "bandpass";
    filter.frequency.value = freq;
    gain.gain.setValueAtTime(level, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    node.start(t);
    node.stop(t + duration);
  }
  street(
    paused: boolean,
    walking: boolean,
    distance: number,
    cockpit: boolean,
    mood: string,
    cafe: number,
    stars: number,
  ) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.radioLevel = walking ? Math.max(0, 1 - distance / 25) ** 2 : 1;
    this.radioFilter?.frequency.setTargetAtTime(walking ? 950 : 20000, t, 0.12);
    if (!this.bed) {
      this.bed = this.air();
      this.bed.node.loop = true;
      this.bed.gain.gain.value = 0;
      this.bed.node.start();
    }
    const wet = mood === "Monsoon Dusk",
      near = walking && cafe < 22;
    this.bed.gain.gain.setTargetAtTime(
      paused
        ? 0
        : (near ? 0.075 : wet ? 0.043 : 0.024) *
            (walking ? 1 : cockpit ? 0.32 : 0.64),
      t,
      0.3,
    );
    this.bed.filter.frequency.setTargetAtTime(
      walking ? (wet ? 4100 : near ? 680 : 1250) : cockpit ? 360 : 760,
      t,
      0.2,
    );
    if (paused || this.options.muted) return;
    if (stars && t >= this.nextSiren) {
      this.nextSiren = t + 0.85;
      this.beep(1240, 0.81, 0.016 * stars, false, t, "triangle");
    }
    if (walking && t > this.nextBird) {
      this.nextBird = t + 2 + Math.random() * 4;
      if (mood === "Morning Mist") {
        this.beep(3600, 0.16, 0.022);
        this.beep(4150, 0.12, 0.019, false, t + 0.14);
      }
      if (near)
        for (let i = 0; i < 6; i++)
          this.beep(
            210 + Math.random() * 110,
            0.21,
            0.012,
            false,
            t + i * 0.14,
            "triangle",
          );
    }
  }
  leaveStreet() {
    this.bed?.node.stop();
    this.bed = undefined;
    this.radioLevel = 1;
    if (this.ctx)
      this.radioFilter?.frequency.setTargetAtTime(
        20000,
        this.ctx.currentTime,
        0.1,
      );
  }
  horn(chirp=false,slot:VoiceId="hero") {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime,
      d = chirp ? 0.115 : 0.34;
    for (const f of sounds[slot].horn) {
      const o = c.createOscillator(),
        g = c.createGain();
      o.type = "triangle";
      o.frequency.value = f;
      o.frequency.linearRampToValueAtTime(f * 0.984, t + d);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(chirp ? 0.046 : 0.14, t + 0.014);
      g.gain.setTargetAtTime(0.0001, t + d - 0.04, 0.016);
      o.connect(g).connect(this.fx);
      o.start();
      o.stop(t + d + 0.06);
    }
  }
  spray() {
    this.hiss(4400, 0.32, 0.85);
    this.beep(290, 0.32, 0.07, false, 0, "triangle");
  }
  ignition(start: boolean) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (start)
      for (let i = 0; i < 4; i++)
        this.beep(138, 0.096, 0.12, false, t + i * 0.063, "triangle");
    this.beep(
      start ? 156 : 108,
      0.66,
      0.21,
      false,
      t + (start ? 0.23 : 0),
      "triangle",
    );
    this.hiss(start ? 290 : 700, 0.08, 0.36);
  }
  footstep(sprinting = false, surface = "stone") {
    const c = this.ctx;
    if (!c || this.options.muted) return;
    const t = c.currentTime;
    const o = c.createOscillator(),
      g = c.createGain();
    o.type = "triangle";
    if (surface === "wet" || surface === "grass")
      this.hiss(surface === "wet" ? 3900 : 1100, 0.055, 0.14);
    const base = (sprinting ? 148 : 118) * (surface === "asphalt" ? 0.72 : 1);
    o.frequency.setValueAtTime(base, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.048);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(sprinting ? 0.095 : 0.06, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.052);
    o.connect(g).connect(this.fx);
    o.start(t);
    o.stop(t + 0.055);
  }
  doorThud(entering = false) {
    const c = this.ctx;
    if (!c || this.options.muted) return;
    const t = c.currentTime;
    // Metallic door latch click + low cabin thud
    this.beep(entering ? 1420 : 1780, 0.028, 0.075, false, t, "square");
    const o = c.createOscillator(),
      g = c.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(entering ? 115 : 98, t + 0.035);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.175);
    g.gain.setValueAtTime(0.0001, t + 0.035);
    g.gain.linearRampToValueAtTime(0.22, t + 0.043);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g).connect(this.fx);
    o.start(t + 0.035);
    o.stop(t + 0.19);
  }
  punchWhoosh(heavy = false) {
    const c = this.ctx;
    if (!c || this.options.muted) return;
    this.hiss(heavy ? 620 : 980, heavy ? 0.11 : 0.075, heavy ? 0.18 : 0.12);
  }
  punchHit(heavy = false, ko = false) {
    const c = this.ctx;
    if (!c || this.options.muted) return;
    const t = c.currentTime;
    // Crisp impact snap + deep chest/jaw sub-thump
    this.hiss(ko ? 1400 : heavy ? 1900 : 2400, ko ? 0.095 : 0.055, ko ? 0.34 : heavy ? 0.26 : 0.18);
    const o = c.createOscillator(),
      g = c.createGain();
    o.type = "triangle";
    o.frequency.setValueAtTime(ko ? 160 : heavy ? 190 : 225, t);
    o.frequency.exponentialRampToValueAtTime(ko ? 32 : 48, t + (ko ? 0.22 : 0.11));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(ko ? 0.42 : heavy ? 0.32 : 0.22, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (ko ? 0.24 : 0.125));
    o.connect(g).connect(this.fx);
    o.start(t);
    o.stop(t + (ko ? 0.25 : 0.13));
  }
  update(car?: CarTelemetry, stone = false, cockpit = false) {
    const c = this.ctx;
    if (!c) return;
    const a = this.options,
      t = c.currentTime;
    const duck = !a.muted && this.storyRadio.isDucking();
    this.output.gain.value = a.muted ? 0 : a.master;
    this.fx.gain.value = a.sfx;
    this.music.gain.setTargetAtTime(
      a.music * this.radioLevel * (duck ? 0.35 : 1),
      t,
      0.08,
    );
    this.motor.gain.setTargetAtTime(
      a.carVolume * (duck ? 0.62 : 1),
      t,
      duck ? 0.08 : 0.018,
    );
    this.car?.update(car, stone, cockpit);
    if (this.next < t - 0.15) this.next = t;
    while (this.next < t + 0.1) {
      const k = this.index++,
        j = a.song,
        root =
          [55, 65, 49, 61.74, 73.42, 82.41][j] *
          2 ** ([0, 5, 9, 7, 3, 10, 5, 7][Math.floor(k / 16 + j) % 8] / 12);
      if (k % 4 === 0) this.beep(63, 0.15, 0.66, true, this.next);
      if (k % 2 === 0)
        this.beep(
          root * (k % 8 === 6 ? 1.5 : 1),
          0.19,
          0.35,
          true,
          this.next,
          "triangle",
        );
      if ((k + j) % 3 !== 0)
        this.beep(
          root *
            4 *
            2 **
              ([0, 3, 7, 10, 12, 15, 19, 12][
                (k * (j * 2 + 1) + Math.floor(k / 5) + j) % 8
              ] /
                12),
          0.15,
          0.085,
          true,
          this.next,
          "triangle",
        );
      if (k % 2) this.beep(5100, 0.026, 0.018, true, this.next, "square");
      this.next += 15 / [132, 118, 143, 112, 151, 126][j];
    }
  }
  dispose() {
    this.storyRadio.stop();
    this.leaveStreet();
    this.noise = undefined;
    this.car?.dispose();
    this.stream?.stream.getTracks().forEach((t) => t.stop());
    void this.ctx?.close().catch(() => {});
    this.ctx = undefined;
    this.car = undefined;
  }
}
