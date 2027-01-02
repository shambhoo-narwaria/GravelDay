import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { texture } from "../Renderer";
import type { TrafficGlbSlot } from "./Traffic";
import { fleet } from "./FleetProfile";

// The traffic meshes are single-sided exterior scans. A three-draw cockpit
// replaces the shell only in first person. Local origin is the driver's eye.
export function cabinView(slot: TrafficGlbSlot) {
  const group = new T.Group();
  group.name = "Fleet interior";
  group.position.fromArray(fleet[slot].eye);
  const bus = slot === "bus",
    auto = slot === "auto";
  const parts: T.BufferGeometry[] = [];
  function trim(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    color: number,
    roll = 0,
  ) {
    const geo = new RoundedBoxGeometry(w, h, d, 1, 0.024);
    geo.rotateZ(roll);
    geo.translate(x, y, z);
    const colors = new Float32Array(geo.attributes.position.count * 3),
      c = new T.Color(color);
    for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
    geo.setAttribute("color", new T.BufferAttribute(colors, 3));
    parts.push(geo);
  }
  const ink = 0x222531,
    edge = auto ? 0xf7ad2d : bus ? 0x4994ad : 0xa2aab0;
  const middle = -group.position.x;
  trim(2.62, 0.5, 0.51, middle, -0.485, -0.73, ink);
  trim(2.55, 0.016, 0.04, middle, -0.29, -0.47, edge);
  trim(0.54, 0.21, 0.22, 0, -0.257, -0.585, 0x10141a);
  trim(2.6, 0.24, 0.44, middle, 0.485, -0.62, ink);
  for (const side of [-1, 1]) {
    const x = middle + side * (auto ? 0.48 : bus ? 1.14 : 0.77);
    trim(0.085, 0.98, 0.13, x, 0.045, -0.75, ink, side * 0.18);
    trim(0.022, 0.93, 0.028, x, 0.045, -0.675, edge, side * 0.18);
    for (let i = 0; i < 4; i++)
      trim(
        0.175,
        0.009,
        0.012,
        side * 0.465,
        -0.309 - 0.019 * i,
        -0.464,
        0x101218,
      );
  }
  const dash = new T.Mesh(
    mergeGeometries(parts),
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.76 }),
  );
  parts.forEach((x) => x.dispose());
  group.add(dash);
  const wheel = new T.Group();
  wheel.position.set(0, -0.268, -0.369);
  wheel.rotation.order = "XYZ";
  wheel.rotation.x = -0.32;
  const rim = auto
    ? new T.BoxGeometry(0.61, 0.038, 0.04)
    : new T.TorusGeometry(bus ? 0.177 : 0.152, 0.015, 8, 48);
  const spoke = new T.BoxGeometry(0.29, 0.026, 0.022);
  const hub = new RoundedBoxGeometry(0.113, 0.092, 0.051, 1, 0.021);
  const shape = mergeGeometries([
    rim.toNonIndexed(),
    spoke.toNonIndexed(),
    hub,
  ]);
  wheel.add(
    new T.Mesh(
      shape,
      new T.MeshStandardMaterial({ color: 0x161820, roughness: 0.61 }),
    ),
  );
  rim.dispose();
  spoke.dispose();
  hub.dispose();
  group.add(wheel);
  const display = texture(256, 64, (c) => {
    c.fillStyle = "#0a1016";
    c.fillRect(0, 0, 256, 64);
    for (const x of [42, 214]) {
      c.strokeStyle = "#9bdad7";
      c.lineWidth = 3;
      c.beginPath();
      c.arc(x, 38, 27, Math.PI * 0.83, Math.PI * 2.17);
      c.stroke();
      c.strokeStyle = "#ff714d";
      c.beginPath();
      c.moveTo(x, 38);
      c.lineTo(x - 21, 39);
      c.stroke();
    }
    c.textAlign = "center";
    c.fillStyle = "#e9fbff";
    c.font = "bold 21px sans-serif";
    c.fillText(bus ? "335E" : auto ? "AUTO" : "SN", 128, 32);
    c.fillStyle = "#fabe62";
    c.font = "12px sans-serif";
    c.fillText("BENGALURU", 128, 50);
  });
  const cluster = new T.Mesh(
    new T.PlaneGeometry(0.39, 0.098),
    new T.MeshBasicMaterial({ map: display, toneMapped: false }),
  );
  cluster.position.set(0, -0.216, -0.47);
  group.add(cluster);
  return { group, wheel };
}
