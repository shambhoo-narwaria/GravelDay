import * as T from "three";
import {
  VEHICLE_CONFIGS,
  VEHICLE_TYPES,
  variantKey,
  type TextureMode,
  type VehicleTypeId,
  type VehicleVariantSpec,
} from "./vehicleRegistryConfig";
import type {
  NormalizedVehicleTemplate,
  VehicleModelRegistry,
} from "./VehicleModelRegistry";

export type CachedVariantMaterials = {
  key: string;
  vehicleType: VehicleTypeId;
  variantId: string;
  primary: T.Material;
  secondary?: T.Material;
  accent?: T.Material;
  shaderProgramKey?: string;
};

// Window glass cutout zones (in raw mesh-local space) for single-atlas enclosed vehicles
// so real mounted city_girl / city_boy drivers are clearly visible through tinted glass.
const ATLAS_WINDOW_BANDS: Partial<
  Record<
    VehicleTypeId,
    {
      minY: number;
      maxY: number;
      front: number;
      rear: number;
      topFront: number;
      topRear: number;
      divider: number;
      upperBandY?: number;
    }
  >
> = {
  car: {
    minY: 1.085,
    maxY: 1.59,
    front: -1.12,
    rear: 1.74,
    topFront: -0.38,
    topRear: 1.39,
    divider: 0.41,
  },
  bus: {
    minY: 1.55,
    maxY: 2.66,
    front: -4.78,
    rear: 4.78,
    topFront: -4.78,
    topRear: 4.78,
    divider: 1.5,
    upperBandY: 1.38,
  },
  auto: {
    minY: 1.02,
    maxY: 1.58,
    front: -1.09,
    rear: 1.2,
    topFront: -0.88,
    topRear: 1.13,
    divider: 0,
    upperBandY: 0.88,
  },
};

export function getAtlasShaderProgramKey(mode: TextureMode): string {
  if (mode === "preserve_original") return "gd-reg-atlas-preserve";
  if (mode === "neutral_tint") return "gd-reg-atlas-neutral";
  return "gd-reg-atlas-recolor";
}

