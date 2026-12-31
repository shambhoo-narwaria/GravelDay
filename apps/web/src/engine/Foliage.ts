import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { texture, type Graphics } from "./Renderer";
import { surface } from "./textures/pbrTextures";

let foliage: T.Texture | undefined;
function sprigs() {
  return (foliage ??= texture(512, 512, (c) => {
    let seed = 15869;
    const rng = () =>
      (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    function twig(
      x: number,
      y: number,
      angle: number,
      len: number,
      depth: number,
    ) {
      const ex = x + Math.cos(angle) * len,
        ey = y + Math.sin(angle) * len;
      c.strokeStyle = "#726d59";
      c.lineWidth = depth + 1;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(ex, ey);
      c.stroke();
      if (depth) {
        for (let i = -1; i <= 1; i++)
          twig(
            ex,
            ey,
            angle + i * 0.68 + (rng() - 0.5) * 0.6,
            len * (0.52 + rng() * 0.28),
            depth - 1,
          );
      } else {
        for (let i = 0; i < 15; i++) {
          const a = rng() * 6.28,
            d = rng() * 32;
          const light = 49 + rng() * 46;
          c.fillStyle = "hsl(68,24%," + light + "%)";
          c.beginPath();
          c.ellipse(
            ex + d * Math.cos(a),
            ey + d * Math.sin(a),
            8 + rng() * 11,
            3 + rng() * 6,
            a,
            0,
            6.29,
          );
          c.fill();
        }
      }
    }
    for (let i = 0; i < 10; i++)
      twig(256, 256, (i * Math.PI) / 5, 68 + 10 * rng(), 3);
  }));
}

export function crownGeometry(radius = 0.5, dense = true) {
  const parts: T.BufferGeometry[] = [];
  for (let j = 0; j < (dense ? 9 : 4); j++) {
    const a = j * 2.4,
      ring = j < 3 ? 0.03 : 0.44;
    const card = new T.PlaneGeometry(1.72 * radius, 1.63 * radius, 2, 2)
      .rotateX(((j % 3) - 1) * 0.86)
      .rotateY(a)
      .translate(
        Math.sin(a) * ring * radius,
        (0.26 - (j % 3) * 0.26) * radius,
        Math.cos(a) * ring * radius,
      );
    const p = card.attributes.position,
      n = card.attributes.normal;
    const color = [];
    for (let k = 0; k < p.count; k++) {
      const v = new T.Vector3().fromBufferAttribute(p, k);
      const light = 0.72 + (0.14 * v.y) / radius + (0.16 * v.length()) / radius;
      color.push(light, light, light);
      v.y += radius * 0.23;
      v.normalize();
      n.setXYZ(k, v.x, v.y, v.z);
    }
    card.setAttribute("color", new T.Float32BufferAttribute(color, 3));
    parts.push(card);
  }
  const geo = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return geo;
}

export function trunkGeometry() {
  const pieces = [new T.CylinderGeometry(0.39, 0.58, 1, 7).translate(0, 0, 0)];
  for (let j = 0; j < 4; j++) {
    const a = j * 2.4;
    const b = new T.CylinderGeometry(0.094, 0.32, 1, 5).translate(0, 0.5, 0);
    const p = b.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const y = p.getY(k),
        reach = y * (2.7 + (j % 2));
      p.setXYZ(
        k,
        p.getX(k) + reach * Math.cos(a),
        0.1 + y * (0.46 + j * 0.065),
        p.getZ(k) + reach * Math.sin(a),
      );
    }
    b.computeVertexNormals();
    pieces.push(b);
  }
  const geo = mergeGeometries(pieces);
  pieces.forEach((p) => p.dispose());
  return geo;
}

const breeze = { value: 0 },
  warmth = { value: 0 };
export const branches = new T.MeshStandardMaterial({ color: 0xd0b399 });
export function grow(g: Graphics, time: number, lamps: number) {
  surface(branches, "bark", g);
  breeze.value = g === "Ultra" ? time : 0;
  warmth.value = lamps;
}
export function crownMaterial() {
  const m = new T.MeshLambertMaterial({
    map: sprigs(),
    vertexColors: true,
    side: T.DoubleSide,
    alphaTest: 0.4,
  });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { breeze, warmth });
    s.vertexShader =
      "uniform float breeze;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        `
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        float phase=instanceMatrix[3].x*.53+instanceMatrix[3].z*.28;
        transformed.x+=.009*sin(breeze*1.25+phase+position.y)*(.75+position.y);
      #endif
    `,
      );
    s.fragmentShader =
      "uniform float warmth;\n" +
      s.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        `
      #include <emissivemap_fragment>
      totalEmissiveRadiance+=diffuseColor.rgb*warmth*vec3(.33,.13,.027)*(.5-.5*normal.y);
    `,
      );
  };
  return m;
}
