import { flag, mix, spawn, type Peer, type Snapshot } from "@gravelday/shared";
import { buildCar } from "./CarBuilder";
import { dispose, sign } from "./Renderer";
import type { GameEngine } from "./GameEngine";
import * as T from "three";
class Remote {
  model: ReturnType<typeof buildCar>;
  frames: (Snapshot & { time: number })[] = [];
  badge: T.Mesh;
  constructor(
    public g: GameEngine,
    peer: Peer,
  ) {
    this.model = buildCar(peer.carId, peer.paintId);
    this.badge = new T.Mesh(
      new T.PlaneGeometry(2.8, 0.46),
      sign(flag(peer.countryCode) + " " + peer.username),
    );
    g.renderer.world.add(this.model.root, this.badge);
    this.model.root.visible = this.badge.visible = false;
  }
  push(s: Snapshot) {
    this.frames.push({ ...s, time: performance.now() });
    if (this.frames.length > 12) this.frames.shift();
  }
  draw() {
    const t = performance.now() - 100;
    while (this.frames.length > 2 && this.frames[1].time < t)
      this.frames.shift();
    const [a, b = a] = this.frames;
    if (!a) return;
    const u = Math.min(1, Math.max(0, (t - a.time) / (b.time - a.time || 1)));
    const car = spawn(this.g.track.points[0]);
    for (const key of ["x", "y", "z", "yaw", "vx", "vz"] as const)
      car[key] = mix(a[key], b[key], u);
    car.steerAngle = a.steer;
    car.braking = a.brake || a.handbrake;
    car.wheelSpin = (a.progress * this.g.track.length) / 0.34;
    this.model.root.visible = this.badge.visible = true;
    this.model.sync(car);
    this.model.applyLights(
      this.g.mood.state.beams,
      this.g.mood.state.lamps,
      this.g.settings.graphics,
    );
    this.badge.position.copy(this.model.root.position);
    this.badge.position.y += 2.45;
    this.badge.quaternion.copy(this.g.renderer.camera.quaternion);
  }
}
export class RemoteCars {
  cars = new Map<string, Remote>();
  constructor(g: GameEngine, peers: Peer[]) {
    for (const peer of peers) this.cars.set(peer.id, new Remote(g, peer));
  }
  draw() {
    this.cars.forEach((c) => c.draw());
  }
  dispose() {
    this.cars.forEach((c) => {
      if (c.model.root.parent) dispose(c.model.root);
      if (c.badge.parent) dispose(c.badge);
    });
  }
}
