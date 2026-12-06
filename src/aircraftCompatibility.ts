import type { AircraftConfig, LaunchSiteId } from "./aircraftConfig";
import { SIMULATION_FEATURES, type SimulationFeatures } from "./features";
import type { MapPresetId } from "./world";
import type { StartMode } from "./sim";

function launchSiteForMap(map: MapPresetId): LaunchSiteId {
  return map === "carrier" ? "carrier" : "runway";
}

export function getStartCompatibilityError(
  aircraft: Pick<AircraftConfig, "displayName" | "gameplay">,
  map: MapPresetId,
  startMode: StartMode,
  features: Readonly<SimulationFeatures> = SIMULATION_FEATURES
): string | null {
  if (!features.enforceLaunchCompatibility || startMode !== "ground") return null;

  const launchSite = launchSiteForMap(map);
  if (aircraft.gameplay.launchSites.includes(launchSite)) return null;

  const siteName = launchSite === "carrier" ? "an aircraft carrier" : "a runway";
  return `${aircraft.displayName} cannot start from ${siteName}. Choose a compatible aircraft or an airborne start.`;
}
