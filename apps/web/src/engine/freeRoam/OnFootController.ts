import * as T from "three";
import { angle, clamp, type Vehicle } from "@gravelday/shared";
import {
  dist,
  nearest,
  pointIn,
  type Atlas,
  type Bounds,
  type XY,
} from "./mapData";
import { deckAt, type Loaded } from "./FreeRoamPhysics";
import type { Driver } from "./TrafficFlow";
import { nightlife } from "./nightlife";
import {
  CharacterActor,
  stepCompanionAI,
  type CompanionState,
} from "./CharacterActor";

export type OnFootInput = {
  moveX: number; // -1 left .. +1 right (camera-relative)
  moveY: number; // -1 back .. +1 forward (camera-relative)
  sprint: boolean;
  lookX?: number; // radians delta
  lookY?: number; // radians delta
};

export type NearbyVehicle =
  | {
      kind: "player";
      label: string;
      x: number;
      z: number;
      yaw: number;
      distance: number;
    }
  | {
      kind: "parked";
      label: string;
      driver: Driver;
      x: number;
      z: number;
      yaw: number;
      distance: number;
    };

export type NearbyVenue = {
  name: string;
  action: string;
  x: number;
  z: number;
  isCafeNarwaria: boolean;
};

const WALK_SPEED = 1.75;
const SPRINT_SPEED = 4.15;
const PLAYER_RADIUS = 0.36;
export const CAFE_NARWARIA_SPOT = {
  name: "Cafe Narwaria",
  x: 390,
  z: 7156,
};

export function findSafeDoorSpot(
  car: { x: number; z: number; yaw: number },
  side: -1 | 1,
  isBlocked: (x: number, z: number) => boolean,
): { x: number; z: number } {
  const sin = Math.sin(car.yaw);
  const cos = Math.cos(car.yaw);
  const candidates = [
    // Preferred door side
    { x: car.x + cos * side * 1.48, z: car.z + sin * side * 1.48 },
    // Opposite door side
    { x: car.x - cos * side * 1.48, z: car.z - sin * side * 1.48 },
    // Behind bumper
    { x: car.x - sin * 2.85, z: car.z + cos * 2.85 },
    // Ahead of bumper
    { x: car.x + sin * 2.85, z: car.z - cos * 2.85 },
  ];
  for (const pt of candidates) {
    if (!isBlocked(pt.x, pt.z)) return pt;
  }
  return candidates[0];
}

export class OnFootController {
  readonly group = new T.Group();
  readonly boyActor: CharacterActor;
  readonly girlActor: CharacterActor;

  phase: "driving" | "exiting" | "entering" | "on_foot" = "driving";
  get active() {
    return this.phase !== "driving";
  }
  private clock = 0;
  private boarding?: NearbyVehicle;
  private doors?: XY[];
  private origins?: XY[];
  onApproach?: (v: NearbyVehicle) => void;
  onBoard?: (v: NearbyVehicle) => void;
  onChirp?: () => void;
  onLand?: () => void;
  avoid?: (p: XY) => void;
  stamina = 1;
  private tired = false;
  private hop = 1;
  private idle = 0;
  coffee = 0;
  ground = 0;
  flash = 0;
  private bank = 0;
  private blendTime = 0;
  private blendDuration = 1;
  private cameraStart = new T.PerspectiveCamera();
  blendFrom(cam: T.PerspectiveCamera, duration: number) {
    this.cameraStart.copy(cam, false);
    this.blendTime = this.blendDuration = duration;
  }
  blendCamera(cam: T.PerspectiveCamera, dt: number) {
    if (this.blendTime <= 0) return;
    this.blendTime = Math.max(0, this.blendTime - dt);
    const t = T.MathUtils.smoothstep(this.blendTime, 0, this.blendDuration);
    cam.position.lerp(this.cameraStart.position, t);
    cam.quaternion.slerp(this.cameraStart.quaternion, t);
    cam.fov += (this.cameraStart.fov - cam.fov) * t;
    cam.updateProjectionMatrix();
  }
  jump() {
    if (this.phase === "on_foot" && this.hop >= 0.64) {
      this.hop = 0;
      this.coffee = 0;
    }
  }
  coffeeBreak() {
    this.celebrateAtVenue();
    this.coffee = 3;
    this.stamina = 1;
    this.tired = false;
  }
  private closing = [0, 0];
  get canCancel() {
    return this.phase === "entering" && this.clock < 0.59;
  }
  cancel() {
    if (this.canCancel) {
      this.closing = [this.door(0), this.door(1)];
      this.phase = "on_foot";
      this.boarding = undefined;
      this.cooldown = 0.15;
    }
  }
  boy = { y: 0, x: 0, z: 0, yaw: 0, speed: 0 };
  girl: CompanionState = { x: 0, z: 0, yaw: 0, speed: 0 };

