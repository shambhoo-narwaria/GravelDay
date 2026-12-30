import { z } from "zod";
import { archive, rallyDate } from "./track/archive";
export const snapshot = z
  .object({
    tick: z.number().int().min(0).max(180000),
    x: z.number().finite().min(-600).max(600),
    y: z.number().finite().min(-100).max(200),
    z: z.number().finite().min(-600).max(600),
    yaw: z.number().finite(),
    vx: z.number().finite(),
    vz: z.number().finite(),
    steer: z.number().min(-1).max(1),
    brake: z.boolean(),
    handbrake: z.boolean(),
    progress: z.number().min(-100).max(6),
  })
  .strict();
export type Snapshot = z.infer<typeof snapshot>;
export type Peer = {
  id: string;
  username: string;
  countryCode: string;
  carId: number;
  paintId: number;
  ready: boolean;
  bot?: boolean;
};
export type Room = {
  code: string;
  host: string;
  expires: number;
  date: string;
  laps: number;
  players: Peer[];
};
export type Result = { id: string; time: number; coins: number };
export type Message =
  | { type: "queued" }
  | { type: "room_state" | "match_found"; room: Room; you: string }
  | { type: "race_countdown"; start: number; now: number }
  | { type: "race_start" }
  | { type: "peer_state"; id: string; state: Snapshot }
  | { type: "peer_finish"; result: Result }
  | { type: "race_results"; results: Result[] }
  | { type: "error"; error: string };
export const mapDate = z
  .string()
  .date()
  .refine((s) => s === rallyDate() || archive().some((a) => a.date === s));
