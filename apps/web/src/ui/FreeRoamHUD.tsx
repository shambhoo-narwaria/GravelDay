import { save } from "../engine/story/SaveManager";
import { StoryHUD, StoryOverlay } from "./StoryUI";
import { DrivingActions, compactDrivingView } from "./DrivingActions";
import { useMemo, useEffect, useRef, useState, type PointerEvent } from "react";
import {
  ArrowUp,
  ArrowUpDown,
  Flag,
  Footprints,
  Volume2,
  Undo2,
  Focus,
  Camera,
  Compass,
  Home,
  Map as MapIcon,
  Minus,
  Plus,
  Pause,
  RotateCcw,
  X,
  Navigation,
  MapPin,
} from "lucide-react";
import { clamp } from "@gravelday/shared";
import { bays } from "../engine/freeRoam/CityLife";
import { HOME } from "../engine/freeRoam/SharedHome";
import { CAFE_NARWARIA_SPOT } from "../engine/freeRoam/OnFootController";
import { nightlife } from "../engine/freeRoam/nightlife";
import { game as g, modal, toast } from "../store";
import { DrivePanel, Instruments } from "./DrivePanel";
import { MoodSelector } from "./MoodSelector";
import { Fullscreen, TouchControls } from "./TouchControls";
import { OnFootControls } from "./OnFootControls";
import {
  dist,
  inside,
  type Atlas,
  type XY,
  type Label,
} from "../engine/freeRoam/mapData";
import { discoveries, FreeRoam } from "../engine/freeRoam/FreeRoam";

import { paintMap, fitScale, type Plan, type MapHit } from "./MapPainter";
import { metersText } from "../engine/freeRoam/Navigation";