// Single shared shader program per mask mode (strictly 3 programs total across all 23
// atlas variants). All target colors, window bounds, and mask guards flow via uniforms,
// and luminance/saturation are evaluated in sRGB space inside `#include <map_fragment>`
// right after the albedo texture is sampled so dark rubber, bright headlights, red
// taillights, and neutral grilles/plates stay completely untouched.
function applyAtlasBodyShader(
  mat: T.MeshPhysicalMaterial,
  type: VehicleTypeId,
  variant: VehicleVariantSpec,
  mode: TextureMode,
): string {
  const win = ATLAS_WINDOW_BANDS[type];
  const primaryCol = new T.Color(variant.primary);
  const secondaryCol = variant.secondary
    ? new T.Color(variant.secondary)
    : primaryCol.clone();
  const hasSecondary =
    variant.secondary !== undefined && win?.upperBandY !== undefined ? 1.0 : 0.0;
  const hasWindow = win ? 1.0 : 0.0;
  const wheelGuardY = type === "bike" || type === "scooter" ? 0.14 : 0.31;
  const programKey = getAtlasShaderProgramKey(mode);
  const preserve = mode === "preserve_original";
  const neutral = mode === "neutral_tint";

  if (win) {
    mat.transparent = true;
    mat.depthWrite = true;
  }

  mat.customProgramCacheKey = () => programKey;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.gdPrimary = { value: primaryCol };
    shader.uniforms.gdSecondary = { value: secondaryCol };
    shader.uniforms.gdHasSecondary = { value: hasSecondary };
    shader.uniforms.gdHasWindow = { value: hasWindow };
    shader.uniforms.gdWinY = {
      value: new T.Vector2(win?.minY ?? 0, Math.max(0.001, (win?.maxY ?? 1) - (win?.minY ?? 0))),
    };
    shader.uniforms.gdWinBottomZ = {
      value: new T.Vector2(win?.front ?? 0, win?.rear ?? 0),
    };
    shader.uniforms.gdWinTopZ = {
      value: new T.Vector2(win?.topFront ?? 0, win?.topRear ?? 0),
    };
    shader.uniforms.gdWinDivider = { value: win?.divider ?? 999.0 };
    shader.uniforms.gdUpperBandY = { value: win?.upperBandY ?? 999.0 };
    shader.uniforms.gdWheelGuardY = { value: wheelGuardY };

    shader.vertexShader =
      "varying vec3 gdLocalPos;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\ngdLocalPos = position;",
      );

    const uniformDecls = `
uniform vec3 gdPrimary;
uniform vec3 gdSecondary;
uniform float gdHasSecondary;
uniform float gdHasWindow;
uniform vec2 gdWinY;
uniform vec2 gdWinBottomZ;
uniform vec2 gdWinTopZ;
uniform float gdWinDivider;
uniform float gdUpperBandY;
uniform float gdWheelGuardY;
varying vec3 gdLocalPos;
`;

    // Evaluate sRGB luminance & chroma right after albedo map sampling in <map_fragment>
    let fragPatch = `
      vec3 gdLin = max(diffuseColor.rgb, vec3(0.0));
      vec3 gdSrgb = pow(gdLin, vec3(1.0 / 2.2));
      float gdMax = max(gdSrgb.r, max(gdSrgb.g, gdSrgb.b));
      float gdMin = min(gdSrgb.r, min(gdSrgb.g, gdSrgb.b));
      float gdLum = dot(gdSrgb, vec3(0.299, 0.587, 0.114));
      float gdSat = gdMax > 0.001 ? (gdMax - gdMin) / gdMax : 0.0;

      bool gdIsGlass = false;
      if (gdHasWindow > 0.5) {
        float gdWinT = (gdLocalPos.y - gdWinY.x) / gdWinY.y;
        bool gdPost = abs(gdLocalPos.z - gdWinDivider) < 0.035 && abs(gdLocalPos.x) > 0.45;
        gdIsGlass = gdWinT > 0.0 && gdWinT < 1.0 &&
          gdLocalPos.z > mix(gdWinBottomZ.x, gdWinTopZ.x, gdWinT) &&
          gdLocalPos.z < mix(gdWinBottomZ.y, gdWinTopZ.y, gdWinT) &&
          !gdPost;
      }
    `;

    if (!preserve) {
      fragPatch += `
      bool gdIsDarkRubber = gdLum < 0.16 || (gdLocalPos.y < gdWheelGuardY && gdLum < 0.30);
      bool gdIsHeadlight = gdLum > 0.84 && gdSat < 0.16 && gdLocalPos.z < -0.45;
      bool gdIsTaillight = gdSrgb.r > 0.48 && gdSrgb.r > gdSrgb.g * 1.75 && gdSrgb.r > gdSrgb.b * 1.75 && gdLocalPos.z > 0.45;
      bool gdIsGrilleOrPlate = abs(gdLocalPos.x) < 0.46 && gdLocalPos.y < 0.64 && gdSat < 0.15 && abs(gdLocalPos.z) > 0.78;
      if (!gdIsGlass && !gdIsDarkRubber && !gdIsHeadlight && !gdIsTaillight && !gdIsGrilleOrPlate) {
        ${
          neutral
            ? `float gdMask = smoothstep(0.18, 0.42, gdLum) * (1.0 - smoothstep(0.35, 0.65, gdSat));
               float gdShade = clamp(pow(gdLum, 1.35) * 1.55 + 0.06, 0.10, 1.20);
               vec3 gdShaded = gdPrimary * gdShade;
               diffuseColor.rgb = mix(diffuseColor.rgb, gdShaded, gdMask * 0.92);`
            : `vec3 gdTarget = (gdHasSecondary > 0.5 && gdLocalPos.y > gdUpperBandY) ? gdSecondary : gdPrimary;
               float gdMask = smoothstep(0.16, 0.32, gdLum);
               float gdShade = clamp(pow(gdLum, 1.35) * 1.65 + 0.05, 0.10, 1.24);
               vec3 gdShaded = gdTarget * gdShade;
               diffuseColor.rgb = mix(diffuseColor.rgb, gdShaded, gdMask * 0.90);`
        }
      }
      `;
    }

    fragPatch += `
      if (gdIsGlass) {
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.062, 0.12, 0.18), 0.58);
        diffuseColor.a = 0.34;
      }
    `;

    shader.fragmentShader =
      uniformDecls +
      shader.fragmentShader.replace(
        "#include <map_fragment>",
        `#include <map_fragment>\n${fragPatch}`,
      );
  };
  mat.needsUpdate = true;
  return programKey;
}

