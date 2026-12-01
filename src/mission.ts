export interface MissionConfig {
  id: string;
  name: string;
  lock: {
    rangeM: number;
    halfAngleDeg: number;
    acquisitionTimeSec: number;
    initialHitChance: number;
    maximumHitChance: number;
    maximumHitChanceLockDurationSec: number;
  };
  waves: {
    initialAirborneSpawnDelaySec: number;
    spawnDelayAfterTakeoffSec: number;
    interWaveSpawnDelaySec: number;
    enemyCounts: readonly number[];
    reloadRequiredBeforeWaves: readonly number[];
    reloadedMessageDurationSec: number;
    delayAfterReloadSec: number;
  };
  resupply: {
    minHeightAglM: number;
    maxHeightAglM: number;
    radiusM: number;
    maxStallSpeedRatio: number;
  };
}

export const CARRIER_DEFENSE_MISSION: MissionConfig = {
  id: "carrier-defense",
  name: "Carrier Defense",
  lock: {
    rangeM: 18_000,
    halfAngleDeg: 30,
    acquisitionTimeSec: 1.1,
    initialHitChance: 0.65,
    maximumHitChance: 0.8,
    maximumHitChanceLockDurationSec: 3.6,
  },
  waves: {
    initialAirborneSpawnDelaySec: 8,
    spawnDelayAfterTakeoffSec: 6,
    interWaveSpawnDelaySec: 8,
    enemyCounts: [1, 2, 3, 4],
    reloadRequiredBeforeWaves: [3, 4],
    reloadedMessageDurationSec: 1,
    delayAfterReloadSec: 3,
  },
  resupply: {
    minHeightAglM: 5,
    maxHeightAglM: 250,
    radiusM: 250,
    maxStallSpeedRatio: 1.75,
  },
};

export const MISSIONS: Readonly<Record<string, MissionConfig>> = {
  [CARRIER_DEFENSE_MISSION.id]: CARRIER_DEFENSE_MISSION,
};

export const DEFAULT_MISSION = CARRIER_DEFENSE_MISSION;
