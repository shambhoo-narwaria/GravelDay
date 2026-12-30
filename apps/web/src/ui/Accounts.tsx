import { t as tr } from "../i18n";
import { useState, useEffect, type FormEvent } from "react";
import {
  archive,
  stage,
  rallyDate,
  lapTime,
  flag,
  countries,
  type Lap,
  type Replay,
  type Profile,
} from "@gravelday/shared";
import { api, report, setMe } from "../api/client";
import { game, ui, modal, toast } from "../store";
import { Modal } from "./common";
import { raceGhost, watch } from "./ReplayControls";
const names = new Intl.DisplayNames([navigator.language], { type: "region" });
export const country = (c: string) =>
  flag(c) + " " + (names.of(c) ?? c) + " (" + c + ")";
function Country({
  code,
  onChange,
}: {
  code: string;
  onChange?: (countryCode: string) => void;
}) {
  return (
    <label>
      {tr("Country")}
      <select
        name="countryCode"
        defaultValue={code}
        onChange={(e) => onChange?.(e.target.value)}
      >
        {countries.map((c) => (
          <option key={c} value={c}>
            {country(c)}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Account() {
  const [create, set] = useState(false),
    me = ui((s) => s.me);
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    if (create) Object.assign(data, { emailOptIn: !!data.emailOptIn });
    setMe(
      await api<Profile>(
        "auth/" + (create ? "register" : "login"),
        "POST",
        data,
      ),
    );
    modal();
  }
  async function leave(del = false) {
    if (
      del &&
      !confirm(
        "Permanently delete your account, lap records, replays and garage?",
      )
    )
      return;
    await api("auth/" + (del ? "account" : "logout"), del ? "DELETE" : "POST");
    setMe(null);
    modal();
  }
  const patch = (data: Partial<Profile>) =>
    api<Profile>("auth/profile", "PATCH", data).then(setMe).catch(report);
  return (
    <Modal title={me?.username ?? (create ? "Create account" : "Sign in")}>
      {me ? (
        <>
          <h3>{me.coins} coins</h3>
          <Country
            code={me.countryCode}
            onChange={(countryCode) => void patch({ countryCode })}
          />
          <label>
            <input
              type="checkbox"
              checked={me.emailOptIn}
              onChange={(e) => void patch({ emailOptIn: e.target.checked })}
            />{" "}
            Email updates
          </label>
          <button onClick={() => modal("Nations Cup")}>
            {tr("Nations Cup")}
          </button>
          <button onClick={() => modal("Streak")}>{tr("Streak")}</button>
          <button
            onClick={() =>
              api("auth/logout-others", "POST")
                .then(() => toast("Other devices signed out"))
                .catch(report)
            }
          >
            Sign out other devices
          </button>
          <button onClick={() => leave().catch(report)}>
            {tr("Sign out")}
          </button>
          <button className="red" onClick={() => leave(true).catch(report)}>
            {tr("Delete account")}
          </button>
        </>
      ) : (
        <>
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => send(e).catch(report)}
          >
            {create && (
              <>
                <label>
                  {tr("Username")}
                  <input
                    name="username"
                    required
                    pattern="[a-zA-Z0-9_]{3,18}"
                    minLength={3}
                    maxLength={18}
                  />
                </label>
                <p>
                  Pick carefully — usernames can't be changed later. Use
                  letters, numbers or underscores.
                </p>
              </>
            )}
            <label>
              {tr("Email")}
              <input type="email" required name="email" autoComplete="email" />
            </label>
            <label>
              {tr("Password")}
              <input
                type="password"
                required
                minLength={8}
                name="password"
                autoComplete={create ? "new-password" : "current-password"}
              />
            </label>
            {create && (
              <>
                <Country code="IN" />
                <label>
                  <input type="checkbox" name="emailOptIn" /> Email updates
                </label>
              </>
            )}
            <button className="red">
              {tr(create ? "Register" : "Sign in")}
            </button>
          </form>
          <button onClick={() => set(!create)}>
            {tr(create ? "Sign in" : "Create account")}
          </button>
        </>
      )}
    </Modal>
  );
}
export function Archive() {
  return (
    <Modal title="Archive">
      {archive().map((a) => (
        <div key={a.date} className="line">
          <div>
            {a.name}
            <p>
              {a.date} · {a.tagline}
            </p>
          </div>
          <button
            onClick={() => {
              modal();
              game.start(a);
            }}
          >
            Drive
          </button>
        </div>
      ))}
    </Modal>
  );
}
export function Standings() {
  const [date, D] = useState(rallyDate()),
    [platform, P] = useState("all"),
    [tab, T] = useState("verified"),
    [page, N] = useState(1),
    [list, L] = useState<Lap[]>([]);
  useEffect(() => {
    let live = true;
    api<Lap[]>(
      "leaderboard/" +
        date +
        "?tab=" +
        tab +
        "&platform=" +
        platform +
        "&page=" +
        page,
    )
      .then((l) => {
        if (live) L(l);
      })
      .catch(report);
    return () => {
      live = false;
    };
  }, [date, platform, tab, page]);
  const load = (id: string, play: boolean) =>
    api<{ replay: Replay }>("laps/" + id + "/replay")
      .then((x) => (play ? watch(x.replay) : raceGhost(x.replay)))
      .catch(report);
  return (
    <Modal title="Standings" wide>
      <div className="row flex-wrap">
        <select
          value={date}
          onChange={(e) => {
            D(e.target.value);
            N(1);
          }}
        >
          {[stage(), ...archive()].map((a) => (
            <option key={a.date} value={a.date}>
              {a.date} · {a.name}
            </option>
          ))}
        </select>
        {["verified", "all", "mine"].map((t) => (
          <button
            key={t}
            className={tab === t ? "active" : ""}
            onClick={() => {
              T(t);
              N(1);
            }}
          >
            {t === "verified" ? "Verified laps" : t}
          </button>
        ))}
        <button
          onClick={() => {
            P(platform === "all" ? "mobile" : "all");
            N(1);
          }}
        >
          {platform === "all" ? "All devices" : tr("Mobile")}
        </button>
        <button onClick={() => modal("Nations Cup")}>
          {tr("Nations Cup")}
        </button>
      </div>
      {!list.length && (
        <p>
          No times on this board yet. Sign in and finish a ranked lap to post a
          time.
        </p>
      )}
      {list.map((l, i) => (
        <div className="line flex-wrap" key={l.id}>
          <b>
            #{(page - 1) * 25 + i + 1} {flag(l.user.countryCode)}{" "}
            {l.user.username}
          </b>
          <span className="mono">
            {lapTime(l.lapTimeMs)}{" "}
            {l.platform === "mobile" && <small> · {tr("Mobile")}</small>}
          </span>
          <button onClick={() => load(l.id, false)}>{tr("Race ghost")}</button>
          <button onClick={() => load(l.id, true)}>Watch</button>
        </div>
      ))}
      <div className="row">
        <button disabled={page === 1} onClick={() => N(page - 1)}>
          Previous
        </button>
        {page}
        <button disabled={list.length < 25} onClick={() => N(page + 1)}>
          Next
        </button>
      </div>
    </Modal>
  );
}
