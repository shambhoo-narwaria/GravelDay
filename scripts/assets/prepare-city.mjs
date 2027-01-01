// Run from repo root with node scripts/assets/prepare-city.mjs.
// Uses the Draco and meshoptimizer versions already installed with Three.js.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const req = createRequire(path.resolve("apps/web/package.json"));
const { MeshoptSimplifier: opt } = req(
  req.resolve("meshoptimizer", {
    paths: [req.resolve("@types/three/package.json")],
  }),
);
await opt.ready;
opt.useExperimentalFeatures = true;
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
    joints: attrs.JOINTS_0 != null ? read("JOINTS_0") : null,
    weights: attrs.WEIGHTS_0 != null ? read("WEIGHTS_0") : null,
  };
  for (const o of [tri, mesh, buffer, d]) decode.destroy(o);
  return value;
}

function model(file) {
  const input = fs.readFileSync(file),
    n = input.readUInt32LE(12),
    doc = JSON.parse(input.subarray(20, 20 + n)),
    payload = input.subarray(28 + n);
  const view = (i) => {
    const v = doc.bufferViews[i];
    return payload.subarray(v.byteOffset, v.byteOffset + v.byteLength);
  };
  const mesh = (p) => {
    const dr = p.extensions.KHR_draco_mesh_compression;
    return unpack(view(dr.bufferView), dr.attributes);
  };
  return { doc, mesh, view };
}
const characters = "apps/web/public/models/characters/";
for (const role of ["boy", "girl"]) {
  const { doc, mesh, view } = model(characters + role + ".glb");
  const prim = doc.meshes[0].primitives[0],
    data = mesh(prim);
  const unique = new Map(),
    remap = new Uint32Array(data.position.length / 3);
  for (let i = 0; i < remap.length; i++) {
    const key = [
      data.position[i * 3],
      data.position[i * 3 + 1],
      data.position[i * 3 + 2],
    ].join();
    if (!unique.has(key)) unique.set(key, i);
    remap[i] = unique.get(key);
  }
  const faces = data.indices.map((i) => remap[i]);
  const [map, count] = opt.compactMesh(faces);
  const pos = new Float32Array(count * 3),
    reverse = new Uint32Array(count);
  map.forEach((v, i) => {
    if (v < count) {
      reverse[v] = i;
      pos.set(data.position.subarray(i * 3, i * 3 + 3), v * 3);
    }
  });
  const [indices, error] = opt.simplify(faces, pos, 3, 6000 * 3, 0.06, [
    "Prune",
  ]);
  console.log(role, count, indices.length / 3, error);

  // Keep skinning and a representative texel for every welded vertex. Sample
  // that texel in the vertex shader so a collapsed UV seam cannot smear.
  const ids = [],
    used = new Map();
  const faces16 = Uint16Array.from(indices, (i) => {
    if (!used.has(i)) {
      used.set(i, ids.length);
      ids.push(reverse[i]);
    }
    return used.get(i);
  });
  if (ids.length > 65535 || indices.length > 21000)
    throw Error("Crowd budget exceeded");
  const ibm = Buffer.from(
    view(doc.accessors[doc.skins[0].inverseBindMatrices].bufferView),
  );
  const chunks = [];
  let offset = 0;
  doc.bufferViews = [];
  doc.accessors = [];
  function attr(arr, type, componentType, normalized = false) {
    const pad = (4 - (offset % 4)) % 4;
    chunks.push(Buffer.alloc(pad));
    offset += pad;
    const bytes = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
    chunks.push(bytes);
    const id =
      doc.bufferViews.push({
        buffer: 0,
        byteOffset: offset,
        byteLength: bytes.length,
      }) - 1;
    offset += bytes.length;
    return (
      doc.accessors.push({
        bufferView: id,
        componentType,
        type,
        count:
          arr.length / { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type],
        normalized,
      }) - 1
    );
  }
  const pick = (data, n, scale = 1) =>
    ids.flatMap((i) =>
      Array.from(data.subarray(i * n, i * n + n), (x) => x * scale),
    );
  prim.indices = attr(faces16, "SCALAR", 5123);
  const xyz = new Float32Array(pick(data.position, 3));
  const weight = pick(data.weights, 4);
  for (let i = 0; i < weight.length; i += 4) {
    const total =
      weight[i] + weight[i + 1] + weight[i + 2] + weight[i + 3] || 1;
    for (let k = 0; k < 4; k++)
      weight[i + k] = Math.round((weight[i + k] * 65535) / total);
  }
  prim.attributes = {
    POSITION: attr(xyz, "VEC3", 5126),
    NORMAL: attr(
      new Int8Array(pick(data.normal, 3, 127).map(Math.round)),
      "VEC3",
      5120,
      true,
    ),
    TEXCOORD_0: attr(new Float32Array(pick(data.uv, 2)), "VEC2", 5126),
    JOINTS_0: attr(new Uint8Array(pick(data.joints, 4)), "VEC4", 5121),
    WEIGHTS_0: attr(new Uint16Array(weight), "VEC4", 5123, true),
  };
  for (const name of ["min", "max"])
    doc.accessors[1][name] = [0, 1, 2].map((k) =>
      Math[name](...xyz.filter((_, i) => i % 3 === k)),
    );
  doc.skins[0].inverseBindMatrices = attr(
    new Float32Array(Uint8Array.from(ibm).buffer),
    "MAT4",
    5126,
  );
  delete prim.extensions;
  delete prim.material;
  for (const k of [
    "textures",
    "samplers",
    "materials",
    "images",
    "extensions",
    "extensionsRequired",
    "extensionsUsed",
  ])
    delete doc[k];
  doc.buffers = [{ byteLength: offset }];
  const json = Buffer.from(JSON.stringify(doc)),
    head = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)]);
  const words = (...v) => Buffer.from(new Uint32Array(v).buffer);
  fs.writeFileSync(
    characters + "city-" + role + ".glb",
    Buffer.concat([
      words(0x46546c67, 2, 28 + head.length + offset, head.length, 0x4e4f534a),
      head,
      words(offset, 0x004e4942),
      ...chunks,
    ]),
  );
}
// The Berlinetta stores local coordinates as longitudinal, lateral, vertical.
// Weld only for connectivity. The original vertex data remains untouched.
for (const suffix of ["", "-mobile"]) {
  const { doc, mesh } = model(dir + "hero-car" + suffix + ".glb"),
    groups = {};
  for (const node of doc.nodes.filter((n) =>
    [
      "body",
      "trim",
      "leather",
      "metal",
      "chrome",
      "interior_light",
      "interior_dark",
      "carbon_fibre_trim",
    ].includes(n.name),
  )) {
    const { indices: I, position: P } = mesh(
      doc.meshes[node.mesh].primitives[0],
    );
    const parts = new Map(),
      weld = new Map(),
      parents = Array.from({ length: P.length / 3 }, (_, i) => i);
    function root(i) {
      while (i != parents[i]) i = parents[i];
      return i;
    }
    for (let i = 0; i < parents.length; i++) {
      let k = P.slice(i * 3, i * 3 + 3).join();
      if (weld.has(k)) parents[i] = weld.get(k);
      else weld.set(k, i);
    }
    for (let i = 0; i < I.length; i += 3) {
      parents[root(I[i + 1])] = root(I[i]);
      parents[root(I[i + 2])] = root(I[i]);
    }
    for (const i of I) {
      let j = root(i);
      if (!parts.has(j))
        parts.set(j, { n: 0, l: [99, 99, 99], h: [-99, -99, -99] });
      const a = parts.get(j);
      a.n++;
      for (let k = 0; k < 3; k++) {
        const x = P[3 * i + k] * 1;
        a.l[k] = Math.min(a.l[k], x);
        a.h[k] = Math.max(a.h[k], x);
      }
    }

    const runs = [];
    let last = 0;
    for (let i = 0; i < I.length; i += 3) {
      const a = parts.get(root(I[i])),
        l = a.l.map((v, k) => v + node.translation[k]),
        h = a.h.map((v, k) => v + node.translation[k]);
      const side = l[1] > 0.62 ? 1 : h[1] < -0.62 ? -1 : 0;
      const door = side && l[0] > -0.76 && h[0] < 0.59 && h[2] > -0.36;
      if (!door) {
        last = 0;
        continue;
      }
      if (last === side) runs[runs.length - 1] += 3;
      else runs.push(side, i, 3);
      last = side;
    }
    if (runs.length) groups[node.name] = [I.length, ...runs];
  }
  if (!groups.body?.includes(-1) || !groups.body.includes(1))
    throw Error("Missing door");
  fs.writeFileSync(dir + "doors" + suffix + ".json", JSON.stringify(groups));
  console.log(suffix, Object.keys(groups), JSON.stringify(groups).length);
}
