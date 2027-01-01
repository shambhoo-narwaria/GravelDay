export const upgradeCosts = {
  engine: [600, 1400, 2600],
  brakes: [500, 1200, 2200],
  tires: [550, 1300, 2400],
  suspension: [450, 1000, 1900],
};
export type Part = keyof typeof upgradeCosts;
export const factors = {
  engine: [1, 1.08, 1.16, 1.25],
  brakes: [1, 1.12, 1.24, 1.38],
  tires: [1, 1.1, 1.2, 1.32],
  suspension: [1, 1.1, 1.2, 1.3],
};

export type StorySaveData = {
  schemaVersion: 1;
  garage: {
    cash: number;
    ownedCars: string[];
    equippedCarId: string;
    upgrades: Record<Part, number>;
    stage2EcuUnlocked: boolean;
    unlockedPresets: string[];
  };
  story: {
    highestUnlockedMission: number;
    completedMissions: number[];
    missionStars: Record<number, number>;
    missionBestTimesSec: Record<number, number>;
    storyCompleted: boolean;
  };
};

export type CloudSyncState = "local" | "syncing" | "synced" | "offline";

export type StoryRewardSummary = {
  coins: number;
  items: Array<{ itemType: "car" | "paint"; itemId: number }>;
};

export type StoryCloudAdapter = {
  load: () => Promise<StorySaveData | null>;
  save: (data: StorySaveData) => Promise<StoryRewardSummary | void>;
};

const key = "gd.story.v1";
const ownerKey = "gd.story.owner";

export function initialStorySave(): StorySaveData {
  return {
    schemaVersion: 1,
    garage: {
      cash: 0,
      ownedCars: ["starter_matte_coupe"],
      equippedCarId: "starter_matte_coupe",
      upgrades: { engine: 0, brakes: 0, tires: 0, suspension: 0 },
      stage2EcuUnlocked: false,
      unlockedPresets: [],
    },
    story: {
      highestUnlockedMission: 1,
      completedMissions: [],
      missionStars: {},
      missionBestTimesSec: {},
      storyCompleted: false,
    },
  };
}

export function cloneStorySave(d: StorySaveData): StorySaveData {
  return {
    schemaVersion: 1,
    garage: {
      cash: d.garage.cash,
      ownedCars: [...d.garage.ownedCars],
      equippedCarId: d.garage.equippedCarId,
      upgrades: { ...d.garage.upgrades },
      stage2EcuUnlocked: d.garage.stage2EcuUnlocked,
      unlockedPresets: [...d.garage.unlockedPresets],
    },
    story: {
      highestUnlockedMission: d.story.highestUnlockedMission,
      completedMissions: [...d.story.completedMissions],
      missionStars: { ...d.story.missionStars },
      missionBestTimesSec: { ...d.story.missionBestTimesSec },
      storyCompleted: d.story.storyCompleted,
    },
  };
}

