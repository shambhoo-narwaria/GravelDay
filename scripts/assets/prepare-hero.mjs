// Run from repo root with node scripts/assets/prepare-hero.mjs [path-to-original.glb].
// Uses the Draco and meshoptimizer versions already installed with Three.js.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";

const source =
  "https://raw.githubusercontent.com/mrdoob/three.js/r180/examples/models/gltf/ferrari.glb";
const input = process.argv[2]
  ? fs.readFileSync(process.argv[2])
  : Buffer.from(await (await fetch(source)).arrayBuffer());
const expected =
  "cafe3f48da6797aa9bde75ca768bc5b57db366575fd233e90df186ae988a876e";
if (createHash("sha256").update(input).digest("hex") !== expected)
  throw Error("Unexpected source file");
const req = createRequire(path.resolve("apps/web/package.json"));
const { MeshoptSimplifier: opt } = req(
  req.resolve("meshoptimizer", {
    paths: [req.resolve("@types/three/package.json")],
  }),
);
await opt.ready;
const scratch = "test-results/hero-tools",
  dir = "apps/web/public/models/cars/";
fs.mkdirSync(scratch, { recursive: true });
fs.mkdirSync(dir, { recursive: true });
// The upstream files export CommonJS inside a package marked as ESM.
function moduleFor(kind) {
  const f = path.resolve(scratch, kind + ".cjs");
  fs.copyFileSync(
    req.resolve("three/addons/libs/draco/gltf/draco_" + kind + ".js"),
    f,
  );
  return req(f);
}
const decode = await moduleFor("decoder")();
const { encode } = await new Promise((resolve) =>
  moduleFor("encoder")({ onModuleLoaded: (encode) => resolve({ encode }) }),
);
const n = input.readUInt32LE(12),
  doc = JSON.parse(input.subarray(20, 20 + n));
doc.scenes[0].extras = { profile: "gd458" };
const payload = input.subarray(28 + n);
doc.asset.copyright =
  "Ferrari 458 Italia by vicent091036, via Three.js. CC BY 4.0";
doc.asset.extras = {
  creator: "vicent091036",
  source,
  license: "https://creativecommons.org/licenses/by/4.0/",
  series: "gd458",
};
function write(filename, body) {
  let header = Buffer.from(JSON.stringify(doc));
  header = Buffer.concat([
    header,
    Buffer.alloc((4 - (header.length % 4)) % 4, 32),
  ]);
  const word = (...values) => Buffer.from(new Uint32Array(values).buffer);
  const output = Buffer.concat([
    word(
      0x46546c67,
      2,
      28 + header.length + body.length,
      header.length,
      0x4e4f534a,
    ),
    header,
    word(body.length, 0x004e4942),
    body,
  ]);
  fs.writeFileSync(dir + filename, output);
  console.log(
    filename,
    output.length,
    "bytes",
    doc.meshes.reduce(
      (n, m) => n + doc.accessors[m.primitives[0].indices].count / 3,
      0,
    ),
    "triangles",
  );
}
write("hero-car.glb", payload);

