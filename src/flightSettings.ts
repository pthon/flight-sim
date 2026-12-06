import {
  AIRCRAFT_PRESET_IDS,
  F22_EXTERNAL_MISSILES,
  F35C_EXTERNAL_MISSILES,
  F35C_EXTERNAL_SIDEWINDERS,
  type AircraftConfig,
  type AircraftPresetId,
} from "./aircraftConfig";
import type { CombatLoadout } from "./combat";
import type { MapPresetId } from "./world";
import type { StartMode } from "./sim";

export type LoadoutMode = "stealth" | "beast" | "anti-ship";

export interface FlightSelection {
  aircraft: AircraftPresetId;
  startMode: StartMode;
  map: MapPresetId;
}

export function parseAircraftPreset(value: string): AircraftPresetId {
  const preset = AIRCRAFT_PRESET_IDS.find((id) => id === value);
  if (preset === undefined) throw new RangeError(`Unknown aircraft: ${value}`);
  return preset;
}

export function parseStartMode(value: string): StartMode {
  if (value === "ground" || value === "fl100" || value === "fl350") return value;
  throw new RangeError(`Unknown start mode: ${value}`);
}

export function parseMapPreset(value: string): MapPresetId {
  if (value === "ocean" || value === "island" || value === "manhattan" ||
      value === "moon" || value === "carrier") return value;
  throw new RangeError(`Unknown map: ${value}`);
}

export function parseLoadoutMode(value: string): LoadoutMode {
  if (value === "stealth" || value === "beast" || value === "anti-ship") return value;
  throw new RangeError(`Unknown loadout: ${value}`);
}

export function parseBoundedNumber(value: string, label: string, min: number, max: number): number {
  const trimmed = value.trim();
  const number = Number(trimmed);
  if (!trimmed || !Number.isFinite(number) || number < min || number > max) {
    throw new RangeError(`${label} must be between ${min} and ${max}`);
  }
  return number;
}

export function getCombatLoadout(config: AircraftConfig, mode: LoadoutMode): CombatLoadout {
  if (mode === "anti-ship" && config.id !== "f35c") {
    throw new RangeError("Anti-ship loadout requires the F-35C");
  }
  const beast = mode === "beast";
  const antiShip = mode === "anti-ship";
  const externalMissileCount = beast
    ? config.id === "f22" ? F22_EXTERNAL_MISSILES : config.id === "f35c" ? F35C_EXTERNAL_MISSILES : 0
    : 0;
  const externalSidewinderCount = (beast || antiShip) && config.id === "f35c" ? F35C_EXTERNAL_SIDEWINDERS : 0;
  return {
    missileCount: (config.missiles?.count ?? 0) + externalMissileCount,
    externalMissileCount,
    externalSidewinderCount,
    lrasmCount: antiShip ? 2 : 0,
    externalMountAircraft: config.id === "f35c" ? "f35c" : "f22",
    sidewinderCount: config.id === "f35c" ? externalSidewinderCount : config.sidewinders?.count ?? 0,
    flareCount: config.flares?.count ?? 0,
    gunRounds: config.gun?.rounds ?? (config.id === "f35c" ? 181 : 0),
    gunRoundsPerMinute: config.gun?.roundsPerMinute,
    internalMissileBay: config.id === "f22" || config.id === "f35c",
    enemyRadarProfile: config.id === "f22" || config.id === "f35c"
      ? beast || antiShip ? "beast" : "stealth"
      : undefined,
  };
}
