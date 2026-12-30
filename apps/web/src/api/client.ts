import type { Profile, Replay } from "@gravelday/shared";
import { game, ui, toast } from "../store";
export async function api<T>(
  path: string,
  method = "GET",
  data?: unknown,
): Promise<T> {
  let res: Response;
  if (!navigator.onLine) {
    ui.setState({ offline: true });
    throw Error("Timing offline");
  }
  try {
    res = await fetch("/api/" + path, {
      method,
      headers: data ? { "Content-Type": "application/json" } : {},
      body: data ? JSON.stringify(data) : undefined,
      signal: AbortSignal.timeout(8000),
    });
    if (res.status >= 500) throw Error();
  } catch {
    ui.setState({ offline: true });
    throw Error("Timing offline");
  }
  ui.setState({ offline: false });
  const result = await res.json();
  if (!res.ok) throw Error(result.error || "Request failed");
  return result as T;
}
export const report = (e: unknown) =>
  toast(e instanceof Error ? e.message : "Request failed");
export function setMe(me: Profile | null) {
  ui.setState({ me });
  if (game.mode === "home" || game.mode === "garage")
    game.equip(me?.activeCarId ?? 0, me?.activePaintId ?? 1);
}
export async function refresh() {
  setMe(await api<Profile | null>("auth/me"));
}
export async function submit(r: Replay) {
  const lap = await api<{ coins: number }>("laps", "POST", r);
  toast("Verified lap  •  +" + lap.coins + " coins");
  await refresh();
}
