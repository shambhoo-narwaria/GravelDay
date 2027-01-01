import { StoryRun, relativeBearingDeg } from "../src/engine/story/StoryRun";
import {
  StoryRadio,
  SPEAKER_PROFILES,
  pickSpeechVoice,
  speakerProfile,
} from "../src/engine/audio/StoryRadio";
import type { FreeRoam } from "../src/engine/freeRoam/FreeRoam";
import { Group } from "three";
import { spawn } from "@gravelday/shared";
import { test, expect } from "vitest";
import { readFileSync } from "node:fs";
import { Streets } from "../src/engine/freeRoam/Navigation";
import { TrafficFlow } from "../src/engine/freeRoam/TrafficFlow";
import { missions, MissionEngine } from "../src/engine/story/MissionEngine";
import {
  resolveMission,
  pointAt,
  weather,
} from "../src/engine/story/StoryRoute";
import { SpecialVehicleAI } from "../src/engine/story/SpecialVehicleAI";
import {
  SaveManager,
  save,
  initialStorySave,
  mergeStorySaves,
  type StorySaveData,
} from "../src/engine/story/SaveManager";
import { UNLOCK_ALL_STORY_MISSIONS } from "../src/engine/story/GameModeManager";
const read = (file: string) =>
  JSON.parse(readFileSync("public/maps/bengaluru/" + file + ".json", "utf8"));
const map = read("manifest"),
  streets = new Streets(read("routes"));
