import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
export const mat = (color: string) =>
  new T.MeshStandardMaterial({ color, flatShading: true, roughness: 0.81 });
export const black = "#171421";
export function mesh(
  parent: T.Object3D,
  geo: T.BufferGeometry,
  color: string | T.Material,
  x = 0,
  y = 0,
  z = 0,
  ink = 0,
) {
  const m = new T.Mesh(geo, typeof color === "string" ? mat(color) : color);
  m.position.set(x, y, z);
  parent.add(m);
  m.castShadow = true;
  m.receiveShadow = true;
  if (ink) {
    const outline = new T.Mesh(
      geo,
      new T.MeshBasicMaterial({ color: "#0e0d17", side: T.BackSide }),
    );
    outline.name = "ink";
    outline.scale.setScalar(1 + ink);
    m.add(outline);
  }
  return m;
}
export const box = (
  p: T.Object3D,
  c: string | T.Material,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  ink = 0,
) => mesh(p, new T.BoxGeometry(w, h, d), c, x, y, z, ink);
export function batch(
  world: T.Object3D,
  g: T.BufferGeometry,
  positions: number[][],
  shadow = true,
  maxDistance = 0,
  material?: T.Material,
): T.InstancedMesh | undefined {
  if (!positions.length) return;
  // Nearby props arrive in road order. Partition by distance along the road so
  // frustum and distance tests can omit whole stretches of unseen foliage.
  if (maxDistance) {
    const size = Math.max(1, Math.ceil(positions.length / 18));
    for (let i = 0; i < positions.length; i += size) {
      const chunk = batch(
        world,
        g,
        positions.slice(i, i + size),
        shadow,
        0,
        material,
      );
      if (!chunk) continue;
      chunk.computeBoundingSphere();
      chunk.userData.range = maxDistance;
    }
    return;
  }
  const inst = new T.InstancedMesh(
    g,
    material ?? new T.MeshLambertMaterial({ flatShading: true }),
    positions.length,
  );
  const obj = new T.Object3D();
  positions.forEach(([x, y, z, a, b, c, rot, col], i) => {
    obj.position.set(x, y, z);
    obj.scale.set(a, b, c);
    obj.rotation.y = rot;
    obj.updateMatrix();
    inst.setMatrixAt(i, obj.matrix);
    inst.setColorAt(i, new T.Color(col));
  });
  inst.castShadow = shadow;
  inst.receiveShadow = true;
  world.add(inst);
  return inst;
}
export function mergeStatic(group: T.Group) {
  const parts = new Map<T.Material, T.BufferGeometry[]>();
  group.updateMatrixWorld();
  group.traverse((o) => {
    if (o instanceof T.Mesh) {
      const m = o.material as T.Material;
      if (!parts.has(m)) parts.set(m, []);
      parts.get(m)!.push(o.geometry.clone().applyMatrix4(o.matrixWorld));
      o.geometry.dispose();
    }
  });
  group.clear();
  for (const [m, list] of parts) {
    mesh(group, mergeGeometries(list), m);
    list.forEach((g) => g.dispose());
  }
}
