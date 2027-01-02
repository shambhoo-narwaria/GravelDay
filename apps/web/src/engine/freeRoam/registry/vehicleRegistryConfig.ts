export const VEHICLE_TYPES = [
  "hero_car",
  "car",
  "bus",
  "auto",
  "bike",
  "scooter",
] as const;
export type VehicleTypeId = (typeof VEHICLE_TYPES)[number];

export const AMBIENT_VEHICLE_TYPES = [
  "car",
  "bus",
  "auto",
  "bike",
  "scooter",
] as const;
export type AmbientVehicleTypeId = (typeof AMBIENT_VEHICLE_TYPES)[number];

export const DRIVER_TYPES = ["city_girl", "city_boy"] as const;
export type DriverTypeId = (typeof DRIVER_TYPES)[number];

export type PoseType =
  | "car_seat"
  | "bus_seat"
  | "auto_seat"
  | "bike_straddle"
  | "scooter_seat";

export type TextureMode =
  | "solid_pbr"
  | "preserve_original"
  | "neutral_tint"
  | "strip_albedo_keep_maps"
  | "atlas_warning";

export type Vec3Tuple = readonly [number, number, number];

export type MaterialSlotMapping = {
  primary: readonly string[];
  secondary: readonly string[];
  accent: readonly string[];
  ignored: readonly string[];
};

export type DriverSeatSpec = {
  position: Vec3Tuple;
  rotation: Vec3Tuple;
  scale: number;
  poseType: PoseType;
  driveSide: "RHD" | "LHD" | "CENTER";
  note?: string;
};

export type VehicleVariantSpec = {
  id: string;
  label: string;
  primary: string;
  secondary?: string;
  accent?: string;
  metalness: number;
  roughness: number;
  spawnWeight?: number;
  cost?: number;
  isDefault?: boolean;
  textureModeOverride?: TextureMode;
};

export type VehicleRegistryEntry = {
  id: VehicleTypeId;
  label: string;
  filePath: string;
  desktopFilePath?: string;
  targetLength: number;
  approxWidth: number;
  approxHeight: number;
  rotationOffsetY: number;
  enclosed: boolean;
  allowInAmbientTraffic: boolean;
  textureMode: TextureMode;
  atlasWarning: boolean;
  polyBudgetAlert?: string;
  materialSlots: MaterialSlotMapping;
  driverSeat: DriverSeatSpec;
  entryExitPoint: { position: Vec3Tuple };
  driverGenderWeights: Record<DriverTypeId, number>;
  variants: readonly VehicleVariantSpec[];
  zoneWeightOverrides?: Record<string, Readonly<Record<string, number>>>;
};

export type DriverRegistryEntry = {
  id: DriverTypeId;
  label: string;
  filePath: string;
  textureSourcePath: string;
  targetHeight: number;
  rotationOffsetY: number;
  poseMode: "procedural_mixamo";
};

export const MATERIAL_HEURISTICS = {
  ignore: [
    "tire",
    "tyre",
    "wheel",
    "rim",
    "rubber",
    "glass",
    "window",
    "windshield",
    "windscreen",
    "light",
    "lamp",
    "headlight",
    "taillight",
    "brake",
    "blink",
    "indicator",
    "emissive",
    "glow",
    "chrome",
    "exhaust",
    "mirror",
    "plate",
    "number",
    "interior",
    "seat",
    "dash",
    "steering",
    "grille",
    "grill",
    "engine",
    "undercarriage",
    "chassis_dark",
    "black_plastic",
    "leather",
    "carpet",
    "carbon",
    "plastic_gray",
    "metal_gray",
    "dodgerblue",
  ] as const,
  primary: [
    "body_color",
    "body",
    "paint",
    "carpaint",
    "car_paint",
    "exterior",
    "shell",
    "fairing",
    "tank",
    "frame_paint",
    "panel",
    "metal_body",
    "main",
  ] as const,
  secondary: [
    "canopy",
    "roof",
    "top",
    "stripe",
    "livery",
    "secondary",
    "trim_paint",
    "accent_body",
  ] as const,
  accent: [
    "ferrari_yellow",
    "caliper",
    "accent",
    "stripe_glow",
    "trim_accent",
  ] as const,
} as const;

