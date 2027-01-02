import {
  applyFingerCurlPreset,
  collectMixamoBones,
  type FullMixamoBones,
} from "../car/mixamoIK";
import type { StrikeMove } from "./FightingSkill";
import * as T from "three";
import { angle, clamp } from "@gravelday/shared";
import { dispose } from "../Renderer";

export type CharacterRole = "boy" | "girl";
export type AnimState = "idle" | "walk" | "run" | "emote";

type LoadedTemplate = {
  scene: T.Group;
  animations: T.AnimationClip[];
};

const MODEL_META: Record<
  CharacterRole,
  { url: string; height: number; facingOffset: number }
> = {
  boy: {
    url: "/models/characters/boy.glb",
    height: 1.8,
    facingOffset: Math.PI, // OpenGame GCD models face +Z -> rotate 180 deg to -Z (yaw=0)
  },
  girl: {
    url: "/models/characters/girl.glb",
    height: 1.7,
    facingOffset: Math.PI, // OpenGame GCD models face +Z -> rotate 180 deg to -Z (yaw=0)
  },
};

const SHARED_ANIM_URLS: Record<string, string> = {
  idle: "/models/characters/anims/idle.glb",
  walk: "/models/characters/anims/walk.glb",
  run: "/models/characters/anims/run.glb",
  emote: "/models/characters/anims/emote.glb",
};

const loadCache = new Map<CharacterRole, Promise<LoadedTemplate>>();
const cityLoadCache = new Map<
  CharacterRole,
  Promise<{
    scene: T.Group;
    sharedMaterial: T.Material;
    animations: T.AnimationClip[];
  }>
>();
let sharedAnimsCache: Promise<T.AnimationClip[]> | undefined;

export function makeInPlaceClip(clip: T.AnimationClip): T.AnimationClip {
  const copy = clip.clone();
  for (const track of copy.tracks) {
    if (!/hips\.position$/i.test(track.name)) continue;
    const values = track.values;
    const frames = Math.floor(values.length / 3);
    if (frames < 2) continue;
    const last = (frames - 1) * 3;
    // OpenGame / Mixamo looping clips are already in-place (net drift ~0) and use
    // Z as vertical hip bounce under a +90deg X Armature rotation. Only strip linear
    // root-motion drift on axes that actually translate >0.35m from start to end,
    // so natural hip sway and vertical jog/walk bounce stay completely intact.
    for (let axis = 0; axis < 3; axis++) {
      const start = values[axis];
      const drift = values[last + axis] - start;
      if (Math.abs(drift) <= 0.35) continue;
      for (let f = 0; f < frames; f++) {
        values[f * 3 + axis] -= drift * (f / (frames - 1));
      }
    }
  }
  return copy;
}

async function createLoader() {
  const [{ GLTFLoader }, { DRACOLoader }, { MeshoptDecoder }] =
    await Promise.all([
      import("three/examples/jsm/loaders/GLTFLoader.js"),
      import("three/examples/jsm/loaders/DRACOLoader.js"),
      import("three/examples/jsm/libs/meshopt_decoder.module.js"),
    ]);
  const manager = new T.LoadingManager();
  const draco = new DRACOLoader(manager).setDecoderPath("/draco/");
  const loader = new GLTFLoader(manager)
    .setDRACOLoader(draco)
    .setMeshoptDecoder(MeshoptDecoder);
  return { loader, draco };
}

async function loadSharedAnimations(): Promise<T.AnimationClip[]> {
  if (sharedAnimsCache) return sharedAnimsCache;
  sharedAnimsCache = (async () => {
    const { loader, draco } = await createLoader();
    try {
      const entries = Object.entries(SHARED_ANIM_URLS);
      const loaded = await Promise.all(
        entries.map(async ([state, url]) => {
          try {
            const gltf = await loader.loadAsync(url);
            const clip = gltf.animations?.[0];
            if (!clip) return null;
            const clean = makeInPlaceClip(clip);
            if (!clean.name) clean.name = state;
            return clean;
          } catch {
            return null;
          }
        }),
      );
      return loaded.filter((c): c is T.AnimationClip => !!c);
    } finally {
      draco.dispose();
    }
  })().catch((e) => {
    sharedAnimsCache = undefined;
    throw e;
  });
  return sharedAnimsCache;
}

export async function loadCharacterGltf(
  role: CharacterRole,
): Promise<LoadedTemplate> {
  const existing = loadCache.get(role);
  if (existing) return existing;
  const task = (async () => {
    const { loader, draco } = await createLoader();
    try {
      const gltf = await loader.loadAsync(MODEL_META[role].url);
      let animations = (gltf.animations ?? []).map(makeInPlaceClip);
      if (!animations.length) {
        animations = await loadSharedAnimations();
      }
      return {
        scene: gltf.scene,
        animations,
      };
    } finally {
      draco.dispose();
    }
  })().catch((e) => {
    loadCache.delete(role);
    throw e;
  });
  loadCache.set(role, task);
  return task;
}

// Deduplicated loader for lightweight city-boy.glb / city-girl.glb sharing the
// exact cached GPU diffuse material from boy.glb / girl.glb across Crowd, TrafficDrivers,
// and DriverModelRegistry with zero duplicate fetches or texture allocations.
export async function loadCityCharacterGltf(role: CharacterRole): Promise<{
  scene: T.Group;
  sharedMaterial: T.Material;
  animations: T.AnimationClip[];
}> {
  const existing = cityLoadCache.get(role);
  if (existing) return existing;
  const task = (async () => {
    const [{ GLTFLoader }, template] = await Promise.all([
      import("three/examples/jsm/loaders/GLTFLoader.js"),
      loadCharacterGltf(role),
    ]);
    const low = await new GLTFLoader().loadAsync(
      "/models/characters/city-" + role + ".glb",
    );
    const source = template.scene.getObjectByProperty("isSkinnedMesh", true) as
      | T.SkinnedMesh
      | undefined;
    const actor = low.scene.getObjectByProperty("isSkinnedMesh", true) as
      | T.SkinnedMesh
      | undefined;
    const sharedMaterial =
      source?.material instanceof T.Material
        ? source.material
        : new T.MeshStandardMaterial({ color: 0xc99c7a, roughness: 0.72 });
    if (actor) {
      actor.material = sharedMaterial;
      actor.castShadow = false;
      actor.receiveShadow = true;
      actor.frustumCulled = false;
    }
    return {
      scene: low.scene,
      sharedMaterial,
      animations: (low.animations ?? []).length
        ? low.animations.map(makeInPlaceClip)
        : template.animations,
    };
  })().catch((e) => {
    cityLoadCache.delete(role);
    throw e;
  });
  cityLoadCache.set(role, task);
  return task;
}

