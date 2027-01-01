import { cars, paints, type Profile, type Replay } from "@gravelday/shared";
import { game, ui, toast } from "../store";
import {
  save,
  type StoryRewardSummary,
  type StorySaveData,
} from "../engine/story/SaveManager";

function announceStoryRewards(rewards?: StoryRewardSummary) {
  if (!rewards || (!rewards.coins && !rewards.items.length)) return;
  const parts: string[] = [];
  if (rewards.coins > 0) parts.push(`+${rewards.coins} Garage coins`);
  if (rewards.items.length) {
    const names = rewards.items.map((i) =>
      i.itemType === "car" ? cars[i.itemId] : paints[i.itemId]?.[0],
    );
    parts.push("Unlocked " + names.filter(Boolean).join(", "));
  }
  toast("Story milestone · " + parts.join(" · "));
  void api<Profile | null>("auth/me")
    .then((me) => {
      if (me) ui.setState({ me });
    })
    .catch(() => {});
}

save.attachCloud({
  async load() {
    const res = await api<{ save: StorySaveData | null }>("story/save");
    return res.save;
  },
  async save(data) {
    const res = await api<{ rewards?: StoryRewardSummary }>(
      "story/save",
      "PUT",
      data,
    );
    announceStoryRewards(res.rewards);
    return res.rewards;
  },
});

export async function convertStoryCash(cashAmount: number) {
  const synced = await save.flushCloud();
  if (!synced) throw Error("Sync your account online before converting cash");
  const res = await api<{
    save: StorySaveData;
    cashSpent: number;
    coinsAdded: number;
    coins: number;
  }>("story/convert-cash", "POST", { cashAmount });
  save.applyRemoteSave(res.save);
  const me = ui.getState().me;
  if (me) ui.setState({ me: { ...me, coins: res.coins } });
  game?.audio.reward("gate");
  toast(`Converted ₹${res.cashSpent} → +${res.coinsAdded} Garage coins`);
  return res;
}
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
  void save.syncAccount(me?.id ?? null).then(() => {
    if (game) game.update();
  });
  if (game && (game.mode === "home" || game.mode === "garage"))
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
