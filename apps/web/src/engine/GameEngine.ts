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
import * as T from "three";
import { Renderer, palettes, dispose } from "./Renderer";
import { MoodTransition, beamStrength } from "./moodPresets";
import { buildTrack } from "./TrackBuilder";
import { buildCar } from "./CarBuilder";
import { Effects } from "./Effects";
import { CameraRig } from "./CameraRig";
import { InputManager, loadSettings } from "./InputManager";
import { AudioEngine } from "./AudioEngine";
import { Blocks, FreeRoamPhysics } from "./freeRoam/FreeRoamPhysics";
import { FreeRoamStreamer } from "./freeRoam/FreeRoamStreamer";
import { CityTileBuilder } from "./freeRoam/CityTileBuilder";
import { HeroLandmarkManager } from "./freeRoam/HeroLandmarkManager";
import type { Hub } from "./freeRoam/heroLandmarks";
import type { Manifest, XY } from "./freeRoam/mapData";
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
  get headlights(){return beamStrength(this.settings.headlights,this.mood.state);}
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
  freePhysics?: FreeRoamPhysics;
  freeStreamer?: FreeRoamStreamer;
  freeHeroes?: HeroLandmarkManager;
  freeMap?: Manifest;
  freeGround?: import("three").Mesh;
  freeLoading = false;
  freeError = "";
  freeMapOpen = false;
  freeGps?: XY;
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
    this.model = this.createModel(car, paint);
    this.renderer.world.add(this.model.root);
    this.resize();
  }
  resize = () => {
    this.renderer.resize(this.settings.graphics);
    this.scenery.city.quality(this.settings.graphics);
  };
  start(meta: Stage = this.track, replay?: Replay, short = false) {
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
  async freeRoam() {
    if (this.freeLoading) return;
    this.freeLoading = true;
    this.freeError = "";
    try {
      const manifest = await fetch("/maps/bengaluru/manifest.json").then((r) => {
        if (!r.ok) throw Error("Bengaluru map unavailable");
        return r.json() as Promise<Manifest>;
      });
      this.renderer.dispose();
      this.renderer = new Renderer(this.canvas, 4, this.input.mobile);
      this.rig = new CameraRig(this.renderer.camera);
      this.effects = new Effects(this.renderer.world, palettes[4][2], this.input.mobile);
      this.model = this.createModel(this.car, this.paint);
      this.renderer.world.add(this.model.root);
      const builder = new CityTileBuilder(this.renderer.world);
      this.freeStreamer = new FreeRoamStreamer(manifest, builder);
      this.freePhysics = new FreeRoamPhysics(manifest.boundsM);
      this.freeHeroes = new HeroLandmarkManager(this.renderer.world, manifest.heroes);
      const ground = new T.Mesh(
        new T.PlaneGeometry(40000, 40000),
        new T.MeshLambertMaterial({ color: 0x171a2b }),
      );
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -0.08;
      this.renderer.world.add(ground);
      this.freeGround = ground;
      this.freeMap = manifest;
      const spawn = manifest.heroes[0];
      this.freePhysics.reset({
        x: spawn?.model.x ?? 0,
        z: spawn?.model.z ?? 0,
        yaw: spawn?.model.yaw ?? 0,
      });
      this.model.sync(this.freePhysics.car, 0);
      this.mode = "free";
      this.paused = false;
      this.resize();
      this.update();
    } catch (error) {
      this.freeError = error instanceof Error ? error.message : "Unable to load Free Roam";
      this.update();
    } finally {
      this.freeLoading = false;
    }
  }
  exitFreeRoam() {
    this.freeStreamer?.dispose();
    this.freeHeroes?.dispose();
    this.freeStreamer = undefined;
    this.freeHeroes = undefined;
    this.freePhysics = undefined;
    this.freeMap = undefined;
    this.freeMapOpen = false;
    this.freeGps = undefined;
    this.load(generate());
    this.home();
  }
  fastTravel(hub: Hub) {
    if (!this.freePhysics) return;
    this.freePhysics.reset(hub.model);
    this.freeStreamer?.update(hub.model, this.settings.graphics);
    this.freeMapOpen = false;
    this.model.sync(this.freePhysics.car, 0);
    this.update();
  }
  setGps(hub: Hub) {
    this.freeGps = { x: hub.model.x, z: hub.model.z };
    this.freeMapOpen = false;
    this.update();
  }
  action(key: string) {
    if (this.keyHook(key)) return;
    if (this.mode === "free") {
      if (key === "KeyR" && this.freePhysics && this.freeStreamer) {
        const nearest = this.freeStreamer.nearestRoad(this.freePhysics.car);
        if (nearest) this.freePhysics.reset(nearest);
      }
      if (key === "Escape") this.exitFreeRoam();
      if (key === "KeyM") this.freeMapOpen = !this.freeMapOpen;
      this.update();
      return;
    }
    if (key === "Enter" && this.mode === "home") this.start();
    if (this.mode === "home" || this.mode === "garage") return;
    if (key === "KeyR") this.start(this.track, this.replay, true);
    if (key === "KeyC") this.cam = (this.cam + 1) % (this.replay ? 9 : 5);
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
    this.acc += dt * this.speed;
    if (this.mode === "free") {
      while (this.acc >= FIXED_DT) {
        this.acc -= FIXED_DT;
        const physics = this.freePhysics;
        if (!physics || this.paused) break;
        const input = this.input.read(this.settings);
        physics.step(input, this.freeStreamer?.loaded ?? new Map(), this.freeHeroes?.blocks ?? new Blocks([]));
        this.freeStreamer?.update(physics.car, this.settings.graphics);
      }
    } else {
    while (this.acc >= FIXED_DT) {
      this.acc -= FIXED_DT;
      this.tick();
    }
    }
    if (this.mode === "free") {
      const physics = this.freePhysics;
      if (physics) {
        const c: Vehicle = { ...physics.car };
        const mood = this.mood.sample(this.settings.mood, now);
        this.model.sync(c, 0);
        this.rig.draw(c, this.sim, 0, now * 0.001, this.settings.reducedMotion, dt);
        this.freeHeroes?.update(physics.car, mood, this.settings.graphics);
        this.renderer.applyMood(mood);
        this.model.applyLights(this.headlights, mood.lamps, this.settings.graphics);
        this.effects.tint(mood.dust);
        this.renderer.draw(this.model.root.position);
        if (now - this.uiLast >= 55) {
          this.uiLast = now;
          this.update();
        }
      }
      return;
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
    const mood=this.mood.sample(this.settings.mood,now);
    this.renderer.applyMood(mood);
    this.model.applyLights(this.headlights,mood.lamps,this.settings.graphics);
    this.effects.tint(mood.dust);
    this.scenery.city.applyMood(mood);
    this.scenery.lighting.update(mood,this.model.root.position,c.yaw,this.headlights,this.settings.graphics);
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
    removeEventListener("touchend", this.audio.unlock);
    removeEventListener("keydown", this.audio.unlock);
  }
}