export async function cloneCharacterScene(
  role: CharacterRole,
  crowd = false,
): Promise<LoadedTemplate> {
  const { clone } = await import("three/examples/jsm/utils/SkeletonUtils.js");
  if (crowd) {
    const city = await loadCityCharacterGltf(role);
    return {
      scene: clone(city.scene) as T.Group,
      animations: city.animations,
    };
  }
  const template = await loadCharacterGltf(role);
  return {
    scene: clone(template.scene) as T.Group,
    animations: template.animations,
  };
}

type FallbackLimbs = {
  root: T.Group;
  leftLeg: T.Group;
  rightLeg: T.Group;
  leftArm: T.Group;
  rightArm: T.Group;
  torso: T.Group;
};

function buildFallbackRig(role: CharacterRole): FallbackLimbs {
  const root = new T.Group();
  const scale = role === "girl" ? 0.93 : 1;
  root.scale.setScalar(scale);

  const skin = new T.MeshStandardMaterial({
    color: role === "girl" ? 0xc78962 : 0xb3744d,
    roughness: 0.72,
  });
  const top = new T.MeshStandardMaterial({
    color: role === "girl" ? 0xd94b6a : 0x1e2a3a,
    roughness: 0.65,
  });
  const pants = new T.MeshStandardMaterial({
    color: role === "girl" ? 0x24344c : 0x1e222a,
    roughness: 0.78,
  });
  const hair = new T.MeshStandardMaterial({
    color: 0x181415,
    roughness: 0.85,
  });
  const shoe = new T.MeshStandardMaterial({
    color: 0xf1f2f4,
    roughness: 0.6,
  });

  const makeLimb = (
    mat: T.Material,
    w: number,
    h: number,
    d: number,
    footMat?: T.Material,
  ) => {
    const pivot = new T.Group();
    const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
    mesh.position.y = -h * 0.5;
    mesh.castShadow = true;
    pivot.add(mesh);
    if (footMat) {
      const f = new T.Mesh(new T.BoxGeometry(w * 1.05, 0.1, d * 1.55), footMat);
      f.position.set(0, -h + 0.05, -0.04);
      f.castShadow = true;
      pivot.add(f);
    }
    return pivot;
  };

  const leftLeg = makeLimb(pants, 0.15, 0.82, 0.16, shoe);
  leftLeg.position.set(-0.1, 0.84, 0);
  const rightLeg = makeLimb(pants, 0.15, 0.82, 0.16, shoe);
  rightLeg.position.set(0.1, 0.84, 0);
  root.add(leftLeg, rightLeg);

  const torso = new T.Group();
  torso.position.set(0, 0.84, 0);
  const chest = new T.Mesh(
    new T.BoxGeometry(role === "girl" ? 0.34 : 0.4, 0.54, 0.22),
    top,
  );
  chest.position.y = 0.29;
  chest.castShadow = true;
  torso.add(chest);

  const head = new T.Mesh(new T.SphereGeometry(0.125, 14, 12), skin);
  head.position.set(0, 0.7, 0);
  head.castShadow = true;
  torso.add(head);

  const cap = new T.Mesh(new T.SphereGeometry(0.132, 12, 10), hair);
  cap.position.set(0, 0.74, 0.015);
  cap.scale.set(1, 0.82, 1.04);
  torso.add(cap);
  if (role === "girl") {
    const pony = new T.Mesh(new T.CapsuleGeometry(0.055, 0.2, 6, 8), hair);
    pony.position.set(0, 0.65, 0.14);
    pony.rotation.x = 0.35;
    torso.add(pony);
  }

  const armX = role === "girl" ? 0.22 : 0.26;
  const leftArm = makeLimb(top, 0.11, 0.56, 0.11);
  leftArm.position.set(-armX, 0.51, 0);
  const rightArm = makeLimb(top, 0.11, 0.56, 0.11);
  rightArm.position.set(armX, 0.51, 0);
  torso.add(leftArm, rightArm);

  root.add(torso);
  return { root, leftLeg, rightLeg, leftArm, rightArm, torso };
}

export function findMixamoBone(
  root: T.Object3D,
  name: string,
): T.Object3D | undefined {
  // Three.js GLTFLoader strips colons via PropertyBinding.sanitizeNodeName:
  // "mixamorig:Hips" -> "mixamorigHips". Check sanitized, colon, and bare forms.
  return (
    root.getObjectByName("mixamorig" + name) ??
    root.getObjectByName("mixamorig:" + name) ??
    root.getObjectByName(name)
  );
}

export function matchAnimationClip(
  clips: readonly T.AnimationClip[],
  state: AnimState,
  _role?: CharacterRole,
): T.AnimationClip | undefined {
  if (!clips.length) return undefined;
  const patterns: Record<AnimState, RegExp[]> = {
    idle: [/^standing_idle$/i, /^idle/i, /idle/i],
    // Both characters use smooth natural standard_walk (avoids exaggerated bouncy happy_walk arms)
    walk: [/^standard_walk$/i, /^walk$/i, /^walk/i, /walk/i],
    run: [
      /^jogging$/i,
      /^standard_run$/i,
      /^run$/i,
      /^jog$/i,
      /jog|run|sprint/i,
    ],
    emote: [/two_hand_wave|greeting|wave|cheer|dance-simple/i, /dance|jump/i],
  };
  for (const re of patterns[state]) {
    const hit = clips.find((c) => re.test(c.name));
    if (hit) return hit;
  }
  return state === "run" ? matchAnimationClip(clips, "walk", _role) : clips[0];
}