  camYaw = 0;
  camPitch = 0.24;
  nearbyCar: NearbyVehicle | null = null;
  nearbyVenue: NearbyVenue | null = null;
  holdingHands = false;
  handHoldBlend = 0;

  private stride = 0;
  private handSwingPhase = 0;
  private lastBump = 0;
  private cooldown = 0;

  // Scratch vectors for hand-in-hand IK (zero per-frame allocations)
  private readonly boyShoulder = new T.Vector3();
  private readonly girlShoulder = new T.Vector3();
  private readonly claspPos = new T.Vector3();
  private readonly boyHandTarget = new T.Vector3();
  private readonly girlHandTarget = new T.Vector3();
  private readonly boyPole = new T.Vector3();
  private readonly girlPole = new T.Vector3();

  // Touch / pointer virtual inputs written by HUD
  touchMove = { x: 0, y: 0 };
  touchSprint = false;
  private lookDelta = { x: 0, y: 0 };

  onFootstep?: (sprinting: boolean) => void;
  onDoor?: (entering: boolean) => void;
  onTrafficBump?: () => void;

  constructor(
    parent: T.Group,
    private bounds: Bounds,
    loadModels = true,
  ) {
    this.group.name = "OnFootCharacters";
    this.group.visible = false;
    this.boyActor = new CharacterActor("boy", loadModels);
    this.girlActor = new CharacterActor("girl", loadModels);
    this.group.add(this.boyActor.root, this.girlActor.root);
    parent.add(this.group);
  }

  addLook(dxRad: number, dyRad: number) {
    this.lookDelta.x += dxRad;
    this.lookDelta.y += dyRad;
  }

  canExit(car: Vehicle) {
    return !this.active && this.cooldown <= 0 && Math.abs(car.speedKmh) <= 14;
  }

  exitCar(car: Vehicle, loaded: Map<string, Loaded>): boolean {
    if (!this.canExit(car)) return false;

    const blocked = (x: number, z: number) => this.isPointBlocked(x, z, loaded);
    const boySpot = findSafeDoorSpot(car, -1, blocked);
    const girlSpot = findSafeDoorSpot(car, 1, blocked);
    const sin = Math.sin(car.yaw),
      cos = Math.cos(car.yaw);
    const girlFace =
      car.yaw +
      clamp(
        angle(
          Math.atan2(boySpot.x - girlSpot.x, -(boySpot.z - girlSpot.z)) -
            car.yaw,
        ),
        -0.5,
        0.5,
      );
    this.boy = {
      y: car.y || 0,
      x: boySpot.x,
      z: boySpot.z,
      yaw: car.yaw,
      speed: 0,
    };
    this.girl = { x: girlSpot.x, z: girlSpot.z, yaw: girlFace, speed: 0 };
    this.camYaw = car.yaw;
    this.camPitch = 0.2;
    this.deckX = Infinity;
    this.phase = "exiting";
    this.clock = 0;
    this.ground = car.y || 0;
    this.flash = 0.48;
    this.doors = [boySpot, girlSpot];
    this.origins = [-1, 1].map((s) => ({
      x: car.x + cos * s * 0.36,
      z: car.z + sin * s * 0.36,
    }));
    Object.assign(this.boy, this.origins[0]);
    Object.assign(this.girl, this.origins[1]);
    this.cooldown = 0.35;
    this.stride = 0;
    this.holdingHands = false;
    this.handHoldBlend = 0;
    this.handSwingPhase = 0;
    this.group.visible = true;

    // Immediately sync visual meshes so there's zero 1-frame jump
    this.boyActor.update(this.boy.x, this.boy.z, this.boy.yaw, 0, 0, this.girl);
    this.girlActor.update(
      this.girl.x,
      this.girl.z,
      this.girl.yaw,
      0,
      0,
      this.boy,
    );
    this.boyActor.root.visible = this.girlActor.root.visible = false;
    this.onDoor?.(false);
    return true;
  }

