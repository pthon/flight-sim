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

export function f35cExternalMissileMount(index: number, sidewinder = false): { x: number; y: number; z: number } {
  const side = index % 2 === 0 ? -1 : 1;
  const row = sidewinder ? 2 : Math.floor(index / 2);
  return { x: side * (2.8 + row * 1.5), y: -1.1, z: sidewinder ? 2.6 : row * 1.8 };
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

export interface AircraftConfig {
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
    modelUrl?: string;
    count: number;
    massKg: number;
  };
  sidewinders?: {
    modelFile: string;
    modelUrl?: string;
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
  modelUrl: string;
}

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

function isAircraftConfig(value: unknown, id: AircraftPresetId): value is Omit<AircraftConfig, "modelUrl"> {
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

async function loadAircraftConfig(id: AircraftPresetId): Promise<AircraftConfig> {
  const baseUrl = new URL(import.meta.env.BASE_URL, document.baseURI);
  const configUrl = new URL(`models/${id}.json`, baseUrl);
  const response = await fetch(configUrl, { cache: "no-cache" });
  if (!response.ok) {
    throw new Error(`Could not load aircraft configuration ${configUrl.pathname}: ${response.status}`);
  }

  const value: unknown = await response.json();
  if (!isAircraftConfig(value, id)) {
    throw new Error(`Aircraft configuration ${configUrl.pathname} is invalid`);
  }

  return {
    ...value,
    modelUrl: new URL(value.modelFile, configUrl).href,
    missiles: value.missiles
      ? {
          ...value.missiles,
          modelUrl: new URL(value.missiles.modelFile, configUrl).href,
        }
      : undefined,
    sidewinders: value.sidewinders
      ? { ...value.sidewinders, modelUrl: new URL(value.sidewinders.modelFile, baseUrl).href }
      : undefined,
  };
}

export async function loadAircraftConfigs(): Promise<Record<AircraftPresetId, AircraftConfig>> {
  const [f22, b52, b2, f35c, sr71] = await Promise.all([
    loadAircraftConfig("f22"),
    loadAircraftConfig("b52"),
    loadAircraftConfig("b2"),
    loadAircraftConfig("f35c"),
    loadAircraftConfig("sr71"),
  ]);
  return { f22, b52, b2, f35c, sr71 };
}