const _ikS = new T.Vector3();
const _ikE = new T.Vector3();
const _ikH = new T.Vector3();
const _ikToT = new T.Vector3();
const _ikCurSH = new T.Vector3();
const _ikWantSH = new T.Vector3();
const _ikCurPole = new T.Vector3();
const _ikWantPole = new T.Vector3();
const _ikCross = new T.Vector3();
const _ikZAxis = new T.Vector3(0, 0, 1);
const _ikDelta = new T.Quaternion();
const _ikParentQ = new T.Quaternion();
const _ikParentInvQ = new T.Quaternion();
const _ikWorldQ = new T.Quaternion();
const _ikOrigUpperQ = new T.Quaternion();
const _ikOrigForeQ = new T.Quaternion();

export function solveTwoBoneArmIK(
  upper: T.Object3D,
  fore: T.Object3D,
  hand: T.Object3D,
  side: "left" | "right",
  targetWorld: T.Vector3,
  poleDirWorld: T.Vector3,
  blend: number,
  maxBend = 1.15,
) {
  if (blend <= 0.001 || !upper.parent) return;
  upper.updateWorldMatrix(true, true);
  _ikOrigUpperQ.copy(upper.quaternion);
  _ikOrigForeQ.copy(fore.quaternion);

  _ikS.setFromMatrixPosition(upper.matrixWorld);
  _ikE.setFromMatrixPosition(fore.matrixWorld);
  _ikH.setFromMatrixPosition(hand.matrixWorld);

  const l1 = _ikS.distanceTo(_ikE);
  const l2 = _ikE.distanceTo(_ikH);
  if (l1 < 0.02 || l2 < 0.02) return;

  _ikToT.subVectors(targetWorld, _ikS);
  const rawD = _ikToT.length();
  if (rawD < 1e-5) return;
  const d = clamp(rawD, Math.abs(l1 - l2) + 0.04, (l1 + l2) * 0.99);
  const cosElbow = clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1);
  // Keep elbow within an anatomical bend range (8°..maxBend)
  const bendAngle = clamp(Math.PI - Math.acos(cosElbow), 0.14, maxBend);

  // 1. Pure 1-axis Mixamo elbow hinge around local Z (zero X/Y twist on the forearm!)
  fore.quaternion.setFromAxisAngle(
    _ikZAxis,
    side === "right" ? -bendAngle : bendAngle,
  );
  upper.updateMatrixWorld(true);

  // 2. Swing UpperArm so the shoulder->hand chord aims directly at targetWorld
  _ikH.setFromMatrixPosition(hand.matrixWorld);
  _ikCurSH.subVectors(_ikH, _ikS);
  if (_ikCurSH.lengthSq() < 1e-8) return;
  _ikCurSH.normalize();
  _ikWantSH.copy(_ikToT).divideScalar(rawD);

  _ikDelta.setFromUnitVectors(_ikCurSH, _ikWantSH);
  upper.parent.getWorldQuaternion(_ikParentQ);
  _ikParentInvQ.copy(_ikParentQ).invert();
  upper.getWorldQuaternion(_ikWorldQ);
  _ikWorldQ.premultiply(_ikDelta);
  upper.quaternion.copy(_ikParentInvQ).multiply(_ikWorldQ);
  upper.updateMatrixWorld(true);

  // 3. Roll UpperArm around wantSH so the bent elbow points cleanly along poleDirWorld
  _ikE.setFromMatrixPosition(fore.matrixWorld);
  _ikCurPole.subVectors(_ikE, _ikS);
  _ikCurPole.addScaledVector(_ikWantSH, -_ikCurPole.dot(_ikWantSH));
  _ikWantPole
    .copy(poleDirWorld)
    .addScaledVector(_ikWantSH, -poleDirWorld.dot(_ikWantSH));
  if (_ikCurPole.lengthSq() > 1e-6 && _ikWantPole.lengthSq() > 1e-6) {
    _ikCurPole.normalize();
    _ikWantPole.normalize();
    const dot = clamp(_ikCurPole.dot(_ikWantPole), -1, 1);
    _ikCross.crossVectors(_ikCurPole, _ikWantPole);
    const rollAngle = Math.atan2(_ikCross.dot(_ikWantSH), dot);
    _ikDelta.setFromAxisAngle(_ikWantSH, rollAngle);
    upper.getWorldQuaternion(_ikWorldQ);
    _ikWorldQ.premultiply(_ikDelta);
    upper.quaternion.copy(_ikParentInvQ).multiply(_ikWorldQ);
  }

  // Smoothly blend from the Mixamo walk clip into the anatomical hand-holding pose
  if (blend < 0.999) {
    upper.quaternion.slerpQuaternions(_ikOrigUpperQ, upper.quaternion, blend);
    fore.quaternion.slerpQuaternions(_ikOrigForeQ, fore.quaternion, blend);
  }
  upper.updateMatrixWorld(true);
}

type ArmChain = {
  upper: T.Object3D;
  fore: T.Object3D;
  hand: T.Object3D;
  fingers: T.Object3D[];
};

export class CharacterActor {
  readonly root = new T.Group();
  private fallback: FallbackLimbs;
  private glbRoot?: T.Group;
  private mixer?: T.AnimationMixer;
  private actions: Partial<Record<AnimState, T.AnimationAction>> = {};
  private currentAnim: AnimState = "idle";
  private emoteTimer = 0;
  private phase = 0;
  private leftArm?: ArmChain;
  private rightArm?: ArmChain;
  private disposed = false;
  loadedGlb = false;

  constructor(
    readonly role: CharacterRole,
    loadRemote = true,
  ) {
    this.root.name = "Character-" + role;
    this.fallback = buildFallbackRig(role);
    this.root.add(this.fallback.root);
    if (loadRemote && typeof window !== "undefined") void this.attachGlb();
  }

