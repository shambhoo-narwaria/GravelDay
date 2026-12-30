import * as T from "three";
import { paints, type Vehicle } from "@gravelday/shared";
import { black, mesh, box, mat } from "./geometry";
import { sign, texture } from "./Renderer";
export type ModelFactory = (
  id: number,
  paint: number,
  ghost?: boolean,
) => ReturnType<typeof buildCar>;
export function buildCar(id = 0, paint = 1, ghost = false) {
  const root = new T.Group(),
    body = new T.Group();
  root.add(body);
  const [, base, accent] = paints[paint],
    coat = mat(base),
    glass = mat("#273450"),
    ink = mat(black),
    silver = mat("#b8b4bc"),
    stripe = mat(accent);
  const lens=mat("#c6c4bb");
  lens.emissive.set("#fff2c9");
  const glow=new T.MeshBasicMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,color:0xff2020,
    map:texture(64,64,c=>{
      const g=c.createRadialGradient(32,32,0,32,32,32);
      g.addColorStop(0,"#fff");g.addColorStop(.38,"#ffffff59");g.addColorStop(1,"#ffffff00");
      c.fillStyle=g;c.fillRect(0,0,64,64);
    })
  });
  const brake = mat("#bc1122"),
    reverse = mat("#e9cdaa");
  const length = [2.07, 2.03, 2.18, 1.92, 1.68, 2.24][id],
    ax = length * 0.635;
  const roof = [1.42, 1.29, 1.49, 1.55, 1.64, 1.51][id],
    rear = [0.62, 0.67, 0.85, 1.26, 1.19, 0.75][id],
    front = id === 4 ? -0.62 : -0.43;
  function profile(rows: number[][], material: T.Material, outline = 0.012) {
    // Each longitudinal section gives the half-width and bottom and top heights.
    const points: number[] = [],
      idx: number[] = [];
    rows.forEach(([z, w, y, h], j) => {
      points.push(-w, y, z, w, y, z, w * 0.94, h, z, -w * 0.94, h, z);
      if (j)
        for (let i = 0; i < 4; i++) {
          const a = 4 * j + i,
            b = 4 * j + ((i + 1) % 4);
          idx.push(a - 4, b - 4, b, a - 4, b, a);
        }
    });
    const n = rows.length * 4;
    idx.push(2, 1, 0, 3, 2, 0, n - 4, n - 3, n - 2, n - 4, n - 2, n - 1);
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
    if (paint === 11 && material === coat) {
      const colors = [];
      const pink = new T.Color(base),
        gold = new T.Color(accent);
      for (let i = 2; i < points.length; i += 3)
        colors.push(
          ...pink
            .clone()
            .lerp(gold, (points[i] + length) / (2 * length))
            .toArray(),
        );
      g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
      material = new T.MeshStandardMaterial({
        vertexColors: true,
        flatShading: true,
      });
    }
    g.setIndex(idx);
    g.computeVertexNormals();
    return mesh(body, g, material, 0, 0, 0, outline);
  }
  const nose = id === 1 ? 0.52 : id === 0 ? 0.69 : 0.82,
    end = id === 0 ? 0.85 : 0.96;
  profile(
    [
      [-length, 0.78, 0.32, nose],
      [-length + 0.23, 0.96, 0.27, nose + 0.06],
      [-0.92, 0.98, 0.27, 0.94],
      [1, 0.98, 0.27, 0.97],
      [length - 0.22, 0.97, 0.29, end + 0.02],
      [length, 0.85, 0.36, end],
    ],
    coat,
  );
  const canopy = profile(
    [
      [-1.02, 0.86, 0.9, 0.94],
      [front, 0.78, 0.93, roof],
      [rear, 0.77, 0.93, roof],
      [id === 0 ? 1.76 : length - 0.32, 0.86, 0.91, 0.96],
    ],
    glass,
  );
  const cap = box(
    body,
    coat,
    1.51,
    0.072,
    rear - front + 0.075,
    0,
    roof,
    (front + rear) / 2,
    0.009,
  );
  box(
    body,
    stripe,
    0.42,
    0.012,
    rear - front,
    0.14,
    roof + 0.042,
    (front + rear) / 2,
  );
  for (const s of [-1, 1]) {
    const x = 0.955 * s;
    box(body, ink, 0.08, 0.12, ax * 2, x, 0.27, 0);
    box(body, stripe, 0.038, 0.145, ax * 2, x, 0.47, 0);
    if (paint === 3)
      for (let k = 0; k < 2; k++)
        box(
          body,
          k ? "#183475" : "#5dadd8",
          0.04,
          0.053,
          ax * 2,
          x,
          0.58 + k * 0.055,
          0,
        );
    box(
      body,
      coat,
      0.07,
      roof - 0.88,
      0.088,
      s * 0.76,
      (roof + 0.91) / 2,
      0.27,
    ).rotation.z = s * 0.126;
    box(
      body,
      coat,
      0.072,
      Math.hypot(0.98 + front, roof - 0.9),
      0.072,
      s * 0.78,
      (roof + 0.91) / 2,
      (front - 0.98) / 2,
    ).rotation.x = Math.atan2(0.98 + front, roof - 0.9);
    box(body, ink, 0.23, 0.105, 0.18, x, 1, -0.72, 0.05);
    box(body, coat, 0.2, 0.073, 0.12, 1.01 * s, 1.045, -0.75);
    box(body, ink, 0.028, 0.04, 0.18, x, 0.833, 0.32);
    const panel = new T.MeshBasicMaterial({
      map: texture(256, 256, (c) => {
        c.fillStyle = "#fffbed";
        c.fillRect(0, 0, 256, 256);
        c.fillStyle = "#18181d";
        c.fillRect(0, 0, 256, 44);
        c.font = "bold italic 30px Arial";
        c.fillStyle = "#ffbc17";
        c.fillText("GRAVELDAY", 21, 34);
        c.fillStyle = "#16131b";
        c.font = "italic 1000 182px Arial";
        c.fillText(String([74, 12, 83, 89, 67, 98][id]), 17, 217);
      }),
    });
    const plate = mesh(
      body,
      new T.PlaneGeometry(0.56, 0.56),
      panel,
      x + s * 0.018,
      0.65,
      -0.08,
    );
    plate.rotation.order = "ZXY";
    plate.rotation.z = s * 0.08;
    plate.rotation.y = (s * Math.PI) / 2;
    for (const a of [-1, 1]) {
      const arch = mesh(
        body,
        new T.CylinderGeometry(
          0.47,
          0.47,
          0.32,
          16,
          1,
          false,
          -Math.PI / 2,
          Math.PI,
        ),
        coat,
        s * 0.88,
        0.385,
        a * ax,
        0.014,
      );
      arch.rotation.z = -Math.PI / 2;
      arch.rotation.order = "XZY";
      arch.rotation.x = -Math.PI / 2;
      box(body, black, 0.315, 0.37, 0.05, s * 0.865, 0.24, a * ax + 0.385);
    }
    box(body, ink, 0.65, 0.21, 0.08, s * 0.54, 0.7, length);
    box(body, brake, 0.49, 0.14, 0.1, s * 0.58, 0.705, length + 0.01);
    mesh(body,new T.PlaneGeometry(1.4,.8),glow,s*.58,.705,length+.086).castShadow=false;
    box(body, reverse, 0.12, 0.14, 0.1, s * 0.287, 0.705, length + 0.01);
    box(body, "#ff8526", 0.11, 0.14, 0.11, s * 0.79, 0.705, length + 0.013);
    box(body, ink, 0.095, 0.1, 0.28, s * 0.66, 0.48, length + 0.06);
    if (id === 0 || id === 4) {
      mesh(
        body,
        new T.CylinderGeometry(0.193, 0.203, 0.28, 16),
        coat,
        s * 0.717,
        nose + 0.012,
        -length + 0.056,
        0.02,
      ).rotation.x = -1.31;
      mesh(
        body,
        new T.CylinderGeometry(0.148, 0.16, 0.066, 16),
        lens,
        s * 0.717,
        nose + 0.055,
        -length - 0.075,
        0.05,
      ).rotation.x = -1.31;
    } else
      box(
        body,
        lens,
        0.47,
        0.14,
        0.12,
        s * 0.57,
        nose - 0.12,
        -length,
        0.03,
      );
  }
  for (const s of [-1, 1])
    box(body, ink, 1.82, 0.14, 0.18, 0, 0.392, s * length, 0.02);
  box(body, ink, 1.12, 0.145, 0.07, 0, 0.51, -length);
  box(
    body,
    sign("GD • 074", "#ffcb49", "#15131c"),
    0.56,
    0.139,
    0.03,
    0,
    0.417,
    length + 0.1,
  );
  box(body, sign("G R A V E L"), 0.495, 0.096, 0.03, 0, 0.726, length + 0.06);
  box(
    body,
    stripe,
    0.42,
    0.02,
    length - 0.95,
    0.14,
    (nose + 0.94) / 2,
    -(length + 0.95) / 2,
  ).rotation.x = -(0.94 - nose) / (length - 0.95);
  if (id === 0)
    for (let j = 0; j < 7; j++)
      box(
        body,
        ink,
        1.12,
        0.032,
        0.034,
        0,
        1.006 + j * 0.043,
        1.68 - j * 0.098,
      );
  if (id === 0 || id === 1 || id === 5) {
    const wing = id === 5 ? 1.48 : id === 0 ? 1.02 : 1.22;
    for (const s of [-1, 1])
      box(
        body,
        ink,
        0.085,
        wing - 0.78,
        0.19,
        s * 0.65,
        (wing + 0.78) / 2,
        length - 0.14,
      );
    box(
      body,
      coat,
      1.84,
      0.098,
      0.31,
      0,
      wing,
      length - 0.145,
      0.017,
    ).rotation.x = -0.18;
  }
  if (id === 2)
    for (let i = 0; i < 4; i++)
      mesh(
        body,
        new T.CylinderGeometry(0.145, 0.145, 0.18, 12),
        lens,
        i * 0.32 - 0.48,
        0.838,
        -length - 0.12,
        0.065,
      ).rotation.x = -1.57;
  if (id === 3 || id === 5)
    box(
      body,
      ink,
      0.62,
      0.13,
      0.39,
      0,
      id === 3 ? roof + 0.08 : 0.934,
      id === 3 ? -0.28 : -1.35,
      0.03,
    );
  if (id === 4)
    for (let j = 0; j < 5; j++)
      box(body, black, 1.55, 0.05, 0.065, 0, roof + 0.11, -0.52 + j * 0.38);
  for (const s of [-1, 1])
    mesh(
      body,
      new T.CylinderGeometry(0.068, 0.068, 0.26, 10),
      silver,
      0.485 * s,
      0.24,
      length,
      0.04,
    ).rotation.x = 1.57;
  const flare = mesh(
    body,
    new T.ConeGeometry(0.083, 0.48, 7),
    new T.MeshBasicMaterial({ color: "#ffb444" }),
    0.485,
    0.24,
    length + 0.3,
  );
  flare.rotation.x = Math.PI / 2;
  flare.visible = false;
  let previousGas = 0,
    pop = 0;
  const wheels: T.Group[] = [];
  for (const s of [-1, 1])
    for (const a of [-1, 1]) {
      const wheel = new T.Group();
      wheels.push(wheel);
      root.add(wheel);
      wheel.position.set(s * 0.919, 0.352, a * ax);
      for (const [rad, d, off, m] of [
        [0.358, 0.304, 0, ink],
        [0.243, 0.05, 0.154, silver],
        [0.199, 0.054, 0.159, ink],
        [0.078, 0.066, 0.181, stripe],
      ] as const)
        mesh(
          wheel,
          new T.CylinderGeometry(rad, rad, d, 18),
          m,
          s * off,
          0,
          0,
        ).rotation.z = 1.57;
      for (let j = 0; j < 5; j++)
        box(
          wheel,
          paint === 2 ? stripe : silver,
          0.032,
          0.39,
          0.042,
          s * 0.194,
          0,
          0,
        ).rotation.x = (j * Math.PI) / 5;
    }
  const steer = mesh(
    body,
    new T.TorusGeometry(0.178, 0.021, 6, 24),
    ink,
    -0.375,
    1.015,
    -0.52,
  );
  box(steer, ink, 0.34, 0.044, 0.045, 0, 0, 0);
  box(body, ink, 1.68, 0.165, 0.27, 0, 0.921, -0.84);
  const shadow = mesh(
    root,
    new T.PlaneGeometry(2.52, length * 2.32),
    new T.MeshBasicMaterial({
      transparent: true,
      opacity: 0.64,
      depthWrite: false,
      map: texture(64, 64, (c) => {
        const g = c.createRadialGradient(32, 32, 8, 32, 32, 33);
        g.addColorStop(0, "#100a1c");
        g.addColorStop(1, "#10091d00");
        c.fillStyle = g;
        c.fillRect(0, 0, 64, 64);
      }),
    }),
    0,
    0.061,
    0,
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.castShadow = false;
  if (ghost)
    root.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.material.transparent = true;
        o.material.opacity = 0.26;
        o.material.depthWrite = false;
        o.castShadow = false;
      }
    });
  const outlines = root.getObjectsByProperty("name","ink");
  let braking=false;
  function applyLights(headlights:number,night:number,graphics:string){
    lens.emissiveIntensity=.04+headlights*2.2;
    brake.emissiveIntensity=braking?1.45+.88*night:.22+.52*night;
    glow.opacity=(braking?.49+.43*night:.18*night)*(ghost?.32:1);
    for(const edge of outlines) edge.visible=graphics!=="Potato";
    shadow.visible=graphics!=="Potato";
    glow.visible=graphics!=="Potato";
  }
  function sync(c: Vehicle, cam = 0) {
    root.position.set(c.x, c.y + 0.022, c.z);
    root.rotation.set(c.suspensionPitch, -c.yaw, c.suspensionRoll, "YXZ");
    wheels.forEach((w, i) => {
      w.rotation.set(-c.wheelSpin, i % 2 === 0 ? -c.steerAngle : 0, 0, "YXZ");
      w.position.y = 0.35 + 0.014 * Math.sin(c.wheelSpin * 2 + i);
    });
    if (previousGas - c.gas > 0.5 && c.rpm > 3600) pop = 4;
    previousGas = c.gas;
    flare.visible = pop-- > 0;
    steer.rotation.z = -c.steerAngle * 2;
    canopy.visible = cap.visible = cam !== 3;
    braking=c.braking;
    brake.emissive.set(braking ? "#ff2532" : "#960005");
    reverse.emissive.set(c.gear === 0 ? "#ffffff" : "#000000");
  }
  return { root, sync, applyLights };
}
