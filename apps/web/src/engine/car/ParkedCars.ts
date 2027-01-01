import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { ambientModel } from "./HeroCarBuilder";
import { dispose } from "../Renderer";

type Kind = "auto" | "sedan";
const installed = new Map<Kind, T.Group>();
// The map opens before the first tile loads. Read each optional model once,
// then share its geometry across instances and successive city visits.
for (const kind of ["auto", "sedan"] as const) {
  if (navigator.onLine)
    void ambientModel(kind)?.then((template) => {
      if (!template) return;
      const box = new T.Box3().setFromObject(template, true);
      const size = box.getSize(new T.Vector3());
      if (
        !Number.isFinite(size.length()) ||
        Math.min(size.x, size.y, size.z) < 0.01
      ) {
        dispose(template);
        return;
      }
      const scale = Math.min(
        (kind === "auto" ? 1.46 : 1.86) / size.x,
        (kind === "auto" ? 2.42 : 4.26) / size.z,
      );
      const anchor = new T.Group(),
        center = box.getCenter(new T.Vector3());
      template.position.sub(center.setY(box.min.y));
      anchor.add(template);
      anchor.scale.setScalar(scale);
      anchor.updateMatrixWorld(true);
      installed.set(kind, anchor);
    });
}
const metal = new T.MeshStandardMaterial({
  vertexColors: true,
  metalness: 0.26,
  roughness: 0.39,
});
function hatchback() {
  const parts: T.BufferGeometry[] = [];
  function part(
    col: number,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    r: number,
  ) {
    const mesh = new RoundedBoxGeometry(w, h, d, 1, r).translate(x, y, z);
    const color = new T.Color(col),
      n = mesh.attributes.position.count;
    const data = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) color.toArray(data, i * 3);
    mesh.setAttribute("color", new T.BufferAttribute(data, 3));
    parts.push(mesh);
  }
  part(0xffffff, 1.81, 0.69, 4.22, 0, 0.685, 0, 0.207);
  part(0x233444, 1.64, 0.69, 2.46, 0, 1.151, 0.176, 0.28);
  part(0xf9f7ef, 1.46, 0.105, 1.94, 0, 1.47, 0.205, 0.05);
  part(0x21212a, 1.6, 0.17, 0.05, 0, 0.49, 2.095, 0.024);
  part(0xfafaf6, 0.41, 0.12, 0.045, 0, 0.77, 2.114, 0.01);
  for (const s of [-1, 1]) {
    part(0x242533, 0.065, 0.58, 0.135, 0.81 * s, 1.16, 0.06, 0.023);
    part(0xac171c, 0.39, 0.178, 0.088, 0.61 * s, 0.81, 2.062, 0.04);
    part(0xf8f9ff, 0.43, 0.164, 0.088, 0.6 * s, 0.79, -2.072, 0.04);
    for (const z of [-1.36, 1.36]) {
      part(0x151617, 0.214, 0.63, 0.63, 0.846 * s, 0.315, z, 0.106);
      part(0x848485, 0.05, 0.405, 0.405, 0.935 * s, 0.315, z, 0.024);
    }
  }
  const geometry = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return geometry;
}
function rickshaw() {
  const geometry: T.BufferGeometry[] = [];
  const green = 0x0e7541,
    gold = 0xefad18,
    black = 0x232322,
    window = 0x35464b;
  function add(
    geo: T.BufferGeometry,
    color: number,
    x: number,
    y: number,
    z: number,
  ) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    const c = new T.Color(color),
      data = new Float32Array(g.attributes.position.count * 3);
    for (let k = 0; k < data.length; k += 3) c.toArray(data, k);
    g.setAttribute("color", new T.BufferAttribute(data, 3));
    geometry.push(g.translate(x, y, z));
  }
  const part = (
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r = 0,
  ) =>
    add(
      r ? new RoundedBoxGeometry(w, h, d, 1, r) : new T.BoxGeometry(w, h, d),
      color,
      x,
      y,
      z,
    );
  // Open sides, inset bench, curved canopy and a narrow single-wheel nose.
  part(black, 0, 0.286, 0, 1.38, 0.163, 2.12);
  part(green, 0, 0.548, 0.67, 1.44, 0.55, 1.036, 0.14);
  part(green, 0, 0.654, -0.83, 1.26, 0.54, 0.67, 0.23);
  part(black, 0, 0.573, 0.495, 1.22, 0.26, 0.64, 0.105);
  part(black, 0, 0.84, 0.763, 1.22, 0.52, 0.19, 0.08);
  part(black, 0, 0.64, -0.326, 0.635, 0.152, 0.486, 0.07);
  part(black, 0, 0.84, -0.1, 0.61, 0.507, 0.121, 0.059);
  part(gold, 0, 1.22, 0.982, 1.46, 0.922, 0.365, 0.145);
  part(black, 0, 1.29, 1.167, 1.04, 0.421, 0.025);
  part(window, 0, 1.29, 1.184, 0.963, 0.354, 0.022);
  part(gold, 0, 1.696, 0.016, 1.493, 0.265, 2.26, 0.125);
  part(black, 0, 1.574, 0.015, 1.487, 0.05, 2.243);
  part(black, 0, 1.788, 0.015, 1.362, 0.099, 2.044, 0.045);
  add(
    new T.BoxGeometry(1.16, 0.725, 0.039).rotateX(0.24),
    window,
    0,
    1.236,
    -0.978,
  );
  part(gold, 0, 0.925, -1.051, 1.3, 0.102, 0.165, 0.05);
  part(black, 0, 0.248, 1.146, 1.43, 0.096, 0.13);
  part(gold, 0, 0.492, 1.199, 0.446, 0.128, 0.019);
  for (let i = -2; i <= 2; i++)
    part(0x192527, 0, 0.742 + i * 0.045, 1.192, 0.594, 0.022, 0.015);
  for (const s of [-1, 1]) {
    add(
      new T.BoxGeometry(0.073, 0.762, 0.088).rotateX(0.24),
      gold,
      0.6 * s,
      1.23,
      -0.978,
    );
    part(black, 0.789 * s, 1.31, -0.841, 0.096, 0.18, 0.056, 0.034);
    part(black, 0.689 * s, 1.26, -0.821, 0.176, 0.025, 0.042);
    part(0xdd2917, 0.58 * s, 0.548, 1.166, 0.108, 0.194, 0.067);
    part(0xefbc35, 0.58 * s, 0.697, 1.163, 0.108, 0.076, 0.064);
    part(0xffedce, 0.419 * s, 0.688, -1.139, 0.192, 0.166, 0.057, 0.025);
    part(gold, 0.697 * s, 0.8, 0.37, 0.052, 0.055, 0.72);
  }
  for (const [x, z] of [
    [-0.659, 0.704],
    [0.659, 0.704],
    [0, -1.02],
  ]) {
    add(
      new T.CylinderGeometry(0.264, 0.264, 0.196, 14).rotateZ(Math.PI / 2),
      0x18191c,
      x,
      0.264,
      z,
    );
    add(
      new T.CylinderGeometry(0.131, 0.131, 0.202, 12).rotateZ(Math.PI / 2),
      0x838382,
      x,
      0.264,
      z,
    );
  }
  const shape = mergeGeometries(geometry);
  geometry.forEach((g) => g.dispose());
  const model = new T.Group();
  model.add(new T.Mesh(shape, metal));
  return model;
}
let auto: T.Group | undefined;