  enterCar(loaded = new Map<string, Loaded>()): NearbyVehicle | null {
    if (
      this.phase !== "on_foot" ||
      this.cooldown > 0 ||
      !this.nearbyCar ||
      this.hop < 0.48
    )
      return null;
    const v = (this.boarding = this.nearbyCar);
    this.phase = "entering";
    this.clock = this.coffee = 0;
    this.origins = [{ ...this.boy }, { ...this.girl }];
    this.doors = ([-1, 1] as const).map((side) =>
      findSafeDoorSpot(v, side, (x, z) => this.isPointBlocked(x, z, loaded)),
    );
    return v;
  }
  // Door opens ahead of the body and latches behind the trailing foot.
  private get transfer() {
    return this.boarding?.kind === "parked" ? 0.33 : 0;
  }
  door(side: 0 | 1) {
    if (this.phase === "on_foot") return this.closing[side];
    const boarding = this.phase === "entering";
    if (!boarding && this.phase !== "exiting") return 0;
    const time = this.clock - side * 0.12 - this.transfer;
    const start = boarding ? 0.26 : 0,
      close = boarding ? 0.91 : 0.68;
    return (
      T.MathUtils.smoothstep(time, start, start + 0.32) *
      (1 - T.MathUtils.smoothstep(time, close, close + 0.32))
    );
  }
  seated(side: 0 | 1) {
    return (
      this.phase === "driving" ||
      (this.phase === "exiting" && this.clock < 0.23 + side * 0.12) ||
      (this.phase === "entering" &&
        this.clock >= 0.91 + side * 0.12 + this.transfer)
    );
  }
  private transition(dt: number) {
    const entering = this.phase === "entering";
    const before = this.clock;
    this.clock += dt;
    if (
      entering &&
      before < 0.59 &&
      this.clock >= 0.59 &&
      this.boarding?.kind === "parked"
    )
      this.onApproach?.(this.boarding);
    const latch = entering ? 1.21 + this.transfer : 0.98;
    if (before < latch && this.clock >= latch) this.onDoor?.(true);
    if (
      entering &&
      before < 0.26 + this.transfer &&
      this.clock >= 0.26 + this.transfer
    )
      this.onDoor?.(false);
    for (let i = 0; i < 2; i++) {
      const actor = i ? this.girlActor : this.boyActor,
        p = i ? this.girl : this.boy;
      const a = this.origins![i],
        b = this.doors![i];
      const delay = i * 0.12 + (entering ? 0 : 0.23);
      const t = T.MathUtils.smoothstep(
        this.clock,
        delay,
        delay + (entering ? 0.59 : 0.46),
      );
      p.x = a.x + (b.x - a.x) * t;
      p.z = a.z + (b.z - a.z) * t;
      if (entering) {
        // Cross to the opposite door around the rear bumper.
        const car = this.boarding!,
          cos = Math.cos(car.yaw),
          sin = Math.sin(car.yaw);
        const side = (q: XY) => (q.x - car.x) * cos + (q.z - car.z) * sin;
        if (side(a) * side(b) < 0) {
          const along = (p.z - car.z) * cos - (p.x - car.x) * sin;
          const rear =
            Math.max(0, 2.73 - along) * Math.min(1, t * 4, (1 - t) * 4);
          p.x -= sin * rear;
          p.z += cos * rear;
        }
      }
      if (entering)
        p.yaw +=
          angle(Math.atan2(b.x - a.x, a.z - b.z) - p.yaw) *
          Math.min(1, dt * 10);
      if (entering && this.clock - delay > 0.49)
        p.yaw += angle(this.boarding!.yaw - p.yaw) * Math.min(1, dt * 9);
      actor.root.visible = !this.seated(i ? 1 : 0);
      actor.update(
        p.x,
        p.z,
        p.yaw,
        Math.sin(t * Math.PI) * 2,
        dt,
        i ? this.boy : this.girl,
      );
      const crouch = entering
        ? T.MathUtils.smoothstep(this.clock - delay - this.transfer, 0.59, 0.91)
        : 1 - t;
      actor.root.position.y = this.ground - 0.43 * crouch;
      actor.leanIntoSeat(crouch);
      if (entering && this.clock - delay > 0.59) {
        const f = 0.76 * crouch;
        actor.root.position.x += (this.boarding!.x - p.x) * f;
        actor.root.position.z += (this.boarding!.z - p.z) * f;
      }
    }
    if (this.clock + 1e-8 >= (entering ? 1.35 + this.transfer : 1.12)) {
      if (entering) {
        const v = this.boarding!;
        this.reset();
        this.flash = 0.36;
        this.onBoard?.(v);
      } else this.phase = "on_foot";
    }
  }
  reset() {
    this.closing.fill(0);
    this.phase = "driving";
    this.boarding = undefined;
    this.coffee = this.blendTime = this.flash = this.cooldown = 0;
    this.hop = 1;
    this.group.visible = false;
    this.nearbyCar = null;
    this.nearbyVenue = null;
    this.holdingHands = false;
    this.handHoldBlend = 0;
    this.handSwingPhase = 0;
    this.touchMove.x = 0;
    this.touchMove.y = 0;
    this.touchSprint = false;
    this.lookDelta.x = 0;
    this.lookDelta.y = 0;
  }

