import type { AircraftSpecification } from "../aircraftConfig";

export const sr71 = {
  id: "sr71",
  displayName: "SR-71 Blackbird",
  gameplay: { role: "reconnaissance", launchSites: ["runway"] },
  modelFile: "SR-71 Blackbird/SR-71 Blackbird.glb",
  targetMaxDimensionMeters: 32.7,
  yawOffsetRad: -1.5707963267948966,
  exhaust: { z: 14.5, spacingX: 4, count: 2 },
  physics: {
    emptyMassKg: 30600,
    fuelCapacityKg: 46200,
    fuelFlowKgPerHour: { idle: 3000, military: 18000, afterburner: 90000 },
    ixx: 577730,
    iyy: 2350800,
    izz: 2589800,
    wingAreaM2: 170,
    dryThrustN: 192000,
    abThrustN: 302000,
    maxMach: 3.2,
    maxAoADeg: 18,
    rollRateDps: 30,
    hasFbw: false,
    stallAoADeg: 14,
    clMax: 1.25,
    aspectRatio: 1.7,
  },
} satisfies AircraftSpecification;
