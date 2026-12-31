import { expect, test } from "vitest";
import * as T from "three";
import { VisibleProps } from "../src/engine/freeRoam/VisibleProps";

test("visible rows retain their colors and reappear after turns and travel", () => {
  const items = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshBasicMaterial(),
    4,
  );
  for (const [i, z] of [155, -165, -755, 2].entries()) {
    items.setMatrixAt(i, new T.Matrix4().makeTranslation(0, 0, z));
    items.setColorAt(i, new T.Color(i, 1, 0));
  }
  const camera = new T.PerspectiveCamera(56, 1, 0.1, 1800);
  const props = new VisibleProps();
  const rows = () => {
    expect(props.update(camera, 450)).toBe(true);
    props.filter(items);
    const m = new T.Matrix4(),
      c = new T.Color();
    return Array.from({ length: items.count }, (_, i) => {
      items.getMatrixAt(i, m);
      items.getColorAt(i, c);
      return [m.elements[14], c.r];
    }).sort((a, b) => a[1] - b[1]);
  };
  expect(rows()).toEqual([
    [-165, 1],
    [2, 3],
  ]);
  expect(props.update(camera, 450)).toBe(false);
  camera.rotation.y = Math.PI;
  expect(rows()).toEqual([
    [155, 0],
    [2, 3],
  ]);
  camera.position.z = 900;
  expect(rows()).toEqual([]);
  expect(items.visible).toBe(false);
  camera.position.z = -800;
  expect(rows()).toEqual([[-755, 2]]);
  expect(items.visible).toBe(true);
  camera.rotation.y = 0;
  camera.position.z = 0;
  expect(rows()).toEqual([
    [-165, 1],
    [2, 3],
  ]);
  items.dispose();
  items.geometry.dispose();
  items.material.dispose();
});
