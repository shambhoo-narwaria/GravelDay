import { test, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { partition } from "../src/engine/car/Doors";
import { BufferAttribute, Group, PerspectiveCamera } from "three";
import { spawn } from "@gravelday/shared";
import {
  Heat,
  CityLife,
  bays,
  serviceAt,
  pedestrianCap,
} from "../src/engine/freeRoam/CityLife";
import { OnFootController } from "../src/engine/freeRoam/OnFootController";
import { deckAt } from "../src/engine/freeRoam/FreeRoamPhysics";
import { roadAt, type Atlas, type Road } from "../src/engine/freeRoam/mapData";
import { Streets, track } from "../src/engine/freeRoam/Navigation";
import { arrived } from "../src/engine/freeRoam/Navigation";
const bounds = { minX: -500, minZ: -500, maxX: 500, maxZ: 500 };
const atlas = { manifest: { heroes: [], boundsM: bounds } } as unknown as Atlas;
function walk() {
  const c = new OnFootController(new Group(), bounds, false);
  const car = spawn({ x: 0, z: 0, y: 0, h: 0, bank: 0, width: 10, curve: 0 });
  const tiles = new Map();
  const step = (n: number, moveY = 0, sprint = false) => {
    for (let i = 0; i < n; i++)
      c.step(0.01, { moveX: 0, moveY, sprint }, car, tiles, [], [], atlas);
  };
  c.exitCar(car, tiles);
  expect(c.phase).toBe("exiting");
  step(40);
  expect(c.door(0)).toBe(1);
  expect(c.door(1)).toBeGreaterThan(0.8);
  step(73);
  expect(c.door(0)).toBe(0);
  expect(c.phase).toBe("on_foot");
  return { c, step, car };
}
test("door timing, cancel with movement, camera blend and second exit", () => {
  const { c, step, car } = walk(),
    cam = new PerspectiveCamera();
  cam.position.x = 2;
  c.blendFrom(cam, 0.5);
  cam.position.x = 4;
  c.blendCamera(cam, 0.25);
  expect(cam.position.x).toBeCloseTo(3);
  c.enterCar();
  step(14);
  expect(c.phase).toBe("entering");
  step(1, 1);
  expect(c.phase).toBe("on_foot");
  step(22);
  c.enterCar();
  step(68);
  expect(c.door(0)).toBe(1);
  step(68);
  expect(c.door(1)).toBe(0);
  expect(c.phase).toBe("driving");
  expect(c.canExit(car)).toBe(true);
});
test("jump, delayed companion landing, fatigue, coffee and sharp turns", () => {
  const { c, step } = walk();
  c.jump();
  step(24);
  // The 0.56 s jump is sampled after 0.24 s under normal gravity.
  expect(c.boyActor.root.position.y).toBeCloseTo(0.5 * 9.81 * 0.24 * 0.32, 4);
  expect(c.girlActor.root.position.y).toBeCloseTo(0.5 * 9.81 * 0.09 * 0.47, 4);
  step(51);
  expect(c.girlActor.root.position.y).toBe(0);
  expect(c.boyActor.root.position.y).toBe(0);
  step(180, 1);
  expect(c.handHoldBlend).toBeGreaterThan(0.8);
  const before = c.handHoldBlend;
  c.girl.yaw += Math.PI;
  step(3, 1);
  expect(c.handHoldBlend).toBeLessThan(before);
  step(180, 1);
  expect(c.handHoldBlend).toBeGreaterThan(0.8);
  step(700, 1, true);
  expect(c.stamina).toBeCloseTo(0.5);
  step(100);
  expect(c.stamina).toBeCloseTo(0.7);
  c.coffeeBreak();
  expect(c.stamina).toBe(1);
  step(1, 1);
  expect(c.coffee).toBe(0);
});
test("heat defaults off, escalates and clears on escape or repair", () => {
  const heat = new Heat();
  heat.raise();
  expect(heat.stars).toBe(0);
  heat.enabled = true;
  for (let i = 1; i <= 3; i++) {
    heat.raise();
    expect(heat.stars).toBe(i);
    heat.tick(2, true);
  }
  heat.tick(17, false);
  expect(heat.stars).toBe(3);
  expect(heat.tick(1, false)).toBe(true);
  heat.raise();
  const reset = vi.fn();
  const fake = { heat, clear: () => heat.clear() };
  CityLife.prototype.repair.call(fake, reset);
  expect(reset).toHaveBeenCalledOnce();
  expect(heat.stars).toBe(0);
  for (const b of bays) {
    expect(serviceAt(b, 19)).toBe(b);
    expect(serviceAt(b, 20)).toBeUndefined();
  }
  expect(Object.values(pedestrianCap)).toEqual([0, 6, 12, 18, 18]);
});
test("Trumpet upper and lower roads remain distinct at the same XY", () => {
  const { roads } = JSON.parse(
    readFileSync("public/maps/bengaluru/tiles/t_13_-36.json", "utf8"),
  );
  const point = { x: 6649.434, z: -17815.574 };
  for (const y of [0, 7.4]) {
    const p = { ...point, y };
    expect(deckAt(roads, p, 0).y).toBeCloseTo(y);
    expect(roadAt(roads, p)?.y).toBeCloseTo(y);
  }
  const ramp: Road = {
    name: "approach",
    p: [0, 0, 0, -148],
    widthM: 8,
    highway: "trunk",
    oneway: 1,
    heights: [0, 7.4],
  };
  let y = 0;
  for (let i = 1; i <= 148; i++) y = deckAt([ramp], { x: 0, y, z: -i }, 0).y;
  expect(y).toBeCloseTo(7.4);
});
test("custom pin uses the matching level and clears within 15 metres", () => {
  const streets = new Streets(
    JSON.parse(readFileSync("public/maps/bengaluru/routes.json", "utf8")),
  );
  const dest = { x: 6649.434, z: -17815.574, y: 7.4, name: "Map pin" };
  const route = streets.route(bays[2], dest)!;
  expect(route.end.y).toBeCloseTo(7.4);
  const at = track(route, dest, route.length - 5);
  expect(arrived(route, dest, dest, at.meters)).toBe(true);
  expect(arrived(route, dest, { ...dest, y: 0 }, at.meters)).toBe(false);
  expect(arrived(route, dest, { ...dest, x: dest.x + 18 }, at.meters)).toBe(
    false,
  );
});
test("airport approach stays on the intended level through all tile boundaries", () => {
  const read = (path: string) =>
    JSON.parse(readFileSync("public/maps/bengaluru/" + path + ".json", "utf8"));
  const map = new Streets(read("routes")),
    h = read("manifest").heroes;
  const route = map.route(h[18], h[20])!;
  let y = 0,
    peak = 0,
    error = 0;
  const tiles = new Map<string, Road[]>();
  for (let i = 1; i < route.points.length; i++) {
    const a = route.points[i - 1],
      b = route.points[i],
      n = Math.ceil(b.meters - a.meters);
    for (let j = 1; j <= n; j++) {
      const f = j / n,
        x = a.x + (b.x - a.x) * f,
        z = a.z + (b.z - a.z) * f;
      const key = "tiles/t_" + Math.floor(x / 500) + "_" + Math.floor(z / 500);
      if (!tiles.has(key))
        tiles.set(
          key,
          read(key).roads.filter((r: Road) => r.heights),
        );
      y = deckAt(tiles.get(key)!, { x, z, y }, a.yaw).y;
      peak = Math.max(peak, y);
      error = Math.max(
        error,
        Math.abs(y - (a.y ?? 0) * (1 - f) - (b.y ?? 0) * f),
      );
    }
  }
  expect(peak).toBeGreaterThan(7);
  expect(error).toBeLessThan(0.22);
});

test("crowd assets retain both 52-bone skins within the mobile budget", () => {
  for (const role of ["boy", "girl"]) {
    const bytes = readFileSync(
      "public/models/characters/city-" + role + ".glb",
    );
    const doc = JSON.parse(
      bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)),
    );
    const prim = doc.meshes[0].primitives[0];
    expect(bytes.length).toBeLessThan(180000);
    expect(doc.skins[0].joints.length).toBe(52);
    expect(doc.accessors[prim.indices].count / 3).toBeLessThan(6100);
    for (const key of ["JOINTS_0", "WEIGHTS_0", "TEXCOORD_0"])
      expect(doc.accessors[prim.attributes[key]].count).toEqual(
        doc.accessors[prim.attributes.POSITION].count,
      );
  }
});
test("door masks retain every triangle exactly once on both coupe models", () => {
  for (const suffix of ["", "-mobile"]) {
    const dir = "public/models/cars/";
    const bytes = readFileSync(dir + "hero-car" + suffix + ".glb");
    const doc = JSON.parse(
      bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)),
    );
    const panels: Record<string, number[]> = JSON.parse(
      readFileSync(dir + "doors" + suffix + ".json", "utf8"),
    );
    for (const [name, ranges] of Object.entries(panels)) {
      const id = doc.nodes.find((n: { name: string }) => n.name === name).mesh;
      const total = doc.accessors[doc.meshes[id].primitives[0].indices].count;
      const index = new BufferAttribute(
        Uint32Array.from({ length: total }, (_, k) => k),
        1,
      );
      const [left, fixed, right] = partition(index, ranges);
      expect(Math.min(left.length, right.length)).toBeGreaterThan(0);
      expect(left.length + fixed.length + right.length).toBe(total);
      expect(new Set([...left, ...fixed, ...right]).size).toBe(total);
    }
  }
});
test("borrowing commits only when the couple reaches the parked car", () => {
  const { c, step } = walk();
  const approach = vi.fn(),
    board = vi.fn();
  c.onApproach = approach;
  c.onBoard = board;
  c.nearbyCar = {
    kind: "parked",
    driver: {} as import("../src/engine/freeRoam/TrafficFlow").Driver,
    x: -2,
    z: 0,
    yaw: 0,
    distance: 1,
    label: "Parked Car",
  };
  const parked = c.nearbyCar;
  c.enterCar();
  step(44);
  c.cancel();
  expect(c.phase).toBe("on_foot");
  expect(approach).not.toHaveBeenCalled();
  step(20);
  c.nearbyCar = parked;
  c.enterCar();
  step(50);
  expect(c.door(0)).toBe(0);
  expect(approach).not.toHaveBeenCalled();
  step(45);
  expect(approach).toHaveBeenCalledOnce();
  expect(c.door(0)).toBe(1);
  step(74);
  expect(board).toHaveBeenCalledOnce();
  expect(c.door(0)).toBe(0);
});

