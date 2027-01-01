import { t as tr } from "../i18n";
import { memo, useState, useEffect, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Coins,
  Eye,
  EyeOff,
  Shuffle,
} from "lucide-react";
import {
  archive,
  stage,
  rallyDate,
  lapTime,
  flag,
  countries,
  paints,
  type Lap,
  type Replay,
  type Profile,
} from "@gravelday/shared";
import { api, report, setMe } from "../api/client";
import { game, ui, modal, toast } from "../store";
import { Modal } from "./common";
import { raceGhost, watch } from "./ReplayControls";
import "./account.css";

const DRIVER_PREFIXES = [
  "ApexDriver",
  "TurboPulse",
  "NightRider",
  "DriftKing",
  "VelocityGT",
  "RallyAce",
  "RedlinePro",
  "RoadRunner",
  "GravelFox",
  "TrackStar",
];
const QUICK_FLAGS = ["IN", "US", "GB", "DE", "JP", "AU"] as const;
const STARTER_PAINTS = [1, 0] as const;

function randomDriverName() {
  const base =
    DRIVER_PREFIXES[Math.floor(Math.random() * DRIVER_PREFIXES.length)];
  const num = 10 + Math.floor(Math.random() * 89);
  return `${base}_${num}`.slice(0, 18);
}
function quickSuggestions() {
  const set = new Set<string>();
  while (set.size < 3) set.add(randomDriverName());
  return [...set];
}
function detectCountry() {
  const part = navigator.language?.split("-")[1]?.toUpperCase();
  return part && countries.includes(part) ? part : "IN";
}
const names = new Intl.DisplayNames([navigator.language], { type: "region" });
export const country = (c: string) =>
  flag(c) + " " + (names.of(c) ?? c) + " (" + c + ")";
