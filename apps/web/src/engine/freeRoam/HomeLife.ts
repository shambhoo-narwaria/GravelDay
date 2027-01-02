import { angle } from "@gravelday/shared";
import { dist, type XY } from "./mapData";
import { PORCH, FRONT_DOOR_INSIDE } from "./SharedHome";
import { roomAt } from "./Safehouse";

export type BoyHomeActivity =
  | "roaming"
  | "sitting_sofa"
  | "lying_bed"
  | "making_coffee"
  | "drinking_coffee";

export type GirlHomeActivity =
  | "walking"
  | "lying_bed"
  | "sitting_sofa"
  | "making_coffee"
  | "serving_coffee";

export type HomeRoutineTarget = "lying_bed" | "sitting_sofa" | "making_coffee";

export type HomeActionKind =
  | "stand_up"
  | "get_up"
  | "put_down_coffee"
  | "exit_home"
  | "make_coffee"
  | "ask_girl_coffee"
  | "sit_sofa"
  | "lie_bed";

export type HomePrompt = {
  kind: HomeActionKind;
  action: string;
  x: number;
  z: number;
};

// All coordinates are local to PORCH (PORCH.x, PORCH.z), matching Safehouse.ts furniture.
export const HOME_SPOTS = {
  hallMain: { x: 0, z: 5.55 },
  hallDoorway: { x: 0, z: 7.65 },
  hallBedroom: { x: 0, z: 8.65 },

  sofaCenter: { x: -2.9, z: 6.62 },
  sofaApproach: { x: -2.6, z: 5.65 },
  sofaBoy: { x: -3.45, z: 6.62, yaw: 0, seatY: 0.58 },
  sofaGirl: { x: -2.28, z: 6.62, yaw: 0, seatY: 0.58 },
  sofaExitBoy: { x: -3.45, z: 5.65, yaw: 0 },
  sofaExitGirl: { x: -2.28, z: 5.65, yaw: 0 },

  bedCenter: { x: -2.66, z: 10.4 },
  bedApproach: { x: -2.66, z: 8.92 },
  // Feet at z = 9.52, body extends +Z so head rests squarely on the pillows at z = 11.00
  bedBoy: { x: -3.24, z: 9.52, yaw: 0, bedY: 0.72 },
  bedGirl: { x: -2.08, z: 9.52, yaw: 0, bedY: 0.72 },
  bedExitBoy: { x: -3.18, z: 8.92, yaw: 0 },
  bedExitGirl: { x: -2.04, z: 8.92, yaw: 0 },

  kitchenCounter: { x: 4.32, y: 1.08, z: 5.62 },
  kitchenApproach: { x: 2.8, z: 5.55 },
  kitchenBoy: { x: 3.55, z: 5.12, yaw: Math.PI / 2 },
  kitchenGirl: { x: 3.55, z: 5.82, yaw: Math.PI / 2 },
} as const;

export function toWorld(local: { x: number; z: number }): XY {
  return { x: PORCH.x + local.x, z: PORCH.z + local.z };
}

function toLocal(world: XY): XY {
  return { x: world.x - PORCH.x, z: world.z - PORCH.z };
}

