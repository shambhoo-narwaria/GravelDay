import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { paints, type Vehicle } from "@gravelday/shared";
import { mesh } from "./geometry";
import { texture } from "./Renderer";
import { stockDoors } from "./car/Doors";
import { playerSlot, type Wheels } from "./car/HeroCarBuilder";
import { CabinOccupants, STOCK_CABIN } from "./car/CabinOccupants";

export type ModelFactory = (
  id: number,
  paint: number,
  ghost?: boolean,
  player?: boolean,
) => ReturnType<typeof buildCar>;
type V = [number, number, number];
function rounded(
  p: T.Object3D,
  m: T.Material,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  r = 0.02,
) {
  return mesh(
    p,
    new RoundedBoxGeometry(
      w,
      h,
      d,
      2,
      Math.min(r, w * 0.48, h * 0.48, d * 0.48),
    ),
    m,
    x,
    y,
    z,
  );
}
function line(p: T.Object3D, m: T.Material, r: number, ...points: V[]) {
  const curve = new T.CatmullRomCurve3(points.map((v) => new T.Vector3(...v)));
  return mesh(
    p,
    new T.TubeGeometry(curve, Math.max(3, points.length * 3), r, 7, false),
    m,
    0,
    0,
    0,
  );
}
// Smooth cross-sections. Each section is ordered from the bottom left
// around the shoulder crease and the crown of the hood to the opposite sill.
function loft(parent: T.Group, mat: T.Material, sections: V[][]) {
  const positions: number[] = [],
    indices: number[] = [],
    width = sections[0].length;
  sections.forEach((ring, j) => {
    for (let k = 0; k < width; k++) {
      positions.push(...ring[k]);
      if (j) {
        const a = j * width + k,
          b = j * width + ((k + 1) % width);
        indices.push(a - width, b - width, b, a - width, b, a);
      }
    }
  });
  const end = width * (sections.length - 1);
  for (let k = 2; k < width; k++)
    indices.push(0, k, k - 1, end, end + k - 1, end + k);
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return mesh(parent, geo, mat, 0, 0, 0);
}
function combine(parent: T.Group) {
  const groups = new Map<T.Material, T.Mesh[]>();
  for (const obj of parent.children)
    if (obj instanceof T.Mesh) {
      const list = groups.get(obj.material) ?? [];
      list.push(obj);
      groups.set(obj.material, list);
    }
  for (const [material, items] of groups) {
    if (items.length < 2) continue;
    const parts = items.map((item) => {
      item.updateMatrix();
      const src = item.geometry as T.BufferGeometry;
      const g = src.index ? src.toNonIndexed() : src.clone();
      if (!g.hasAttribute("uv"))
        g.setAttribute(
          "uv",
          new T.BufferAttribute(
            new Float32Array(g.attributes.position.count * 2),
            2,
          ),
        );
      g.applyMatrix4(item.matrix);
      src.dispose();
      item.removeFromParent();
      return g;
    });
    mesh(parent, mergeGeometries(parts), material, 0, 0, 0);
    for (const g of parts) g.dispose();
  }
}
function plate(personal = false) {
  return texture(768, 168, (c) => {
    c.fillStyle = "#f5f4ea";
    c.fillRect(0, 0, 768, 168);
    c.strokeStyle = "#22252a";
    c.lineWidth = 8;
    c.strokeRect(5, 5, 758, 158);
    c.fillStyle = "#174ca0";
    c.fillRect(9, 9, 78, 150);
    c.fillStyle = "white";
    c.font = "bold 33px Arial";
    c.fillText("IND", 17, 140);
    c.beginPath();
    c.arc(47, 53, 19, 0, Math.PI * 2);
    c.lineWidth = 3;
    c.strokeStyle = "#fff";
    c.stroke();
    for (let i = 0; i < 12; i++) {
      c.beginPath();
      c.moveTo(47, 53);
      c.lineTo(
        47 + 19 * Math.sin((i * Math.PI) / 6),
        53 + 19 * Math.cos((i * Math.PI) / 6),
      );
      c.stroke();
    }
    c.fillStyle = "#14171b";
    c.font = "900 112px Arial";
    if (personal) {
      c.textAlign = "center";
      c.font = "italic 900 118px Arial";
      c.fillText("SAM · SN 01", 424, 126, 626);
    } else c.fillText("KA 01 SN 2026", 107, 124, 636);
  });
}
function cone() {
  return new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    uniforms: { power: { value: 0 } },
    vertexShader: `varying vec3 viewDir,n;varying float t;
    void main(){vec4 p=modelViewMatrix*vec4(position,1.);viewDir=-p.xyz;n=normalMatrix*normal;
    t=uv.y;gl_Position=projectionMatrix*p;}`,
    fragmentShader: `varying vec3 viewDir,n;varying float t;uniform float power;
    void main(){float alpha=abs(dot(normalize(n),normalize(viewDir)));
    gl_FragColor=vec4(.96,.96,1.,.11*power*t*t*smoothstep(.0,.34,alpha));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }`,
  });
}
export function buildCar(id = 0, paint = 1, ghost = false, player = false) {
  const root = new T.Group(),
    body = new T.Group(),
    stock = new T.Group(),
    shell = new T.Group(),
    cabin = new T.Group();
  root.name = player ? "Player" : "Competitor";
  root.add(body);
  body.add(stock);
  stock.add(shell, cabin);
  const [, base, accent] = paints[paint];
  const coat = new T.MeshPhysicalMaterial({
    color: base,
    metalness: 0.62,
    roughness: 0.22,
    clearcoat: 1,
    clearcoatRoughness: 0.065,
    envMapIntensity: 1.5,
  });
  const flakes = texture(128, 128, (c) => {
    const image = c.createImageData(128, 128);
    for (let j = 0; j < image.data.length; j += 4) {
      image.data[j] = 95 + ((j * 13.977) % 65);
      image.data[j + 1] = 95 + ((j * j * 1.738) % 65);
      image.data[j + 2] = image.data[j + 3] = 255;
    }
    c.putImageData(image, 0, 0);
  });
  flakes.colorSpace = T.NoColorSpace;
  flakes.wrapS = flakes.wrapT = T.RepeatWrapping;
  flakes.repeat.set(12, 12);
  coat.clearcoatNormalMap = flakes;
  coat.clearcoatNormalScale.setScalar(0.073);
  const stripe = coat.clone();
  stripe.color.set(accent);
  const glass = new T.MeshPhysicalMaterial({
    color: 0x080d12,
    metalness: 0.1,
    roughness: 0.03,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    transparent: true,
    opacity: 0.72,
    envMapIntensity: 2,
    depthWrite: false,
  });
  const ink = new T.MeshStandardMaterial({
    color: 0x161a24,
    roughness: 0.65,
    metalness: 0.1,
  });
  const detail = new T.MeshStandardMaterial({
    color: 0x07090e,
    roughness: 0.38,
    metalness: 0.26,
  });
  const chrome = new T.MeshStandardMaterial({
    color: 0xe6ebf3,
    metalness: 0.92,
    roughness: 0.15,
    envMapIntensity: 1.8,
  });
  const rubber = new T.MeshStandardMaterial({
    color: 0x232529,
    roughness: 0.85,
    metalness: 0,
  });
  const tread = texture(256, 128, (c) => {
    c.fillStyle = "#dadada";
    c.fillRect(0, 0, 256, 128);
    c.strokeStyle = "#373737";
    c.lineWidth = 5;
    for (let i = -2; i < 24; i++) {
      c.beginPath();
      c.moveTo(i * 16, 0);
      c.lineTo(i * 16 + 24, 64);
      c.lineTo(i * 16, 128);
      c.stroke();
    }
    for (const y of [24, 53, 75, 104]) c.fillRect(0, y, 256, 3);
  });
  tread.wrapS = T.RepeatWrapping;
  tread.repeat.x = 5;
  rubber.map = tread;
  const grille = ink.clone();
  grille.map = texture(256, 128, (c) => {
    c.fillStyle = "#1b1b20";
    c.fillRect(0, 0, 256, 128);
    c.fillStyle = "#d3d8dc";
    for (let y = 0; y < 128; y += 8)
      for (let x = 0; x < 256; x += 8) c.fillRect(x + (y % 16) / 2, y, 5, 2);
  });
  const lens = new T.MeshStandardMaterial({
    color: 0xc7d5d9,
    emissive: 0xe5f3ff,
    toneMapped: false,
    roughness: 0.08,
  });
  const brake = new T.MeshStandardMaterial({
    color: 0x850511,
    emissive: 0xff0712,
    toneMapped: false,
    roughness: 0.12,
  });
  const reverse = new T.MeshStandardMaterial({
    color: 0x8f929a,
    emissive: 0xfff8e8,
    toneMapped: false,
    roughness: 0.09,
  });
  const length = [2.12, 2.06, 2.21, 1.97, 1.79, 2.25][id],
    ax = length * 0.627;
  const roof = [1.372, 1.272, 1.456, 1.518, 1.61, 1.44][id];
  const back = [0.59, 0.53, 0.78, 0.97, 0.88, 0.74][id],
    front = id === 4 ? -0.57 : -0.37;
  const nose = [0.65, 0.56, 0.74, 0.77, 0.81, 0.66][id],
    belt = id === 1 ? 0.84 : 0.91,
    tail = belt + 0.06;
  const stations = new Set([
    -length,
    -length + 0.055,
    -length + 0.16,
    -length + 0.34,
    -1.05,
    -0.72,
    -0.28,
    0.45,
    0.88,
    length - 0.37,
    length - 0.14,
    length - 0.046,
    length,
  ]);
  for (const axle of [-ax, ax])
    for (let i = -12; i <= 12; i++)
      stations.add(axle + 0.427 * Math.sin((i * Math.PI) / 24));
  const sections = [...stations]
    .sort((a, b) => a - b)
    .map((z) => {
      const end = Math.max(0, (Math.abs(z) - length + 0.34) / 0.34);
      const arch = Math.abs(Math.abs(z) - ax),
        bulge = Math.exp(-arch * arch * 3.8);
      const w = 0.942 + 0.073 * bulge - 0.142 * end * end;
      const top =
        belt +
        0.033 * bulge +
        (z < -0.85
          ? (nose - belt) * Math.pow((-z - 0.85) / (length - 0.85), 1.4)
          : z > 0
            ? ((tail - belt) * z) / length
            : 0);
      const opening =
        arch < 0.4269
          ? 0.367 + Math.sqrt(0.427 * 0.427 - arch * arch)
          : 0.227 + 0.044 * end;
      const h = Math.max(top, opening + 0.074);
      const side = (s: number): V[] => [
        [s * (w - 0.05), opening, z],
        [s * (w - 0.018), opening + 0.015, z],
        [s * w, opening + (h - opening) * 0.55, z],
        [s * (w + 0.008), h - 0.073, z],
        [s * (w - 0.023), h - 0.025, z],
        [s * (w - 0.077), h, z],
        [s * (w * 0.63), h + 0.033, z],
      ];
      return [...side(-1).reverse(), ...side(1)] as V[];
    });
  // Reorder the lower edge first, then run back along the upper shoulder.
  const hull = loft(shell, coat, sections);
  const panelUV: number[] = [];
  for (let i = 0; i < sections.length; i++)
    for (let k = 0; k < sections[i].length; k++)
      panelUV.push(k / sections[i].length, sections[i][k][2] * 0.27);
  hull.geometry.setAttribute("uv", new T.Float32BufferAttribute(panelUV, 2));
  if (paint === 11) {
    const geo = hull.geometry,
      positions = geo.attributes.position,
      colors = [];
    for (let i = 0; i < positions.count; i++)
      colors.push(
        ...new T.Color(base)
          .lerp(
            new T.Color(accent),
            (positions.getZ(i) + length) / (2 * length),
          )
          .toArray(),
      );
    geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    const fade = coat.clone();
    fade.color.set(0xffffff);
    fade.vertexColors = true;
    hull.material = fade;
  }
  // Wraparound canopy, painted roof, structural pillars and interior.
  const glassBase = belt + 0.01,
    frontEdge = -Math.min(1.14, ax * 0.89),
    rearEdge = Math.min(length - 0.2, back + 0.92);
  const canopy = loft(
    cabin,
    glass,
    [
      [frontEdge, 0.79, glassBase + 0.045],
      [front - 0.1, 0.713, roof - 0.048],
      [front, 0.69, roof],
      [back, 0.69, roof],
      [back + 0.12, 0.73, roof - 0.044],
      [rearEdge, 0.813, glassBase + 0.083],
    ].map(
      ([z, w, h]) =>
        [
          [-0.835, glassBase, z],
          [0.835, glassBase, z],
          [w, h, z],
          [0, h + 0.022, z],
          [-w, h, z],
        ] as V[],
    ),
  );
  rounded(
    cabin,
    coat,
    1.466,
    0.086,
    back - front + 0.137,
    0,
    roof + 0.011,
    (front + back) * 0.5,
    0.043,
  );
  rounded(
    cabin,
    stripe,
    0.183,
    0.009,
    back - front + 0.068,
    0.31,
    roof + 0.058,
    (front + back) * 0.5,
  );
  for (const s of [-1, 1]) {
    line(
      cabin,
      coat,
      0.049,
      [s * 0.818, glassBase + 0.019, frontEdge],
      [s * 0.722, roof - 0.051, front - 0.09],
      [s * 0.68, roof + 0.016, front + 0.08],
    );
    line(
      cabin,
      coat,
      0.067,
      [s * 0.659, roof + 0.012, back - 0.04],
      [s * 0.73, roof - 0.053, back + 0.14],
      [s * 0.794, glassBase + 0.073, rearEdge],
    );
    line(
      cabin,
      detail,
      0.04,
      [s * 0.834, glassBase, 0.13],
      [s * 0.7, roof, 0.17],
    );
    line(
      cabin,
      ink,
      0.025,
      [s * 0.819, glassBase + 0.024, frontEdge],
      [s * 0.842, glassBase + 0.028, 0],
      [s * 0.83, glassBase + 0.04, rearEdge],
    );
    rounded(
      shell,
      detail,
      0.5,
      0.59,
      0.17,
      s * 0.39,
      0.95,
      0.36,
      0.078,
    ).rotation.x = 0.14;
    rounded(shell, ink, 0.31, 0.22, 0.16, s * 0.39, 1.21, 0.41, 0.068);
    rounded(shell, ink, 0.19, 0.055, 0.09, s * 0.878, glassBase + 0.097, -0.73);
    rounded(
      shell,
      coat,
      0.227,
      0.123,
      0.167,
      s * 1.013,
      glassBase + 0.14,
      -0.704,
      0.061,
    );
    rounded(
      shell,
      chrome,
      0.18,
      0.082,
      0.018,
      s * 1.02,
      glassBase + 0.14,
      -0.617,
    );
    rounded(shell, ink, 0.081, 0.119, 2 * ax - 0.7, s * 0.954, 0.25, 0, 0.03);
    rounded(shell, stripe, 0.026, 0.036, 2 * ax - 0.74, s * 0.996, 0.292, 0);
    rounded(shell, chrome, 0.031, 0.029, 0.171, s * 0.964, belt - 0.108, 0.278);
    line(
      shell,
      detail,
      0.006,
      [s * 0.954, belt - 0.034, 0.44],
      [s * 0.971, 0.7, 0.47],
      [s * 0.951, 0.308, 0.43],
    );
    for (const z of [-ax, ax]) {
      const pts: V[] = [];
      for (let k = 0; k <= 18; k++)
        pts.push([
          s * (0.987 + 0.048 * Math.sin((k * Math.PI) / 18)),
          0.362 + 0.43 * Math.sin((k * Math.PI) / 18),
          z + 0.432 * Math.cos((k * Math.PI) / 18),
        ]);
      line(shell, ink, 0.024, ...pts);
    }
  }
  const steer = mesh(
    stock,
    new T.TorusGeometry(0.169, 0.017, 8, 32),
    ink,
    -0.37,
    1.039,
    -0.52,
  );
  rounded(shell, ink, 1.58, 0.143, 0.29, 0, glassBase + 0.048, -0.823);
  rounded(
    shell,
    detail,
    1.68,
    0.23,
    0.22,
    0,
    nose - 0.225,
    -length + 0.03,
    0.088,
  );
  rounded(
    shell,
    grille,
    1.02,
    0.218,
    0.048,
    0,
    nose - 0.208,
    -length - 0.084,
    0.024,
  );
  rounded(shell, ink, 1.84, 0.073, 0.31, 0, 0.224, -length + 0.01, 0.03);
  rounded(shell, chrome, 0.134, 0.055, 0.02, 0, nose - 0.064, -length - 0.083);
  // Recessed smoked tail panel, double LED signatures and a finned diffuser.
  rounded(
    shell,
    ink,
    1.738,
    0.205,
    0.144,
    0,
    tail - 0.153,
    length - 0.014,
    0.07,
  );
  rounded(shell, brake, 1.386, 0.026, 0.027, 0, tail - 0.118, length + 0.061);
  rounded(shell, ink, 1.792, 0.188, 0.243, 0, 0.304, length - 0.032, 0.072);
  for (let n = -3; n <= 3; n++)
    rounded(
      shell,
      detail,
      0.035,
      0.106,
      0.231,
      n * 0.148,
      0.208,
      length - 0.021,
    );
  const reg = plate(player && !ghost);
  const regMat = new T.MeshStandardMaterial({
    map: reg,
    emissiveMap: reg,
    emissive: 0xffe4bb,
    roughness: 0.34,
  });
  rounded(shell, ink, 0.77, 0.209, 0.074, 0, 0.552, length + 0.022, 0.035);
  mesh(
    shell,
    new T.PlaneGeometry(0.709, 0.158),
    regMat,
    0,
    0.552,
    length + 0.063,
  );
  const emblem = new T.MeshBasicMaterial({
    map: texture(512, 96, (c) => {
      c.fillStyle = "#10111a";
      c.fillRect(0, 0, 512, 96);
      c.fillStyle = "#e9e2d8";
      c.font = "bold italic 66px Arial";
      c.fillText("GRAVELDAY", 36, 73, 440);
    }),
  });
  mesh(
    shell,
    new T.PlaneGeometry(0.416, 0.076),
    emblem,
    0,
    tail - 0.172,
    length + 0.065,
  );
  for (const s of [-1, 1]) {
    rounded(
      shell,
      detail,
      0.448,
      0.122,
      0.181,
      s * 0.59,
      nose - 0.019,
      -length + 0.03,
      0.046,
    );
    rounded(
      shell,
      lens,
      0.427,
      0.031,
      0.049,
      s * 0.602,
      nose + 0.017,
      -length - 0.058,
      0.013,
    );
    for (const j of [0, 1])
      mesh(
        shell,
        new T.CylinderGeometry(0.046, 0.054, 0.075, 20),
        lens,
        s * (0.542 + j * 0.136),
        nose - 0.038,
        -length - 0.047,
      ).rotation.x = 1.57;
    line(
      shell,
      brake,
      0.027,
      [s * 0.394, tail - 0.114, length + 0.07],
      [s * 0.752, tail - 0.103, length + 0.053],
      [s * 0.872, tail - 0.101, length - 0.033],
      [s * 0.927, tail - 0.082, length - 0.225],
    );
    rounded(
      shell,
      brake,
      0.31,
      0.022,
      0.032,
      s * 0.607,
      tail - 0.177,
      length + 0.063,
    );
    rounded(
      shell,
      reverse,
      0.105,
      0.023,
      0.032,
      s * 0.327,
      tail - 0.182,
      length + 0.061,
    );
    rounded(shell, brake, 0.19, 0.023, 0.021, s * 0.699, 0.414, length + 0.021);
    rounded(
      shell,
      ink,
      0.11,
      0.1,
      0.36,
      s * 0.68,
      tail + 0.044,
      length - 0.19,
      0.045,
    );
    mesh(
      shell,
      new T.CylinderGeometry(0.093, 0.078, 0.255, 24, 1, true),
      chrome,
      s * 0.645,
      0.277,
      length + 0.03,
    ).rotation.x = 1.57;
    mesh(
      shell,
      new T.CylinderGeometry(0.081, 0.081, 0.063, 24),
      detail,
      s * 0.645,
      0.277,
      length + 0.108,
    ).rotation.x = 1.57;
    mesh(
      shell,
      new T.TorusGeometry(0.085, 0.011, 8, 32),
      chrome,
      s * 0.645,
      0.277,
      length + 0.159,
    );
  }
  rounded(
    shell,
    coat,
    1.825,
    0.059,
    0.219,
    0,
    tail + (id === 5 ? 0.238 : 0.102),
    length - 0.094,
    0.029,
  ).rotation.x = -0.1;
  if (id === 5)
    for (const s of [-1, 1])
      rounded(
        shell,
        ink,
        0.075,
        0.247,
        0.122,
        s * 0.64,
        tail + 0.1,
        length - 0.154,
      );
  if (id === 2 || id === 4)
    for (const s of [-1, 1])
      rounded(
        cabin,
        ink,
        0.05,
        0.053,
        back - front,
        s * 0.592,
        roof + 0.086,
        (front + back) / 2,
      );
  combine(cabin);
  combine(shell);

  const wheels: Wheels = [];
  const caliper = new T.MeshStandardMaterial({
    color: 0xc91613,
    roughness: 0.32,
    metalness: 0.6,
  });
  for (const s of [-1, 1])
    for (const a of [-1, 1]) {
      const pivot = new T.Group(),
        hub = new T.Group();
      stock.add(pivot);
      pivot.add(hub);
      wheels.push({ hub: pivot, spin: hub, front: a === -1, radius: 0.368 });
      pivot.position.set(s * 0.916, 0.37, a * ax);
      const tyre = new T.LatheGeometry(
        [
          [0.25, -0.134],
          [0.313, -0.135],
          [0.354, -0.113],
          [0.368, -0.075],
          [0.368, 0.075],
          [0.354, 0.113],
          [0.313, 0.135],
          [0.25, 0.134],
          [0.25, -0.134],
        ].map(([x, y]) => new T.Vector2(x, y)),
        44,
      );
      mesh(hub, tyre, rubber, 0, 0, 0).rotation.z = 1.57;
      mesh(
        hub,
        new T.TorusGeometry(0.252, 0.019, 8, 48),
        chrome,
        s * 0.137,
        0,
        0,
      ).rotation.y = 1.57;
      mesh(
        hub,
        new T.CylinderGeometry(0.237, 0.237, 0.048, 36),
        ink,
        s * 0.082,
        0,
        0,
      ).rotation.z = 1.57;
      mesh(
        hub,
        new T.CylinderGeometry(0.061, 0.061, 0.039, 24),
        chrome,
        s * 0.155,
        0,
        0,
      ).rotation.z = 1.57;
      const disc = new T.MeshStandardMaterial({
        color: 0x656972,
        metalness: 0.77,
        roughness: 0.38,
      });
      mesh(
        hub,
        new T.CylinderGeometry(0.209, 0.209, 0.017, 36),
        disc,
        s * 0.113,
        0,
        0,
      ).rotation.z = 1.57;
      for (let k = 0; k < 18; k++) {
        const theta = (k * Math.PI) / 9;
        mesh(
          hub,
          new T.CircleGeometry(0.008, 6),
          detail,
          s * 0.124,
          Math.cos(theta) * 0.175,
          Math.sin(theta) * 0.175,
        ).rotation.y = s * 1.57;
      }
      for (let j = 0; j < 5; j++) {
        const angle = (j * Math.PI * 2) / 5;
        rounded(
          hub,
          chrome,
          0.041,
          0.215,
          0.034,
          s * 0.142,
          Math.cos(angle) * 0.145,
          Math.sin(angle) * 0.145,
          0.012,
        ).rotation.x = angle + 0.15;
        mesh(
          hub,
          new T.CylinderGeometry(0.012, 0.012, 0.025, 8),
          detail,
          s * 0.176,
          0.037 * Math.cos(angle),
          0.037 * Math.sin(angle),
        ).rotation.z = 1.57;
      }
      rounded(
        pivot,
        caliper,
        0.041,
        0.179,
        0.065,
        s * 0.112,
        0.017,
        0.166,
        0.025,
      );
      combine(hub);
    }
  const shadow = mesh(
    root,
    new T.PlaneGeometry(3.13, length * 2.63),
    new T.MeshBasicMaterial({
      color: 0x080710,
      transparent: true,
      opacity: 0.76,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
      map: texture(256, 512, (c) => {
        function oval(x: number, y: number, rx: number, ry: number) {
          c.save();
          c.translate(x, y);
          c.scale(rx, ry);
          const fade = c.createRadialGradient(0, 0, 0.05, 0, 0, 1);
          fade.addColorStop(0, "#fff");
          fade.addColorStop(0.54, "#ffffffbc");
          fade.addColorStop(1, "#ffffff00");
          c.fillStyle = fade;
          c.fillRect(-1, -1, 2, 2);
          c.restore();
        }
        oval(128, 256, 126, 254);
        for (const x of [61, 195])
          for (const y of [153, 380]) oval(x, y, 24, 39);
      }),
    }),
    0,
    0.02,
    0,
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.castShadow = false;
  shadow.renderOrder = -1;
  const halos = new T.MeshBasicMaterial({
    color: 0xff0f0e,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    map: texture(64, 64, (c) => {
      const ramp = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      ramp.addColorStop(0, "#ffffff");
      ramp.addColorStop(0.36, "#ffffff66");
      ramp.addColorStop(1, "#ffffff00");
      c.fillStyle = ramp;
      c.fillRect(0, 0, 64, 64);
    }),
  });
  const beam = cone(),
    spots: T.SpotLight[] = [];
  const cutoff =
    player && !ghost
      ? texture(256, 256, (c) => {
          c.fillStyle = "black";
          c.fillRect(0, 0, 256, 256);
          const ramp = c.createLinearGradient(0, 98, 0, 212);
          ramp.addColorStop(0, "black");
          ramp.addColorStop(0.2, "white");
          ramp.addColorStop(0.52, "#dddddd");
          ramp.addColorStop(1, "black");
          c.fillStyle = ramp;
          c.fillRect(0, 0, 256, 256);
        })
      : null;
  const bounce = new T.PointLight(0xff0711, 0, 4, 1.6);
  for (const s of [-1, 1]) {
    const shine = mesh(
      stock,
      new T.PlaneGeometry(1.35, 0.64),
      halos,
      s * 0.58,
      tail - 0.132,
      length + 0.102,
    );
    shine.castShadow = false;
    if (player && !ghost) {
      const spot = new T.SpotLight(0xfff6e8, 0, 70, 0.58, 0.82, 1.5);
      spot.position.set(s * 0.61, nose, -length - 0.12);
      spot.target.position.set(s * 1.64, -0.5, -20);
      root.add(spot, spot.target);
      spots.push(spot);
      const fog = mesh(
        root,
        new T.CylinderGeometry(0.14, 2.9, 13, 32, 1, true),
        beam,
        0.66 * s,
        nose - 0.16,
        -length - 6.56,
      );
      fog.rotation.x = -Math.PI / 2 + 0.026;
      fog.castShadow = false;
    }
  }
  let occupants: CabinOccupants | undefined;
  if (player && !ghost) {
    occupants = new CabinOccupants(STOCK_CABIN);
    body.add(occupants.group);
    root.userData.occupants = occupants;
    bounce.position.set(0, 0.55, length + 0.57);
    root.add(bounce);
    const reflect = new Set<T.MeshStandardMaterial>([
      coat,
      chrome,
      glass,
      stripe,
      hull.material as T.MeshStandardMaterial,
    ]);
    coat.userData.bodyPaint = true;
    root.userData.reflect = reflect;
    root.userData.doors = stockDoors(stock, hull, canopy);
    root.userData.releaseLights = () => cutoff?.dispose();
    if (id === 0)
      void playerSlot(
        root,
        body,
        stock,
        length,
        {
          plate: regMat,
          paint: coat,
          glass,
          lens,
          brake,
          reverse,
          reflect,
          spots,
          bounce,
        },
        wheels,
      );
  }
  if (ghost)
    root.traverse((o) => {
      if (!(o instanceof T.Mesh)) return;
      o.castShadow = false;
      o.material.transparent = true;
      o.material.opacity = 0.25;
      o.material.depthWrite = false;
    });
  let braking = false,
    reversing = false;
  function applyLights(headlights: number, night: number, graphics: string) {
    lens.emissiveIntensity = 0.06 + headlights * 3;
    brake.emissiveIntensity = braking ? 5.5 : 0.12 + night * 1.68;
    reverse.emissiveIntensity = reversing ? 2.9 : 0;
    regMat.emissiveIntensity = 0.12 + 0.58 * night;
    halos.opacity = (ghost ? 0.15 : 1) * (braking ? 0.72 : 0.27 * night);
    const ultra = graphics === "Ultra",
      high = graphics === "High" || ultra,
      low = graphics === "Low" || graphics === "Medium";
    spots.forEach((spot, i) => {
      spot.map = ultra ? cutoff : null;
      spot.visible = high || (low && i === 0);
      if (!spot.userData.fixed) spot.position.x = low ? 0 : (i ? 1 : -1) * 0.61;
      spot.target.position.x = low ? 0 : (i ? 1 : -1) * 1.64;
      spot.angle = low ? 0.64 : 0.58;
      spot.intensity = headlights * (low ? 104 : 68);
    });
    beam.uniforms.power.value = high ? headlights : 0;
    beam.visible = ultra && headlights > 0.01;
    root.userData.driveModel?.();
    bounce.visible = high;
    bounce.intensity = braking ? 4.8 : night * 0.31;
  }
  function sync(
    c: Vehicle,
    cam = 0,
    reduced = false,
    frozen = false,
    freeRoam = false,
  ) {
    root.position.set(c.x, c.y + 0.022, c.z);
    root.rotation.set(c.suspensionPitch, -c.yaw, c.suspensionRoll, "YXZ");
    braking = c.braking;
    reversing = c.gear < 0;
    // The solver already includes sprung pitch and roll. Counter the chassis
    // motion at the hubs so the wheels remain planted over load changes.
    body.position.y = reduced || frozen ? 0 : c.heave;
    for (const { hub, spin, front, radius } of wheels) {
      const side = hub.position.x > 0 ? 1 : 0;
      const index = (front ? 0 : 2) + side;
      hub.userData.restHeight ??= hub.position.y;
      hub.position.y =
        hub.userData.restHeight +
        (c.bodyPitchRad * hub.position.z - c.bodyRollRad * hub.position.x) *
          0.86;
      hub.rotation.y = front ? -c.steerAngle : 0;
      (spin ?? hub).rotation.x =
        (-(c.phase ? c.wheelSpinRad[index] : c.wheelSpin) * 0.34) /
        Math.max(0.05, radius ?? 0.34);
    }
    steer.rotation.z = -c.steerAngle * 2;
    cabin.visible = cam !== 3;
    glass.opacity = freeRoam ? 0.42 : 0.72;
    occupants?.update(c, cam, freeRoam, reduced || frozen);
    root.userData.driveCabin?.(c, cam);
  }
  function setPaint(next: number) {
    const [, nextBase, nextAccent] = paints[next] ?? paints[1];
    coat.color.set(nextBase);
    stripe.color.set(nextAccent);
  }
  applyLights(0, 1, "Low");
  return { root, sync, applyLights, setPaint };
}