const COUNTRY_OPTIONS = countries.map((c) => ({ code: c, label: country(c) }));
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
        value={code}
        onChange={(e) => onChange?.(e.target.value)}
      >
        {COUNTRY_OPTIONS.map((c) => (
          <option key={c.code} value={c.code}>
            {c.label}
          </option>
        ))}
      </select>
    </label>
  );
}
export const Account = memo(function Account({
  welcome = false,
}: {
  welcome?: boolean;
}) {
  const [mode, setMode] = useState<"new" | "signin">(
      welcome ? "new" : "signin",
    ),
    [step, setStep] = useState<1 | 2 | 3>(1),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [token, setToken] = useState(""),
    [suggestions, setSuggestions] = useState(quickSuggestions),
    [username, setUsername] = useState(() =>
      welcome ? randomDriverName() : "",
    ),
    [countryCode, setCountryCode] = useState(detectCountry),
    [paintId, setPaintId] = useState<number>(1),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [emailOptIn, setEmailOptIn] = useState(false),
    [showPass, setShowPass] = useState(false),
    me = ui((s) => s.me);

  function dismissGuest() {
    try {
      sessionStorage.setItem("gd.welcomeSeen", "1");
    } catch {}
    modal();
  }

  function pickPaint(id: number) {
    setPaintId(id);
    if (game.mode === "home" || game.mode === "garage") game.equip(0, id);
  }

  async function submitSignIn(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await api<Profile>("auth/login", "POST", {
        email: email.trim(),
        password,
      });
      setMe(res);
      try {
        sessionStorage.setItem("gd.welcomeSeen", "1");
      } catch {}
      toast(`Welcome back, ${res.username}!`);
      modal();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }

  async function submitRegister(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await api<Profile & { verificationRequired?: boolean }>(
        "auth/register",
        "POST",
        {
          username: username.trim(),
          email: email.trim(),
          password,
          countryCode,
          emailOptIn,
        },
      );
      if (res.verificationRequired) {
        setNotice("License created — please verify your email before signing in.");
        setMode("signin");
        return;
      }
      let finalProfile: Profile = res;
      if (paintId !== res.activePaintId) {
        try {
          finalProfile = await api<Profile>("garage/equip", "PATCH", {
            carId: 0,
            paintId,
          });
        } catch {}
      }
      setMe(finalProfile);
      try {
        sessionStorage.setItem("gd.welcomeSeen", "1");
      } catch {}
      game.audio.reward("gate");
      toast(`License issued, ${finalProfile.username}! 400 coins ready.`);
      modal();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Request failed";
      setError(msg);
      if (/username/i.test(msg)) setStep(1);
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !token.trim()) return;
    setBusy(true);
    setError("");
    try {
      const updated = await api<Profile>("auth/verify-email", "POST", {
        token: token.trim(),
      });
      setMe(updated);
      setToken("");
      toast("Email verified");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed");
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await api<{ ok: boolean; alreadyVerified?: boolean }>(
        "auth/resend-verification",
        "POST",
      );
      toast(
        res.alreadyVerified
          ? "Email is already verified"
          : "Verification email sent",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setBusy(false);
    }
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
  const userValid = /^[a-zA-Z0-9_]{3,18}$/.test(username.trim());
  const passValid = password.length >= 8;
  const activePaint = paints[paintId] ?? paints[1];

  return (
    <Modal
      title={
        me?.username ?? (mode === "new" ? "Driver Pass" : tr("Sign in"))
      }
    >
      {me ? (
        <>
          <h3>{me.coins} coins</h3>
          {me.emailVerified ? (
            <p>Email verified</p>
          ) : (
            <div className="flex flex-col gap-2">
              <p>Email not verified yet.</p>
              {error && (
                <p className="pass-error" role="alert">
                  {error}
                </p>
              )}
              <form className="row" onSubmit={(e) => void verify(e)}>
                <input
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="Paste verification code"
                  aria-label="Verification code"
                />
                <button disabled={busy || !token.trim()}>Verify</button>
              </form>
              <button disabled={busy} onClick={() => void resend()}>
                Resend verification email
              </button>
            </div>
          )}
          <Country
            code={me.countryCode}
            onChange={(code) => void patch({ countryCode: code })}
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
      ) : mode === "signin" ? (
        <div className="driver-pass">
          <div className="pass-topbar">
            <h3 className="step-heading">Welcome back, Driver</h3>
            <button
              type="button"
              className="pass-switch"
              disabled={busy}
              onClick={() => {
                setMode("new");
                setStep(1);
                if (!username) setUsername(randomDriverName());
                setError("");
                setNotice("");
              }}
            >
              New Driver
            </button>
          </div>
          <p className="step-sub">
            Sign in to load your garage, streaks, and verified lap records.
          </p>
          {notice && (
            <p className="pass-status" role="status">
              {notice}
            </p>
          )}
          {error && (
            <p className="pass-error" role="alert">
              {error}
            </p>
          )}
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => void submitSignIn(e)}
          >
            <label>
              {tr("Email")}
              <input
                type="email"
                required
                name="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                placeholder="you@example.com"
              />
            </label>
            <label>
              {tr("Password")}
              <div className="pass-field">
                <input
                  type={showPass ? "text" : "password"}
                  required
                  minLength={8}
                  name="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  placeholder="Your password"
                />
                <button
                  type="button"
                  className="field-btn"
                  title={showPass ? "Hide password" : "Show password"}
                  aria-label={showPass ? "Hide password" : "Show password"}
                  onClick={() => setShowPass(!showPass)}
                >
                  {showPass ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </label>
            <button className="red pass-cta" disabled={busy}>
              {busy ? tr("Sign in") + "…" : tr("Sign in")}
            </button>
          </form>
          <button
            type="button"
            className="pass-guest"
            disabled={busy}
            onClick={dismissGuest}
          >
            Skip &amp; Drive as Guest
          </button>
        </div>
      ) : (
        <div className="driver-pass">
          <div className="pass-topbar">
            <div className="pass-stepper" aria-label={`Step ${step} of 3`}>
              {(
                [
                  [1, "Name"],
                  [2, "Style"],
                  [3, "Save"],
                ] as const
              ).map(([n, label]) => (
                <button
                  key={n}
                  type="button"
                  disabled={busy || (n > step && (n === 2 ? !userValid : true))}
                  onClick={() => {
                    if (n < step) setStep(n);
                  }}
                  className={
                    "pass-step-pill" +
                    (n === step ? " active" : n < step ? " done" : "")
                  }
                >
                  {n} <span>{label}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="pass-switch"
              disabled={busy}
              onClick={() => {
                setMode("signin");
                setError("");
                setNotice("");
              }}
            >
              Sign in
            </button>
          </div>

          {/* Live visual Driver License card */}
          <div className="license-card">
            <div
              className="license-stripe"
              style={{
                background: `linear-gradient(90deg, ${activePaint[1]}, ${activePaint[2]})`,
              }}
            />
            <div className="license-head">
              <span>GRAVELDAY · DRIVER LICENSE</span>
              <span className={"license-pill" + (step === 3 ? " ready" : "")}>
                {step === 3 ? "READY" : `STEP ${step} OF 3`}
              </span>
            </div>
            <div className="license-main">
              <span className="license-name">
                {username.trim() || "YOUR_NAME"}
              </span>
              <span className="license-flag">
                {flag(countryCode)} {countryCode}
              </span>
            </div>
            <div className="license-foot">
              <span>{activePaint[0]}</span>
              <span className="license-coins">
                <Coins size={14} /> 400 Coins
              </span>
            </div>
          </div>

          {error && (
            <p className="pass-error" role="alert">
              {error}
            </p>
          )}

          {step === 1 && (
            <>
              <div className="step-header">
                <h3 className="step-heading">Pick your driver name</h3>
                <p className="step-sub">
                  Shown on your license and leaderboards. Type your own or tap a
                  suggestion below.
                </p>
              </div>
              <label>
                Driver name
                <div className="pass-field">
                  <input
                    name="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    pattern="[a-zA-Z0-9_]{3,18}"
                    minLength={3}
                    maxLength={18}
                    placeholder="e.g. ApexDriver_24"
                  />
                  <button
                    type="button"
                    className="field-btn"
                    title="Shuffle driver name"
                    aria-label="Shuffle driver name"
                    onClick={() => {
                      const next = randomDriverName();
                      setUsername(next);
                      setSuggestions(quickSuggestions());
                    }}
                  >
                    <Shuffle size={15} />
                  </button>
                </div>
              </label>
              <div className="pass-hint">
                <span>3–18 letters, numbers, or underscores</span>
                {username && (
                  <span className={userValid ? "ok" : ""}>
                    {userValid ? "Looks good ✓" : "Too short"}
                  </span>
                )}
              </div>
              <div className="chip-label">Quick picks</div>
              <div className="chip-row" aria-label="Suggested driver names">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={
                      "pick-chip" + (username === s ? " selected" : "")
                    }
                    onClick={() => setUsername(s)}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="red pass-cta"
                disabled={!userValid}
                onClick={() => {
                  setError("");
                  setStep(2);
                }}
              >
                Continue to Paint &amp; Flag <ArrowRight size={16} />
              </button>
              <button
                type="button"
                className="pass-guest"
                onClick={dismissGuest}
              >
                Skip &amp; Drive as Guest
              </button>
            </>
          )}

          {step === 2 && (
            <>
              <div className="step-header">
                <h3 className="step-heading">Style your car &amp; country</h3>
                <p className="step-sub">
                  Tap a starter paint to preview it live on your car, then
                  choose your flag.
                </p>
              </div>
              <div className="paint-grid">
                {STARTER_PAINTS.map((id) => {
                  const [name, primary, accent] = paints[id];
                  return (
                    <button
                      key={id}
                      type="button"
                      className={
                        "paint-card" + (paintId === id ? " selected" : "")
                      }
                      onClick={() => pickPaint(id)}
                    >
                      <span
                        className="paint-orb"
                        style={{
                          background: `linear-gradient(135deg, ${primary} 55%, ${accent} 100%)`,
                        }}
                      />
                      <span>
                        <strong>{name}</strong>
                        <small>{paintId === id ? "Selected" : "Tap to preview"}</small>
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="chip-label">Country flag</div>
              <div className="chip-row" aria-label="Quick countries">
                {QUICK_FLAGS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={
                      "pick-chip" + (countryCode === c ? " selected" : "")
                    }
                    onClick={() => setCountryCode(c)}
                  >
                    {flag(c)} {c}
                  </button>
                ))}
              </div>
              <Country code={countryCode} onChange={setCountryCode} />
              <div className="pass-nav">
                <button
                  type="button"
                  className="pass-back"
                  onClick={() => setStep(1)}
                >
                  <ArrowLeft size={15} /> Back
                </button>
                <button
                  type="button"
                  className="red pass-cta"
                  onClick={() => {
                    setError("");
                    setStep(3);
                  }}
                >
                  Continue to Save <ArrowRight size={16} />
                </button>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div className="step-header">
                <h3 className="step-heading">Save your Driver License</h3>
                <p className="step-sub">
                  Add your email and a password to claim 400 starter coins and
                  save your progress.
                </p>
              </div>
              <form
                className="flex flex-col gap-3"
                onSubmit={(e) => void submitRegister(e)}
              >
                <label>
                  {tr("Email")}
                  <input
                    type="email"
                    required
                    name="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    placeholder="you@example.com"
                  />
                </label>
                <label>
                  {tr("Password")}
                  <div className="pass-field">
                    <input
                      type={showPass ? "text" : "password"}
                      required
                      minLength={8}
                      name="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="new-password"
                      placeholder="At least 8 characters"
                    />
                    <button
                      type="button"
                      className="field-btn"
                      title={showPass ? "Hide password" : "Show password"}
                      aria-label={showPass ? "Hide password" : "Show password"}
                      onClick={() => setShowPass(!showPass)}
                    >
                      {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </label>
                {password.length > 0 && (
                  <div className="pass-hint">
                    <span>Minimum 8 characters</span>
                    <span className={passValid ? "ok" : ""}>
                      {passValid ? "Ready ✓" : `${8 - password.length} more`}
                    </span>
                  </div>
                )}
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={emailOptIn}
                    onChange={(e) => setEmailOptIn(e.target.checked)}
                  />
                  Email updates
                </label>
                <div className="pass-nav">
                  <button
                    type="button"
                    className="pass-back"
                    disabled={busy}
                    onClick={() => setStep(2)}
                  >
                    <ArrowLeft size={15} /> Back
                  </button>
                  <button className="red pass-cta" disabled={busy}>
                    {busy ? "Issuing…" : "Claim License & Drive"}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      )}
    </Modal>
  );
});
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
