import * as T from "three";
import { random, type TrackData } from "@gravelday/shared";
import { CityKit, gold, ivory, steel, dark } from "./CityKit";
import {
  districtScene,
  landmark,
  metroCrossing,
  neighbourhood,
} from "./BengaluruBuildings";
import { districtFor, nightlife } from "./nightlifeCatalog";
import { planLots, roadside, type Footprint } from "./roadside";
import type { MoodState } from "./moodPresets";
import type { Graphics } from "./Renderer";

function direction(k: CityKit, sign: Footprint, index: number) {
  k.at(sign, index === 16 ? "street" : "signs");
  for (const x of [-3.32, 3.32]) {
    k.box(steel, 0.2, 7, 0.18, x, 1.35, -0.06);
    k.box(gold, 0.22, 1, 0.19, x, 1.58, -0.06);
  }
  k.box(dark, 9.12, 3.48, 0.21, 0, 4.58, 0);
  k.board(index, 9, 3.37, 0, 4.58, 0.118);
  k.strip(
    index === 16 ? gold : nightlife[index][3],
    8.95,
    0.085,
    0.12,
    0,
    6.29,
    0.11,
  );
}
function autoRickshaw(k: CityKit, x: number, z: number) {
  k.box(0x147139, 2.96, 1.13, 1.55, x, 1, z);
  k.box(dark, 2.23, 1.06, 1.56, x - 0.27, 2, z);
  k.box(0xffba16, 2.94, 0.48, 1.66, x, 2.61, z);
  k.box(gold, 0.17, 1.4, 1.55, x + 1.24, 2, z, -0.16);
  k.box(gold, 0.12, 1.4, 1.59, x - 0.18, 2, z);
  k.light(ivory, x + 1.46, 1, z + 0.56, 0.24);
  for (const s of [-1, 1])
    k.part(
      "round",
      dark,
      0.33,
      0.86,
      0.86,
      x + s * 0.98,
      0.53,
      z + 0.77,
      Math.PI / 2,
      Math.PI / 2,
    );
}
export class NightlifeProps {
  readonly kit: CityKit;
  readonly layout: ReturnType<typeof planLots>;
  constructor(world: T.Scene, track: TrackData) {
    const district = districtFor(track.name);
    const k = (this.kit = new CityKit(world, district));
    const layout = (this.layout = planLots(track));
    layout.spots.forEach(({ sign, building }, i) => {
      direction(k, sign, i);
      k.at(building);
      landmark(k, i);
    });
    direction(k, layout.districtSign, 16);
    k.at(layout.start);
    districtScene(k, district?.[2] ?? "shops");

    const { free } = layout;
    // Repeat local details between the fixed landmarks, leaving open sight lines.
    for (let i = 0; i < 8; i++) {
      const t = (i + 0.47) / 8,
        side = i % 2 === 0 ? 1 : -1;
      const lot = [18.5, 21.5, 24.5]
        .map((d) => ({ ...roadside(track, t, side, d, 1.53), w: 4.9, d: 2.55 }))
        .find(free);
      if (!lot) continue;
      layout.used.push(lot);
      k.at(lot, "detail");
      k.box(steel, 9.6, 2, 4.8, 0, -0.92, 0);
      autoRickshaw(k, -2.6, 0.5);
      k.box(0x217ead, 5, 3.56, 1.35, 2, 1.85, -1.7);
      k.box(ivory, 5.3, 0.26, 3.5, 2, 3.75, -0.65);
      k.ad(i % 2 ? "BUS STOP" : "DARSHINI", 4.73, 2, 2.58, -0.96);
    }

    if (district)
      layout.spots.forEach(({ t, side }, i) => {
        const lot = [24, 28, 32]
          .map((d) => ({
            ...roadside(track, t - 0.003, -side, d, 1.49),
            w: 11.5,
            d: 6,
          }))
          .find(free);
        if (!lot) return;
        layout.used.push(lot);
        k.at(lot, "detail");
        neighbourhood(k, district[2], i);
      });

    // All abutments sit beyond the rail. Only high-clearance decks and cables span the road.
    if (layout.bridge) {
      k.at(layout.bridge);
      metroCrossing(k);
      for (const x of [-15.25, 15.25]) {
        k.box(0xbcb6b2, 1.2, 15, 1.9, x, 4.5, 0);
        k.box(steel, 1.7, 1, 4.66, x, 10.89, 0);
      }
    }
    for (const pose of layout.arches) {
      k.at(pose, "detail");
      for (const x of [-14.5, 14.5]) k.box(steel, 0.19, 14, 0.19, x, 4.6, 0);
      for (let i = -14; i <= 14; i++) {
        const y = 9.25 + 2 * (i / 14.5) ** 2;
        k.box(dark, 1.05, 0.085, 0.09, i, y, 0, Math.atan((i * 4) / 210.25));
        k.light(i % 3 ? gold : 0xff6393, i, y - 0.21, 0, 0.25);
      }
    }
    const extra = [
      "LIVE MUSIC",
      "ROOFTOP",
      "OPEN LATE",
      "CAFE",
      "FRIDAY NIGHT",
      "ZERO TRAFFIC",
    ];
    for (const [i, lot] of layout.lamps.entries()) {
      const { side } = lot;
      k.at(lot, i % 4 === 1 || i % 4 === 2 ? "detail" : "street");
      k.box(steel, 0.21, 11, 0.22, 0, 2.5, 0);
      k.box(steel, 1.83, 0.21, 0.28, -side * 0.86, 8, 0);
      k.light(gold, -side * 1.49, 7.78, 0, 0.64);
      if (i % 4 < 2) k.ad(extra[(i >> 2) % extra.length], 3.78, 0, 4.42, 0.18);
    }
    const r = random(track.seed ^ 7321);
    let radius = 0,
      minY = Infinity;
    for (const p of track.points) {
      radius = Math.max(radius, Math.hypot(p.x, p.z));
      minY = Math.min(minY, p.y);
    }
    k.at({ x: 0, y: minY - 16, z: 0, yaw: 0, scale: 1 }, "detail");
    for (let i = 0; i < 114; i++) {
      const a = i * 2.4,
        d = radius + 105 + r() * 76,
        x = Math.sin(a) * d,
        z = Math.cos(a) * d,
        h = 37 + r() ** 2 * 57;
      k.part(
        "skyline",
        0xffffff,
        13 + r() * 22,
        h,
        15 + r() * 14,
        x,
        h / 2,
        z,
        0,
        a,
      );
      if (i % 3 === 0) {
        k.part("skyline", 0xffffff, 8, 11, 8, x, h + 5, z);
        k.part("neon", 0xff493e, 1.35, 1.86, 1.35, x, h + 11, z);
      }
    }
    k.finish();
  }
  applyMood(s: MoodState) {
    this.kit.applyMood(s);
  }
  quality(g: Graphics) {
    this.kit.quality(g);
  }
}