export function Credit() {
  return (
    <a
      className="osm-credit"
      target="_blank"
      rel="noreferrer"
      href="https://www.openstreetmap.org/copyright"
    >
      Map data © OpenStreetMap contributors
    </a>
  );
}
function viewOf(atlas: Atlas) {
  const b = atlas.manifest.boundsM;
  return { x: (b.maxX + b.minX) / 2, z: (b.maxZ + b.minZ) / 2, zoom: 1 };
}
function CityMap({
  atlas,
  radar = false,
  plan,
  onSelect,
  editing,
  setEditing,
  found,
}: {
  atlas: Atlas;
  radar?: boolean;
  plan?: Plan;
  onSelect?: (p: Label) => void;
  editing?: "start" | "destination";
  setEditing?: (v: "start" | "destination") => void;
  found?: Set<string>;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const view = useRef(viewOf(atlas));
  const hits = useRef<MapHit[]>([]);
  const touch = useRef(new Map<number, XY>());
  const moved = useRef(false);
  const scale = useRef(1);
  const b = atlas.manifest.boundsM;
  const draw = () => {
    if (ref.current)
      scale.current = paintMap(ref.current, {
        atlas,
        radar,
        view: view.current,
        session: g.roam,
        plan,
        found,
        hits: hits.current,
      });
  };
  const fit = () => {
    const el = ref.current;
    if (!el || !plan) return;
    const pts = plan.route?.points ?? [plan.from];
    const xs = pts.map((p) => p.x),
      zs = pts.map((p) => p.z);
    const left = Math.min(...xs),
      right = Math.max(...xs),
      top = Math.min(...zs),
      bottom = Math.max(...zs);
    // Leave room for endpoint flags, map tools and attribution on small phones.
    const compact = el.clientHeight < 320;
    const gap = compact ? Math.min(130, el.clientHeight * 0.59) : 154;
    const size = plan.route ? 100 : Math.min(1150, b.maxZ - b.minZ);
    const factor = fitScale(el, atlas);
    const zoom = clamp(
      Math.min(
        (el.clientWidth - 130) / Math.max(size, right - left),
        (el.clientHeight - gap) / Math.max(size, bottom - top),
      ) / factor,
      0.7,
      100,
    );
    view.current = {
      x: (left + right) / 2 + 14 / (factor * zoom),
      z: (top + bottom) / 2 - (compact ? 2 : 6) / (factor * zoom),
      zoom,
    };
    if (!plan.route) {
      const padX = (el.clientWidth / 2 - 16) / (zoom * factor),
        padZ = (el.clientHeight / 2 - 16) / (zoom * factor);
      const frame = (at: number, lo: number, hi: number, pad: number) =>
        pad * 2 >= hi - lo ? (hi + lo) / 2 : clamp(at, lo + pad, hi - pad);
      view.current.x = frame(view.current.x, b.minX, b.maxX, padX);
      view.current.z = frame(view.current.z, b.minZ, b.maxZ, padZ);
    }
    draw();
  };
  useEffect(() => {
    if (!radar) fit();
    const fonts = document.fonts.ready;
    let alive = true;
    void fonts.then(() => {
      if (alive) draw();
    });
    const obs = new ResizeObserver(() => {
      if (!radar) fit();
      else draw();
    });
    if (ref.current) obs.observe(ref.current);
    if (radar) draw();
    const id = radar ? window.setInterval(draw, 100) : 0;
    return () => {
      alive = false;
      obs.disconnect();
      clearInterval(id);
    };
  }, [atlas, radar, plan]);
  const zoom = (factor: number, dx = 0, dz = 0, panX = 0, panZ = 0) => {
    const v = view.current,
      z = clamp(v.zoom * factor, 0.72, 100);
    const metres = 1 / Math.max(0.00001, scale.current);
    const ratio = v.zoom / z;
    v.x = clamp(v.x + (dx - (dx + panX) * ratio) * metres, b.minX, b.maxX);
    v.z = clamp(v.z + (dz - (dz + panZ) * ratio) * metres, b.minZ, b.maxZ);
    v.zoom = z;
    draw();
  };
  const local = (ev: PointerEvent<HTMLCanvasElement>) => {
    const rect = ev.currentTarget.getBoundingClientRect();
    return {
      x: ev.clientX - rect.x - rect.width / 2,
      z: ev.clientY - rect.y - rect.height / 2,
    };
  };
  const move = (ev: PointerEvent<HTMLCanvasElement>) => {
    const points = touch.current,
      p = points.get(ev.pointerId);
    if (!p) return;
    const q = local(ev);
    if (!moved.current && dist(p, q) < 5) return;
    moved.current = true;
    if (points.size === 2) {
      const other = [...points.values()].find((v) => v !== p)!;
      zoom(
        dist(q, other) / Math.max(2, dist(p, other)),
        (p.x + other.x) / 2,
        (p.z + other.z) / 2,
        (q.x - p.x) / 2,
        (q.z - p.z) / 2,
      );
      points.set(ev.pointerId, q);
      return;
    } else {
      view.current.x = clamp(
        view.current.x - (q.x - p.x) / scale.current,
        b.minX,
        b.maxX,
      );
      view.current.z = clamp(
        view.current.z - (q.z - p.z) / scale.current,
        b.minZ,
        b.maxZ,
      );
    }
    points.set(ev.pointerId, q);
    draw();
  };
  const end = (ev: PointerEvent<HTMLCanvasElement>) => {
    if (!touch.current.delete(ev.pointerId) || moved.current) return;
    const q = local(ev),
      v = view.current,
      a = scale.current;
    const point = { x: q.x / a + v.x, z: q.z / a + v.z };
    const rect = ev.currentTarget.getBoundingClientRect();
    const hit = hits.current
      .filter(
        (h) =>
          Math.abs(ev.clientX - rect.x - h.x) < h.w &&
          Math.abs(ev.clientY - rect.y - h.z) < h.h,
      )
      .sort(
        (a, b) =>
          dist(a, { x: ev.clientX - rect.x, z: ev.clientY - rect.y }) -
          dist(b, { x: ev.clientX - rect.x, z: ev.clientY - rect.y }),
      )[0];
    if (hit) {
      onSelect?.(hit.place);
      return;
    }
    const hub = [...atlas.manifest.heroes].sort(
      (p, q) => dist(p, point) - dist(q, point),
    )[0];
    if (hub && dist(hub, point) * a <= (a > 0.42 ? 10 : 15)) onSelect?.(hub);
    else if (inside(point, b)) {
      const road = atlas.streets?.snap(point);
      if (atlas.streets && (!road || road.distance > 400)) {
        toast("Choose a point closer to a mapped road.");
        return;
      }
      onSelect?.({
        x: road?.x ?? point.x,
        z: road?.z ?? point.z,
        y: road?.y,
        name: "Map pin",
      });
    }
  };
  if (radar && g.roam?.story)
    return (
      <div className="roam-radar" style={{ pointerEvents: "none" }}>
        <canvas ref={ref} />
      </div>
    );
  if (radar)
    return (
      <button
        className="roam-radar"
        aria-label="Open map"
        onClick={() => g.roam?.action("KeyM")}
      >
        <canvas ref={ref} />
        <span aria-hidden="true">M</span>
        {g.roam?.onFoot?.active && g.roam.onFoot.stamina < 1 && (
          <meter
            className="stamina"
            aria-label="Stamina"
            value={g.roam.onFoot.stamina}
            max={1}
          />
        )}
      </button>
    );
  return (
    <div className="city-map">
      <canvas
        ref={ref}
        aria-label="Bengaluru map"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          touch.current.set(e.pointerId, local(e));
          moved.current = touch.current.size > 1;
        }}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={(e) => touch.current.delete(e.pointerId)}
        onWheel={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          zoom(
            e.deltaY < 0 ? 1.32 : 1 / 1.32,
            e.clientX - r.x - r.width / 2,
            e.clientY - r.y - r.height / 2,
          );
        }}
      />
      <div className="pick-city">
        <button
          aria-pressed={editing === "start"}
          onClick={() => setEditing?.("start")}
        >
          A · Set start
        </button>
        <button
          aria-pressed={editing === "destination"}
          onClick={() => setEditing?.("destination")}
        >
          B · Set destination
        </button>
      </div>
      <div className="zoom-city">
        <button
          aria-label={plan?.route ? "Fit route" : "Center on start"}
          title={plan?.route ? "Fit route" : "Center on start"}
          onClick={fit}
        >
          <Focus />
        </button>
        <button aria-label="Zoom in" onClick={() => zoom(1.6)}>
          <Plus />
        </button>
        <button aria-label="Zoom out" onClick={() => zoom(1 / 1.6)}>
          <Minus />
        </button>
        <button
          aria-label="Fit city"
          title="Fit city"
          onClick={() => {
            view.current = viewOf(atlas);
            draw();
          }}
        >
          <Compass />
        </button>
      </div>
      <Credit />
    </div>
  );
}

