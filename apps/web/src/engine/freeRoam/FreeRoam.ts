import { StoryRun, atmosphere } from "../story/StoryRun";
import { save } from "../story/SaveManager";
import { pointAt, weather } from "../story/StoryRoute";
import type { Mission } from "../story/MissionEngine";
import { CrashEffects } from "./CrashEffects";
import { feel } from "./TrafficDynamics";
import { pulse } from "../DrivePulses";
import { nightlife } from "./nightlife";
import * as T from "three";
import { FIXED_DT, clamp, interpolate } from "@gravelday/shared";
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
  story?: StoryRun;
  sunrise = false;
  private golden = atmosphere(10);
  get sky() {
    return this.story?.sky ?? (this.sunrise ? this.golden : undefined);
  }
  private original?: [number, number];
  private finishPaint = new Map<
    T.MeshPhysicalMaterial,
    [T.Color, number, number]
  >();
  private matte() {
    const materials = this.game.model.root.userData.reflect as
      | Set<T.MeshPhysicalMaterial>
      | undefined;
    if (!this.original || !materials) return;
    const snEdition =
      save.data.story.storyCompleted &&
      (!this.story || save.data.garage.equippedCarId === "custom_matte_coupe");
    for (const m of materials)
      if (m.userData.bodyPaint && !this.finishPaint.has(m)) {
        this.finishPaint.set(m, [m.color.clone(), m.roughness, m.clearcoat]);
        m.color.setHex(snEdition ? 0x182538 : 0x292a30);
        m.clearcoat = snEdition ? 0.28 : 0.14;
        m.roughness = snEdition ? 0.48 : 0.65;
      }
  }
  private hidden = new T.Group();
  readonly root = new T.Group();
  readonly physics: FreeRoamPhysics;
  readonly traffic?: Traffic;
  private crashes: CrashEffects;
  private freeze = 0;
  private drafting = false;
  passFlash = 0;
  private wedged = 0;
  readonly events = new EventTarget();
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
    campaign?: { mission: Mission; retry: () => void },
  ) {
    const useMatteCoupe =
      Boolean(campaign) ||
      (save.data.story.storyCompleted &&
        save.data.garage.equippedCarId === "custom_matte_coupe");
    if (useMatteCoupe) {
      this.original = [game.car, game.paint];
      game.equip(0, 4);
    }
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
    if (campaign) this.physics.storyGrip = weather[campaign.mission.id - 1][1];
    this.physics.configure(game.car, game.drive);
    this.crashes = new CrashEffects(this.root, game.input.mobile);
    const tap = (ms: number) => {
      if (game.settings.haptics)
        pulse(ms, game.settings.pulseStrength * feel.haptic, game.input.mobile);
    };
    this.physics.onSurface = (surface, speed) => {
      if (surface === "curb" && speed > 3) game.audio.car?.bump(speed);
      this.events.dispatchEvent(
        new CustomEvent("surface", { detail: surface }),
      );
    };
    if (this.traffic) {
      const flow = this.traffic.flow;
      flow.onImpact = (s) => {
        this.story?.ai.hit(s);
        this.story?.hit(s.power);
        const c = this.car,
          rig = game.rig;
        this.crashes.strike(
          s,
          c,
          game.settings.reducedMotion,
          game.settings.graphics,
        );
        const side = -s.nx * Math.cos(c.yaw) - s.nz * Math.sin(c.yaw);
        game.audio.car?.collision(
          s.power,
          s.slide,
          s.kind,
          side,
          s.power > feel.glass,
        );
        rig.impactX = s.nx * feel.trauma;
        rig.impactZ = s.nz * feel.trauma;
        if (s.power > feel.heavy && !game.settings.reducedMotion) {
          this.freeze = feel.hitstop;
          game.effects.burst(s.x, s.z, s.power);
        }
        if (s.power < 0.08 && s.slide > 3) tap(8);
        this.events.dispatchEvent(
          new CustomEvent(s.power < 0.08 ? "scrape" : "impact", { detail: s }),
        );
      };
      flow.onPass = (strength, side, kind, combo) => {
        if (this.story) {
          this.story.misses++;
          if (combo >= 2) this.story.dynamic("near_miss_streak");
        }
        game.audio.car?.pass(strength, side, kind === "bus");
        if (!game.settings.reducedMotion)
          this.passFlash = game.rig.rush = strength;
        tap(8);
        this.events.dispatchEvent(
          new CustomEvent("nearMiss", {
            detail: { strength, side, kind, combo },
          }),
        );
      };
    }
    this.streamer = new FreeRoamStreamer(
      manifest,
      this.city,
      game.input.mobile,
    );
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
    // Four long sides replace thousands of off-screen perimeter instances.
    const wall = new T.InstancedMesh(new T.BoxGeometry(), this.wall, 4);
    const matrix = new T.Matrix4();
    for (let i = 0; i < 2; i++) {
      wall.setMatrixAt(
        i,
        matrix.makeScale(w, 3.6, 0.2).setPosition(x, 1.8, i ? b.maxZ : b.minZ),
      );
      wall.setMatrixAt(
        i + 2,
        matrix.makeScale(0.2, 3.6, d).setPosition(i ? b.maxX : b.minX, 1.8, z),
      );
    }
    this.perimeter = wall;
    this.root.add(wall);
    this.travel(at, destination, route);
    if (campaign)
      this.story = new StoryRun(campaign.mission, this, campaign.retry);
  }
  private say(msg: string) {
    this.notice = msg;
    this.messageUntil = performance.now() + 3200;
  }
  private snap(pos: XY) {
    let hit = this.streamer.nearestRoad(pos);
    // Start a short drive before a selected hub. Map pins and R use the
    // closest road point directly, and never teleport to a model's centre.
    const start =
      this.pending &&
      (this.story?.m.id === 3 ? pointAt(this.route!, 35) : this.route?.start);
    const h =
      !start &&
      this.pending &&
      this.atlas.manifest.heroes.find((h) => dist(h, pos) < 0.1);
    if (hit && h && h.id === "kia-terminal") {
      // The endpoint shares a node with the exit lane. Face the terminal
      // along the incoming one-way street rather than the crossing street.
      const entry = this.atlas.manifest.heroes.find((a) => a.id === "trumpet");
      const approach = entry && this.atlas.streets?.route(entry, h);
      if (approach) {
        const lane = pointAt(approach, approach.length - 45);
        const road = this.streamer.nearestRoad(lane);
        if (road && road.distance < 1) hit = { ...road, yaw: lane.yaw };
      }
    }
    if (hit && h && !/^(kia-|sadahalli-toll|trumpet)/.test(h.id)) {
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
    this.crashes.reset();
    this.wedged = this.freeze = this.passFlash = 0;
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
    if (this.story) {
      if (this.story.done || key === "KeyM") return;
      if (key === "KeyR") {
        this.story.retryDrive();
        return;
      }
      if (key === "Escape" && this.story.countdown <= 0) {
        this.story.phase = g.paused ? "ACTIVE" : "PAUSED";
        if (this.story.phase === "PAUSED") g.audio.stopRadio?.();
      }
    }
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
      if (!this.story && this.offRoute && now > this.rerouteAfter) {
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
    if (this.story) return;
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
      s = this.sky ?? g.mood.sample(g.settings.mood, now);
    if (this.story && s.wet >= 0.85)
      s.ambient =
        1.12 +
        (g.settings.reducedMotion
          ? 0
          : Math.max(0, 1 - (this.story.elapsed % 17) * 5) * 0.58);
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
    let frameImpact = 0;
    if (paused) g.acc = 0;
    else {
      this.passFlash = Math.max(0, this.passFlash - dt * 3);
      const held = Math.min(this.freeze, dt);
      this.freeze -= held;
      g.acc += dt - held;
      while (g.acc + 1e-10 >= FIXED_DT) {
        g.acc -= FIXED_DT;
        if (!this.streamer.canDrive(c)) {
          g.acc = 0;
          break;
        }
        if (this.story?.phase === "COUNTDOWN") {
          this.story.step(FIXED_DT);
          continue;
        }
        if (this.story?.phase === "PAUSED") this.story.phase = "ACTIVE";
        const rain = this.sky ? s.wet > 0 : g.settings.mood === "Monsoon Dusk";
        this.traffic?.flow.prepare(c, this.streamer.loaded, FIXED_DT);
        const draft = (this.traffic?.flow.draft ?? 0) > 0.28;
        if (draft !== this.drafting) {
          this.drafting = draft;
          this.events.dispatchEvent(
            new CustomEvent("slipstream", { detail: draft }),
          );
        }
        this.traffic?.step(
          c,
          c.yaw,
          FIXED_DT,
          q,
          g.input.mobile,
          rain && this.physics.spec.monsoon,
        );
        this.physics.step(
          g.controls(),
          this.streamer.loaded,
          this.heroes.blocks,
          rain,
          this.traffic?.flow,
        );
        frameImpact = Math.max(frameImpact, c.impactIntensity);
        g.feedback(c, this.physics.cobbles);
        this.story?.step(FIXED_DT);
        if (this.story?.done) break;
        if (q !== "Potato") g.effects.update(c, 0.072);
        this.wedged =
          c.gas > 0.65 && !c.braking && c.speedMs < 0.45 && c.scrape > 0
            ? this.wedged + FIXED_DT
            : 0;
        if (this.wedged > 2.4) {
          this.snap(c);
          this.wedged = 0;
          break;
        }
        if (this.freeze > 0) {
          // Consume the rest of this frame before holding the next one.
          const delay = Math.min(this.freeze, g.acc);
          this.freeze -= delay;
          g.acc -= delay;
          if (this.freeze > 0) break;
        }
      }
      if (!this.story && now > this.sampleTime) this.locationUpdate(now);
      this.guide(now);
    }
    if (now > this.messageUntil) this.notice = "";
    if (!this.loading) {
      this.wall.opacity = 0.51 + Math.sin(now * 0.004) * 0.2;
      this.beacon.material.opacity = 0.58 + Math.sin(now * 0.004) * 0.15;
      const visual = interpolate(
        this.physics.previous,
        c,
        paused || g.paused ? 1 : Math.min(1, g.acc / FIXED_DT),
      );
      // Several fixed ticks can pass before a mobile frame is presented.
      visual.impactIntensity = frameImpact;
      g.model.sync(visual, g.cam, g.settings.reducedMotion, false, true);
      g.model.root.position.y = 0.05;
      this.matte();
      this.crashes.draw(g.model.root, paused ? 0 : dt);
      g.rig.draft = this.traffic?.flow.draft ?? 0;
      if (g.audio.car) g.audio.car.draft = g.rig.draft;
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
      if (!paused) this.traffic?.update(c, dt, q, g.input.mobile);
      g.renderer.draw(g.model.root.position, this.city.lighting, true);
    }
    g.audio.update(
      paused || g.paused ? undefined : c,
      this.physics.cobbles,
      g.cam === 3,
    );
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
    this.story?.dispose();
    this.crashes.dispose();
    if (this.traffic) {
      const flow = this.traffic.flow;
      flow.special.length = 0;
      flow.profile = flow.onPass = flow.onImpact = undefined;
    }
    for (const [m, [color, rough, coat]] of this.finishPaint) {
      m.color.copy(color);
      m.roughness = rough;
      m.clearcoat = coat;
    }
    if (this.original) this.game.equip(...this.original);
    const rig = this.game.rig;
    rig.draft = rig.rush = rig.impactX = rig.impactZ = 0;
    if (this.game.audio.car) this.game.audio.car.draft = 0;
    this.heroes.dispose();
    this.streamer.dispose();
    dispose(this.root);
    r.world.add(...this.hidden.children.slice());
    r.camera.far = 1800;
    r.camera.updateProjectionMatrix();
  }
}