test("only a nearby resident on the same street answers a wave, with cooldown", () => {
  const a = { x: 1, z: 0, greetUntil: -1, wait: 0 },
    b = { ...a, x: 3 };
  const city = Object.assign(Object.create(CityLife.prototype), {
    walkers: [a, b],
    walkersVisible: 2,
    time: 10,
  }) as CityLife;
  expect(city.greet({ x: 0, z: 0, y: 6 })).toBe(false);
  expect(city.greet({ x: 0, z: 0 })).toBe(true);
  expect(a.greetUntil).toBeCloseTo(12.4);
  expect(b.wait).toBe(0);
  expect(city.neighbor({ x: 0, z: 0 })).toBe(b);
  expect(city.neighbor({ x: 10, z: 0 })).toBeUndefined();
});

test("police pursuit builds bust progress when boxed in at low speed and fires onBusted", () => {
  const heat = new Heat();
  heat.enabled = true;
  heat.raise();
  const busted = vi.fn();
  const cop = { v: { x: 4, z: 0, y: 0, yaw: 0, speed: 0 }, at: 0, next: 999 };
  const city = Object.assign(Object.create(CityLife.prototype), {
    heat,
    police: [cop],
    flow: { cars: [], special: [cop.v], roads: { route: () => undefined } },
    time: 0,
    siren: 0,
    bustProgress: 0,
    onBusted: busted,
    danger: { clear: () => {} },
    endConversation: () => {},
  }) as CityLife & {
    pursuit: (
      p: { x: number; z: number; y?: number },
      dt: number,
      tiles: Map<string, never>,
      speedMs?: number,
    ) => boolean;
  };
  const tiles = new Map<string, never>();
  // Moving fast prevents busting
  city.pursuit({ x: 0, z: 0, y: 0 }, 1.5, tiles, 12);
  expect(city.bustProgress).toBe(0);
  // Stopped within 11m of a patrol SUV builds bust progress and busts after 3.5s
  city.pursuit({ x: 0, z: 0, y: 0 }, 1.75, tiles, 0);
  expect(city.bustProgress).toBeCloseTo(0.5, 2);
  expect(busted).not.toHaveBeenCalled();
  city.pursuit({ x: 0, z: 0, y: 0 }, 1.8, tiles, 0);
  expect(busted).toHaveBeenCalledOnce();
  expect(heat.stars).toBe(0);
  expect(city.bustProgress).toBe(0);
});

