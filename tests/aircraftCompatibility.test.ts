import { expect, test } from "bun:test";
import { getStartCompatibilityError } from "../src/aircraftCompatibility";
import type { AircraftConfig } from "../src/aircraftConfig";

const f22 = {
  displayName: "F-22 Raptor",
  gameplay: {
    role: "fighter",
    launchSites: ["runway"],
  },
} satisfies Pick<AircraftConfig, "displayName" | "gameplay">;

test("runway-only aircraft can ground-start on a runway map", () => {
  expect(getStartCompatibilityError(f22, "ocean", "ground")).toBeNull();
});

test("runway-only aircraft cannot ground-start from a carrier", () => {
  expect(getStartCompatibilityError(f22, "carrier", "ground")).toContain(
    "cannot start from an aircraft carrier"
  );
});

test("airborne starts do not require a supported launch site", () => {
  expect(getStartCompatibilityError(f22, "carrier", "fl100")).toBeNull();
});

test("carrier-capable aircraft can ground-start from a carrier", () => {
  const carrierAircraft = {
    ...f22,
    gameplay: {
      ...f22.gameplay,
      launchSites: ["runway", "carrier"],
    },
  } satisfies Pick<AircraftConfig, "displayName" | "gameplay">;

  expect(getStartCompatibilityError(carrierAircraft, "carrier", "ground")).toBeNull();
});