// Plans a guaranteed furniture-clear polyline path between any two points inside the
// 3-room Safehouse using the open central corridor (x = 0) and bedroom doorway (z = 7.65).
export function planHomePath(fromWorld: XY, toWorldPt: XY): XY[] {
  const a = toLocal(fromWorld);
  const b = toLocal(toWorldPt);
  const pts: XY[] = [];

  const fromBed = a.z > 7.65;
  const toBed = b.z > 7.65;
  const fromLounge = !fromBed && a.x < -0.6;
  const toLounge = !toBed && b.x < -0.6;
  const fromKitchen = !fromBed && a.x > 1.3;
  const toKitchen = !toBed && b.x > 1.3;

  // Step out to clear hallway hub if switching rooms or clearing furniture
  if (fromBed && !toBed) {
    pts.push(toWorld(HOME_SPOTS.hallBedroom));
    pts.push(toWorld(HOME_SPOTS.hallDoorway));
    pts.push(toWorld(HOME_SPOTS.hallMain));
  } else if (!fromBed && toBed) {
    if (fromLounge) pts.push(toWorld(HOME_SPOTS.sofaApproach));
    if (fromKitchen) pts.push(toWorld(HOME_SPOTS.kitchenApproach));
    pts.push(toWorld(HOME_SPOTS.hallMain));
    pts.push(toWorld(HOME_SPOTS.hallDoorway));
    pts.push(toWorld(HOME_SPOTS.hallBedroom));
  } else if (!fromBed && !toBed && (fromLounge !== toLounge || fromKitchen !== toKitchen)) {
    if (fromLounge) pts.push(toWorld(HOME_SPOTS.sofaApproach));
    if (fromKitchen) pts.push(toWorld(HOME_SPOTS.kitchenApproach));
    pts.push(toWorld(HOME_SPOTS.hallMain));
  }

  if (toLounge && !fromLounge) {
    pts.push(toWorld(HOME_SPOTS.sofaApproach));
  } else if (toKitchen && !fromKitchen) {
    pts.push(toWorld(HOME_SPOTS.kitchenApproach));
  } else if (toBed && !fromBed) {
    pts.push(toWorld(HOME_SPOTS.bedApproach));
  }

  pts.push({ x: toWorldPt.x, z: toWorldPt.z });
  return pts;
}

const ROUTINE_ORDER: readonly HomeRoutineTarget[] = [
  "lying_bed",
  "sitting_sofa",
  "making_coffee",
];

const ROUTINE_DURATION: Record<HomeRoutineTarget, number> = {
  lying_bed: 14,
  sitting_sofa: 14,
  making_coffee: 10,
};

export class GirlHomeRoutine {
  activity: GirlHomeActivity = "walking";
  target: HomeRoutineTarget = "lying_bed";
  timer = 0;
  blend = 0;
  requestedByBoy = false;
  private cycleIndex = 0;
  private waypoints: XY[] = [];
  private serveDest?: XY;

  reset(girlPos: XY) {
    this.cycleIndex = 0;
    this.requestedByBoy = false;
    this.serveDest = undefined;
    this.timer = 0;
    this.blend = 0;
    this.startWalkTo(girlPos, ROUTINE_ORDER[0]);
  }

  requestCoffee(girlPos: XY) {
    if (
      this.requestedByBoy &&
      (this.activity === "making_coffee" ||
        this.activity === "serving_coffee" ||
        (this.activity === "walking" && this.target === "making_coffee"))
    ) {
      return false;
    }
    this.exitCurrentFurniture(girlPos);
    this.requestedByBoy = true;
    this.serveDest = undefined;
    this.cycleIndex = ROUTINE_ORDER.indexOf("making_coffee");
    this.startWalkTo(girlPos, "making_coffee");
    return true;
  }

  private exitCurrentFurniture(girlPos: XY) {
    if (this.activity === "lying_bed") {
      const exit = toWorld(HOME_SPOTS.bedExitGirl);
      girlPos.x = exit.x;
      girlPos.z = exit.z;
    } else if (this.activity === "sitting_sofa") {
      const exit = toWorld(HOME_SPOTS.sofaExitGirl);
      girlPos.x = exit.x;
      girlPos.z = exit.z;
    }
    this.blend = 0;
  }

  private spotFor(target: HomeRoutineTarget): XY {
    if (target === "lying_bed") return toWorld(HOME_SPOTS.bedExitGirl);
    if (target === "sitting_sofa") return toWorld(HOME_SPOTS.sofaExitGirl);
    return toWorld(HOME_SPOTS.kitchenGirl);
  }

  private startWalkTo(girlPos: XY, next: HomeRoutineTarget) {
    this.activity = "walking";
    this.target = next;
    this.timer = 0;
    this.blend = 0;
    this.waypoints = planHomePath(girlPos, this.spotFor(next));
  }

  private startServeWalk(girlPos: XY, boyPos: XY) {
    this.activity = "serving_coffee";
    this.timer = 0;
    const boyRoom = roomAt(boyPos.x - PORCH.x, boyPos.z - PORCH.z);
    let dest: XY;
    if (boyRoom === "bedroom") {
      dest = toWorld(HOME_SPOTS.bedApproach);
    } else if (boyRoom === "lounge") {
      dest = toWorld(HOME_SPOTS.sofaApproach);
    } else if (boyRoom === "kitchen") {
      dest = toWorld(HOME_SPOTS.kitchenGirl);
    } else {
      dest = toWorld(HOME_SPOTS.hallMain);
    }
    this.serveDest = dest;
    this.waypoints = planHomePath(girlPos, dest);
  }

