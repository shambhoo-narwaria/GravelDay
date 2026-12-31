import { PHYSICS_VERSION } from "../physics/vehicleSpecs";
import { stage } from "../track/archive";
import { generate } from "../track/generator";
import { race, type Race } from "../physics/simulation";
import type { Replay, Input, Platform } from "../types";
import { decode, encode } from "./codec";
export function capture(
  s: Race,
  inputs: Input[],
  carId = 0,
  paintId = 0,
  platform: Platform = "desktop",
): Replay {
  return {
    version: 1,
    physicsVersion: PHYSICS_VERSION,
    seed: s.track.seed,
    stageDate: s.track.date,
    tickCount: s.tick,
    claimedTimeMs: s.lapTimeMs,
    finalHash: s.stateHash,
    carId,
    paintId,
    platform,
    inputs: encode(inputs),
  };
}
export function verifyReplay(r: Replay) {
  try {
    if (r.physicsVersion !== PHYSICS_VERSION)
      throw Error("Replay uses an incompatible physics version");
    const meta = stage(r.stageDate);
    if (r.version !== 1 || r.seed !== meta.seed || r.claimedTimeMs < 20000)
      throw Error("Invalid metadata");
    const inputs = decode(r.inputs);
    if (inputs.some((i) => i.shift))
      throw Error("Manual shifts are only available in practice");
    if (inputs.length !== r.tickCount || encode(inputs) !== r.inputs)
      throw Error("Invalid input stream");
    const sim = race(generate(meta));
    for (const i of inputs) sim.step(i);
    if (
      !sim.finished ||
      sim.tick !== r.tickCount ||
      sim.lapTimeMs !== r.claimedTimeMs ||
      sim.stateHash !== r.finalHash
    )
      throw Error("Replay mismatch");
    return {
      verified: true,
      lapTimeMs: sim.lapTimeMs,
      stateHash: sim.stateHash,
      reason: "",
    };
  } catch (err) {
    return {
      verified: false,
      lapTimeMs: 0,
      stateHash: "",
      reason: err instanceof Error ? err.message : "Bad replay",
    };
  }
}
