import {
  vehicleSpec,
  Crr,
  G,
  peakRpm,
  type DriveSettings,
  type VehicleSpec,
} from "@gravelday/shared";
import type { TrafficGlbSlot } from "./Traffic";
import { fleet } from "./FleetProfile";
export type BorrowedVehicleSpec = {
  label: string;
  topSpeedKmh: number;

  drivetrain: "AWD" | "RWD" | "FWD";
  doorRadius: number;
};

export const TRAFFIC_VEHICLE_SPECS: Record<
  TrafficGlbSlot,
  BorrowedVehicleSpec
> = {
  auto: {
    label: "Auto-Rickshaw",
    topSpeedKmh: 80,

    drivetrain: "RWD",
    doorRadius: 3.6,
  },
  bus: {
    label: "BMTC City Bus",
    topSpeedKmh: 95,

    drivetrain: "RWD",
    doorRadius: 5.6,
  },
  bike: {
    label: "Commuter Bike",
    topSpeedKmh: 160,

    drivetrain: "RWD",
    doorRadius: 4.8,
  },
  scooter: {
    label: "Delivery Scooter",
    topSpeedKmh: 90,

    drivetrain: "RWD",
    doorRadius: 4.8,
  },
  hatch: {
    label: "Street Hatchback",
    topSpeedKmh: 165,

    drivetrain: "FWD",
    doorRadius: 4.1,
  },
  suv: {
    label: "Compact SUV",
    topSpeedKmh: 210,

    drivetrain: "AWD",
    doorRadius: 4.2,
  },
  sedan: {
    label: "Street Sedan",
    topSpeedKmh: 190,

    drivetrain: "FWD",
    doorRadius: 4.1,
  },
  patrol: {
    label: "Patrol SUV",
    topSpeedKmh: 215,

    drivetrain: "AWD",
    doorRadius: 4.2,
  },
};

// SI dimensions. Power at wheels (kW), drag area (m²), launch limit (m/s²).
// The two narrow vehicles use an effective track for the four-contact solver.
export const mechanics = {
  auto: {
    wheelbase: 2,
    trackWidth: 1.1,
    cgHeight: 0.64,
    front: 0.38,
    kw: 13,
    drag: 1.03,
    launch: 2.05,
    brakes: 0.49,
    grip: 0.81,
    stability: 1.01,
  },
  bus: {
    wheelbase: 5.05,
    trackWidth: 2.05,
    cgHeight: 1.12,
    front: 0.42,
    kw: 195,
    drag: 5.7,
    launch: 1.52,
    brakes: 0.43,
    grip: 0.85,
    stability: 1.23,
  },
  bike: {
    wheelbase: 1.43,
    trackWidth: 0.76,
    cgHeight: 0.54,
    front: 0.47,
    kw: 40,
    drag: 0.52,
    launch: 6.35,
    brakes: 0.82,
    grip: 0.99,
    stability: 1.08,
  },
  scooter: {
    wheelbase: 1.31,
    trackWidth: 0.72,
    cgHeight: 0.5,
    front: 0.43,
    kw: 10,
    drag: 0.6,
    launch: 2.96,
    brakes: 0.59,
    grip: 0.86,
    stability: 1.12,
  },
  hatch: {
    wheelbase: 2.49,
    trackWidth: 1.49,
    cgHeight: 0.53,
    front: 0.6,
    kw: 73,
    drag: 0.68,
    launch: 3.51,
    brakes: 0.76,
    grip: 0.94,
    stability: 1.03,
  },
  sedan: {
    wheelbase: 2.68,
    trackWidth: 1.56,
    cgHeight: 0.5,
    front: 0.58,
    kw: 111,
    drag: 0.6,
    launch: 4.18,
    brakes: 0.81,
    grip: 0.99,
    stability: 1.1,
  },
  suv: {
    wheelbase: 2.69,
    trackWidth: 1.61,
    cgHeight: 0.72,
    front: 0.55,
    kw: 161,
    drag: 0.89,
    launch: 4.87,
    brakes: 0.72,
    grip: 0.95,
    stability: 1.16,
  },
  patrol: {
    wheelbase: 2.78,
    trackWidth: 1.64,
    cgHeight: 0.69,
    front: 0.54,
    kw: 205,
    drag: 0.96,
    launch: 5.65,
    brakes: 0.88,
    grip: 1.04,
    stability: 1.19,
  },
} satisfies Record<TrafficGlbSlot, Record<string, number>>;

export function citySpec(
  slot: TrafficGlbSlot,
  settings: Partial<DriveSettings>,
): VehicleSpec {
  const m = mechanics[slot],
    mass = fleet[slot].mass;
  const { topSpeedKmh, drivetrain } = TRAFFIC_VEHICLE_SPECS[slot];
  const base = vehicleSpec(0, {
    ...settings,
    mode: "Custom",
    power: 1,
    topSpeedKmh,
    drivetrain,
    transmission: slot === "scooter" ? "Auto" : settings.transmission,
  });
  return Object.freeze({
    ...base,
    mass,
    wheelbase: m.wheelbase,
    trackWidth: m.trackWidth,
    cgHeight: m.cgHeight,
    front: m.front,
    rolling: Crr * mass * G,
    cdA: m.drag,
    peakPowerKw: m.kw,
    torqueNm: (m.kw * 60000) / (2 * Math.PI * peakRpm),
    launchLimit: m.launch,
    bankLimit: slot === "bike" ? 0.69 : slot === "scooter" ? 0.52 : undefined,
    cvt: slot === "scooter",
  });
}
