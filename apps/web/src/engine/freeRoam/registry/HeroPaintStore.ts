import {
  VEHICLE_CONFIGS,
  getDefaultHeroVariant,
  type VehicleVariantSpec,
} from "./vehicleRegistryConfig";

const STORAGE_KEY = "gd.heroPaints.v1";

type PersistedHeroPaints = {
  ownedPaints: string[];
  equippedPaintId: string;
};

export type HeroPaintItem = VehicleVariantSpec & {
  owned: boolean;
  equipped: boolean;
};

function loadState(): PersistedHeroPaints {
  const def = getDefaultHeroVariant().id;
  if (typeof localStorage === "undefined") {
    return { ownedPaints: [def], equippedPaintId: def };
  }
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (!raw || typeof raw !== "object") {
      return { ownedPaints: [def], equippedPaintId: def };
    }
    const validIds = new Set(VEHICLE_CONFIGS.hero_car.variants.map((v) => v.id));
    const owned: string[] = Array.isArray(raw.ownedPaints)
      ? raw.ownedPaints.filter(
          (id: unknown): id is string =>
            typeof id === "string" && validIds.has(id),
        )
      : [];
    if (!owned.includes(def)) owned.unshift(def);
    const equipped =
      typeof raw.equippedPaintId === "string" && owned.includes(raw.equippedPaintId)
        ? raw.equippedPaintId
        : def;
    return { ownedPaints: [...new Set(owned)], equippedPaintId: equipped };
  } catch {
    return { ownedPaints: [def], equippedPaintId: def };
  }
}

function saveState(state: PersistedHeroPaints) {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {}
}

let state = loadState();

export function getHeroPaints(): HeroPaintItem[] {
  return VEHICLE_CONFIGS.hero_car.variants.map((v) => ({
    ...v,
    owned: state.ownedPaints.includes(v.id),
    equipped: state.equippedPaintId === v.id,
  }));
}

export function getEquippedHeroPaint(): VehicleVariantSpec {
  return (
    VEHICLE_CONFIGS.hero_car.variants.find(
      (v) => v.id === state.equippedPaintId,
    ) ?? getDefaultHeroVariant()
  );
}

export function equipHeroPaint(id: string): boolean {
  if (!state.ownedPaints.includes(id)) return false;
  state = { ...state, equippedPaintId: id };
  saveState(state);
  return true;
}

export function buyHeroPaint(
  id: string,
  balance?: number,
): { ok: boolean; cost: number; remaining?: number } {
  const variant = VEHICLE_CONFIGS.hero_car.variants.find((v) => v.id === id);
  if (!variant) return { ok: false, cost: 0 };
  const cost = variant.cost ?? 0;
  if (state.ownedPaints.includes(id)) {
    equipHeroPaint(id);
    return { ok: true, cost: 0, remaining: balance };
  }
  if (balance !== undefined && balance < cost) {
    return { ok: false, cost, remaining: balance };
  }
  state = {
    ownedPaints: [...state.ownedPaints, id],
    equippedPaintId: id,
  };
  saveState(state);
  return {
    ok: true,
    cost,
    remaining: balance !== undefined ? balance - cost : undefined,
  };
}

export function resetHeroPaintStore() {
  const def = getDefaultHeroVariant().id;
  state = { ownedPaints: [def], equippedPaintId: def };
  saveState(state);
}