  step(
    girl: { x: number; z: number; yaw: number; speed: number },
    boy: XY,
    dt: number,
    onCoffeeReady?: () => void,
  ) {
    this.timer += dt;

    if (this.activity === "walking" || this.activity === "serving_coffee") {
      const wp = this.waypoints[0];
      if (!wp) {
        girl.speed = 0;
        if (this.activity === "serving_coffee") {
          // Turn warmly toward boy, hand over fresh filter coffee, then resume cozy routine
          girl.yaw = Math.atan2(boy.x - girl.x, girl.z - boy.z);
          if (this.requestedByBoy) {
            this.requestedByBoy = false;
            onCoffeeReady?.();
          }
          if (this.timer > 2.2) {
            this.serveDest = undefined;
            this.cycleIndex = 0; // head to bed or sofa next
            this.startWalkTo(girl, ROUTINE_ORDER[this.cycleIndex]);
          }
          return;
        }
        // Arrived at routine spot!
        this.activity = this.target;
        this.timer = 0;
        this.blend = 0;
        if (this.target === "lying_bed") {
          const spot = toWorld(HOME_SPOTS.bedGirl);
          girl.x = spot.x;
          girl.z = spot.z;
          girl.yaw = HOME_SPOTS.bedGirl.yaw;
        } else if (this.target === "sitting_sofa") {
          const spot = toWorld(HOME_SPOTS.sofaGirl);
          girl.x = spot.x;
          girl.z = spot.z;
          girl.yaw = HOME_SPOTS.sofaGirl.yaw;
        } else {
          const spot = toWorld(HOME_SPOTS.kitchenGirl);
          girl.x = spot.x;
          girl.z = spot.z;
          girl.yaw = HOME_SPOTS.kitchenGirl.yaw;
        }
        return;
      }

      const dx = wp.x - girl.x;
      const dz = wp.z - girl.z;
      const d = Math.hypot(dx, dz);
      const walkSpeed = this.requestedByBoy ? 1.75 : 1.42;
      if (d < 0.14) {
        girl.x = wp.x;
        girl.z = wp.z;
        this.waypoints.shift();
        if (!this.waypoints.length && this.activity === "serving_coffee") {
          this.timer = 0;
        }
        girl.speed = this.waypoints.length ? walkSpeed : 0;
        return;
      }
      const stepDist = Math.min(d, walkSpeed * dt);
      girl.x += (dx / d) * stepDist;
      girl.z += (dz / d) * stepDist;
      const wantYaw = Math.atan2(dx, -dz);
      girl.yaw += angle(wantYaw - girl.yaw) * Math.min(1, dt * 8);
      girl.speed = walkSpeed;
      // Keep serve timer reset while still walking to boy
      if (this.activity === "serving_coffee" && this.serveDest) {
        this.timer = 0;
      }
      return;
    }

    // Active stationary home activity (lying on bed, sitting on sofa, or making coffee)
    girl.speed = 0;
    this.blend = Math.min(1, this.blend + dt * 2.4);

    if (this.activity === "making_coffee") {
      const brewDuration = this.requestedByBoy ? 4.4 : ROUTINE_DURATION.making_coffee;
      if (this.timer >= brewDuration) {
        if (this.requestedByBoy) {
          this.startServeWalk(girl, boy);
          return;
        }
        this.cycleIndex = (this.cycleIndex + 1) % ROUTINE_ORDER.length;
        this.startWalkTo(girl, ROUTINE_ORDER[this.cycleIndex]);
      }
      return;
    }

    const duration = ROUTINE_DURATION[this.activity];
    if (this.timer >= duration) {
      this.exitCurrentFurniture(girl);
      this.cycleIndex = (this.cycleIndex + 1) % ROUTINE_ORDER.length;
      this.startWalkTo(girl, ROUTINE_ORDER[this.cycleIndex]);
    }
  }
}

