export const ranked = {
  correction: 1,
  torque: 1,
  grip: 1,
  engine: 1,
  downshift: 1,
  spin: 1,
};
export type Tuning = typeof ranked & {
  drive?: import("./vehicleSpecs").DriveSettings;
  vehicleId?: number;
  roadGrip?:number;
  draft?:number;
  brakePower?:number;
  stability?:number;
};
export const sliders: [keyof typeof ranked, string, number, number, string][] =
  [
    [
      "correction",
      "Drift correction",
      0,
      2,
      "Lower to carry more sideways momentum on gas.",
    ],
    [
      "torque",
      "Low-speed drift torque",
      0.5,
      2,
      "Torque and drive grip taper off by 95 km/h.",
    ],
    [
      "grip",
      "Low-speed drive grip",
      0.5,
      2,
      "Lets the tyres put more torque down during the slide.",
    ],
    ["engine", "Engine torque", 0.7, 1.5, "Global drive force multiplier."],
    [
      "downshift",
      "Drift downshift",
      0,
      2,
      "Higher shifts down sooner as forward speed drops.",
    ],
    ["spin", "Launch wheelspin", 0, 2, "Adjust tyre slip below 35 km/h."],
  ];