export const AMBIENT_TRAFFIC_RATIOS = {
  city_default: {
    bike: 24,
    scooter: 24,
    auto: 20,
    car: 24,
    bus: 8,
  },
  highway_default: {
    bike: 16,
    scooter: 10,
    auto: 6,
    car: 50,
    bus: 18,
  },
} as const satisfies Record<string, Record<AmbientVehicleTypeId, number>>;

export const DRIVER_LOD_CONFIG = {
  enclosedCullMeters: 60,
  openCullMeters: 120,
} as const;

export const DRIVER_CONFIGS: Record<DriverTypeId, DriverRegistryEntry> = {
  city_girl: {
    id: "city_girl",
    label: "Bengaluru Resident (Female)",
    filePath: "/models/characters/city-girl.glb",
    textureSourcePath: "/models/characters/girl.glb",
    targetHeight: 1.65,
    rotationOffsetY: Math.PI,
    poseMode: "procedural_mixamo",
  },
  city_boy: {
    id: "city_boy",
    label: "Bengaluru Resident (Male)",
    filePath: "/models/characters/city-boy.glb",
    textureSourcePath: "/models/characters/boy.glb",
    targetHeight: 1.75,
    rotationOffsetY: Math.PI,
    poseMode: "procedural_mixamo",
  },
};

