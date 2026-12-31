import { GATES } from "../constants";
import type { TrackData } from "../track/schema";
import { trackQuery } from "../track/query";
import type { Input } from "../types";
import { spawn, stepCar, telemetry } from "./vehicle";
import { official, vehicleSpec } from "./vehicleSpecs";
import { ranked, type Tuning } from "./tuning";
import { quantize } from "../replay/codec";
import { hash } from "../prng";
export function race(track: TrackData, tuning: Tuning = { ...ranked }) {
  let saved = tuning.drive,
    spec = saved ? vehicleSpec(tuning.vehicleId, saved) : official;
  const query = trackQuery(track),
    car = spawn(track.points[0]);
  const sim = {
    track,
    car,
    get telemetry() {
      return telemetry(car);
    },
    tuning,
    tick: 0,
    checkpoint: 0,
    surface: "dirt" as ReturnType<typeof query>["surface"],
    stuck: 0,
    progress: 0,
    finished: false,
    checksum: track.seed,
    get lapTimeMs() {
      return Math.round((sim.tick * 1000) / 60);
    },
    get stateHash(): string {
      return hash(
        JSON.stringify([car, sim.tick, sim.checkpoint]),
        sim.checksum,
      ).toString(16);
    },
    step(input: Input) {
      if (sim.finished) return;
      const i = quantize(input);
      sim.checksum = hash(
        String.fromCharCode(
          i.throttle * 255,
          i.brake * 255,
          i.steer * 127 + 127,
          i.handbrake,
        ),
        sim.checksum,
      );
      if (saved !== tuning.drive) {
        saved = tuning.drive;
        spec = saved ? vehicleSpec(tuning.vehicleId, saved) : official;
      }
      const q = stepCar(car, i, query, tuning, spec);
      sim.surface = q.surface;
      sim.tick++;
      let diff = q.t - (sim.progress % 1);
      diff -= Math.round(diff);
      if (Math.abs(diff) < 0.01) sim.progress += diff;
      if (sim.progress * GATES >= sim.checkpoint + 1 && diff > 0)
        sim.checkpoint++;
      sim.stuck =
        q.surface === "offtrack" && Math.abs(car.forwardSpeedKmh) < 4
          ? sim.stuck + 1
          : 0;
      if (sim.stuck > 240) {
        Object.assign(car, spawn(track.points[q.index]));
        sim.stuck = 0;
      }
      sim.finished = sim.checkpoint >= GATES;
    },
  };
  return sim;
}
export type Race = ReturnType<typeof race>;
