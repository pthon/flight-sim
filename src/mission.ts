export interface MissionConfig {
  id: string;
  name: string;
  lock: {
    rangeM: number;
    halfAngleDeg: number;
    acquisitionTimeSec: number;
    baselineGuidanceRatio: number;
    maximumHitChanceLockDurationSec: number;
  };
  missiles: {
    playerGuidance: number;
    enemyGuidance: number;
    maxTurnRateRadSec: number;
    maxLateralAccelerationMps2: number;
    evasionRangeM: number;
    evasionAccelerationMps2: number;
  };
  enemyRadar: {
    stealthRangeM: number;
    beastRangeM: number;
    initialFireCooldownSec: number;
  };
  gun: {
    hitRadiusM: number;
  };
  waves: {
    initialAirborneSpawnDelaySec: number;
    spawnDelayAfterTakeoffSec: number;
    interWaveSpawnDelaySec: number;
    enemyCounts: readonly number[];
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
  name: "Wave Defense",
  lock: {
    rangeM: 18_000,
    halfAngleDeg: 30,
    acquisitionTimeSec: 1.1,
    baselineGuidanceRatio: 70 / 95,
    maximumHitChanceLockDurationSec: 3.6,
  },
  missiles: {
    playerGuidance: 0.95,
    enemyGuidance: 0.85,
    maxTurnRateRadSec: (45 * Math.PI) / 180,
    maxLateralAccelerationMps2: 40 * 9.81,
    evasionRangeM: 9_000,
    evasionAccelerationMps2: 35,
  },
  enemyRadar: {
    stealthRangeM: 8_000,
    beastRangeM: 12_000,
    initialFireCooldownSec: 3,
  },
  gun: {
    hitRadiusM: 25,
  },
  waves: {
    initialAirborneSpawnDelaySec: 8,
    spawnDelayAfterTakeoffSec: 6,
    interWaveSpawnDelaySec: 8,
    enemyCounts: [1, 2, 3, 4, 5],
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

export const CARRIER_VS_CARRIER_MISSION: MissionConfig = {
  ...CARRIER_DEFENSE_MISSION,
  id: "carrier-vs-carrier",
  name: "Carrier vs Carrier",
};

export const MISSIONS: Readonly<Record<string, MissionConfig>> = {
  [CARRIER_DEFENSE_MISSION.id]: CARRIER_DEFENSE_MISSION,
  [CARRIER_VS_CARRIER_MISSION.id]: CARRIER_VS_CARRIER_MISSION,
};

export const DEFAULT_MISSION = CARRIER_VS_CARRIER_MISSION;
