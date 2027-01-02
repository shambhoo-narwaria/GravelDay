import type { TrafficGlbSlot } from "./Traffic";
type Profile = {
  length: number;
  radius: number;
  mass: number;
  eye: [number, number, number];
  chase: [number, number];
  doors: [number, number, number, number];
};
// Metres, local -Z forward. Door pairs specify driver X/Z and passenger X/Z.
export const fleet: Record<TrafficGlbSlot, Profile> = {
  bike: {
    length: 2.04,
    radius: 0.42,
    mass: 315,
    eye: [0, 1.54, 0.03],
    chase: [4.25, 2.05],
    doors: [-0.91, 0.17, 0.91, 0.62],
  },
  scooter: {
    length: 1.96,
    radius: 0.41,
    mass: 265,
    eye: [0, 1.48, 0.05],
    chase: [4.1, 2],
    doors: [-0.9, 0.15, 0.9, 0.55],
  },
  auto: {
    length: 2.52,
    radius: 0.62,
    mass: 540,
    eye: [0, 1.28, -0.38],
    chase: [5.05, 2.48],
    doors: [-1.12, -0.39, -1.12, 0.5],
  },
  bus: {
    length: 9.33,
    radius: 1.25,
    mass: 11500,
    eye: [0.68, 2.29, -3.99],
    chase: [12.4, 4.35],
    doors: [-1.8, -3.55, -1.83, -2.72],
  },
  hatch: {
    length: 4.04,
    radius: 0.91,
    mass: 1160,
    eye: [-0.36, 1.25, 0.05],
    chase: [6.05, 2.64],
    doors: [-1.44, 0.18, 1.44, 0.18],
  },
  suv: {
    length: 4.31,
    radius: 0.94,
    mass: 1690,
    eye: [-0.38, 1.4, 0.04],
    chase: [6.65, 2.95],
    doors: [-1.49, 0.18, 1.49, 0.18],
  },
  sedan: {
    length: 4.28,
    radius: 0.91,
    mass: 1420,
    eye: [-0.36, 1.06, 0.02],
    chase: [6.25, 2.66],
    doors: [-1.46, 0.16, 1.46, 0.16],
  },
  patrol: {
    length: 4.41,
    radius: 0.94,
    mass: 1870,
    eye: [-0.39, 1.48, 0.04],
    chase: [6.85, 3.12],
    doors: [-1.5, 0.19, 1.5, 0.19],
  },
};
export function portal(
  car: { x: number; z: number; yaw: number },
  slot: TrafficGlbSlot,
  side: -1 | 1,
  blocked: (x: number, z: number) => boolean,
) {
  const spec = fleet[slot],
    i = side < 0 ? 0 : 2,
    x = spec.doors[i],
    z = spec.doors[i + 1];
  const cos = Math.cos(car.yaw),
    sin = Math.sin(car.yaw);
  const point = (a: number, b: number) => ({
    x: car.x + cos * a - sin * b,
    z: car.z + sin * a + cos * b,
  });
  for (const p of [
    point(x, z),
    point(-x, z),
    point(side * 0.5, spec.length / 2 + 0.65),
    point(side * 0.5, -spec.length / 2 - 0.65),
  ])
    if (!blocked(p.x, p.z)) return p;
  return point(x, z);
}
