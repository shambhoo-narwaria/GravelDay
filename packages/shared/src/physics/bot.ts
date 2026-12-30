import { clamp, angle } from "../prng";
import type { Input } from "../types";
import type { Race } from "./simulation";
export function bot(sim: Race, skill = 0.8): Input {
  const { car: c, track: t } = sim,
    p = t.points,
    n = p.length;
  const k = Math.floor(sim.progress * n) + n * 100,
    v = c.forwardSpeedKmh / 3.6;
  const goal =
    p[(k + Math.round(((9 + Math.max(0, v) * 0.57) * n) / t.length)) % n];
  const yaw = angle(Math.atan2(goal.x - c.x, c.z - goal.z) - c.yaw);
  let bend = 0.001;
  for (let i = 0; i < 19; i++)
    bend = Math.max(bend, Math.abs(p[(k + i) % n].curve));
  const speed = Math.min(22 + skill * 12, Math.sqrt((11 + skill * 6) / bend));
  return {
    throttle: clamp((speed - v) * 0.7, 0, 1),
    brake: clamp((v - speed - 1.2) * 0.27, 0, 1),
    steer: clamp(yaw * 2.15 - c.yawRate * 0.08 - c.slipAngleDeg * 0.008, -1, 1),
    handbrake: Math.abs(yaw) > 0.75 && v > 19 && skill > 0.7 ? 1 : 0,
  };
}
