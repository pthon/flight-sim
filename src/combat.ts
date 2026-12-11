import {
  BTN_FLARE_DROP,
  BTN_GUN_FIRE,
  BTN_LOCK_CYCLE,
  BTN_MISSILE_FIRE,
} from "./sim";
import { DEFAULT_MISSION } from "./mission";
import type { MissionConfig } from "./mission";
import type { AircraftConfig } from "./aircraftConfig";
import { f22ExternalMissileMount, f35cExternalMissileMount } from "./aircraftConfig";

const MISSILE_SEEKER_HALF_ANGLE_COS = Math.cos((65 * Math.PI) / 180);
export const RADAR_GIMBAL_HALF_ANGLE_DEG = 55;
const RADAR_GIMBAL_COS = Math.cos((RADAR_GIMBAL_HALF_ANGLE_DEG * Math.PI) / 180);
const RADAR_SEEKER_RANGE_M = 8_000;
const RADAR_SEARCH_COS = Math.cos((12 * Math.PI) / 180);
const MISSILE_HIT_RADIUS_M = 24;
const MISSILE_TTL_SEC = 16;
const MISSILE_MAX_RANGE_M = 20_000;
const MISSILE_POWERED_SEC = 6;
const MISSILE_COAST_DRAG_PER_SEC = 0.002;
const MISSILE_TURN_DRAG_PER_RAD = 0.04;
const SIDEWINDER_MAX_RANGE_M = 18_000;
const SIDEWINDER_SELECTION_RANGE_M = 8_000;
const SIDEWINDER_MAX_SPEED_MPS = 850;
const SIDEWINDER_ACCELERATION_MPS2 = 170;
const SIDEWINDER_TTL_SEC = 35;
export const LRASM_MASS_KG = 1250;
export const LRASM_LAUNCH_RANGE_M = 10_000;
const LRASM_SPEED_MPS = 310;
const LRASM_TTL_SEC = 90;
const CARRIER_HIT_RADIUS_M = 100;
const BAY_DEPLOYMENT_SEC = 0.6;
const LRASM_DEPLOYMENT_SEC = 0.5;
const MISSILE_NEAR_MISS_RANGE_M = 250;
const MISSILE_NEAR_MISS_WARNING_SEC = 1;
const INITIAL_AMMO = 4;
const INITIAL_FLARES = 6;
const FLARES_PER_DROP = 5;
const FLARE_INTERVAL_SEC = 0.5;
const FLARE_SPREAD_SPEED_MPS = 10;
const FLARE_DROP_SPEED_MPS = 25;
const ENEMY_SPAWN_HALF_ANGLE_RAD = (20 * Math.PI) / 180;
const ENEMY_EVADE_RANGE_M = 9_000;
const ENEMY_EVADE_TURN_RATE_RAD_SEC = 0.9;
const CHALLENGE_INTERCEPTOR_EVADE_TURN_RATE_RAD_SEC = 0.45;
const CHALLENGE_INTERCEPTOR_ACCELERATION_MPS2 = 30;
const ENEMY_EXPLOSION_TTL_SEC = 5;
const CARRIER_DEFENSE_WARNING_M = 12_000;
export const CARRIER_DEFENSE_LAUNCH_M = 9_000;
const CARRIER_DEFENSE_TRACK_M = 10_000;
const CARRIER_DEFENSE_ACQUIRE_SEC = 4;
const CARRIER_SAM_SEEKER_RANGE_M = 5_000;
const CARRIER_SAM_MAX_ACCELERATION_MPS2 = 20 * 9.81;
const ATTACKER_WARNING_SEC = 15;
const CRAZY_ENEMY_SPEED_MPS = 150;
const GUN_ROUNDS_PER_SECOND = 3300 / 60;
export const GUN_MUZZLE_SPEED_MPS = 970;
export const GUN_MUZZLE_OFFSET_M = 8;
export const GUN_PROJECTILE_MASS_KG = 0.223;
const GRAVITY_MPS2 = 9.80665;
export const GUN_LIFETIME_SEC = 6;

export interface CombatContact {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  heading: number;
  state: "PATROL" | "ENGAGE" | "EVADE";
  health: number;
  role?: "attacker" | "interceptor";
}

export interface CombatMissile {
  id: string;
  team: "player" | "enemy";
  targetId: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  type?: "sidewinder" | "lrasm";
  deploying?: boolean;
  hitChance?: number;
  guidancePhase?: "supported" | "coast" | "search" | "active" | "infrared";
}

export interface CombatFlare {
  id: string;
  x: number;
  y: number;
  z: number;
  age: number;
}

export interface CombatExplosion {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  kind?: "carrier-hit" | "carrier-fatal";
}

export interface CombatProjectile {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
}

export interface CombatFrame {
  wave: number;
  enemies: readonly CombatContact[];
  missiles: readonly CombatMissile[];
  flareEffects: readonly CombatFlare[];
  enemyExplosions: readonly CombatExplosion[];
  gunProjectiles: readonly CombatProjectile[];
  gunAmmo: number;
  gunCapacity: number;
  gunShotCount: number;
  lockedTargetId: string | null;
  lockProgress: number;
  lockTrackQuality: number;
  enemyTrackingPlayer: boolean;
  ammo: number;
  sidewinderAmmo?: number;
  externalMissileAmmo?: number;
  externalSidewinderAmmo?: number;
  lrasmAmmo?: number;
  flares: number;
  playerHealth: number;
  score: number;
  hitConfirmedRemainingSec: number;
  missileLaunchCount: number;
  flareDropCount: number;
  nearMissCount: number;
  nearestThreatDistM: number | null;
  incomingBearingRad: number | null;
  incomingMissileType?: "radar" | "infrared";
  missionComplete: boolean;
  carrierBattle?: CarrierBattleFrame;
}

export interface CarrierBattleFrame {
  enemy: CombatContact;
  friendly: { x: number; y: number; z: number; health: number };
  lrasmAmmo: number;
  failed: boolean;
  landingPractice?: boolean;
  challenge?: boolean;
  defenseRangeM?: number;
  defenseLockProgress?: number;
  attackerBearingDeg?: number;
  attackerEtaSec?: number;
  nextAttackerLaunchSec?: number;
  carrierSam?: {
    distanceM: number;
    remainingSec: number;
    phase: "supported" | "active" | "search" | "coast";
  };
  attackersDestroyed?: number;
  playerMissilesFired?: number;
}

export interface CarrierRecoveryCheckpoint {
  ammo: number;
  sidewinderAmmo: number;
  externalMissileAmmo: number;
  externalSidewinderAmmo: number;
  lrasmAmmo: number;
  flaresRemaining: number;
  gunAmmo: number;
  playerHealth: number;
  score: number;
  attackersDestroyed: number;
  playerMissilesFired: number;
  friendlyHealth: number;
}

export interface CombatFrameBuffer extends Omit<CombatFrame,
  "enemies" | "missiles" | "flareEffects" | "enemyExplosions" | "gunProjectiles"> {
  enemies: CombatContact[];
  missiles: CombatMissile[];
  flareEffects: CombatFlare[];
  enemyExplosions: CombatExplosion[];
  gunProjectiles: CombatProjectile[];
}

export function createCombatFrameBuffer(): CombatFrameBuffer {
  return {
    enemies: [], missiles: [], flareEffects: [], enemyExplosions: [], gunProjectiles: [],
    wave: 0, gunAmmo: 0, gunCapacity: 0, gunShotCount: 0, lockedTargetId: null,
    lockProgress: 0, lockTrackQuality: 0, enemyTrackingPlayer: false, ammo: 0,
    flares: 0, playerHealth: 0, score: 0, hitConfirmedRemainingSec: 0, missileLaunchCount: 0,
    flareDropCount: 0, nearMissCount: 0, nearestThreatDistM: null, incomingBearingRad: null,
    missionComplete: false,
  };
}

export interface CombatLoadout {
  missileCount: number;
  sidewinderCount?: number;
  externalMissileCount?: number;
  externalSidewinderCount?: number;
  lrasmCount?: number;
  externalMountAircraft?: "f22" | "f35c";
  flareCount: number;
  gunRounds?: number;
  gunRoundsPerMinute?: number;
  internalMissileBay?: boolean;
  enemyRadarProfile?: "stealth" | "beast";
}

export function getStoresMassKg(config: AircraftConfig, loadout: CombatLoadout): number {
  return storesMassKg(
    config, loadout.missileCount, loadout.sidewinderCount ?? 0,
    loadout.flareCount, loadout.gunRounds ?? 0
  ) + (loadout.lrasmCount ?? 0) * LRASM_MASS_KG;
}

function storesMassKg(
  config: AircraftConfig, missiles: number, sidewinders: number, flares: number, gunRounds: number
): number {
  return missiles * (config.missiles?.massKg ?? 0) +
    sidewinders * (config.sidewinders?.massKg ?? 0) +
    flares * (config.flares?.massKg ?? 0) +
    gunRounds * (config.gun?.roundMassKg ?? GUN_PROJECTILE_MASS_KG);
}

export function getExternalStoresDragAreaM2(pylonCount: number, missileCount: number): number {
  if (!Number.isInteger(pylonCount) || !Number.isInteger(missileCount) ||
      pylonCount < 0 || missileCount < 0 || missileCount > pylonCount) {
    throw new RangeError("External store counts must be non-negative integers with at most one missile per pylon");
  }
  return pylonCount * 0.025 + missileCount * 0.04;
}

interface Enemy extends CombatContact {
  fireCooldown: number;
  trackingTimeSec: number;
  radarArmed?: boolean;
}

interface Missile extends CombatMissile {
  age: number;
  distanceTravelled: number;
  decoyed: boolean;
  nearMissWarned: boolean;
  assisted: boolean;
  radar?: {
    x: number; y: number; z: number;
    vx: number; vy: number; vz: number;
    velocityAccuracy: number;
    sourceEnemyId?: string;
    terminal: boolean;
    active: boolean;
    supported: boolean;
    phase: "supported" | "coast" | "search" | "active";
  };
  deploymentSide?: number;
  lrasmTracking?: {
    initialDistanceM: number;
    previousDistanceM: number;
    trackedDistanceM: number;
  };
}

interface Flare {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
}

interface Vector3 {
  x: number;
  y: number;
  z: number;
}

interface KinematicTarget extends Vector3 {
  vx: number;
  vy: number;
  vz: number;
}

function normalized(x: number, y: number, z: number): Vector3 {
  const length = Math.hypot(x, y, z) || 1;
  return { x: x / length, y: y / length, z: z / length };
}

