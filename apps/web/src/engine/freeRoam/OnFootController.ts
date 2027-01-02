import { takeover, stage } from "./VehicleHijack";
import { fight, MeleeCombatSystem } from "./MeleeCombatSystem";
import { Recovery, impulse } from "./GroundedPhysics";
import { rooms, roomAt, DRIVEWAY, type Room } from "./Safehouse";
import {
  GirlHomeRoutine,
  HOME_SPOTS,
  resolveHomePrompt,
  toWorld,
  type BoyHomeActivity,
  type HomeActionKind,
} from "./HomeLife";
import {
  FRONT_DOOR_INSIDE,
  FRONT_DOOR_OUTSIDE,
  HOME,
  PORCH,
  setHomeInteriorVisible,
} from "./SharedHome";
import { fleet, portal } from "./FleetProfile";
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
import {
  TRAFFIC_VEHICLE_SPECS,
  selectTrafficGlbSlot,
  type TrafficGlbSlot,
} from "./Traffic";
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
  stroll?: boolean;
  lookX?: number; // radians delta
  lookY?: number; // radians delta
};

export type ParkedWorldVehicle =
  | {
      kind: "personal";
      label: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
    }
  | {
      kind: "abandoned";
      id: number;
      slot: TrafficGlbSlot;
      label: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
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
      kind: "personal";
      label: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
      distance: number;
    }
  | {
      kind: "abandoned";
      id: number;
      slot: TrafficGlbSlot;
      label: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
      distance: number;
    }
  | {
      kind: "parked" | "traffic";
      label: string;
      slot: TrafficGlbSlot;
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
  homeAction?: HomeActionKind;
};

