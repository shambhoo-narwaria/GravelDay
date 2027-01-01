import * as T from "three";

// A range references the original Draco triangle order. Share normals, UVs,
// and paint with the closed car. Extra draws only exist during a door swing.
type Panels = Record<string, number[]>;
export function partition(index: T.BufferAttribute, ranges: number[]) {
  if (index.count !== ranges[0]) throw Error("Door data does not match car");
  const parts: number[][] = [[], [], []];
  let cursor = 0;
  for (let i = 1; i < ranges.length; i += 3) {
    const side = ranges[i],
      start = ranges[i + 1],
      end = start + ranges[i + 2];
    if (
      start < cursor ||
      end > index.count ||
      start % 3 ||
      end % 3 ||
      Math.abs(side) !== 1
    )
      throw Error("Invalid door range");
    for (; cursor < start; cursor++) parts[1].push(index.getX(cursor));
    for (; cursor < end; cursor++) parts[1 + side].push(index.getX(cursor));
  }
  for (; cursor < index.count; cursor++) parts[1].push(index.getX(cursor));
  return parts;
}
export function doorRig(parent: T.Object3D, panels: Panels, imported = true) {
  const open = new T.Group(),
    closed: T.Mesh[] = [];
  open.name = "Door assembly";
  const hinges = [-1, 1].map((side) => {
    const pivot = new T.Group();
    pivot.name = side < 0 ? "Driver door" : "Passenger door";
    if (imported) pivot.position.set(-0.71, side * 0.855, 0);
    else pivot.position.set(side * 0.89, 0, -0.72);
    open.add(pivot);
    return pivot;
  });
  for (const [name, ranges] of Object.entries(panels)) {
    const source = parent.getObjectByName(name) as T.Mesh;
    if (!source?.geometry.index) continue;
    const parts = partition(source.geometry.index, ranges);
    closed.push(source);
    parts.forEach((indices, k) => {
      if (!indices.length) return;
      const geometry = new T.BufferGeometry();
      for (const [key, a] of Object.entries(source.geometry.attributes))
        geometry.setAttribute(key, a);
      geometry.setIndex(indices);
      const panel = new T.Mesh(geometry, source.material);
      const pivot = k === 1 ? open : hinges[k === 0 ? 0 : 1];
      panel.position.copy(source.position).sub(pivot.position);
      panel.quaternion.copy(source.quaternion);
      panel.scale.copy(source.scale);
      panel.name = name + " panel";
      panel.receiveShadow = source.receiveShadow;
      pivot.add(panel);
    });
  }
  open.visible = false;
  parent.add(open);
  return (left: number, right: number) => {
    const moving = left > 0 || right > 0;
    if (open.visible !== moving) {
      open.visible = moving;
      for (const mesh of closed) mesh.visible = !moving;
    }
    const axis = imported ? "z" : "y";
    hinges[0].rotation[axis] = -left * 1.09;
    hinges[1].rotation[axis] = right * 1.09;
  };
}

export function stockDoors(stock: T.Group, hull: T.Mesh, canopy: T.Mesh) {
  const panels: Panels = {};
  for (const mesh of [hull, canopy]) {
    const index = mesh.geometry.index!,
      p = mesh.geometry.attributes.position;
    mesh.name = mesh === hull ? "Stock body" : "Stock windows";
    const ranges = (panels[mesh.name] = [index.count]);
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i),
        b = index.getX(i + 1),
        c = index.getX(i + 2);
      const z = (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3;
      if (z < -0.72 || z > (mesh === hull ? 0.45 : 0.59)) continue;
      const side = Math.sign(p.getX(a));
      if ([a, b, c].every((v) => side * p.getX(v) > 0.58))
        ranges.push(side, i, 3);
    }
  }
  return doorRig(stock, panels, false);
}

export async function berlinettaDoors(
  scene: T.Group,
  compact: boolean,
  live: () => boolean,
) {
  const response = await fetch(
    "/models/cars/doors" + (compact ? "-mobile" : "") + ".json",
  );
  if (!response.ok) throw Error("Missing door data");
  const panels = await response.json();
  if (live()) return doorRig(scene.getObjectByName("main")!, panels);
}
