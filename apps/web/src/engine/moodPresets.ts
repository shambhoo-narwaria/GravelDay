import { Color, MathUtils } from "three";

export const moods = ["Friday Night", "Monsoon Dusk", "Morning Mist"] as const;
export type Mood = (typeof moods)[number];
export type Headlights = "Auto" | "On" | "Off";

const presets = {
  "Friday Night": {
    colors: {
      zenith: 0x100e38,
      horizon: 0xaf437a,
      haze: 0x513362,
      sky: 0xadaaff,
      bounce: 0xef916e,
      sun: 0xe1c9ff,
      dust: 0xbe88a3,
      skyline: 0x1e1740,
      road: 0x9995ae,
    },
    values: {
      density: 0.0039,
      ambient: 1.68,
      direct: 1.06,
      stars: 1,
      dawn: 0,
      lamps: 1,
      neon: 1,
      glass: 1,
      wet: 0,
      beams: 1,
    },
  },
  "Monsoon Dusk": {
    colors: {
      zenith: 0x26395c,
      horizon: 0xb3afd0,
      haze: 0x8995af,
      sky: 0xc5d7ff,
      bounce: 0xbda2b4,
      sun: 0xc0d3f5,
      dust: 0xa6a9c3,
      skyline: 0x53647f,
      road: 0xa9b0c1,
    },
    values: {
      density: 0.0061,
      ambient: 1.97,
      direct: 0.83,
      stars: 0,
      dawn: 0,
      lamps: 0.88,
      neon: 0.71,
      glass: 0.68,
      wet: 1,
      beams: 1,
    },
  },
  "Morning Mist": {
    colors: {
      zenith: 0x65b9e2,
      horizon: 0xffdfa2,
      haze: 0xffe5c4,
      sky: 0xfff8f2,
      bounce: 0xb6a8cf,
      sun: 0xffdda4,
      dust: 0xffbd78,
      skyline: 0x93aaca,
      road: 0xfff4e6,
    },
    values: {
      density: 0.0031,
      ambient: 1.87,
      direct: 2.56,
      stars: 0,
      dawn: 1,
      lamps: 0,
      neon: 0,
      glass: 0,
      wet: 0,
      beams: 0,
    },
  },
};
const colorKeys = Object.keys(
  presets[moods[0]].colors,
) as (keyof (typeof presets)["Friday Night"]["colors"])[];
const valueKeys = Object.keys(
  presets[moods[0]].values,
) as (keyof (typeof presets)["Friday Night"]["values"])[];
function preset(name: Mood) {
  const { colors, values } = presets[name];
  const result = {} as Record<(typeof colorKeys)[number], Color>;
  for (const k of colorKeys) result[k] = new Color(colors[k]);
  return { ...result, ...values };
}
export type MoodState = ReturnType<typeof preset>;

// Wall time is independent of simulation ticks, pause state, and replay speed.
export class MoodTransition {
  private from: MoodState;
  private to: MoodState;
  readonly state: MoodState;
  private start = -Infinity;
  constructor(public target: Mood) {
    this.from = preset(target);
    this.state = preset(target);
    this.to = preset(target);
  }
  sample(name: Mood, now: number) {
    const s = this.state;
    if (name !== this.target) {
      for (const k of colorKeys) this.from[k].copy(s[k]);
      for (const k of valueKeys) this.from[k] = s[k];
      this.target = name;
      this.to = preset(name);
      this.start = now;
    }
    if (this.start === -Infinity) return s;
    const alpha = MathUtils.smoothstep(now - this.start, 0, 500);
    for (const k of colorKeys) s[k].lerpColors(this.from[k], this.to[k], alpha);
    for (const k of valueKeys)
      s[k] = MathUtils.lerp(this.from[k], this.to[k], alpha);
    if (alpha >= 1) this.start = -Infinity;
    return s;
  }
}
export const beamStrength = (mode: Headlights, state: MoodState) =>
  mode === "Auto" ? state.beams : Number(mode === "On");
