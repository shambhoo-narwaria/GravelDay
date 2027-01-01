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
      this.music = gain(this.output);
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
  update(car?: CarTelemetry, stone = false, cockpit = false) {
    const c = this.ctx;
    if (!c) return;
    const a = this.options,
      t = c.currentTime;
    const duck = !a.muted && this.storyRadio.isDucking();
    this.output.gain.value = a.muted ? 0 : a.master;
    this.fx.gain.value = a.sfx;
    this.music.gain.setTargetAtTime(a.music * (duck ? 0.35 : 1), t, 0.08);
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
    this.car?.dispose();
    this.stream?.stream.getTracks().forEach((t) => t.stop());
    void this.ctx?.close().catch(() => {});
    this.ctx = undefined;
    this.car = undefined;
  }
}