  celebrateAtVenue() {
    // Turn gently toward each other for a warm coffee / hangout moment
    const toGirl = Math.atan2(
      this.girl.x - this.boy.x,
      -(this.girl.z - this.boy.z),
    );
    const toBoy = Math.atan2(
      this.boy.x - this.girl.x,
      -(this.boy.z - this.girl.z),
    );
    this.boy.yaw += angle(toGirl - this.boy.yaw) * 0.55;
    this.girl.yaw += angle(toBoy - this.girl.yaw) * 0.7;
    this.girlActor.triggerEmote(3.2);
    this.boyActor.triggerEmote(2.4);
  }

  private isPointBlocked(
    x: number,
    z: number,
    loaded: Map<string, Loaded>,
  ): boolean {
    if (
      x < this.bounds.minX + 1 ||
      x > this.bounds.maxX - 1 ||
      z < this.bounds.minZ + 1 ||
      z > this.bounds.maxZ - 1
    )
      return true;
    for (const { blocks } of loaded.values()) {
      const list = blocks.at({ x, z });
      if (!list) continue;
      for (const poly of list) {
        if (pointIn(poly, x, z)) return true;
        const hit = nearest(poly, { x, z });
        if (hit.distance < PLAYER_RADIUS) return true;
      }
    }
    return false;
  }

  resolveCollision(
    x: number,
    z: number,
    radius: number,
    loaded: Map<string, Loaded>,
    playerCar: { x: number; z: number; yaw: number },
    parked: readonly Driver[],
  ): { x: number; z: number } {
    let px = clamp(x, this.bounds.minX + 1, this.bounds.maxX - 1);
    let pz = clamp(z, this.bounds.minZ + 1, this.bounds.maxZ - 1);

    if (this.ground < 1.6)
      // Building polygons
      for (const { blocks } of loaded.values()) {
        const list = blocks.at({ x: px, z: pz });
        if (!list) continue;
        for (const poly of list) {
          const inside = pointIn(poly, px, pz);
          const hit = nearest(poly, { x: px, z: pz });
          if (inside || hit.distance < radius) {
            let nx = px - hit.x;
            let nz = pz - hit.z;
            const len = Math.hypot(nx, nz) || 1;
            nx /= len;
            nz /= len;
            if (inside) {
              nx = -nx;
              nz = -nz;
            }
            const push = inside
              ? hit.distance + radius + 0.04
              : radius - hit.distance;
            px += nx * push;
            pz += nz * push;
          }
        }
      }

    // Parked player car soft capsule (2 circles along car length for realistic shape)
    const sin = Math.sin(playerCar.yaw);
    const cos = Math.cos(playerCar.yaw);
    for (const offset of [-1.05, 1.05]) {
      const cx = playerCar.x + sin * offset;
      const cz = playerCar.z - cos * offset;
      const dx = px - cx;
      const dz = pz - cz;
      const d = Math.hypot(dx, dz);
      const minD = 0.96 + radius;
      if (d > 0.0001 && d < minD) {
        const push = minD - d;
        px += (dx / d) * push;
        pz += (dz / d) * push;
      }
    }

    // Street parked cars
    for (const v of parked) {
      if (v.detach === undefined && v.parked) continue;
      const dx = px - v.x;
      const dz = pz - v.z;
      const d = Math.hypot(dx, dz);
      const minD = (v.kind === "auto" ? 0.82 : 1.08) + radius;
      if (d > 0.0001 && d < minD) {
        const push = minD - d;
        px += (dx / d) * push;
        pz += (dz / d) * push;
      }
    }

    return { x: px, z: pz };
  }

