import type { PerspectiveCamera, Vector3 } from "three";
import type { GameEngine } from "./GameEngine";

export class PhotoSession {
  readonly time: number;
  readonly paused: boolean;
  yaw: number;
  pitch = 0.185;
  distance: number;
  fov = 44;
  snap = false;
  constructor(game: GameEngine) {
    this.paused = game.paused;
    this.time = game.last * 0.001;
    this.yaw = (game.roam?.car ?? game.sim.car).yaw + 0.64;
    this.distance = 7.6;
  }
  orbit(dx: number, dy: number) {
    this.yaw += dx * 0.007;
    this.pitch = Math.min(1.45, Math.max(-0.025, this.pitch + dy * 0.005));
  }
  frame(camera: PerspectiveCamera, car: Vector3) {
    const distance = this.distance * Math.max(1, 0.82 / camera.aspect);
    const h = distance * Math.cos(this.pitch);
    const y = car.y + 0.94 + Math.sin(this.pitch) * distance;
    camera.position.set(
      car.x - h * Math.sin(this.yaw),
      y,
      car.z + h * Math.cos(this.yaw),
    );
    camera.lookAt(car.x, car.y + 0.69, car.z);
    camera.fov = this.fov;
    camera.updateProjectionMatrix();
  }
  capture(canvas: HTMLCanvasElement) {
    if (!this.snap) return;
    this.snap = false;
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = "GRAVELDAY-" + Date.now() + ".png";
    a.click();
  }
}
