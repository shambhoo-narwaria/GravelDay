import { clamp, type Vehicle } from "@gravelday/shared";
import { motion, recover, type Strike } from "../freeRoam/TrafficDynamics";
import type { TrafficFlow, Driver } from "../freeRoam/TrafficFlow";
import type { Route } from "../freeRoam/Navigation";
import { pointAt } from "./StoryRoute";
import { MissionEngine } from "./MissionEngine";

export class SpecialVehicleAI {
  actors: Driver[];
  constructor(
    readonly mission: MissionEngine,
    readonly route: Route,
    readonly flow: TrafficFlow,
  ) {
    this.actors = flow.special;
    flow.profile = mission.m.trafficProfile;
    const add = (role: Driver["role"], at: number, paint = 0) => {
      const p = pointAt(route, at);
      this.actors.push({
        ...p,
        role,
        at,
        index: 0,
        kind: "car",
        cruise: 38,
        speed: 0,
        paint,
        brake: false,
        path: [],
        motion: motion(),
        integrity: 1,
      });
    };
    const id = mission.m.id;
    if (id === 3) {
      add("pursuer", 2);
      add("pursuer", 15);
    }
    if (id === 5) add("tail", 63);
    if (id === 8) {
      add("escort", 28);
      add("escort", 56);
    }
    if (id === 9) add("rival", 7);
    if (id === 10) add("boss", 138);
    if (id === 1 || id === 7)
      for (let at = 115; at < route.length - 90; at += id === 7 ? 146 : 285)
        add("pace", at, Math.floor(at) % 3);
  }
  hit(s: Strike) {
    const a = s.target;
    if (a.role === "tail") this.mission.bumped = true;
    if (a.role === "escort" && a.integrity && s.power > 0.08) {
      a.integrity -= s.power * 1.9 + Math.min(0.5, s.slide / 35);
      if (a.integrity <= 0) {
        this.mission.kills++;
        a.integrity = 0;
      }
    }
  }
  step(car: Vehicle, meters: number, dt: number) {
    const m = this.mission,
      r = this.route;
    let done = false;
    m.distance = Infinity;
    for (let i = 0; i < this.actors.length; i++) {
      if (this.actors[i].integrity === 0) {
        this.actors.splice(i--, 1);
        continue;
      }
      const a = this.actors[i],
        behind = meters - a.at,
        previous = a.yaw;
      const d = Math.hypot(car.x - a.x, car.z - a.z);
      if (a.role === "pace" && (behind < -155 || behind > 80)) continue;
      if (a.role !== "pace") m.distance = Math.min(m.distance, d);
      const pursuit = a.role === "pursuer" || a.role === "escort";
      let lane = 0;
      let speed = 0;
      if (pursuit) {
        lane = (i ? 1 : -1) * clamp(d / 12, 0.4, 1.6);
        speed = clamp(
          car.speedMs + behind * 0.29 + (i ? 1 : -2),
          3,
          a.role === "escort" ? 35 : 29,
        );
      } else if (a.role === "tail") {
        speed =
          19 + 2 * Math.sin(m.elapsed * 0.23) + clamp((64 - d) * 0.12, -4, 3);
        lane = 0.76 * Math.sin(m.elapsed * 0.18);
      } else if (a.role === "rival") {
        speed = 33 + clamp(behind * 0.026, -5, 3);
        lane = 1.25;
      } else if (a.role === "boss") speed = 28 + clamp(behind * 0.035, -5, 5);
      else {
        lane = (a.paint % 2 ? 1 : -1) * 2.25;
        speed = behind < -145 ? 0 : 6;
      }
      // Read upcoming corners and make room for a slower lead vehicle.
      const p = pointAt(r, a.at),
        look = pointAt(r, a.at + Math.max(12, a.speed * 1.45));
      if (Math.cos(p.yaw - look.yaw) < 0.86) speed = Math.min(speed, 12);
      for (const other of this.flow.cars) {
        const dx = other.x - a.x,
          dz = other.z - a.z;
        if (dx * dx + dz * dz > 26 * 26) continue;
        const forward = dx * Math.sin(p.yaw) - dz * Math.cos(p.yaw);
        const side = dx * Math.cos(p.yaw) + dz * Math.sin(p.yaw);
        if (forward > 0 && Math.abs(side) < 1.9) {
          lane = side > 0 ? -1.5 : 1.5;
          speed = Math.min(speed, Math.max(8, other.speed + forward * 0.48));
        }
      }
      const state = a.motion!;
      state.cooldown = Math.max(0, state.cooldown - dt);
      if (state.hold > 0) speed *= 0.48;
      a.brake = speed < a.speed - 0.25;
      a.speed += clamp(
        speed - a.speed,
        -8 * dt,
        dt * (a.role === "tail" ? 5 : 8),
      );
      a.at = Math.min(r.length, a.at + dt * a.speed);
      const next = pointAt(r, a.at);
      state.lane += (lane - state.lane) * dt * 3;
      a.y = next.y;
      a.x = next.x + Math.cos(next.yaw) * state.lane;
      a.z = next.z + Math.sin(next.yaw) * state.lane;
      a.yaw = next.yaw;
      recover(a, previous, dt);
      if (a.role === "rival")
        m.lead = (r.length - a.at) / Math.max(12, a.speed);
      if (a.role !== "pace" && a.at >= r.length) done = true;
    }
    return done;
  }
}
