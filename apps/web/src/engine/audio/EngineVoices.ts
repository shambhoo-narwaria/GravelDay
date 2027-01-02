import type { TrafficGlbSlot } from "../freeRoam/Traffic";

// Spin range in rpm, dominant combustion events per two revolutions, exhaust
// partials, intake brightness, idle unevenness, launch pulse ms and horn pair Hz.
function voice(
  idle: number,
  redline: number,
  firing: number,
  partials: number[],
  tone: number,
  flutter: number,
  pulse: number,
  horn: [number, number],
) {
  return { idle, redline, firing, partials, tone, flutter, pulse, horn };
}
export const sounds = {
  stratos: voice(
    980,
    7900,
    6,
    [0.12, 0.36, 0.4, 0.28, 0.11, 1, 0.11, 0.28, 0.32, 0.13, 0.27, 0.63],
    1.17,
    0.015,
    18,
    [406, 528],
  ),
  nandi: voice(
    770,
    5300,
    4,
    [0.18, 0.29, 0.1, 1, 0.17, 0.28, 0.09, 0.42, 0.15, 0.08, 0.13, 0.3],
    0.79,
    0.022,
    24,
    [326, 413],
  ),
  esteem: voice(
    815,
    6400,
    4,
    [0.13, 0.16, 0.07, 1, 0.25, 0.17, 0.05, 0.4, 0.12, 0.09, 0.04, 0.21],
    0.81,
    0.012,
    12,
    [418, 520],
  ),
  amby: voice(
    725,
    5100,
    4,
    [0.31, 0.49, 0.14, 1, 0.27, 0.32, 0.16, 0.5, 0.14, 0.09, 0.08, 0.31],
    0.7,
    0.025,
    22,
    [318, 409],
  ),
  turbo: voice(
    1030,
    8200,
    4,
    [0.05, 0.26, 0.1, 1, 0.14, 0.18, 0.28, 0.85, 0.1, 0.09, 0.14, 0.62],
    1.29,
    0.013,
    20,
    [452, 546],
  ),
  hero: voice(
    900,
    7400,
    8,
    [
      0.04, 0.34, 0.13, 0.72, 0.13, 0.17, 0.18, 1, 0.08, 0.1, 0.13, 0.38, 0.03,
      0.08, 0.06, 0.25,
    ],
    1,
    0.009,
    19,
    [395, 498],
  ),
  auto: voice(
    1260,
    5250,
    1,
    [1, 0.62, 0.23, 0.61, 0.2, 0.32, 0.1, 0.29, 0.11, 0.19],
    0.78,
    0.047,
    16,
    [575, 733],
  ),
  bus: voice(
    640,
    2450,
    6,
    [
      0.1, 0.35, 0.46, 0.15, 0.11, 1, 0.35, 0.09, 0.28, 0.12, 0.05, 0.61, 0.07,
      0.03, 0.2, 0.1, 0.04, 0.35,
    ],
    0.52,
    0.016,
    31,
    [160, 202],
  ),
  bike: voice(
    1230,
    8600,
    1,
    [1, 0.72, 0.25, 0.43, 0.16, 0.25, 0.22, 0.37, 0.08, 0.14, 0.05, 0.21],
    1.22,
    0.033,
    14,
    [485, 615],
  ),
  scooter: voice(
    1650,
    8000,
    1,
    [1, 0.39, 0.17, 0.14, 0.09, 0.04, 0.03, 0.02],
    0.69,
    0.011,
    8,
    [649, 817],
  ),
  hatch: voice(
    860,
    6550,
    3,
    [0.18, 0.1, 1, 0.35, 0.18, 0.62, 0.1, 0.07, 0.33],
    0.89,
    0.017,
    13,
    [430, 537],
  ),
  sedan: voice(
    730,
    6600,
    4,
    [0.03, 0.13, 0.05, 1, 0.1, 0.05, 0.03, 0.32, 0.03, 0.02, 0.02, 0.11],
    0.66,
    0.005,
    11,
    [370, 469],
  ),
  suv: voice(
    780,
    4650,
    4,
    [0.12, 0.34, 0.19, 1, 0.12, 0.34, 0.14, 0.53, 0.08, 0.21, 0.05, 0.27],
    0.74,
    0.02,
    23,
    [335, 421],
  ),
  patrol: voice(
    840,
    6900,
    6,
    [0.05, 0.24, 0.19, 0.22, 0.13, 1, 0.11, 0.15, 0.27, 0.11, 0.03, 0.53],
    1.06,
    0.01,
    21,
    [408, 515],
  ),
} satisfies Record<
  TrafficGlbSlot | "hero" | "stratos" | "nandi" | "esteem" | "amby" | "turbo",
  ReturnType<typeof voice>
>;
export type VoiceId = keyof typeof sounds;
const garage: VoiceId[] = [
  "hero",
  "stratos",
  "nandi",
  "esteem",
  "amby",
  "turbo",
];
export const voiceFor = (
  slot: TrafficGlbSlot | undefined,
  car: number,
): VoiceId => slot ?? garage[car] ?? "hero";
export function voiceRpm(
  id: VoiceId,
  rpm: number,
  throttle: number,
  speed: number,
) {
  const v = sounds[id];
  const rev = Math.min(1, Math.max(0, (rpm - 900) / 6500));
  // A CVT holds a steady note under power. RPM falls toward idle at rest.
  const demand =
    id === "scooter"
      ? Math.min(1, Math.abs(speed) * 0.045 + 0.53 * throttle)
      : rev;
  return v.idle + (v.redline - v.idle) * demand;
}