export const VEHICLE_CONFIGS: Record<VehicleTypeId, VehicleRegistryEntry> = {
  hero_car: {
    id: "hero_car",
    label: "Hero Coupe",
    filePath: "/models/cars/hero-car-mobile.glb",
    desktopFilePath: "/models/cars/hero-car.glb",
    targetLength: 4.45,
    approxWidth: 1.9,
    approxHeight: 1.32,
    rotationOffsetY: 0,
    enclosed: true,
    allowInAmbientTraffic: false,
    textureMode: "solid_pbr",
    atlasWarning: false,
    polyBudgetAlert:
      "hero-car-mobile.glb is 74,632 tris (hero-car.glb is 358,788 tris), above the 60k mobile hero budget.",
    materialSlots: {
      primary: ["Body_Color"],
      secondary: [],
      accent: ["Ferrari_Yellow"],
      ignored: [
        "Tires",
        "Glass_Gray",
        "Taillight_Glass",
        "Projector_Glass",
        "Turn_Signal_LED",
        "metal_chrome",
        "metal_gray",
        "plastic_gray",
        "Leather",
        "Leather_red",
        "Interior_dark",
        "Interior_light",
        "Carpet",
        "Carbon_Fiber",
        "_0098_DodgerBlue",
      ],
    },
    driverSeat: {
      position: [-0.346, 0.43, 0.055],
      rotation: [0, 0, 0],
      scale: 0.94,
      poseType: "car_seat",
      driveSide: "LHD",
      note: "Matches visible interior steering_wheel mesh node at x = -0.346 in hero-car.glb.",
    },
    entryExitPoint: { position: [-1.8, 0, 0.06] },
    driverGenderWeights: { city_girl: 50, city_boy: 50 },
    variants: [
      {
        id: "stealth_matte_black",
        label: "Stealth Matte Black",
        primary: "#14161A",
        accent: "#22D3EE",
        metalness: 0.45,
        roughness: 0.58,
        cost: 0,
        isDefault: true,
      },
      {
        id: "gunmetal_titanium",
        label: "Gunmetal Titanium",
        primary: "#475569",
        accent: "#F59E0B",
        metalness: 0.7,
        roughness: 0.36,
        cost: 800,
        isDefault: false,
      },
      {
        id: "midnight_sapphire",
        label: "Midnight Sapphire",
        primary: "#1E3A8A",
        accent: "#38BDF8",
        metalness: 0.75,
        roughness: 0.2,
        cost: 1200,
        isDefault: false,
      },
      {
        id: "glacier_pearl",
        label: "Glacier Pearl",
        primary: "#F8FAFC",
        accent: "#22D3EE",
        metalness: 0.3,
        roughness: 0.18,
        cost: 1500,
        isDefault: false,
      },
      {
        id: "apex_crimson",
        label: "Apex Crimson",
        primary: "#991B1B",
        accent: "#F8FAFC",
        metalness: 0.7,
        roughness: 0.22,
        cost: 2000,
        isDefault: false,
      },
    ],
  },

  car: {
    id: "car",
    label: "Passenger Car",
    filePath: "/models/cars/traffic-suv.glb",
    targetLength: 4.2,
    approxWidth: 1.78,
    approxHeight: 1.48,
    rotationOffsetY: 0,
    enclosed: true,
    allowInAmbientTraffic: true,
    textureMode: "atlas_warning",
    atlasWarning: true,
    materialSlots: {
      primary: ["traffic-suv_mat"],
      secondary: [],
      accent: [],
      ignored: [],
    },
    driverSeat: {
      position: [0.38, 0.84, 0.22],
      rotation: [0, 0, 0],
      scale: 0.94,
      poseType: "car_seat",
      driveSide: "RHD",
      note: "Bengaluru/India Right-Hand Drive default.",
    },
    entryExitPoint: { position: [1.52, 0, 0.2] },
    driverGenderWeights: { city_girl: 45, city_boy: 55 },
    variants: [
      {
        id: "pearl_white",
        label: "Pearl White",
        primary: "#F1F5F9",
        spawnWeight: 28,
        metalness: 0.4,
        roughness: 0.25,
      },
      {
        id: "metallic_silver",
        label: "Metallic Silver",
        primary: "#CBD5E1",
        spawnWeight: 22,
        metalness: 0.6,
        roughness: 0.28,
      },
      {
        id: "urban_slate_grey",
        label: "Urban Slate Grey",
        primary: "#64748B",
        spawnWeight: 16,
        metalness: 0.5,
        roughness: 0.32,
      },
      {
        id: "deep_red",
        label: "Deep Red",
        primary: "#B91C1C",
        spawnWeight: 12,
        metalness: 0.5,
        roughness: 0.28,
      },
      {
        id: "steel_blue",
        label: "Steel Blue",
        primary: "#1D4ED8",
        spawnWeight: 12,
        metalness: 0.5,
        roughness: 0.3,
      },
      {
        id: "warm_champagne",
        label: "Warm Champagne",
        primary: "#D6C7A9",
        spawnWeight: 10,
        metalness: 0.55,
        roughness: 0.33,
      },
    ],
  },

  bus: {
    id: "bus",
    label: "City Bus",
    filePath: "/models/cars/traffic-bus.glb",
    targetLength: 9.5,
    approxWidth: 2.55,
    approxHeight: 3.16,
    rotationOffsetY: 0,
    enclosed: true,
    allowInAmbientTraffic: true,
    textureMode: "atlas_warning",
    atlasWarning: true,
    materialSlots: {
      primary: ["traffic-bus_mat"],
      secondary: [],
      accent: [],
      ignored: [],
    },
    driverSeat: {
      position: [0.64, 1.68, -3.95],
      rotation: [0, 0, 0],
      scale: 0.96,
      poseType: "bus_seat",
      driveSide: "RHD",
      note: "Bengaluru BMTC Right-Hand Drive cab behind windshield (length ~9.5m, width <= 2.55m) with left kerb exit.",
    },
    entryExitPoint: { position: [-1.92, 0, -3.55] },
    driverGenderWeights: { city_girl: 15, city_boy: 85 },
    variants: [
      {
        id: "city_blue",
        label: "City Blue",
        primary: "#1E40AF",
        secondary: "#E2E8F0",
        spawnWeight: 40,
        metalness: 0.15,
        roughness: 0.45,
        textureModeOverride: "preserve_original",
      },
      {
        id: "airport_ac_cyan",
        label: "Airport AC Cyan",
        primary: "#0284C7",
        secondary: "#F8FAFC",
        spawnWeight: 25,
        metalness: 0.15,
        roughness: 0.45,
      },
      {
        id: "express_red",
        label: "Express Red",
        primary: "#DC2626",
        secondary: "#F8FAFC",
        spawnWeight: 20,
        metalness: 0.15,
        roughness: 0.45,
      },
      {
        id: "electric_teal",
        label: "Electric Teal",
        primary: "#0D9488",
        secondary: "#F8FAFC",
        spawnWeight: 15,
        metalness: 0.15,
        roughness: 0.45,
      },
    ],
    zoneWeightOverrides: {
      airport_corridor: {
        city_blue: 25,
        airport_ac_cyan: 45,
        express_red: 15,
        electric_teal: 15,
      },
    },
  },

  auto: {
    id: "auto",
    label: "Auto-Rickshaw",
    filePath: "/models/cars/traffic-auto.glb",
    targetLength: 2.65,
    approxWidth: 1.32,
    approxHeight: 1.72,
    rotationOffsetY: 0,
    enclosed: false,
    allowInAmbientTraffic: true,
    textureMode: "atlas_warning",
    atlasWarning: true,
    materialSlots: {
      primary: ["traffic-auto_mat"],
      secondary: [],
      accent: [],
      ignored: [],
    },
    driverSeat: {
      position: [0, 0.7, -0.28],
      rotation: [0, 0, 0],
      scale: 0.9,
      poseType: "auto_seat",
      driveSide: "CENTER",
    },
    entryExitPoint: { position: [-1.15, 0, -0.3] },
    driverGenderWeights: { city_girl: 15, city_boy: 85 },
    variants: [
      {
        id: "classic_blr_green",
        label: "Classic BLR Green",
        primary: "#15803D",
        secondary: "#FACC15",
        spawnWeight: 75,
        metalness: 0.1,
        roughness: 0.55,
        textureModeOverride: "preserve_original",
      },
      {
        id: "weathered_forest",
        label: "Weathered Forest",
        primary: "#166534",
        secondary: "#EAB308",
        spawnWeight: 15,
        metalness: 0.1,
        roughness: 0.55,
      },
      {
        id: "electric_sky_auto",
        label: "Electric Sky Auto",
        primary: "#0EA5E9",
        secondary: "#F8FAFC",
        spawnWeight: 10,
        metalness: 0.1,
        roughness: 0.55,
      },
    ],
  },

  bike: {
    id: "bike",
    label: "Superbike",
    filePath: "/models/cars/ride-bike.glb",
    targetLength: 2.05,
    approxWidth: 0.78,
    approxHeight: 1.12,
    rotationOffsetY: 0,
    enclosed: false,
    allowInAmbientTraffic: true,
    textureMode: "neutral_tint",
    atlasWarning: true,
    materialSlots: {
      primary: ["ride-bike_mat"],
      secondary: [],
      accent: [],
      ignored: [],
    },
    driverSeat: {
      position: [0, 0.78, 0.22],
      rotation: [0, 0, 0],
      scale: 0.94,
      poseType: "bike_straddle",
      driveSide: "CENTER",
    },
    entryExitPoint: { position: [-0.95, 0, 0.18] },
    driverGenderWeights: { city_girl: 20, city_boy: 80 },
    variants: [
      {
        id: "graphite_charcoal",
        label: "Graphite Charcoal",
        primary: "#334155",
        spawnWeight: 28,
        metalness: 0.45,
        roughness: 0.3,
      },
      {
        id: "racing_red",
        label: "Racing Red",
        primary: "#DC2626",
        spawnWeight: 24,
        metalness: 0.45,
        roughness: 0.3,
      },
      {
        id: "cobalt_blue",
        label: "Cobalt Blue",
        primary: "#2563EB",
        spawnWeight: 20,
        metalness: 0.45,
        roughness: 0.3,
      },
      {
        id: "pearl_white",
        label: "Pearl White",
        primary: "#E2E8F0",
        spawnWeight: 16,
        metalness: 0.45,
        roughness: 0.3,
      },
      {
        id: "street_orange",
        label: "Street Orange",
        primary: "#EA580C",
        spawnWeight: 12,
        metalness: 0.45,
        roughness: 0.3,
      },
    ],
  },

  scooter: {
    id: "scooter",
    label: "Commuter Scooter",
    filePath: "/models/cars/ride-scooter.glb",
    targetLength: 1.82,
    approxWidth: 0.7,
    approxHeight: 1.12,
    rotationOffsetY: 0,
    enclosed: false,
    allowInAmbientTraffic: true,
    textureMode: "neutral_tint",
    atlasWarning: true,
    materialSlots: {
      primary: ["ride-scooter_mat"],
      secondary: [],
      accent: [],
      ignored: [],
    },
    driverSeat: {
      position: [0, 0.8, 0.16],
      rotation: [0, 0, 0],
      scale: 0.92,
      poseType: "scooter_seat",
      driveSide: "CENTER",
    },
    entryExitPoint: { position: [-0.88, 0, 0.14] },
    driverGenderWeights: { city_girl: 50, city_boy: 50 },
    variants: [
      {
        id: "matte_white",
        label: "Matte White",
        primary: "#F8FAFC",
        spawnWeight: 28,
        metalness: 0.25,
        roughness: 0.48,
      },
      {
        id: "slate_grey",
        label: "Slate Grey",
        primary: "#64748B",
        spawnWeight: 22,
        metalness: 0.25,
        roughness: 0.4,
      },
      {
        id: "ev_mint",
        label: "EV Mint",
        primary: "#14B8A6",
        spawnWeight: 18,
        metalness: 0.25,
        roughness: 0.35,
      },
      {
        id: "gloss_maroon",
        label: "Gloss Maroon",
        primary: "#991B1B",
        spawnWeight: 16,
        metalness: 0.25,
        roughness: 0.3,
      },
      {
        id: "sky_blue",
        label: "Sky Blue",
        primary: "#38BDF8",
        spawnWeight: 16,
        metalness: 0.25,
        roughness: 0.35,
      },
    ],
  },
};