export function integrateGunProjectile(projectile: CombatProjectile, dt: number): void {
  const speed = Math.hypot(projectile.vx, projectile.vy, projectile.vz);
  const density = 1.225 * Math.exp(-Math.max(0, projectile.y) / 8500);
  const drag = 0.5 * density * 0.3 * Math.PI * 0.0125 ** 2 / GUN_PROJECTILE_MASS_KG;
  const accelerationX = -drag * speed * projectile.vx;
  const accelerationY = -GRAVITY_MPS2 - drag * speed * projectile.vy;
  const accelerationZ = -drag * speed * projectile.vz;
  projectile.x += projectile.vx * dt + 0.5 * accelerationX * dt * dt;
  projectile.y += projectile.vy * dt + 0.5 * accelerationY * dt * dt;
  projectile.z += projectile.vz * dt + 0.5 * accelerationZ * dt * dt;
  projectile.vx += accelerationX * dt;
  projectile.vy += accelerationY * dt;
  projectile.vz += accelerationZ * dt;
  projectile.age += dt;
}

function rotateByQuaternion(
  x: number,
  y: number,
  z: number,
  q: Float64Array
): Vector3 {
  const qw = q[6];
  const qx = q[7];
  const qy = q[8];
  const qz = q[9];
  const tx = 2 * (qy * z - qz * y);
  const ty = 2 * (qz * x - qx * z);
  const tz = 2 * (qx * y - qy * x);
  return {
    x: x + qw * tx + qy * tz - qz * ty,
    y: y + qw * ty + qz * tx - qx * tz,
    z: z + qw * tz + qx * ty - qy * tx,
  };
}

function playerForward(snapshot: Float64Array): Vector3 {
  const forward = rotateByQuaternion(0, 0, -1, snapshot);
  return normalized(forward.x, forward.y, forward.z);
}

function headingOf(x: number, z: number): number {
  return Math.atan2(-x, -z);
}