  private async attachGlb() {
    try {
      const { scene, animations } = await cloneCharacterScene(this.role);
      if (this.disposed) return;

      const holder = new T.Group();
      const meta = MODEL_META[this.role];
      scene.position.set(0, 0, 0);
      scene.rotation.set(0, meta.facingOffset, 0);
      scene.scale.setScalar(1);
      scene.updateMatrixWorld(true);

      const box = new T.Box3().setFromObject(scene);
      const size = box.getSize(new T.Vector3());
      const scale =
        Number.isFinite(size.y) && size.y > 0.2 ? meta.height / size.y : 1;
      scene.scale.setScalar(scale);
      scene.updateMatrixWorld(true);

      const scaledBox = new T.Box3().setFromObject(scene);
      if (Number.isFinite(scaledBox.min.y)) scene.position.y -= scaledBox.min.y;

      scene.traverse((obj) => {
        if ((obj as T.Mesh).isMesh) {
          const mesh = obj as T.Mesh;
          mesh.castShadow = true;
          mesh.receiveShadow = false;
          mesh.frustumCulled = false;
        }
      });

      holder.add(scene);
      this.glbRoot = holder;
      this.root.add(holder);
      this.fallback.root.visible = false;

      const collectArm = (side: "Left" | "Right"): ArmChain | undefined => {
        const upper = findMixamoBone(scene, side + "Arm");
        const fore = findMixamoBone(scene, side + "ForeArm");
        const hand = findMixamoBone(scene, side + "Hand");
        if (!upper || !fore || !hand) return undefined;
        const fingers: T.Object3D[] = [];
        for (const f of ["Index", "Middle", "Ring", "Pinky"]) {
          for (const seg of ["1", "2"]) {
            const b = findMixamoBone(scene, side + "Hand" + f + seg);
            if (b) fingers.push(b);
          }
        }
        return { upper, fore, hand, fingers };
      };
      for (const name of ["LeftUpLeg", "LeftLeg", "RightUpLeg", "RightLeg"]) {
        const bone = findMixamoBone(scene, name);
        if (bone) {
          this.legs.push(bone);
          this.legBase.push(new T.Quaternion());
        }
      }
      this.bones = collectMixamoBones(scene);
      this.face = findMixamoBone(scene, "Head") ?? undefined;
      this.leftArm = collectArm("Left");
      this.rightArm = collectArm("Right");

      if (animations.length) {
        this.mixer = new T.AnimationMixer(scene);
        for (const state of ["idle", "walk", "run", "emote"] as const) {
          const clip = matchAnimationClip(animations, state, this.role);
          if (!clip) continue;
          const action = this.mixer.clipAction(clip);
          if (state === "emote") {
            action.setLoop(T.LoopOnce, 1);
            action.clampWhenFinished = false;
          }
          this.actions[state] = action;
        }
        const initial = this.actions[this.currentAnim] ?? this.actions.idle;
        initial?.reset().play();
      }
      this.loadedGlb = true;
    } catch {
      // Keep clean procedural fallback visible if offline or GLB unavailable
    }
  }

