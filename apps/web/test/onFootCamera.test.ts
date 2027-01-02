import { describe, expect, it } from "vitest";
import * as T from "three";
import type { Vehicle } from "@gravelday/shared";
import { OnFootController } from "../src/engine/freeRoam/OnFootController";
import type { Atlas } from "../src/engine/freeRoam/mapData";

const DUMMY_ATLAS = {
  manifest: {
    boundsM: { minX: -500, maxX: 500, minZ: -500, maxZ: 500 },
    heroes: [],
    tileSize: 200,
  },
  overview: { roads: [], labels: [] },
} as unknown as Atlas;

function makeOnFootController() {
  const parent = new T.Group();
  const ctrl = new OnFootController(
    parent,
    { minX: -500, maxX: 500, minZ: -500, maxZ: 500 },
    false,
  );
  const car = {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    speedKmh: 0,
    vx: 0,
    vz: 0,
  } as unknown as Vehicle;
  ctrl.exitCar(car, new Map());
  // Finish exiting transition cleanly into "on_foot" phase and step clear of the car
  for (let i = 0; i < 90; i++) {
    ctrl.step(1 / 60, { moveX: 0, moveY: 0, sprint: false }, car, new Map(), [], [], DUMMY_ATLAS);
  }
  for (let i = 0; i < 60; i++) {
    ctrl.step(1 / 60, { moveX: 0, moveY: 1, sprint: false }, car, new Map(), [], [], DUMMY_ATLAS);
  }
  return { ctrl, car };
}

describe("GTA-style on-foot auto-follow camera", () => {
  it("smoothly rotates the camera right/left when turning without mouse drag", () => {
    const { ctrl, car } = makeOnFootController();
    expect(ctrl.phase).toBe("on_foot");
    const startYaw = ctrl.camYaw;

    // Walk right (D) for 1 second without touching mouse
    for (let i = 0; i < 60; i++) {
      ctrl.step(1 / 60, { moveX: 1, moveY: 0.35, sprint: false }, car, new Map(), [], [], DUMMY_ATLAS);
    }
    expect(ctrl.camYaw).toBeGreaterThan(startYaw + 0.45);

    // Walk left (A) for 1.5 seconds — camera rotates back to the left
    const midYaw = ctrl.camYaw;
    for (let i = 0; i < 90; i++) {
      ctrl.step(1 / 60, { moveX: -1, moveY: 0.35, sprint: false }, car, new Map(), [], [], DUMMY_ATLAS);
    }
    expect(ctrl.camYaw).toBeLessThan(midYaw - 0.55);
  });

  it("does not whip the camera 180° when walking straight backward (S)", () => {
    const { ctrl, car } = makeOnFootController();
    const startYaw = ctrl.camYaw;

    for (let i = 0; i < 60; i++) {
      ctrl.step(1 / 60, { moveX: 0, moveY: -1, sprint: false }, car, new Map(), [], [], DUMMY_ATLAS);
    }
    expect(Math.abs(ctrl.camYaw - startYaw)).toBeLessThan(0.05);
  });

  it("pauses auto-follow while manual mouse/touch look is active and resumes smoothly after ~1.5s", () => {
    const { ctrl, car } = makeOnFootController();
    // Player drags mouse to look right by 0.6 rad
    ctrl.addLook(0.6, 0.25);
    ctrl.step(1 / 60, { moveX: 1, moveY: 0, sprint: false }, car, new Map(), [], [], DUMMY_ATLAS);
    const afterDragYaw = ctrl.camYaw;
    expect(afterDragYaw).toBeCloseTo(0.6, 3);

    // For the next 0.8 seconds (inside 1.5s hold), auto-follow must NOT fight the manual angle
    for (let i = 0; i < 48; i++) {
      ctrl.step(1 / 60, { moveX: 1, moveY: 0, sprint: false }, car, new Map(), [], [], DUMMY_ATLAS);
    }
    expect(ctrl.camYaw).toBeCloseTo(afterDragYaw, 3);

    // After the 1.5s hold expires and the player keeps turning, camera resumes auto-following
    for (let i = 0; i < 90; i++) {
      ctrl.step(1 / 60, { moveX: 1, moveY: 0.25, sprint: false }, car, new Map(), [], [], DUMMY_ATLAS);
    }
    expect(ctrl.camYaw).toBeGreaterThan(afterDragYaw + 0.35);
    expect(ctrl.camPitch).toBeLessThan(0.42);
  });
});