function angleDifference(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

function steerDirection(current: Vector3, target: Vector3, maxAngle: number): Vector3 {
  const dot = Math.max(-1, Math.min(1, current.x * target.x + current.y * target.y + current.z * target.z));
  const angle = Math.acos(dot);
  if (angle <= maxAngle || angle < 1e-8) return target;

  const sinAngle = Math.sin(angle);
  let orthogonal: Vector3;
  if (Math.abs(sinAngle) < 1e-8) {
    const perpendicular = Math.abs(current.y) < 0.9
      ? normalized(-current.z, 0, current.x)
      : normalized(0, current.z, -current.y);
    orthogonal = perpendicular;
  } else {
    orthogonal = normalized(
      target.x - current.x * dot,
      target.y - current.y * dot,
      target.z - current.z * dot
    );
  }
  return normalized(
    current.x * Math.cos(maxAngle) + orthogonal.x * Math.sin(maxAngle),
    current.y * Math.cos(maxAngle) + orthogonal.y * Math.sin(maxAngle),
    current.z * Math.cos(maxAngle) + orthogonal.z * Math.sin(maxAngle)
  );
}

export class CombatSystem {
  private readonly enemies: Enemy[] = [];
  private readonly missiles: Missile[] = [];
  private readonly flares: Flare[] = [];
  private readonly enemyExplosions: CombatExplosion[] = [];
  private readonly gunProjectiles: CombatProjectile[] = [];
  private readonly random: () => number;
  private readonly mission: MissionConfig;
  private nextMissileId = 1;
  private nextFlareId = 1;
  private pendingFlares = 0;
  private flareCooldownSec = 0;
  private nextEnemyId = 1;
  private nextExplosionId = 1;
  private previousCycle = false;
  private previousFire = false;
  private previousFlare = false;
  private lockIndex = 0;
  private lockTargetId: string | null = null;
  private lockProgress = 0;
  private lockTrackingTimeSec = 0;
  private ammo = INITIAL_AMMO;
  private flaresRemaining = INITIAL_FLARES;
  private initialAmmo = INITIAL_AMMO;
  private sidewinderAmmo = 0;
  private initialSidewinderAmmo = 0;
  private externalMissileAmmo = 0;
  private initialExternalMissileAmmo = 0;
  private externalSidewinderAmmo = 0;
  private initialExternalSidewinderAmmo = 0;
  private lrasmAmmo = 0;
  private initialLrasmAmmo = 0;
  private carrierBattle: CarrierBattleFrame | undefined;
  private carrierRecoveryComplete = false;
  private challengeAttackTimer = 12;
  private challengeAttackGroupActive = false;
  private carrierDefenseLockSec = 0;
  private carrierDefenseCooldownSec = 0;
  private attackersDestroyed = 0;
  private playerMissilesFired = 0;
  private externalMountAircraft: "f22" | "f35c" = "f22";
  private internalMissileBay = false;
  private enemyDetectionRangeM: number | null = null;
  private initialFlares = INITIAL_FLARES;
  private gunAmmo = 0;
  private initialGunAmmo = 0;
  private gunCooldown = 0;
  private gunRoundsPerSecond = GUN_ROUNDS_PER_SECOND;
  private gunShotCount = 0;
  private playerHealth = 3;
  private score = 0;
  private hitConfirmedRemainingSec = 0;
  private missileLaunchCount = 0;
  private flareDropCount = 0;
  private nearMissCount = 0;
  private isArmed = true;
  private guaranteePlayerMissileHits = false;
  private gunHitRadiusM: number;
  private enemiesEnabled = true;
  private crazyMode = false;
  private hasTakenOff = false;
  private wave = 0;
  private waveSpawnTimer: number | null = null;
  private awaitingWaveResupply = false;

  constructor(random: () => number = Math.random, mission: MissionConfig = DEFAULT_MISSION) {
    this.random = random;
    this.mission = mission;
    this.gunHitRadiusM = mission.gun.hitRadiusM;
  }

  public reset(
    snapshot: Float64Array,
    isArmed = true,
    loadout: CombatLoadout = { missileCount: INITIAL_AMMO, flareCount: INITIAL_FLARES }
  ): void {
    if (
      !Number.isInteger(loadout.missileCount) ||
      loadout.missileCount < 0 ||
      !Number.isInteger(loadout.externalMissileCount ?? 0) ||
      (loadout.externalMissileCount ?? 0) < 0 ||
      (loadout.externalMissileCount ?? 0) > loadout.missileCount ||
      !Number.isInteger(loadout.externalSidewinderCount ?? 0) ||
      (loadout.externalSidewinderCount ?? 0) < 0 ||
      (loadout.externalSidewinderCount ?? 0) > (loadout.sidewinderCount ?? 0) ||
      ((loadout.externalSidewinderCount ?? 0) > 0 && loadout.externalMountAircraft !== "f35c") ||
      !Number.isInteger(loadout.lrasmCount ?? 0) ||
      (loadout.lrasmCount ?? 0) < 0 ||
      ((loadout.lrasmCount ?? 0) > 0 && loadout.externalMountAircraft !== "f35c") ||
      (loadout.enemyRadarProfile !== undefined &&
        loadout.enemyRadarProfile !== "stealth" && loadout.enemyRadarProfile !== "beast") ||
      !Number.isInteger(loadout.sidewinderCount ?? 0) ||
      (loadout.sidewinderCount ?? 0) < 0 ||
      !Number.isInteger(loadout.flareCount) ||
      loadout.flareCount < 0 ||
      !Number.isInteger(loadout.gunRounds ?? 0) ||
      (loadout.gunRounds ?? 0) < 0 ||
      (loadout.gunRoundsPerMinute !== undefined &&
        (!Number.isFinite(loadout.gunRoundsPerMinute) || loadout.gunRoundsPerMinute <= 0))
    ) {
      throw new RangeError("Combat loadout counts must be non-negative integers");
    }
    this.enemies.length = 0;
    this.missiles.length = 0;
    this.flares.length = 0;
    this.pendingFlares = 0;
    this.flareCooldownSec = 0;
    this.enemyExplosions.length = 0;
    this.gunProjectiles.length = 0;
    this.nextMissileId = 1;
    this.nextFlareId = 1;
    this.nextEnemyId = 1;
    this.nextExplosionId = 1;
    this.previousCycle = false;
    this.previousFire = false;
    this.previousFlare = false;
    this.lockIndex = 0;
    this.lockTargetId = null;
    this.lockProgress = 0;
    this.lockTrackingTimeSec = 0;
    this.initialAmmo = isArmed ? loadout.missileCount : 0;
    this.initialExternalMissileAmmo = isArmed ? (loadout.externalMissileCount ?? 0) : 0;
    this.externalMissileAmmo = this.initialExternalMissileAmmo;
    this.initialExternalSidewinderAmmo = isArmed ? (loadout.externalSidewinderCount ?? 0) : 0;
    this.externalSidewinderAmmo = this.initialExternalSidewinderAmmo;
    this.externalMountAircraft = loadout.externalMountAircraft ?? "f22";
    this.initialSidewinderAmmo = isArmed ? (loadout.sidewinderCount ?? 0) : 0;
    this.sidewinderAmmo = this.initialSidewinderAmmo;
    this.initialLrasmAmmo = isArmed ? (loadout.lrasmCount ?? 0) : 0;
    this.lrasmAmmo = this.initialLrasmAmmo;
    this.internalMissileBay = loadout.internalMissileBay ?? false;
    this.enemyDetectionRangeM = loadout.enemyRadarProfile === "stealth"
      ? this.mission.enemyRadar.stealthRangeM
      : loadout.enemyRadarProfile === "beast" ? this.mission.enemyRadar.beastRangeM : null;
    this.initialFlares = isArmed ? loadout.flareCount : 0;
    this.ammo = this.initialAmmo;
    this.flaresRemaining = this.initialFlares;
    this.initialGunAmmo = isArmed ? (loadout.gunRounds ?? 0) : 0;
    this.gunAmmo = this.initialGunAmmo;
    this.gunCooldown = 0;
    this.gunRoundsPerSecond = (loadout.gunRoundsPerMinute ?? 3300) / 60;
    this.gunShotCount = 0;
    this.playerHealth = 3;
    this.score = 0;
    this.hitConfirmedRemainingSec = 0;
    this.missileLaunchCount = 0;
    this.flareDropCount = 0;
    this.nearMissCount = 0;
    this.isArmed = isArmed;
    this.hasTakenOff = snapshot[1] > 1_000 || snapshot[10] > 80;
    this.wave = 0;
    this.waveSpawnTimer = this.enemiesEnabled && this.hasTakenOff
      ? this.mission.waves.initialAirborneSpawnDelaySec
      : null;
    this.awaitingWaveResupply = false;
  }

  public setCarrierBattle(
    enabled: boolean, friendly?: { x: number; y: number; z: number }, landingPractice = false,
    challenge = false
  ): void {
    this.carrierRecoveryComplete = false;
    this.challengeAttackTimer = 12;
    this.challengeAttackGroupActive = false;
    this.carrierDefenseLockSec = 0;
    this.carrierDefenseCooldownSec = 0;
    this.attackersDestroyed = 0;
    this.playerMissilesFired = 0;
    if (!enabled) {
      this.carrierBattle = undefined;
      return;
    }
    if (!friendly) throw new Error("Carrier battle requires a friendly carrier position");
    this.carrierBattle = {
      friendly: { ...friendly, health: 2 },
      enemy: {
        id: "enemy-carrier", x: friendly.x, y: friendly.y, z: friendly.z - 35_000,
        vx: 0, vy: 0, vz: 0, heading: 0, state: "PATROL", health: landingPractice ? 0 : 2,
      },
      lrasmAmmo: this.lrasmAmmo,
      failed: false,
      landingPractice,
      challenge,
    };
  }

  public captureCarrierRecovery(): CarrierRecoveryCheckpoint {
    if (!this.carrierRecoveryPending || !this.carrierBattle) throw new Error("Carrier recovery is not available");
    return {
      ammo: this.ammo, sidewinderAmmo: this.sidewinderAmmo,
      externalMissileAmmo: this.externalMissileAmmo, externalSidewinderAmmo: this.externalSidewinderAmmo,
      lrasmAmmo: this.lrasmAmmo, flaresRemaining: this.flaresRemaining, gunAmmo: this.gunAmmo,
      playerHealth: this.playerHealth, score: this.score, attackersDestroyed: this.attackersDestroyed,
      playerMissilesFired: this.playerMissilesFired, friendlyHealth: this.carrierBattle.friendly.health,
    };
  }

  public restoreCarrierRecovery(checkpoint: CarrierRecoveryCheckpoint): void {
    if (!this.carrierBattle || this.carrierBattle.enemy.health > 0) throw new Error("Carrier recovery is not available");
    this.ammo = checkpoint.ammo;
    this.sidewinderAmmo = checkpoint.sidewinderAmmo;
    this.externalMissileAmmo = checkpoint.externalMissileAmmo;
    this.externalSidewinderAmmo = checkpoint.externalSidewinderAmmo;
    this.lrasmAmmo = checkpoint.lrasmAmmo;
    this.flaresRemaining = checkpoint.flaresRemaining;
    this.gunAmmo = checkpoint.gunAmmo;
    this.playerHealth = checkpoint.playerHealth;
    this.score = checkpoint.score;
    this.attackersDestroyed = checkpoint.attackersDestroyed;
    this.playerMissilesFired = checkpoint.playerMissilesFired;
    this.carrierBattle.friendly.health = checkpoint.friendlyHealth;
    this.carrierRecoveryComplete = false;
    this.enemies.length = 0;
    this.missiles.length = 0;
    this.flares.length = 0;
    this.pendingFlares = 0;
    this.flareCooldownSec = 0;
    this.gunProjectiles.length = 0;
    this.enemyExplosions.length = 0;
    this.gunCooldown = 0;
    this.previousFire = false;
    this.previousFlare = false;
    this.previousCycle = false;
    this.lockTargetId = null;
    this.lockProgress = 0;
    this.lockTrackingTimeSec = 0;
    this.hitConfirmedRemainingSec = 0;
  }

  public updateFriendlyCarrier(position: { x: number; y: number; z: number }): void {
    if (this.carrierBattle) Object.assign(this.carrierBattle.friendly, position);
  }

  public get carrierRecoveryPending(): boolean {
    return !!this.carrierBattle && this.carrierBattle.enemy.health <= 0 &&
      this.carrierBattle.friendly.health > 0 && !this.carrierRecoveryComplete;
  }

  public completeCarrierRecovery(): void {
    if (this.carrierRecoveryPending) this.carrierRecoveryComplete = true;
  }

  public setEnemiesEnabled(enabled: boolean, snapshot: Float64Array): void {
    if (this.enemiesEnabled === enabled) return;
    this.enemiesEnabled = enabled;
    this.resetEncounter(snapshot);
  }

  public setCrazyMode(enabled: boolean, snapshot: Float64Array): void {
    if (this.crazyMode === enabled) return;
    this.crazyMode = enabled;
    if (enabled) this.resupply();
    this.resetEncounter(snapshot);
  }

  private resetEncounter(snapshot: Float64Array): void {
    this.enemies.length = 0;
    this.missiles.length = 0;
    this.flares.length = 0;
    this.pendingFlares = 0;
    this.flareCooldownSec = 0;
    this.enemyExplosions.length = 0;
    this.lockIndex = 0;
    this.lockTargetId = null;
    this.lockProgress = 0;
    this.lockTrackingTimeSec = 0;
    this.previousCycle = false;
    this.previousFire = false;
    this.previousFlare = false;
    this.challengeAttackTimer = 12;
    this.challengeAttackGroupActive = false;
    this.hasTakenOff = snapshot[1] > 1_000 || snapshot[10] > 80;
    this.wave = 0;
    this.waveSpawnTimer = this.enemiesEnabled && this.hasTakenOff
      ? this.mission.waves.spawnDelayAfterTakeoffSec
      : null;
    this.awaitingWaveResupply = false;
  }

  public setGuaranteedPlayerMissileHits(enabled: boolean): void {
    this.guaranteePlayerMissileHits = enabled;
  }

  public setGunHitRadius(radiusM: number): void {
    if (!Number.isFinite(radiusM) || radiusM < 7 || radiusM > 250) {
      throw new RangeError("Gun hit radius must be between 7 and 250 meters");
    }
    this.gunHitRadiusM = radiusM;
  }

  public hasLowConsumable(fuelFraction: number, includeLrasm = true): boolean {
    const missileCapacity = this.initialAmmo + this.initialSidewinderAmmo;
    return fuelFraction <= 0.25 ||
      (missileCapacity > 0 && (this.ammo + this.sidewinderAmmo) / missileCapacity <= 0.25) ||
      (includeLrasm && this.initialLrasmAmmo > 0 && this.lrasmAmmo === 0) ||
      (this.initialFlares > 0 && this.flaresRemaining / this.initialFlares <= 0.25) ||
      (this.initialGunAmmo > 0 && this.gunAmmo / this.initialGunAmmo <= 0.25);
  }

  public getPayloadMassKg(config: AircraftConfig): number {
    return storesMassKg(config, this.ammo, this.sidewinderAmmo, this.flaresRemaining, this.gunAmmo) +
      this.lrasmAmmo * LRASM_MASS_KG;
  }

  public getPayloadDragAreaM2(): number {
    return getExternalStoresDragAreaM2(
      this.initialExternalMissileAmmo + this.initialExternalSidewinderAmmo + this.initialLrasmAmmo,
      this.externalMissileAmmo + this.externalSidewinderAmmo + this.lrasmAmmo
    );
  }

  public resupply(): boolean {
    this.ammo = this.initialAmmo;
    this.externalMissileAmmo = this.initialExternalMissileAmmo;
    this.externalSidewinderAmmo = this.initialExternalSidewinderAmmo;
    this.sidewinderAmmo = this.initialSidewinderAmmo;
    this.lrasmAmmo = this.initialLrasmAmmo;
    this.flaresRemaining = this.initialFlares;
    this.gunAmmo = this.initialGunAmmo;
    this.lockIndex = 0;
    this.lockTargetId = null;
    this.lockProgress = 0;
    this.lockTrackingTimeSec = 0;
    const furtherEnemiesInbound = this.awaitingWaveResupply;
    if (furtherEnemiesInbound) {
      this.awaitingWaveResupply = false;
      this.waveSpawnTimer =
        this.mission.waves.reloadedMessageDurationSec +
        this.mission.waves.delayAfterReloadSec;
    }
    return furtherEnemiesInbound;
  }

  public step(
    dt: number,
    snapshot: Float64Array,
    buttons: number,
    groundHeight: (x: number, z: number) => number,
    fuelFraction = 1
  ): void {
    const h = Math.min(Math.max(dt, 0), 0.05);
    if (h <= 0) return;
    this.hitConfirmedRemainingSec = Math.max(0, this.hitConfirmedRemainingSec - h);
    if (this.carrierBattle &&
        (this.carrierBattle.enemy.health <= 0 || this.carrierBattle.friendly.health <= 0)) {
      this.enemies.length = 0;
      this.missiles.length = 0;
      this.lockTargetId = null;
      this.lockProgress = 0;
      this.lockTrackingTimeSec = 0;
      this.updateEnemyExplosions(h);
      return;
    }
    this.updateFlareSequence(h, snapshot);

    const cycle = (buttons & BTN_LOCK_CYCLE) !== 0;
    const fire = (buttons & BTN_MISSILE_FIRE) !== 0;
    const dropFlare = (buttons & BTN_FLARE_DROP) !== 0;
    if (cycle && !this.previousCycle) this.cycleTarget(snapshot);
    if (fire && !this.previousFire) this.firePlayerMissile(snapshot);
    if (dropFlare && !this.previousFlare) this.dropFlare(snapshot);
    this.previousCycle = cycle;
    this.previousFire = fire;
    this.previousFlare = dropFlare;

    this.updateEnemies(h, snapshot, groundHeight);
    this.updateGun(h, snapshot, (buttons & BTN_GUN_FIRE) !== 0, groundHeight);
    this.updateLock(h, snapshot);
    this.fireEnemyMissiles(snapshot);
    this.updateFlares(h);
    this.updateEnemyExplosions(h);
    this.updateMissiles(h, snapshot);
    if (this.lockTargetId === "enemy-carrier" && this.carrierBattle &&
        (this.carrierBattle.enemy.health <= 0 || this.carrierBattle.friendly.health <= 0 ||
         (this.lrasmAmmo === 0 && !this.missiles.some((missile) =>
           missile.team === "player" && missile.type === "lrasm" && missile.targetId === "enemy-carrier")))) {
      this.lockTargetId = null;
      this.lockProgress = 0;
      this.lockTrackingTimeSec = 0;
    }
    this.removeDestroyedEnemies();
    if (!this.crazyMode && this.hasLowConsumable(fuelFraction, !this.carrierBattle)) {
      this.awaitingWaveResupply = true;
      this.waveSpawnTimer = null;
    }
    this.updateWave(h, snapshot, groundHeight);
    this.updateCarrierChallenge(h, snapshot);
  }

  // A supplied buffer is overwritten; use separate buffers when retaining a previous frame.
  public getFrame(snapshot: Float64Array, target: CombatFrameBuffer = createCombatFrameBuffer()): CombatFrameBuffer {
    let nearestThreatDistM: number | null = null;
    let incomingBearingRad: number | null = null;
    let incomingMissileType: "radar" | "infrared" | undefined;
    let carrierSam: CarrierBattleFrame["carrierSam"];
    const forward = playerForward(snapshot);
    const right = rotateByQuaternion(1, 0, 0, snapshot);
    for (const missile of this.missiles) {
      if (missile.team !== "enemy" || missile.targetId !== "player") continue;
      const dx = missile.x - snapshot[0];
      const dy = missile.y - snapshot[1];
      const dz = missile.z - snapshot[2];
      const distance = Math.hypot(dx, dy, dz);
      if (missile.radar?.sourceEnemyId === "enemy-carrier" &&
          (!carrierSam || distance < carrierSam.distanceM)) {
        carrierSam = {
          distanceM: distance,
          remainingSec: Math.max(0, MISSILE_TTL_SEC - missile.age),
          phase: missile.radar.phase === "active" ? "active" :
            missile.radar.supported ? "supported" : missile.radar.phase,
        };
      }
      if (nearestThreatDistM === null || distance < nearestThreatDistM) {
        nearestThreatDistM = distance;
        incomingMissileType = missile.type === "sidewinder" ? "infrared" : "radar";
        const horizontalRight = dx * right.x + dz * right.z;
        const forwardComponent = dx * forward.x + dy * forward.y + dz * forward.z;
        incomingBearingRad = Math.atan2(horizontalRight, forwardComponent);
      }
    }

    let count = 0;
    let tracking = false;
    for (const enemy of this.enemies) {
      if (enemy.health <= 0) continue;
      tracking ||= enemy.trackingTimeSec > 0;
      const out = target.enemies[count] ?? (target.enemies[count] = {
        id: "", x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, heading: 0, state: "PATROL", health: 0,
      });
      out.id = enemy.id; out.x = enemy.x; out.y = enemy.y; out.z = enemy.z;
      out.vx = enemy.vx; out.vy = enemy.vy; out.vz = enemy.vz;
      out.heading = enemy.heading; out.state = enemy.state; out.health = enemy.health;
      out.role = enemy.role;
      count++;
    }
    target.enemies.length = count;
    for (let i = 0; i < this.missiles.length; i++) {
      const missile = this.missiles[i];
      const out = target.missiles[i] ?? (target.missiles[i] = {
        id: "", team: "player", targetId: "", x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
      });
      out.id = missile.id; out.team = missile.team; out.targetId = missile.targetId;
      out.x = missile.x; out.y = missile.y; out.z = missile.z;
      out.vx = missile.vx; out.vy = missile.vy; out.vz = missile.vz;
      out.type = missile.type; out.deploying = missile.deploying;
      out.hitChance = missile.type === "lrasm" ? missile.hitChance : undefined;
      out.guidancePhase = missile.radar?.phase ??
        (missile.type === "sidewinder" ? "infrared" : undefined);
    }
    target.missiles.length = this.missiles.length;
    for (let i = 0; i < this.flares.length; i++) {
      const flare = this.flares[i];
      const out = target.flareEffects[i] ?? (target.flareEffects[i] = { id: "", x: 0, y: 0, z: 0, age: 0 });
      out.id = flare.id; out.x = flare.x; out.y = flare.y; out.z = flare.z; out.age = flare.age;
    }
    target.flareEffects.length = this.flares.length;
    for (let i = 0; i < this.enemyExplosions.length; i++) {
      const explosion = this.enemyExplosions[i];
      const out = target.enemyExplosions[i] ?? (target.enemyExplosions[i] = {
        id: "", x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0,
      });
      out.id = explosion.id; out.x = explosion.x; out.y = explosion.y; out.z = explosion.z;
      out.vx = explosion.vx; out.vy = explosion.vy; out.vz = explosion.vz; out.age = explosion.age;
      out.kind = explosion.kind;
    }
    target.enemyExplosions.length = this.enemyExplosions.length;
    for (let i = 0; i < this.gunProjectiles.length; i++) {
      const projectile = this.gunProjectiles[i];
      const out = target.gunProjectiles[i] ?? (target.gunProjectiles[i] = {
        x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0,
      });
      out.x = projectile.x; out.y = projectile.y; out.z = projectile.z;
      out.vx = projectile.vx; out.vy = projectile.vy; out.vz = projectile.vz; out.age = projectile.age;
    }
    target.gunProjectiles.length = this.gunProjectiles.length;
    target.wave = this.wave;
    target.gunAmmo = this.gunAmmo;
    target.gunCapacity = this.initialGunAmmo;
    target.gunShotCount = this.gunShotCount;
    target.lockedTargetId = this.lockTargetId;
    target.lockProgress = this.lockProgress;
    target.lockTrackQuality = this.lockTargetId ? this.getTrackQuality(this.lockTrackingTimeSec) : 0;
    target.enemyTrackingPlayer = tracking;
    target.ammo = this.ammo + this.sidewinderAmmo;
    target.sidewinderAmmo = this.initialSidewinderAmmo > 0 ? this.sidewinderAmmo : undefined;
    target.externalMissileAmmo = this.initialExternalMissileAmmo > 0 ? this.externalMissileAmmo : undefined;
    target.externalSidewinderAmmo = this.initialExternalSidewinderAmmo > 0 ? this.externalSidewinderAmmo : undefined;
    target.lrasmAmmo = this.initialLrasmAmmo > 0 ? this.lrasmAmmo : undefined;
    target.flares = this.flaresRemaining;
    target.playerHealth = this.playerHealth;
    target.score = this.score;
    target.hitConfirmedRemainingSec = this.hitConfirmedRemainingSec;
    target.missileLaunchCount = this.missileLaunchCount;
    target.flareDropCount = this.flareDropCount;
    target.nearMissCount = this.nearMissCount;
    target.nearestThreatDistM = nearestThreatDistM;
    target.incomingBearingRad = incomingBearingRad;
    target.incomingMissileType = incomingMissileType;
    target.missionComplete = this.enemiesEnabled && !this.crazyMode &&
      this.wave >= this.mission.waves.enemyCounts.length && this.enemies.length === 0;
    if (this.carrierBattle) {
      const attacker = this.enemies
        .filter((enemy) => enemy.role === "attacker" && enemy.health > 0)
        .sort((a, b) => Math.hypot(a.x - this.carrierBattle!.friendly.x, a.z - this.carrierBattle!.friendly.z) -
          Math.hypot(b.x - this.carrierBattle!.friendly.x, b.z - this.carrierBattle!.friendly.z))[0];
      const defenseRange = Math.hypot(
        snapshot[0] - this.carrierBattle.enemy.x, snapshot[1] - this.carrierBattle.enemy.y,
        snapshot[2] - this.carrierBattle.enemy.z
      );
      target.carrierBattle = {
        friendly: { ...this.carrierBattle.friendly },
        enemy: { ...this.carrierBattle.enemy },
        lrasmAmmo: this.lrasmAmmo,
        failed: this.carrierBattle.friendly.health <= 0,
        landingPractice: this.carrierBattle.landingPractice,
        challenge: this.carrierBattle.challenge,
        defenseRangeM: this.carrierBattle.challenge && this.carrierBattle.enemy.health > 0 &&
          defenseRange <= CARRIER_DEFENSE_WARNING_M ? defenseRange : undefined,
        defenseLockProgress: this.carrierBattle.challenge ? this.carrierDefenseLockSec / CARRIER_DEFENSE_ACQUIRE_SEC : undefined,
        attackerBearingDeg: attacker ? (Math.round(Math.atan2(attacker.x - snapshot[0], snapshot[2] - attacker.z) * 180 / Math.PI) + 360) % 360 : undefined,
        attackerEtaSec: attacker ? Math.max(0, (Math.hypot(attacker.x - this.carrierBattle.friendly.x,
          attacker.z - this.carrierBattle.friendly.z) - 6_000) / 300) : undefined,
        nextAttackerLaunchSec: this.carrierBattle.challenge && this.enemiesEnabled && this.hasTakenOff &&
          this.carrierBattle.enemy.health > 0 && this.carrierBattle.friendly.health > 0 &&
          !attacker && this.challengeAttackTimer <= ATTACKER_WARNING_SEC
          ? Math.max(0, this.challengeAttackTimer) : undefined,
        carrierSam,
        attackersDestroyed: this.attackersDestroyed,
        playerMissilesFired: this.playerMissilesFired,
      };
      target.missionComplete = this.carrierRecoveryComplete && !target.carrierBattle.failed;
    } else {
      target.carrierBattle = undefined;
    }
    return target;
  }

  public get isPlayerDestroyed(): boolean {
    return this.playerHealth <= 0;
  }

  private cycleTarget(snapshot: Float64Array): void {
    if (!this.isArmed) return;
    const candidates = this.getLockCandidates(snapshot);
    if (candidates.length === 0) {
      this.lockTargetId = null;
      this.lockProgress = 0;
      this.lockTrackingTimeSec = 0;
      this.lockIndex = 0;
      return;
    }
    const currentIndex = candidates.findIndex((enemy) => enemy.id === this.lockTargetId);
    if (candidates.length === 1 && currentIndex === 0) return;
    this.lockIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % candidates.length;
    this.lockTargetId = candidates[this.lockIndex].id;
    this.lockProgress = 0;
    this.lockTrackingTimeSec = 0;
  }

  private getLockCandidates(snapshot: Float64Array): CombatContact[] {
    const forward = playerForward(snapshot);
    const candidates: CombatContact[] = [...this.enemies];
    if (this.carrierBattle && (this.lrasmAmmo > 0 ||
        this.missiles.some((missile) => missile.type === "lrasm" && missile.targetId === "enemy-carrier"))) {
      candidates.push(this.carrierBattle.enemy);
    }
    return candidates
      .filter((enemy) => {
        if (enemy.health <= 0) return false;
        const dx = enemy.x - snapshot[0];
        const dy = enemy.y - snapshot[1];
        const dz = enemy.z - snapshot[2];
        const distance = Math.hypot(dx, dy, dz);
        const range = enemy.id === "enemy-carrier" ? LRASM_LAUNCH_RANGE_M : this.mission.lock.rangeM;
        const halfAngle = enemy.id !== "enemy-carrier" && enemy.id === this.lockTargetId &&
          this.lockProgress >= 1 ? RADAR_GIMBAL_HALF_ANGLE_DEG : this.mission.lock.halfAngleDeg;
        return distance <= range &&
          (forward.x * dx + forward.y * dy + forward.z * dz) / distance >=
            Math.cos((halfAngle * Math.PI) / 180);
      })
      .sort((a, b) => {
        const da = Math.hypot(a.x - snapshot[0], a.y - snapshot[1], a.z - snapshot[2]);
        const db = Math.hypot(b.x - snapshot[0], b.y - snapshot[1], b.z - snapshot[2]);
        return da - db;
      });
  }

  private updateLock(dt: number, snapshot: Float64Array): void {
    if (!this.isArmed) return;
    const candidates = this.getLockCandidates(snapshot);
    let target = candidates.find((enemy) => enemy.id === this.lockTargetId);
    if (!target) {
      this.lockProgress = Math.max(0, this.lockProgress - dt * 1.5);
      this.lockTrackingTimeSec = 0;
      if (this.lockProgress === 0) {
        target = candidates[0];
        this.lockTargetId = target?.id ?? null;
      }
    }
    if (target) {
      const progress = this.lockProgress + dt / this.mission.lock.acquisitionTimeSec;
      this.lockProgress = progress >= 1 - 1e-9 ? 1 : progress;
      this.lockTrackingTimeSec += dt;
    }
  }

  private getTrackQuality(trackingTimeSec: number): number {
    const duration = this.mission.lock.fullTrackQualityTimeSec - this.mission.lock.acquisitionTimeSec;
    return duration > 0 ? Math.max(0, Math.min(1,
      (trackingTimeSec - this.mission.lock.acquisitionTimeSec) / duration)) : 1;
  }

  private createRadarTrack(target: KinematicTarget, trackingTimeSec: number, sourceEnemyId?: string): NonNullable<Missile["radar"]> {
    const velocityAccuracy = 0.85 + 0.15 * this.getTrackQuality(trackingTimeSec);
    return {
      x: target.x, y: target.y, z: target.z,
      vx: target.vx * velocityAccuracy, vy: target.vy * velocityAccuracy, vz: target.vz * velocityAccuracy,
      velocityAccuracy, sourceEnemyId, terminal: false, active: false, supported: true, phase: "supported",
    };
  }

  private updateRadarTrack(missile: Missile, snapshot: Float64Array, dt: number): void {
    const radar = missile.radar;
    if (!radar) return;
    const target: KinematicTarget | undefined = missile.targetId === "player"
      ? { x: snapshot[0], y: snapshot[1], z: snapshot[2], vx: snapshot[3], vy: snapshot[4], vz: snapshot[5] }
      : this.enemies.find((enemy) => enemy.id === missile.targetId && enemy.health > 0);
    if (!target) return;

    const source = missile.team === "enemy"
      ? this.enemies.find((enemy) => enemy.id === radar.sourceEnemyId && enemy.health > 0) : undefined;
    const carrierSource = missile.team === "enemy" && radar.sourceEnemyId === "enemy-carrier" &&
      this.carrierBattle?.enemy.health ? this.carrierBattle.enemy : undefined;
    const sourcePosition = source ?? carrierSource ?? { x: snapshot[0], y: snapshot[1], z: snapshot[2] };
    const sourceForward = source
      ? { x: -Math.sin(source.heading), y: 0, z: -Math.cos(source.heading) } : playerForward(snapshot);
    const sx = target.x - sourcePosition.x;
    const sy = target.y - sourcePosition.y;
    const sz = target.z - sourcePosition.z;
    const sourceDistance = Math.hypot(sx, sy, sz);
    const support = !radar.active && sourceDistance > 0 &&
      sourceDistance <= (carrierSource ? CARRIER_DEFENSE_TRACK_M :
        missile.team === "player" ? this.mission.lock.rangeM : this.enemyDetectionRangeM ?? 12_000) &&
      (carrierSource || sourceForward.x * sx + sourceForward.y * sy + sourceForward.z * sz >= sourceDistance * RADAR_GIMBAL_COS) &&
      (missile.team === "player" ? this.lockTargetId === missile.targetId && this.lockProgress >= 1 : !!source || !!carrierSource);
    radar.supported = support;

    if (support) {
      radar.x = target.x; radar.y = target.y; radar.z = target.z;
      radar.vx = target.vx * radar.velocityAccuracy;
      radar.vy = target.vy * radar.velocityAccuracy;
      radar.vz = target.vz * radar.velocityAccuracy;
    } else {
      radar.x += radar.vx * dt; radar.y += radar.vy * dt; radar.z += radar.vz * dt;
    }

    const dx = target.x - missile.x;
    const dy = target.y - missile.y;
    const dz = target.z - missile.z;
    const distance = Math.hypot(dx, dy, dz);
    const current = normalized(missile.vx, missile.vy, missile.vz);
    const prediction = normalized(radar.x - missile.x, radar.y - missile.y, radar.z - missile.z);
    const inView = distance > 0 && current.x * dx + current.y * dy + current.z * dz >=
      distance * MISSILE_SEEKER_HALF_ANGLE_COS;
    const inSearch = radar.phase === "active" ||
      prediction.x * dx + prediction.y * dy + prediction.z * dz >= distance * RADAR_SEARCH_COS;
    const seekerRange = radar.sourceEnemyId === "enemy-carrier" ? CARRIER_SAM_SEEKER_RANGE_M : RADAR_SEEKER_RANGE_M;
    if (!missile.deploying && Math.hypot(radar.x - missile.x, radar.y - missile.y, radar.z - missile.z)
        <= seekerRange) radar.terminal = true;
    const acquired = radar.terminal && distance <= seekerRange && inView && inSearch;
    if (acquired) {
      radar.active = true;
      radar.phase = "active";
      radar.x = target.x; radar.y = target.y; radar.z = target.z;
      radar.vx = target.vx; radar.vy = target.vy; radar.vz = target.vz;
    } else {
      radar.phase = radar.terminal ? "search" : support ? "supported" : "coast";
    }
  }

  private firePlayerMissile(snapshot: Float64Array): void {
    if (this.lockTargetId === "enemy-carrier") {
      this.fireLrasm(snapshot);
      return;
    }
    if (!this.isArmed || this.ammo + this.sidewinderAmmo <= 0 || !this.lockTargetId || this.lockProgress < 1) return;
    const target = this.enemies.find(
      (enemy) => enemy.id === this.lockTargetId && enemy.health > 0
    );
    if (!target) return;
    const distance = Math.hypot(target.x - snapshot[0], target.y - snapshot[1], target.z - snapshot[2]);
    const useSidewinder = this.sidewinderAmmo > 0 &&
      distance <= SIDEWINDER_MAX_RANGE_M &&
      (distance <= SIDEWINDER_SELECTION_RANGE_M || this.ammo === 0);
    if (!useSidewinder && this.ammo === 0) return;
    const nose = playerForward(snapshot);
    const speed = snapshot[10] + 650;
    const external = useSidewinder ? this.externalSidewinderAmmo > 0 : this.externalMissileAmmo > 0;
    const deploy = this.internalMissileBay && !external;
    const deploymentSide = useSidewinder ? (this.sidewinderAmmo % 2 === 0 ? -1 : 1) : 0;
    const bay = rotateByQuaternion(deploymentSide * 1.5, -0.5, 0, snapshot);
    const mount = external
      ? this.externalMountAircraft === "f35c"
        ? f35cExternalMissileMount(
            (useSidewinder ? this.externalSidewinderAmmo : this.externalMissileAmmo) - 1,
            useSidewinder ? "sidewinder" : "amraam"
          )
        : f22ExternalMissileMount(this.externalMissileAmmo - 1)
      : null;
    const externalOffset = mount ? rotateByQuaternion(mount.x, mount.y, mount.z, snapshot) : null;
    this.missiles.push({
      id: `missile-${this.nextMissileId++}`,
      team: "player",
      targetId: target.id,
      x: snapshot[0] + (deploy ? bay.x : externalOffset?.x ?? nose.x * 10),
      y: snapshot[1] + (deploy ? bay.y : externalOffset?.y ?? nose.y * 10),
      z: snapshot[2] + (deploy ? bay.z : externalOffset?.z ?? nose.z * 10),
      vx: snapshot[3] + nose.x * (deploy ? 0 : speed),
      vy: snapshot[4] + nose.y * (deploy ? 0 : speed),
      vz: snapshot[5] + nose.z * (deploy ? 0 : speed),
      type: useSidewinder ? "sidewinder" : undefined,
      deploying: deploy,
      deploymentSide,
      age: 0,
      distanceTravelled: 0,
      decoyed: false,
      nearMissWarned: false,
      assisted: this.guaranteePlayerMissileHits,
      radar: useSidewinder ? undefined : this.createRadarTrack(target, this.lockTrackingTimeSec),
    });
    if (!this.crazyMode) {
      if (useSidewinder) {
        this.sidewinderAmmo--;
        if (external) this.externalSidewinderAmmo--;
      }

      else {
        this.ammo--;
        if (external) this.externalMissileAmmo--;
      }
    }
    this.missileLaunchCount++;
    this.playerMissilesFired++;
  }

  private fireLrasm(snapshot: Float64Array): void {
    const target = this.carrierBattle?.enemy;
    if (!target || target.health <= 0 || this.lrasmAmmo <= 0 || this.lockProgress < 1 ||
        !this.getLockCandidates(snapshot).some((candidate) => candidate.id === target.id)) return;
    const forward = playerForward(snapshot);
    const mount = f35cExternalMissileMount((this.lrasmAmmo - 1) % 2, "lrasm");
    const side = Math.sign(mount.x);
    const offset = rotateByQuaternion(mount.x, mount.y, mount.z, snapshot);
    this.missiles.push({
      id: `missile-${this.nextMissileId++}`, team: "player", targetId: target.id, type: "lrasm",
      x: snapshot[0] + offset.x, y: snapshot[1] + offset.y, z: snapshot[2] + offset.z,
      vx: snapshot[3] + forward.x * 30, vy: snapshot[4] + forward.y * 30, vz: snapshot[5] + forward.z * 30,
      deploying: true, deploymentSide: side,
      age: 0, distanceTravelled: 0, decoyed: false, nearMissWarned: false, assisted: false,
      hitChance: 0.5,
    });
    if (!this.crazyMode) this.lrasmAmmo--;
    this.missileLaunchCount++;
    this.playerMissilesFired++;
  }

  private updateGun(
    dt: number,
    snapshot: Float64Array,
    firing: boolean,
    groundHeight: (x: number, z: number) => number
  ): void {
    for (let i = this.gunProjectiles.length - 1; i >= 0; i--) {
      if (!this.advanceGunProjectile(this.gunProjectiles[i], dt, groundHeight)) {
        this.gunProjectiles.splice(i, 1);
      }
    }

    if (!firing || this.gunAmmo <= 0) {
      this.gunCooldown = Math.max(0, this.gunCooldown - dt);
      return;
    }
    let shotTime = this.gunCooldown;
    const forward = playerForward(snapshot);
    while (shotTime < dt - 1e-10 && this.gunAmmo > 0) {
      const projectile: CombatProjectile = {
        x: snapshot[0] + forward.x * GUN_MUZZLE_OFFSET_M,
        y: snapshot[1] + forward.y * GUN_MUZZLE_OFFSET_M,
        z: snapshot[2] + forward.z * GUN_MUZZLE_OFFSET_M,
        vx: snapshot[3] + forward.x * GUN_MUZZLE_SPEED_MPS,
        vy: snapshot[4] + forward.y * GUN_MUZZLE_SPEED_MPS,
        vz: snapshot[5] + forward.z * GUN_MUZZLE_SPEED_MPS,
        age: 0,
      };
      if (!this.crazyMode) this.gunAmmo--;
      this.gunShotCount++;
      if (this.advanceGunProjectile(projectile, dt - shotTime, groundHeight)) {
        this.gunProjectiles.push(projectile);
      }
      shotTime += 1 / this.gunRoundsPerSecond;
    }
    this.gunCooldown = Math.max(0, shotTime - dt);
  }

  private advanceGunProjectile(
    projectile: CombatProjectile,
    dt: number,
    groundHeight: (x: number, z: number) => number
  ): boolean {
    const startX = projectile.x;
    const startY = projectile.y;
    const startZ = projectile.z;
    integrateGunProjectile(projectile, dt);
    for (const enemy of this.enemies) {
      if (enemy.health <= 0) continue;
      const x = startX - (enemy.x - enemy.vx * dt);
      const y = startY - (enemy.y - enemy.vy * dt);
      const z = startZ - (enemy.z - enemy.vz * dt);
      const dx = projectile.x - startX - enemy.vx * dt;
      const dy = projectile.y - startY - enemy.vy * dt;
      const dz = projectile.z - startZ - enemy.vz * dt;
      const lengthSquared = dx * dx + dy * dy + dz * dz;
      const t = lengthSquared > 0
        ? Math.max(0, Math.min(1, -(x * dx + y * dy + z * dz) / lengthSquared))
        : 0;
      if (Math.hypot(x + t * dx, y + t * dy, z + t * dz) <= this.gunHitRadiusM) {
        enemy.health = Math.max(0, enemy.health - 0.2);
        this.hitConfirmedRemainingSec = 2.5;
        if (enemy.health <= 0.000001) this.destroyEnemy(enemy);
        return false;
      }
    }
    return projectile.age < GUN_LIFETIME_SEC &&
      projectile.y > groundHeight(projectile.x, projectile.z);
  }

  private destroyEnemy(enemy: Enemy): void {
    enemy.health = 0;
    this.score++;
    if (enemy.role === "attacker") this.attackersDestroyed++;
    this.hitConfirmedRemainingSec = 2.5;
    this.enemyExplosions.push({
      id: `enemy-explosion-${this.nextExplosionId++}`,
      x: enemy.x,
      y: enemy.y,
      z: enemy.z,
      vx: enemy.vx,
      vy: enemy.vy,
      vz: enemy.vz,
      age: 0,
    });
  }

  private dropFlare(snapshot: Float64Array): void {
    if (!this.isArmed || this.flaresRemaining <= 0) return;
    this.pendingFlares += FLARES_PER_DROP;
    if (this.flareCooldownSec <= 0) this.deployFlare(snapshot);
    if (!this.crazyMode) this.flaresRemaining--;
    this.flareDropCount++;
  }

  private updateFlareSequence(dt: number, snapshot: Float64Array): void {
    const remaining = this.flareCooldownSec - dt;
    if (this.pendingFlares > 0 && remaining < 1e-9) {
      this.deployFlare(snapshot);
      this.flareCooldownSec += Math.min(remaining, 0);
    } else {
      this.flareCooldownSec = Math.max(0, remaining);
    }
  }

  private deployFlare(snapshot: Float64Array): void {
    const angle = (this.nextFlareId - 1) % FLARES_PER_DROP * 2 * Math.PI / FLARES_PER_DROP;
    const x = Math.cos(angle);
    const z = Math.sin(angle);
    const offset = rotateByQuaternion(x * 2, -2, z * 2, snapshot);
    const velocity = rotateByQuaternion(
      x * FLARE_SPREAD_SPEED_MPS, -FLARE_DROP_SPEED_MPS, z * FLARE_SPREAD_SPEED_MPS, snapshot
    );
    this.flares.push({
      id: `flare-${this.nextFlareId++}`,
      x: snapshot[0] + offset.x,
      y: snapshot[1] + offset.y,
      z: snapshot[2] + offset.z,
      vx: snapshot[3] + velocity.x,
      vy: snapshot[4] + velocity.y,
      vz: snapshot[5] + velocity.z,
      age: 0,
    });
    this.pendingFlares--;
    this.flareCooldownSec = FLARE_INTERVAL_SEC;
  }

  private updateEnemies(
    dt: number,
    snapshot: Float64Array,
    groundHeight: (x: number, z: number) => number
  ): void {
    for (const enemy of this.enemies) {
      if (enemy.health <= 0) continue;

      enemy.fireCooldown -= dt;
      const dx = snapshot[0] - enemy.x;
      const dy = snapshot[1] - enemy.y;
      const dz = snapshot[2] - enemy.z;
      const distance = Math.hypot(dx, dy, dz);
      const enemyMissileNearby = this.missiles.find((missile) =>
        missile.team === "player" &&
        missile.targetId === enemy.id &&
        Math.hypot(missile.x - enemy.x, missile.y - enemy.y, missile.z - enemy.z) <
          ENEMY_EVADE_RANGE_M
      );
      const detected = this.enemyDetectionRangeM === null
        ? distance < 18_000 : distance <= this.enemyDetectionRangeM;
      enemy.state = enemyMissileNearby ? "EVADE" : detected ? "ENGAGE" : "PATROL";

      const carrier = this.carrierBattle?.friendly;
      if (this.enemyDetectionRangeM === null || detected || enemyMissileNearby || carrier) {
        const evadeWithoutDetection = this.enemyDetectionRangeM !== null && !detected && enemyMissileNearby;
        const desiredHeading = evadeWithoutDetection
          ? headingOf(enemyMissileNearby.x - enemy.x, enemyMissileNearby.z - enemy.z) + Math.PI / 2
          : enemy.role === "attacker" && carrier && !enemyMissileNearby
          ? headingOf(carrier.x - enemy.x, carrier.z - enemy.z)
          : carrier && !detected
          ? headingOf(carrier.x - enemy.x, carrier.z - enemy.z)
          : headingOf(dx, dz) + (enemy.state === "EVADE" ? Math.PI / 2 : 0);
        const evadeTurnRate = enemy.role === "interceptor" && this.carrierBattle?.challenge
          ? CHALLENGE_INTERCEPTOR_EVADE_TURN_RATE_RAD_SEC : ENEMY_EVADE_TURN_RATE_RAD_SEC;
        const maxTurn = (enemy.state === "EVADE" ? evadeTurnRate : 0.24) * dt;
        enemy.heading += Math.max(-maxTurn, Math.min(maxTurn, angleDifference(enemy.heading, desiredHeading)));
      }
      const challengeInterceptor = enemy.role === "interceptor" && this.carrierBattle?.challenge;
      const targetSpeed = this.crazyMode ? CRAZY_ENEMY_SPEED_MPS :
        enemy.state === "EVADE" ? challengeInterceptor ? 340 : 390 : 300;
      const currentSpeed = Math.hypot(enemy.vx, enemy.vz);
      const speed = challengeInterceptor
        ? currentSpeed + Math.max(-CHALLENGE_INTERCEPTOR_ACCELERATION_MPS2 * dt,
          Math.min(CHALLENGE_INTERCEPTOR_ACCELERATION_MPS2 * dt, targetSpeed - currentSpeed))
        : targetSpeed;
      const oldY = enemy.y;
      enemy.vx = -Math.sin(enemy.heading) * speed;
      enemy.vz = -Math.cos(enemy.heading) * speed;
      enemy.x += enemy.vx * dt;
      enemy.z += enemy.vz * dt;
      if (this.enemyDetectionRangeM === null || detected) {
        enemy.y += Math.max(-35, Math.min(35, snapshot[1] - enemy.y)) * dt;
      }
      enemy.y = Math.max(enemy.y, groundHeight(enemy.x, enemy.z) + 120);
      enemy.vy = (enemy.y - oldY) / dt;
      const targetDirection = normalized(
        snapshot[0] - enemy.x, snapshot[1] - enemy.y, snapshot[2] - enemy.z
      );
      const tracking = enemy.state === "ENGAGE" && distance <= (this.enemyDetectionRangeM ?? 12_000) &&
        -Math.sin(enemy.heading) * targetDirection.x -
        Math.cos(enemy.heading) * targetDirection.z >= Math.cos((25 * Math.PI) / 180);
      enemy.trackingTimeSec = tracking ? enemy.trackingTimeSec + dt : 0;
    }
  }

  private updateWave(
    dt: number,
    snapshot: Float64Array,
    groundHeight: (x: number, z: number) => number
  ): void {
    if (!this.enemiesEnabled) return;
    if (!this.hasTakenOff) {
      const terrainHeight = groundHeight(snapshot[0], snapshot[2]);
      if (snapshot[1] > terrainHeight + 30 && snapshot[10] > 70) {
        this.hasTakenOff = true;
        this.waveSpawnTimer = this.mission.waves.spawnDelayAfterTakeoffSec;
      }
    }
    if (!this.hasTakenOff || this.awaitingWaveResupply) return;

    if (this.wave === 0) {
      this.waveSpawnTimer =
        (this.waveSpawnTimer ?? this.mission.waves.initialAirborneSpawnDelaySec) - dt;
      if (this.waveSpawnTimer <= 0) this.spawnWave(1, snapshot, groundHeight);
      return;
    }
    if (this.enemies.length > 0) return;
    if (!this.crazyMode && this.wave >= this.mission.waves.enemyCounts.length) {
      this.waveSpawnTimer = null;
      return;
    }
    const nextWave = this.wave + 1;
    this.waveSpawnTimer = (this.waveSpawnTimer ?? this.mission.waves.interWaveSpawnDelaySec) - dt;
    if (this.waveSpawnTimer <= 0) this.spawnWave(nextWave, snapshot, groundHeight);
  }

  private spawnWave(
    wave: number,
    snapshot: Float64Array,
    groundHeight: (x: number, z: number) => number
  ): void {
    this.wave = wave;
    this.waveSpawnTimer = null;
    const forward = playerForward(snapshot);
    const horizontalForward = normalized(forward.x, 0, forward.z);
    const horizontalRight = { x: -horizontalForward.z, y: 0, z: horizontalForward.x };
    const enemyCount = this.mission.waves.enemyCounts[
      this.crazyMode ? Math.min(wave - 1, this.mission.waves.enemyCounts.length - 1) : wave - 1
    ];
    if (enemyCount === undefined) {
      throw new RangeError(`Mission wave ${wave} is not configured`);
    }
    for (let i = 0; i < enemyCount; i++) {
      const spawnAngle = this.carrierBattle?.challenge
        ? (i % 2 === 0 ? 1 : -1) * (50 + this.random() * 40) * Math.PI / 180
        : wave >= 4
        ? this.random() * Math.PI * 2
        : (this.random() * 2 - 1) * ENEMY_SPAWN_HALF_ANGLE_RAD;
      const spawnForward = {
        x: horizontalForward.x * Math.cos(spawnAngle) + horizontalRight.x * Math.sin(spawnAngle),
        z: horizontalForward.z * Math.cos(spawnAngle) + horizontalRight.z * Math.sin(spawnAngle),
      };
      const offset = (i - (enemyCount - 1) / 2) * 1_800;
      const x = snapshot[0] + spawnForward.x * 12_000 + horizontalRight.x * offset;
      const z = snapshot[2] + spawnForward.z * 12_000 + horizontalRight.z * offset;
      const y = Math.max(
        snapshot[1] + 1_000 + (i - (enemyCount - 1) / 2) * 250,
        groundHeight(x, z) + 1_200
      );
      this.enemies.push({
        id: `enemy-${this.nextEnemyId++}`,
        x,
        y,
        z,
        heading: headingOf(snapshot[0] - x, snapshot[2] - z),
        state: "PATROL",
        role: this.carrierBattle?.challenge ? "interceptor" : undefined,
        radarArmed: !!this.carrierBattle?.challenge && (wave + i) % 2 === 0,
        health: this.crazyMode ? 0.2 : 1,
        fireCooldown: this.enemyDetectionRangeM === null ? 10 : this.mission.enemyRadar.initialFireCooldownSec,
        trackingTimeSec: 0,
        vx: -Math.sin(headingOf(snapshot[0] - x, snapshot[2] - z)) *
          (this.crazyMode ? CRAZY_ENEMY_SPEED_MPS : 300),
        vy: 0,
        vz: -Math.cos(headingOf(snapshot[0] - x, snapshot[2] - z)) *
          (this.crazyMode ? CRAZY_ENEMY_SPEED_MPS : 300),
      });
    }
  }

  private removeDestroyedEnemies(): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (this.enemies[i].health <= 0) this.enemies.splice(i, 1);
    }
  }

  private updateCarrierChallenge(dt: number, snapshot: Float64Array): void {
    const battle = this.carrierBattle;
    if (!battle?.challenge || battle.landingPractice || !this.enemiesEnabled ||
        battle.enemy.health <= 0 || battle.friendly.health <= 0) return;
    if (this.hasTakenOff) {
      const attackersPresent = this.enemies.some((enemy) => enemy.role === "attacker" && enemy.health > 0);
      if (this.challengeAttackGroupActive && !attackersPresent) {
        this.challengeAttackTimer = Math.max(this.challengeAttackTimer, ATTACKER_WARNING_SEC);
        this.challengeAttackGroupActive = false;
      }
      this.challengeAttackTimer -= dt;
      if (this.challengeAttackTimer <= 0 && !attackersPresent) {
        const direction = normalized(battle.enemy.x - battle.friendly.x, 0, battle.enemy.z - battle.friendly.z);
        for (const side of [-1, 1]) {
          const x = battle.friendly.x + direction.x * 24_000 - direction.z * side * 2_000;
          const z = battle.friendly.z + direction.z * 24_000 + direction.x * side * 2_000;
          const heading = headingOf(battle.friendly.x - x, battle.friendly.z - z);
          this.enemies.push({
            id: `enemy-${this.nextEnemyId++}`, x, y: battle.friendly.y + 1_500, z,
            vx: -Math.sin(heading) * 300, vy: 0, vz: -Math.cos(heading) * 300,
            heading, state: "PATROL", health: 1, fireCooldown: 3, trackingTimeSec: 0,
            role: "attacker",
          });
        }
        this.challengeAttackTimer = 90;
        this.challengeAttackGroupActive = true;
      }
    }

    this.carrierDefenseCooldownSec = Math.max(0, this.carrierDefenseCooldownSec - dt);
    const dx = snapshot[0] - battle.enemy.x;
    const dy = snapshot[1] - battle.enemy.y;
    const dz = snapshot[2] - battle.enemy.z;
    if (Math.hypot(dx, dy, dz) > CARRIER_DEFENSE_LAUNCH_M || this.carrierDefenseCooldownSec > 0) {
      this.carrierDefenseLockSec = 0;
      return;
    }
    this.carrierDefenseLockSec = Math.min(CARRIER_DEFENSE_ACQUIRE_SEC, this.carrierDefenseLockSec + dt);
    if (this.carrierDefenseLockSec < CARRIER_DEFENSE_ACQUIRE_SEC) return;
    const direction = normalized(dx, dy, dz);
    this.missiles.push({
      id: `missile-${this.nextMissileId++}`, team: "enemy", targetId: "player",
      x: battle.enemy.x, y: battle.enemy.y, z: battle.enemy.z,
      vx: direction.x * 740, vy: direction.y * 740, vz: direction.z * 740,
      age: 0, distanceTravelled: 0, decoyed: false, nearMissWarned: false, assisted: false,
      radar: this.createRadarTrack(
        { x: snapshot[0], y: snapshot[1], z: snapshot[2], vx: snapshot[3], vy: snapshot[4], vz: snapshot[5] },
        CARRIER_DEFENSE_ACQUIRE_SEC, "enemy-carrier"
      ),
    });
    this.missileLaunchCount++;
    this.carrierDefenseLockSec = 0;
    this.carrierDefenseCooldownSec = 14;
  }

  private fireEnemyMissiles(snapshot: Float64Array): void {
    if (!this.enemiesEnabled) return;
    for (const enemy of this.enemies) {
      const battle = this.carrierBattle;
      const carrier = battle?.friendly;
      if (carrier && carrier.health > 0 && battle.enemy.health > 0 &&
          enemy.health > 0 && enemy.fireCooldown <= 0) {
        const dx = carrier.x - enemy.x;
        const dy = carrier.y - enemy.y;
        const dz = carrier.z - enemy.z;
        const distance = Math.hypot(dx, dy, dz);
        const forward = { x: -Math.sin(enemy.heading), y: 0, z: -Math.cos(enemy.heading) };
        if (distance <= 6_000 && (forward.x * dx + forward.z * dz) / distance >= Math.cos(Math.PI / 6)) {
          const direction = normalized(dx, dy, dz);
          this.missiles.push({
            id: `missile-${this.nextMissileId++}`, team: "enemy", targetId: "friendly-carrier",
            type: "sidewinder",
            x: enemy.x, y: enemy.y, z: enemy.z,
            vx: direction.x * 740, vy: direction.y * 740, vz: direction.z * 740,
            age: 0, distanceTravelled: 0, decoyed: false, nearMissWarned: false, assisted: false,
          });
          enemy.fireCooldown = 12;
          this.missileLaunchCount++;
          continue;
        }
      }
      if (enemy.health <= 0 || enemy.state !== "ENGAGE" || enemy.fireCooldown > 0 ||
          enemy.trackingTimeSec < this.mission.lock.acquisitionTimeSec) continue;
      const dx = snapshot[0] - enemy.x;
      const dy = snapshot[1] - enemy.y;
      const dz = snapshot[2] - enemy.z;
      const distance = Math.hypot(dx, dy, dz);
      if (distance > (this.enemyDetectionRangeM ?? 12_000)) continue;
      const targetDirection = normalized(dx, dy, dz);
      const forward = { x: -Math.sin(enemy.heading), y: 0, z: -Math.cos(enemy.heading) };
      if (forward.x * targetDirection.x + forward.y * targetDirection.y +
          forward.z * targetDirection.z < Math.cos((25 * Math.PI) / 180)) continue;

      const speed = 740;
      this.missiles.push({
        id: `missile-${this.nextMissileId++}`,
        team: "enemy",
        targetId: "player",
        x: enemy.x + forward.x * 8,
        y: enemy.y + 2,
        z: enemy.z + forward.z * 8,
        vx: forward.x * speed,
        vy: targetDirection.y * speed * 0.15,
        vz: forward.z * speed,
        type: enemy.radarArmed ? undefined : "sidewinder",
        radar: enemy.radarArmed ? this.createRadarTrack(
          { x: snapshot[0], y: snapshot[1], z: snapshot[2], vx: snapshot[3], vy: snapshot[4], vz: snapshot[5] },
          enemy.trackingTimeSec, enemy.id
        ) : undefined,
        age: 0,
        distanceTravelled: 0,
        decoyed: false,
        nearMissWarned: false,
        assisted: false,
      });
      this.missileLaunchCount++;
      enemy.fireCooldown = 7;
    }
  }

  private updateFlares(dt: number): void {
    for (let i = this.flares.length - 1; i >= 0; i--) {
      const flare = this.flares[i];
      flare.age += dt;
      flare.vy -= GRAVITY_MPS2 * dt;
      flare.x += flare.vx * dt;
      flare.y += flare.vy * dt;
      flare.z += flare.vz * dt;
      if (flare.age > 6) this.flares.splice(i, 1);
    }
  }

  private updateEnemyExplosions(dt: number): void {
    for (let i = this.enemyExplosions.length - 1; i >= 0; i--) {
      const explosion = this.enemyExplosions[i];
      explosion.age += dt;
      if (explosion.age >= ENEMY_EXPLOSION_TTL_SEC) this.enemyExplosions.splice(i, 1);
    }
  }

  private updateMissiles(dt: number, snapshot: Float64Array): void {
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const missile = this.missiles[i];
      this.updateRadarTrack(missile, snapshot, dt);
      if (missile.deploying) {
        const deploymentDuration = missile.type === "lrasm" ? LRASM_DEPLOYMENT_SEC : BAY_DEPLOYMENT_SEC;
        missile.age = Math.min(deploymentDuration, missile.age + dt);
        const progress = missile.type === "lrasm" && missile.age >= deploymentDuration - 1e-9
          ? 1 : missile.age / deploymentDuration;
        const side = missile.deploymentSide ?? 0;
        const mount = missile.type === "lrasm" ? f35cExternalMissileMount(side < 0 ? 0 : 1, "lrasm") : null;
        const offset = mount
          ? rotateByQuaternion(mount.x, mount.y - 3 * progress, mount.z, snapshot)
          : rotateByQuaternion(
              side * (1.5 + 2 * progress), -0.5 - (side === 0 ? 3 * progress : 0.5 * progress), 0, snapshot
            );
        missile.x = snapshot[0] + offset.x;
        missile.y = snapshot[1] + offset.y;
        missile.z = snapshot[2] + offset.z;
        const nose = playerForward(snapshot);
        missile.vx = snapshot[3] + nose.x * 30;
        missile.vy = snapshot[4] + nose.y * 30;
        missile.vz = snapshot[5] + nose.z * 30;
        if (progress >= 1) {
          missile.deploying = false;
          missile.age = 0;
        }
        continue;
      }
      const target = missile.targetId === "player"
        ? { x: snapshot[0], y: snapshot[1], z: snapshot[2], vx: snapshot[3], vy: snapshot[4], vz: snapshot[5] }
        : missile.targetId === "enemy-carrier" && this.carrierBattle?.enemy.health
          ? this.carrierBattle.enemy
        : missile.targetId === "friendly-carrier" && this.carrierBattle?.friendly.health
          ? { ...this.carrierBattle.friendly, vx: 0, vy: 0, vz: 0 }
        : missile.targetId.startsWith("flare-")
          ? this.flares.find((candidate) => candidate.id === missile.targetId)
          : this.enemies.find((enemy) => enemy.id === missile.targetId && enemy.health > 0);
      const flare = missile.team === "enemy" && missile.type === "sidewinder" &&
        (missile.targetId === "player" || missile.targetId === "friendly-carrier") && !missile.decoyed
        ? this.flares.find((candidate) =>
            Math.hypot(candidate.x - missile.x, candidate.y - missile.y, candidate.z - missile.z) < 2_500
          )
        : undefined;
      if (flare) {
        missile.targetId = flare.id;
        missile.decoyed = true;
      }
      const actualTarget = flare ?? target;
      if (!actualTarget) {
        this.missiles.splice(i, 1);
        continue;
      }
      const dx = actualTarget.x - missile.x;
      const dy = actualTarget.y - missile.y;
      const dz = actualTarget.z - missile.z;
      const distance = Math.hypot(dx, dy, dz);
      const aim = missile.radar && !missile.radar.supported &&
        missile.radar.phase !== "active" && !missile.assisted ? missile.radar : actualTarget;
      const aimDx = aim.x - missile.x;
      const aimDy = aim.y - missile.y;
      const aimDz = aim.z - missile.z;
      const aimDistance = Math.hypot(aimDx, aimDy, aimDz);
      const poweredDt = Math.min(dt, Math.max(0, MISSILE_POWERED_SEC - missile.age));
      const coastDt = dt - poweredDt;
      const speed = Math.min(
        missile.type === "lrasm" ? LRASM_SPEED_MPS : missile.type === "sidewinder" ? SIDEWINDER_MAX_SPEED_MPS : 900,
        Math.hypot(missile.vx, missile.vy, missile.vz) +
          (missile.type === "sidewinder" ? SIDEWINDER_ACCELERATION_MPS2 : 180) * poweredDt
      );
      const leadTime = Math.min(aimDistance / 850, 5);
      const desired = normalized(
        aimDx + aim.vx * leadTime,
        aimDy + aim.vy * leadTime,
        aimDz + aim.vz * leadTime
      );
      const currentDirection = normalized(missile.vx, missile.vy, missile.vz);
      const assistedPlayerMissile = missile.assisted;
      const targetInSeekerView = assistedPlayerMissile || !!missile.radar ||
        currentDirection.x * dx + currentDirection.y * dy + currentDirection.z * dz >=
          distance * MISSILE_SEEKER_HALF_ANGLE_COS;
      const direction = targetInSeekerView
        ? steerDirection(
            currentDirection,
            desired,
            (assistedPlayerMissile
              ? Math.PI
              : Math.min(
                this.mission.missiles.maxTurnRateRadSec,
                (missile.radar?.sourceEnemyId === "enemy-carrier"
                  ? CARRIER_SAM_MAX_ACCELERATION_MPS2 : this.mission.missiles.maxLateralAccelerationMps2) / speed
              )) * dt
          )
        : currentDirection;
      const turnAngle = Math.acos(Math.max(-1, Math.min(1,
        currentDirection.x * direction.x + currentDirection.y * direction.y + currentDirection.z * direction.z
      )));
      const densityRatio = Math.exp(-Math.max(0, missile.y) / 8500);
      const coastSpeed = speed * Math.exp(-densityRatio * (
        MISSILE_COAST_DRAG_PER_SEC * coastDt +
        MISSILE_TURN_DRAG_PER_RAD * turnAngle * (coastDt > 0 ? coastDt / dt : 0)
      ));
      missile.vx = direction.x * coastSpeed;
      missile.vy = direction.y * coastSpeed;
      missile.vz = direction.z * coastSpeed;
      const travel = (speed + coastSpeed) * 0.5 * dt;
      missile.x += direction.x * travel;
      missile.y += direction.y * travel;
      missile.z += direction.z * travel;
      missile.age += dt;
      missile.distanceTravelled += travel;

      const hitDistance = Math.hypot(
        actualTarget.x - missile.x,
        actualTarget.y - missile.y,
        actualTarget.z - missile.z
      );
      if (missile.type === "lrasm") {
        const tracking = missile.lrasmTracking ?? (missile.lrasmTracking = {
          initialDistanceM: Math.max(distance - CARRIER_HIT_RADIUS_M, 0.001),
          previousDistanceM: distance,
          trackedDistanceM: 0,
        });
        if (this.lockTargetId === missile.targetId && this.lockProgress >= 1) {
          tracking.trackedDistanceM += Math.max(0, Math.max(tracking.previousDistanceM, CARRIER_HIT_RADIUS_M) -
            Math.max(hitDistance, CARRIER_HIT_RADIUS_M));
          const progress = tracking.trackedDistanceM + 1e-6 >= tracking.initialDistanceM
            ? 1 : tracking.trackedDistanceM / tracking.initialDistanceM;
          missile.hitChance = 0.5 + 0.5 * progress;
        }
        tracking.previousDistanceM = hitDistance;
      }
      const relativeX = actualTarget.x - missile.x;
      const relativeY = actualTarget.y - missile.y;
      const relativeZ = actualTarget.z - missile.z;
      const relativeVelocityX = actualTarget.vx - missile.vx;
      const relativeVelocityY = actualTarget.vy - missile.vy;
      const relativeVelocityZ = actualTarget.vz - missile.vz;
      const relativeSpeedSquared = relativeVelocityX ** 2 + relativeVelocityY ** 2 + relativeVelocityZ ** 2;
      const timeToClosestApproach = relativeSpeedSquared > 0
        ? -(relativeX * relativeVelocityX + relativeY * relativeVelocityY +
          relativeZ * relativeVelocityZ) / relativeSpeedSquared
        : -1;
      const closestApproachDistance = timeToClosestApproach >= 0
        ? Math.hypot(
            relativeX + relativeVelocityX * timeToClosestApproach,
            relativeY + relativeVelocityY * timeToClosestApproach,
            relativeZ + relativeVelocityZ * timeToClosestApproach
          )
        : hitDistance;
      if (
        missile.team === "enemy" &&
        missile.targetId === "player" &&
        !missile.nearMissWarned &&
        timeToClosestApproach >= 0 &&
        timeToClosestApproach <= MISSILE_NEAR_MISS_WARNING_SEC &&
        closestApproachDistance <= MISSILE_NEAR_MISS_RANGE_M
      ) {
        missile.nearMissWarned = true;
        this.nearMissCount++;
      }
      const ttl = missile.type === "lrasm" ? LRASM_TTL_SEC :
        missile.type === "sidewinder" ? SIDEWINDER_TTL_SEC : MISSILE_TTL_SEC;
      const maxRange = missile.type === "lrasm" ? LRASM_SPEED_MPS * LRASM_TTL_SEC :
        missile.type === "sidewinder" ? SIDEWINDER_MAX_RANGE_M : MISSILE_MAX_RANGE_M;
      const guaranteedPlayerHit = assistedPlayerMissile &&
        (missile.age >= ttl || missile.distanceTravelled >= maxRange);
      const hitRadius = missile.targetId.endsWith("carrier") ? CARRIER_HIT_RADIUS_M : MISSILE_HIT_RADIUS_M;
      if (hitDistance <= hitRadius || guaranteedPlayerHit) {
        if (missile.team === "player") {
          const enemy = this.enemies.find((candidate) => candidate.id === missile.targetId);
          if (enemy && enemy.health > 0) {
            this.destroyEnemy(enemy);
          } else if (missile.targetId === "enemy-carrier" && this.carrierBattle &&
              missile.hitChance !== undefined && this.random() < missile.hitChance) {
            this.carrierBattle.enemy.health = Math.max(0, this.carrierBattle.enemy.health - 1);
            this.hitConfirmedRemainingSec = 2.5;
            this.enemyExplosions.push({
              id: `enemy-explosion-${this.nextExplosionId++}`,
              x: missile.x, y: missile.y, z: missile.z, vx: 0, vy: 0, vz: 0, age: 0,
              kind: this.carrierBattle.enemy.health === 0 ? "carrier-fatal" : "carrier-hit",
            });
          }
        } else if (missile.targetId === "friendly-carrier" && this.carrierBattle &&
            this.carrierBattle.enemy.health > 0 && !this.crazyMode) {
          this.carrierBattle.friendly.health = Math.max(0, this.carrierBattle.friendly.health - 1);
          this.enemyExplosions.push({
            id: `enemy-explosion-${this.nextExplosionId++}`,
            x: missile.x, y: missile.y, z: missile.z, vx: 0, vy: 0, vz: 0, age: 0,
            kind: this.carrierBattle.friendly.health === 0 ? "carrier-fatal" : "carrier-hit",
          });
        } else if (missile.targetId === "player" && !this.crazyMode) {
          this.playerHealth = Math.max(0, this.playerHealth - 1);
        }
        this.missiles.splice(i, 1);
      } else if (missile.age >= ttl || missile.distanceTravelled >= maxRange) {
        this.missiles.splice(i, 1);
      }
    }
  }

}