  private localDecks: import("./mapData").Road[] = [];
  private deckX = Infinity;
  private deckZ = Infinity;
  private walkRoads(loaded: Map<string, Loaded>) {
    if (
      Math.abs(this.boy.x - this.deckX) + Math.abs(this.boy.z - this.deckZ) >
      10
    ) {
      this.deckX = this.boy.x;
      this.deckZ = this.boy.z;
      this.localDecks.length = 0;
      for (const { data } of loaded.values())
        for (const r of data.roads)
          if (r.heights && nearest(r.p, this.boy).distance < 25)
            this.localDecks.push(r);
    }
    return this.localDecks;
  }
  step(
    dt: number,
    input: OnFootInput,
    car: Vehicle,
    loaded: Map<string, Loaded>,
    trafficCars: readonly Driver[],
    parkedCars: readonly Driver[],
    atlas: Atlas,
  ) {
    this.flash = Math.max(0, this.flash - dt);
    for (let i = 0; i < 2; i++)
      this.closing[i] = Math.max(0, this.closing[i] - dt * 4);
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.lastBump = Math.max(0, this.lastBump - dt);
    if (!this.active) return;

    // Apply camera look (mouse drag / touch drag / keys)
    const lx = (input.lookX ?? 0) + this.lookDelta.x;
    const ly = (input.lookY ?? 0) + this.lookDelta.y;
    this.lookDelta.x = 0;
    this.lookDelta.y = 0;
    this.camYaw = angle(this.camYaw + lx);
    this.camPitch = clamp(this.camPitch + ly, -0.05, 0.68);

    // Combine keyboard + mobile virtual joystick
    let mx = clamp(input.moveX + this.touchMove.x, -1, 1);
    let my = clamp(input.moveY + this.touchMove.y, -1, 1);
    const mag = Math.hypot(mx, my);
    if (mag > 1) {
      mx /= mag;
      my /= mag;
    }

    if (this.canCancel && mag > 0.08) this.cancel();
    if (this.phase === "entering" || this.phase === "exiting") {
      this.transition(dt);
      return;
    }
    if (mag > 0.08) this.coffee = 0;
    this.coffee = Math.max(0, this.coffee - dt);
    if (this.coffee > 0) this.camYaw += dt * 0.47;
    const sprinting =
      (input.sprint || this.touchSprint) && !this.tired && mag > 0.08;
    this.stamina = clamp(
      this.stamina + dt * (sprinting ? -1 / 14 : 1 / 5),
      0,
      1,
    );
    if (!this.stamina) this.tired = true;
    else if (this.stamina > 0.28) this.tired = false;
    if (this.hop < 0.48 && this.hop + dt >= 0.48) this.onLand?.();
    this.hop += dt;
    this.idle = mag > 0.08 ? 0 : this.idle + dt;
    if (this.idle > 4 && dist(this.boy, this.girl) < 2) {
      this.celebrateAtVenue();
      this.idle = -4;
    }
    this.bank *= Math.exp(-dt * 7);
    const maxSpeed = sprinting ? SPRINT_SPEED : WALK_SPEED;

    const resolve = (x: number, z: number, r: number) =>
      this.resolveCollision(x, z, r, loaded, car, parkedCars);

    const previousX = this.boy.x,
      previousZ = this.boy.z;
    if (mag > 0.08) {
      // Camera-relative movement: +my is forward along camYaw, +mx is right
      const sin = Math.sin(this.camYaw);
      const cos = Math.cos(this.camYaw);
      const wx = sin * my + cos * mx;
      const wz = -cos * my + sin * mx;
      const targetSpeed = maxSpeed * Math.min(1, mag);
      this.boy.speed += (targetSpeed - this.boy.speed) * Math.min(1, dt * 9);

      const targetYaw = Math.atan2(wx, -wz);
      const turn = angle(targetYaw - this.boy.yaw);
      this.bank -= clamp(turn, -1, 1) * dt * this.boy.speed * 0.18;
      this.boy.yaw += turn * (1 - Math.exp(-dt * 11));

      const nx = this.boy.x + Math.sin(this.boy.yaw) * this.boy.speed * dt;
      const nz = this.boy.z + -Math.cos(this.boy.yaw) * this.boy.speed * dt;
      const hit = resolve(nx, nz, PLAYER_RADIUS);
      this.boy.x = hit.x;
      this.boy.z = hit.z;

      // Footstep cadence synced to real distance walked
      this.stride += this.boy.speed * dt;
      const stepDist = sprinting ? 1.25 : 0.82;
      if (this.hop >= 0.48 && this.stride >= stepDist) {
        this.stride -= stepDist;
        this.onFootstep?.(sprinting);
      }
    } else {
      this.boy.speed += (0 - this.boy.speed) * Math.min(1, dt * 11);
      const stop = resolve(
        this.boy.x + Math.sin(this.boy.yaw) * this.boy.speed * dt,
        this.boy.z - Math.cos(this.boy.yaw) * this.boy.speed * dt,
        PLAYER_RADIUS,
      );
      Object.assign(this.boy, stop);
      if (this.boy.speed < 0.04) this.boy.speed = 0;
    }

    const deck = deckAt(this.walkRoads(loaded), this.boy, this.boy.yaw);
    if (
      this.ground > 0.6 &&
      (deck.y === 0 || Math.abs(deck.d) > deck.width + 4.9)
    ) {
      this.boy.x = previousX;
      this.boy.z = previousZ;
    } else this.boy.y = this.ground = deck.y;
    // Moving traffic interaction: brake / nudge if player steps into a moving vehicle
    for (const v of trafficCars) {
      if (Math.abs(this.ground - (v.y ?? 0)) > 2) continue;
      const dx = this.boy.x - v.x;
      const dz = this.boy.z - v.z;
      const d = Math.hypot(dx, dz);
      const hitR =
        (v.kind === "bus" ? 1.7 : v.kind === "bike" ? 0.85 : 1.35) +
        PLAYER_RADIUS;
      if (d < hitR && d > 0.001) {
        const push = hitR - d + 0.15;
        const pushed = resolve(
          this.boy.x + (dx / d) * push,
          this.boy.z + (dz / d) * push,
          PLAYER_RADIUS,
        );
        this.boy.x = pushed.x;
        this.boy.z = pushed.z;
        v.speed = Math.min(v.speed, 1.5);
        if (this.lastBump <= 0) {
          this.lastBump = 0.7;
          this.onTrafficBump?.();
        }
      } else if (d < 9) {
        // Gentle GTA politeness: oncoming traffic slows slightly if player stands right ahead
        const fx = Math.sin(v.yaw);
        const fz = -Math.cos(v.yaw);
        const ahead = dx * fx + dz * fz;
        const lateral = Math.abs(dx * fz - dz * fx);
        if (ahead > 0.5 && ahead < 8.5 && lateral < 1.8) {
          v.brake = true;
          if (v.speed > 1 && this.lastBump <= 0) {
            this.lastBump = 3;
            this.onChirp?.();
          }
          v.speed = Math.max(0, v.speed - 9 * dt);
        }
      }
    }

    this.avoid?.(this.boy);
    // Guide the passenger around the bonnet or boot before rejoining.
    const sn = Math.sin(car.yaw),
      cs = Math.cos(car.yaw);
    const gx = this.girl.x - car.x,
      gz = this.girl.z - car.z,
      bx = this.boy.x - car.x,
      bz = this.boy.z - car.z;
    const lateral = gx * cs + gz * sn,
      along = gx * sn - gz * cs;
    if (
      lateral * (bx * cs + bz * sn) < 0 &&
      Math.abs(along) < 2.78 &&
      Math.abs(lateral) < 2.4
    ) {
      const end = (bx * sn - bz * cs < -0.25 ? -1 : 1) * 2.62;
      const offset =
        Math.sign(lateral) * (Math.abs(along) > 2 ? -0.94 : 1.12) - 0.56;
      stepCompanionAI(
        this.girl,
        {
          x: car.x + sn * end + cs * offset,
          z: car.z - cs * end + sn * offset,
          yaw: car.yaw,
          speed: 2.65,
        },
        dt,
        resolve,
      );
    } else stepCompanionAI(this.girl, this.boy, dt, resolve);

    // Update 3D skeletal actors
    this.boyActor.update(
      this.boy.x,
      this.boy.z,
      this.boy.yaw,
      this.boy.speed,
      dt,
      this.girl,
    );
    this.girlActor.update(
      this.girl.x,
      this.girl.z,
      this.girl.yaw,
      this.girl.speed,
      dt,
      this.boy,
    );

    const arc = (time: number) => {
      const u = clamp(time / 0.48, 0, 1);
      return 2.48 * u * (1 - u);
    };
    this.boyActor.root.position.y = this.ground + arc(this.hop);
    this.girlActor.root.position.y = this.ground + arc(this.hop - 0.15);
    this.boyActor.root.rotation.z = this.bank;
    // Hold hands smoothly when strolling side-by-side without Shift (release when jogging or stopped)
    const pairDx = this.girl.x - this.boy.x;
    const pairDz = this.girl.z - this.boy.z;
    const pairDist = Math.hypot(pairDx, pairDz);
    const aligned =
      this.hop > 0.63 && Math.abs(angle(this.boy.yaw - this.girl.yaw)) < 0.75;
    const wantHold =
      !sprinting &&
      this.boy.speed > 0.15 &&
      this.boy.speed < 2.55 &&
      this.girl.speed < 2.65 &&
      pairDist >= 0.46 &&
      pairDist <= 1.05 &&
      aligned;
    const blendRate = wantHold ? 3.8 : 4.5;
    this.handHoldBlend = clamp(
      this.handHoldBlend + (wantHold ? 1 : -1) * dt * blendRate,
      0,
      1,
    );
    this.holdingHands = this.handHoldBlend > 0.5;

    if (this.handHoldBlend > 0.005) {
      this.handSwingPhase += dt * (2.5 + this.boy.speed * 1.9);
      const bSin = Math.sin(this.boy.yaw);
      const bCos = Math.cos(this.boy.yaw);
      const fwdX = bSin;
      const fwdZ = -bCos;
      const sideDot = pairDx * bCos + pairDz * bSin;
      const boySide: "left" | "right" = sideDot >= 0 ? "right" : "left";
      const girlSide: "left" | "right" = sideDot >= 0 ? "left" : "right";

      if (!this.boyActor.getShoulderWorld(boySide, this.boyShoulder)) {
        const s = boySide === "right" ? 1 : -1;
        this.boyShoulder.set(
          this.boy.x + bCos * s * 0.21,
          1.45,
          this.boy.z + bSin * s * 0.21,
        );
      }
      if (!this.girlActor.getShoulderWorld(girlSide, this.girlShoulder)) {
        const s = girlSide === "right" ? 1 : -1;
        this.girlShoulder.set(
          this.girl.x + Math.cos(this.girl.yaw) * s * 0.17,
          1.34,
          this.girl.z + Math.sin(this.girl.yaw) * s * 0.17,
        );
      }

      // Direction from boy shoulder toward girl shoulder (horizontal)
      const sDx = this.girlShoulder.x - this.boyShoulder.x;
      const sDz = this.girlShoulder.z - this.boyShoulder.z;
      const sLen = Math.hypot(sDx, sDz) || 1;
      const nx = sDx / sLen;
      const nz = sDz / sLen;

      // Shared palm clasp point right between their hips with gentle strolling sway
      const swing = Math.sin(this.handSwingPhase) * 0.075;
      this.claspPos
        .addVectors(this.boyShoulder, this.girlShoulder)
        .multiplyScalar(0.5);
      this.claspPos.x += fwdX * (0.07 + swing);
      this.claspPos.z += fwdZ * (0.07 + swing);
      this.claspPos.y =
        (this.boyShoulder.y + this.girlShoulder.y) * 0.5 -
        0.51 +
        Math.abs(swing) * 0.22;

      // Place each wrist naturally above the palm clasp so palms (Middle1) touch cleanly
      // while both elbows keep a relaxed, twist-free anatomical bend
      this.boyHandTarget.set(
        this.claspPos.x - nx * 0.015 - fwdX * 0.015,
        this.claspPos.y + 0.09,
        this.claspPos.z - nz * 0.015 - fwdZ * 0.015,
      );
      this.girlHandTarget.set(
        this.claspPos.x + nx * 0.015 - fwdX * 0.015,
        this.claspPos.y + 0.075,
        this.claspPos.z + nz * 0.015 - fwdZ * 0.015,
      );

      // Clean backward elbow pole (pure anatomical elbow flexion behind each shoulder)
      this.boyPole.set(-fwdX + nx * 0.15, -0.1, -fwdZ + nz * 0.15);
      this.girlPole.set(-fwdX - nx * 0.15, -0.1, -fwdZ - nz * 0.15);

      this.boyActor.applyHandHold(
        boySide,
        this.boyHandTarget,
        this.boyPole,
        this.handHoldBlend,
      );
      this.girlActor.applyHandHold(
        girlSide,
        this.girlHandTarget,
        this.girlPole,
        this.handHoldBlend,
      );
    }

    // Detect nearby enterable vehicle (own car first, then nearby parked cars)
    let closest: NearbyVehicle | null = null;
    const playerCarDist = dist(this.boy, car);
    if (playerCarDist <= 3.7 && Math.abs(this.ground - car.y) < 1) {
      closest = {
        kind: "player",
        label: "Your Car",
        x: car.x,
        z: car.z,
        yaw: car.yaw,
        distance: playerCarDist,
      };
    }
    for (const v of parkedCars) {
      if (this.ground > 1 || !v.parked || !v.detach) continue;
      const d = dist(this.boy, v);
      if (d <= 3.3 && (!closest || d < closest.distance - 0.35)) {
        closest = {
          kind: "parked",
          label: v.kind === "auto" ? "Street Auto" : "Parked Car",
          driver: v,
          x: v.x,
          z: v.z,
          yaw: v.yaw,
          distance: d,
        };
      }
    }
    this.nearbyCar = closest;

    // Detect nearby Cafe Narwaria / Bengaluru venues / landmarks for GTA-style street interact
    let venue: NearbyVenue | null = null;
    let bestVenueDist = 14;
    const cafeDist = Math.hypot(
      this.boy.x - CAFE_NARWARIA_SPOT.x,
      this.boy.z - CAFE_NARWARIA_SPOT.z,
    );
    if (cafeDist < bestVenueDist) {
      bestVenueDist = cafeDist;
      venue = {
        name: CAFE_NARWARIA_SPOT.name,
        action: "Grab Coffee at Cafe Narwaria",
        x: CAFE_NARWARIA_SPOT.x,
        z: CAFE_NARWARIA_SPOT.z,
        isCafeNarwaria: true,
      };
    }
    for (const club of nightlife) {
      const [x1, z1, x2, z2] = club.edge;
      const vx = (x1 + x2) * 0.5;
      const vz = (z1 + z2) * 0.5;
      const d = Math.hypot(this.boy.x - vx, this.boy.z - vz);
      if (!venue?.isCafeNarwaria && d < bestVenueDist) {
        bestVenueDist = d;
        venue = {
          name: club.name,
          action: `Visit ${club.name}`,
          x: vx,
          z: vz,
          isCafeNarwaria: false,
        };
      }
    }
    if (!venue) {
      for (const hub of atlas.manifest.heroes) {
        const d = dist(this.boy, hub);
        if (d < 12 && d < bestVenueDist) {
          bestVenueDist = d;
          venue = {
            name: hub.name,
            action: `Explore ${hub.name}`,
            x: hub.x,
            z: hub.z,
            isCafeNarwaria: false,
          };
        }
      }
    }
    this.nearbyVenue = venue;
  }

