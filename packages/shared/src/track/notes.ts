import type { TrackData } from "./schema";
import { angle } from "../prng";
export type PaceNote = { at: number; right: boolean; sharp: boolean };
// Measure total heading change over 40 m, then suppress nearby peaks on the same bend.
export function paceNotes(t: TrackData): PaceNote[] {
  const n = t.points.length,
    ds = t.length / n,
    r = Math.max(1, Math.round(20 / ds));
  const turns = t.points.map((_, i) =>
    angle(t.points[(i + r) % n].h - t.points[(i + n - r) % n].h),
  );
  const notes: PaceNote[] = [];
  for (let i = 0; i < n; i++) {
    const turn = turns[i],
      size = Math.abs(turn);
    if (
      size < 0.39 ||
      size < Math.abs(turns[(i + 1) % n]) ||
      size <= Math.abs(turns[(i + n - 1) % n])
    )
      continue;
    const at = i * ds,
      last = notes.at(-1);
    if (last && at - last.at < 52) {
      if (size <= Math.abs(turns[Math.round(last.at / ds)])) continue;
      notes.pop();
    }
    notes.push({ at, right: turn > 0, sharp: size >= 0.78 });
  }
  return notes;
}
export function upcoming(notes: PaceNote[], metres: number, speed: number) {
  const note = notes.find((x) => x.at > metres + 6);
  if (!note || note.at - metres > Math.max(55, speed * 0.85)) return;
  return { ...note, metres: Math.ceil((note.at - metres) / 5) * 5 };
}
