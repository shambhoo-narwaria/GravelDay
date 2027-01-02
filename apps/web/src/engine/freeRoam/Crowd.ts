import * as T from "three";
import {
  findMixamoBone,
  solveTwoBoneArmIK,
  cloneCharacterScene,
  matchAnimationClip,
  type CharacterRole,
} from "./CharacterActor";
import type { XY } from "./mapData";

const frames = 24;
const colors = [
  0xffa370, 0x65bed2, 0xe7dac7, 0xca6379, 0x739bea, 0x97c988, 0x746c84,
  0xe3ac39,
];

// Sample the actual Mixamo skeleton once per template. All walkers then share
// one bone texture, with independent gait phase and idle/walk selection.
async function bake(role: CharacterRole) {
  const { scene, animations } = await cloneCharacterScene(role, true);
  const mesh = scene.getObjectByProperty(
    "isSkinnedMesh",
    true,
  ) as T.SkinnedMesh;
  const { bones, boneInverses } = mesh.skeleton;
  const poses = frames * 4 + 7;
  const matrices = new Float32Array(16 * bones.length * poses);
  const mixer = new T.AnimationMixer(scene),
    m = new T.Matrix4();
  for (const [clipId, state] of (
    ["idle", "walk", "emote", "run"] as const
  ).entries()) {
    const clip = matchAnimationClip(animations, state, role)!;
    mixer.stopAllAction();
    mixer.clipAction(clip).play();
    for (let j = 0; j < frames; j++) {
      mixer.setTime((clip.duration * j) / frames);
      scene.updateMatrixWorld(true);
      bones.forEach((bone, i) =>
        m
          .multiplyMatrices(bone.matrixWorld, boneInverses[i])
          .multiply(mesh.bindMatrix)
          .toArray(matrices, ((clipId * frames + j) * bones.length + i) * 16),
      );
    }
  }
  mixer.stopAllAction();
  // Seven one-time samples of a defensive push, shared by all residents.
  // No per-resident skeleton update or additional draw call.
  mixer.clipAction(matchAnimationClip(animations, "idle", role)!).play();
  const upper = findMixamoBone(scene, "RightArm"),
    fore = findMixamoBone(scene, "RightForeArm"),
    hand = findMixamoBone(scene, "RightHand");
  const palm = new T.Vector3(),
    pole = new T.Vector3(-0.45, -0.88, 0);
  for (let j = 0; j < 7; j++) {
    mixer.setTime(0.2 + j * 0.01);
    scene.updateMatrixWorld(true);
    if (upper && fore && hand) {
      upper.getWorldPosition(palm);
      const swing = Math.sin((j * Math.PI) / 6);
      palm.z += 0.23 + 0.21 * swing;
      palm.y -= 0.1;
      solveTwoBoneArmIK(upper, fore, hand, "right", palm, pole, swing, 2.26);
    }
    bones.forEach((bone, i) =>
      m
        .multiplyMatrices(bone.matrixWorld, boneInverses[i])
        .multiply(mesh.bindMatrix)
        .toArray(matrices, ((4 * frames + j) * bones.length + i) * 16),
    );
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(scene);
  const texture = new T.DataTexture(
    matrices,
    bones.length * 4,
    poses,
    T.RGBAFormat,
    T.FloatType,
  );
  texture.needsUpdate = true;
  const material = new T.MeshLambertMaterial({ side: T.DoubleSide });
  const gait = new T.InstancedBufferAttribute(new Float32Array(18), 1).setUsage(
    T.DynamicDrawUsage,
  );
  const geometry = mesh.geometry.clone();
  geometry.setAttribute("gait", gait);
  const diffuse = (mesh.material as T.MeshStandardMaterial).map;
  material.onBeforeCompile = (s) => {
    s.uniforms.poseAtlas = { value: texture };
    s.uniforms.outfit = { value: diffuse };
    s.vertexShader =
      `
   uniform highp sampler2D poseAtlas;
   uniform highp sampler2D outfit;
   attribute vec4 skinIndex;
   attribute vec4 skinWeight;
   attribute float gait;
   mat4 pose(float joint){
     int x=int(joint)*4; int y=int(gait);
     return mat4(texelFetch(poseAtlas,ivec2(x,y),0),texelFetch(poseAtlas,ivec2(x+1,y),0),texelFetch(poseAtlas,ivec2(x+2,y),0),texelFetch(poseAtlas,ivec2(x+3,y),0));
   }
  ` +
      s.vertexShader
        .replace(
          "#include <beginnormal_vertex>",
          `
    mat4 skin=pose(skinIndex.x)*skinWeight.x+pose(skinIndex.y)*skinWeight.y+pose(skinIndex.z)*skinWeight.z+pose(skinIndex.w)*skinWeight.w;
    vec3 objectNormal=mat3(skin)*normal;
  `,
        )
        .replace(
          "#include <begin_vertex>",
          "vec3 transformed=(skin*vec4(position,1.)).xyz;",
        )
        .replace(
          "#include <color_vertex>",
          `
     // Per-vertex texels avoid interpolating UVs across collapsed seams.
     vec3 fabric=textureLod(outfit,uv,1.5).rgb;
     float coat=smoothstep(.83,.94,position.y)*(1.-smoothstep(1.32,1.45,position.y));
     vColor.rgb=mix(fabric*1.6+.018,instanceColor*(.175+dot(fabric,vec3(.5,1.45,.35))),coat*.9);
   `,
        );
  };
  const batch = new T.InstancedMesh(geometry, material, 18);
  batch.name = "City residents · " + role;
  batch.frustumCulled = false;
  // Empty airport tiles can compile this shader before the first walker.
  // Three defines USE_INSTANCING_COLOR only if the attribute already exists.
  batch.setColorAt(0, new T.Color(0xffffff));
  batch.instanceColor!.setUsage(T.DynamicDrawUsage);
  batch.count = 0;
  batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
  return { batch, texture, gait };
}
type Batch = Awaited<ReturnType<typeof bake>>;
function release({ batch, texture }: Batch) {
  batch.removeFromParent();
  batch.dispose();
  batch.geometry.dispose();
  batch.material.dispose();
  texture.dispose();
}
export class Crowd {
  private models: Batch[] = [];
  private obj = new T.Object3D();
  private shadowPose = new T.Object3D();
  private color = new T.Color();
  private live = true;
  private loading = false;
  private limit = 0;
  count = 0;
  private shadows: T.InstancedMesh<T.PlaneGeometry, T.MeshBasicMaterial>;
  constructor(private parent: T.Group) {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const ctx = c.getContext("2d")!,
      fade = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
    fade.addColorStop(0, "rgba(16,12,21,.69)");
    fade.addColorStop(0.54, "rgba(18,13,24,.33)");
    fade.addColorStop(1, "rgba(20,14,22,0)");
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 64, 64);
    const material = new T.MeshBasicMaterial({
      map: new T.CanvasTexture(c),
      transparent: true,
      depthWrite: false,
    });
    this.shadows = new T.InstancedMesh(
      new T.PlaneGeometry(1.04, 1.45),
      material,
      18,
    );
    this.shadows.count = 0;
    this.shadows.frustumCulled = false;
    parent.add(this.shadows);
  }
  get ready() {
    return this.models.length > 0;
  }
  begin(cap: number) {
    this.limit = cap;
    this.count = 0;
    if (cap && !this.loading) {
      this.loading = true;
      for (const role of ["boy", "girl"] as const)
        void bake(role)
          .then((model) => {
            if (!this.live) {
              release(model);
              return;
            }
            if (role === "boy") this.models.unshift(model);
            else this.models.push(model);
            this.parent.add(model.batch);
          })
          .catch((err) => {
            if (import.meta.env.DEV)
              console.warn("City pedestrian load failed", err);
          });
    }
    for (const m of this.models) m.batch.count = 0;
  }
  add(
    p: XY,
    yaw: number,
    seed: number,
    walking: boolean,
    phase: number,
    greeting = 0,
    running = false,
    recoil = 0,
    push = 0,
    knockdown = 0,
  ) {
    if (!this.models.length || this.count >= this.limit) return;
    const { batch, gait } = this.models[seed % this.models.length];
    const slot = batch.count++,
      o = this.obj;
    this.count++;
    const h = 0.92 + ((seed * 7) % 11) * 0.014;
    o.scale.set(h * (0.9 + ((seed * 5) % 9) * 0.027), h, h);
    o.position.set(p.x, 0.055 + 0.09 * knockdown, p.z);
    const tiltX =
      knockdown > 0
        ? -(Math.PI / 2) * knockdown
        : -0.37 * Math.sin(Math.PI * recoil);
    o.rotation.set(tiltX, Math.PI - yaw, 0, "YXZ");
    o.updateMatrix();
    batch.setMatrixAt(slot, o.matrix);
    batch.setColorAt(
      slot,
      this.color.setHex(
        colors[(seed * 3 + Math.floor(seed / 4)) % colors.length],
      ),
    );
    // Never share the pavement's horizontal transform with a person.
    const shadow = this.shadowPose;
    shadow.position.set(p.x, 0.065, p.z);
    shadow.scale.setScalar(h);
    shadow.rotation.set(-Math.PI / 2, -yaw, 0, "YXZ");
    shadow.updateMatrix();
    this.shadows.setMatrixAt(this.count - 1, shadow.matrix);
    const cycle =
      (walking ? phase / ((running ? 2.45 : 1.52) * h) : phase * 0.215) +
      seed * 0.381;
    gait.setX(
      slot,
      push > 0
        ? 4 * frames + Math.round((1 - push) * 6)
        : greeting > 0
          ? 2 * frames + Math.floor(Math.min(0.999, greeting) * frames)
          : (walking ? (running ? 3 : 1) * frames : 0) +
            Math.floor((cycle % 1) * frames),
    );
  }
  end() {
    this.shadows.count = this.count;
    this.shadows.instanceMatrix.needsUpdate = true;
    for (const { batch, gait } of this.models) {
      if (!batch.count) continue;
      gait.needsUpdate = batch.instanceMatrix.needsUpdate = true;
      if (batch.instanceColor) batch.instanceColor.needsUpdate = true;
    }
  }
  dispose() {
    this.shadows.removeFromParent();
    this.shadows.dispose();
    this.shadows.material.map?.dispose();
    this.shadows.material.dispose();
    this.shadows.geometry.dispose();
    this.live = false;
    this.models.forEach(release);
    this.models.length = 0;
  }
}
