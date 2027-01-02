import { t as tr } from "../i18n";
import { useEffect, useState } from "react";
import { PackageOpen, LockKeyhole } from "lucide-react";
import {
  cars,
  paints,
  rarity,
  crates,
  milestones,
  rallyDate,
  midnightIST,
  dayMs,
  week,
  type Item,
  type Profile,
} from "@gravelday/shared";
import { api, report, refresh, setMe } from "../api/client";
import { game, ui, modal, toast } from "../store";
import { country } from "./Accounts";
import { Modal } from "./common";
type Offer = Item & { price: number; index: number; grade: number };
type Reward = Item & { refund: number; rarity: string };
type Team = {
  countryCode: string;
  _count: { userId: number };
  _sum: { points: number };
};
type Driver = { user: { username: string }; points: number };
const itemName = (x: Item) =>
  x.itemType === "paint" ? paints[x.itemId][0] : cars[x.itemId];
function useData<T>(key: string, version = 0) {
  const [data, set] = useState<T>();
  useEffect(() => {
    let live = true;
    if (key)
      api<T>(key)
        .then((d) => {
          if (live) set(d);
        })
        .catch(report);
    return () => {
      live = false;
    };
  }, [key, version]);
  return data;
}
export function Remaining({ end }: { end: number }) {
  const [now, set] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => set(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  let sec = Math.max(0, Math.floor((end - now) / 1000));
  return (
    <b className="mono">
      {Math.floor(sec / 86400)}d{" "}
      {new Date(sec * 1000).toISOString().slice(11, 19)}
    </b>
  );
}
import {
  heroFile,
  originalPaint,
  keepOriginal,
  applyHeroVariantFromPool,
} from "../engine/car/HeroCarBuilder";
import {
  buyHeroPaint,
  equipHeroPaint,
  getHeroPaints,
} from "../engine/freeRoam/registry/HeroPaintStore";
import { save, factors } from "../engine/story/SaveManager";
import { modes } from "../engine/story/GameModeManager";
function Garage({ items }: { items: Item[] }) {
  const [car, C] = useState(game.car),
    [paint, P] = useState(game.paint),
    [tab, T] = useState(0),
    [heroFinishes, setHeroFinishes] = useState(() => getHeroPaints()),
    [, setStoryTick] = useState(0);
  useEffect(() => save.subscribe(() => setStoryTick((v) => v + 1)), []);
  const owned = (type: string, id: number) =>
    items.some((x) => x.itemType === type && x.itemId === id);
  const sg = save.data.garage,
    ss = save.data.story;
  const engPct = Math.round((factors.engine[sg.upgrades.engine] - 1) * 100);
  const brkPct = Math.round((factors.brakes[sg.upgrades.brakes] - 1) * 100);
  const tirPct = Math.round((factors.tires[sg.upgrades.tires] - 1) * 100);
  const hasTuning =
    engPct > 0 || brkPct > 0 || tirPct > 0 || sg.stage2EcuUnlocked;
  useEffect(() => {
    game.mode = "garage";
    game.update();
    return () => {
      const m = ui.getState().me;
      game.mode = "home";
      game.equip(m?.activeCarId ?? 0, m?.activePaintId ?? 1);
      game.update();
    };
  }, []);
  useEffect(() => game.equip(car, paint), [car, paint]);
  return (
    <div className="garage panel">
      <div className="line">
        <h2>{tr("Garage")}</h2>
        <button onClick={() => modal()}>{tr("Close")}</button>
      </div>
      <p>
        {cars[car]} · {paints[paint][0]}
      </p>
      {heroFile && car === 0 ? (
        <>
          <label>
            <input
              type="checkbox"
              defaultChecked={originalPaint()}
              onChange={(e) => keepOriginal(e.target.checked)}
            />{" "}
            Keep Original
          </label>
          <div
            style={{
              padding: "8px 10px",
              borderRadius: 8,
              background: "rgba(15, 23, 42, 0.72)",
              border: "1px solid rgba(148, 163, 184, 0.24)",
            }}
          >
            <div
              style={{
                fontSize: 11,
                fontWeight: 700,
                color: "#cbd5e1",
                marginBottom: 6,
                display: "flex",
                justifyContent: "space-between",
              }}
            >
              <span>Hero Finishes (5)</span>
              <span style={{ color: "#94a3b8", fontWeight: 500 }}>
                {heroFinishes.find((f) => f.equipped)?.label}
              </span>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {heroFinishes.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  title={`${f.label}${f.owned ? " (Owned)" : ` — ${f.cost ?? 0} coins`}`}
                  onClick={() => {
                    if (f.owned) {
                      equipHeroPaint(f.id);
                    } else {
                      const coins = ui.getState().me?.coins;
                      const res = buyHeroPaint(f.id, coins);
                      if (!res.ok) {
                        toast(`Need ${res.cost} coins to unlock ${f.label}`);
                        return;
                      }
                      toast(`Unlocked ${f.label}`);
                    }
                    keepOriginal(false);
                    applyHeroVariantFromPool(game.model.root, f.id);
                    setHeroFinishes(getHeroPaints());
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "4px 7px",
                    borderRadius: 7,
                    fontSize: 11,
                    border: f.equipped
                      ? "1.5px solid #38bdf8"
                      : "1px solid rgba(148,163,184,0.3)",
                    background: f.equipped
                      ? "rgba(14, 116, 144, 0.42)"
                      : "rgba(30, 41, 59, 0.72)",
                    color: "#f8fafc",
                    cursor: "pointer",
                  }}
                >
                  <span
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: 4,
                      background: f.primary,
                      border: `2px solid ${f.accent ?? "#e2e8f0"}`,
                      display: "inline-block",
                    }}
                  />
                  {!f.owned && (
                    <span style={{ fontSize: 10, color: "#fbbf24" }}>
                      {f.cost}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </>
      ) : heroFile ? null : (
        <small style={{ fontSize: 13, color: "#c3bdca" }}>
          Add a custom model at /models/cars/hero-car.glb
        </small>
      )}
      <div className="row">
        <button className={tab === 0 ? "active" : ""} onClick={() => T(0)}>
          Cars
        </button>
        <button className={tab ? "active" : ""} onClick={() => T(1)}>
          Paints
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {(tab ? paints.map((p) => p[0]) : cars).map((x, id) => (
          <button
            key={x}
            className={id === (tab ? paint : car) ? "active" : ""}
            onClick={() => (tab ? P(id) : C(id))}
          >
            {tab === 1 && (
              <i style={{ background: paints[id][1], width: 18, height: 18 }} />
            )}
            {x}
            {!owned(tab ? "paint" : "car", id) && <LockKeyhole />}
          </button>
        ))}
      </div>
      <button
        className="red"
        disabled={!owned("car", car) || !owned("paint", paint)}
        onClick={() =>
          ui.getState().me
            ? api<Profile>("garage/equip", "PATCH", {
                carId: car,
                paintId: paint,
              })
                .then((m) => {
                  save.setFreeRoamRide("main_garage");
                  setMe(m);
                  modal();
                })
                .catch(report)
            : modal("Account")
        }
      >
        Equip
      </button>
      <div
        style={{
          padding: "8px 10px",
          borderRadius: 8,
          background: "rgba(16, 25, 40, 0.78)",
          border: "1px solid rgba(104, 255, 237, 0.22)",
          fontSize: 12,
          lineHeight: 1.4,
          color: "#cfe4f8",
        }}
      >
        <strong style={{ color: "#ffc56e" }}>
          City Tuning · ₹{sg.cash}
        </strong>
        <div>
          {hasTuning
            ? `Engine +${engPct}% · Brakes +${brkPct}% · Tires +${tirPct}%${sg.stage2EcuUnlocked ? " · Stage 2 ECU" : ""}`
            : "Stock tuning · Earn ₹ & Garage coins in Story Mode"}
        </div>
        {ss.storyCompleted && (
          <div style={{ marginTop: 4 }}>
            Free Roam ride:{" "}
            <b>
              {sg.equippedCarId === "custom_matte_coupe"
                ? "Custom Matte Coupe"
                : "Equipped Garage Car"}
            </b>
          </div>
        )}
      </div>
      <div className="row flex-wrap">
        <button onClick={() => modal("Shop")}>{tr("Shop")}</button>
        <button onClick={() => modal("Crates")}>{tr("Crates")}</button>
        <button onClick={() => modal("Streak")}>{tr("Streak")}</button>
        <button
          onClick={() => {
            modes.open();
            modal("Free Roam");
          }}
        >
          Story Mode
        </button>
      </div>
    </div>
  );
}
export function Economy({ page }: { page: string }) {
  const me = ui((s) => s.me),
    [version, V] = useState(0),
    [reward, R] = useState<Reward>(),
    [spin, S] = useState(false);
  const key = (p: string, k: string) => (page === p ? k : "");
  const items = useData<Item[]>(
    me && (page === "Shop" || page === "Garage") ? "garage" : "",
    version,
  ) ?? [
    { itemType: "car", itemId: 0 },
    { itemType: "paint", itemId: 0 },
    { itemType: "paint", itemId: 1 },
  ];
  const offers = useData<Offer[]>(key("Shop", "shop/today"));
  const cratesOwned = useData<{ tier: number; count: number }[]>(
    me ? key("Crates", "crates") : "",
    version,
  );
  const streak = useData<{ day: number; claimable: boolean; count: number }>(
    me ? key("Streak", "streak") : "",
    version,
  );
  const teams = useData<Team[]>(key("Nations Cup", "nations/current"));
  const drivers = useData<Driver[]>(
    me ? key("Nations Cup", "nations/" + week() + "/" + me.countryCode) : "",
  );
  async function act(path: string, payload?: object) {
    if (!me) {
      modal("Account");
      return;
    }
    const opening = path === "crates/open";
    if (opening) {
      S(true);
      R(undefined);
    }
    try {
      const result = await api<Reward & { url?: string }>(
        path,
        "POST",
        payload,
      );
      if (result.url) {
        location.assign(result.url);
        return;
      }
      if (opening) {
        await new Promise((res) => setTimeout(res, 790));
        R(result);
      } else toast("Saved to your account");
      await refresh();
      V((v) => v + 1);
    } catch (e) {
      report(e);
    } finally {
      S(false);
    }
  }
  if (page === "Garage") return <Garage items={items} />;
  return (
    <Modal title={page}>
      <div className="row flex-wrap">
        <button onClick={() => modal("Garage")}>{tr("Garage")}</button>
        <button onClick={() => modal("Shop")}>{tr("Shop")}</button>
        <button onClick={() => modal("Crates")}>{tr("Crates")}</button>
        <button onClick={() => modal("Account")}>
          {me ? me.coins + " coins" : "Sign in"}
        </button>
      </div>
      {page === "Shop" && (
        <>
          <p>
            Refresh in <Remaining end={midnightIST(rallyDate()) + dayMs} />
          </p>
          {offers?.map((o) => {
            const owned = items.some((i) => itemName(i) === itemName(o));
            return (
              <div key={o.index} className="line">
                <div>
                  {itemName(o)}
                  <p>
                    {rarity[o.grade]} · {o.itemType}
                  </p>
                </div>
                <button
                  disabled={owned}
                  onClick={() =>
                    act("shop/buy", { index: o.index, date: rallyDate() })
                  }
                >
                  {owned ? "Owned" : o.price + " coins"}
                </button>
              </div>
            );
          })}
        </>
      )}
      {page === "Crates" && (
        <>
          {crates.map((c, tier) => (
            <div className="line flex-wrap" key={tier}>
              <div>
                {c.name}
                <p>{c.weights.join(" / ")} %</p>
              </div>
              <button
                disabled={spin}
                onClick={() => act("crates/buy", { tier })}
              >
                {c.price} coins
              </button>
              <button
                disabled={
                  spin || !cratesOwned?.find((x) => x.tier === tier)?.count
                }
                onClick={() => act("crates/open", { tier })}
              >
                Open ×{cratesOwned?.find((x) => x.tier === tier)?.count ?? 0}
              </button>
            </div>
          ))}
          <p>
            Drop rates in order of Common, Rare, Epic and Legend. Duplicates
            convert to coins.
          </p>
          {spin && <PackageOpen className="shake" size={74} />}
          {reward && (
            <div className="burst">
              <h3>
                {reward.rarity} • {itemName(reward)}
              </h3>
              {reward.refund
                ? "Duplicate • +" + reward.refund + " coins"
                : "Unlocked"}
            </div>
          )}
        </>
      )}
      {page === "Streak" && (
        <>
          <h3>{streak?.count ?? 0} consecutive days</h3>
          <p>
            Finish today’s ranked stage to claim coins. Days 7, 14 and 30 also
            award crates.
          </p>
          <div className="grid grid-cols-6 gap-2">
            {Array.from({ length: 30 }, (_, i) => (
              <b
                className={"day " + (i < (streak?.day ?? 0) ? "active" : "")}
                key={i}
              >
                {i + 1}
                {milestones.includes(i + 1) && <PackageOpen />}
              </b>
            ))}
          </div>
          <button
            className="red"
            disabled={!!me && !streak?.claimable}
            onClick={() => act("streak/claim")}
          >
            {me ? "Claim reward" : "Sign in to claim"}
          </button>
        </>
      )}
      {page === "Nations Cup" && (
        <>
          <p>
            Monday IST reset in{" "}
            <Remaining end={midnightIST(week()) + 7 * dayMs} />
          </p>
          <h3>Country standings</h3>
          {teams?.length === 0 && (
            <p>Finish a verified daily lap to score for your country.</p>
          )}
          {teams?.map((x, i) => (
            <div className="line" key={x.countryCode}>
              #{i + 1} {country(x.countryCode)}
              <p>{x._count.userId} drivers</p>
              <b>{x._sum.points} pts</b>
            </div>
          ))}
          {me && (
            <>
              <h3>{country(me.countryCode)}</h3>
              <p>Top 10 win a crate each week.</p>
              {drivers?.map((d) => (
                <div className="line" key={d.user.username}>
                  {d.user.username}
                  <b>{d.points} pts</b>
                </div>
              ))}
            </>
          )}
          <button
            disabled={me?.supporterPack}
            onClick={() => act("billing/supporter-pack")}
          >
            {me?.supporterPack
              ? "Supporter flag unlocked"
              : "Nations Supporter Flag Pack • $2.99"}
          </button>
          {import.meta.env.DEV && (
            <p>Development checkout • free local unlock, no charge</p>
          )}
        </>
      )}
    </Modal>
  );
}
