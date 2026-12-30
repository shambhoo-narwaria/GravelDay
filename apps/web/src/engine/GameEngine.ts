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
import { buildTrack } from "./TrackBuilder";
import { buildCar } from "./CarBuilder";
import { Effects } from "./Effects";
import { CameraRig } from "./CameraRig";
import { InputManager, defaults } from "./InputManager";
import { AudioEngine } from "./AudioEngine";
export type Mode = "home" | "race" | "finish" | "replay" | "garage";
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
  lights!: ReturnType<typeof buildTrack>;
  settings = {
    ...defaults,
    ...(JSON.parse(localStorage.getItem("gd.settings") || "{}") as Partial<
      typeof defaults
    >),
  };
  audio = new AudioEngine(this.settings);
  input = new InputManager((key) => this.action(key));
  custom = false;
  mode: Mode = "home";
  cam = this.settings.camera;
  car = 0;
  paint = 1;
  countdown = 0;
  paused = false;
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
  drag = false;
  constructor(
    public canvas: HTMLCanvasElement,
    private createModel: import("./CarBuilder").ModelFactory = buildCar,
  ) {
    this.load(this.track);
    addEventListener("click", this.click);
    addEventListener("resize", this.resize);
    addEventListener("pointerdown", this.audio.unlock);
    addEventListener("keydown", this.audio.unlock);
    canvas.onpointerdown = (e) => {
      canvas.setPointerCapture(e.pointerId);
      this.drag = true;
    };
    canvas.onpointerup = () => (this.drag = false);
    canvas.onpointermove = (e) => {
      if (this.drag) this.rig.orbit += e.movementX * 0.009;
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
    this.renderer = new Renderer(this.canvas, data.biome);
    this.rig = new CameraRig(this.renderer.camera);
    this.lights = buildTrack(this.renderer.world, data);
    this.gantry = this.renderer.world.getObjectByName("gantry");
    this.effects = new Effects(this.renderer.world, palettes[data.biome][2]);
    this.equip(this.car, this.paint);
  }
  equip(car: number, paint: number) {
    if (this.model) dispose(this.model.root);
    this.car = car;
    this.paint = paint;
    this.model = this.createModel(car, paint);
    this.renderer.world.add(this.model.root);
    this.resize();
  }
  resize = () => this.renderer.resize(this.settings.graphics);
  start(meta: Stage = this.track, replay?: Replay, short = false) {
    if (meta.date !== this.track.date) this.load(generate(meta));
    this.stats = new LapStats();
    this.input.steer = 0;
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
  home() {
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
  action(key: string) {
    if (this.keyHook(key)) return;
    if (key === "Enter" && this.mode === "home") this.start();
    if (this.mode === "home" || this.mode === "garage") return;
    if (key === "KeyR") this.start(this.track, this.replay, true);
    if (key === "KeyC") this.cam = (this.cam + 1) % (this.replay ? 9 : 5);
    if (this.replay && /^Digit[1-9]$/.test(key))
      this.cam = Number(key.slice(-1)) - 1;
    if (key === "Escape" || (this.replay && key === "Space"))
      this.paused = !this.paused;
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
      if (this.countdown % 60 === 0) this.audio.beep(740);
      if (!--this.countdown) this.audio.beep(1330, 0.23);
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
    if (!this.replay) this.frames.push(input);
    this.previous = { ...s.car };
    s.step(input);
    if (!this.replay) {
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
    this.model.sync(c, result ? 0 : id);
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
    this.lights.forEach((m, i) =>
      m.color.set(
        this.countdown > 0
          ? this.countdown > 120 - i * 60
            ? "#fe2517"
            : "#2f222e"
          : "#44ff79",
      ),
    );
    this.beforeDraw();
    this.renderer.draw(this.model.root.position);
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
    this.renderer.dispose();
    removeEventListener("resize", this.resize);
    removeEventListener("pointerdown", this.audio.unlock);
    removeEventListener("keydown", this.audio.unlock);
  }
}