function start(id: number) {
  const run = new MissionEngine(missions[id - 1]);
  run.phase = "ACTIVE";
  return run;
}
test("complete script and connected Northern Bengaluru routes", () => {
  expect(UNLOCK_ALL_STORY_MISSIONS).toBe(false);
  expect(missions.map((m) => m.objectiveType)).toEqual(
    "shakedown fragile_rush escape_pursuit timer_rush shadow_tail rolling_sync near_miss_blitz interceptor_takedown rival_duel finale_intercept".split(
      " ",
    ),
  );
  expect(missions.map((m) => m.atmospherePreset)).toEqual(
    "golden_sunset_clear dusk_clear night_clear night_drizzle night_light_rain midnight_steady_rain late_night_heavy_storm pre_dawn_heavy_storm dawn_clearing_wet sunrise_golden_mist".split(
      " ",
    ),
  );
  for (const [index, m] of missions.entries()) {
    expect(m.id).toBe(index + 1);
    expect(weather[index][1]).toBeGreaterThan(0.6);
    for (const lines of [m.preDrive, m.midDriveTriggers, m.postDrive]) {
      expect(lines.length).toBeGreaterThan(0);
      for (const l of lines) {
        expect([
          "KABIR",
          "KIRAN",
          "ROHAN",
          "VIKRAM",
          "MEERA",
          "UNKNOWN",
        ]).toContain(l.speaker);
        expect(l.text.trim()).toBeTruthy();
      }
    }
    const r = resolveMission(m, streets, map);
    expect(r.length).toBeGreaterThan(2400);
    for (let i = 0; i <= 20; i++) {
      const p = pointAt(r, (r.length * i) / 20);
      expect(Number.isFinite(p.yaw)).toBe(true);
      expect(streets.snap(p)).toBeTruthy();
    }
    const ai = new SpecialVehicleAI(start(m.id), r, new TrafficFlow(streets));
    if (m.id === 1 || m.id === 7)
      expect(ai.actors.length).toBeGreaterThan(
        m.objectiveConfig.targetNearMisses!,
      );
    else expect(ai.actors.length).toBe([0, 0, 2, 0, 1, 0, 0, 2, 1, 1][index]);
  }
}, 20000);
test("objective passes pay once and unlock the next mission", () => {
  for (const m of missions) {
    const run = start(m.id);
    run.gates = 3;
    run.misses = 18;
    run.distance = 45;
    run.kills = 2;
    for (let n = 0; n < 1400 && !run.done; n++)
      run.tick(0.1, 1, 110, true, m.id === 5);
    expect(run.phase, m.code).toBe("OUTRO_WIN");
    const cash = save.data.garage.cash;
    run.finish();
    expect(save.data.garage.cash).toBe(cash);
    expect(save.data.story.highestUnlockedMission).toBe(Math.min(10, m.id + 1));
  }
  expect(save.data.garage.stage2EcuUnlocked).toBe(true);
  expect(save.data.garage.unlockedPresets).toContain("sunrise_golden_mist");
});
test("damage, pursuit, tail, speed and proximity limits", () => {
  for (const id of [1, 7]) {
    const r = start(id);
    r.tick(0.1, 1, 90, true, false);
    expect(r.reason).toBe("objectives");
  }
  const fragile = start(2);
  fragile.hit(1);
  fragile.tick(0.1, 0.1, 60, false, false);
  expect(fragile.reason).toBe("damage");
  for (const id of [3, 5, 9]) {
    const r = start(id);
    r.distance = 4;
    r.tick(6.1, 0.1, 0, false, true);
    expect(r.reason).toBe(
      id === 3 ? "busted" : id === 5 ? "lost_tail" : "lost_duel",
    );
  }
  const escaped = start(3);
  escaped.distance = 181;
  escaped.tick(5.1, 0.2, 145, false, false);
  expect(escaped.phase).toBe("OUTRO_WIN");
  const relay = start(6);
  relay.tick(60, 0.4, 79, false, false);
  expect(relay.sync).toBe(0);
  relay.tick(27, 0.5, 90, false, false);
  relay.hit(0.6);
  expect(relay.sync).toBeCloseTo(5);
  const verified = start(10);
  verified.distance = 18;
  verified.tick(18.1, 0.25, 115, false, false);
  expect(verified.sync).toBe(100);
  expect(verified.done).toBe(false);
  verified.distance = 250;
  verified.tick(10, 0.8, 120, false, true);
  expect(verified.sync).toBe(100);
  verified.tick(5, 1, 120, true, true);
  expect(verified.phase).toBe("OUTRO_WIN");
  const final = start(10);
  final.distance = 55;
  final.tick(19, 0.1, 125, false, false);
  expect(final.sync).toBe(0);
  final.tick(0.1, 1, 90, false, true);
  expect(final.reason).toBe("timeout");
});
test("radio messages expire on simulation time and pause freezes the clock", () => {
  const r = start(1);
  r.gates = 1;
  r.tick(0.1, 0.2, 120, false, false);
  expect(r.radio?.speaker).toBe("ROHAN");
  r.phase = "PAUSED";
  r.tick(10, 0.2, 120, false, false);
  expect(r.elapsed).toBe(0.1);
  r.phase = "ACTIVE";
  r.tick(3.51, 0.2, 120, false, false);
  expect(r.radio).toBeUndefined();
});
test("replay awards new star tiers and respects part prices", () => {
  const s = new SaveManager();
  expect(s.complete(1, 1, 125, 400)).toBe(400);
  expect(s.buy("engine")).toBe(false);
  expect(s.complete(1, 3, 89, 400)).toBe(360);
  expect(s.buy("engine")).toBe(true);
  expect(s.complete(1, 2, 120, 400)).toBe(160);
  expect(s.data.garage.cash).toBe(320);
  expect(s.data.story.missionBestTimesSec[1]).toBe(89);
});

