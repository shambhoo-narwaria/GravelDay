import { StoryRun, atmosphere } from "../story/StoryRun";
import { save } from "../story/SaveManager";
import { pointAt, weather } from "../story/StoryRoute";
import type { Mission } from "../story/MissionEngine";
import { CrashEffects } from "./CrashEffects";
import { feel } from "./TrafficDynamics";
import { CityLife, serviceAt } from "./CityLife";
import {
  CAFE_NARWARIA_SPOT,
  type NearbyVehicle,
  OnFootController,
} from "./OnFootController";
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
  pointIn,
  nearest,
  inside,
  type Atlas,
  type XY,
  type Label,
} from "./mapData";

import { arrived, track, type Route } from "./Navigation";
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
  onFoot?: OnFootController;
  life?: CityLife;
  personal?: XY & { yaw: number; car: number; paint: number };
  private resprayed = false;
  private hornUntil = 0;
  get service() {
    return this.life && !this.onFoot?.active
      ? serviceAt(this.car, this.car.speedKmh)
      : undefined;
  }
  respray() {
    if (!this.service || !this.life) return;
    this.life.repair(() => this.crashes.reset());
    this.game.effects.burst(this.car.x, this.car.z, 0.55, this.car.y);
    this.resprayed = true;
    this.game.equip(this.game.car, (this.game.paint + 1) % 12);
    this.game.audio.spray();
    this.say("SN Customs · Repaired & resprayed");
  }
  horn() {
    if (!this.life || this.onFoot?.active || performance.now() < this.hornUntil)
      return;
    this.hornUntil = performance.now() + 420;
    this.game.audio.horn();
    this.life.horn(this.car);
  }
  callCar() {
    if (!this.life) return;
    const p = { ...this.playerPos };
    if (this.personal) {
      this.game.equip(this.personal.car, this.personal.paint);
      this.personal = undefined;
      this.physics.configure(this.game.car, this.game.drive);
    }
    this.onFoot?.reset();
    this.snap(p);
    this.game.input.clear();
    this.say("Your car is here");
  }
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
    if (this.personal || this.resprayed || !this.original || !materials) return;
    for (const m of materials)
      if (m.userData.bodyPaint && !this.finishPaint.has(m)) {
        this.finishPaint.set(m, [m.color.clone(), m.roughness, m.clearcoat]);
        m.color.setHex(save.data.story.storyCompleted ? 0x243448 : 0x292a30);
        m.clearcoat = 0.14;
        m.roughness = 0.65;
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
  get playerPos(): XY {
    return this.onFoot?.active ? this.onFoot.boy : this.car;
  }
  get playerYaw(): number {
    return this.onFoot?.active ? this.onFoot.boy.yaw : this.car.yaw;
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
      !campaign,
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
        if (s.power > 0.27) this.life?.heat.raise();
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
          game.effects.burst(s.x, s.z, s.power, c.y);
        }
        if (s.power < 0.08 && s.slide > 3) tap(8);
        this.events.dispatchEvent(
          new CustomEvent(s.power < 0.08 ? "scrape" : "impact", { detail: s }),
        );
      };
      flow.onPass = (strength, side, kind, combo) => {
        if (this.car.speedKmh > 140) this.life?.heat.raise();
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
    else {
      this.onFoot = new OnFootController(this.root, b);
      this.life = new CityLife(this.root, this.traffic?.flow);
      const foot = this.onFoot;
      foot.avoid = this.life.avoid;
      foot.onChirp = () => game.audio.horn(true);
      foot.onApproach = (v) => this.borrow(v);
      foot.onBoard = (v) => this.board(v);
      foot.onLand = () => {
        game.audio.footstep(true);
        if (!game.settings.reducedMotion)
          game.effects.burst(foot.boy.x, foot.boy.z, 0.11, foot.ground);
      };
      foot.onFootstep = (sprinting) => {
        const road = this.streamer.nearestRoad(foot.boy);
        let surface =
          road && road.distance < road.road.widthM / 2 ? "asphalt" : "stone";
        if (surface === "stone")
          for (const { data } of this.streamer.loaded.values())
            if (data.parks.some((p) => pointIn(p, foot.boy.x, foot.boy.z))) {
              surface = "grass";
              break;
            }
        game.audio.footstep(
          sprinting,
          game.settings.mood === "Monsoon Dusk" ? "wet" : surface,
        );
      };
      this.onFoot.onDoor = (entering) => game.audio.doorThud(entering);
      this.onFoot.onTrafficBump = () => {
        game.audio.beep(420, 0.2, 0.16, false, 0, "triangle");
        game.audio.beep(520, 0.2, 0.14, false, 0, "triangle");
      };
    }
  }
  toggleOnFoot() {
    if (this.story || !this.onFoot || this.loading || this.mapOpen) return;
    const g = this.game,
      c = this.car;
    if (!this.onFoot.active) {
      if (!this.onFoot.canExit(c)) {
        this.say("Slow down to step out of the car");
        return;
      }
      c.vx = c.vz = c.speedMs = c.speedKmh = c.forwardSpeedKmh = c.yawRate = 0;
      c.gas = 0;
      c.handbrake = 1;
      c.braking = false;
      this.physics.previous = {
        ...this.physics.previous,
        x: c.x,
        z: c.z,
        yaw: c.yaw,
      };
      if (this.onFoot.exitCar(c, this.streamer.loaded)) {
        this.onFoot.blendFrom(g.renderer.camera, 0.65);
        g.audio.ignition(false);
        g.input.clear();
        g.update();
      }
      return;
    }

    if (this.onFoot.phase === "entering") {
      this.onFoot.cancel();
      return;
    }
    const entered = this.onFoot.enterCar(this.streamer.loaded);
    if (!entered) {
      this.say("Walk closer to your car or a parked car to drive");
      return;
    }
  }
  private borrow(entered: NearbyVehicle) {
    const g = this.game;
    if (entered.kind === "parked") {
      this.personal ??= {
        x: this.car.x,
        z: this.car.z,
        y: this.car.y,
        yaw: this.car.yaw,
        car: g.car,
        paint: g.paint,
      };
      entered.driver.detach?.();
      entered.driver.detach = undefined;
      this.original ??= [g.car, g.paint];
      const seed = Math.abs(Math.round(entered.x * 7 + entered.z * 13));
      const carId = entered.driver.kind === "auto" ? 0 : (seed % 5) + 1;
      const paintId = seed % 12;
      g.equip(carId, paintId);
      this.physics.configure(carId, g.drive);
      this.physics.reset({ x: entered.x, z: entered.z, yaw: entered.yaw });
      this.crashes.reset();
    }
  }
  private board(entered: NearbyVehicle) {
    const g = this.game;
    this.onFoot?.blendFrom(g.renderer.camera, 0.54);
    g.audio.ignition(true);
    if (entered.kind === "parked") {
      this.say(`Driving ${entered.label} · Press F to exit`);
    } else {
      this.say("Back in the driver's seat");
    }
    g.rig.last = -1;
    g.input.clear();
    g.update();
  }
  interactVenue() {
    if (!this.onFoot?.active || !this.onFoot.nearbyVenue) return;
    const venue = this.onFoot.nearbyVenue;
    if (this.onFoot.phase !== "on_foot") return;
    this.game.audio.reward("gate");
    if (venue.isCafeNarwaria) {
      this.onFoot.coffeeBreak();
      this.game.audio.beep(1800, 0.18, 0.09);
      if (dist(this.car, venue) < 22) this.crashes.reset();
      this.say("Filter coffee at Cafe Narwaria · Stamina restored");
    } else {
      this.onFoot.celebrateAtVenue();
      this.say(`Exploring ${venue.name} together`);
    }
    this.game.update();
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
    if (hit && h && (h.id === "kia-terminal" || h.id === "sadahalli-toll")) {
      // The endpoint shares a node with the exit lane. Face the terminal
      // along the incoming one-way street rather than the crossing street.
      const entry = this.atlas.manifest.heroes.find(
        (a) => a.id === (h.id === "sadahalli-toll" ? "kia-road" : "trumpet"),
      );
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
      y: start?.y ?? hit.y,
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
    this.onFoot?.reset();
    this.life?.clear();
    this.setGuide(destination, route);
    const start = this.route?.start ?? at;
    this.pending = { x: start.x, y: start.y, z: start.z };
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
      at ? (route ?? this.atlas.streets?.route(this.playerPos, at)) : undefined,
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
      if (key === "Space" && this.onFoot?.active) {
        this.onFoot.jump();
        return;
      }
      if (key === "KeyH" && this.life) {
        this.horn();
        return;
      }
      if (key === "KeyE" && this.service) {
        this.respray();
        return;
      }
      if (key === "KeyF" && !this.story) {
        this.toggleOnFoot();
        return;
      }
      if (
        key === "KeyE" &&
        !this.story &&
        this.onFoot?.active &&
        this.onFoot.nearbyVenue
      ) {
        this.interactVenue();
        return;
      }
      if (key === "KeyC") {
        if (this.onFoot?.active) {
          this.onFoot.camYaw = this.onFoot.boy.yaw;
          this.onFoot.camPitch = 0.2;
          return;
        }
        g.cycleCamera();
        g.rig.last = -1;
        g.update();
        return;
      }
      if (key === "KeyR") {
        if (this.onFoot?.active) {
          this.onFoot.reset();
          g.rig.last = -1;
        }
        if (!this.snap(this.car)) this.travel(this.car);
        else this.say("Back on the road");
      } else return;
    } else return;
    g.input.clear();
    g.update();
  }
  private guide(now: number) {
    if (!this.gps) return;
    const { route, gps } = this;
    const car = this.playerPos;
    if (route) {
      const position = track(route, car, this.progress);
      this.offRoute = position.distance > 20;
      if (!this.offRoute) this.progress = position.meters;
      this.wrongWay = Math.cos(position.yaw - this.playerYaw) < -0.42;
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
        this.onFoot?.active ? this.onFoot.boy.speed : this.car.speedMs,
      );
    }
    if (this.story) return;
    if (arrived(route, gps, car, this.progress)) {
      this.say("Arrived at " + gps.name);
      this.setGuide();
      this.game.audio.reward("gate");
    }
  }
  private locationUpdate(now: number) {
    const pos = this.playerPos;
    const {
      atlas: { manifest, overview },
    } = this;
    let area = "",
      best = Infinity;
    for (const p of [...manifest.heroes, ...overview.labels]) {
      const d = dist(p, pos);
      if (d < best) {
        area = p.name;
        best = d;
      }
    }
    const named = this.streamer.nearestRoad(pos, true);
    const road = named && named.distance < 180 ? named.road.name : "";
    if (road === area)
      area =
        overview.labels.reduce(
          (best, label) =>
            !best || dist(label, pos) < dist(best, pos) ? label : best,
          undefined as Label | undefined,
        )?.name ?? "Bengaluru";
    this.location = [
      ...new Set([road, area || "Bengaluru"].filter(Boolean)),
    ].join(" · ");
    const nearby = nightlife.find((p) => dist(p, pos) < 14);
    if (nearby) this.location = nearby.name + " · " + nearby.building;
    for (const h of manifest.heroes)
      if (
        dist(h, pos) <=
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
      if (Math.abs(this.game.rig.lookYaw) > 0.08) {
        cam.lookAt(c.x, c.y + 0.95, c.z);
      } else {
        cam.lookAt(
          c.x + Math.sin(c.yaw) * 4,
          c.y + 0.85,
          c.z - Math.cos(c.yaw) * 4,
        );
      }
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
    this.streamer.update(this.pending ?? this.playerPos, q);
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
        this.traffic?.flow.prepare(
          c,
          this.streamer.loaded,
          FIXED_DT,
          this.playerPos,
        );
        const draft = (this.traffic?.flow.draft ?? 0) > 0.28;
        if (draft !== this.drafting) {
          this.drafting = draft;
          this.events.dispatchEvent(
            new CustomEvent("slipstream", { detail: draft }),
          );
        }
        this.traffic?.step(
          this.playerPos,
          this.playerYaw,
          FIXED_DT,
          q,
          g.input.mobile,
          rain && this.physics.spec.monsoon,
        );
        if (this.onFoot?.active) {
          const keys = g.input.keys;
          const k = (...names: string[]) =>
            names.some((n) => keys.has(n)) ? 1 : 0;
          const look =
            (k("KeyE") && !this.onFoot.nearbyVenue ? 1 : 0) - k("KeyQ");
          this.onFoot.step(
            FIXED_DT,
            {
              moveX: k("KeyD", "ArrowRight") - k("KeyA", "ArrowLeft"),
              moveY: k("KeyW", "ArrowUp") - k("KeyS", "ArrowDown"),
              sprint: keys.has("ShiftLeft") || keys.has("ShiftRight"),
              lookX: look * 2.1 * FIXED_DT,
            },
            c,
            this.streamer.loaded,
            this.traffic?.flow.cars ?? [],
            this.traffic?.flow.parked ?? [],
            this.atlas,
          );
          if (q !== "Potato") g.effects.update(c, 0.072);
        } else {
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
      const walking = !!this.onFoot?.active;
      const foot = this.onFoot,
        rig = g.model.root.userData;
      const driver = foot?.seated(0) ?? true,
        passenger = foot?.seated(1) ?? true;
      g.model.sync(
        visual,
        walking ? 0 : g.cam,
        g.settings.reducedMotion,
        false,
        driver || passenger,
      );
      if (walking) rig.occupants?.seats(driver, passenger);
      rig.doors?.(foot?.door(0) ?? 0, foot?.door(1) ?? 0);
      g.model.root.position.y = visual.y + 0.05;
      this.matte();
      this.crashes.draw(g.model.root, paused ? 0 : dt);
      g.rig.draft = walking ? 0 : (this.traffic?.flow.draft ?? 0);
      if (g.audio.car) g.audio.car.draft = g.rig.draft;
      if (!walking && this.onFoot)
        this.onFoot.flash = Math.max(0, this.onFoot.flash - dt);
      g.model.applyLights(
        (this.onFoot?.flash ?? 0) > 0.12 ? 1 : walking ? 0 : g.headlights,
        s.lamps,
        q,
      );
      if (walking) {
        this.onFoot!.positionCamera(
          g.renderer.camera,
          this.streamer.loaded,
          dt,
        );
      } else {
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
      }
      this.onFoot?.blendCamera(g.renderer.camera, paused ? 0 : dt);
      if (this.life && !paused) {
        if (
          this.life.update(
            this.playerPos,
            dt,
            q,
            this.streamer.loaded,
            g.renderer.camera,
            walking && this.onFoot!.boy.speed > 3,
            s.neon > 0.86,
          )
        )
          this.say("Escaped City Heat!");
      }
      this.cull(q, s.density);
      g.renderer.applyMood(
        s,
        g.settings.reducedMotion,
        walking ? 0 : c.forwardSpeedKmh,
      );
      (g.renderer.world.fog as T.FogExp2).density = Math.max(
        s.density,
        q === "High" || q === "Ultra" ? 0.0028 : 0.0046,
      );
      g.effects.tint(s.dust, s.wet, q, g.renderer.camera);
      const focusPos = walking
        ? this.onFoot!.boyActor.root.position
        : g.model.root.position;
      this.city.applyMood(s, focusPos, this.playerYaw, g.headlights, q);
      this.heroes.update(this.playerPos, s, q);
      if (!paused) this.traffic?.update(this.playerPos, dt, q, g.input.mobile);
      g.renderer.draw(focusPos, this.city.lighting, true);
    }
    if (this.life)
      g.audio.street(
        paused,
        !!this.onFoot?.active,
        dist(this.car, this.playerPos),
        g.cam === 3,
        g.settings.mood,
        dist(this.playerPos, CAFE_NARWARIA_SPOT),
        this.life.siren,
      );
    g.audio.update(
      paused || g.paused || this.onFoot?.active ? undefined : c,
      this.physics.cobbles,
      g.cam === 3,
    );
    if (now - g.uiLast >= 55) {
      g.uiLast = now;
      g.update();
    }
  }
  cull(quality: GameEngine["settings"]["graphics"], density: number) {
    const { x, z } = this.playerPos;
    const b = this.atlas.manifest.boundsM;
    const far = this.streamer.cull(
      this.playerPos,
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
    this.life?.dispose();
    this.game.audio.leaveStreet();
    this.game.model.root.userData.doors?.(0, 0);
    this.onFoot?.dispose();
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
