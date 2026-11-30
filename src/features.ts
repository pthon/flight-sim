export interface SimulationFeatures {
  enforceLaunchCompatibility: boolean;
  enableEnemies: boolean;
}

export const SIMULATION_FEATURES: Readonly<SimulationFeatures> = {
  enforceLaunchCompatibility: false,
  enableEnemies: true,
};