function unpack(input, attrs) {
  const d = new decode.Decoder(),
    buffer = new decode.DecoderBuffer(),
    mesh = new decode.Mesh();
  buffer.Init(new Int8Array(input), input.length);
  const status = d.DecodeBufferToMesh(buffer, mesh);
  if (!status.ok()) throw Error(status.error_msg());
  const indices = new Uint32Array(mesh.num_faces() * 3),
    tri = new decode.DracoInt32Array();
  for (let i = 0; i < mesh.num_faces(); i++) {
    d.GetFaceFromMesh(mesh, i, tri);
    for (let k = 0; k < 3; k++) indices[i * 3 + k] = tri.GetValue(k);
  }
  const read = (name) => {
    const attr = d.GetAttributeByUniqueId(mesh, attrs[name]),
      tmp = new decode.DracoFloat32Array();
    d.GetAttributeFloatForAllPoints(mesh, attr, tmp);
    const arr = new Float32Array(tmp.size());
    for (let i = 0; i < arr.length; i++) arr[i] = tmp.GetValue(i);
    decode.destroy(tmp);
    return arr;
  };
  const value = {
    indices,
    position: read("POSITION"),
    normal: read("NORMAL"),
    uv: read("TEXCOORD_0"),
  };
  for (const o of [tri, mesh, buffer, d]) decode.destroy(o);
  return value;
}
function compact(data, map, size, count) {
  const result = new Float32Array(count * size);
  for (let i = 0; i < map.length; i++)
    if (map[i] < count)
      for (let j = 0; j < size; j++)
        result[map[i] * size + j] = data[i * size + j];
  return result;
}
// Original CAD exports split nearly every edge at material/normal seams.
// Weld only for the collapse pass. Restore the nearest authored corner normal
// on each surviving face, keeping hard edges and the original UVs.
function simplifyParts(indices, pos, normal, scale) {
  const welded = new Uint32Array(indices.length),
    lookup = new Map(),
    twins = new Map();
  indices.forEach((id, i) => {
    const key = pos[id * 3] + "," + pos[id * 3 + 1] + "," + pos[id * 3 + 2];
    if (!lookup.has(key)) lookup.set(key, id);
    const v = lookup.get(key);
    welded[i] = v;
    if (id !== v) {
      if (!twins.has(v)) twins.set(v, new Set([v]));
      twins.get(v).add(id);
    }
  });
  // The source includes reversed copies for thin panels. Keep one triangle
  // and shade the back using glTF's doubleSided flag on the compact asset.
  let end = 0;
  const faces = new Set();
  for (let i = 0; i < welded.length; i += 3) {
    const a = welded[i],
      b = welded[i + 1],
      c = welded[i + 2];
    const key = [a, b, c].sort((a, b) => a - b).join(",");
    if (a === b || b === c || a === c || faces.has(key)) continue;
    faces.add(key);
    welded[end++] = a;
    welded[end++] = b;
    welded[end++] = c;
  }
  // Restore a consistent winding over every connected surface. Keeping
  // arbitrarily oriented faces prevents the simplifier from collapsing edges.
  const edges = new Map(),
    adj = new Map();
  for (let i = 0; i < end; i += 3) {
    adj.set(i, []);
    for (let j = 0; j < 3; j++) {
      const x = welded[i + j],
        y = welded[i + ((j + 1) % 3)],
        key = Math.min(x, y) * pos.length + Math.max(x, y),
        prev = edges.get(key);
      if (prev) {
        const mirror = prev.x === x;
        adj.get(i).push([prev.i, mirror]);
        adj.get(prev.i).push([i, mirror]);
      } else edges.set(key, { x, i });
    }
  }
  const seen = new Set();
  for (let i = 0; i < end; i += 3) {
    if (seen.has(i)) continue;
    const stack = [[i, false]];
    seen.add(i);
    while (stack.length) {
      const [j, flip] = stack.pop();
      if (flip) {
        const a = welded[j];
        welded[j] = welded[j + 1];
        welded[j + 1] = a;
      }
      for (const [k, same] of adj.get(j)) {
        if (seen.has(k)) continue;
        stack.push([k, flip !== same]);
        seen.add(k);
      }
    }
  }
  const unique = welded.slice(0, end);
  const [remap, used] = opt.compactMesh(unique),
    reverse = new Uint32Array(used);
  remap.forEach((v, i) => {
    if (v < used) reverse[v] = i;
  });
  const [out] = opt.simplify(
    unique,
    compact(pos, remap, 3, used),
    3,
    Math.min(end, 3 * Math.ceil((indices.length * scale) / 3)),
    0.018,
  );
  for (let i = 0; i < out.length; i++) out[i] = reverse[out[i]];
  for (let i = 0; i < out.length; i += 3) {
    const a = out[i] * 3,
      b = out[i + 1] * 3,
      c = out[i + 2] * 3;
    const x = pos[b] - pos[a],
      y = pos[b + 1] - pos[a + 1],
      z = pos[b + 2] - pos[a + 2];
    const u = pos[c] - pos[a],
      v = pos[c + 1] - pos[a + 1],
      w = pos[c + 2] - pos[a + 2];
    const nx = y * w - z * v,
      ny = z * u - x * w,
      nz = x * v - y * u;
    for (let j = i; j < i + 3; j++) {
      const options = twins.get(out[j]);
      if (!options) continue;
      let best = -Infinity;
      for (const k of options) {
        const score =
          nx * normal[k * 3] + ny * normal[k * 3 + 1] + nz * normal[k * 3 + 2];
        if (score > best) {
          best = score;
          out[j] = k;
        }
      }
    }
  }
  return out;
}
function pack(part, scale) {
  const { position, indices, normal, uv } = part;
  const reduced = simplifyParts(indices, position, normal, scale);
  const [map, count] = opt.compactMesh(reduced);
  const builder = new encode.MeshBuilder(),
    mesh = new encode.Mesh(),
    e = new encode.Encoder(),
    dst = new encode.DracoInt8Array();
  builder.AddFacesToMesh(mesh, reduced.length / 3, reduced);
  const xyz = compact(position, map, 3, count);
  const attributes = {
    POSITION: builder.AddFloatAttributeToMesh(
      mesh,
      encode.POSITION,
      count,
      3,
      xyz,
    ),
    NORMAL: builder.AddFloatAttributeToMesh(
      mesh,
      encode.NORMAL,
      count,
      3,
      compact(normal, map, 3, count),
    ),
    TEXCOORD_0: builder.AddFloatAttributeToMesh(
      mesh,
      encode.TEX_COORD,
      count,
      2,
      compact(uv, map, 2, count),
    ),
  };
  e.SetSpeedOptions(5, 6);
  e.SetAttributeQuantization(encode.POSITION, 13);
  e.SetAttributeQuantization(encode.NORMAL, 9);
  e.SetAttributeQuantization(encode.TEX_COORD, 11);
  const len = e.EncodeMeshToDracoBuffer(mesh, dst);
  if (len < 1) throw Error("Empty geometry");
  const bytes = Buffer.alloc(len);
  for (let i = 0; i < len; i++) bytes[i] = dst.GetValue(i);
  for (const o of [dst, e, mesh, builder]) encode.destroy(o);
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  xyz.forEach((v, i) => {
    const k = i % 3;
    min[k] = Math.min(min[k], v);
    max[k] = Math.max(max[k], v);
  });
  return { bytes, attributes, count, indices: reduced.length, min, max };
}
const out = [];
let offset = 0;
for (const m of doc.meshes) {
  const p = m.primitives[0],
    ext = p.extensions.KHR_draco_mesh_compression,
    v = doc.bufferViews[ext.bufferView];
  const node = doc.nodes.find((node) => node.mesh === doc.meshes.indexOf(m));
  const part = unpack(
    payload.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength),
    ext.attributes,
  );
  const scale = /^body$|^glass$/.test(node.name)
    ? 0.32
    : /tire/.test(node.name)
      ? 0.72
      : /rim|wheel/.test(node.name)
        ? 0.24
        : 0.14;
  const result = pack(part, scale);
  const check = unpack(result.bytes, result.attributes);
  if (check.indices.length < result.indices * 0.94 || !check.indices.length)
    throw Error("Triangle count changed in " + m.name);
  for (const id of Object.values(p.attributes))
    doc.accessors[id].count = check.position.length / 3;
  const pos = doc.accessors[p.attributes.POSITION];
  pos.min = result.min;
  pos.max = result.max;
  doc.accessors[p.indices].count = check.indices.length;
  ext.attributes = result.attributes;
  v.byteOffset = offset;
  v.byteLength = result.bytes.length;
  const pad = Buffer.alloc((4 - (v.byteLength % 4)) % 4);
  out.push(result.bytes, pad);
  offset += v.byteLength + pad.length;
}
for (const m of doc.materials) m.doubleSided = true;
doc.asset.extras.changes =
  "Meshoptimizer simplification and Draco recompression for mobile";
doc.buffers[0].byteLength = offset;
write("hero-car-mobile.glb", Buffer.concat(out));
