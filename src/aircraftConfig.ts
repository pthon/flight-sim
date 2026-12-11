import { b2 } from "./aircraft/b2";
import { b52 } from "./aircraft/b52";
import { f22 } from "./aircraft/f22";
import { f35c } from "./aircraft/f35c";
import { sr71 } from "./aircraft/sr71";

export const AIRCRAFT_PRESET_IDS = ["f22", "b52", "b2", "f35c", "sr71"] as const;

export type AircraftPresetId = (typeof AIRCRAFT_PRESET_IDS)[number];

export const F22_EXTERNAL_MISSILES = 4;
export const F35C_EXTERNAL_MISSILES = 4;
export const F35C_EXTERNAL_SIDEWINDERS = 2;

export function f22ExternalMissileMount(index: number): { x: number; y: number; z: number } {
  const side = index % 2 === 0 ? -1 : 1;
  const row = Math.floor(index / 2);
  return { x: side * (2.8 + row * 1.5), y: -1, z: row * 1.8 };
}

// Missile centers under the six pylons of the normalized F-35 model, in rack order.
const F35C_EXTERNAL_MOUNTS = [
  { x: -3.78, y: -1.3, z: 1.68 },
  { x: 3.52, y: -1.3, z: 1.68 },
  { x: -5.30, y: -1.27, z: 2.62 },
  { x: 4.99, y: -1.27, z: 2.62 },
  { x: -6.18, y: -1.22, z: 2.88 },
  { x: 6.17, y: -1.24, z: 2.97 },
] as const;

export function f35cExternalMissileMount(
  index: number,
  weapon: "amraam" | "sidewinder" | "lrasm" = "amraam"
): { x: number; y: number; z: number } {
  const sidewinder = weapon === "sidewinder";
  const count = sidewinder ? F35C_EXTERNAL_SIDEWINDERS : F35C_EXTERNAL_MISSILES;
  if (!Number.isInteger(index) || index < 0 || index >= count) {
    throw new RangeError(`Invalid F-35C external ${sidewinder ? "Sidewinder" : "missile"} mount index: ${index}`);
  }
  const mount = F35C_EXTERNAL_MOUNTS[index + (sidewinder ? F35C_EXTERNAL_MISSILES : 0)];
  return { ...mount, y: mount.y + (sidewinder ? 0.20 : weapon === "lrasm" ? 0 : 0.1) };
}

export const AIRCRAFT_ROLE_IDS = ["fighter", "bomber", "reconnaissance"] as const;

export type AircraftRoleId = (typeof AIRCRAFT_ROLE_IDS)[number];

export const LAUNCH_SITE_IDS = ["runway", "carrier"] as const;

export type LaunchSiteId = (typeof LAUNCH_SITE_IDS)[number];

export interface AircraftPhysics {
  emptyMassKg: number;
  fuelCapacityKg: number;
  fuelFlowKgPerHour: {
    idle: number;
    military: number;
    afterburner: number;
  };
  ixx: number;
  iyy: number;
  izz: number;
  wingAreaM2: number;
  dryThrustN: number;
  abThrustN: number;
  maxMach: number;
  maxAoADeg: number;
  rollRateDps: number;
  hasFbw: boolean;
  stallAoADeg?: number;
  clMax?: number;
  aspectRatio?: number;
}

export interface AircraftSpecification {
  id: AircraftPresetId;
  displayName: string;
  gameplay: {
    role: AircraftRoleId;
    launchSites: LaunchSiteId[];
  };
  modelFile: string;
  targetMaxDimensionMeters: number;
  yawOffsetRad: number;
  missiles?: {
    modelFile: string;
    count: number;
    massKg: number;
  };
  sidewinders?: {
    modelFile: string;
    count: number;
    massKg: number;
  };
  gun?: {
    rounds: number;
    roundMassKg: number;
    roundsPerMinute: number;
    hitRadiusM?: number;
  };
  flares?: {
    count: number;
    massKg: number;
  };
  exhaust: {
    z: number;
    y?: number;
    spacingX: number;
    count: number;
  };
  physics: AircraftPhysics;
}