function buildVariantMaterialSet(
  type: VehicleTypeId,
  variant: VehicleVariantSpec,
  template?: NormalizedVehicleTemplate,
): CachedVariantMaterials {
  const cfg = VEHICLE_CONFIGS[type];
  const mode = variant.textureModeOverride ?? cfg.textureMode;
  const srcPrimary = template?.baseMaterials.primary;

  let primary: T.MeshPhysicalMaterial;
  let shaderProgramKey: string | undefined;

  if (mode === "solid_pbr") {
    primary = new T.MeshPhysicalMaterial({
      name: `${type}:${variant.id}:primary`,
      color: new T.Color(variant.primary),
      metalness: variant.metalness,
      roughness: variant.roughness,
      clearcoat: variant.roughness > 0.5 ? 0.15 : 1.0,
      clearcoatRoughness: Math.max(0.05, variant.roughness * 0.35),
      envMapIntensity: variant.roughness > 0.5 ? 0.7 : 1.45,
    });
  } else {
    primary = new T.MeshPhysicalMaterial({
      name: `${type}:${variant.id}:primary`,
      color: 0xffffff,
      metalness: variant.metalness,
      roughness: variant.roughness,
      clearcoat: type === "bus" || type === "auto" ? 0.35 : 0.75,
      clearcoatRoughness: Math.max(0.08, variant.roughness * 0.45),
      envMapIntensity: 1.25,
    });
    if (srcPrimary instanceof T.MeshStandardMaterial) {
      if (mode !== "strip_albedo_keep_maps") {
        primary.map = srcPrimary.map;
      }
      primary.metalnessMap = srcPrimary.metalnessMap;
      primary.roughnessMap = srcPrimary.roughnessMap;
      primary.normalMap = srcPrimary.normalMap;
      primary.aoMap = srcPrimary.aoMap;
    }
    if (mode === "strip_albedo_keep_maps") {
      primary.color.set(variant.primary);
    } else {
      shaderProgramKey = applyAtlasBodyShader(primary, type, variant, mode);
    }
  }

  let secondary: T.Material | undefined;
  if (variant.secondary && template?.baseMaterials.secondary) {
    secondary = new T.MeshStandardMaterial({
      name: `${type}:${variant.id}:secondary`,
      color: new T.Color(variant.secondary),
      metalness: Math.max(0.05, variant.metalness * 0.8),
      roughness: variant.roughness,
    });
  }

  let accent: T.Material | undefined;
  if (variant.accent) {
    accent = new T.MeshPhysicalMaterial({
      name: `${type}:${variant.id}:accent`,
      color: new T.Color(variant.accent),
      metalness: 0.65,
      roughness: 0.25,
      clearcoat: 0.9,
      envMapIntensity: 1.4,
    });
  }

  return {
    key: variantKey(type, variant.id),
    vehicleType: type,
    variantId: variant.id,
    primary,
    secondary,
    accent,
    shaderProgramKey,
  };
}

export class VehicleMaterialPool {
  private readonly cache = new Map<string, CachedVariantMaterials>();
  private built = false;
  materialBuildCount = 0;

  buildAll(registry?: VehicleModelRegistry) {
    if (this.built) return;
    this.built = true;
    for (const type of VEHICLE_TYPES) {
      const cfg = VEHICLE_CONFIGS[type];
      const template = registry?.get(type);
      for (const variant of cfg.variants) {
        const set = buildVariantMaterialSet(type, variant, template);
        this.cache.set(set.key, set);
        this.materialBuildCount++;
      }
    }
  }

  refreshForType(type: VehicleTypeId, template: NormalizedVehicleTemplate) {
    const cfg = VEHICLE_CONFIGS[type];
    for (const variant of cfg.variants) {
      const key = variantKey(type, variant.id);
      const old = this.cache.get(key);
      if (old) {
        old.primary.dispose();
        old.secondary?.dispose();
        old.accent?.dispose();
      }
      const set = buildVariantMaterialSet(type, variant, template);
      this.cache.set(key, set);
      this.materialBuildCount++;
    }
  }

  get(
    vehicleType: VehicleTypeId,
    variantId: string,
  ): CachedVariantMaterials | undefined {
    return this.cache.get(variantKey(vehicleType, variantId));
  }

  getUniqueShaderProgramKeys(): string[] {
    const keys = new Set<string>();
    for (const entry of this.cache.values()) {
      if (entry.shaderProgramKey) keys.add(entry.shaderProgramKey);
    }
    return [...keys];
  }

  get size() {
    return this.cache.size;
  }

  dispose() {
    for (const entry of this.cache.values()) {
      entry.primary.dispose();
      entry.secondary?.dispose();
      entry.accent?.dispose();
    }
    this.cache.clear();
    this.built = false;
  }
}

export const vehicleMaterialPool = new VehicleMaterialPool();