  private bones?: FullMixamoBones;
  private torso?: T.Object3D;
  private torsoBase = new T.Quaternion();
  private leaning = false;
  private face?: T.Object3D;
  private gazeClock = 0;
  private faceBase = new T.Quaternion();
  private turned = false;
  private legs: T.Object3D[] = [];
  private legBase: T.Quaternion[] = [];
  private posed = false;
  private fist = new T.Vector3();
  private elbow = new T.Vector3();
  private coffeeCup?: T.Group;
  private handWorld = new T.Vector3();
  private ensureCoffeeCup(): T.Group {
    if (this.coffeeCup) return this.coffeeCup;
    const cup = new T.Group();
    cup.name = "FilterCoffeeCup";
    const brass = new T.MeshStandardMaterial({
      color: 0xd9a74a,
      metalness: 0.72,
      roughness: 0.28,
    });
    const coffee = new T.MeshStandardMaterial({
      color: 0x3b2114,
      roughness: 0.22,
      metalness: 0.08,
    });
    const body = new T.Mesh(new T.CylinderGeometry(0.036, 0.03, 0.1, 12), brass);
    const rim = new T.Mesh(new T.CylinderGeometry(0.039, 0.036, 0.012, 12), brass);
    rim.position.y = 0.052;
    const brew = new T.Mesh(new T.CylinderGeometry(0.033, 0.033, 0.008, 12), coffee);
    brew.position.y = 0.047;
    cup.add(body, rim, brew);
    cup.visible = false;
    this.root.add(cup);
    this.coffeeCup = cup;
    return cup;
  }
  setCoffeeCupVisible(visible: boolean) {
    if (!visible) {
      if (this.coffeeCup) this.coffeeCup.visible = false;
      return;
    }
    const cup = this.ensureCoffeeCup();
    cup.visible = true;
    this.root.updateMatrixWorld(true);
    if (this.rightArm?.hand) {
      this.handWorld.setFromMatrixPosition(this.rightArm.hand.matrixWorld);
      this.root.worldToLocal(this.handWorld);
      cup.position.copy(this.handWorld);
      cup.position.y += 0.03;
      cup.position.z -= 0.035;
    } else {
      cup.position.set(0.24, 1.15, -0.22);
    }
  }
  react(tilt: number, guard: boolean, dodge: number, combatStance = 0) {
    if (tilt > 0) {
      this.root.rotation.x += tilt;
      this.root.position.y += 0.05 * Math.sin(tilt);
    } else if (dodge) {
      this.root.rotation.z += 0.24 * Math.sin((Math.PI * dodge) / 0.3);
    } else if (guard || combatStance > 0.05) {
      const a = this.root.rotation.y;
      const forward = guard ? 0.28 : 0.32;
      const lift = guard ? 0.14 : 0.04;
      const w = guard ? 1 : combatStance * 0.85;
      for (let i = 0; i < 2; i++) {
        const side = i ? "right" : "left";
        if (!this.getShoulderWorld(side, this.fist)) continue;
        // Lead left fist slightly further forward in boxer stance; both high when blocking
        const reach = forward + (!guard && i === 0 ? 0.09 : 0);
        this.fist.x -=
          Math.sin(a) * reach + (i ? 1 : -1) * Math.cos(a) * (guard ? 0.09 : 0.13);
        this.fist.z -=
          Math.cos(a) * reach - (i ? 1 : -1) * Math.sin(a) * (guard ? 0.09 : 0.13);
        this.fist.y += lift + (!guard && i === 1 ? 0.05 : 0);
        this.applyHandHold(side, this.fist, this.elbow.set(0, -1, 0), w);
        if (this.bones) {
          applyFingerCurlPreset(
            side === "left" ? this.bones.leftFingers : this.bones.rightFingers,
            side,
            "grip_tight",
            this.bones.allRestPose,
          );
        }
      }
    }
  }
  strike(
    yaw: number,
    phase: number,
    combo = 1,
    heavy = false,
    move: StrikeMove = heavy ? "uppercut" : combo === 3 ? "hook" : combo === 2 ? "cross" : "jab",
  ) {
    const sn = Math.sin(yaw),
      cs = Math.cos(yaw);

    // High front / martial-arts kick finisher (Lv 3+ Combo Hit 3)
    if (move === "kick" && this.legs.length === 4) {
      const snap = Math.sin(Math.PI * Math.min(1, phase * 1.12));
      const ext = Math.sin(Math.PI * clamp((phase - 0.15) / 0.72, 0, 1));
      for (let i = 0; i < 4; i++) {
        this.legBase[i].copy(this.legs[i].quaternion);
      }
      // Drive right thigh up and snap shin straight out toward target while leaning torso back
      this.legs[2].rotateX(-1.42 * snap);
      this.legs[3].rotateX(0.32 * snap - 0.25 * ext);
      this.legs[0].rotateX(0.16 * snap);
      this.posed = true;
      this.root.rotation.y -= 0.36 * snap;
      this.root.rotation.x += 0.19 * snap;
      // Raise fists into defensive martial-arts balance during the kick
      this.react(0, false, 0, 0.9 * snap);
      this.root.updateMatrixWorld(true);
      return;
    }

    const left =
      move === "jab"
        ? this.role === "boy"
        : move === "cross" || move === "hook" || move === "uppercut" || move === "counter"
          ? false
          : combo === 1
            ? this.role === "boy"
            : this.role === "girl";
    const arm = left ? this.leftArm : this.rightArm;
    const punch = Math.sin(Math.PI * phase);
    if (!arm || !this.getShoulderWorld(left ? "left" : "right", this.fist))
      return;
    const side = left ? -1 : 1;

    if (move === "uppercut" || move === "counter") {
      // Crouch/wind-up early, then explosive rising uppercut drive!
      const rise = clamp((phase - 0.16) / 0.65, 0, 1);
      const arc = Math.sin(Math.PI * rise);
      const dip = phase < 0.28 ? Math.sin((phase / 0.28) * Math.PI) : 0;
      this.root.position.y -= 0.14 * dip;
      this.root.rotation.y += side * arc * 0.56;
      const ext = 0.22 + 0.38 * arc;
      this.fist.x += sn * ext - side * cs * 0.06;
      this.fist.z -= cs * ext + side * sn * 0.06;
      this.fist.y += -0.26 * dip + 0.36 * arc;
      this.elbow.set(side * cs * 0.25, -1, side * sn * 0.25);
      solveTwoBoneArmIK(
        arm.upper,
        arm.fore,
        arm.hand,
        left ? "left" : "right",
        this.fist,
        this.elbow,
        Math.min(1, punch * 3.2),
        2.4,
      );
    } else if (move === "hook") {
      // Sweeping wide horizontal power hook with strong torso twist
      const sweep = Math.sin(Math.PI * phase);
      const curve = Math.cos(Math.PI * phase);
      this.root.rotation.y += side * sweep * 0.52;
      const forward = 0.24 + 0.34 * sweep;
      const lateral = side * (0.28 * Math.max(0, curve) - 0.16 * sweep);
      this.fist.x += sn * forward + cs * lateral;
      this.fist.z -= cs * forward - sn * lateral;
      this.fist.y += 0.05 * sweep;
      this.elbow.set(side * cs * 0.9, -0.25, side * sn * 0.9);
      solveTwoBoneArmIK(
        arm.upper,
        arm.fore,
        arm.hand,
        left ? "left" : "right",
        this.fist,
        this.elbow,
        Math.min(1, sweep * 3.2),
        2.35,
      );
    } else {
      // Fast crisp jab or heavy straight cross
      const extension = 0.22 + (move === "cross" ? 0.42 : 0.34) * punch;
      this.root.rotation.y += side * punch * (move === "cross" ? 0.34 : 0.18);
      this.fist.x += sn * extension - side * cs * 0.07;
      this.fist.z -= cs * extension + side * sn * 0.07;
      this.fist.y += left ? 0.09 * punch - 0.03 : 0.03 * punch;
      this.elbow.set(side * cs * 0.5, -0.85, side * sn * 0.5);
      solveTwoBoneArmIK(
        arm.upper,
        arm.fore,
        arm.hand,
        left ? "left" : "right",
        this.fist,
        this.elbow,
        Math.min(1, punch * 3.2),
        2.35,
      );
    }

    // Keep clenched fist during strike
    if (this.bones) {
      applyFingerCurlPreset(
        left ? this.bones.leftFingers : this.bones.rightFingers,
        left ? "left" : "right",
        "grip_tight",
        this.bones.allRestPose,
      );
    } else {
      for (const finger of arm.fingers) finger.rotation.x += punch * 0.95;
    }
    this.root.updateMatrixWorld(true);
  }
  plant(ground: number, jumpTime: number, bank: number, speed: number) {
    const t = clamp(jumpTime, 0, 0.56);
    const impact = clamp((jumpTime - 0.56) / 0.16, 0, 1);
    const compress = Math.sin(Math.PI * impact) * (1 - impact);
    this.root.position.y = ground + 4.905 * t * (0.56 - t);
    const lift = Math.sin((Math.PI * t) / 0.56);
    if (this.legs.length === 4 && (lift > 0.001 || compress > 0.001)) {
      for (let i = 0; i < 4; i++) {
        const bone = this.legs[i];
        this.legBase[i].copy(bone.quaternion);
        const leading = i < 2 === (this.role === "boy");
        bone.rotateX(
          i % 2
            ? -(leading ? 0.72 : 0.56) * lift - 0.32 * compress
            : (leading ? 0.62 : 0.17) * lift + 0.16 * compress,
        );
      }
      this.posed = true;
    }
    this.root.rotation.z = clamp(bank, -0.11, 0.11);
    this.root.rotation.x = -0.014 * speed - 0.15 * compress;
  }