export function resolveHomePrompt(
  boy: XY,
  girl: XY,
  boyActivity: BoyHomeActivity,
  girlRoutine: GirlHomeRoutine,
): HomePrompt | undefined {
  // 1. If boy is currently in an indoor activity, E lets him exit it immediately
  if (boyActivity === "sitting_sofa") {
    return {
      kind: "stand_up",
      action: "Stand up",
      ...toWorld(HOME_SPOTS.sofaBoy),
    };
  }
  if (boyActivity === "lying_bed") {
    return {
      kind: "get_up",
      action: "Get up",
      ...toWorld(HOME_SPOTS.bedBoy),
    };
  }
  if (boyActivity === "making_coffee" || boyActivity === "drinking_coffee") {
    return {
      kind: "put_down_coffee",
      action: "Put down coffee",
      ...toWorld(HOME_SPOTS.kitchenBoy),
    };
  }

  // 2. Front exit door prompt (walking onto the mat also auto-exits!)
  const nearExitDoor =
    Math.abs(boy.x - FRONT_DOOR_INSIDE.x) < 1.85 &&
    boy.z >= PORCH.z + 2.4 &&
    boy.z <= PORCH.z + 4.15;
  if (nearExitDoor) {
    return {
      kind: "exit_home",
      action: "Exit Home",
      x: FRONT_DOOR_INSIDE.x,
      z: FRONT_DOOR_INSIDE.z,
    };
  }

  // 3. Kitchen counter: boy can make & drink filter coffee himself
  const kitchenPt = toWorld(HOME_SPOTS.kitchenBoy);
  const localBoy = toLocal(boy);
  if (
    dist(boy, kitchenPt) < 2.15 ||
    (localBoy.x > 1.85 && localBoy.z >= 3.2 && localBoy.z <= 7.3)
  ) {
    return {
      kind: "make_coffee",
      action: "Make & drink coffee",
      x: kitchenPt.x,
      z: kitchenPt.z,
    };
  }

  // 4. Ask the girl to prepare coffee when standing right near her
  const canAskGirl =
    !girlRoutine.requestedByBoy &&
    girlRoutine.activity !== "making_coffee" &&
    girlRoutine.activity !== "serving_coffee";
  const girlDist = dist(boy, girl);
  const sofaSpot = toWorld(HOME_SPOTS.sofaBoy);
  const bedSpot = toWorld(HOME_SPOTS.bedBoy);
  const nearSofa =
    localBoy.z < 7.65 &&
    (dist(boy, toWorld(HOME_SPOTS.sofaCenter)) < 2.45 ||
      dist(boy, toWorld(HOME_SPOTS.sofaApproach)) < 1.75);
  const nearBed =
    localBoy.z > 7.65 &&
    (dist(boy, toWorld(HOME_SPOTS.bedCenter)) < 2.75 ||
      dist(boy, toWorld(HOME_SPOTS.bedApproach)) < 1.85);

  // Prefer "Ask her to make coffee" when standing right beside her (and closer to her
  // than to his own empty sofa/bed seat); otherwise let him sit/lie easily!
  if (canAskGirl && girlDist < 2.1) {
    const boySideSofaDist = dist(boy, sofaSpot);
    const boySideBedDist = dist(boy, bedSpot);
    const closerToOwnSeat =
      (nearSofa && boySideSofaDist + 0.35 < girlDist) ||
      (nearBed && boySideBedDist + 0.35 < girlDist);
    if (!closerToOwnSeat) {
      return {
        kind: "ask_girl_coffee",
        action: "Ask her to make coffee",
        x: girl.x,
        z: girl.z,
      };
    }
  }

  // 5. Lounge sofa: boy sits on his cushion (watching TV / relaxing)
  if (nearSofa) {
    return {
      kind: "sit_sofa",
      action: "Sit on sofa",
      x: sofaSpot.x,
      z: sofaSpot.z,
    };
  }

  // 6. Bedroom bed: boy lies down on his side of the bed
  if (nearBed) {
    return {
      kind: "lie_bed",
      action: "Lie on bed",
      x: bedSpot.x,
      z: bedSpot.z,
    };
  }

  // 7. Anywhere else in the apartment within conversational range of the girl
  if (canAskGirl && girlDist < 3.4) {
    return {
      kind: "ask_girl_coffee",
      action: "Ask her to make coffee",
      x: girl.x,
      z: girl.z,
    };
  }

  return undefined;
}