test("story cloud sync merges guest/offline progress, isolates accounts, and handles offline fallback", async () => {
  // Pure merge takes best stars, fastest times, union unlocks, and max upgrades
  const local = initialStorySave();
  local.garage.cash = 900;
  local.garage.upgrades.engine = 1;
  local.story.completedMissions = [1, 2];
  local.story.highestUnlockedMission = 3;
  local.story.missionStars = { 1: 3, 2: 2 };
  local.story.missionBestTimesSec = { 1: 88, 2: 120 };

  const remote = initialStorySave();
  remote.garage.cash = 1400;
  remote.garage.upgrades.brakes = 2;
  remote.garage.stage2EcuUnlocked = true;
  remote.story.completedMissions = [1, 3, 6];
  remote.story.highestUnlockedMission = 7;
  remote.story.missionStars = { 1: 2, 3: 3, 6: 2 };
  remote.story.missionBestTimesSec = { 1: 95, 3: 140, 6: 160 };

  const merged = mergeStorySaves(local, remote);
  expect(merged.story.completedMissions).toEqual([1, 2, 3, 6]);
  expect(merged.story.highestUnlockedMission).toBe(7);
  expect(merged.story.missionStars).toEqual({ 1: 3, 2: 2, 3: 3, 6: 2 });
  expect(merged.story.missionBestTimesSec).toEqual({
    1: 88,
    2: 120,
    3: 140,
    6: 160,
  });
  expect(merged.garage.upgrades).toEqual({
    engine: 1,
    brakes: 2,
    tires: 0,
    suspension: 0,
  });
  expect(merged.garage.stage2EcuUnlocked).toBe(true);

  // Guest plays M01 then signs in -> local save uploads to cloud
  let cloudStore: Record<string, StorySaveData | null> = {};
  let activeUser = "user-a";
  let failNetwork = false;
  const manager = new SaveManager();
  manager.attachCloud({
    async load() {
      if (failNetwork) throw new Error("offline");
      return cloudStore[activeUser] ?? null;
    },
    async save(data) {
      if (failNetwork) throw new Error("offline");
      cloudStore[activeUser] = data;
    },
  });

  manager.complete(1, 3, 91, 400);
  await manager.syncAccount("user-a");
  expect(manager.cloudState).toBe("synced");
  expect(cloudStore["user-a"]?.story.completedMissions).toEqual([1]);
  expect(cloudStore["user-a"]?.garage.cash).toBe(600);

  // Completing M02 pushes automatically to cloud
  manager.complete(2, 2, 118, 550);
  await Promise.resolve();
  await Promise.resolve();
  expect(cloudStore["user-a"]?.story.completedMissions).toEqual([1, 2]);

  // Offline error keeps local data and marks state offline, then syncs on reconnect
  failNetwork = true;
  manager.complete(3, 1, 160, 700);
  await Promise.resolve();
  await Promise.resolve();
  expect(manager.cloudState).toBe("offline");
  expect(manager.data.story.completedMissions).toEqual([1, 2, 3]);

  failNetwork = false;
  await manager.syncAccount("user-a");
  expect(manager.cloudState).toBe("synced");
  expect(cloudStore["user-a"]?.story.completedMissions).toEqual([1, 2, 3]);

  // Signing out resets local state so switching to user-b does not leak user-a data
  await manager.syncAccount(null);
  expect(manager.data.story.completedMissions).toEqual([]);
  expect(manager.data.garage.cash).toBe(0);

  activeUser = "user-b";
  await manager.syncAccount("user-b");
  expect(manager.data.story.completedMissions).toEqual([]);
  expect(cloudStore["user-b"]).toBeUndefined();

  // Free Roam ride switcher gates Custom Matte Coupe behind M10 completion
  expect(manager.setFreeRoamRide("custom_matte_coupe")).toBe(false);
  manager.complete(10, 2, 165, 3000);
  expect(manager.data.garage.equippedCarId).toBe("custom_matte_coupe");
  expect(manager.setFreeRoamRide("main_garage")).toBe(true);
  expect(manager.data.garage.equippedCarId).toBe("main_garage");
  expect(manager.setFreeRoamRide("custom_matte_coupe")).toBe(true);
  expect(manager.data.garage.equippedCarId).toBe("custom_matte_coupe");
});

