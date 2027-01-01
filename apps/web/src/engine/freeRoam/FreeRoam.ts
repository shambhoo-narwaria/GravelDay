import { nightlife } from "./nightlife";
import * as T from "three";
import { FIXED_DT, clamp, interpolate, vehicleSpec } from "@gravelday/shared";
import type { GameEngine } from "../GameEngine";
import { dispose, texture } from "../Renderer";
import { Traffic } from "./Traffic";
import { FreeRoamPhysics } from "./FreeRoamPhysics";
import { HeroLandmarkManager } from "./HeroLandmarkManager";
import { FreeRoamStreamer } from "./FreeRoamStreamer";
import { CityTileBuilder } from "./CityTileBuilder";
import {
  dist,
  nearest,
  inside,
  type Atlas,
  type XY,
  type Label,
} from "./mapData";

import { track, type Route } from "./Navigation";
import { RouteRibbon } from "./RouteRibbon";

const storage = "gd.roam.spots";
export function discoveries() {
  try {
    return new Set<string>(JSON.parse(localStorage.getItem(storage) || "[]"));
  } catch {
    return new Set<string>();
  }
}
export class FreeRoam {
  private hidden = new T.Group();
  readonly root = new T.Group();
  readonly physics: FreeRoamPhysics;
  readonly traffic?: Traffic;
  readonly streamer: FreeRoamStreamer;
  readonly city: CityTileBuilder;
  readonly heroes: HeroLandmarkManager;
  readonly found = discoveries();
  readonly beacon = new T.Mesh(
    new T.CylinderGeometry(2, 4, 330, 12, 1, true),
    new T.MeshBasicMaterial({
      color: 0xff52a8,
      blending: T.AdditiveBlending,
      transparent: true,
      opacity: 0.63,
      depthWrite: false,
      fog: false,
      side: T.DoubleSide,
    }),
  );
  private pending?: XY;
  private retried = false;
  private readonly perimeter: T.InstancedMesh;
  private readonly wall = new T.MeshBasicMaterial({
    color: 0x68e5ff,
    transparent: true,
    opacity: 0.55,
  });
  private sampleTime = 0;
  private lastWarning = 0;
  mapOpen = false;
  location = "Bengaluru";
  notice = "";
  messageUntil = 0;
  gps?: Label;
  route?: Route;
  progress = 0;
  wrongWay = false;
  offRoute = false;
  private rerouteAfter = 0;
  private ribbon = new RouteRibbon();
  get car() {
    return this.physics.car;
  }
  get loading() {
    return !!this.pending;
  }
  get spots() {
    return this.atlas.manifest.heroes.filter((h) => this.found.has(h.id))
      .length;
  }
  constructor(
    public game: GameEngine,
    public atlas: Atlas,
    at: XY,
    destination?: Label,
    route?: Route,
  ) {
    const { renderer: r, model, effects } = game;
    for (const obj of [...r.world.children]) {
      if (
        obj instanceof T.Light ||
        obj === r.sun.target ||
        obj === r.sky ||
        obj === model.root ||
        obj === effects.dust ||
        obj === effects.skids
      )
        continue;
      this.hidden.add(obj);
    }
    this.root.matrixAutoUpdate = false;
    this.root.name = "Free Roam";
    r.world.add(this.root);
    r.camera.far = 3200;
    r.camera.updateProjectionMatrix();
    const { manifest } = atlas,
      b = manifest.boundsM;
    this.city = new CityTileBuilder(
      this.root,
      manifest.heroes,
      manifest.tileSize,
    );
    if (atlas.streets) this.traffic = new Traffic(this.root, atlas.streets);
    this.physics = new FreeRoamPhysics(b);
    this.physics.spec = vehicleSpec(game.car, game.drive);
    this.streamer = new FreeRoamStreamer(manifest, this.city);
    this.heroes = new HeroLandmarkManager(this.root, manifest.heroes);
    const w = b.maxX - b.minX,
      d = b.maxZ - b.minZ,
      x = (b.minX + b.maxX) / 2,
      z = (b.minZ + b.maxZ) / 2;
    const ground = new T.Mesh(
      new T.PlaneGeometry(w + 2000, d + 2000),
      this.city.detail.pavement,
    );
    const uv = ground.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, (uv.getX(i) * (w + 2000)) / 4, (uv.getY(i) * (d + 2000)) / 4);
    ground.position.set(x, -0.015, z);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.root.add(ground, this.beacon, this.ribbon);
    this.beacon.visible = false;
    const mats: T.Matrix4[] = [];
    for (const side of [-1, 1]) {
      for (let u = b.minX; u < b.maxX; u += 7)
        mats.push(
          new T.Matrix4()
            .makeScale(5, 3.6, 0.2)
            .setPosition(u, 1.8, z + (side * d) / 2),
        );
      for (let v = b.minZ; v < b.maxZ; v += 7)
        mats.push(
          new T.Matrix4()
            .makeScale(0.2, 3.6, 5)
            .setPosition(x + (side * w) / 2, 1.8, v),
        );
    }
    const wall = new T.InstancedMesh(
      new T.BoxGeometry(),
      this.wall,
      mats.length,
    );
    mats.forEach((m, i) => wall.setMatrixAt(i, m));
    this.perimeter = wall;
    this.root.add(wall);
    this.travel(at, destination, route);
  }
  private say(msg: string) {
    this.notice = msg;
    this.messageUntil = performance.now() + 3200;
  }
  private snap(pos: XY) {
    let hit = this.streamer.nearestRoad(pos);
    // Start a short drive before a selected hub. Map pins and R use the
    // closest road point directly, and never teleport to a model's centre.
    const start = this.pending && this.route?.start;
    const h =
      !start &&
      this.pending &&
      this.atlas.manifest.heroes.find((h) => dist(h, pos) < 0.1);
    if (hit && h) {
      const ref = hit;
      let score = Infinity;
      for (const d of [55, 40, 72, 27])
        for (const dir of ref.road.oneway ? [1] : [1, -1]) {
          const target = {
            x: ref.x - dir * Math.sin(ref.yaw) * d,
            z: ref.z + dir * Math.cos(ref.yaw) * d,
          };
          const approach = this.streamer.nearestRoad(target);
          if (
            !approach ||
            approach.distance > 9 ||
            !inside(approach, this.physics.bounds, 12) ||
            dist(approach, h) > 112
          )
            continue;
          const to = Math.atan2(h.model.x - approach.x, approach.z - h.model.z);
          if (!approach.road.oneway && Math.cos(to - approach.yaw) < 0)
            approach.yaw += Math.PI;
          const front = Math.cos(to - approach.yaw);
          const cost =
            approach.distance +
            (1 - front) * 49 +
            Math.abs(d - 55) * 0.12 +
            (ref.road.name === approach.road.name ? 0 : 12);
          if (front > 0.44 && cost < score) {
            hit = approach;
            score = cost;
          }
        }
    }
    if (!hit) return false;
    const b = this.physics.bounds;
    const guide = this.route && track(this.route, hit, this.progress);
    if (
      !start &&
      guide &&
      guide.distance < 10 &&
      !hit.road.oneway &&
      Math.cos(guide.yaw - hit.yaw) < 0
    )
      hit.yaw += Math.PI;
    this.physics.reset({
      ...hit,
      yaw: start?.yaw ?? hit.yaw,
      x: clamp(start?.x ?? hit.x, b.minX + 2, b.maxX - 2),
      z: clamp(start?.z ?? hit.z, b.minZ + 2, b.maxZ - 2),
    });
    this.game.rig.last = -1;
    const fx = this.game.effects;
    fx.j = fx.k = fx.skids.count = fx.dust.count = 0;
    for (const cloud of fx.clouds) cloud.age = 1;
    this.game.input.clear();
    this.sampleTime = 0;
    this.notice = "";
    return true;
  }
  travel(at: XY, destination?: Label, route?: Route) {
    this.setGuide(destination, route);
    const start = this.route?.start ?? at;
    this.pending = { x: start.x, z: start.z };
    this.streamer.error = "";
    this.retried = false;
    this.game.paused = this.mapOpen = false;
    this.game.input.clear();
    this.game.update();
  }
  private setGuide(at?: Label, route?: Route) {
    this.gps = at;
    this.route = route;
    this.progress = 0;
    this.rerouteAfter = 0;
    this.wrongWay = this.offRoute = false;
    this.ribbon.setRoute(route);
    const end = route?.end ?? at;
    if (end) this.beacon.position.set(end.x, 165, end.z);
    this.beacon.visible = !!end;
  }
  pin(at?: Label, route?: Route) {
    this.setGuide(
      at,
      at ? (route ?? this.atlas.streets?.route(this.car, at)) : undefined,
    );
    this.mapOpen = false;
    this.game.input.clear();
    this.game.update();
  }
  showRoute(visible: boolean) {
    this.ribbon.visible = visible;
    this.beacon.visible = visible && !!this.gps;
  }
  action(key: string) {
    const g = this.game;
    if (key === "Escape") {
      if (this.mapOpen) this.mapOpen = false;
      else g.paused = !g.paused;
    } else if (key === "KeyM") {
      this.mapOpen = !this.mapOpen;
      g.paused = false;
    } else if (!this.mapOpen && !g.paused && !this.loading) {
      if (key === "KeyC") {
        g.cycleCamera();
        g.rig.last = -1;
        g.update();
        return;
      }
      if (key === "KeyR") {
        if (!this.snap(this.car)) this.travel(this.car);
        else this.say("Back on the road");
      } else return;
    } else return;
    g.input.clear();
    g.update();
  }
  private guide(now: number) {
    if (!this.gps) return;
    const { route, car, gps } = this;
    if (route) {
      const position = track(route, car, this.progress);
      this.offRoute = position.distance > 20;
      if (!this.offRoute) this.progress = position.meters;
      this.wrongWay = Math.cos(position.yaw - car.yaw) < -0.42;
      if (this.offRoute && now > this.rerouteAfter) {
        const replacement = this.atlas.streets?.route(car, gps);
        if (replacement && dist(car, replacement.start) < 16) {
          this.setGuide(gps, replacement);
          this.say("Route updated");
        }
        this.rerouteAfter = now + 1400;
      }
      this.ribbon.update(
        this.progress,
        this.game.settings.reducedMotion ? 0 : now * 0.003,
        car.speedMs,
      );
    }
    const end = route?.end ?? gps;
    if (
      dist(end, car) < (route ? Math.min(18, route.length * 0.35) : 22) &&
      (!route || route.length - this.progress < 32)
    ) {
      this.say("Arrived at " + gps.name);
      this.setGuide();
      this.game.audio.reward("gate");
    }
  }
  private locationUpdate(now: number) {
    const {
      car,
      atlas: { manifest, overview },
    } = this;
    let area = "",
      best = Infinity;
    for (const p of [...manifest.heroes, ...overview.labels]) {
      const d = dist(p, car);
      if (d < best) {
        area = p.name;
        best = d;
      }
    }
    const named = this.streamer.nearestRoad(car, true);
    const road = named && named.distance < 180 ? named.road.name : "";
    if (road === area)
      area =
        overview.labels.reduce(
          (best, label) =>
            !best || dist(label, car) < dist(best, car) ? label : best,
          undefined as Label | undefined,
        )?.name ?? "Bengaluru";
    this.location = [
      ...new Set([road, area || "Bengaluru"].filter(Boolean)),
    ].join(" · ");
    const nearby = nightlife.find((p) => dist(p, car) < 14);
    if (nearby) this.location = nearby.name + " · " + nearby.building;
    for (const h of manifest.heroes)
      if (
        dist(h, car) <=
          (h.id === "mg-road-metro" || h.id === "church-street" ? 78 : 120) &&
        !this.found.has(h.id)
      ) {
        this.found.add(h.id);
        try {
          localStorage.setItem(storage, JSON.stringify([...this.found]));
        } catch {}
        this.say(
          "Discovered " +
            h.name +
            "  •  " +
            this.spots +
            "/" +
            manifest.heroes.length,
        );
        this.game.audio.reward("gate");
      }
    if (this.physics.boundary && now > this.lastWarning) {
      this.say(
        "Leaving mapped North Bengaluru — turn back to stay on the road!",
      );
      this.lastWarning = now + 6000;
    }
    this.sampleTime = now + 360;
  }
  // Pull the chase camera forward before it passes through a nearby facade.
  private protectView() {
    const cam = this.game.renderer.camera,
      c = this.car;
    const test = { x: 0, z: 0 };
    const blocked = () => {
      if (this.heroes.blocks.contains(test)) return true;
      for (const tile of this.streamer.loaded.values())
        if (tile.blocks.contains(test)) return true;
      return false;
    };
    for (let step = 1; step <= 9; step++) {
      test.x = c.x + ((cam.position.x - c.x) * step) / 9;
      test.z = c.z + ((cam.position.z - c.z) * step) / 9;
      if (!blocked()) continue;
      const t = Math.max(0, (step - 1.5) / 9);
      cam.position.x = c.x + (cam.position.x - c.x) * t;
      cam.position.z = c.z + (cam.position.z - c.z) * t;
      cam.position.y += 1.6 * (1 - t);
      cam.lookAt(c.x + Math.sin(c.yaw) * 4, 0.85, c.z - Math.cos(c.yaw) * 4);
      break;
    }
  }
  frame(now: number, dt: number) {
    const g = this.game,
      c = this.car,
      q = g.settings.graphics,
      s = g.mood.sample(g.settings.mood, now);
    this.streamer.update(this.pending ?? c, q);
    if (this.pending && this.streamer.ready) {
      if (this.snap(this.pending)) {
        this.pending = undefined;
      } else if (!this.retried) {
        const at = this.pending;
        const alt = this.atlas.overview.roads
          .map((p) => nearest(p, at))
          .sort((a, b) => a.distance - b.distance)[0];
        this.pending = alt ?? this.atlas.manifest.heroes[0] ?? at;
        this.retried = true;
      } else {
        this.streamer.error =
          "No road here. Open the map to select another area.";
      }
    }
    const paused = g.paused || this.mapOpen || this.loading;
    if (paused) g.acc = 0;
    else {
      g.acc += dt;
      while (g.acc + 1e-10 >= FIXED_DT) {
        g.acc -= FIXED_DT;
        if (!this.streamer.canDrive(c)) {
          g.acc = 0;
          break;
        }
        this.physics.step(
          g.controls(),
          this.streamer.loaded,
          this.heroes.blocks,
          g.settings.mood === "Monsoon Dusk",
          this.traffic?.flow,
        );
        g.feedback(c, this.physics.cobbles);
        if (q !== "Potato") g.effects.update(c, 0.072);
      }
      if (now > this.sampleTime) this.locationUpdate(now);
      this.guide(now);
    }
    if (now > this.messageUntil) this.notice = "";
    if (!this.loading) {
      this.wall.opacity = 0.51 + Math.sin(now * 0.004) * 0.2;
      this.beacon.material.opacity = 0.58 + Math.sin(now * 0.004) * 0.15;
      const visual = interpolate(
        this.physics.previous,
        c,
        paused ? 1 : g.acc / FIXED_DT,
      );
      g.model.sync(visual, g.cam, g.settings.reducedMotion, false, true);
      g.model.root.position.y = 0.05;
      g.model.applyLights(g.headlights, s.lamps, q);
      g.rig.draw(
        visual,
        g.sim,
        g.cam,
        now * 0.001,
        g.settings.reducedMotion,
        dt,
        g.model.root.userData.driver,
      );
      if (g.cam <= 1) this.protectView();
      this.cull(q, s.density);
      g.renderer.applyMood(s, g.settings.reducedMotion, c.forwardSpeedKmh);
      (g.renderer.world.fog as T.FogExp2).density = Math.max(
        s.density,
        q === "High" || q === "Ultra" ? 0.0028 : 0.0046,
      );
      g.effects.tint(s.dust, s.wet, q, g.renderer.camera);
      this.city.applyMood(s, g.model.root.position, c.yaw, g.headlights, q);
      this.heroes.update(c, s, q);
      if (!paused) this.traffic?.update(c, c.yaw, dt, q, g.input.mobile);
      g.renderer.draw(g.model.root.position, this.city.lighting, true);
    }
    g.audio.update(paused ? undefined : c, this.physics.cobbles, g.cam === 3);
    if (now - g.uiLast >= 55) {
      g.uiLast = now;
      g.update();
    }
  }
  cull(quality: GameEngine["settings"]["graphics"], density: number) {
    const { x, z } = this.car;
    const b = this.atlas.manifest.boundsM;
    const far = this.streamer.cull(
      this.car,
      quality,
      density,
      this.game.renderer.camera,
    );
    // The boundary surrounds the entire city. Its bounding sphere otherwise
    // passes the frustum test even several kilometres inside the map.
    this.perimeter.visible =
      Math.min(x - b.minX, b.maxX - x, z - b.minZ, b.maxZ - z) < far + 60;
  }
  dispose() {
    const r = this.game.renderer;
    this.heroes.dispose();
    this.streamer.dispose();
    dispose(this.root);
    r.world.add(...this.hidden.children.slice());
    r.camera.far = 1800;
    r.camera.updateProjectionMatrix();
  }
}
