import {
  type Tuning,
  FIXED_DT,
  LapStats,
  makeTargets,
  paceNotes,
  type Target,
  generate,
  race,
  ranked,
  capture,
  decode,
  stage,
  bot,
  mix,
  type Stage,
  type Vehicle,
  type Replay,
  type Input,
  type TrackData,
} from "@gravelday/shared";
import { Renderer, palettes, dispose } from "./Renderer";
import { MoodTransition, beamStrength } from "./moodPresets";
import { buildTrack } from "./TrackBuilder";
import { buildCar } from "./CarBuilder";
import { Effects } from "./Effects";
import { PhotoSession } from "./PhotoSession";
import { CameraRig } from "./CameraRig";
import { InputManager, loadSettings } from "./InputManager";
import { AudioEngine } from "./AudioEngine";
import type { FreeRoam } from "./freeRoam/FreeRoam";
export type Mode = "home" | "race" | "finish" | "replay" | "garage" | "free";
export class GameEngine {
  track = generate();
  sim = race(this.track);
  stats = new LapStats();
  notes = paceNotes(this.track);
  private challenges?: Target[];
  get targets() {
    return this.custom ? [] : (this.challenges ??= makeTargets(this.track));
  }
  finishedAt = 0;
  previous = { ...this.sim.car };
  gantry?: import("three").Object3D;
  renderer!: Renderer;
  model!: ReturnType<typeof buildCar>;
  rig!: CameraRig;
  effects!: Effects;
  scenery!: ReturnType<typeof buildTrack>;
  settings = loadSettings();
  mood = new MoodTransition(this.settings.mood);
  get headlights() {
    return beamStrength(this.settings.headlights, this.mood.state);
  }
  audio = new AudioEngine(this.settings);
  input = new InputManager((key) => this.action(key));
  custom = false;
  mode: Mode = "home";
  roam?: FreeRoam;
  cam = this.settings.camera;
  car = 0;
  paint = 1;
  countdown = 0;
  paused = false;
  photo?: PhotoSession;
  tuning = false;
  speed = 1;
  frames: Input[] = [];
  replay?: Replay;
  lastReplay?: Replay;
  history: Record<number, Tuning> = {};
  update = () => {};
  keyHook = (_key: string) => false;
  finish = (_r: Replay) => {};
  afterStep = () => {};
  afterSeek = () => {};
  beforeDraw = () => {};
  afterDraw = () => {};
  onStart = () => {};
  last = 0;
  uiLast = 0;
  acc = 0;
  raf = 0;
  private lastHit = -60;
  private vibrate(ms: number) {
    if (this.settings.haptics && !this.replay) navigator.vibrate?.(ms);
  }
  constructor(
    public canvas: HTMLCanvasElement,
    private createModel: import("./CarBuilder").ModelFactory = buildCar,
  ) {
    this.input.listenForTilt(this.settings.steering === "tilt");
    this.load(this.track);
    addEventListener("click", this.click);
    addEventListener("resize", this.resize);
    addEventListener("pointerdown", this.audio.unlock);
    addEventListener("touchend", this.audio.unlock, { passive: true });
    addEventListener("keydown", this.audio.unlock);
    let drag: { id: number; x: number } | undefined;
    canvas.onpointerdown = (e) => {
      if (drag || (this.mode !== "garage" && !(this.replay && this.cam === 8)))
        return;
      canvas.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, x: e.clientX };
    };
    canvas.onpointerup =
      canvas.onpointercancel =
      canvas.onlostpointercapture =
        (e: PointerEvent) => {
          if (e.pointerId === drag?.id) drag = undefined;
        };
    canvas.onpointermove = (e) => {
      if (drag?.id !== e.pointerId) return;
      this.rig.orbit += (e.clientX - drag.x) * 0.009;
      drag.x = e.clientX;
    };
    this.raf = requestAnimationFrame(this.loop);
  }
  load(data: TrackData) {
    this.renderer?.dispose();
    this.track = data;
    this.notes = paceNotes(data);
    this.challenges = undefined;
    this.sim = race(data);
    this.sim.car.suspensionRoll = data.points[0].bank;
    this.previous = { ...this.sim.car };
    this.renderer = new Renderer(this.canvas, data.biome, this.input.mobile);
    this.rig = new CameraRig(this.renderer.camera);
    this.scenery = buildTrack(this.renderer.world, data);
    this.gantry = this.renderer.world.getObjectByName("gantry");
    this.effects = new Effects(
      this.renderer.world,
      palettes[data.biome][2],
      this.input.mobile,
    );
    this.equip(this.car, this.paint);
  }
  equip(car: number, paint: number) {
    if (this.model?.root.parent) dispose(this.model.root);
    this.car = car;
    this.paint = paint;
    this.model = this.createModel(car, paint, false, true);
    this.renderer.world.add(this.model.root);
    this.resize();
  }
  resize = () => {
    this.renderer.resize(this.settings.graphics);
    this.scenery.city.quality(this.settings.graphics);
  };
  start(meta: Stage = this.track, replay?: Replay, short = false) {
    this.photo = undefined;
    this.exitRoam();
    if (meta.date !== this.track.date) this.load(generate(meta));
    this.stats = new LapStats();
    this.input.clear();
    this.lastHit = -60;
    this.mode = replay ? "replay" : "race";
    this.replay = replay;
    this.frames = replay ? decode(replay.inputs) : [];
    if (!replay) this.history = {};
    const tune = this.tuning && !replay ? this.sim.tuning : { ...ranked };
    this.sim = race(this.track, { ...tune });
    if (this.tuning && !replay) this.history[0] = { ...tune };
    this.sim.car.suspensionRoll = this.track.points[0].bank;
    this.previous = { ...this.sim.car };
    this.countdown = replay ? 0 : short ? 60 : 180;
    this.paused = false;
    this.acc = 0;
    this.speed = 1;
    this.cam = this.settings.camera;
    this.effects.skids.count = this.effects.j = 0;
    this.effects.dust.count = this.effects.k = 0;
    this.effects.dust.visible = true;
    this.onStart();
    this.update();
  }
  private exitRoam() {
    if (!this.roam) return;
    this.roam.dispose();
    this.roam = undefined;
    this.input.clear();
    this.resize();
    this.rig.last = -1;
  }
  home() {
    this.exitRoam();
    if (this.custom) {
      this.custom = false;
      this.load(generate());
    }
    this.tuning = false;
    this.start(stage());
    this.mode = "home";
    this.countdown = 0;
    this.update();
  }
  cycleCamera() {
    const ids = [0, 1, 2, 4];
    this.cam = this.replay
      ? (this.cam + 1) % 9
      : ids[(ids.indexOf(this.cam) + 1) % ids.length];
  }
  action(key: string) {
    if (this.photo) {
      if (key === "Escape" || key === "KeyP") {
        this.paused = this.photo.paused;
        this.photo = undefined;
        this.roam?.showRoute(true);
        this.input.clear();
        this.rig.last = -1;
        this.update();
      }
      return;
    }
    if (this.keyHook(key)) return;
    if (
      key === "KeyP" &&
      ["free", "race", "replay"].includes(this.mode) &&
      !this.roam?.mapOpen &&
      !this.roam?.loading
    ) {
      this.photo = new PhotoSession(this);
      this.paused = true;
      this.roam?.showRoute(false);
      this.input.clear();
      this.audio.update(undefined);
      this.update();
      return;
    }
    if (this.roam) {
      this.roam.action(key);
      return;
    }
    if (key === "Enter" && this.mode === "home") this.start();
    if (this.mode === "home" || this.mode === "garage") return;
    if (key === "KeyR") this.start(this.track, this.replay, true);
    if (key === "KeyC") this.cycleCamera();
    if (this.replay && /^Digit[1-9]$/.test(key))
      this.cam = Number(key.slice(-1)) - 1;
    if (key === "Escape" || (this.replay && key === "Space"))
      this.paused = !this.paused;
    if (this.paused) this.input.clear();
    this.update();
  }
  // Rebuild the same state from inputs. Skipping rendering and sound keeps seeks quiet.
  seek(tick: number) {
    if (!this.replay) return;
    const target = Math.max(0, Math.min(this.frames.length, Math.round(tick)));
    const sim = (this.sim = race(this.track));
    this.effects.skids.count =
      this.effects.j =
      this.effects.dust.count =
      this.effects.k =
        0;
    for (let i = 0; i < target && !sim.finished; i++) {
      if (this.history[i]) Object.assign(sim.tuning, this.history[i]);
      sim.step(this.frames[i]);
      if (i >= target - 60 && this.settings.graphics !== "Potato")
        this.effects.update(sim.car);
    }
    this.previous = { ...sim.car };
    this.rig.last = -1;
    this.acc = 0;
    this.paused = sim.finished || this.paused;
    this.afterSeek();
    this.update();
  }
  tick(auto = false) {
    if (this.paused || !["race", "replay"].includes(this.mode)) return;
    if (this.countdown > 0) {
      if (this.countdown % 60 === 0) {
        this.audio.beep(740);
        this.vibrate(12);
      }
      if (!--this.countdown) {
        this.audio.beep(1330, 0.23);
        this.vibrate(25);
      }
      return;
    }
    const s = this.sim;
    if (this.replay && this.history[s.tick])
      Object.assign(s.tuning, this.history[s.tick]);
    const input = this.replay
      ? this.frames[s.tick]
      : auto
        ? bot(s)
        : this.input.read(this.settings);
    if (!input || s !== this.sim) {
      if (!input) this.paused = true;
      return;
    }
    if (!this.replay) {
      if (input.handbrake && !this.frames.at(-1)?.handbrake) this.vibrate(14);
      this.frames.push(input);
    }
    this.previous = { ...s.car };
    s.step(input);
    if (!this.replay) {
      if (s.car.hit && !this.previous.hit && s.tick - this.lastHit > 24) {
        this.vibrate(32);
        this.lastHit = s.tick;
      }
      this.stats.step(s);
      const event = this.stats.event;
      if (
        this.settings.guidance &&
        event?.tick === s.tick &&
        !s.finished &&
        event.type !== "gate"
      )
        this.audio.reward(event.type === "drift" ? "drift" : "gate");
    }
    this.afterStep();
    if (this.settings.graphics !== "Potato") this.effects.update(s.car);
    if (s.finished) {
      this.input.clear();
      this.vibrate(55);
      if (this.replay) this.paused = true;
      else {
        this.mode = "finish";
        this.finishedAt = performance.now();
        this.lastReplay = capture(
          s,
          this.frames,
          this.car,
          this.paint,
          this.input.mobile ? "mobile" : "desktop",
        );
        this.finish(this.lastReplay);
      }
      this.update();
    }
  }
  loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop);
    if (now - this.last < 1000 / this.settings.fps - 1) return;
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (this.photo) {
      const shot = this.photo,
        r = this.roam,
        q = this.settings.graphics,
        c = r?.car ?? this.sim.car;
      const s = this.mood.sample(this.settings.mood, now);
      this.model.sync(c, 0, this.settings.reducedMotion, true);
      const pos = this.model.root.position;
      if (r) pos.y = 0.078;
      this.model.applyLights(this.headlights, s.lamps, q);
      shot.frame(this.renderer.camera, pos);
      this.renderer.applyMood(s, this.settings.reducedMotion, 0, shot.time);
      if (r) {
        r.city.applyMood(s, pos, c.yaw, this.headlights, q);
        r.heroes.update(r.car, s, q);
      } else {
        this.scenery.city.applyMood(s);
        this.scenery.detail.apply(s, q);
        this.scenery.lighting.update(s, pos, c.yaw, this.headlights, q);
      }
      this.renderer.draw(pos, r?.city.lighting ?? this.scenery.lighting, !!r);
      shot.capture(this.canvas);
      if (now - this.uiLast >= 100) {
        this.uiLast = now;
        this.update();
      }
      return;
    }
    if (this.roam) {
      this.roam.frame(now, dt);
      return;
    }
    this.acc += dt * this.speed;
    while (this.acc >= FIXED_DT) {
      this.acc -= FIXED_DT;
      this.tick();
    }
    const c: Vehicle = { ...this.sim.car };
    for (const key of ["x", "y", "z", "yaw", "wheelSpin"] as const)
      c[key] = mix(
        this.previous[key],
        c[key],
        this.paused || this.sim.finished ? 1 : this.acc / FIXED_DT,
      );
    const id =
      this.mode === "home" ? -1 : this.mode === "garage" ? -2 : this.cam;

    const arch = this.gantry;
    if (arch)
      arch.visible =
        id !== -2 && (id !== -1 || this.renderer.camera.aspect > 0.91);
    const result = this.mode === "finish";
    if (result) {
      this.effects.dust.visible = false;
      if (arch) arch.visible = false;
    }
    this.model.sync(c, result ? 0 : id, this.settings.reducedMotion);
    this.rig.draw(
      c,
      this.sim,
      result ? -3 : id,
      (now - (result ? this.finishedAt : 0)) * 0.001,
      this.settings.reducedMotion,
      dt,
    );
    this.audio.update(
      id < 0 || this.paused || this.mode === "finish" ? undefined : c,
    );
    const mood = this.mood.sample(this.settings.mood, now);
    this.renderer.applyMood(
      mood,
      this.settings.reducedMotion,
      c.forwardSpeedKmh,
    );
    this.model.applyLights(this.headlights, mood.lamps, this.settings.graphics);
    this.effects.tint(
      mood.dust,
      mood.wet,
      this.settings.graphics,
      this.renderer.camera,
    );
    this.scenery.city.applyMood(mood);
    this.scenery.lighting.update(
      mood,
      this.model.root.position,
      c.yaw,
      this.headlights,
      this.settings.graphics,
    );
    this.scenery.lights.forEach((m, i) =>
      m.color.set(
        this.countdown > 0
          ? this.countdown > 120 - i * 60
            ? "#fe2517"
            : "#2f222e"
          : "#44ff79",
      ),
    );
    this.beforeDraw();
    this.scenery.detail.apply(mood, this.settings.graphics);
    this.renderer.draw(this.model.root.position, this.scenery.lighting);
    this.afterDraw();
    if (this.mode !== "home" && now - this.uiLast >= 55) {
      this.uiLast = now;
      this.update();
    }
  };
  click = () => this.audio.beep(950, 0.047, 0.09);
  dispose() {
    removeEventListener("click", this.click);
    cancelAnimationFrame(this.raf);
    this.input.dispose();
    this.audio.dispose();
    this.exitRoam();
    this.renderer.dispose();
    removeEventListener("resize", this.resize);
    removeEventListener("pointerdown", this.audio.unlock);
    removeEventListener("touchend", this.audio.unlock);
    removeEventListener("keydown", this.audio.unlock);
  }
}