export function variantKey(vehicleType: VehicleTypeId, variantId: string) {
  return `${vehicleType}:${variantId}`;
}

export function getVariantSpec(
  vehicleType: VehicleTypeId,
  variantId: string,
): VehicleVariantSpec | undefined {
  return VEHICLE_CONFIGS[vehicleType].variants.find((v) => v.id === variantId);
}

export function getDefaultHeroVariant(): VehicleVariantSpec {
  return (
    VEHICLE_CONFIGS.hero_car.variants.find((v) => v.isDefault) ??
    VEHICLE_CONFIGS.hero_car.variants[0]
  );
}

const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

export function validateRegistryConfig(): string[] {
  const errors: string[] = [];
  if (Object.keys(VEHICLE_CONFIGS).length !== VEHICLE_TYPES.length) {
    errors.push("VEHICLE_CONFIGS keys must strictly match VEHICLE_TYPES");
  }
  if (Object.keys(DRIVER_CONFIGS).length !== DRIVER_TYPES.length) {
    errors.push("DRIVER_CONFIGS keys must strictly match DRIVER_TYPES");
  }
  let totalVariants = 0;
  for (const type of VEHICLE_TYPES) {
    const cfg = VEHICLE_CONFIGS[type];
    totalVariants += cfg.variants.length;
    const seen = new Set<string>();
    let weightSum = 0;
    for (const v of cfg.variants) {
      if (seen.has(v.id)) errors.push(`Duplicate variant id ${type}:${v.id}`);
      seen.add(v.id);
      if (!HEX_RE.test(v.primary))
        errors.push(`Invalid primary hex on ${type}:${v.id}: ${v.primary}`);
      if (v.secondary && !HEX_RE.test(v.secondary))
        errors.push(`Invalid secondary hex on ${type}:${v.id}: ${v.secondary}`);
      if (v.accent && !HEX_RE.test(v.accent))
        errors.push(`Invalid accent hex on ${type}:${v.id}: ${v.accent}`);
      if (type !== "hero_car") weightSum += v.spawnWeight ?? 0;
    }
    if (type !== "hero_car" && weightSum !== 100) {
      errors.push(`${type} spawn weights sum to ${weightSum}, expected 100`);
    }
    const genderSum =
      cfg.driverGenderWeights.city_girl + cfg.driverGenderWeights.city_boy;
    if (genderSum !== 100) {
      errors.push(
        `${type} driverGenderWeights sum to ${genderSum}, expected 100`,
      );
    }
    for (const [zone, overrides] of Object.entries(
      cfg.zoneWeightOverrides ?? {},
    )) {
      const sum = Object.values(overrides).reduce((a, b) => a + b, 0);
      if (sum !== 100) {
        errors.push(
          `${type} zone override ${zone} sums to ${sum}, expected 100`,
        );
      }
    }
  }
  if (totalVariants !== 28) {
    errors.push(`Expected 28 total vehicle variants, got ${totalVariants}`);
  }
  for (const [name, ratios] of Object.entries(AMBIENT_TRAFFIC_RATIOS)) {
    const sum = Object.values(ratios).reduce((a, b) => a + b, 0);
    if (sum !== 100) {
      errors.push(`AMBIENT_TRAFFIC_RATIOS.${name} sums to ${sum}, expected 100`);
    }
  }
  return errors;
}
