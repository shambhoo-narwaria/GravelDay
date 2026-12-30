import { openDB, type DBSchema } from "idb";
import type { Replay, Tuning } from "@gravelday/shared";
export type Clip = {
  id: number;
  stageDate: string;
  stageName: string;
  lapTimeMs: number;
  createdAt: number;
  carId: number;
  paintId: number;
  replayPayload: Replay;
  tuning?: Record<number, Tuning>;
};
interface Library extends DBSchema {
  clips: { key: number; value: Clip };
}
const open = () =>
  openDB<Library>("gravelday", 1, {
    upgrade(db) {
      db.createObjectStore("clips", { keyPath: "id", autoIncrement: true });
    },
  });
export async function saveClip(
  r: Replay,
  stageName: string,
  tuning?: Record<number, Tuning>,
) {
  const db = await open(),
    tx = db.transaction("clips", "readwrite");
  const record = {
    stageDate: r.stageDate,
    stageName,
    lapTimeMs: r.claimedTimeMs,
    createdAt: Date.now(),
    carId: r.carId,
    paintId: r.paintId,
    replayPayload: r,
    tuning,
  };
  await tx.store.add(record as Clip);
  const ids = await tx.store.getAllKeys();
  for (const id of ids.slice(0, -12)) await tx.store.delete(id);
  await tx.done;
  db.close();
}
export async function listClips() {
  const db = await open();
  const list = await db.getAll("clips");
  db.close();
  return list.reverse();
}
