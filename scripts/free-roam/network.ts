import type {
  Line,
  Road,
  Network,
} from "../../apps/web/src/engine/freeRoam/mapData";

// Route only on the largest mutually reachable street network. Keep islands
// for cartography, even if e.g. a gated driveway has no usable entrance.
function mainComponent(next: number[][], back: number[][]) {
  const seen = new Uint8Array(next.length),
    finish: number[] = [];
  for (let start = 0; start < next.length; start++) {
    if (seen[start]) continue;
    const stack = [start];
    while (stack.length) {
      const v = stack.pop()!;
      if (v < 0) {
        finish.push(~v);
        continue;
      }
      if (seen[v]) continue;
      seen[v] = 1;
      stack.push(~v, ...next[v]);
    }
  }
  seen.fill(0);
  let largest: number[] = [];
  for (const start of finish.reverse()) {
    if (seen[start]) continue;
    const stack = [start],
      members: number[] = [];
    while (stack.length) {
      const v = stack.pop()!;
      if (seen[v]) continue;
      seen[v] = 1;
      members.push(v);
      stack.push(...back[v]);
    }
    if (members.length > largest.length) largest = members;
  }
  const connected = new Set(largest);
  return next.map((_, i) => i).filter((i) => !connected.has(i));
}

export function bakeNetwork(roads: Road[], parks: Line[]): Network {
  const elevations:Record<number,number>={};
  const coords: number[] = [],
    ids = new Map<string, number>(),
    names = new Map<string, number>();
  const next: number[][] = [],
    back: number[][] = [];
  function connect(a: number, b: number) {
    next[a].push(b);
    back[b].push(a);
  }
  // Preserve way vertices before tile clipping. Geometric crossings with
  // no shared vertex (e.g. a flyover) must not become turn opportunities.
  const ways = roads.map(({ p, oneway, name, widthM, heights }) => {
    if (!names.has(name)) names.set(name, names.size);
    const way = [widthM, names.get(name)!, oneway];
    for (let i = 0; i < p.length; i += 2) {
      const x = Math.round(10 * p[i]),
        z = Math.round(10 * p[i + 1]),
        key = x + "," + z;
      let id = ids.get(key);
      if (id === undefined) {
        id = ids.size;
        ids.set(key, id);
        coords.push(x, z);
        next.push([]);
        back.push([]);
      }
      if(heights?.[i/2])elevations[id]=heights[i/2];
      if (way.length > 3) {
        const prev = way.at(-1)!;
        if (id === prev) continue;
        if (oneway >= 0) connect(prev, id);
        if (oneway <= 0) connect(id, prev);
      }
      way.push(id);
    }
    return way;
  });
  return {
    coords,elevations,
    ways,
    names: [...names.keys()],
    islands: mainComponent(next, back),
    parks,
  };
}
