import type { AircraftSpecification } from "../aircraftConfig";

export const b52 = {
  id: "b52",
  displayName: "B-52 Stratofortress",
  gameplay: { role: "bomber", launchSites: ["runway"] },
  modelFile: "b52-stratofortress.glb",
  targetMaxDimensionMeters: 56.4,
  yawOffsetRad: 0,
  exhaust: { z: 24, spacingX: 3.2, count: 4 },
  physics: {
    emptyMassKg: 83250,
    fuelCapacityKg: 141600,
    fuelFlowKgPerHour: { idle: 4000, military: 30000, afterburner: 30000 },
    ixx: 1777200,
    iyy: 4443000,
    izz: 5924000,
    wingAreaM2: 371,
    dryThrustN: 608000,
    abThrustN: 0,
    maxMach: 0.86,
    maxAoADeg: 15,
    rollRateDps: 42,
    hasFbw: false,
  },
} satisfies AircraftSpecification;
