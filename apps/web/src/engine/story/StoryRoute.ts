import { segmentAt, type Route, type Streets } from "../freeRoam/Navigation";
import type { Mission } from "./MissionEngine";
import type { Manifest, XY } from "../freeRoam/mapData";
import { clamp } from "@gravelday/shared";

export function pointAt(route: Route, meters: number) {
  const p = route.points,
    i = Math.min(p.length - 1, segmentAt(p, meters)),
    a = p[i - 1],
    b = p[i];
  const f = clamp((meters - a.meters) / (b.meters - a.meters), 0, 1);
  return {
    y: (a.y ?? 0) * (1 - f) + (b.y ?? 0) * f,
    x: a.x + (b.x - a.x) * f,
    z: a.z + (b.z - a.z) * f,
    meters,
    yaw: a.yaw,
    street: a.street,
  };
}
// Keep the six city legs short. The airport corridor uses the full directed route.
const legs = [
  [950, 3100],
  [5900, 3040],
  [950, 3730],
  [2050, 2550],
  [0, 3030],
  [2390, 4750, -3000, -200, 4100, 1200],
];
export function resolveMission(m: Mission, roads: Streets, map: Manifest) {
  const project = ({ lat, lng }: { lat: number; lng: number }): XY => ({
    x:
      (lng - map.originLon) *
      111319.49 *
      Math.cos((map.originLat * Math.PI) / 180),
    z: (map.originLat - lat) * 110631,
  });
  if (m.id >= 7) {
    const hub = (id: string) => map.heroes.find((h) => h.id === id);
    const corridor = [
      project({ lat: 13.1065, lng: 77.6045 }),
      hub("kia-road"),
      hub("sadahalli-toll"),
      hub("trumpet"),
      hub("kia-cargo"),
    ];
    const from = corridor[m.id - 7],
      to = corridor[m.id - 6];
    const route = from && to && roads.route(from, to);
    if (
      !route ||
      Math.hypot(route.start.x - from!.x, route.start.z - from!.z) > 40 ||
      Math.hypot(route.end.x - to!.x, route.end.z - to!.z) > 40
    )
      throw Error("Airport road pack missing or disconnected");
    return route;
  }
  const [offset, length, x, z, ex, ez] = legs[m.id - 1];
  const full = roads.route(
    x === undefined ? project(m.route.referenceStart) : { x, z },
    ex === undefined ? project(m.route.referenceEnd) : { x: ex, z: ez },
  );
  if (!full || full.length < offset + 500)
    throw Error("No connected route in this map pack");
  const limit = Math.min(offset + length, full.length);
  const points = [
    pointAt(full, offset),
    ...full.points.filter(
      (p) => p.meters > offset + 0.01 && p.meters < limit - 0.01,
    ),
    pointAt(full, limit),
  ].map((p) => ({ ...p, meters: p.meters - offset }));
  const bounds = map.boundsM;
  if (
    points.some(
      (p) =>
        p.x < bounds.minX + 5 ||
        p.x > bounds.maxX - 5 ||
        p.z < bounds.minZ + 5 ||
        p.z > bounds.maxZ - 5,
    )
  )
    throw Error("Route outside city");
  const route: Route = {
    points,
    start: points[0],
    end: points.at(-1)!,
    length: limit - offset,
    turns: full.turns
      .filter((t) => t.meters > offset && t.meters < limit)
      .map((t) => ({ ...t, meters: t.meters - offset })),
  };
  return route;
}
export const weather = [
  [0, 1, 0xff9954, 0x59304c],
  [0, 1, 0xd67f56, 0x232853],
  [0, 1, 0x66434b, 0x0b1027],
  [0.25, 0.88, 0x674562, 0x121b34],
  [0.45, 0.8, 0x544566, 0x0d172e],
  [0.65, 0.72, 0x474869, 0x09132a],
  [0.9, 0.64, 0x353959, 0x090e20],
  [0.85, 0.66, 0x565e77, 0x16223b],
  [0.15, 0.76, 0xfc9f79, 0x746e98],
  [0, 0.86, 0xffc692, 0x769eb7],
];