const WALK_SPEED = 2.75;
const SPRINT_SPEED = 6;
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
  onPullOut?: (v: NearbyVehicle) => void;
  onApproach?: (v: NearbyVehicle) => void;
  onBoard?: (v: NearbyVehicle) => void;
  onHomeDoor?: (action: "enter" | "exit") => void;
  onHomeCoffeeReady?: () => void;
  onChirp?: () => void;
  onLand?: () => void;
  avoid?: (p: XY) => void;
  stamina = 1;
  private tired = false;
  private hop = 1;
  private attack = 0;
  readonly melee = new MeleeCombatSystem();
  readonly recovery = new Recovery();
  readonly partnerRecovery = new Recovery();
  touchGuard = false;
  onAim?: (p: XY, yaw: number) => number;
  evade() {
    if (
      this.phase !== "on_foot" ||
      this.room ||
      this.attack ||
      this.hop < 0.72 ||
      this.recovery.remaining ||
      !this.melee.evade()
    )
      return;
    this.handHoldBlend = 0;
    this.vx = -8 * Math.sin(this.camYaw);
    this.vz = 8 * Math.cos(this.camYaw);
  }
  private leftJab = false;
  get nextFighter() {
    return !this.leftJab;
  }
  private facing = 0;
  private atHome = 0;
  private homeDoorCooldown = 0;
  insideHome = false;
  boyActivity: BoyHomeActivity = "roaming";
  private boyActivityTimer = 0;
  private boyActivityBlend = 0;
  private boySipTimer = 0;
  readonly girlRoutine = new GirlHomeRoutine();
  get canAskGirlCoffee() {
    return (
      this.insideHome &&
      !this.girlRoutine.requestedByBoy &&
      this.girlRoutine.activity !== "making_coffee" &&
      this.girlRoutine.activity !== "serving_coffee"
    );
  }
  enterHomeInterior() {
    this.insideHome = true;
    this.homeDoorCooldown = 1.0;
    this.scene = undefined;
    this.boyActivity = "roaming";
    this.boyActivityTimer = 0;
    this.boyActivityBlend = 0;
    this.boySipTimer = 0;
    this.atHome = this.coffee = 0;
    this.holdingHands = false;
    this.handHoldBlend = 0;
    this.vx = this.vz = 0;
    this.boy.x = FRONT_DOOR_INSIDE.x;
    this.boy.z = FRONT_DOOR_INSIDE.z;
    this.boy.yaw = Math.PI;
    this.boy.speed = 0;
    this.girl.x = FRONT_DOOR_INSIDE.x + 0.65;
    this.girl.z = FRONT_DOOR_INSIDE.z + 0.15;
    this.girl.yaw = Math.PI;
    this.girl.speed = 0;
    this.girlRoutine.reset(this.girl);
    this.camYaw = Math.PI;
    this.camPitch = 0.22;
    setHomeInteriorVisible(true);
    this.boyActor.update(this.boy.x, this.boy.z, this.boy.yaw, 0, 0, this.girl);
    this.girlActor.update(this.girl.x, this.girl.z, this.girl.yaw, 0, 0, this.boy);
  }
  exitHomeInterior() {
    this.insideHome = false;
    this.homeDoorCooldown = 1.0;
    this.scene = undefined;
    this.boyActivity = "roaming";
    this.boyActivityTimer = 0;
    this.boyActivityBlend = 0;
    this.boySipTimer = 0;
    this.atHome = this.coffee = 0;
    this.vx = this.vz = 0;
    this.boy.x = FRONT_DOOR_OUTSIDE.x;
    this.boy.z = FRONT_DOOR_OUTSIDE.z;
    this.boy.yaw = 0;
    this.boy.speed = 0;
    this.girl.x = FRONT_DOOR_OUTSIDE.x + 0.68;
    this.girl.z = FRONT_DOOR_OUTSIDE.z + 0.15;
    this.girl.yaw = 0;
    this.girl.speed = 0;
    this.camYaw = 0;
    this.camPitch = 0.2;
    setHomeInteriorVisible(false);
    this.boyActor.update(this.boy.x, this.boy.z, this.boy.yaw, 0, 0, this.girl);
    this.girlActor.update(this.girl.x, this.girl.z, this.girl.yaw, 0, 0, this.boy);
  }
  standUpBoy() {
    if (this.boyActivity === "sitting_sofa") {
      const exit = toWorld(HOME_SPOTS.sofaExitBoy);
      this.boy.x = exit.x;
      this.boy.z = exit.z;
      this.boy.yaw = HOME_SPOTS.sofaExitBoy.yaw;
    } else if (this.boyActivity === "lying_bed") {
      const exit = toWorld(HOME_SPOTS.bedExitBoy);
      this.boy.x = exit.x;
      this.boy.z = exit.z;
      this.boy.yaw = HOME_SPOTS.bedExitBoy.yaw;
    }
    this.boyActivity = "roaming";
    this.boyActivityTimer = 0;
    this.boyActivityBlend = 0;
    this.boySipTimer = 0;
    this.vx = this.vz = this.boy.speed = 0;
  }
  sitBoyOnSofa() {
    if (!this.insideHome) return;
    const spot = toWorld(HOME_SPOTS.sofaBoy);
    this.boy.x = spot.x;
    this.boy.z = spot.z;
    this.boy.yaw = HOME_SPOTS.sofaBoy.yaw;
    this.boy.speed = 0;
    this.vx = this.vz = 0;
    this.boyActivity = "sitting_sofa";
    this.boyActivityTimer = 0;
    this.boyActivityBlend = 0;
    this.stamina = 1;
    this.tired = false;
  }
  lieBoyOnBed() {
    if (!this.insideHome) return;
    const spot = toWorld(HOME_SPOTS.bedBoy);
    this.boy.x = spot.x;
    this.boy.z = spot.z;
    this.boy.yaw = HOME_SPOTS.bedBoy.yaw;
    this.boy.speed = 0;
    this.vx = this.vz = 0;
    this.boyActivity = "lying_bed";
    this.boyActivityTimer = 0;
    this.boyActivityBlend = 0;
    this.boySipTimer = 0;
    this.stamina = 1;
    this.tired = false;
  }
  makeBoyCoffee() {
    if (!this.insideHome) return;
    const spot = toWorld(HOME_SPOTS.kitchenBoy);
    this.boy.x = spot.x;
    this.boy.z = spot.z;
    this.boy.yaw = HOME_SPOTS.kitchenBoy.yaw;
    this.boy.speed = 0;
    this.vx = this.vz = 0;
    this.boyActivity = "making_coffee";
    this.boyActivityTimer = 0;
    this.boyActivityBlend = 0;
    this.boySipTimer = 0;
  }
  giveBoyCoffee() {
    this.stamina = 1;
    this.tired = false;
    if (!this.insideHome) return;
    if (this.boyActivity === "sitting_sofa") {
      // Enjoy sipping coffee right on the sofa!
      this.boySipTimer = 6.0;
    } else if (this.boyActivity === "roaming") {
      this.vx = this.vz = this.boy.speed = 0;
      this.boyActivity = "drinking_coffee";
      this.boyActivityTimer = 0;
      this.boyActivityBlend = 1;
    }
  }
  askGirlForCoffee(): boolean {
    if (!this.insideHome) return false;
    return this.girlRoutine.requestCoffee(this.girl);
  }
  handsEnabled = true;
  scene?: Room;
  private elapsed = 0;
  private cameraTarget = new T.Vector3();
  get room() {
    return this.ground < 1
      ? roomAt(this.boy.x - PORCH.x, this.boy.z - PORCH.z)
      : undefined;
  }
  get canHold() {
    return (
      this.phase === "on_foot" &&
      !this.attack &&
      !this.scene &&
      this.boy.speed < 3.3 &&
      dist(this.boy, this.girl) < 1.6
    );
  }
  standUp() {
    if (this.scene && this.elapsed > 0.4 && this.active) {
      const seat = this.scene !== "kitchen",
        spot = rooms[this.scene];
      const x = PORCH.x + spot.x - (seat ? 0 : 0.22),
        z = PORCH.z + spot.z - (seat ? 0.65 : 0);
      this.boy.x = x - (seat ? 0.36 : 0);
      this.girl.x = x + (seat ? 0.36 : 0);
      this.boy.z = z - (seat ? 0 : 0.39);
      this.girl.z = z + (seat ? 0 : 0.39);
      this.boy.yaw = this.girl.yaw = this.camYaw = seat ? 0 : Math.PI / 2;
    }
    this.scene = undefined;
    this.atHome = this.coffee = 0;
    this.elapsed = 0;
  }
  private together(dt: number) {
    if (!this.scene) return;
    this.elapsed += dt;
    const t = this.elapsed,
      seat = this.scene !== "kitchen",
      spot = rooms[this.scene];
    const x = PORCH.x + spot.x,
      z = PORCH.z + spot.z;
    const w = Math.min(1, t * 1.6);
    for (let i = 0; i < 2; i++) {
      const a = i ? this.girlActor : this.boyActor,
        body = i ? this.girl : this.boy;
      const side = i ? 1 : -1;
      const tx = x + (seat ? side * 0.285 : 0),
        tz = z + (seat ? 0 : side * 0.39);
      const yaw = seat ? -side * 0.08 : Math.PI / 2 - side * 0.32;
      a.update(
        body.x + (tx - body.x) * w,
        body.z + (tz - body.z) * w,
        body.yaw + angle(yaw - body.yaw) * w,
        0,
        dt,
      );
      a.relax(
        w * w * (3 - 2 * w),
        this.scene === "bedroom" ? 0.91 : seat ? 0.66 : 0,
        t,
      );
    }
    if (seat) {
      if (this.girlActor.getShoulderWorld("right", this.boyHandTarget)) {
        this.boyHandTarget.y += 0.03;
        this.boyHandTarget.x -= 0.09;
        this.boyHandTarget.z += 0.025;
        this.boyActor.applyHandHold(
          "right",
          this.boyHandTarget,
          this.boyPole.set(0, -0.3, 1),
          w,
        );
      }
      this.girlActor.applyHandHold(
        "left",
        this.girlHandTarget.set(
          x - 0.11,
          this.scene === "bedroom" ? 1.03 : 0.77,
          z - 0.32,
        ),
        this.girlPole.set(0.3, -1, 0),
        w,
      );
    } else {
      const pour = 0.5 + 0.5 * Math.sin(t * 1.8);
      this.boyActor.applyHandHold(
        "right",
        this.boyHandTarget.set(x + 0.7, 1.12 + pour * 0.22, z - 0.13),
        this.boyPole.set(-1, -0.6, 0),
        w,
      );
      this.girlActor.applyHandHold(
        "left",
        this.girlHandTarget.set(x + 0.69, 1.14, z + 0.12),
        this.girlPole.set(-1, -0.6, 0),
        w,
      );
    }
  }
  onStrike?: (p: XY, yaw: number, power: number, reach: number) => boolean;
  onSwing?: (heavy: boolean) => void;
  private stanceBlend = 0;
  startStrike(partner: boolean, heavy = false) {
    if (
      this.insideHome ||
      this.room ||
      this.recovery.remaining ||
      this.melee.dodge > 0
    )
      return false;
    if (this.attack > 0 && this.attack <= fight.buffer) {
      this.melee.queued = Number(partner) + 2 * Number(heavy);
      return true;
    }
    const cost = this.melee.tier.staminaCost;
    if (
      this.phase !== "on_foot" ||
      this.attack > 0 ||
      this.coffee > 0 ||
      this.hop < 0.72 ||
      this.ground > 1.4 ||
      this.stamina < cost
    )
      return false;
    this.leftJab = partner;
    this.melee.begin(heavy, partner);
    this.onSwing?.(this.melee.heavy || this.melee.move === "kick");
    this.facing =
      this.onAim?.(partner ? this.girl : this.boy, this.camYaw) ?? this.camYaw;
    this.attack = this.melee.duration;
    if (!partner && this.facing !== this.camYaw) {
      this.vx = Math.sin(this.facing) * 4.4;
      this.vz = -Math.cos(this.facing) * 4.4;
    }
    this.stamina = Math.max(0, this.stamina - cost);
    this.handHoldBlend = 0;
    this.idle = 0;
    return true;
  }
  restAtHome() {
    if (this.phase !== "on_foot" || this.attack > 0 || this.hop < 0.72) return;
    this.stamina = 1;
    this.tired = false;
    this.melee.reset();
    this.touchGuard = this.touchSprint = false;
    this.scene = this.room;
    this.elapsed = 0;
    this.vx = this.vz = this.boy.speed = this.girl.speed = 0;
    this.handHoldBlend = 0;
    this.holdingHands = false;
    this.atHome = this.coffee = 3.6;
    this.idle = 0;
  }
  private idle = 0;
  coffee = 0;
  ground = 0;
  flash = 0;
  private bank = 0;
  private partnerBank = 0;
  private vx = 0;
  private vz = 0;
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
    if (
      this.phase === "on_foot" &&
      this.hop >= 0.73 &&
      !this.attack &&
      !this.atHome
    ) {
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
    return (
      this.phase === "entering" &&
      stage(this.clock, this.boarding?.kind === "traffic") === "approach"
    );
  }
  cancel() {
    if (this.canCancel) {
      this.closing = [this.door(0), this.door(1)];
      this.phase = "on_foot";
      this.releaseTraffic();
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
  slot?: TrafficGlbSlot;
  private get approaching() {
    if (!this.boarding || this.boarding.kind === "player") return this.slot;
    if (this.boarding.kind === "personal") return undefined;
    return this.boarding.slot;
  }
  private releaseTraffic() {
    if (this.boarding?.kind === "traffic") {
      this.boarding.driver.boarding = false;
      this.boarding.driver.brake = false;
    }
  }
  playerVehicleLabel = "Your Car";
  playerVehicleReach = 3.7;
  holdingHands = false;
  handHoldBlend = 0;

  private stride = 0;
  private handSwingPhase = 0;
  private lastBump = 0;
  private cooldown = 0;
  private manualLookHold = 0;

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

  coasting = false;
  bail(car: Vehicle, loaded: Map<string, Loaded>) {
    if (
      this.active ||
      this.cooldown > 0 ||
      Math.abs(car.speedMs) < takeover.bail ||
      car.y > 1.4
    )
      return false;
    if (!this.exitCar(car, loaded, true)) return false;
    this.coasting = true;
    this.phase = "on_foot";
    this.boyActor.root.visible = this.girlActor.root.visible = true;
    Object.assign(this.boy, this.doors![0]);
    Object.assign(this.girl, this.doors![1]);
    const x = Math.sin(car.yaw),
      z = -Math.cos(car.yaw),
      s = Math.sign(car.forwardSpeedKmh) || 1;
    this.recovery.impact(x * s - Math.cos(car.yaw) * 0.45, z * s - x * 0.45, 7);
    this.partnerRecovery.impact(
      x * s + Math.cos(car.yaw) * 0.45,
      z * s + x * 0.45,
      6,
    );
    this.melee.hit(Math.min(32, Math.abs(car.speedMs) * 1.3));
    this.cooldown = 1.9;
    return true;
  }
  canExit(car: Vehicle) {
    return !this.active && this.cooldown <= 0 && Math.abs(car.speedKmh) <= 14;
  }

  exitCar(car: Vehicle, loaded: Map<string, Loaded>, bailing = false): boolean {
    if (!bailing && !this.canExit(car)) return false;

    const blocked = (x: number, z: number) => this.isPointBlocked(x, z, loaded);
    const boySpot = this.slot
      ? portal(car, this.slot, -1, blocked)
      : findSafeDoorSpot(car, -1, blocked);
    const girlSpot = this.slot
      ? portal(car, this.slot, 1, blocked)
      : findSafeDoorSpot(car, 1, blocked);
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
    this.manualLookHold = 0;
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
    if (this.slot) {
      const [x, z, other, back] = fleet[this.slot].doors;
      this.origins = [z, back].map((depth, i) => ({
        x: car.x + cos * (i ? other : x) * 0.55 - sin * depth,
        z: car.z + sin * (i ? other : x) * 0.55 + cos * depth,
      }));
      Object.assign(this.boy, this.origins[0]);
      Object.assign(this.girl, this.origins[1]);
    }
    this.cooldown = this.openRide ? 0.25 : 0.35;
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
    if (!this.openRide) this.onDoor?.(false);
    return true;
  }

  enterCar(loaded = new Map<string, Loaded>()): NearbyVehicle | null {
    if (
      this.phase !== "on_foot" ||
      this.cooldown > 0 ||
      !this.nearbyCar ||
      this.attack > 0 ||
      this.atHome > 0 ||
      this.hop < 0.56
    )
      return null;
    if (
      this.coasting ||
      this.recovery.remaining ||
      (this.nearbyCar.kind === "traffic" &&
        Math.abs(this.nearbyCar.driver.speed) > takeover.maxSpeed)
    )
      return null;
    this.handHoldBlend = 0;
    this.holdingHands = false;
    const v = (this.boarding = this.nearbyCar);
    if (v.kind === "traffic") {
      v.driver.boarding = true;
      v.driver.speed = 0;
      v.driver.brake = true;
    }
    this.phase = "entering";
    this.vx = this.vz = 0;
    this.clock = this.coffee = 0;
    this.origins = [{ ...this.boy }, { ...this.girl }];
    this.doors = ([-1, 1] as const).map((side) =>
      this.approaching
        ? portal(v, this.approaching, side, (x, z) =>
            this.isPointBlocked(x, z, loaded),
          )
        : findSafeDoorSpot(v, side, (x, z) =>
            this.isPointBlocked(x, z, loaded),
          ),
    );
    return v;
  }
  // Door opens ahead of the body and latches behind the trailing foot.
  private get transfer() {
    if (
      (this.boarding?.kind === "traffic" ||
        this.boarding?.kind === "abandoned") &&
      (this.boarding.slot === "bike" ||
        this.boarding.slot === "scooter" ||
        this.boarding.slot === "auto")
    ) {
      return 0.1;
    }
    return this.boarding && this.boarding.kind !== "player" ? 0.33 : 0;
  }
  private get openRide() {
    const s = this.approaching;
    return s === "auto" || s === "bike" || s === "scooter";
  }
  door(side: 0 | 1) {
    if (this.openRide) return 0;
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
    this.clock +=
      dt * (this.openRide ? (this.approaching === "auto" ? 2.6 : 3.2) : 1);
    if (entering && this.boarding?.kind === "traffic") {
      // Keep the hijacked traffic vehicle halted while Dante & Layla walk up to it
      this.boarding.driver.speed = 0;
      this.boarding.driver.brake = true;
      this.boarding.x = this.boarding.driver.x;
      this.boarding.z = this.boarding.driver.z;
      this.boarding.yaw = this.boarding.driver.yaw;
    }
    if (
      entering &&
      this.boarding?.kind === "traffic" &&
      before < takeover.eject &&
      this.clock >= takeover.eject
    ) {
      this.boyActor.triggerEmote(0.5);
      this.onPullOut?.(this.boarding);
    }
    if (
      entering &&
      before < takeover.board &&
      this.clock >= takeover.board &&
      this.boarding &&
      this.boarding.kind !== "player"
    )
      this.onApproach?.(this.boarding);
    const latch = entering
      ? this.openRide
        ? 0.85
        : 1.21 + this.transfer
      : 0.98;
    if (!this.openRide && before < latch && this.clock >= latch)
      this.onDoor?.(true);
    if (
      !this.openRide &&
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
            Math.max(
              0,
              (this.approaching
                ? fleet[this.approaching].length / 2 + 0.56
                : 2.73) - along,
            ) * Math.min(1, t * 4, (1 - t) * 4);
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
      if (this.approaching === "bike" || this.approaching === "scooter") {
        const swing = Math.sin(Math.PI * crouch);
        actor.root.position.y += 0.33 * swing;
        actor.root.rotation.z += (i ? 1 : -1) * 0.27 * swing;
      }
      if (this.approaching === "bus") {
        actor.root.position.y = this.ground + 1.1 * crouch;
        actor.root.position.x += Math.cos(p.yaw) * 0.95 * crouch;
        actor.root.position.z += Math.sin(p.yaw) * 0.95 * crouch;
      } else if (entering && this.clock - delay > 0.59) {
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
    this.coasting = false;
    this.insideHome = false;
    this.boyActivity = "roaming";
    this.boyActivityTimer = 0;
    this.boyActivityBlend = 0;
    this.boySipTimer = 0;
    this.homeDoorCooldown = 0;
    setHomeInteriorVisible(false);
    this.releaseTraffic();
    this.closing.fill(0);
    this.phase = "driving";
    this.boarding = undefined;
    this.coffee = this.blendTime = this.flash = this.cooldown = 0;
    this.hop = 1;
    this.standUp();
    this.attack = 0;
    this.melee.reset();
    this.recovery.reset();
    this.partnerRecovery.reset();
    this.touchGuard = false;
    this.bank = this.partnerBank = this.vx = this.vz = 0;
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
    extraVehicles: readonly ParkedWorldVehicle[] = [],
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

    const pushCapsule = (
      vx: number,
      vz: number,
      vyaw: number,
      halfReach: number,
      vehRadius: number,
    ) => {
      const sin = Math.sin(vyaw);
      const cos = Math.cos(vyaw);
      const along = clamp(
        (px - vx) * sin - (pz - vz) * cos,
        -halfReach,
        halfReach,
      );
      const ax = px - vx - sin * along,
        az = pz - vz + cos * along;
      const gap = Math.hypot(ax, az),
        limit = vehRadius + radius;
      if (gap < limit) {
        px += (gap > 1e-6 ? ax / gap : cos) * (limit - gap);
        pz += (gap > 1e-6 ? az / gap : sin) * (limit - gap);
      }
    };

    // Parked player car soft capsule (2 circles along car length for realistic shape)
    const shape = this.slot ? fleet[this.slot] : undefined;
    pushCapsule(
      playerCar.x,
      playerCar.z,
      playerCar.yaw,
      shape ? Math.max(0, shape.length / 2 - shape.radius) : 1.05,
      shape?.radius ?? 0.96,
    );

    // Persistent parked personal car and recently abandoned borrowed vehicles
    for (const ev of extraVehicles) {
      if (Math.abs(this.ground - ev.y) > 1.6) continue;
      if (ev.kind === "personal") {
        pushCapsule(ev.x, ev.z, ev.yaw, 1.05, 0.96);
      } else {
        const s = fleet[ev.slot];
        pushCapsule(
          ev.x,
          ev.z,
          ev.yaw,
          Math.max(0, s.length / 2 - s.radius),
          s.radius,
        );
      }
    }

    // Street parked vehicles (autos, sedans, bikes, buses)
    for (const v of parked) {
      if (v.stolen || (v.detach === undefined && v.parked)) continue;
      if (v.kind === "bus") {
        pushCapsule(v.x, v.z, v.yaw, 3.4, 1.28);
        continue;
      }
      const dx = px - v.x;
      const dz = pz - v.z;
      const d = Math.hypot(dx, dz);
      const minD =
        (v.kind === "bike" ? 0.58 : v.kind === "auto" ? 0.82 : 1.08) + radius;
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
    extraVehicles: readonly ParkedWorldVehicle[] = [],
  ) {
    this.flash = Math.max(0, this.flash - dt);
    for (let i = 0; i < 2; i++)
      this.closing[i] = Math.max(0, this.closing[i] - dt * 4);
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.lastBump = Math.max(0, this.lastBump - dt);
    if (!this.active) return;

    this.melee.tick(dt);
    if (this.melee.freeze > 0) return;
    this.recovery.tick(dt);
    this.partnerRecovery.tick(dt);
    // Apply camera look (mouse drag / touch drag / keys)
    const lx = (input.lookX ?? 0) + this.lookDelta.x;
    const ly = (input.lookY ?? 0) + this.lookDelta.y;
    this.lookDelta.x = 0;
    this.lookDelta.y = 0;
    if (Math.abs(lx) > 1e-4 || Math.abs(ly) > 1e-4) {
      this.manualLookHold = 1.5;
    } else {
      this.manualLookHold = Math.max(0, this.manualLookHold - dt);
    }
    this.camYaw = angle(this.camYaw + lx);
    this.camPitch = clamp(this.camPitch + ly, -0.05, 0.68);

    // Combine keyboard + mobile virtual joystick
    let mx = clamp(input.moveX + this.touchMove.x, -1, 1);
    let my = clamp(input.moveY + this.touchMove.y, -1, 1);
    if (this.recovery.remaining > 0.32 || this.melee.dodge > 0) mx = my = 0;
    const mag = Math.hypot(mx, my);
    if (mag > 1) {
      mx /= mag;
      my /= mag;
    }

    if (this.scene) {
      if (mag > 0.08) this.standUp();
      else {
        this.together(dt);
        return;
      }
    }
    if (this.canCancel && mag > 0.08) this.cancel();
    if (this.phase === "entering" || this.phase === "exiting") {
      this.transition(dt);
      return;
    }
    if (mag > 0.08) this.coffee = 0;
    this.coffee = Math.max(0, this.coffee - dt);
    this.homeDoorCooldown = Math.max(0, this.homeDoorCooldown - dt);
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
    if (this.hop < 0.56 && this.hop + dt >= 0.56) this.onLand?.();
    this.hop += dt;
    this.idle = mag > 0.08 ? 0 : this.idle + dt;
    if (this.idle > 9 && dist(this.boy, this.girl) < 2) {
      this.celebrateAtVenue();
      this.idle = -4;
    }
    this.bank *= Math.exp(-dt * 7);
    const maxSpeed = sprinting ? SPRINT_SPEED : input.stroll ? 1.6 : WALK_SPEED;

    const resolve = (x: number, z: number, r: number) =>
      this.resolveCollision(x, z, r, loaded, car, parkedCars, extraVehicles);

    const previousX = this.boy.x,
      previousZ = this.boy.z;
    if (this.boySipTimer > 0) {
      this.boySipTimer = Math.max(0, this.boySipTimer - dt);
    }
    if (this.insideHome && this.boyActivity !== "roaming") {
      this.boyActivityTimer += dt;
      this.boyActivityBlend = Math.min(1, this.boyActivityBlend + dt * 2.6);
      if (mag > 0.12 && this.boyActivityTimer > 0.22) {
        this.standUpBoy();
      } else if (
        this.boyActivity === "making_coffee" &&
        this.boyActivityTimer >= 2.6
      ) {
        this.boyActivity = "drinking_coffee";
        this.boyActivityTimer = 0;
        this.stamina = 1;
        this.tired = false;
      } else if (
        this.boyActivity === "drinking_coffee" &&
        this.boyActivityTimer >= 5.5
      ) {
        this.boyActivity = "roaming";
        this.boyActivityTimer = 0;
      }
    }
    const boyStationaryHome =
      this.insideHome && this.boyActivity !== "roaming";
    // World-space momentum is independent of facing, so reversing first
    // brakes through zero instead of swinging around in a tight circle.
    const airborne = this.hop < 0.56;
    const response =
      this.melee.dodge > 0
        ? 6
        : airborne
          ? 1.8
          : mag > 0.08
            ? sprinting
              ? 12.5
              : 19
            : 11;
    const gain = 1 - Math.exp(-response * dt);
    const sin = Math.sin(this.camYaw),
      cos = Math.cos(this.camYaw);
    const speed = boyStationaryHome
      ? 0
      : maxSpeed * clamp((mag - 0.08) / 0.92, 0, 1);
    const norm = speed / Math.min(1, mag || 1);
    const tx = (sin * my + cos * mx) * norm;
    const tz = (-cos * my + sin * mx) * norm;
    const dx = boyStationaryHome
      ? 0
      : tx * dt + ((this.vx - tx) * gain) / response;
    const dz = boyStationaryHome
      ? 0
      : tz * dt + ((this.vz - tz) * gain) / response;
    this.vx = boyStationaryHome ? 0 : this.vx + (tx - this.vx) * gain;
    this.vz = boyStationaryHome ? 0 : this.vz + (tz - this.vz) * gain;
    if (speed > 0) {
      const turn = angle(Math.atan2(tx, -tz) - this.boy.yaw);
      this.bank -= clamp(turn, -1, 1) * dt * this.boy.speed * 0.18;
      this.boy.yaw += turn * (1 - Math.exp(-dt * (airborne ? 5 : 13)));
    }
    if (!boyStationaryHome) {
      Object.assign(
        this.boy,
        resolve(
          previousX + dx + this.recovery.x * dt,
          previousZ + dz + this.recovery.z * dt,
          PLAYER_RADIUS,
        ),
      );
    }

    const deck = deckAt(this.walkRoads(loaded), this.boy, this.boy.yaw);
    if (
      this.ground > 0.6 &&
      (deck.y === 0 || Math.abs(deck.d) > deck.width + 4.9)
    ) {
      this.boy.x = previousX;
      this.boy.z = previousZ;
    } else this.boy.y = this.ground = deck.y;
    const movedX = this.boy.x - previousX,
      movedZ = this.boy.z - previousZ;
    const distance = Math.hypot(movedX, movedZ);
    if (Math.abs(movedX) < Math.abs(dx) * 0.5) this.vx *= 0.25;
    if (Math.abs(movedZ) < Math.abs(dz) * 0.5) this.vz *= 0.25;
    this.boy.speed = Math.min(
      Math.hypot(this.vx, this.vz),
      distance / Math.max(dt, 1e-6),
    );
    // GTA-style smart auto-follow camera: smoothly swing the city/camera behind the
    // walking direction when turning (A/D/diagonals/joystick) without requiring mouse drag.
    // Pauses whenever the player manually orbits (mouse/touch/Q/E) and never whips 180°
    // when walking straight backward toward the camera.
    if (
      this.phase === "on_foot" &&
      this.coffee <= 0 &&
      this.manualLookHold <= 0 &&
      this.boy.speed > 0.35
    ) {
      const walkingStraightBack = my < -0.35 && Math.abs(mx) < 0.25;
      if (!walkingStraightBack) {
        const yawDiff = angle(this.boy.yaw - this.camYaw);
        const speedFactor = clamp(this.boy.speed / 2.2, 0.25, 1);
        if (Math.abs(mx) > 0.12 && Math.abs(yawDiff) < 2.45) {
          const maxRate = (sprinting ? 2.0 : 1.55) * speedFactor;
          const lateralWeight = clamp(Math.abs(mx) * 1.15, 0.35, 1);
          const step = clamp(
            yawDiff *
              (1 - Math.exp(-dt * (sprinting ? 3.2 : 2.4) * lateralWeight)),
            -maxRate * dt,
            maxRate * dt,
          );
          this.camYaw = angle(this.camYaw + step);
        } else if (my > 0.25 && Math.abs(yawDiff) < 2.1) {
          this.camYaw = angle(
            this.camYaw + yawDiff * (1 - Math.exp(-dt * 2.2 * speedFactor)),
          );
        }
        // Gently ease pitch back toward natural walking horizon once moving forward/turning
        if (my > 0.15 || Math.abs(mx) > 0.2) {
          this.camPitch +=
            (0.2 - this.camPitch) * (1 - Math.exp(-dt * 1.5 * speedFactor));
        }
      }
    }
    if (!airborne) {
      this.stride += Math.min(distance, SPRINT_SPEED * dt);
      const stepDist = sprinting ? 1.25 : 0.82;
      if (this.stride >= stepDist && this.boy.speed > 0.15) {
        this.stride %= stepDist;
        this.onFootstep?.(sprinting);
      }
    }
    const oldYaw = this.girl.yaw,
      oldX = this.girl.x,
      oldZ = this.girl.z;
    // Moving traffic interaction: brake / nudge if player steps into a moving vehicle
    for (const v of trafficCars) {
      if (Math.abs(this.ground - (v.y ?? 0)) > 2) continue;
      const person =
        dist(this.girl, v) < dist(this.boy, v) ? this.girl : this.boy;
      const dx = person.x - v.x;
      const dz = person.z - v.z;
      const d = Math.hypot(dx, dz);
      if (
        v.kind === "bike" &&
        d < 11 &&
        v.speed > 2 &&
        dx * Math.sin(v.yaw) - dz * Math.cos(v.yaw) > 0
      ) {
        v.speed = Math.max(2, v.speed - 5.7 * dt);
        v.brake = true;
      }
      const hitR =
        (v.kind === "bus" ? 1.7 : v.kind === "bike" ? 0.85 : 1.35) +
        PLAYER_RADIUS;
      if (d < hitR && d > 0.001) {
        const push = hitR - d + 0.15;
        const pushed = resolve(
          person.x + (dx / d) * push,
          person.z + (dz / d) * push,
          PLAYER_RADIUS,
        );
        person.x = pushed.x;
        person.z = pushed.z;
        if (this.lastBump <= 0) {
          const strength = impulse(v.speed, v.kind);
          (person === this.boy ? this.recovery : this.partnerRecovery).impact(
            dx,
            dz,
            strength,
          );
          if (person === this.boy && strength > 2.5)
            this.melee.hit(strength * 2.5);
        }
        v.speed = Math.min(v.speed, 1.5);
        if (this.lastBump <= 0) {
          this.lastBump = 0.7;
          this.onTrafficBump?.();
        }
      } else if (d < (v.kind === "bike" ? 11 : 9)) {
        // Gentle GTA politeness: oncoming traffic & passing bikes slow smoothly near pedestrians
        const fx = Math.sin(v.yaw);
        const fz = -Math.cos(v.yaw);
        const ahead = dx * fx + dz * fz;
        const lateral = Math.abs(dx * fz - dz * fx);
        if (v.kind === "bike" && ahead > -1.5 && ahead < 10 && lateral < 3.4) {
          v.brake = true;
          v.speed = Math.max(0, v.speed - 14 * dt);
        } else if (ahead > 0.5 && ahead < 8.5 && lateral < 1.8) {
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
    if (this.insideHome) {
      // Inside our home, the girl moves independently (lying on bed, sitting on sofa,
      // making filter coffee, or bringing coffee when asked) while the boy roams freely.
      this.girlRoutine.step(this.girl, this.boy, dt, () => {
        this.giveBoyCoffee();
        this.onHomeCoffeeReady?.();
      });
    } else if (
      lateral * (bx * cs + bz * sn) < 0 &&
      Math.abs(along) <
        (this.slot ? fleet[this.slot].length / 2 + 0.74 : 2.78) &&
      Math.abs(lateral) < 2.4
    ) {
      const end =
        (bx * sn - bz * cs < -0.25 ? -1 : 1) *
        (this.slot ? fleet[this.slot].length / 2 + 0.6 : 2.62);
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

    if (this.partnerRecovery.remaining)
      Object.assign(
        this.girl,
        resolve(
          this.girl.x + this.partnerRecovery.x * dt,
          this.girl.z + this.partnerRecovery.z * dt,
          PLAYER_RADIUS,
        ),
      );
    this.avoid?.(this.girl);
    if (this.ground > 0.6) {
      const under = deckAt(
        this.localDecks,
        { ...this.girl, y: this.ground },
        this.girl.yaw,
      );
      if (!under.y || Math.abs(under.d) > under.width + 4.9) {
        this.girl.x = oldX;
        this.girl.z = oldZ;
      }
    }
    const partnerSpeed = Math.min(
      this.girl.speed,
      Math.hypot(this.girl.x - oldX, this.girl.z - oldZ) / Math.max(dt, 1e-6),
    );
    this.partnerBank = clamp(
      this.partnerBank * Math.exp(-dt * 7) -
        angle(this.girl.yaw - oldYaw) * partnerSpeed * 0.022,
      -0.1,
      0.1,
    );
    if (this.atHome > 0) {
      if (mag > 0.08) this.coffee = 0;
      this.atHome = mag > 0.08 ? 0 : Math.max(0, this.atHome - dt);
      const face = Math.atan2(
        this.girl.x - this.boy.x,
        this.boy.z - this.girl.z,
      );
      this.boy.yaw += angle(face - this.boy.yaw) * (1 - Math.exp(-dt * 9));
      this.girl.yaw +=
        angle(face + Math.PI - this.girl.yaw) * (1 - Math.exp(-dt * 9));
    }
    if (this.attack > 0) {
      const actor = this.leftJab ? this.girl : this.boy;
      actor.yaw = this.facing;
      if (
        this.attack > this.melee.duration * 0.5 &&
        this.attack - dt <= this.melee.duration * 0.5
      ) {
        if (
          this.onStrike?.(
            actor,
            this.facing,
            this.melee.power,
            this.melee.reach,
          )
        ) {
          this.flash = this.melee.heavy ? 0.22 : 0.14;
          this.melee.freeze = this.melee.heavy ? 0.075 : 0.05;
        }
      }
      this.attack = Math.max(0, this.attack - dt);
      if (!this.attack && this.melee.queued >= 0) {
        const q = this.melee.queued;
        this.melee.queued = -1;
        this.startStrike(!!(q % 2), q >= 2);
      }
    }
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
      partnerSpeed,
      dt,
      this.boy,
    );

    // Ballistic rise and fall, followed by a short damped landing.
    this.boyActor.plant(this.ground, this.hop, this.bank, this.boy.speed);
    const partnerDeck = deckAt(
      this.localDecks,
      { ...this.girl, y: this.ground },
      this.girl.yaw,
    );
    const partnerY =
      Math.abs(partnerDeck.y - this.ground) < 1 ? partnerDeck.y : this.ground;
    this.girlActor.plant(
      partnerY,
      this.hop - 0.15,
      this.partnerBank,
      partnerSpeed,
    );
    if (this.attack > 0)
      (this.leftJab ? this.girlActor : this.boyActor).strike(
        this.facing,
        1 - this.attack / this.melee.duration,
        this.melee.combo,
        this.melee.heavy,
        this.melee.move,
      );
    if (this.atHome > 0) {
      const affection = Math.sin((this.atHome * Math.PI) / 3.6);
      this.boyActor.leanIntoSeat(affection * 0.32);
      this.girlActor.leanIntoSeat(affection * 0.38);
    }
    const wantStance =
      !this.insideHome &&
      this.melee.inStance &&
      !this.attack &&
      !this.melee.guard &&
      this.boy.speed < 3.4;
    this.stanceBlend = clamp(
      this.stanceBlend + (wantStance ? 1 : -1) * dt * 6,
      0,
      1,
    );
    this.boyActor.react(
      this.recovery.tilt,
      this.melee.guard && !this.attack,
      this.melee.dodge,
      this.stanceBlend,
    );
    this.girlActor.react(this.partnerRecovery.tilt, false, 0);

    // Apply independent indoor poses (sofa sitting, bed lying, filter coffee brewing/sipping)
    if (this.insideHome) {
      const counterWorld = {
        x: PORCH.x + HOME_SPOTS.kitchenCounter.x,
        y: HOME_SPOTS.kitchenCounter.y,
        z: PORCH.z + HOME_SPOTS.kitchenCounter.z,
      };
      if (this.boyActivity === "sitting_sofa") {
        this.boyActor.poseSit(
          this.boyActivityBlend,
          HOME_SPOTS.sofaBoy.seatY,
          this.boyActivityTimer,
        );
        if (this.boySipTimer > 0) {
          this.boyActor.poseCoffee(6 - this.boySipTimer, "sip");
        }
      } else if (this.boyActivity === "lying_bed") {
        this.boyActor.poseLie(
          this.boyActivityBlend,
          HOME_SPOTS.bedBoy.bedY,
          this.boyActivityTimer,
        );
      } else if (this.boyActivity === "making_coffee") {
        this.boyActor.poseCoffee(this.boyActivityTimer, "brew", counterWorld);
      } else if (this.boyActivity === "drinking_coffee") {
        this.boyActor.poseCoffee(this.boyActivityTimer, "sip");
      }

      const ga = this.girlRoutine.activity;
      if (ga === "lying_bed") {
        this.girlActor.poseLie(
          this.girlRoutine.blend,
          HOME_SPOTS.bedGirl.bedY,
          this.girlRoutine.timer,
        );
      } else if (ga === "sitting_sofa") {
        this.girlActor.poseSit(
          this.girlRoutine.blend,
          HOME_SPOTS.sofaGirl.seatY,
          this.girlRoutine.timer,
        );
      } else if (ga === "making_coffee") {
        const mode =
          this.girlRoutine.requestedByBoy || this.girlRoutine.timer < 5.5
            ? "brew"
            : "sip";
        this.girlActor.poseCoffee(
          this.girlRoutine.timer,
          mode,
          mode === "brew" ? counterWorld : undefined,
        );
      } else if (ga === "serving_coffee") {
        this.girlActor.poseCoffee(this.girlRoutine.timer, "carry");
      }
    }

    // Hold hands smoothly when strolling side-by-side outside without Shift
    const pairDx = this.girl.x - this.boy.x;
    const pairDz = this.girl.z - this.boy.z;
    const pairDist = Math.hypot(pairDx, pairDz);
    const aligned =
      this.hop > 0.72 && Math.abs(angle(this.boy.yaw - this.girl.yaw)) < 0.75;
    const wantHold =
      !this.insideHome &&
      !this.melee.active &&
      !this.recovery.remaining &&
      !this.partnerRecovery.remaining &&
      !this.melee.guard &&
      !this.attack &&
      !this.atHome &&
      !sprinting &&
      this.handsEnabled &&
      this.boy.speed < 3.3 &&
      this.girl.speed < 3.45 &&
      pairDist >= 0.46 &&
      pairDist <= 0.82 &&
      aligned;
    const blendRate = wantHold ? 4.5 : aligned && !sprinting ? 6 : 13;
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
        0.45 +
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

    // Detect nearby enterable vehicle (own car, parked street vehicles, or slow/stopped traffic)
    let closest: NearbyVehicle | null = null;
    const playerCarDist = dist(this.boy, car);
    if (
      playerCarDist <= this.playerVehicleReach &&
      Math.abs(this.ground - car.y) < 1
    ) {
      closest = {
        kind: "player",
        label: this.playerVehicleLabel,
        x: car.x,
        z: car.z,
        yaw: car.yaw,
        distance: playerCarDist,
      };
    }
    // Persistent parked personal car and recently abandoned borrowed vehicles
    for (const ev of extraVehicles) {
      if (Math.abs(this.ground - ev.y) > 1.2) continue;
      const reach =
        ev.kind === "personal"
          ? 3.7
          : TRAFFIC_VEHICLE_SPECS[ev.slot].doorRadius;
      const d = dist(this.boy, ev);
      if (d <= reach && (!closest || d < closest.distance - 0.35)) {
        closest =
          ev.kind === "personal"
            ? {
                kind: "personal",
                label: ev.label,
                x: ev.x,
                y: ev.y,
                z: ev.z,
                yaw: ev.yaw,
                distance: d,
              }
            : {
                kind: "abandoned",
                id: ev.id,
                slot: ev.slot,
                label: ev.label,
                x: ev.x,
                y: ev.y,
                z: ev.z,
                yaw: ev.yaw,
                distance: d,
              };
      }
    }
    for (const v of parkedCars) {
      if (this.ground > 1 || !v.parked || v.stolen || !v.detach) continue;
      const slot = selectTrafficGlbSlot(v);
      const spec = TRAFFIC_VEHICLE_SPECS[slot];
      const d = dist(this.boy, v);
      if (d <= spec.doorRadius && (!closest || d < closest.distance - 0.35)) {
        closest = {
          kind: "parked",
          label: spec.label,
          slot,
          driver: v,
          x: v.x,
          z: v.z,
          yaw: v.yaw,
          distance: d,
        };
      }
    }
    for (const v of trafficCars) {
      const slot = selectTrafficGlbSlot(v);
      const spec = TRAFFIC_VEHICLE_SPECS[slot];
      const maxHijackSpeed = takeover.maxSpeed;
      if (
        Math.abs(v.speed) > maxHijackSpeed ||
        Math.abs(this.ground - (v.y ?? 0)) > 1.2
      )
        continue;
      const d = dist(this.boy, v);
      if (d <= spec.doorRadius && (!closest || d < closest.distance - 0.35)) {
        closest = {
          kind: "traffic",
          label: spec.label,
          slot,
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
    // Seamless walk-through home doorway (both auto walk-in/out AND pressing E work).
    // Placed right before venue detection so teleporting updates boy/girl & nearbyVenue
    // cleanly on the same frame without stride/follow spikes.
    if (this.phase === "on_foot" && !this.scene && this.homeDoorCooldown <= 0) {
      if (
        !this.insideHome &&
        this.ground < 1 &&
        Math.abs(this.boy.x - PORCH.x) <= 0.95 &&
        this.boy.z >= PORCH.z + 1.45 &&
        this.boy.z <= PORCH.z + 2.25 &&
        (tz > 0.15 || dz > 0.005)
      ) {
        if (this.onHomeDoor) this.onHomeDoor("enter");
        else this.enterHomeInterior();
      } else if (
        this.insideHome &&
        Math.abs(this.boy.x - PORCH.x) <= 0.95 &&
        this.boy.z >= PORCH.z + 2.65 &&
        this.boy.z <= PORCH.z + 3.28 &&
        (tz < -0.15 || dz < -0.005)
      ) {
        if (this.onHomeDoor) this.onHomeDoor("exit");
        else this.exitHomeInterior();
      }
    }
    if (this.insideHome) {
      const prompt = resolveHomePrompt(
        this.boy,
        this.girl,
        this.boyActivity,
        this.girlRoutine,
      );
      if (prompt) {
        venue = {
          ...HOME,
          x: prompt.x,
          z: prompt.z,
          action: prompt.action,
          homeAction: prompt.kind,
          isCafeNarwaria: false,
        };
      }
    } else if (this.ground < 1 && dist(this.boy, FRONT_DOOR_OUTSIDE) < 3.6) {
      venue = {
        ...HOME,
        ...FRONT_DOOR_OUTSIDE,
        action: "Enter Home",
        isCafeNarwaria: false,
      };
    } else if (dist(this.boy, DRIVEWAY) < 3) {
      venue = { ...HOME, ...DRIVEWAY, action: "Garage", isCafeNarwaria: false };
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
    if (this.scene) {
      const spot = rooms[this.scene],
        x = PORCH.x + spot.x,
        z = PORCH.z + spot.z;
      const swing = 0.38 * Math.sin(this.elapsed * 0.32);
      if (this.scene === "kitchen")
        this.cameraTarget.set(x - 1.76, 1.84, z - 1.45 + swing);
      else
        this.cameraTarget.set(
          x + swing,
          1.64,
          z - (this.scene === "bedroom" ? 1.66 : 2.25),
        );
      camera.position.lerp(this.cameraTarget, 1 - Math.exp(-dt * 6));
      camera.lookAt(x, this.scene === "lounge" ? 1.05 : 1.31, z);
      camera.fov = 63;
      camera.updateProjectionMatrix();
      return;
    }
    const sin = Math.sin(this.camYaw);
    const cos = Math.cos(this.camYaw);
    // Center on the boy inside our home (since the girl roams independently between rooms),
    // and smoothly frame the couple midpoint outside when strolling close together.
    const coupleDist = Math.hypot(
      this.girl.x - this.boy.x,
      this.girl.z - this.boy.z,
    );
    const pairBlend =
      !this.insideHome && coupleDist < 3.6 ? 0.32 * (1 - coupleDist / 4.2) : 0;
    const lookX = this.boy.x + (this.girl.x - this.boy.x) * pairBlend;
    const lookY =
      this.ground +
      (this.insideHome && this.boyActivity === "lying_bed"
        ? 0.98
        : this.insideHome && this.boyActivity === "sitting_sofa"
          ? 1.12
          : 1.44);
    const lookZ =
      this.boy.z +
      (this.girl.z - this.boy.z) * pairBlend +
      (this.insideHome && this.boyActivity === "lying_bed" ? 0.72 : 0);

    const maxDist =
      (this.insideHome ? 2.72 : 3.15) -
      0.65 * Math.sin((this.coffee * Math.PI) / 3);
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

    const targetPos = this.cameraTarget.set(
      lookX + dirX * safeT,
      Math.max(0.55, lookY + height * safeT),
      lookZ + dirZ * safeT,
    );
    if (this.room) targetPos.y = Math.min(2.9, targetPos.y);
    if (snap || this.room) camera.position.copy(targetPos);
    else camera.position.lerp(targetPos, 1 - Math.exp(-dt * 12));

    camera.fov += ((this.room ? 71 : 55) - camera.fov) * Math.min(1, dt * 8);
    camera.updateProjectionMatrix();
    camera.lookAt(lookX, lookY - 0.14, lookZ);
  }

  dispose() {
    this.boyActor.dispose();
    this.girlActor.dispose();
    this.group.parent?.remove(this.group);
  }
}
