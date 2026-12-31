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
let stock: T.Group | undefined;
function fallback() {
  if (!stock) {
    stock = new T.Group();
    stock.add(new T.Mesh(hatchback(), metal));
  }
  return stock;
}
export class ParkedCars {
  private slots = new Map<T.Group, { matrix: T.Matrix4; tint: number }[]>();
  place(kind: Kind, x: number, z: number, yaw: number, seed: number) {
    const model =
      installed.get(kind) ?? (kind === "sedan" ? fallback() : undefined);
    if (!model) return false;
    const rows = this.slots.get(model) ?? [];
    rows.push({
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
        rows.forEach(({ matrix, tint }, i) => {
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
