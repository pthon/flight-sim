export interface SimulationFeatures {
  enforceLaunchCompatibility: boolean;
  enableEnemies: boolean;
  guaranteePlayerMissileHits: boolean;
  carrierCatapultPitchDegrees: number;
}

export const SIMULATION_FEATURES: Readonly<SimulationFeatures> = {
  enforceLaunchCompatibility: false,
  enableEnemies: true,
  guaranteePlayerMissileHits: true,
  carrierCatapultPitchDegrees: 3,
};