export interface AircraftConfig extends AircraftSpecification {
  modelUrl: string;
  missiles?: NonNullable<AircraftSpecification["missiles"]> & { modelUrl: string };
  sidewinders?: NonNullable<AircraftSpecification["sidewinders"]> & { modelUrl: string };
}

const AIRCRAFT_SPECIFICATIONS = {
  f22, b52, b2, f35c, sr71,
} satisfies { [Id in AircraftPresetId]: AircraftSpecification & { id: Id } };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isAircraftRoleId(value: unknown): value is AircraftRoleId {
  return AIRCRAFT_ROLE_IDS.some((role) => role === value);
}

function isLaunchSiteId(value: unknown): value is LaunchSiteId {
  return LAUNCH_SITE_IDS.some((site) => site === value);
}

function isModelFilePath(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.toLowerCase().endsWith(".glb") &&
    value.split("/").every(
      (segment) =>
        segment.length > 0 &&
        segment !== "." &&
        segment !== ".." &&
        /^[\w .-]+$/.test(segment)
    )
  );
}

function isAircraftSpecification(value: unknown, id: AircraftPresetId): value is AircraftSpecification {
  if (
    !isRecord(value) ||
    !isRecord(value.gameplay) ||
    !Array.isArray(value.gameplay.launchSites) ||
    !isRecord(value.exhaust) ||
    !isRecord(value.physics)
  ) {
    return false;
  }

  const physics = value.physics;
  if (!isRecord(physics.fuelFlowKgPerHour)) return false;
  const fuelFlow = physics.fuelFlowKgPerHour;
  return (
    value.id === id &&
    typeof value.displayName === "string" &&
    isAircraftRoleId(value.gameplay.role) &&
    value.gameplay.launchSites.length > 0 &&
    value.gameplay.launchSites.every(isLaunchSiteId) &&
    new Set(value.gameplay.launchSites).size === value.gameplay.launchSites.length &&
    isModelFilePath(value.modelFile) &&
    (value.missiles === undefined ||
      (isRecord(value.missiles) &&
        isModelFilePath(value.missiles.modelFile) &&
        isFiniteNumber(value.missiles.count) &&
        Number.isInteger(value.missiles.count) &&
        value.missiles.count > 0 &&
        value.missiles.count <= 8 &&
        isFiniteNumber(value.missiles.massKg) &&
        value.missiles.massKg > 0)) &&
    (value.sidewinders === undefined ||
      (isRecord(value.sidewinders) &&
        isModelFilePath(value.sidewinders.modelFile) &&
        Number.isInteger(value.sidewinders.count) &&
        isFiniteNumber(value.sidewinders.count) &&
        value.sidewinders.count > 0 && value.sidewinders.count <= 2 &&
        isFiniteNumber(value.sidewinders.massKg) && value.sidewinders.massKg > 0)) &&
    (value.gun === undefined ||
      (isRecord(value.gun) &&
        isFiniteNumber(value.gun.rounds) && Number.isInteger(value.gun.rounds) && value.gun.rounds > 0 &&
        isFiniteNumber(value.gun.roundMassKg) && value.gun.roundMassKg > 0 &&
        isFiniteNumber(value.gun.roundsPerMinute) && value.gun.roundsPerMinute > 0 &&
        (value.gun.hitRadiusM === undefined ||
          (isFiniteNumber(value.gun.hitRadiusM) && value.gun.hitRadiusM >= 7 && value.gun.hitRadiusM <= 250)))) &&
    (value.flares === undefined ||
      (isRecord(value.flares) &&
        isFiniteNumber(value.flares.count) &&
        Number.isInteger(value.flares.count) &&
        value.flares.count > 0 &&
        value.flares.count <= 32 &&
        isFiniteNumber(value.flares.massKg) &&
        value.flares.massKg > 0)) &&
    isFiniteNumber(value.targetMaxDimensionMeters) &&
    value.targetMaxDimensionMeters > 0 &&
    isFiniteNumber(value.yawOffsetRad) &&
    isFiniteNumber(value.exhaust.z) &&
    (value.exhaust.y === undefined || isFiniteNumber(value.exhaust.y)) &&
    isFiniteNumber(value.exhaust.spacingX) &&
    isFiniteNumber(value.exhaust.count) &&
    Number.isInteger(value.exhaust.count) &&
    value.exhaust.count >= 0 &&
    isFiniteNumber(physics.emptyMassKg) &&
    physics.emptyMassKg > 0 &&
    isFiniteNumber(physics.fuelCapacityKg) &&
    physics.fuelCapacityKg > 0 &&
    isFiniteNumber(fuelFlow.idle) &&
    fuelFlow.idle >= 0 &&
    isFiniteNumber(fuelFlow.military) &&
    fuelFlow.military >= fuelFlow.idle &&
    isFiniteNumber(fuelFlow.afterburner) &&
    fuelFlow.afterburner >= fuelFlow.military &&
    isFiniteNumber(physics.ixx) &&
    physics.ixx > 0 &&
    isFiniteNumber(physics.iyy) &&
    physics.iyy > 0 &&
    isFiniteNumber(physics.izz) &&
    physics.izz > 0 &&
    isFiniteNumber(physics.wingAreaM2) &&
    physics.wingAreaM2 > 0 &&
    isFiniteNumber(physics.dryThrustN) &&
    physics.dryThrustN >= 0 &&
    isFiniteNumber(physics.abThrustN) &&
    physics.abThrustN >= 0 &&
    isFiniteNumber(physics.maxMach) &&
    physics.maxMach > 0 &&
    isFiniteNumber(physics.maxAoADeg) &&
    physics.maxAoADeg > 0 &&
    isFiniteNumber(physics.rollRateDps) &&
    physics.rollRateDps > 0 &&
    (physics.stallAoADeg === undefined ||
      (isFiniteNumber(physics.stallAoADeg) && physics.stallAoADeg > 0 && physics.stallAoADeg < 90)) &&
    (physics.clMax === undefined || (isFiniteNumber(physics.clMax) && physics.clMax > 0)) &&
    (physics.aspectRatio === undefined ||
      (isFiniteNumber(physics.aspectRatio) && physics.aspectRatio > 0)) &&
    typeof physics.hasFbw === "boolean"
  );
}

export function getAircraftConfig(id: AircraftPresetId, baseUrl: URL): AircraftConfig {
  const value: AircraftSpecification = structuredClone(AIRCRAFT_SPECIFICATIONS[id]);
  if (!isAircraftSpecification(value, id)) {
    throw new Error(`Aircraft specification ${id} is invalid`);
  }

  const modelsUrl = new URL("models/", baseUrl);
  return {
    ...value,
    modelUrl: new URL(value.modelFile, modelsUrl).href,
    missiles: value.missiles
      ? {
        ...value.missiles,
        modelUrl: new URL(value.missiles.modelFile, modelsUrl).href,
      }
      : undefined,
    sidewinders: value.sidewinders
      ? { ...value.sidewinders, modelUrl: new URL(value.sidewinders.modelFile, baseUrl).href }
      : undefined,
  };
}

export function getAircraftConfigs(baseUrl: URL): Record<AircraftPresetId, AircraftConfig> {
  return {
    f22: getAircraftConfig("f22", baseUrl),
    b52: getAircraftConfig("b52", baseUrl),
    b2: getAircraftConfig("b2", baseUrl),
    f35c: getAircraftConfig("f35c", baseUrl),
    sr71: getAircraftConfig("sr71", baseUrl),
  };
}
