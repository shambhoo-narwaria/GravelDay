import { HOME, PORCH } from "../engine/freeRoam/SharedHome";
import { bays } from "../engine/freeRoam/CityLife";
import { CAFE_NARWARIA_SPOT } from "../engine/freeRoam/OnFootController";
import { nightlife } from "../engine/freeRoam/nightlife";
import type { FreeRoam } from "../engine/freeRoam/FreeRoam";
import {
  dist,
  type Atlas,
  type XY,
  type Label,
} from "../engine/freeRoam/mapData";
import { metersText, type Route } from "../engine/freeRoam/Navigation";

export type View = XY & { zoom: number };
export type Plan = { from: Label; to?: Label; route?: Route };
export type MapHit = {
  x: number;
  z: number;
  w: number;
  h: number;
  place: Label;
};
type MapOptions = {
  hits: MapHit[];
  atlas: Atlas;
  session?: FreeRoam;
  radar: boolean;
  view: View;
  plan?: Plan;
  found?: Set<string>;
};

export function paintMap(
  el: HTMLCanvasElement,
  { atlas, session, radar, view, plan, found, hits }: MapOptions,
) {
  hits.length = 0;
  const w = el.clientWidth,
    h = el.clientHeight,
    dpr = Math.min(devicePixelRatio, 1.75);
  if (w < 5 || h < 5) return 1;
  if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) {
    el.width = Math.round(w * dpr);
    el.height = Math.round(h * dpr);
  }
  const c = el.getContext("2d")!;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const b = atlas.manifest.boundsM,
    car = session?.car,
    onFoot = session?.onFoot?.active ? session.onFoot : undefined;
  // Lead the radar along the car's heading and zoom out with speed.
  const span =
    radar && onFoot
      ? 122
      : radar && car
        ? 218 + Math.min(245, Math.abs(car.speedMs) * 5.5)
        : 365;
  const v =
    radar && onFoot
      ? { x: onFoot.boy.x, z: onFoot.boy.z }
      : radar && car
        ? {
            x: car.x + Math.sin(car.yaw) * span * 0.13,
            z: car.z - Math.cos(car.yaw) * span * 0.13,
          }
        : view;
  const a = radar ? w / span : fitScale(el, atlas) * view.zoom;
  const { streets, overview } = atlas;
  const route = plan ? plan.route : session?.route;
  const progress = radar ? (session?.progress ?? 0) : 0;
  const start = plan?.from,
    destination = plan ? plan.to : session?.gps;
  const rx = w / (2 * a),
    rz = h / (2 * a);
  const project = (p: XY) => ({
    x: (p.x - v.x) * a + w / 2,
    z: (p.z - v.z) * a + h / 2,
  });
  c.fillStyle = "#101d2b";
  c.fillRect(0, 0, w, h);
  c.save();
  c.translate(w / 2, h / 2);
  if (radar && onFoot) c.rotate(-onFoot.camYaw);
  else if (radar && car) c.rotate(-car.yaw);
  c.scale(a, a);
  c.translate(-v.x, -v.z);
  c.lineJoin = "round";
  c.lineCap = "round";
  c.fillStyle = "#1b2d3c";
  c.fillRect(b.minX, b.minZ, b.maxX - b.minX, b.maxZ - b.minZ);
  const stroke = (col: string, width: number) => {
    c.lineWidth = width / a;
    c.strokeStyle = col;
    c.stroke();
  };
  if (!radar) {
    const grid = 10 ** Math.floor(Math.log10(380 / a));
    c.beginPath();
    for (
      let x = Math.floor((v.x - rx) / grid) * grid;
      x < v.x + rx;
      x += grid
    ) {
      c.moveTo(x, v.z - rz);
      c.lineTo(x, v.z + rz);
    }
    for (
      let z = Math.floor((v.z - rz) / grid) * grid;
      z < v.z + rz;
      z += grid
    ) {
      c.moveTo(v.x - rx, z);
      c.lineTo(v.x + rx, z);
    }
    stroke("#a3baff12", 1);
    c.beginPath();
    c.rect(b.minX, b.minZ, b.maxX - b.minX, b.maxZ - b.minZ);
    stroke("#5b7688", 1.3);
  }
  function line(p: number[]) {
    c.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  }
  function land(rings: number[][], fill: string) {
    c.fillStyle = fill;
    for (const p of rings) {
      if (!p.length) continue;
      c.beginPath();
      line(p);
      c.fill();
    }
  }
  if (!radar) {
    land(streets?.data.parks ?? [], "#215346");
    land(overview.lakes, "#12648c");
  }
  if (session && (radar || a > 0.47)) {
    for (const { data } of session.streamer.loaded.values()) {
      land(data.parks, "#235849");
      land(data.water, "#156991");
      if (a > 0.18) {
        c.fillStyle = "#34475a";
        c.beginPath();
        for (const { p } of data.buildings)
          if (
            Math.abs(p[0] - v.x) < rx * 1.6 + 90 &&
            Math.abs(p[1] - v.z) < rz * 1.6 + 90
          )
            line(p);
        c.fill();
      }
    }
  }
  const names: (XY & { text: string; rotation: number })[] = [];
  if (streets) {
    const ids = streets.near(
      v,
      Math.min(rx * (radar ? 1.5 : 1), b.maxX - b.minX),
      Math.min(rz * (radar ? 1.5 : 1), b.maxZ - b.minZ),
    );
    const classes: number[][] = [[], [], []];
    for (const id of ids) {
      const m = streets.data.ways[id][0];
      classes[m >= 11 ? 2 : m >= 8 ? 1 : 0].push(id);
    }
    for (let k = 0; k < 3; k++) {
      c.beginPath();
      for (const id of classes[k]) {
        const way = streets.data.ways[id];
        let x = streets.x(way[3]),
          z = streets.z(way[3]);
        c.moveTo(x, z);
        const text = streets.data.names[way[1]];
        for (let j = 4; j < way.length; j++) {
          const nx = streets.x(way[j]),
            nz = streets.z(way[j]);
          c.lineTo(nx, nz);
          if (
            !radar &&
            a > 0.29 &&
            text &&
            Math.hypot(nx - x, nz - z) * a > 60
          ) {
            names.push({
              text,
              x: (x + nx) / 2,
              z: (z + nz) / 2,
              rotation: Math.atan((nz - z) / (nx - x)),
            });
          }
          x = nx;
          z = nz;
        }
      }
      const width = Math.max([0.92, 1.35, 2.1][k], [5.2, 8, 12][k] * a);
      if (a > 0.14 || k === 2) stroke("#11202e", width + 1.6);
      stroke(["#516982", "#7992aa", "#abbdd0"][k], width);
    }
  } else {
    c.beginPath();
    for (const road of overview.roads) line(road);
    stroke("#acb6c0", 1.7);
    if (session) {
      c.beginPath();
      for (const { data } of session.streamer.loaded.values())
        for (const road of data.roads) line(road.p);
      stroke("#778fa4", 2);
    }
  }
  if (route) {
    c.beginPath();
    let begun = false;
    for (let j = 1; j < route.points.length; j++) {
      const p = route.points[j - 1],
        q = route.points[j];
      if (q.meters < progress) continue;
      if (radar && p.meters > progress + 480) break;
      if (!begun) {
        const t = Math.max(0, (progress - p.meters) / (q.meters - p.meters));
        c.moveTo(p.x + (q.x - p.x) * t, p.z + (q.z - p.z) * t);
        begun = true;
      }
      c.lineTo(q.x, q.z);
    }
    stroke("#071627", radar ? 8 : 10);
    stroke("#008dd1", radar ? 5 : 7);
    stroke("#57ffe0", radar ? 2.6 : 3.4);
    c.beginPath();
    const every = (radar ? 37 : 59) / a;
    let next = progress + every * 0.65;
    for (let i = 1; i < route.points.length; i++) {
      const p = route.points[i - 1],
        q = route.points[i];
      if (radar && p.meters > progress + 480) break;
      while (next < q.meters) {
        const t = (next - p.meters) / (q.meters - p.meters);
        c.save();
        c.translate(p.x + (q.x - p.x) * t, p.z + (q.z - p.z) * t);
        c.rotate(p.yaw);
        c.scale(1 / a, 1 / a);
        c.moveTo(-3.4, 2.8);
        c.lineTo(0, -2);
        c.lineTo(3.4, 2.8);
        c.restore();
        next += every;
      }
    }
    stroke("#00364b", 2.1);
    // Mark upcoming junctions without covering the route or its end pins.
    let lastTurn = -Infinity;
    let index = 1;
    for (const turn of route.turns) {
      if (
        turn.meters <= progress + 3 ||
        (turn.meters - progress) * a < 17 ||
        (route.length - turn.meters) * a < 17 ||
        (turn.meters - lastTurn) * a < 29
      )
        continue;
      while (
        index < route.points.length - 1 &&
        route.points[index].meters < turn.meters
      )
        index++;
      const p = route.points[index];
      if (!p) break;
      c.beginPath();
      c.arc(p.x, p.z, (radar ? 3.1 : 4.6) / a, 0, Math.PI * 2);
      c.fillStyle = "#edfffc";
      c.fill();
      stroke("#057080", 1.6);
      lastTurn = turn.meters;
      if (radar) break;
    }
  }
  const dot = (p: XY, r: number, fill: string) => {
    c.beginPath();
    c.arc(p.x, p.z, r / a, 0, 2 * Math.PI);
    c.fillStyle = fill;
    c.fill();
    stroke("#10192b", 1.7);
  };
  if (session && !session.story) {
    dot(PORCH, 7, "#ffc664");
    c.fillStyle = "#27190e";
    c.beginPath();
    c.moveTo(PORCH.x - 4 / a, PORCH.z);
    c.lineTo(PORCH.x, PORCH.z - 4 / a);
    c.lineTo(PORCH.x + 4 / a, PORCH.z);
    c.fill();
    c.fillRect(PORCH.x - 2.6 / a, PORCH.z, 5.2 / a, 3 / a);
  }
  if (radar && session?.story) {
    for (const actor of session.story.ai.actors) {
      if (actor.role === "pace") continue;
      if (actor.role === "boss") {
        c.beginPath();
        c.arc(
          actor.x,
          actor.z,
          session.story.m.objectiveConfig.proximityMeters!,
          0,
          2 * Math.PI,
        );
        c.fillStyle = "#ffbc3626";
        c.fill();
        stroke("#ffbc36", 1.2);
      }
      dot(actor, 4.8, actor.role === "tail" ? "#bce9ff" : "#ff4d55");
    }
  } else {
    for (const hub of atlas.manifest.heroes) {
      if (start?.name === hub.name || destination?.name === hub.name) continue;
      dot(
        hub,
        radar ? 3.7 : 5.3,
        (found ?? session?.found)?.has(hub.id) ? "#ffcf53" : "#ff6496",
      );
    }
    if (radar || a > 0.32)
      for (const club of nightlife) {
        if (start?.name === club.name || destination?.name === club.name)
          continue;
        const [x1, z1, x2, z2] = club.edge;
        const door = { x: (x1 + x2) / 2, z: (z1 + z2) / 2 };
        dot(door, radar ? 3.5 : 5.7, "#b682ff");
        if (!radar) hits.push({ ...project(door), w: 9, h: 9, place: club });
      }
    // Distinct Emerald-Green Safehouse pin for "Our Home" — visible immediately on both
    // initial map open, in-game full map, and live radar minimap!
    dot(HOME, radar ? 7.4 : 10.5, "#b8ffde");
    dot(HOME, radar ? 6.2 : 8.8, "#18d67e");
    c.save();
    c.translate(HOME.x, HOME.z);
    if (radar) c.rotate(onFoot?.camYaw ?? car?.yaw ?? 0);
    c.scale(1 / a, 1 / a);
    c.fillStyle = "#06291a";
    c.strokeStyle = "#06291a";
    c.lineWidth = 1.6;
    c.lineJoin = "round";
    // Crisp vector house icon (pitched roof + walls + doorway)
    c.beginPath();
    c.moveTo(-4.8, -0.4);
    c.lineTo(0, -4.8);
    c.lineTo(4.8, -0.4);
    c.closePath();
    c.fill();
    c.fillRect(-3.4, -0.5, 6.8, 4.7);
    c.fillStyle = "#b8ffde";
    c.fillRect(-1.1, 1.1, 2.2, 3.1);
    c.restore();
    if (!radar) hits.push({ ...project(HOME), w: 12, h: 12, place: HOME });
  }
  if (radar && destination) dot(route?.end ?? destination, 6, "#ffbc36");
  if (session?.life) {
    if (session.personal) dot(session.personal, 5, "#58faff");
    for (const ab of session.abandonedSpots) dot(ab, 4, "#ffd580");
    for (const cop of session.traffic?.flow.special ?? [])
      if (cop.role === "patrol")
        dot(
          cop,
          5,
          Math.floor(performance.now() / 230) % 2 ? "#ff3656" : "#458aff",
        );
    for (const b of [...bays, CAFE_NARWARIA_SPOT]) {
      const coffee = b === CAFE_NARWARIA_SPOT;
      dot(b, 8, coffee ? "#ffbf50" : "#49febb");
      c.save();
      c.translate(b.x, b.z);
      if (radar) c.rotate(onFoot?.camYaw ?? car?.yaw ?? 0);
      c.scale(1 / a, 1 / a);
      c.strokeStyle = "#102330";
      c.lineWidth = 1.8;
      c.beginPath();
      if (coffee) {
        c.rect(-4, -2, 6, 5);
        c.arc(3, 0, 2, -1.57, 1.57);
        c.moveTo(-2, -5);
        c.lineTo(-2, -3);
      } else {
        c.moveTo(-4, 4);
        c.lineTo(1, -1);
        c.arc(2, -2, 3, -1.7, 0.3, true);
      }
      c.stroke();
      c.restore();
      if (!radar) hits.push({ ...project(b), w: 9, h: 9, place: b });
    }
    if (destination?.name === "Map pin") {
      dot(destination, 8, "#ae6aff");
      dot(destination, 3, "#ffd465");
    }
  }
  if (onFoot && car) {
    // Parked car icon so player can always find their ride on foot
    c.save();
    c.translate(car.x, car.z);
    c.rotate(car.yaw);
    c.scale(1 / a, 1 / a);
    c.fillStyle = "#68f4db";
    c.strokeStyle = "#082032";
    c.lineWidth = 2;
    c.beginPath();
    c.roundRect(-5, -8, 10, 16, 3);
    c.fill();
    c.stroke();
    c.restore();
    // Girlfriend companion dot
    dot(onFoot.girl, 4.5, "#ff7aa8");
  }
  const arrowPos = onFoot ? onFoot.boy : car;
  if (arrowPos) {
    c.save();
    c.translate(arrowPos.x, arrowPos.z);
    if (radar && session?.life) {
      c.save();
      c.rotate(onFoot?.camYaw ?? arrowPos.yaw + session.game.rig.lookYaw);
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, 43 / a, -2.17, -0.97);
      c.closePath();
      c.fillStyle = "#bfeaff44";
      c.fill();
      c.restore();
    }
    c.rotate(arrowPos.yaw);
    c.scale(1 / a, 1 / a);
    c.beginPath();
    c.moveTo(0, -11);
    c.lineTo(8, 8);
    c.lineTo(0, 5);
    c.lineTo(-8, 8);
    c.closePath();
    c.fillStyle = "#fff";
    c.fill();
    c.strokeStyle = "#06283b";
    c.lineWidth = 2.2;
    c.stroke();
    c.restore();
  }
  c.restore();
  c.textBaseline = "middle";
  c.textAlign = "center";
  c.lineJoin = "round";
  if (radar) {
    const northYaw = onFoot ? onFoot.camYaw : car?.yaw;
    if (northYaw !== undefined) {
      const r = w * 0.4;
      c.font = "bold 11px Arial";
      c.fillStyle = "#fff";
      c.fillText(
        "N",
        w / 2 - Math.sin(northYaw) * r,
        h / 2 - Math.cos(northYaw) * r,
      );
    }
    return a;
  }

  const used = [
    { x: w - 34, z: 100, w: 35, h: 105 },
    { x: w / 2, z: h - 12, w: 114, h: 14 },
    { x: 101, z: 28, w: 102, h: 25 },
    { x: 56, z: h - 26, w: 58, h: 28 },
  ];
  function vacant(x: number, z: number, half: number, height: number) {
    return (
      x > half &&
      z > height &&
      x < w - half &&
      z < h - height &&
      !used.some(
        (p) =>
          Math.abs(p.x - x) < half + p.w && Math.abs(p.z - z) < height + p.h,
      )
    );
  }
  function marker(
    p: XY,
    letter: string,
    place: Label,
    color: string,
    below = false,
  ) {
    const name = place.name;
    const { x, z } = project(p);
    c.font = '700 12px "Inter Variable", Arial';
    const width = Math.min(w * 0.45, c.measureText(name).width + 18);
    const y = z + (below ? 1 : -1) * 16;
    const tz = below ? y + 23 : y - 23;
    hits.push({ x, z: y, w: 13, h: 14, place });
    const tx = Math.max(
      width / 2 + 5,
      Math.min(w - width / 2 - 5 - (tz < 217 ? 69 : 0), x),
    );
    if (Math.abs(tx - x) < width / 2 + 38 && vacant(tx, tz, width / 2, 12)) {
      hits.push({ x: tx, z: tz, w: width / 2, h: 12, place });
      used.push({ x: tx, z: tz, w: width / 2, h: 12 });
      c.beginPath();
      c.roundRect(tx - width / 2, tz - 11, width, 22, 6);
      c.fillStyle = "#0a1626";
      c.fill();
      c.fillStyle = color;
      c.fillText(name, tx, tz + 1, width - 12);
    }
    c.beginPath();
    c.moveTo(x, z);
    c.lineTo(x - 8, y);
    c.lineTo(x + 8, y);
    c.closePath();
    c.fillStyle = color;
    c.fill();
    c.beginPath();
    c.arc(x, y, 12, 0, 2 * Math.PI);
    c.fill();
    c.lineWidth = 2;
    c.strokeStyle = "#101923";
    c.stroke();
    c.fillStyle = "#081525";
    c.fillText(letter, x, y + 1);
    used.push({ x, z: y, w: 15, h: 16 });
  }
  if (start)
    marker(
      route?.start ?? start,
      "A",
      start,
      "#68f4db",
      !!destination && start.z > destination.z,
    );
  if (destination)
    marker(
      route?.end ?? destination,
      "B",
      destination,
      destination.name === "Map pin" ? "#c495ff" : "#ffbf46",
      !!start && start.z <= destination.z,
    );
  // Protect the navigation line from long street labels and place names.
  const path: XY[] = [];
  if (route)
    for (let i = 1; i < route.points.length; i++) {
      const s = project(route.points[i - 1]),
        e = project(route.points[i]);
      const count = Math.ceil(dist(s, e) / 14);
      for (let n = 0; n < count; n++) {
        const x = s.x + ((e.x - s.x) * n) / count,
          z = s.z + ((e.z - s.z) * n) / count;
        if (x > 0 && x < w && z > 0 && z < h) path.push({ x, z });
      }
    }
  function label(
    p: XY,
    name: string,
    color: string,
    size: number,
    rotation = 0,
    offset = 0,
    place?: Label,
  ) {
    const { x, z } = project(p),
      y = z + offset;
    c.font = "600 " + size + 'px "Inter Variable", Arial';
    const half = Math.min(85, c.measureText(name).width / 2) + 5,
      wide = half * Math.abs(Math.cos(rotation)) + 6,
      high = half * Math.abs(Math.sin(rotation)) + 11;
    if (
      !vacant(x, y, wide, high) ||
      path.some((p) => Math.abs(x - p.x) < wide && Math.abs(y - p.z) < high)
    )
      return false;
    if (place) hits.push({ x, z: y, w: wide, h: high, place });
    used.push({ x, z: y, w: wide, h: high });
    c.save();
    c.translate(x, y);
    c.rotate(rotation);
    c.strokeStyle = "#142439";
    c.lineWidth = 3.4;
    c.strokeText(name, 0, 0, 160);
    c.fillStyle = color;
    c.fillText(name, 0, 0, 160);
    c.restore();
    return true;
  }
  if (start?.name !== HOME.name && destination?.name !== HOME.name) {
    label(HOME, "Our Home", "#7effbe", 13, 0, -18, HOME);
  }
  for (const hub of atlas.manifest.heroes) {
    if (start?.name !== hub.name && destination?.name !== hub.name)
      label(hub, hub.name, "#ffdeee", 12, 0, -15, hub);
  }
  if (a > 0.32)
    for (const club of nightlife) {
      if (start?.name === club.name || destination?.name === club.name)
        continue;
      const [x1, z1, x2, z2] = club.edge;
      const door = { x: (x1 + x2) / 2, z: (z1 + z2) / 2 };
      label(door, club.name, "#dcbaff", 12, 0, club.side * 18, club) ||
        label(door, club.name, "#dcbaff", 12, 0, club.side * 39, club);
    }
  for (const l of overview.labels)
    label(l, l.name.toUpperCase(), "#9eb9cb", 11);
  const seen = new Set<string>();
  for (const n of names.reverse()) {
    if (
      !seen.has(n.text) &&
      Math.abs(n.x - v.x) * a < w * 0.45 &&
      Math.abs(n.z - v.z) * a < h * 0.46
    ) {
      if (
        label(n, n.text, "#dbecf8", 11, n.rotation) ||
        label(n, n.text, "#dbecf8", 11, n.rotation, -24) ||
        label(n, n.text, "#dbecf8", 11, n.rotation, 24)
      )
        seen.add(n.text);
    }
  }
  const units =
    [5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000]
      .filter((m) => m * a < Math.min(w * 0.19, 95))
      .at(-1) ?? 1;
  c.fillStyle = "#e9faff";
  c.font = "bold 11px Arial";
  c.fillRect(14, h - 34, units * a, 2);
  c.strokeStyle = "#142439";
  c.lineWidth = 3;
  c.strokeText(metersText(units), 14 + units * a * 0.5, h - 43);
  c.fillText(metersText(units), 14 + units * a * 0.5, h - 43);
  c.fillText("N", w - 32, h - 41);
  c.beginPath();
  c.moveTo(w - 32, h - 69);
  c.lineTo(w - 39, h - 50);
  c.lineTo(w - 32, h - 54);
  c.lineTo(w - 25, h - 50);
  c.closePath();
  c.fill();
  return a;
}

export function fitScale(el: HTMLCanvasElement, atlas: Atlas) {
  const b = atlas.manifest.boundsM;
  return Math.min(
    (el.clientWidth - 24) / (b.maxX - b.minX),
    (el.clientHeight - 40) / (b.maxZ - b.minZ),
  );
}
