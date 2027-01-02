import { describe, expect, it } from "vitest";
import { shouldKeepFlyoverParapetPoint } from "../src/engine/freeRoam/CityTileBuilder";
import { deckAt } from "../src/engine/freeRoam/FreeRoamPhysics";
import {
  PORCH,
  COMPOUND_GATE,
  isInsideHomeCompound,
} from "../src/engine/freeRoam/SharedHome";
import type { Road } from "../src/engine/freeRoam/mapData";

function makeElevatedRoad(
  p: number[],
  heights: number[],
  widthM = 10,
): Road {
  return {
    name: "Test Flyover",
    highway: "trunk",
    widthM,
    p,
    heights,
  };
}

describe("Flyover parapet & merge fixes", () => {
  it("suppresses concrete parapets at same-level ramp merges/intersections while keeping outer & overpass parapets", () => {
    const mainFlyover = makeElevatedRoad(
      [0, 0, 0, -80],
      [6, 6],
      10,
    );
    const mergingRamp = makeElevatedRoad(
      [-20, -20, 0, -45, 20, -70],
      [6, 6, 6],
      8,
    );
    const lowerUnderpass = makeElevatedRoad(
      [-30, -45, 30, -45],
      [0.5, 0.5],
      10,
    );

    // Edge point of mainFlyover RIGHT WHERE mergingRamp crosses at the same elevation (y = 6) -> MUST suppress parapet!
    expect(
      shouldKeepFlyoverParapetPoint(
        mainFlyover,
        [mainFlyover, mergingRamp, lowerUnderpass],
        -5,
        6,
        -45,
      ),
    ).toBe(false);

    // Outer edge of mainFlyover away from the ramp (z = -5) -> MUST keep parapet!
    expect(
      shouldKeepFlyoverParapetPoint(
        mainFlyover,
        [mainFlyover, mergingRamp, lowerUnderpass],
        5,
        6,
        -5,
      ),
    ).toBe(true);

    // Overpass edge above a ground-level road (y = 6 vs y = 0.5) -> MUST keep parapet so cars don't fall off!
    expect(
      shouldKeepFlyoverParapetPoint(
        mainFlyover,
        [mainFlyover, lowerUnderpass],
        5,
        6,
        -45,
      ),
    ).toBe(true);
  });

  it("removes invisible inner guardrail on same-level flyover merges while keeping outer drop-off guardrails solid", () => {
    const leftDeck = makeElevatedRoad([-4.5, 0, -4.5, -80], [6, 6], 8);
    const rightDeck = makeElevatedRoad([4.5, 0, 4.5, -80], [6, 6], 8);

    // Steering toward the inner merge side between leftDeck and rightDeck -> open (Infinity)
    const mergeProbe = deckAt(
      [leftDeck, rightDeck],
      { x: -1.5, z: -40, y: 6 },
      0,
    );
    expect(mergeProbe.width).toBe(Infinity);

    // Steering toward the exposed outer drop-off edge of leftDeck -> solid guardrail!
    const outerProbe = deckAt(
      [leftDeck, rightDeck],
      { x: -7.5, z: -40, y: 6 },
      0,
    );
    expect(Number.isFinite(outerProbe.width)).toBe(true);
  });
});

describe("Our Home compound NPC exclusion boundary", () => {
  it("excludes NPCs from the front hedges, compound wall, courtyard, and house while keeping outer street clear", () => {
    // Right front compound wall & hedge (where NPC clipped in Screenshot 2)
    expect(
      isInsideHomeCompound({ x: PORCH.x + 5.2, z: PORCH.z - 6.0 }),
    ).toBe(true);
    // Front driveway & gate courtyard
    expect(isInsideHomeCompound(COMPOUND_GATE)).toBe(true);
    expect(isInsideHomeCompound({ x: PORCH.x, z: PORCH.z - 15 })).toBe(true);
    // Inside the house
    expect(isInsideHomeCompound({ x: PORCH.x, z: PORCH.z + 5 })).toBe(true);

    // Adjacent street roadway well outside the compound walls stays walkable/drivable
    expect(
      isInsideHomeCompound({ x: PORCH.x + 8.5, z: PORCH.z - 6.0 }),
    ).toBe(false);
    expect(
      isInsideHomeCompound({ x: PORCH.x, z: PORCH.z - 28.0 }),
    ).toBe(false);
  });
});