  relax(weight: number, seatHeight: number, time: number) {
    const side = this.role === "boy" ? 1 : -1;
    if (seatHeight && this.legs.length === 4) {
      this.root.position.y -= (0.94 - seatHeight) * weight;
      for (let i = 0; i < 4; i++) {
        const b = this.legs[i];
        this.legBase[i].copy(b.quaternion);
        b.rotateX((i % 2 ? -1.44 : 1.49) * weight);
      }
      this.posed = true;
    }
    this.leanIntoSeat(weight * (0.12 + 0.035 * Math.sin(time * 2 + side)));
    this.torso?.rotateZ(-side * weight * (seatHeight ? 0.16 : 0.055));
    if (this.face && !this.turned) {
      this.faceBase.copy(this.face.quaternion);
      this.turned = true;
      this.face.rotateY(-side * weight * (0.31 + 0.21 * Math.cos(time + side)));
      this.face.rotateZ(side * 0.09 * weight);
    }
  }

  // Natural solo/cozy sofa sitting pose facing forward (-Z toward TV/room)
  poseSit(weight: number, seatHeight: number, time: number) {
    const w = clamp(weight, 0, 1);
    if (w <= 0.001) return;
    if (this.legs.length === 4) {
      this.root.position.y = -(0.92 - seatHeight) * w;
      for (let i = 0; i < 4; i++) {
        const b = this.legs[i];
        this.legBase[i].copy(b.quaternion);
        b.rotateX((i % 2 ? -1.42 : 1.48) * w);
      }
      this.posed = true;
    } else {
      this.root.position.y = -(0.45 - seatHeight * 0.35) * w;
    }
    const phase = this.role === "boy" ? 0 : 1.4;
    this.leanIntoSeat(w * (0.08 + 0.025 * Math.sin(time * 1.4 + phase)));
    if (this.face && !this.turned) {
      this.faceBase.copy(this.face.quaternion);
      this.turned = true;
      this.face.rotateY(0.14 * Math.sin(time * 0.55 + phase) * w);
      this.face.rotateX(-0.04 * w);
    }
  }

  // Relaxed face-up lying pose on the bedroom mattress (head resting on +Z pillow, feet toward -Z)
  poseLie(weight: number, bedY: number, time: number) {
    const w = clamp(weight, 0, 1);
    if (w <= 0.001) return;
    // Rotate +PI/2 around local +X so standing +Y (head) moves to +Z (pillow)
    // and front -Z (face/chest) points +Y (up toward the ceiling).
    this.root.position.y = (bedY + 0.13) * w;
    this.root.rotation.x = (Math.PI / 2) * w;
    if (this.legs.length === 4) {
      for (let i = 0; i < 4; i++) {
        const b = this.legs[i];
        this.legBase[i].copy(b.quaternion);
        // Subtle comfortable knee relaxation
        b.rotateX((i % 2 ? -0.22 : 0.18) * w);
      }
      this.posed = true;
    }
    const phase = this.role === "boy" ? 0.6 : 0;
    this.leanIntoSeat(w * (0.04 + 0.02 * Math.sin(time * 1.2 + phase)));
    if (this.face && !this.turned) {
      this.faceBase.copy(this.face.quaternion);
      this.turned = true;
      this.face.rotateY(0.18 * Math.sin(time * 0.4 + phase) * w);
      this.face.rotateX(0.18 * w); // slight pillow head lift
    }
  }

  // Animated filter coffee brewing (at counter) or sipping (holding warm brass tumbler)
  poseCoffee(
    time: number,
    mode: "brew" | "sip" | "carry",
    counterWorld?: { x: number; y: number; z: number },
  ) {
    if (mode === "brew" && counterWorld) {
      const pour = 0.5 + 0.5 * Math.sin(time * 2.6);
      this.fist.set(
        counterWorld.x,
        counterWorld.y + 0.08 + pour * 0.16,
        counterWorld.z,
      );
      this.applyHandHold("right", this.fist, this.elbow.set(-0.8, -0.7, 0.2), 1);
      this.setCoffeeCupVisible(true);
      return;
    }
    const yaw = -this.root.rotation.y;
    const sn = Math.sin(yaw);
    const cs = Math.cos(yaw);
    const baseY = this.role === "girl" ? 1.18 : 1.26;
    if (mode === "carry") {
      this.fist.set(
        this.root.position.x + sn * 0.34 + cs * 0.16,
        this.root.position.y + baseY - 0.12,
        this.root.position.z - cs * 0.34 + sn * 0.16,
      );
      this.applyHandHold(
        "right",
        this.fist,
        this.elbow.set(cs * 0.65, -0.85, sn * 0.65),
        0.92,
      );
      this.setCoffeeCupVisible(true);
      return;
    }
    // Smooth cyclical sipping: raise brass tumbler toward lips, pause, lower to chest
    const cycle = (time * 0.45) % 1;
    const sip =
      cycle < 0.25
        ? cycle / 0.25
        : cycle < 0.58
          ? 1
          : cycle < 0.82
            ? 1 - (cycle - 0.58) / 0.24
            : 0;
    const smoothSip = sip * sip * (3 - 2 * sip);
    this.fist.set(
      this.root.position.x +
      sn * (0.31 - smoothSip * 0.08) +
      cs * (0.14 - smoothSip * 0.09),
      this.root.position.y + baseY - 0.08 + smoothSip * 0.3,
      this.root.position.z -
      cs * (0.31 - smoothSip * 0.08) +
      sn * (0.14 - smoothSip * 0.09),
    );
    this.applyHandHold(
      "right",
      this.fist,
      this.elbow.set(cs * 0.75, -0.75, sn * 0.75),
      0.95,
    );
    this.setCoffeeCupVisible(true);
  }
  leanIntoSeat(amount: number) {
    if (!this.glbRoot || amount <= 0) return;
    this.torso ??= findMixamoBone(this.glbRoot, "Spine") ?? undefined;
    if (this.torso) {
      this.torsoBase.copy(this.torso.quaternion);
      this.torso.rotateX(-0.48 * amount);
      this.leaning = true;
    }
  }

