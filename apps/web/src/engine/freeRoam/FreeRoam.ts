import { driverReaction } from "./VehicleHijack";
import { Suspension } from "./GroundedPhysics";
import { DRIVEWAY } from "./Safehouse";
import { HOME, setHomeInteriorVisible, updateHomeDoors } from "./SharedHome";
import { voiceFor } from "../audio/EngineVoices";
import { cabinView } from "./FleetCabin";
import { fleet } from "./FleetProfile";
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
  type ParkedWorldVehicle,
  OnFootController,
} from "./OnFootController";
import { pulse } from "../DrivePulses";
import { nightlife } from "./nightlife";
import * as T from "three";
import { FIXED_DT, clamp, interpolate, paints } from "@gravelday/shared";
import type { GameEngine } from "../GameEngine";
import { buildCar } from "../CarBuilder";
import { parkedHeroModel, type Wheels } from "../car/HeroCarBuilder";
import { syncVehicleWheels } from "../car/wheelSync";
import { isFourWheelSlot, wheelSteerLimitForSlot } from "./WheelRigSplitter";
import { dispose, texture } from "../Renderer";
import {
  Traffic,
  TRAFFIC_VEHICLE_SPECS,
  createBorrowedVehicleMesh,
  createBorrowedVehicleMeshSync,
  trafficPaintTint,
  type TrafficGlbSlot,
} from "./Traffic";
import {
  VEHICLE_CONFIGS,
  vehicleMaterialPool,
  vehicleModelRegistry,
} from "./registry";
import { driverSeedOf } from "./TrafficDrivers";
import type { Driver, Kind } from "./TrafficFlow";
import {
  BORROWED_CABINS,
  HERO_CABIN,
  STOCK_CABIN,
  type CabinOccupants,
} from "../car/CabinOccupants";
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
  personal?: XY & { yaw: number; car: number; paint: number; driver?: Driver };
  borrowedSlot?: TrafficGlbSlot;
  private borrowedPaint = 0;
  private borrowedVariantId?: string;
  private parkedPersonal?: { group: T.Group; release: () => void };
  private personalBuildId = 0;
  private abandoned: {
    id: number;
    slot: TrafficGlbSlot;
    paint: number;
    variantId?: string;
    x: number;
    y: number;
    z: number;
    yaw: number;
    driver: Driver;
    group?: T.Group;
    release?: () => void;
  }[] = [];
  get abandonedSpots(): readonly XY[] {
    return this.abandoned;
  }
  private abandonedSeq = 0;
  private disposed = false;
  private borrowedShell?: T.Group;
  private borrowedHost?: T.Object3D;

  private hiddenCarParts: T.Object3D[] = [];
  private resprayed = false;
  private hornUntil = 0;
  private shellVersion = 0;
  private cockpit?: ReturnType<typeof cabinView>;
  private eye = new T.Object3D();
  private releaseShell(shell: T.Group) {
    const releaseHero = shell.userData.releaseHero as (() => void) | undefined;
    if (releaseHero) {
      releaseHero();
      shell.userData.releaseHero = undefined;
    }
    shell.removeFromParent();
    shell.traverse((o) => {
      if (!(o instanceof T.Mesh)) return;
      if (o.userData.sharedHeroGeometry) return;
      if (o instanceof T.InstancedMesh) o.dispose();
      if (!o.userData.sharedFleetGeometry) o.geometry.dispose();
      if (o.userData.sharedPoolMaterial) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!o.userData.sharedFleetGeometry) m.map?.dispose();
        m.dispose();
      }
    });
  }
  private clearBorrowedShell(restoreHero = true) {
    this.shellVersion++;
    this.cockpit = undefined;
    this.eye.removeFromParent();
    this.game.audio.car?.setVoice("hero");
    this.game.pulses.reset();
    if (this.traffic) this.traffic.flow.playerShape = undefined;
    if (this.onFoot) this.onFoot.slot = undefined;
    if (this.borrowedHost) {
      this.borrowedHost.rotation.z = 0;
      this.borrowedHost = undefined;
    }

    if (this.borrowedShell) {
      this.releaseShell(this.borrowedShell);
      this.borrowedShell = undefined;
    }
    this.borrowedSlot = undefined;
    this.borrowedVariantId = undefined;
    if (restoreHero) {
      for (const part of this.hiddenCarParts) part.visible = true;
      this.hiddenCarParts.length = 0;
      const occ = this.game.model.root.userData.occupants as
        | CabinOccupants
        | undefined;
      occ?.applyLayout(
        this.game.model.root.userData.modelName ? HERO_CABIN : STOCK_CABIN,
      );
      if (this.onFoot) {
        this.onFoot.playerVehicleLabel = "Your Car";
        this.onFoot.playerVehicleReach = 3.7;
      }
    }
  }
  private makeCollisionProxy(
    kind: Kind,
    x: number,
    y: number,
    z: number,
    yaw: number,
    paint = 0,
  ): Driver {
    return {
      x,
      y,
      z,
      yaw,
      kind,
      paint,
      at: 0,
      index: 0,
      speed: 0,
      cruise: 0,
      brake: false,
      path: [],
      parked: true,
    };
  }
  private syncExtraParked(pullPhysics = false) {
    if (pullPhysics) {
      if (this.personal?.driver) {
        const d = this.personal.driver;
        this.personal.x = d.x;
        this.personal.z = d.z;
        this.personal.yaw = d.yaw;
        if (this.parkedPersonal) {
          this.parkedPersonal.group.position.set(
            d.x,
            (d.y ?? this.personal.y ?? 0) + 0.05,
            d.z,
          );
          this.parkedPersonal.group.rotation.y = -d.yaw;
        }
      }
      for (const a of this.abandoned) {
        a.x = a.driver.x;
        a.z = a.driver.z;
        a.yaw = a.driver.yaw;
        if (a.group) {
          a.group.position.set(a.x, a.y + 0.03, a.z);
          a.group.rotation.y = -a.yaw;
        }
      }
      return;
    }
    const list = this.traffic?.flow.extraParked;
    if (!list) return;
    list.length = 0;
    if (this.personal?.driver) list.push(this.personal.driver);
    for (const a of this.abandoned) list.push(a.driver);
  }
  private clearPersonalProxy() {
    this.personalBuildId++;
    this.parkedPersonal?.release();
    this.parkedPersonal = undefined;
    this.syncExtraParked();
  }
  private spawnPersonalProxy(saved: NonNullable<FreeRoam["personal"]>) {
    this.clearPersonalProxy();
    const requestId = ++this.personalBuildId;
    const place = (group: T.Group, release: () => void) => {
      if (
        this.disposed ||
        requestId !== this.personalBuildId ||
        !this.personal
      ) {
        release();
        return;
      }
      group.position.set(saved.x, (saved.y ?? 0) + 0.05, saved.z);
      group.rotation.y = -saved.yaw;
      this.root.add(group);
      this.parkedPersonal = { group, release };
    };
    if (saved.car === 0) {
      const hex = paints[saved.paint]?.[1] ?? "#c21818";
      const isMatte =
        !this.resprayed &&
        Boolean(this.original) &&
        save.data.story.storyCompleted &&
        save.data.garage.equippedCarId === "custom_matte_coupe";
      void parkedHeroModel(hex, isMatte).then((built) => {
        if (!built) {
          const fallback = buildCar(saved.car, saved.paint, false, false).root;
          place(fallback, () => dispose(fallback));
          return;
        }
        place(built.group, built.release);
      });
    } else {
      const model = buildCar(saved.car, saved.paint, false, false).root;
      place(model, () => dispose(model));
    }
  }
  private parkAbandonedVehicle(
    slot: TrafficGlbSlot,
    paint: number,
    x: number,
    y: number,
    z: number,
    yaw: number,
    variantId?: string,
  ) {
    while (this.abandoned.length >= 2) {
      const oldest = this.abandoned.shift();
      oldest?.release?.();
    }
    const kind: Kind =
      slot === "bus"
        ? "bus"
        : slot === "auto"
          ? "auto"
          : slot === "bike" || slot === "scooter"
            ? "bike"
            : "car";
    const entry: (typeof this.abandoned)[number] = {
      id: ++this.abandonedSeq,
      slot,
      paint,
      variantId,
      x,
      y,
      z,
      yaw,
      driver: this.makeCollisionProxy(kind, x, y, z, yaw, paint),
    };
    entry.driver.variantId = variantId;
    this.abandoned.push(entry);
    this.syncExtraParked();
    const placeShell = (shell: T.Group) => {
      shell.position.set(entry.x, entry.y + 0.03, entry.z);
      shell.rotation.y = -entry.yaw;
      this.root.add(shell);
      entry.group = shell;
      entry.release = () => this.releaseShell(shell);
    };
    const syncShell = createBorrowedVehicleMeshSync(slot, paint, variantId);
    if (syncShell) {
      placeShell(syncShell);
      return;
    }
    void createBorrowedVehicleMesh(slot, paint, variantId).then((shell) => {
      if (!shell) return;
      if (this.disposed || !this.abandoned.includes(entry)) {
        this.releaseShell(shell);
        return;
      }
      placeShell(shell);
    });
  }
  private removeAbandonedVehicle(id: number) {
    const idx = this.abandoned.findIndex((a) => a.id === id);
    if (idx < 0) return;
    const [entry] = this.abandoned.splice(idx, 1);
    entry.release?.();
    this.syncExtraParked();
  }
  private clearAllAbandoned() {
    for (const entry of this.abandoned) entry.release?.();
    this.abandoned.length = 0;
    this.syncExtraParked();
  }
  private extraWorldVehicles(): ParkedWorldVehicle[] {
    const list: ParkedWorldVehicle[] = [];
    if (this.personal) {
      list.push({
        kind: "personal",
        label: "Your Car",
        x: this.personal.x,
        y: this.personal.y ?? 0,
        z: this.personal.z,
        yaw: this.personal.yaw,
      });
    }
    for (const a of this.abandoned) {
      list.push({
        kind: "abandoned",
        id: a.id,
        slot: a.slot,
        label: TRAFFIC_VEHICLE_SPECS[a.slot].label,
        x: a.x,
        y: a.y,
        z: a.z,
        yaw: a.yaw,
      });
    }
    return list;
  }
  private hideBaseCarParts(extraKeep?: T.Object3D) {
    const root = this.game.model.root;
    const occ = root.userData.occupants as CabinOccupants | undefined;
    // Mount borrowed vehicle onto the same body group that holds CabinOccupants,
    // hiding the stock/hero car body & wheels while keeping Dante & Layla 100% visible!
    const host = occ?.group.parent ?? root;
    const hideSiblings = (parent: T.Object3D, keep: Set<T.Object3D>) => {
      for (const child of parent.children) {
        if (keep.has(child)) continue;
        if (child instanceof T.Light || child.type === "Object3D") continue;
        if (child.visible) {
          child.visible = false;
          this.hiddenCarParts.push(child);
        }
      }
    };
    const keepInHost = new Set<T.Object3D>();
    if (extraKeep) keepInHost.add(extraKeep);
    if (occ) keepInHost.add(occ.group);
    hideSiblings(host, keepInHost);
    if (host !== root) {
      hideSiblings(root, new Set<T.Object3D>([host]));
    }
    return { host, occ };
  }
  private attachBorrowedShell(slot: TrafficGlbSlot, shell: T.Group) {
    if (shell.userData.variantId) {
      this.borrowedVariantId = shell.userData.variantId as string;
    }
    this.eye.position.fromArray(fleet[slot].eye);
    this.eye.rotation.x = slot === "bike" || slot === "scooter" ? -0.15 : -0.05;
    shell.add(this.eye);
    const { host, occ } = this.hideBaseCarParts(shell);
    this.borrowedShell = shell;
    this.borrowedHost = host;
    host.add(shell);
    if (occ && BORROWED_CABINS[slot]) {
      occ.applyLayout(BORROWED_CABINS[slot]);
    }
  }
  private async mountBorrowedShell(
    slot: TrafficGlbSlot,
    paint = 0,
    variantId?: string,
  ) {
    // Keep hero car hidden across swaps so it never flashes for a frame while
    // switching into a borrowed vehicle (even on async fallback slots like supercar).
    this.clearBorrowedShell(false);
    const request = this.shellVersion;
    this.borrowedSlot = slot;
    this.borrowedPaint = paint;
    this.borrowedVariantId = variantId;
    if (this.onFoot) this.onFoot.slot = slot;
    if (this.traffic) this.traffic.flow.playerShape = fleet[slot];
    const spec = TRAFFIC_VEHICLE_SPECS[slot];
    if (this.onFoot) {
      this.onFoot.playerVehicleLabel = spec.label;
      this.onFoot.playerVehicleReach = spec.doorRadius;
    }
    // Hide the stock/hero car synchronously BEFORE any await so g.model.root
    // can never render the hero car at the stolen vehicle's position.
    this.hideBaseCarParts();

    const syncShell = createBorrowedVehicleMeshSync(slot, paint, variantId);
    if (syncShell) {
      this.attachBorrowedShell(slot, syncShell);
      return;
    }

    const shell = await createBorrowedVehicleMesh(slot, paint, variantId);
    if (request !== this.shellVersion) {
      if (shell) this.releaseShell(shell);
      return;
    }
    if (!shell) {
      this.callCar();
      this.say("Vehicle model unavailable · Your car returned");
      return;
    }
    this.attachBorrowedShell(slot, shell);
  }
  get service() {
    return this.life && !this.onFoot?.active
      ? serviceAt(this.car, this.car.speedKmh)
      : undefined;
  }
  respray() {
    if (!this.service || !this.life) return;
    this.life.repair(() => this.crashes.reset());
    this.game.effects.burst(this.car.x, this.car.z, 0.55, this.car.y);
    if (this.borrowedSlot) {
      this.borrowedPaint = (this.borrowedPaint + 1) % 15;
      const regType =
        this.borrowedSlot === "suv"
          ? "car"
          : this.borrowedSlot === "bus" ||
              this.borrowedSlot === "auto" ||
              this.borrowedSlot === "bike" ||
              this.borrowedSlot === "scooter"
            ? this.borrowedSlot
            : null;
      const bodyMesh = this.borrowedShell?.userData.bodyMesh as
        | T.Mesh
        | undefined;
      if (regType && bodyMesh) {
        const variants = VEHICLE_CONFIGS[regType].variants;
        const curIdx = variants.findIndex(
          (v) => v.id === this.borrowedVariantId,
        );
        const nextVar = variants[(curIdx + 1) % variants.length];
        this.borrowedVariantId = nextVar.id;
        vehicleMaterialPool.buildAll(vehicleModelRegistry);
        const cached = vehicleMaterialPool.get(regType, nextVar.id);
        if (cached?.primary) {
          bodyMesh.material = cached.primary;
          bodyMesh.userData.sharedPoolMaterial = true;
          if (this.borrowedShell) {
            this.borrowedShell.userData.bodyMat = cached.primary;
            this.borrowedShell.userData.variantId = nextVar.id;
          }
        }
      } else {
        const mat = this.borrowedShell?.userData.bodyMat as
          | T.MeshStandardMaterial
          | undefined;
        if (mat) {
          const customSpray = [
            0xffffff, 0xffd2cc, 0xd8f0ff, 0xfff0c8, 0xdbe8d8, 0xffe4d4,
            0xd6d2e4,
          ];
          const tint = trafficPaintTint(this.borrowedSlot, this.borrowedPaint);
          mat.color.setHex(
            tint !== 0xffffff
              ? tint
              : customSpray[this.borrowedPaint % customSpray.length],
          );
        }
      }
    } else {
      this.resprayed = true;
      this.game.equip(this.game.car, (this.game.paint + 1) % 12);
    }
    this.game.audio.spray();
    this.say("SN Customs · Repaired & resprayed");
  }
  horn() {
    if (!this.life || this.onFoot?.active || performance.now() < this.hornUntil)
      return;
    this.hornUntil = performance.now() + 420;
    this.game.audio.horn(false, voiceFor(this.borrowedSlot, this.game.car));
    this.life.horn(this.car);
  }
  callCar() {
    if (!this.life) return;
    const p = { ...this.playerPos };
    if (this.borrowedSlot && dist(this.car, p) > 6) {
      this.parkAbandonedVehicle(
        this.borrowedSlot,
        this.borrowedPaint,
        this.car.x,
        this.car.y,
        this.car.z,
        this.car.yaw,
        this.borrowedVariantId,
      );
    }
    this.clearPersonalProxy();
    this.clearBorrowedShell();
    if (this.personal) {
      this.game.equip(this.personal.car, this.personal.paint);
      this.personal = undefined;
      this.physics.configure(this.game.car, this.game.drive, undefined);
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
        this.life?.witnessCrash(s, this.car.y);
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
      this.life.onContact = (speed) => {
        game.audio.car?.bump(Math.min(15, speed));
        tap(Math.min(24, Math.round(7 + speed)));
        if (speed > 5) {
          this.life?.heat.raise();
          this.say("Watch the pedestrians!");
        }
      };
      this.life.onBusted = () => {
        game.audio.horn(true);
        this.callCar();
        this.say("BUSTED · Heat cleared · Back in your car");
      };
      const foot = this.onFoot;
      foot.avoid = this.life.avoid;
      foot.onAim = (p, yaw) => this.life?.aim(p, yaw) ?? yaw;
      foot.onSwing = (heavy) => game.audio.punchWhoosh(heavy);
      foot.onStrike = (actor, yaw, power, reach) => {
        const hit = this.life?.strike(
          actor,
          yaw,
          this.streamer.loaded,
          power,
          reach,
        );
        if (!hit) return false;
        const heavyHit = foot.melee.heavy || foot.melee.move === "kick";
        game.audio.punchHit(heavyHit, hit.ko);
        game.effects.burst(
          hit.x,
          hit.z,
          hit.ko ? 0.52 : heavyHit ? 0.34 : 0.2,
          foot.ground + 1.05,
        );
        tap(hit.ko ? 22 : heavyHit ? 16 : 11);
        const prog = foot.melee.recordLanded(hit.ko);
        if (prog.leveledUp) {
          game.audio.reward("gate");
          this.say(
            `Fighting Lv ${prog.tier.level} · ${prog.tier.title} — ${prog.tier.unlockNote}`,
          );
        } else if (hit.ko) {
          this.say(
            hit.brawler
              ? "KNOCKOUT! Street brawler down"
              : "KNOCKOUT!",
          );
        }
        game.update();
        return true;
      };
      this.life.onPush = () => {
        if (foot.phase !== "on_foot") return;
        if (!foot.melee.hit(15)) {
          if (foot.melee.counter) {
            game.audio.beep(940, 0.09, 0.14);
            this.say("Perfect dodge · Counter now");
          }
          return;
        }
        foot.recovery.impact(
          -Math.sin(foot.boy.yaw),
          Math.cos(foot.boy.yaw),
          1.7,
        );
        foot.stamina = Math.max(0, foot.stamina - 0.055);
        foot.flash = 0.2;
        tap(8);
        this.say("Back off!");
      };
      foot.onChirp = () => game.audio.horn(true);
      foot.onPullOut = (v) => {
        if (v.kind !== "traffic" || v.driver.driverEjected) return;
        v.driver.driverEjected = true;
        const reaction = driverReaction(
          v.driver.driverSeed ?? driverSeedOf(v.driver),
        );
        this.say(
          reaction === "flee"
            ? "Hey, my ride!"
            : reaction === "shocked"
              ? "Wait… my keys!"
              : "Get out of my car!",
        );
        this.life?.heat.raise();
        const side: -1 | 1 = fleet[v.slot].doors[0] < 0 ? -1 : 1;
        this.life?.ejectDriver({
          x: v.x,
          z: v.z,
          yaw: v.yaw,
          seed: v.driver.driverSeed ?? driverSeedOf(v.driver),
          side,
        });
        game.audio.car?.bump(5.5);
        game.audio.horn(true);
        this.life?.witnessCrash(
          { x: v.x, z: v.z, power: 0.45 },
          v.driver.y ?? this.onFoot?.ground ?? 0,
        );
      };
      foot.onApproach = (v) => this.borrow(v);
      foot.onBoard = (v) => this.board(v);
      foot.onHomeDoor = (action) =>
        action === "enter" ? this.enterHome() : this.exitHome();
      foot.onHomeCoffeeReady = () => {
        game.audio.beep(1650, 0.14, 0.08);
        if (this.life && this.life.heat.stars <= 2) this.life.heat.clear();
        this.say("Fresh filter coffee is ready! Enjoy your cup.");
        game.update();
      };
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
      this.onFoot.onDoor = (entering) => {
        this.suspension.v -= entering ? 0.78 : 0.36;
        game.audio.doorThud(entering);
      };
      this.onFoot.onTrafficBump = () => {
        tap(12);
        game.audio.beep(420, 0.2, 0.16, false, 0, "triangle");
        game.audio.beep(520, 0.2, 0.14, false, 0, "triangle");
      };
    }
  }
  private coast = { throttle: 0, brake: 0.79, steer: 0, handbrake: 1 as const };
  toggleOnFoot() {
    if (this.story || !this.onFoot || this.loading || this.mapOpen) return;
    const g = this.game,
      c = this.car;
    if (!this.onFoot.active) {
      if (this.onFoot.bail(c, this.streamer.loaded)) {
        this.onFoot.blendFrom(g.renderer.camera, 0.22);
        g.input.clear();
        g.audio.ignition(false);
        if (g.settings.haptics)
          pulse(20, g.settings.pulseStrength * feel.haptic, g.input.mobile);
        g.update();
        return;
      }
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
    this.life?.endConversation();
    const entered = this.onFoot.enterCar(this.streamer.loaded);
    if (!entered) {
      this.say("Walk closer to your car or a parked car to drive");
      return;
    }
  }
  private borrow(entered: NearbyVehicle) {
    const g = this.game;
    if (entered.kind === "personal") {
      if (!this.personal) return;
      if (this.borrowedSlot) {
        this.parkAbandonedVehicle(
          this.borrowedSlot,
          this.borrowedPaint,
          this.car.x,
          this.car.y,
          this.car.z,
          this.car.yaw,
          this.borrowedVariantId,
        );
      }
      const saved = this.personal;
      this.personal = undefined;
      this.clearPersonalProxy();
      this.clearBorrowedShell();
      if (g.car !== saved.car || g.paint !== saved.paint) {
        g.equip(saved.car, saved.paint);
      }
      this.physics.configure(g.car, g.drive, undefined);
      this.physics.reset({
        x: saved.x,
        y: saved.y ?? 0,
        z: saved.z,
        yaw: saved.yaw,
      });
      this.crashes.reset();
      return;
    }

    if (
      entered.kind === "abandoned" ||
      entered.kind === "parked" ||
      entered.kind === "traffic"
    ) {
      if (this.borrowedSlot) {
        this.parkAbandonedVehicle(
          this.borrowedSlot,
          this.borrowedPaint,
          this.car.x,
          this.car.y,
          this.car.z,
          this.car.yaw,
          this.borrowedVariantId,
        );
      } else if (!this.personal) {
        this.personal = {
          x: this.car.x,
          z: this.car.z,
          y: this.car.y,
          yaw: this.car.yaw,
          car: g.car,
          paint: g.paint,
          driver: this.makeCollisionProxy(
            "car",
            this.car.x,
            this.car.y,
            this.car.z,
            this.car.yaw,
            g.paint,
          ),
        };
        this.spawnPersonalProxy(this.personal);
        this.syncExtraParked();
      }

      let paint = 0;
      let variantId: string | undefined;
      let targetY = this.onFoot?.ground ?? 0;
      if (entered.kind === "abandoned") {
        const found = this.abandoned.find((a) => a.id === entered.id);
        paint = found?.paint ?? 0;
        variantId = found?.variantId;
        targetY = entered.y;
        this.removeAbandonedVehicle(entered.id);
      } else if (entered.kind === "parked") {
        paint = entered.driver.paint;
        variantId = entered.driver.variantId;
        targetY = entered.driver.y ?? targetY;
        entered.driver.stolen = true;
        entered.driver.detach?.();
        entered.driver.detach = undefined;
        for (const tile of this.streamer.loaded.values()) {
          const tileParked = tile.parked;
          if (!tileParked) continue;
          const ti = tileParked.indexOf(entered.driver);
          if (ti >= 0) tileParked.splice(ti, 1);
        }
        const pList = this.traffic?.flow.parked;
        if (pList) {
          const idx = pList.indexOf(entered.driver);
          if (idx >= 0) pList.splice(idx, 1);
        }
      } else {
        paint = entered.driver.paint;
        variantId = entered.driver.variantId;
        targetY = entered.driver.y ?? targetY;
        const flow = this.traffic?.flow;
        if (flow) {
          const ci = flow.cars.indexOf(entered.driver);
          if (ci >= 0) flow.cars.splice(ci, 1);
          const si = flow.special.indexOf(entered.driver);
          if (si >= 0) flow.special.splice(si, 1);
        }
      }
      this.original ??= [g.car, g.paint];
      if (entered.kind === "parked" || entered.kind === "traffic") {
        if (!entered.driver.driverEjected) {
          g.audio.horn(true);
          this.life?.witnessCrash(
            { x: entered.x, z: entered.z, power: 0.45 },
            targetY,
          );
        }
        if (entered.kind === "traffic") {
          this.life?.heat.raise();
          if (entered.slot === "patrol") this.life?.heat.raise();
        }
      }
      this.physics.configure(g.car, g.drive, entered.slot);
      this.physics.reset({
        y: targetY,
        x: entered.x,
        z: entered.z,
        yaw: entered.yaw,
      });
      this.crashes.reset();
      void this.mountBorrowedShell(entered.slot, paint, variantId);
    }
  }
  private board(entered: NearbyVehicle) {
    const g = this.game;
    this.onFoot?.blendFrom(g.renderer.camera, 0.54);
    g.audio.ignition(true);
    if (entered.kind === "personal") {
      this.say("Back in your car");
    } else if (
      entered.kind === "parked" ||
      entered.kind === "traffic" ||
      entered.kind === "abandoned"
    ) {
      this.say(`Driving ${entered.label} · Press F to exit`);
    } else if (this.borrowedSlot) {
      this.say(
        `Driving ${TRAFFIC_VEHICLE_SPECS[this.borrowedSlot].label} · Press F to exit`,
      );
    } else {
      this.say("Back in the driver's seat");
    }
    g.rig.last = -1;
    g.input.clear();
    g.update();
  }
  private suggestion?: Label;
  get greetAction() {
    if (this.onFoot?.insideHome && this.onFoot.canAskGirlCoffee) {
      return "Ask her to make coffee";
    }
    if (!this.onFoot || !this.life?.talkingTo(this.onFoot.boy)) return "Wave";
    return this.suggestion && !this.gps ? "Show route" : "Ask a local";
  }
  get canGreet() {
    const f = this.onFoot;
    if (f?.phase === "on_foot" && f.insideHome && f.canAskGirlCoffee) {
      return f.nearbyVenue?.homeAction !== "ask_girl_coffee";
    }
    return (
      f?.phase === "on_foot" &&
      !f.nearbyVenue &&
      !f.nearbyCar &&
      f.boy.speed < 0.35 &&
      !!(this.life?.talkingTo(f.boy) || this.life?.neighbor(f.boy))
    );
  }
  greet() {
    const foot = this.onFoot;
    if (!foot || !this.canGreet) return;
    if (foot.insideHome && foot.canAskGirlCoffee) {
      if (foot.askGirlForCoffee()) {
        this.game.audio.beep(1480, 0.12, 0.07);
        this.say("Sure! Heading to the kitchen to make filter coffee.");
        this.game.update();
      }
      return;
    }
    const speaker = this.life?.talkingTo(foot.boy);
    if (speaker) {
      if (this.suggestion && !this.gps) {
        const place = this.suggestion;
        this.life?.endConversation();
        this.pin(place);
        this.say((this.route ? "Route to " : "Pinned ") + place.name);
        return;
      }
      const places = this.atlas.manifest.heroes
        .filter((h) => dist(h, foot.boy) > 120)
        .sort((a, b) => dist(a, foot.boy) - dist(b, foot.boy))
        .slice(0, 3);
      const place = this.gps ?? places[speaker.id % places.length];
      if (!place) {
        this.life?.endConversation();
        this.say("Enjoy the city!");
        return;
      }
      const meters = dist(place, foot.boy);
      const distance =
        meters < 1000
          ? Math.round(meters) + " m"
          : (meters / 1000).toFixed(1) + " km";
      const opener = this.gps
        ? "You're heading to"
        : ["Try", "My pick is", "Don't miss"][speaker.id % 3];
      this.say(opener + " " + place.name + " · " + distance + " away");
      if (this.gps) this.life?.endConversation();
      else {
        this.suggestion = place;
        speaker.wait = 9;
      }
      return;
    }
    this.suggestion = undefined;
    const target = this.life?.neighbor(foot.boy);
    if (target && this.life?.greet(foot.boy)) {
      foot.boy.yaw = Math.atan2(target.x - foot.boy.x, foot.boy.z - target.z);
      foot.camYaw = foot.boy.yaw + 0.65;
      this.onFoot!.boyActor.triggerEmote(2.1);
      this.say("Namaskara!");
    }
  }
  private suspension = new Suspension();
  garage = false;
  goHome() {
    if (this.story) return;
    this.garage = false;
    setHomeInteriorVisible(false);
    if (this.onFoot) this.onFoot.insideHome = false;
    if (this.borrowedSlot) this.callCar();
    this.suspension.v = this.suspension.y = 0;
    this.travel(DRIVEWAY);
  }
  private enterHome() {
    if (!this.onFoot || this.onFoot.insideHome) return;
    this.onFoot.enterHomeInterior();
    this.onFoot.blendFrom(this.game.renderer.camera, 0.35);
    this.game.audio.doorThud(true);
    if (this.life && this.life.heat.stars <= 2) this.life.heat.clear();
    this.say("Welcome home · Explore Lounge, Kitchen & Bedroom");
    this.game.update();
  }
  private exitHome() {
    if (!this.onFoot || !this.onFoot.insideHome) return;
    this.onFoot.exitHomeInterior();
    this.onFoot.blendFrom(this.game.renderer.camera, 0.35);
    this.game.audio.doorThud(false);
    this.say("Stepped outside to New BEL Road");
    this.game.update();
  }
  interactVenue() {
    if (!this.onFoot?.active || !this.onFoot.nearbyVenue) return;
    const venue = this.onFoot.nearbyVenue;
    if (this.onFoot.phase !== "on_foot") return;
    this.game.audio.reward("gate");
    if (venue.name === HOME.name) {
      if (this.onFoot.scene) this.onFoot.standUp();
      else if (venue.action === "Enter Home") {
        this.enterHome();
        return;
      } else if (
        venue.action === "Exit Home" ||
        venue.homeAction === "exit_home"
      ) {
        this.exitHome();
        return;
      } else if (
        venue.homeAction === "stand_up" ||
        venue.homeAction === "get_up" ||
        venue.homeAction === "put_down_coffee"
      ) {
        this.onFoot.standUpBoy();
        this.say("Up and moving");
      } else if (venue.homeAction === "sit_sofa") {
        this.onFoot.sitBoyOnSofa();
        if (this.life && this.life.heat.stars <= 2) this.life.heat.clear();
        this.say("Relaxing on the sofa · Press E or WASD to stand");
      } else if (venue.homeAction === "lie_bed") {
        this.onFoot.lieBoyOnBed();
        if (this.life && this.life.heat.stars <= 2) this.life.heat.clear();
        this.say("Resting on the bed · Press E or WASD to get up");
      } else if (venue.homeAction === "make_coffee") {
        this.onFoot.makeBoyCoffee();
        this.game.audio.beep(1750, 0.14, 0.08);
        if (this.life && this.life.heat.stars <= 2) this.life.heat.clear();
        this.say("Brewing fresh filter coffee…");
      } else if (venue.homeAction === "ask_girl_coffee") {
        if (this.onFoot.askGirlForCoffee()) {
          this.game.audio.beep(1480, 0.12, 0.07);
          this.say("Sure! Heading to the kitchen to make filter coffee.");
        }
      } else if (venue.action === "Garage") this.garage = !this.garage;
    } else if (venue.isCafeNarwaria) {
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
    this.messageUntil = performance.now() + 2800;
  }
  private snap(pos: XY) {
    let hit = this.streamer.nearestRoad(pos);
    // Start a short drive before a selected hub. Map pins and R use the
    // closest road point directly, and never teleport to a model's centre.
    const start =
      this.pending && !this.route && dist(pos, DRIVEWAY) < 0.1
        ? DRIVEWAY
        : this.pending &&
          (this.story?.m.id === 3
            ? pointAt(this.route!, 35)
            : this.route?.start);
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
    this.garage = false;
    this.life?.resetStreet();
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
      if (key === "KeyH" && this.onFoot?.canHold) {
        this.onFoot.handsEnabled = !this.onFoot.handsEnabled;
        return;
      }
      if (key === "KeyL" && this.onFoot?.active) {
        this.onFoot.startStrike(false, true);
        return;
      }
      if (key === "KeyX" && this.onFoot?.active) {
        this.onFoot.evade();
        return;
      }
      if ((key === "KeyJ" || key === "KeyK") && this.onFoot?.active) {
        const shiftHeavy =
          key === "KeyJ" &&
          (g.input.keys.has("ShiftLeft") || g.input.keys.has("ShiftRight"));
        this.onFoot.startStrike(key === "KeyK", shiftHeavy);
        return;
      }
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
      if (key === "KeyG" && this.canGreet) {
        this.greet();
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
    // On narrow streets the full bus orbit can be wider than the road.
    // Shorten broadside views and lift them to keep the entire roof in view.
    const cross = Math.abs(Math.sin(this.game.rig.lookYaw));
    if (cross > 0.55) {
      const radius = Math.hypot(cam.position.x - c.x, cam.position.z - c.z);
      const limit = (this.borrowedSlot === "bus" ? 4.85 : 4.55) / cross;
      if (radius > limit) {
        cam.position.x = c.x + ((cam.position.x - c.x) * limit) / radius;
        cam.position.z = c.z + ((cam.position.z - c.z) * limit) / radius;
        cam.position.y += this.borrowedSlot === "bus" ? 2.2 : 0.46;
        cam.lookAt(c.x, c.y + (this.borrowedSlot === "bus" ? 1.55 : 0.92), c.z);
        cam.fov = Math.max(cam.fov, this.borrowedSlot === "bus" ? 69 : 55);
        cam.updateProjectionMatrix();
      }
    }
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
        if (this.onFoot?.coasting) {
          this.physics.step(
            this.coast,
            this.streamer.loaded,
            this.heroes.blocks,
            rain,
          );
          if (Math.abs(c.speedMs) < 0.65 || dist(c, this.onFoot.boy) > 45) {
            c.vx =
              c.vz =
              c.yawRate =
              c.speedMs =
              c.speedKmh =
              c.forwardSpeedKmh =
                0;
            this.onFoot.coasting = false;
          }
        }
        if (this.traffic) {
          if (this.onFoot?.active) {
            const slot = this.borrowedSlot;
            const kind: Kind =
              slot === "bus"
                ? "bus"
                : slot === "auto"
                  ? "auto"
                  : slot === "bike" || slot === "scooter"
                    ? "bike"
                    : "car";
            const shape = slot ? fleet[slot] : undefined;
            const existing = this.traffic.flow.parkedPlayerCar;
            if (existing && existing.kind === kind) {
              existing.x = c.x;
              existing.y = c.y;
              existing.z = c.z;
              existing.yaw = c.yaw;
              existing.length = shape?.length ?? 4.45;
              existing.radius = shape?.radius ?? 0.96;
            } else {
              const proxy = this.makeCollisionProxy(
                kind,
                c.x,
                c.y,
                c.z,
                c.yaw,
                this.borrowedPaint,
              );
              this.traffic.flow.parkedPlayerCar = Object.assign(proxy, {
                length: shape?.length ?? 4.45,
                radius: shape?.radius ?? 0.96,
              });
            }
          } else {
            this.traffic.flow.parkedPlayerCar = undefined;
          }
        }
        this.traffic?.step(
          this.playerPos,
          this.playerYaw,
          FIXED_DT,
          q,
          g.input.mobile,
          rain && this.physics.spec.monsoon,
        );
        if (this.onFoot?.active && this.traffic?.flow.parkedPlayerCar) {
          const pc = this.traffic.flow.parkedPlayerCar;
          if (
            Math.abs(pc.x - c.x) > 1e-4 ||
            Math.abs(pc.z - c.z) > 1e-4 ||
            Math.abs(pc.yaw - c.yaw) > 1e-4
          ) {
            c.x = pc.x;
            c.z = pc.z;
            c.yaw = pc.yaw;
            this.physics.previous = {
              ...this.physics.previous,
              x: c.x,
              z: c.z,
              yaw: c.yaw,
            };
          }
          this.syncExtraParked(true);
        }
        if (this.onFoot?.active) {
          const keys = g.input.keys;
          const k = (...names: string[]) =>
            names.some((n) => keys.has(n)) ? 1 : 0;
          const look =
            (k("KeyE") && !this.onFoot.nearbyVenue ? 1 : 0) - k("KeyQ");
          this.onFoot.melee.guard =
            !this.onFoot.room && (this.onFoot.touchGuard || keys.has("KeyX"));
          this.onFoot.step(
            FIXED_DT,
            {
              moveX: k("KeyD", "ArrowRight") - k("KeyA", "ArrowLeft"),
              moveY: k("KeyW", "ArrowUp") - k("KeyS", "ArrowDown"),
              stroll: !!k("AltLeft", "AltRight"),
              sprint: keys.has("ShiftLeft") || keys.has("ShiftRight"),
              lookX: look * 2.1 * FIXED_DT,
            },
            c,
            this.streamer.loaded,
            this.traffic?.flow.cars ?? [],
            this.traffic?.flow.parked ?? [],
            this.atlas,
            this.extraWorldVehicles(),
          );
          if (!this.onFoot.melee.hp) {
            this.goHome();
            break;
          }
          if (q !== "Potato") g.effects.update(c, 0.072);
        } else {
          const control = g.controls();
          if (this.borrowedSlot === "bus") control.steer *= 0.72;
          this.physics.step(
            control,
            this.streamer.loaded,
            this.heroes.blocks,
            rain,
            this.traffic?.flow,
          );
          this.syncExtraParked(true);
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
      const showCabin = driver || passenger;
      if (this.physics.spec.bankLimit) {
        const alpha = paused || g.paused ? 1 : Math.min(1, g.acc / FIXED_DT);
        visual.suspensionRoll = walking
          ? 0
          : T.MathUtils.lerp(
              this.physics.previousBank,
              this.physics.bank,
              alpha,
            );
      }
      g.model.sync(
        visual,
        walking ? 0 : g.cam,
        g.settings.reducedMotion,
        false,
        showCabin,
      );
      if (walking && showCabin) rig.occupants?.seats(driver, passenger);
      if (!this.borrowedSlot)
        rig.doors?.(foot?.door(0) ?? 0, foot?.door(1) ?? 0);
      if (this.borrowedHost) {
        const shell = this.borrowedShell,
          slot = this.borrowedSlot;
        if (shell && slot) {
          const borrowedWheels = shell.userData.wheels as Wheels | undefined;
          if (borrowedWheels?.length) {
            syncVehicleWheels(borrowedWheels, visual, {
              maxSteerRad: wheelSteerLimitForSlot(slot),
              compensatePitchRoll:
                !walking &&
                !paused &&
                !g.settings.reducedMotion &&
                isFourWheelSlot(slot),
            });
          }
          const firstPerson =
            !walking && g.cam === 3 && slot !== "bike" && slot !== "scooter";
          const headLights = shell.userData.headLights as T.Group | undefined;
          const brakeLights = shell.userData.brakeLights as T.Group | undefined;
          if (headLights)
            headLights.visible =
              !firstPerson &&
              !walking &&
              (g.headlights > 0.05 || s.lamps > 0.25);
          if (brakeLights)
            brakeLights.visible = !firstPerson && !walking && visual.braking;
          if (slot !== "bike" && slot !== "scooter") {
            if (firstPerson && !this.cockpit) {
              this.cockpit = cabinView(slot);
              shell.add(this.cockpit.group);
            }
            if (this.cockpit) {
              this.cockpit.wheel.rotation.z = -visual.steerAngle * 2.7;
              for (const part of shell.children) {
                if (part === headLights || part === brakeLights) continue;
                part.visible =
                  part === this.cockpit.group ? firstPerson : !firstPerson;
              }
            }
          }
        }
      }
      g.model.root.position.y =
        visual.y +
        0.05 +
        (this.story ? 0 : this.suspension.step(paused ? 0 : dt));
      this.matte();
      this.crashes.draw(g.model.root, paused ? 0 : dt);
      g.rig.draft = walking ? 0 : (this.traffic?.flow.draft ?? 0);
      g.audio.car?.setVoice(voiceFor(this.borrowedSlot, g.car));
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
          this.borrowedShell ? this.eye : g.model.root.userData.driver,
          this.borrowedSlot ? fleet[this.borrowedSlot].chase : undefined,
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
            walking ? undefined : c,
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
      if (!paused) updateHomeDoors(this.playerPos, c, dt);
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
    this.disposed = true;
    setHomeInteriorVisible(false);
    this.clearPersonalProxy();
    this.clearAllAbandoned();
    this.clearBorrowedShell();
    this.traffic?.stopLoading();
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