export function MapScreen({
  atlas,
  session,
}: {
  atlas: Atlas;
  session?: FreeRoam;
}) {
  const { heroes, region } = atlas.manifest;
  const [current] = useState<Label | undefined>(() =>
    session && !session.loading
      ? {
          x: session.playerPos.x,
          z: session.playerPos.z,
          y: session.playerPos.y,
          name: "Current position",
        }
      : undefined,
  );
  const [from, setFrom] = useState<Label>(
    () =>
      current ??
      heroes.find((h) => h.id === "church-street") ??
      heroes[0] ?? { ...viewOf(atlas), name: "City centre" },
  );
  const [to, setTo] = useState<Label | undefined>(session?.gps);
  const [editing, setEditing] = useState<"start" | "destination">(
    session ? "destination" : "start",
  );
  const [found] = useState(() => session?.found ?? discoveries());
  const plan = useMemo(
    () => ({
      from,
      to,
      route: to ? atlas.streets?.route(from, to) : undefined,
    }),
    [atlas, from, to],
  );
  const { route } = plan;
  const same = to && dist(from, to) < 1;
  const blocked = !!to && !route;
  const driving = session && from === current;
  const choose = (p: Label) => {
    if (editing === "start") {
      setFrom(p);
      setEditing("destination");
    } else setTo(p);
  };
  const close = () => (session ? session.action("KeyM") : modal());
  function drive() {
    if (session) {
      if (driving) {
        if (to) session.pin(to, route);
        else if (session.gps) session.pin();
        else close();
      } else session.travel(from, to, route);
      return;
    }
    g.speed = 1;
    g.cam = g.settings.camera;
    g.acc = 0;
    g.rig.last = -1;
    g.roam = new FreeRoam(g, atlas, from, to, route);
    g.mode = "free";
    g.update();
    modal();
  }
  function field(start: boolean) {
    const role = start ? "start" : "destination";
    const p = start ? from : to,
      label = start ? "Start" : "Destination";
    const options: Label[] = [...heroes, HOME, ...bays, CAFE_NARWARIA_SPOT];
    if (start && current) options.unshift(current);
    const places: Label[] = [...options, ...nightlife];
    if (p && !places.some((h) => h.name === p.name)) options.unshift(p);
    return (
      <div className={"route-field " + role}>
        <button
          aria-label={"Pick " + role + " on map"}
          title={"Pick " + role + " on map"}
          aria-pressed={editing === role}
          onClick={() => setEditing(role)}
        >
          {start ? "A" : "B"}
        </button>
        <label>
          {label}
          <select
            aria-label={label}
            value={p?.name ?? ""}
            onFocus={() => setEditing(role)}
            onChange={(e) => {
              const place = [...options, ...nightlife].find(
                (h) => h.name === e.currentTarget.value,
              );
              if (start && place) {
                setFrom(place);
                setEditing("destination");
              } else {
                setTo(place);
                setEditing("destination");
              }
            }}
          >
            {!start && <option value="">Free drive · No destination</option>}
            {options.map((h) => (
              <option key={h.name} value={h.name}>
                {h.name}
              </option>
            ))}
            <optgroup label="Church Street · Pubs & clubs">
              {nightlife.map((h) => (
                <option key={h.name} value={h.name}>
                  {h.name}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
      </div>
    );
  }
  return (
    <section
      className="roam-map-screen"
      role="dialog"
      aria-label={session ? "City map" : "Free Roam"}
      dir="ltr"
    >
      <div className="roam-map-top">
        <h2>
          <Compass />
          {session ? "City map" : "Free Roam"}
        </h2>
        <span>
          {region === "airport"
            ? "Bengaluru · NH 44 · KIA"
            : region === "north"
              ? "Bengaluru · 1:1"
              : region === "quick"
                ? "Hebbal · 1:1"
                : "Custom region · 1:1"}
        </span>
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      <CityMap
        atlas={atlas}
        plan={plan}
        editing={editing}
        setEditing={setEditing}
        found={found}
        onSelect={choose}
      />
      <aside>
        <div className="route-title">
          <h3>Plan your drive</h3>
          <button
            title="Swap start and destination"
            aria-label="Swap start and destination"
            disabled={!to}
            onClick={() => {
              if (to) {
                setFrom(to);
                setTo(from);
              }
            }}
          >
            <ArrowUpDown size={18} />
          </button>
        </div>
        <div className="route-inputs">
          {field(true)}
          {field(false)}
        </div>
        <div
          className={"route-summary" + (blocked ? " problem" : "")}
          aria-live="polite"
        >
          {route ? (
            <>
              <b>{metersText(route.length)}</b>
              <span>
                {route.turns.length
                  ? route.turns.length +
                    " turn" +
                    (route.turns.length === 1 ? "" : "s")
                  : "Straight ahead"}
                {route.start.street ? " · " + route.start.street : ""}
              </span>
            </>
          ) : same ? (
            "Choose two different locations"
          ) : blocked ? (
            atlas.streets ? (
              "No route here. Try another street."
            ) : (
              "Road directions unavailable. Free drive is available."
            )
          ) : (
            "Select a destination for turn-by-turn directions"
          )}
        </div>
        <div className="roam-actions">
          <button className="red" onClick={drive} disabled={blocked || same}>
            <Navigation size={17} />
            {driving
              ? to
                ? "Set GPS Pin"
                : session.gps
                  ? "Clear GPS"
                  : "Resume"
              : "Start driving"}
          </button>
          {session && to && (
            <button onClick={() => session.travel(to)}>Fast Travel</button>
          )}
          {session?.gps && to && (
            <button onClick={() => session.pin()}>Clear GPS</button>
          )}
        </div>
        <div className="roam-hubs-title">
          Explore Bengaluru{" "}
          <b>
            {heroes.filter((h) => found.has(h.id)).length} / {heroes.length}
          </b>
        </div>
        <div className="roam-hubs">
          <button
            key="our-home"
            aria-label={HOME.name}
            aria-pressed={(editing === "start" ? from : to)?.name === HOME.name}
            onClick={() => choose(HOME)}
            style={{
              borderColor: "rgba(24, 214, 126, 0.45)",
              background: "rgba(24, 214, 126, 0.12)",
            }}
          >
            <Home size={13} style={{ color: "#18d67e", flexShrink: 0 }} />
            <span style={{ color: "#8cffc8", fontWeight: 700 }}>
              {HOME.name}
            </span>
            {from.name === HOME.name ? (
              <b style={{ background: "#18d67e", color: "#052618" }}>A</b>
            ) : to?.name === HOME.name ? (
              <b style={{ background: "#18d67e", color: "#052618" }}>B</b>
            ) : null}
          </button>
          {heroes.map((h) => (
            <button
              key={h.id}
              aria-label={h.name}
              aria-pressed={(editing === "start" ? from : to)?.name === h.name}
              onClick={() => choose(h)}
            >
              <span style={{ color: found.has(h.id) ? "#ffcb45" : "#ff66a3" }}>
                ●
              </span>
              {h.name}
              {from.name === h.name ? (
                <b>A</b>
              ) : to?.name === h.name ? (
                <b>B</b>
              ) : null}
            </button>
          ))}
        </div>
        <small>Drag to pan · Pinch or scroll to zoom</small>
      </aside>
    </section>
  );
}

function Guidance({ session: r }: { session: FreeRoam }) {
  const { route, gps, progress } = r;
  const car = r.playerPos;
  if (!gps) return null;
  const left = route ? Math.max(0, route.length - progress) : dist(car, gps);
  const turn = route?.turns.find((t) => t.meters > progress + 3);
  const rejoin = r.offRoute || !route;
  const action = rejoin
    ? "Join route"
    : r.wrongWay
      ? "Turn around"
      : (turn?.action ?? "Arrive");
  const target =
    route?.points.find((p) => p.meters >= progress + 12) ?? route?.end ?? gps;
  const angle = rejoin
    ? Math.atan2(target.x - car.x, car.z - target.z) - r.playerYaw
    : r.wrongWay
      ? Math.PI
      : (turn?.angle ?? 0);
  const distance = rejoin
    ? dist(car, target)
    : turn
      ? turn.meters - progress
      : left;
  return (
    <button className="gps-arrow" onClick={() => r.action("KeyM")}>
      {action === "Arrive" ? (
        <Flag />
      ) : r.wrongWay && !rejoin ? (
        <Undo2 />
      ) : (
        <ArrowUp
          style={{ "--bearing": angle + "rad" } as React.CSSProperties}
        />
      )}
      <div>
        <strong>
          {action} {r.wrongWay && !rejoin ? "" : " · " + metersText(distance)}
        </strong>
        <div>
          {turn?.street && !rejoin && !r.wrongWay && turn.street !== gps.name
            ? turn.street + " · "
            : ""}
          <bdi>
            {metersText(left)} to {gps.name}
          </bdi>
        </div>
      </div>
    </button>
  );
}
export function FreeRoamHUD({ session: r }: { session: FreeRoam }) {
  const { atlas } = r;
  const compact =
    !!r.story || compactDrivingView() || save.data.story.storyCompleted;
  if (r.story && (g.paused || r.story.done))
    return <StoryOverlay run={r.story} />;
  if (r.mapOpen) return <MapScreen atlas={atlas} session={r} />;
  if (g.paused && g.driveOpen)
    return (
      <div className="shade">
        <section
          role="dialog"
          aria-label="Drive settings"
          className="panel drive-dialog"
        >
          <div className="drive-header">
            <h2>Drive settings</h2>
            <button
              className="red"
              onClick={() => {
                g.driveOpen = false;
                r.action("Escape");
              }}
            >
              Resume
            </button>
          </div>
          <DrivePanel />
        </section>
      </div>
    );
  if (g.paused)
    return (
      <div className="shade">
        <div className="panel finish">
          <h2>Free Roam</h2>
          {compact && (
            <div className="trip-info">
              {(r.physics.distance / 1000).toFixed(2)} km · Spots {r.spots} /{" "}
              {atlas.manifest.heroes.length}
            </div>
          )}
          <MoodSelector />
          <button className="red" onClick={() => r.action("Escape")}>
            Resume
          </button>
          <button
            onClick={() => {
              g.driveOpen = true;
              g.update();
            }}
          >
            Drive settings
          </button>
          <button onClick={() => g.action("KeyP")}>
            <Camera />
            Photo mode
          </button>
          <button onClick={() => r.action("KeyM")}>City map</button>
          <button onClick={() => g.home()}>
            <Home />
            Main menu
          </button>
        </div>
      </div>
    );
  if (r.loading)
    return (
      <div className="shade roam-loader">
        <div>
          <h2>{r.story?.m.title ?? "Free Roam"}</h2>
          <p>{r.streamer.error || "Finding the nearest road…"}</p>
          <Credit />
          {!r.story && (
            <button onClick={() => r.action("KeyM")}>City map</button>
          )}
          <button onClick={() => g.home()}>Main menu</button>
        </div>
      </div>
    );

  const walking = !!r.onFoot?.active;
  const canBail=!!r.onFoot&&r.car.y<=1.4&&Math.abs(r.car.speedMs)>=5;
  const canStepOut = !r.story && !walking && (canBail||!!r.onFoot?.canExit(r.car));
  return (
    <div
      dir="ltr"
      className={
        "hud roaming" +
        (compact || r.life ? " compact-drive" : "") +
        (walking ? " on-foot" : "") +
        (g.settings.showTouch ? " touch" : "") +
        (g.settings.dedicatedHB ? " has-hb" : "") +
        (g.settings.leftHanded ? " left-handed" : "") +
        (g.manual ? " manual" : "")
      }
      style={{ "--scale": g.settings.size / 100 } as React.CSSProperties}
    >
      {!compact && (
        <div className="cruise-stats">
          <b>{(r.physics.distance / 1000).toFixed(2)} km</b>
          <span>
            Spots {r.spots} / {atlas.manifest.heroes.length}
          </span>
        </div>
      )}
      {r.story ? (
        <StoryHUD run={r.story} />
      ) : (
        <div className="current-place">
          <MapPin />
          {r.location}
        </div>
      )}
      {compact || r.life ? (
        <DrivingActions city={r} />
      ) : (
        <>
          <nav className="roam-nav">
            {!r.story && (
              <button
                title={walking ? "Enter car (F)" : "Exit car / Walk (F)"}
                aria-label={walking ? "Enter car" : "Exit car"}
                onClick={() => r.toggleOnFoot()}
              >
                <Footprints />
              </button>
            )}
            <button title="Reset to road" onClick={() => r.action("KeyR")}>
              <RotateCcw />
            </button>
            <button title="City map" onClick={() => r.action("KeyM")}>
              <MapIcon />
            </button>
            <button title="Camera" onClick={() => r.action("KeyC")}>
              <Camera />
            </button>
            <Fullscreen />
            <button title="Pause" onClick={() => r.action("Escape")}>
              <Pause />
            </button>
          </nav>
          <MoodSelector compact />
        </>
      )}
      {!r.story && (
        <div className="roam-progress">
          <Guidance session={r} />
          {(r.notice || r.streamer.error) && (
            <span role="status">{r.streamer.error || r.notice}</span>
          )}
        </div>
      )}
      {r.passFlash > 0 && !g.settings.reducedMotion && (
        <div
          aria-hidden
          className="near-flash"
          style={{ opacity: r.passFlash }}
        />
      )}
      <CityMap atlas={atlas} radar />
      {!walking && (
        <Instruments
          city
          compact={compact || !!r.life}
          data={r.physics.telemetry}
        />
      )}
      {r.life && (
        <>
          <div className="city-context">
            {canStepOut && (
              <button
                className="gta-prompt primary"
                onClick={() => r.toggleOnFoot()}
              >
                <Footprints size={16} />
                {g.settings.showTouch?"":"F · "}{canBail?"Bail out":r.borrowedSlot==="bike"||r.borrowedSlot==="scooter"?"Hop Off":r.borrowedSlot?"Exit Vehicle":"Exit Car"}
              </button>
            )}
            {r.service && (
              <button className="gta-prompt venue" onClick={() => r.respray()}>
                {!g.settings.showTouch && "E · "}Respray &amp; Repair
              </button>
            )}
            {!walking && (
              <button
                title="Horn (H)"
                aria-label="Horn"
                className="gta-prompt city-horn"
                onClick={() => r.horn()}
              >
                <Volume2 size={19} />
                {!g.settings.showTouch && "H"}
              </button>
            )}
          </div>
          {r.life.heat.stars > 0 && (
            <div
              className={
                "city-heat" + (r.life.heat.unseen > 0 ? " fading" : "")
              }
            >
              {"★".repeat(r.life.heat.stars)}{" "}
              {r.life.bustProgress > 0.05
                ? "BUSTING " + Math.round(r.life.bustProgress * 100) + "%"
                : r.life.heat.unseen > 0
                  ? Math.ceil(18 - r.life.heat.unseen) + "s"
                  : ""}
            </div>
          )}
        </>
      )}
      <Credit />
      {walking ? (
        <OnFootControls session={r} />
      ) : (
        g.settings.showTouch && <TouchControls />
      )}
    </div>
  );
}
