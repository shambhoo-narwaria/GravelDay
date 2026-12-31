export type Input = {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: 0 | 1;
  analog?: boolean;
  shift?: -1 | 1;
};
export type Platform = "mobile" | "desktop";
export type Replay = {
  version: 1;
  physicsVersion: typeof import("./physics/vehicleSpecs").PHYSICS_VERSION;
  stageDate: string;
  seed: number;
  tickCount: number;
  claimedTimeMs: number;
  finalHash: string;
  carId: number;
  paintId: number;
  platform: Platform;
  inputs: string;
};
export type Profile = {
  id: string;
  username: string;
  countryCode: string;
  emailOptIn: boolean;
  emailVerified: boolean;
  coins: number;
  activeCarId: number;
  activePaintId: number;
  supporterPack: boolean;
  currentStreak: number;
  longestStreak: number;
  lastStreakDate: string | null;
};
export type Driver = { username: string; countryCode: string };
export type Lap = {
  id: string;
  lapTimeMs: number;
  platform: Platform;
  user: Driver;
  verified: boolean;
  carId: number;
  paintId: number;
  stageDate: string;
};
export type Item = { itemType: "car" | "paint"; itemId: number };