export function parseStorySave(raw: unknown): StorySaveData | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Partial<StorySaveData>;
  if (d.schemaVersion !== 1) return null;
  const g = d.garage as Partial<StorySaveData["garage"]> | undefined;
  const s = d.story as Partial<StorySaveData["story"]> | undefined;
  if (
    !g ||
    !s ||
    !Number.isFinite(g.cash) ||
    (g.cash ?? -1) < 0 ||
    !Array.isArray(g.ownedCars) ||
    g.ownedCars.length === 0 ||
    typeof g.equippedCarId !== "string" ||
    !g.equippedCarId ||
    typeof g.stage2EcuUnlocked !== "boolean" ||
    !Array.isArray(g.unlockedPresets)
  )
    return null;

  const upgrades = {} as Record<Part, number>;
  for (const part of Object.keys(upgradeCosts) as Part[]) {
    const level = g.upgrades?.[part];
    if (!Number.isInteger(level) || level! < 0 || level! > 3) return null;
    upgrades[part] = level!;
  }

  if (
    !Number.isInteger(s.highestUnlockedMission) ||
    s.highestUnlockedMission! < 1 ||
    s.highestUnlockedMission! > 10 ||
    !Array.isArray(s.completedMissions) ||
    !s.missionStars ||
    typeof s.missionStars !== "object" ||
    !s.missionBestTimesSec ||
    typeof s.missionBestTimesSec !== "object" ||
    typeof s.storyCompleted !== "boolean"
  )
    return null;

  const completed = Array.from(
    new Set(
      s.completedMissions.filter(
        (id): id is number => Number.isInteger(id) && id >= 1 && id <= 10,
      ),
    ),
  ).sort((a, b) => a - b);

  const missionStars: Record<number, number> = {};
  for (const [k, v] of Object.entries(s.missionStars)) {
    const id = Number(k);
    if (
      Number.isInteger(id) &&
      id >= 1 &&
      id <= 10 &&
      Number.isInteger(v) &&
      v >= 1 &&
      v <= 3
    )
      missionStars[id] = v;
  }

  const missionBestTimesSec: Record<number, number> = {};
  for (const [k, v] of Object.entries(s.missionBestTimesSec)) {
    const id = Number(k);
    if (
      Number.isInteger(id) &&
      id >= 1 &&
      id <= 10 &&
      Number.isFinite(v) &&
      v >= 0
    )
      missionBestTimesSec[id] = v;
  }

  return {
    schemaVersion: 1,
    garage: {
      cash: Math.round(g.cash!),
      ownedCars: Array.from(
        new Set(g.ownedCars.filter((c): c is string => typeof c === "string" && !!c)),
      ),
      equippedCarId: g.equippedCarId,
      upgrades,
      stage2EcuUnlocked: g.stage2EcuUnlocked,
      unlockedPresets: Array.from(
        new Set(
          g.unlockedPresets.filter((p): p is string => typeof p === "string" && !!p),
        ),
      ),
    },
    story: {
      highestUnlockedMission: s.highestUnlockedMission!,
      completedMissions: completed,
      missionStars,
      missionBestTimesSec,
      storyCompleted: s.storyCompleted,
    },
  };
}

export function isFreshStorySave(d: StorySaveData): boolean {
  return (
    d.story.completedMissions.length === 0 &&
    d.story.highestUnlockedMission === 1 &&
    !d.story.storyCompleted &&
    d.garage.cash === 0 &&
    !d.garage.stage2EcuUnlocked &&
    d.garage.unlockedPresets.length === 0 &&
    Object.values(d.garage.upgrades).every((v) => v === 0)
  );
}

function upgradeSum(d: StorySaveData): number {
  return (
    d.garage.upgrades.engine +
    d.garage.upgrades.brakes +
    d.garage.upgrades.tires +
    d.garage.upgrades.suspension
  );
}

function savesEqual(a: StorySaveData, b: StorySaveData): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function mergeStorySaves(
  local: StorySaveData,
  remote: StorySaveData,
): StorySaveData {
  if (isFreshStorySave(remote)) return cloneStorySave(local);
  if (isFreshStorySave(local)) return cloneStorySave(remote);
  if (savesEqual(local, remote)) return cloneStorySave(remote);

  const completedMissions = Array.from(
    new Set([...local.story.completedMissions, ...remote.story.completedMissions]),
  ).sort((a, b) => a - b);

  const missionStars: Record<number, number> = {};
  const missionBestTimesSec: Record<number, number> = {};
  for (let id = 1; id <= 10; id++) {
    const ls = local.story.missionStars[id];
    const rs = remote.story.missionStars[id];
    if (ls || rs) missionStars[id] = Math.max(ls || 0, rs || 0);
    const lt = local.story.missionBestTimesSec[id];
    const rt = remote.story.missionBestTimesSec[id];
    if (lt !== undefined && rt !== undefined)
      missionBestTimesSec[id] = Math.min(lt, rt);
    else if (lt !== undefined) missionBestTimesSec[id] = lt;
    else if (rt !== undefined) missionBestTimesSec[id] = rt;
  }

  const storyCompleted =
    local.story.storyCompleted || remote.story.storyCompleted;
  const stage2EcuUnlocked =
    local.garage.stage2EcuUnlocked || remote.garage.stage2EcuUnlocked;
  const ownedCars = Array.from(
    new Set([
      ...local.garage.ownedCars,
      ...remote.garage.ownedCars,
      ...(storyCompleted ? ["custom_matte_coupe"] : []),
    ]),
  );
  const unlockedPresets = Array.from(
    new Set([
      ...local.garage.unlockedPresets,
      ...remote.garage.unlockedPresets,
      ...(storyCompleted
        ? ["sunrise_golden_mist", "story_complete_badge"]
        : []),
    ]),
  );

  const upgrades: Record<Part, number> = {
    engine: Math.max(local.garage.upgrades.engine, remote.garage.upgrades.engine),
    brakes: Math.max(local.garage.upgrades.brakes, remote.garage.upgrades.brakes),
    tires: Math.max(local.garage.upgrades.tires, remote.garage.upgrades.tires),
    suspension: Math.max(
      local.garage.upgrades.suspension,
      remote.garage.upgrades.suspension,
    ),
  };

  const localUpgrades = upgradeSum(local);
  const remoteUpgrades = upgradeSum(remote);
  const cash =
    remoteUpgrades > localUpgrades
      ? remote.garage.cash
      : localUpgrades > remoteUpgrades
        ? local.garage.cash
        : Math.max(local.garage.cash, remote.garage.cash);

  const maxCompleted = completedMissions.length
    ? Math.min(10, Math.max(...completedMissions) + 1)
    : 1;
  const highestUnlockedMission = Math.max(
    local.story.highestUnlockedMission,
    remote.story.highestUnlockedMission,
    maxCompleted,
  );

  const equippedCarId = storyCompleted
    ? "custom_matte_coupe"
    : remote.story.completedMissions.length >=
        local.story.completedMissions.length
      ? remote.garage.equippedCarId
      : local.garage.equippedCarId;

  return {
    schemaVersion: 1,
    garage: {
      cash,
      ownedCars,
      equippedCarId,
      upgrades,
      stage2EcuUnlocked,
      unlockedPresets,
    },
    story: {
      highestUnlockedMission,
      completedMissions,
      missionStars,
      missionBestTimesSec,
      storyCompleted,
    },
  };
}