test("story radio selects character voices, respects toggles/mute, and cancels on stop", () => {
  for (const speaker of ["KABIR", "ROHAN", "MEERA", "VIKRAM", "KIRAN", "UNKNOWN"]) {
    const p = speakerProfile(speaker);
    expect(p).toBe(SPEAKER_PROFILES[speaker]);
    expect(p.chirpHz[0]).toBeGreaterThan(400);
    expect(p.rate).toBeGreaterThan(0.8);
  }

  const fakeVoices = [
    { name: "Microsoft Ravi", lang: "en-IN", default: false },
    { name: "Microsoft Heera", lang: "en-IN", default: false },
    { name: "Google US English Male", lang: "en-US", default: true },
  ] as unknown as SpeechSynthesisVoice[];
  expect(pickSpeechVoice(fakeVoices, true)?.name).toBe("Microsoft Heera");
  expect(pickSpeechVoice(fakeVoices, false)?.name).toBe("Microsoft Ravi");

  const spoken: Array<{ text: string; pitch: number; rate: number; volume: number }> = [];
  let cancels = 0;
  const origSynth = Object.getOwnPropertyDescriptor(globalThis, "speechSynthesis");
  const origUtt = Object.getOwnPropertyDescriptor(
    globalThis,
    "SpeechSynthesisUtterance",
  );
  try {
    class MockUtterance {
      text: string;
      pitch = 1;
      rate = 1;
      volume = 1;
      lang = "";
      voice: SpeechSynthesisVoice | null = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    Object.defineProperty(globalThis, "SpeechSynthesisUtterance", {
      value: MockUtterance,
      configurable: true,
    });
    Object.defineProperty(globalThis, "speechSynthesis", {
      value: {
        getVoices: () => fakeVoices,
        cancel: () => {
          cancels++;
        },
        speak: (u: MockUtterance) => {
          spoken.push({
            text: u.text,
            pitch: u.pitch,
            rate: u.rate,
            volume: u.volume,
          });
        },
      },
      configurable: true,
    });

    const radio = new StoryRadio();
    radio.transmit(
      { speaker: "MEERA", text: "Stay on his door!" },
      { muted: false, master: 0.6, sfx: 0.65, voiceRadio: true },
    );
    expect(spoken).toHaveLength(1);
    expect(spoken[0].text).toBe("Stay on his door!");
    expect(spoken[0].pitch).toBe(SPEAKER_PROFILES.MEERA.pitch);
    expect(radio.isDucking()).toBe(true);

    // Voice off skips speechSynthesis
    radio.transmit(
      { speaker: "VIKRAM", text: "Pull over." },
      { muted: false, master: 0.6, sfx: 0.65, voiceRadio: false },
    );
    expect(spoken).toHaveLength(1);

    // Muted skips speechSynthesis
    radio.transmit(
      { speaker: "ROHAN", text: "Floor it!" },
      { muted: true, master: 0.6, sfx: 0.65, voiceRadio: true },
    );
    expect(spoken).toHaveLength(1);

    // stop() cancels speech and releases audio ducking
    radio.stop();
    expect(cancels).toBeGreaterThanOrEqual(2);
    expect(radio.isDucking()).toBe(false);
  } finally {
    if (origSynth)
      Object.defineProperty(globalThis, "speechSynthesis", origSynth);
    else delete (globalThis as Record<string, unknown>).speechSynthesis;
    if (origUtt)
      Object.defineProperty(globalThis, "SpeechSynthesisUtterance", origUtt);
    else delete (globalThis as Record<string, unknown>).SpeechSynthesisUtterance;
  }
});

test("relative bearing and mission HUD meters guide M05 tailing and M10 upload ring", () => {
  // Yaw 0 faces north (-Z), east is +X (+90 deg), west is -X (-90 deg), south is +Z (180 deg)
  expect(relativeBearingDeg(0, 0, 0, 0, -50)).toBeCloseTo(0);
  expect(relativeBearingDeg(0, 0, 0, 50, 0)).toBeCloseTo(90);
  expect(relativeBearingDeg(0, 0, 0, -50, 0)).toBeCloseTo(-90);
  expect(Math.abs(relativeBearingDeg(0, 0, 0, 0, 50))).toBeCloseTo(180);

  const mockCity = (id: number) => {
    const m = missions[id - 1];
    const route = resolveMission(m, streets, map);
    const flow = new TrafficFlow(streets);
    const car = spawn({ x: 0, z: 0, y: 0, h: 0, bank: 0, width: 10, curve: 0 });
    const city = {
      route,
      progress: 0,
      traffic: { flow },
      root: new Group(),
      car,
      game: {
        audio: { beep() {}, reward() {}, update() {} },
        input: { clear() {} },
        update() {},
      },
    } as unknown as FreeRoam;
    return new StoryRun(m, city, () => {});
  };

  // M05 Shadow Tail: inside 30-110m pocket is "ok", too close / too far is "danger"
  const m05 = mockCity(5);
  m05.distance = 65;
  expect(m05.hudMeter?.tone).toBe("ok");
  expect(m05.hudMeter?.bar?.kind).toBe("zone");
  expect(m05.hudMeter?.bearingDeg).toBeTypeOf("number");
  m05.distance = 18;
  expect(m05.hudMeter?.tone).toBe("danger");
  expect(m05.hudMeter?.label).toContain("BACK OFF");
  m05.distance = 135;
  expect(m05.hudMeter?.tone).toBe("danger");
  expect(m05.hudMeter?.label).toContain("CLOSE IN");

  // M10 Finale Intercept: outside 50m is "warn", inside 50m is "ok", 100% prompts finish
  const m10 = mockCity(10);
  m10.distance = 82;
  m10.sync = 40;
  expect(m10.hudMeter?.tone).toBe("warn");
  expect(m10.hudMeter?.label).toContain("50m");
  m10.distance = 32;
  expect(m10.hudMeter?.tone).toBe("ok");
  expect(m10.hudMeter?.label).toContain("UPLOADING");
  m10.sync = 100;
  expect(m10.hudMeter?.label).toContain("100%");
});

// Replay a centreline trajectory against the live AI, triggers and pass detector.
// This tests objective feasibility independently of steering skill and scene rendering.
test("route simulations can clear all ten missions against the moving actors", () => {
  for (const m of missions) {
    const route = resolveMission(m, streets, map);
    const flow = new TrafficFlow(streets);
    const car = spawn({ x: 0, z: 0, y: 0, h: 0, bank: 0, width: 10, curve: 0 });
    const city = {
      route,
      progress: 0,
      traffic: { flow },
      root: new Group(),
      car,
      game: {
        audio: { beep() {}, reward() {}, update() {} },
        input: { clear() {} },
        update() {},
      },
    } as unknown as FreeRoam;
    const run = new StoryRun(m, city, () => {});
    flow.onPass = () => run.misses++;
    let at = m.id === 3 ? 35 : 0;
    const dt = 1 / 30;
    for (let i = 0; i < 7200 && !run.done; i++) {
      const lead = run.ai.actors[0];
      const speed =
        m.id === 5
          ? Math.max(0, lead.speed + (lead.at - at - 60) * 0.8)
          : m.id === 10
            ? run.sync >= 100
              ? 34
              : Math.min(45, lead.speed + (lead.at - at - 18) * 0.6)
            : m.id === 6
              ? 27
              : m.id === 9
                ? 39
                : 32;
      if (run.phase === "ACTIVE") at = Math.min(at + speed * dt, route.length);
      const p = pointAt(route, at);
      Object.assign(car, {
        x: p.x,
        z: p.z,
        yaw: p.yaw,
        speedMs: speed,
        forwardSpeedKmh: speed * 3.6,
      });
      flow.time += dt;
      flow.prepare(car, new Map(), dt);
      run.step(dt);
    }
    expect(
      run.phase,
      m.code +
        " " +
        run.reason +
        " passes " +
        run.misses +
        " gates " +
        run.gates,
    ).toBe("OUTRO_WIN");
  }
}, 20000);
