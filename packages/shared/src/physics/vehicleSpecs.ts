import { clamp, mix } from "../prng";

export const PHYSICS_VERSION = 5 as const;
export const modes = { "City Cruise": 120, Sport: 185, Rally: 230 } as const;
export const assists = { Easy: 75, Balanced: 50, Pro: 15 };
export type DriveSettings = {
  mode: keyof typeof modes | "Custom";
  topSpeedKmh: number;
  power: number;
  drivetrain: "AWD" | "FWD" | "RWD";
  transmission: "Auto" | "Manual";
  handling: keyof typeof assists;
  abs: boolean;
  tcs: boolean;
  counterSteer: number;
  monsoon: boolean;
};
export const defaults: Readonly<DriveSettings> = Object.freeze({
  mode: "Sport",
  topSpeedKmh: 185,
  power: 1,
  drivetrain: "AWD",
  transmission: "Auto",
  handling: "Balanced",
  abs: true,
  tcs: true,
  counterSteer: 50,
  monsoon: true,
});
export function driveSettings(raw: Partial<DriveSettings> = {}): DriveSettings {
  const choice = <T extends string>(
    x: unknown,
    values: readonly T[],
    fallback: T,
  ) => (values.includes(x as T) ? (x as T) : fallback);
  const num = (n: unknown, min: number, max: number, d: number) =>
    typeof n === "number" && Number.isFinite(n) ? clamp(n, min, max) : d;
  const mode = choice(
    raw.mode,
    ["City Cruise", "Sport", "Rally", "Custom"] as const,
    "Sport",
  );
  const handling = choice(
    raw.handling,
    ["Easy", "Balanced", "Pro"] as const,
    "Balanced",
  );
  return {
    mode,
    handling,
    topSpeedKmh:
      mode === "Custom"
        ? 5 * Math.round(num(raw.topSpeedKmh, 80, 320, 185) / 5)
        : modes[mode],
    power: num(raw.power, 0.7, 2.5, 1),
    counterSteer: num(raw.counterSteer, 0, 100, assists[handling]),
    drivetrain: choice(raw.drivetrain, ["AWD", "RWD", "FWD"] as const, "AWD"),
    transmission: choice(raw.transmission, ["Manual", "Auto"] as const, "Auto"),
    abs: raw.abs !== false,
    tcs: raw.tcs !== false,
    monsoon: raw.monsoon !== false,
  };
}
// Garage order. Peak kW at the wheels, mass in kg, distances in metres.
// All competitors use the same homologated chassis regardless of cosmetics.
export const catalog = [
  {
    mass: 1060,
    peakPowerKw: 155,
    wheelbase: 2.38,
    trackWidth: 1.48,
    cgHeight: 0.47,
    front: 0.55,
    topSpeedKmh: 185,
  },
  {
    mass: 1305,
    peakPowerKw: 226,
    wheelbase: 2.56,
    trackWidth: 1.61,
    cgHeight: 0.45,
    front: 0.52,
    topSpeedKmh: 230,
  },
  {
    mass: 1920,
    peakPowerKw: 230,
    wheelbase: 2.84,
    trackWidth: 1.7,
    cgHeight: 0.71,
    front: 0.56,
    topSpeedKmh: 195,
  },
  {
    mass: 1110,
    peakPowerKw: 135,
    wheelbase: 2.5,
    trackWidth: 1.49,
    cgHeight: 0.49,
    front: 0.59,
    topSpeedKmh: 180,
  },
  {
    mass: 1590,
    peakPowerKw: 204,
    wheelbase: 2.75,
    trackWidth: 1.57,
    cgHeight: 0.58,
    front: 0.54,
    topSpeedKmh: 205,
  },
  {
    mass: 1240,
    peakPowerKw: 258,
    wheelbase: 2.48,
    trackWidth: 1.6,
    cgHeight: 0.44,
    front: 0.51,
    topSpeedKmh: 250,
  },
] as const;
export const surfaces = {
  asphalt_dry: { grip: 1, rollingRes: 1 },
  asphalt_wet: { grip: 0.72, rollingRes: 1.08 },
  gravel: { grip: 0.74, rollingRes: 1.25 },
  curb: { grip: 0.92, rollingRes: 1.05 },
  grass: { grip: 0.58, rollingRes: 1.55 },
};
export type Surface = keyof typeof surfaces;
export const G = 9.81,
  rho = 1.225,
  Crr = 0.014,
  tireRadius = 0.34,
  idleRpm = 900,
  redline = 7400,
  peakRpm = 6400;
export const ratios = [0, 3.45, 2.15, 1.48, 1.12, 0.9, 0.74];
export const reverseRatio = -3.2;
const torque = [
  [900, 0.62],
  [1800, 0.88],
  [3000, 1.07],
  [4400, 1.12],
  [5800, 1.06],
  [6400, 1],
  [6900, 0.91],
  [7400, 0.73],
  [7500, 0],
];
const steering = [
  [0, 38],
  [30, 36],
  [80, 21],
  [160, 12],
  [260, 6.5],
];
function curve(points: number[][], x: number) {
  for (let j = 1; j < points.length; j++) {
    const [a, b] = points[j - 1],
      [c, d] = points[j];
    if (x <= c) return mix(b, d, Math.max(0, (x - a) / (c - a)));
  }
  return points[points.length - 1][1];
}
export const engineTorque = (rpm: number) => curve(torque, rpm);
export const lockAngle = (kmh: number) =>
  (curve(steering, kmh) * Math.PI) / 180;
export function vehicleSpec(id = 0, overrides: Partial<DriveSettings> = {}) {
  const base = catalog[id] ?? catalog[0];
  const config = driveSettings({
    ...overrides,
    mode:
      overrides.mode ??
      (overrides.topSpeedKmh === undefined ? "Sport" : "Custom"),
  });
  const peakPowerKw = base.peakPowerKw * config.power,
    vMax = config.topSpeedKmh / 3.6;
  const rolling = Crr * base.mass * G;
  const cdA =
    (2 * ((peakPowerKw * 1000) / vMax - rolling)) / (rho * vMax * vMax);
  const finalDriveRatio =
    (peakRpm * 2 * Math.PI * tireRadius) / (60 * ratios[6] * vMax);
  const rpmPerMs = (finalDriveRatio * 60) / (2 * Math.PI * tireRadius);
  return Object.freeze({
    ...base,
    ...config,
    peakPowerKw,
    rolling,
    cdA,
    finalDriveRatio,
    rpmPerMs,
    vMax,
    torqueNm: (peakPowerKw * 1000 * 60) / (2 * Math.PI * peakRpm),
    driveFront:
      config.drivetrain === "AWD" ? 0.4 : config.drivetrain === "FWD" ? 1 : 0,
  });
}
// The rally catalogue uses literal chassis values. City vehicles supply measured
// dimensions independently without adding selectable cars to ranked races.
type Preset = ReturnType<typeof vehicleSpec>;
type Chassis = "mass" | "wheelbase" | "trackWidth" | "cgHeight" | "front";
export type VehicleSpec = Omit<Preset,Chassis> & Readonly<Record<Chassis, number>> & {
 readonly launchLimit?:number;
 readonly cvt?:boolean;
 readonly bankLimit?:number; // radians, single-track rides only
};
export const official = vehicleSpec(1, {
  topSpeedKmh: catalog[1].topSpeedKmh,
  mode: "Rally",
  monsoon: false,
});