  triggerEmote(duration = 2.6) {
    if (!this.actions.emote) return;
    this.emoteTimer = duration;
    this.transition("emote", 0.2);
  }

  private transition(next: AnimState, fade = 0.26) {
    if (this.currentAnim === next && next !== "emote") return;
    const prev = this.actions[this.currentAnim];
    const target = this.actions[next] ?? this.actions.idle;
    this.currentAnim = next;
    if (!target || target === prev) return;
    target.reset().setEffectiveTimeScale(1).setEffectiveWeight(1);
    // Offset girlfriend's cycle phase naturally: staggered when jogging, softly synced when strolling
    if (this.role === "girl") {
      if (next === "run") target.time = target.getClip().duration * 0.43;
      else if (next === "walk") target.time = target.getClip().duration * 0.12;
    }
    target.play();
    if (prev) prev.crossFadeTo(target, fade, false);
  }

  update(
    x: number,
    z: number,
    yaw: number,
    speedMs: number,
    dt: number,
    _glanceAt?: { x: number; z: number },
  ) {
    if (this.face && this.turned) {
      this.face.quaternion.copy(this.faceBase);
      this.turned = false;
    }
    if (this.posed) {
      for (let i = 0; i < 4; i++) this.legs[i].quaternion.copy(this.legBase[i]);
      this.posed = false;
    }
    if (this.leaning && this.torso) {
      this.torso.quaternion.copy(this.torsoBase);
      this.leaning = false;
    }
    if (this.coffeeCup) this.coffeeCup.visible = false;
    this.root.position.set(x, 0, z);
    this.root.rotation.set(0, -yaw, 0, "YXZ");

    if (this.emoteTimer > 0) {
      this.emoteTimer = Math.max(0, this.emoteTimer - dt);
      if (speedMs > 0.35) this.emoteTimer = 0;
    }

    const desired: AnimState =
      this.emoteTimer > 0
        ? "emote"
        : speedMs > (this.currentAnim === "run" ? 3.25 : 3.6)
          ? "run"
          : speedMs > 0.18
            ? "walk"
            : "idle";

    if (this.mixer) {
      this.transition(desired, 0.22);
      const active = this.actions[this.currentAnim];
      if (active) {
        if (desired === "walk")
          active.timeScale = clamp(speedMs / 1.75, 0.1, 2.06);
        else if (desired === "run")
          active.timeScale = clamp(speedMs / 3.9, 0.78, 1.75);
        else active.timeScale = 1;
      }
      this.mixer.update(dt);
      this.gazeClock += dt;
      // Brief eye-line exchange, with the second glance following the first.
      if (this.face && _glanceAt && speedMs < 3 && this.emoteTimer <= 0) {
        const dx = _glanceAt.x - x,
          dz = _glanceAt.z - z;
        const beat = (this.gazeClock + (this.role === "boy" ? 0.42 : 0)) % 7.2;
        if (dx * dx + dz * dz < 3.24 && beat < 1.8) {
          const amount = Math.sin((Math.PI * beat) / 1.8) ** 2;
          this.faceBase.copy(this.face.quaternion);
          this.turned = true;
          const delta = Math.atan2(dx, -dz) - yaw;
          this.face.rotateY(
            -clamp(Math.atan2(Math.sin(delta), Math.cos(delta)), -0.58, 0.58) *
            amount,
          );
          this.face.rotateZ((this.role === "boy" ? -0.06 : 0.112) * amount);
        }
      }
      return;
    }

    // Smooth procedural articulated gait while GLB loads or in offline fallback
    const strideRate = speedMs > 0.25 ? clamp(speedMs * 3.8, 4.5, 14) : 1.8;
    this.phase += dt * strideRate;
    const amp = speedMs > 0.25 ? clamp(speedMs / 4.5, 0.28, 0.88) : 0;
    const swing = Math.sin(this.phase) * amp;
    this.fallback.leftLeg.rotation.x = swing;
    this.fallback.rightLeg.rotation.x = -swing;
    this.fallback.leftArm.rotation.x = -swing * 0.85;
    this.fallback.rightArm.rotation.x = swing * 0.85;
    this.fallback.torso.position.y =
      0.84 +
      (speedMs > 0.25
        ? Math.abs(Math.cos(this.phase)) * 0.045 * amp
        : Math.sin(this.phase) * 0.012);
    this.fallback.torso.rotation.x = speedMs > 3.1 ? -0.1 : 0;
  }

  getShoulderWorld(side: "left" | "right", out: T.Vector3): boolean {
    const arm = side === "left" ? this.leftArm : this.rightArm;
    if (!arm) return false;
    this.root.updateMatrixWorld(true);
    out.setFromMatrixPosition(arm.upper.matrixWorld);
    return true;
  }

