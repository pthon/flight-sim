import type { AircraftSpecification } from "../aircraftConfig";

export const b2 = {
  id: "b2",
  displayName: "B-2 Spirit",
  gameplay: { role: "bomber", launchSites: ["runway"] },
  modelFile: "b2-spirit.glb",
  targetMaxDimensionMeters: 52.4,
  yawOffsetRad: 3.141592653589793,
  exhaust: { z: 12, spacingX: 0, count: 0 },
  physics: {
    emptyMassKg: 71700,
    fuelCapacityKg: 75750,
    fuelFlowKgPerHour: { idle: 2500, military: 17000, afterburner: 17000 },
    ixx: 19451000,
    iyy: 6078300,
    izz: 20423000,
    wingAreaM2: 478,
    dryThrustN: 308000,
    abThrustN: 0,
    maxMach: 0.95,
    maxAoADeg: 25,
    rollRateDps: 30,
    hasFbw: true,
  },
} satisfies AircraftSpecification;