test("GTA carjack pull-out ejects the seated driver stumbling and fleeing away from the door", () => {
  const city = Object.assign(Object.create(CityLife.prototype), {
    walkers: [],
    walkersVisible: 0,
    nextWalker: 1,
    time: 10,
  }) as CityLife & {
    walkers: {
      id: number;
      x: number;
      z: number;
      hitUntil: number;
      fleeUntil: number;
    }[];
  };
  city.ejectDriver({ x: 100, z: 200, yaw: 0, seed: 42, side: -1 });
  expect(city.walkers).toHaveLength(1);
  const npc = city.walkers[0];
  expect(npc.id).toBe(42);
  expect(npc.x).toBeLessThan(99);
  expect(npc.hitUntil).toBeGreaterThan(10.3);
  expect(npc.fleeUntil).toBeGreaterThan(15);

  const { c, step } = walk();
  const order: string[] = [];
  c.onPullOut = () => order.push("pull");
  c.onApproach = () => order.push("approach");
  c.onBoard = () => order.push("board");
  c.nearbyCar = {
    kind: "traffic",
    slot: "supercar",
    driver: {
      x: -2,
      z: 0,
      yaw: 0,
      speed: 0,
      brake: false,
    } as import("../src/engine/freeRoam/TrafficFlow").Driver,
    x: -2,
    z: 0,
    yaw: 0,
    distance: 1.5,
    label: "Street Supercar",
  };
  c.enterCar();
  step(180);
  expect(order).toEqual(["pull", "approach", "board"]);
});
test("each short strike lands once and jumping cancels the opportunity to strike", () => {
  const { c, step } = walk(),
    hit = vi.fn((_p: unknown, _yaw: number) => true);
  c.onStrike = hit;
  expect(c.startStrike(false)).toBe(true);
  expect(c.startStrike(true)).toBe(false);
  step(60);
  expect(hit).toHaveBeenCalledTimes(1);
  expect(hit.mock.calls[0][0]).toBe(c.boy);
  c.startStrike(true);
  step(60);
  expect(hit.mock.calls[1][0]).toBe(c.girl);
  c.jump();
  expect(c.startStrike(false)).toBe(false);
});
test("a resident out of reach or behind the pair is safe and a nearby one retreats", () => {
  const w = {
    x: 0,
    z: 1,
    id: 4,
    hitUntil: 0,
    a: { x: 0, z: -5 },
    b: { x: 0, z: 5 },
    fleeUntil: 0,
  };
  const city = Object.assign(Object.create(CityLife.prototype), {
    walkers: [w],
    walkersVisible: 1,
    time: 2,
    heat: new Heat(),
  }) as CityLife;
  const hit = () => city.strike({ x: 0, z: 0 }, 0, new Map());
  expect(hit()).toBeNull();
  w.z = -2.2;
  expect(hit()).toBeNull();
  w.z = -0.95;
  expect(hit()).toBeTruthy();
  expect(w.fleeUntil).toBeGreaterThan(3);
  expect(hit()).toBeNull();
});