export class SaveManager {
  data: StorySaveData = initialStorySave();
  unsaved = false;
  cloudState: CloudSyncState = "local";
  private userId: string | null = null;
  private cloud?: StoryCloudAdapter;
  private listeners = new Set<() => void>();
  private dirty = false;
  private pushing = false;
  private pushQueued = false;
  private syncEpoch = 0;

  constructor() {
    try {
      const parsed = parseStorySave(
        JSON.parse(localStorage.getItem(key) || "null"),
      );
      if (parsed) this.data = parsed;
    } catch {}
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit() {
    for (const listener of this.listeners) listener();
  }

  attachCloud(adapter?: StoryCloudAdapter) {
    this.cloud = adapter;
  }

  private readOwner(): string | null {
    try {
      return localStorage.getItem(ownerKey) || null;
    } catch {
      return null;
    }
  }

  private writeOwner(owner: string | null) {
    try {
      if (owner) localStorage.setItem(ownerKey, owner);
      else localStorage.removeItem(ownerKey);
    } catch {}
  }

  persist() {
    try {
      localStorage.setItem(key, JSON.stringify(this.data));
      this.unsaved = false;
    } catch {
      this.unsaved = true;
    }
  }

  async syncAccount(userId: string | null, force = false): Promise<void> {
    if (!userId) {
      const wasSignedIn = this.userId !== null;
      this.syncEpoch++;
      this.userId = null;
      this.dirty = false;
      this.pushQueued = false;
      this.cloudState = "local";
      if (wasSignedIn) {
        this.data = initialStorySave();
        this.writeOwner(null);
        this.persist();
      }
      this.emit();
      return;
    }

    if (
      !force &&
      this.userId === userId &&
      this.cloudState === "synced" &&
      !this.dirty
    )
      return;

    const epoch = ++this.syncEpoch;
    this.userId = userId;
    if (!this.cloud) {
      this.cloudState = "local";
      this.emit();
      return;
    }

    this.cloudState = "syncing";
    this.emit();

    try {
      const remoteRaw = await this.cloud.load();
      if (epoch !== this.syncEpoch) return;

      const remote = remoteRaw ? parseStorySave(remoteRaw) : null;
      const storedOwner = this.readOwner();
      const canMergeLocal = !storedOwner || storedOwner === userId;

      let next: StorySaveData;
      let needsUpload = false;

      if (remote) {
        next = canMergeLocal
          ? mergeStorySaves(this.data, remote)
          : cloneStorySave(remote);
        needsUpload = !savesEqual(next, remote);
      } else {
        next = canMergeLocal ? cloneStorySave(this.data) : initialStorySave();
        needsUpload = !isFreshStorySave(next);
      }

      this.data = next;
      this.writeOwner(userId);
      this.persist();

      if (needsUpload) {
        await this.cloud.save(cloneStorySave(this.data));
        if (epoch !== this.syncEpoch) return;
      }

      this.dirty = false;
      this.cloudState = "synced";
      this.emit();
    } catch {
      if (epoch !== this.syncEpoch) return;
      this.dirty = true;
      this.cloudState = "offline";
      this.emit();
    }
  }

  private queueCloudPush() {
    if (!this.userId || !this.cloud) return;
    if (this.pushing) {
      this.pushQueued = true;
      return;
    }
    void this.flushCloudPush();
  }

  private async flushCloudPush() {
    if (!this.userId || !this.cloud) return;
    const epoch = this.syncEpoch;
    this.pushing = true;
    this.cloudState = "syncing";
    this.emit();

    try {
      do {
        this.pushQueued = false;
        const snapshot = cloneStorySave(this.data);
        await this.cloud.save(snapshot);
        if (epoch !== this.syncEpoch) return;
      } while (this.pushQueued);

      this.dirty = false;
      this.cloudState = "synced";
    } catch {
      if (epoch !== this.syncEpoch) return;
      this.dirty = true;
      this.cloudState = "offline";
    } finally {
      this.pushing = false;
      if (epoch === this.syncEpoch) this.emit();
    }
  }

  async flushCloud(): Promise<boolean> {
    if (!this.userId || !this.cloud) return false;
    if (!this.dirty && !this.pushing) return true;
    if (this.pushing) {
      this.pushQueued = true;
      while (this.pushing) {
        await new Promise((r) => setTimeout(r, 15));
      }
      return this.cloudState === "synced";
    }
    await this.flushCloudPush();
    return this.cloudState === "synced";
  }

  applyRemoteSave(next: StorySaveData) {
    const parsed = parseStorySave(next);
    if (!parsed) return;
    this.data = parsed;
    this.persist();
    this.dirty = false;
    if (this.userId) this.cloudState = "synced";
    this.emit();
  }

  setFreeRoamRide(mode: "custom_matte_coupe" | "main_garage") {
    if (mode === "custom_matte_coupe" && !this.data.story.storyCompleted)
      return false;
    if (this.data.garage.equippedCarId === mode) return true;
    this.data.garage.equippedCarId = mode;
    this.persist();
    this.dirty = true;
    this.emit();
    this.queueCloudPush();
    return true;
  }

  buy(part: Part) {
    const g = this.data.garage,
      price = upgradeCosts[part][g.upgrades[part]];
    if (price === undefined || g.cash < price) return false;
    g.cash -= price;
    g.upgrades[part]++;
    this.persist();
    this.dirty = true;
    this.emit();
    this.queueCloudPush();
    return true;
  }

  complete(id: number, stars: number, time: number, base: number) {
    const { story: s, garage: g } = this.data,
      old = s.missionStars[id] || 0;
    const reward = Math.round(
      base * ((old ? 0.4 : 1) + Math.max(0, stars - Math.max(1, old)) * 0.25),
    );
    g.cash += reward;
    s.missionStars[id] = Math.max(old, stars);
    s.missionBestTimesSec[id] = Math.min(
      time,
      s.missionBestTimesSec[id] ?? Infinity,
    );
    if (!old) {
      s.completedMissions.push(id);
      s.completedMissions.sort((a, b) => a - b);
    }
    s.highestUnlockedMission = Math.max(
      s.highestUnlockedMission,
      Math.min(10, id + 1),
    );
    if (id === 6) g.stage2EcuUnlocked = true;
    if (id === 10) {
      s.storyCompleted = true;
      g.equippedCarId = "custom_matte_coupe";
      if (!g.ownedCars.includes(g.equippedCarId))
        g.ownedCars.push(g.equippedCarId);
      g.unlockedPresets = ["sunrise_golden_mist", "story_complete_badge"];
    }
    this.persist();
    this.dirty = true;
    this.emit();
    this.queueCloudPush();
    return reward;
  }
}

export const save = new SaveManager();
