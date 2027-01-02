import type * as T from "three";
import { clamp, type Vehicle } from "@gravelday/shared";

// Shared physics wheel spin in packages/shared is calibrated in radians for a 0.34 m tire.
export const HERO_WHEEL_RADIUS = 0.34;

export type WheelNode = {
  hub: T.Group;
  spin?: T.Group;
  front: boolean;
  // Always stored in vehicle world-space meters (rawRadius * vehicleScale).
  radius?: number;
};

export type Wheels = WheelNode[];

export type SyncWheelOptions = {
  // Optional clamp for steering angle (e.g. tight ±15 deg on bikes/scooters/autos).
  maxSteerRad?: number;
  // Only apply 4-wheel suspension pitch/roll hub compensation when the parent
  // chassis actually tilts in pitch/roll (skip for 2- and 3-wheelers).
  compensatePitchRoll?: boolean;
};

export function syncVehicleWheels(
  wheels: readonly WheelNode[],
  c: Pick<
    Vehicle,
    | "steerAngle"
    | "wheelSpin"
    | "wheelSpinRad"
    | "phase"
    | "bodyPitchRad"
    | "bodyRollRad"
  >,
  opts: SyncWheelOptions = {},
) {
  const maxSteer = opts.maxSteerRad ?? 0.62;
  const steer = clamp(c.steerAngle, -maxSteer, maxSteer);
  const compensate = opts.compensatePitchRoll ?? true;

  for (const { hub, spin, front, radius } of wheels) {
    const side = hub.position.x > 0 ? 1 : 0;
    const index = (front ? 0 : 2) + side;
    if (compensate) {
      hub.userData.restHeight ??= hub.position.y;
      hub.position.y =
        hub.userData.restHeight +
        (c.bodyPitchRad * hub.position.z - c.bodyRollRad * hub.position.x) *
          0.86;
    }
    hub.rotation.y = front ? -steer : 0;
    const worldRadius = Math.max(0.05, radius ?? HERO_WHEEL_RADIUS);
    const heroRad = c.phase ? c.wheelSpinRad[index] : c.wheelSpin;
    (spin ?? hub).rotation.x = (-heroRad * HERO_WHEEL_RADIUS) / worldRadius;
  }
}