  // Third-person couple-aware 360-degree orbit camera with wall clip-prevention
  positionCamera(
    camera: T.PerspectiveCamera,
    loaded: Map<string, Loaded>,
    dt: number,
    snap = false,
  ) {
    const sin = Math.sin(this.camYaw);
    const cos = Math.cos(this.camYaw);
    // Center smoothly on the couple midpoint (70% boy / 30% girl) when close so both stay
    // framed cleanly from EVERY 360° angle (behind, front face-on, left, right, high)
    const coupleDist = Math.hypot(
      this.girl.x - this.boy.x,
      this.girl.z - this.boy.z,
    );
    const pairBlend = coupleDist < 3.6 ? 0.32 * (1 - coupleDist / 4.2) : 0;
    const lookX = this.boy.x + (this.girl.x - this.boy.x) * pairBlend;
    const lookY = this.ground + 1.44;
    const lookZ = this.boy.z + (this.girl.z - this.boy.z) * pairBlend;

    const maxDist = 3.15 - 0.65 * Math.sin((this.coffee * Math.PI) / 3);
    const horiz = Math.cos(this.camPitch) * maxDist;
    const height = Math.sin(this.camPitch) * maxDist + 0.48;

    // Pull camera forward if behind a building wall
    let safeT = 1;
    const dirX = -sin * horiz;
    const dirZ = cos * horiz;
    for (let i = 1; i <= 6; i++) {
      const t = i / 6;
      const sx = lookX + dirX * t;
      const sz = lookZ + dirZ * t;
      if (this.isPointBlocked(sx, sz, loaded)) {
        safeT = Math.max(0.32, (i - 1) / 6);
        break;
      }
    }

    const targetPos = new T.Vector3(
      lookX + dirX * safeT,
      Math.max(0.55, lookY + height * safeT),
      lookZ + dirZ * safeT,
    );
    if (snap) camera.position.copy(targetPos);
    else camera.position.lerp(targetPos, Math.min(1, dt * 12));

    camera.fov += (55 - camera.fov) * Math.min(1, dt * 8);
    camera.updateProjectionMatrix();
    camera.lookAt(lookX, lookY - 0.14, lookZ);
  }

  dispose() {
    this.boyActor.dispose();
    this.girlActor.dispose();
    this.group.parent?.remove(this.group);
  }
}