  applyHandHold(
    side: "left" | "right",
    wristTargetWorld: T.Vector3,
    poleDirWorld: T.Vector3,
    blend: number,
  ) {
    if (blend <= 0.001) return;
    const arm = side === "left" ? this.leftArm : this.rightArm;
    if (arm && this.mixer) {
      this.root.updateMatrixWorld(true);
      solveTwoBoneArmIK(
        arm.upper,
        arm.fore,
        arm.hand,
        side,
        wristTargetWorld,
        poleDirWorld,
        blend,
      );
      if (this.bones)
        applyFingerCurlPreset(
          side === "left" ? this.bones.leftFingers : this.bones.rightFingers,
          side,
          "hold_soft",
          this.bones.allRestPose,
        );
      this.root.updateMatrixWorld(true);
      return;
    }
    // Procedural fallback: bring inner arm gently inward toward partner
    const limb =
      side === "left" ? this.fallback.leftArm : this.fallback.rightArm;
    const sign = side === "left" ? -1 : 1;
    limb.rotation.z = sign * 0.34 * blend;
    limb.rotation.x *= 1 - blend * 0.7;
  }

  dispose() {
    this.disposed = true;
    this.mixer?.stopAllAction();
    this.mixer = undefined;
    this.leftArm = undefined;
    this.rightArm = undefined;
    if (this.glbRoot) {
      this.root.remove(this.glbRoot);
      this.glbRoot = undefined;
    }
    dispose(this.fallback.root);
  }
}

export type CompanionState = {
  x: number;
  z: number;
  yaw: number;
  speed: number;
};

export function stepCompanionAI(
  gf: CompanionState,
  leader: { x: number; z: number; yaw: number; speed: number },
  dt: number,
  resolve: (x: number, z: number, r: number) => { x: number; z: number },
) {
  // Narrow formation through doors, trailing when running.
  const sin = Math.sin(leader.yaw);
  const cos = Math.cos(leader.yaw);
  const sprinting = leader.speed > 3.3;
  const backOffset = sprinting ? 1.36 : 0.04;
  const sideOffset = sprinting ? 0.82 : 0.69;
  const tx = leader.x - sin * backOffset + cos * sideOffset;
  const tz = leader.z + cos * backOffset + sin * sideOffset;

  const dx = tx - gf.x;
  const dz = tz - gf.z;
  const distToTarget = Math.hypot(dx, dz);

  // Catch up immediately if separated by fast travel
  if (distToTarget > 28) {
    const snapped = resolve(tx, tz, 0.34);
    gf.x = snapped.x;
    gf.z = snapped.z;
    gf.yaw = leader.yaw;
    gf.speed = 0;
    return;
  }

  // Tight tracking while walking (0.04m) so she stays directly beside him for hand-holding,
  // with a relaxed 0.20m settle deadzone once stopped
  const deadzone = leader.speed > 0.15 ? 0.04 : 0.2;
  if (distToTarget > deadzone) {
    // Match boyfriend's exact walking/jogging speed + crisp side-by-side catch-up
    const catchUp = clamp((distToTarget - deadzone) * 2.4, 0, 2.4);
    const targetSpeed = clamp(
      leader.speed > 0.15
        ? leader.speed + catchUp
        : Math.min(3.0, 0.75 + distToTarget * 1.45),
      0.45,
      6.8,
    );
    gf.speed += (targetSpeed - gf.speed) * (1 - Math.exp(-dt * 11));
    const step = Math.min(distToTarget, gf.speed * dt);
    const baseDirX = dx / distToTarget;
    const baseDirZ = dz / distToTarget;

    // Try direct step; if snagged on a parked car or building corner, steer around it smoothly
    let best = resolve(gf.x + baseDirX * step, gf.z + baseDirZ * step, 0.34);
    let moved = Math.hypot(best.x - gf.x, best.z - gf.z);
    let moveX = best.x - gf.x;
    let moveZ = best.z - gf.z;

    if (step > 0.001 && moved < step * 0.55) {
      let bestScore = -Infinity;
      for (const deg of [55, -55, 95, -95]) {
        const rad = (deg * Math.PI) / 180;
        const c = Math.cos(rad);
        const s = Math.sin(rad);
        const rx = baseDirX * c - baseDirZ * s;
        const rz = baseDirX * s + baseDirZ * c;
        const cand = resolve(gf.x + rx * step, gf.z + rz * step, 0.34);
        const cx = cand.x - gf.x;
        const cz = cand.z - gf.z;
        const cMoved = Math.hypot(cx, cz);
        const score =
          cMoved * 2 +
          (cx * baseDirX + cz * baseDirZ) +
          (cx * sin - cz * cos) * 0.6;
        if (cMoved > moved && score > bestScore) {
          bestScore = score;
          best = cand;
          moved = cMoved;
          moveX = cx;
          moveZ = cz;
        }
      }
    }

    if (moved > 0.0005) {
      // Blend toward boyfriend's facing when walking right alongside him so strides look parallel
      const moveYaw = Math.atan2(moveX, -moveZ);
      const desiredYaw =
        leader.speed > 0.25 && distToTarget < 1.1
          ? moveYaw + angle(leader.yaw - moveYaw) * 0.45
          : moveYaw;
      gf.yaw += angle(desiredYaw - gf.yaw) * Math.min(1, dt * 11);
    }
    gf.x = best.x;
    gf.z = best.z;
  } else {
    gf.speed += (0 - gf.speed) * Math.min(1, dt * 12);
    if (gf.speed < 0.05) gf.speed = 0;
    // Natural relaxed couple stance: mostly facing the same direction, turned ~30° inward toward him
    const toLeader = Math.atan2(leader.x - gf.x, -(leader.z - gf.z));
    const cozyYaw =
      leader.yaw + clamp(angle(toLeader - leader.yaw), -0.58, 0.58);
    gf.yaw += angle(cozyYaw - gf.yaw) * Math.min(1, dt * 5);
  }

  // Soft personal-space buffer so shoulders stay close without ever overlapping on sharp turns
  const pdx = gf.x - leader.x;
  const pdz = gf.z - leader.z;
  const pDist = Math.hypot(pdx, pdz);
  const minSep = sprinting ? 0.62 : 0.52;
  if (pDist > 0.0001 && pDist < minSep) {
    const push = minSep - pDist;
    const sep = resolve(
      gf.x + (pdx / pDist) * push,
      gf.z + (pdz / pDist) * push,
      0.34,
    );
    gf.x = sep.x;
    gf.z = sep.z;
  }
}