let stock: T.Group | undefined;
function fallback() {
  if (!stock) {
    stock = new T.Group();
    stock.add(new T.Mesh(hatchback(), metal));
  }
  return stock;
}
import type { Driver } from "../freeRoam/TrafficFlow";
export class ParkedCars {
  readonly vehicles: Driver[]=[];

  private slots = new Map<T.Group, { matrix: T.Matrix4; tint: number; vehicle:Driver }[]>();
  place(
    kind: Kind,
    x: number,
    z: number,
    yaw: number,
    seed: number,
    detailed = true,
  ) {
    const model =
      installed.get(kind) ??
      (kind === "sedan"
        ? fallback()
        : detailed
          ? (auto ??= rickshaw())
          : undefined);
    if (!model) return false;
    const rows = this.slots.get(model) ?? [];
    const vehicle:Driver={x,z,yaw:-yaw-Math.PI,kind:kind==="auto"?"auto":"car",paint:seed%3,at:0,index:0,speed:0,cruise:0,brake:false,path:[],parked:true};
    this.vehicles.push(vehicle);
    rows.push({vehicle,
      matrix: new T.Matrix4()
        .makeRotationY(yaw + Math.PI)
        .setPosition(x, 0.018, z),
      tint:
        model === stock
          ? [0x97afb5, 0xa63323, 0xfff6ef, 0x566685][seed % 4]
          : 0xffffff,
    });
    this.slots.set(model, rows);
    return true;
  }
  build(root: T.Group) {
    for (const [model, rows] of this.slots) {
      model.traverse((o) => {
        if (!(o instanceof T.Mesh)) return;
        const mesh = new T.InstancedMesh(o.geometry, o.material, rows.length);
        mesh.userData.parked = true;
        const hidden=new T.Matrix4().makeScale(0,0,0);
        rows.forEach(({ matrix, tint, vehicle }, i) => {
          const previous=vehicle.detach;
          vehicle.detach=()=>{
            previous?.();
            mesh.setMatrixAt(i,hidden);
            mesh.instanceMatrix.needsUpdate=true;
          };
          mesh.setMatrixAt(
            i,
            new T.Matrix4().multiplyMatrices(matrix, o.matrixWorld),
          );
          mesh.setColorAt(i, new T.Color(tint));
        });
        mesh.castShadow = mesh.receiveShadow = true;
        root.add(mesh);
      });
    }
  }
}
