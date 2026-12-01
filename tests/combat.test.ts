import { expect, test } from "bun:test";
import { CombatSystem } from "../src/combat";
import {
  BTN_FLARE_DROP,
  BTN_LOCK_CYCLE,
  BTN_MISSILE_FIRE,
} from "../src/sim";

function playerSnapshot(): Float64Array {
  const snapshot = new Float64Array(18);
  snapshot[6] = 1;
  return snapshot;
}

function step(
  combat: CombatSystem,
  snapshot: Float64Array,
  buttons = 0,
  count = 1
): void {
  for (let i = 0; i < count; i++) {
    combat.step(1 / 120, snapshot, buttons, () => 0);
  }
}

function takeoffAndSpawnFirstWave(combat: CombatSystem, snapshot: Float64Array): void {
  snapshot[1] = 100;
  snapshot[5] = -250;
  snapshot[10] = 250;
  step(combat, snapshot, 0, 730);
}

function realisticCombat(random: () => number): CombatSystem {
  const combat = new CombatSystem(random);
  combat.setGuaranteedPlayerMissileHits(false);
  return combat;
}

test("target lock acquires enemies in the forward cone and cycles on a press edge", () => {
  const combat = new CombatSystem();
  const snapshot = playerSnapshot();
  combat.reset(snapshot);
  takeoffAndSpawnFirstWave(combat, snapshot);
  step(combat, snapshot, 0, 132);
  const firstTarget = combat.getFrame(snapshot).lockedTargetId;
  expect(firstTarget).not.toBeNull();
  expect(combat.getFrame(snapshot).lockProgress).toBe(1);

  step(combat, snapshot, BTN_LOCK_CYCLE);
  const nextTarget = combat.getFrame(snapshot).lockedTargetId;
  expect(nextTarget).toBe(firstTarget);
  step(combat, snapshot, BTN_LOCK_CYCLE, 10);
  expect(combat.getFrame(snapshot).lockedTargetId).toBe(nextTarget);

  snapshot[6] = 0;
  snapshot[8] = 1;
  step(combat, snapshot, 0, 120);
  expect(combat.getFrame(snapshot).lockedTargetId).toBeNull();
  expect(combat.getFrame(snapshot).lockProgress).toBe(0);
});

test("missile fire is edge-triggered and a guided missile can destroy its locked target", () => {
  const combat = new CombatSystem(() => 0.8);
  const snapshot = playerSnapshot();
  combat.reset(snapshot);
  takeoffAndSpawnFirstWave(combat, snapshot);
  step(combat, snapshot, 0, 132);
  step(combat, snapshot, BTN_MISSILE_FIRE);
  expect(combat.getFrame(snapshot).ammo).toBe(3);
  expect(combat.getFrame(snapshot).missiles.filter((missile) => missile.team === "player")).toHaveLength(1);
  step(combat, snapshot, BTN_MISSILE_FIRE, 240);
  expect(combat.getFrame(snapshot).ammo).toBe(3);
  let hitConfirmed = false;
  for (let i = 0; i < 1_740; i++) {
    step(combat, snapshot);
    const frame = combat.getFrame(snapshot);
    if (frame.score > 0) {
      hitConfirmed = frame.hitConfirmedRemainingSec > 0;
      expect(frame.enemyExplosions).toHaveLength(1);
      break;
    }
  }
  expect(combat.getFrame(snapshot).score).toBe(1);
  expect(hitConfirmed).toBe(true);
});

test("sustained target tracking raises shot hit chance to the mission cap", () => {
  const combat = new CombatSystem();
  const snapshot = playerSnapshot();
  combat.reset(snapshot);
  takeoffAndSpawnFirstWave(combat, snapshot);
  step(combat, snapshot, 0, 132);

  expect(combat.getFrame(snapshot).lockHitChance).toBeCloseTo(0.65);
  step(combat, snapshot, 0, 300);
  expect(combat.getFrame(snapshot).lockProgress).toBe(1);
  expect(combat.getFrame(snapshot).lockHitChance).toBeCloseTo(0.8);
});

test("the default missile assist guarantees a hit at expiry and can be toggled off", () => {
  for (const [assistEnabled, expectedScore] of [[true, 1], [false, 0]] as const) {
    const combat = new CombatSystem(() => 0.1);
    if (!assistEnabled) combat.setGuaranteedPlayerMissileHits(false);
    const snapshot = playerSnapshot();
    combat.reset(snapshot);
    takeoffAndSpawnFirstWave(combat, snapshot);
    step(combat, snapshot, 0, 132);
    step(combat, snapshot, BTN_MISSILE_FIRE);

    const missile = combat["missiles"][0];
    if (!missile) throw new Error("Expected the locked missile to launch");
    missile.age = 100;
    missile.guidanceLost = true;
    step(combat, snapshot);
    expect(combat.getFrame(snapshot).score).toBe(expectedScore);
  }
});

test("a well-positioned locked shot hits in the balanced gameplay range", () => {
  let hits = 0;
  const scenarios = 21;
  for (let seed = 0; seed < scenarios; seed++) {
    const combat = realisticCombat(() => seed / (scenarios - 1));
    const snapshot = playerSnapshot();
    combat.reset(snapshot);
    takeoffAndSpawnFirstWave(combat, snapshot);
    step(combat, snapshot, 0, 132);
    step(combat, snapshot, BTN_MISSILE_FIRE);
    step(combat, snapshot, 0, 1_740);
    if (combat.getFrame(snapshot).score > 0) hits++;
  }
  expect(hits).toBeGreaterThanOrEqual(12);
  expect(hits).toBeLessThanOrEqual(15);
});

test("sustained lock tracking improves the hit rate for otherwise identical shots", () => {
  let hits = 0;
  const scenarios = 21;
  for (let seed = 0; seed < scenarios; seed++) {
    const combat = realisticCombat(() => seed / (scenarios - 1));
    const snapshot = playerSnapshot();
    combat.reset(snapshot);
    takeoffAndSpawnFirstWave(combat, snapshot);
    step(combat, snapshot, 0, 132);
    step(combat, snapshot, 0, 300);
    step(combat, snapshot, BTN_MISSILE_FIRE);
    step(combat, snapshot, 0, 1_740);
    if (combat.getFrame(snapshot).score > 0) hits++;
  }
  expect(hits).toBeGreaterThan(15);
});

test("multiple player missiles can remain airborne at once", () => {
  const combat = new CombatSystem();
  const snapshot = playerSnapshot();
  combat.reset(snapshot);
  takeoffAndSpawnFirstWave(combat, snapshot);
  step(combat, snapshot, 0, 132);

  step(combat, snapshot, BTN_MISSILE_FIRE);
  step(combat, snapshot);
  step(combat, snapshot, BTN_MISSILE_FIRE);

  const playerMissiles = combat.getFrame(snapshot).missiles.filter(
    (missile) => missile.team === "player"
  );
  expect(combat.getFrame(snapshot).ammo).toBe(2);
  expect(playerMissiles).toHaveLength(2);
});

test("the first enemy spawns within the randomized 20-degree forward cone", () => {
  const combat = new CombatSystem(() => 1);
  const snapshot = playerSnapshot();
  combat.reset(snapshot);
  takeoffAndSpawnFirstWave(combat, snapshot);

  const enemy = combat.getFrame(snapshot).enemies[0];
  const angleFromNose = Math.atan2(enemy.x - snapshot[0], snapshot[2] - enemy.z);
  expect(angleFromNose).toBeGreaterThan((9 * Math.PI) / 180);
  expect(angleFromNose).toBeLessThan((10.5 * Math.PI) / 180);
});

test("enemy fighters fire guided missiles that trigger the incoming threat state", () => {
  const combat = new CombatSystem();
  const snapshot = playerSnapshot();
  combat.reset(snapshot);
  takeoffAndSpawnFirstWave(combat, snapshot);
  step(combat, snapshot, 0, 1_250);
  const frame = combat.getFrame(snapshot);
  expect(frame.missiles.some((missile) => missile.team === "enemy" && missile.targetId === "player")).toBe(true);
  expect(frame.nearestThreatDistM).not.toBeNull();
  expect(frame.incomingBearingRad).not.toBeNull();
});

test("a close enemy missile miss emits one near-miss event without damaging the player", () => {
  const combat = new CombatSystem(() => 0.5);
  const snapshot = playerSnapshot();
  combat.reset(snapshot);
  takeoffAndSpawnFirstWave(combat, snapshot);
  step(combat, snapshot, 0, 520);

  let shiftedPlayer = false;
  for (let i = 0; i < 2_500 && !shiftedPlayer; i++) {
    const missile = combat.getFrame(snapshot).missiles.find(
      (candidate) => candidate.team === "enemy" && candidate.targetId === "player"
    );
    if (!missile) {
      step(combat, snapshot);
      continue;
    }
    if (Math.hypot(missile.x - snapshot[0], missile.y - snapshot[1], missile.z - snapshot[2]) < 400) {
      snapshot[0] += 200;
      shiftedPlayer = true;
    }
    step(combat, snapshot);
  }

  for (let i = 0; i < 500 && combat.getFrame(snapshot).nearMissCount === 0; i++) {
    step(combat, snapshot);
  }
  const frame = combat.getFrame(snapshot);
  expect(shiftedPlayer).toBe(true);
  expect(frame.nearMissCount).toBe(1);
  expect(frame.playerHealth).toBe(3);
  const incomingMissile = frame.missiles.find(
    (missile) => missile.team === "enemy" && missile.targetId === "player"
  );
  expect(incomingMissile).toBeDefined();
  if (!incomingMissile) throw new Error("Near-miss warning should occur before missile impact");
  const relativePosition = [
    snapshot[0] - incomingMissile.x,
    snapshot[1] - incomingMissile.y,
    snapshot[2] - incomingMissile.z,
  ];
  const relativeVelocity = [
    snapshot[3] - incomingMissile.vx,
    snapshot[4] - incomingMissile.vy,
    snapshot[5] - incomingMissile.vz,
  ];
  const speedSquared = relativeVelocity.reduce((sum, component) => sum + component ** 2, 0);
  const timeToClosestApproach = -relativePosition.reduce(
    (sum, component, index) => sum + component * relativeVelocity[index],
    0
  ) / speedSquared;
  const closestApproachDistance = Math.hypot(
    ...relativePosition.map((component, index) =>
      component + relativeVelocity[index] * timeToClosestApproach
    )
  );
  expect(timeToClosestApproach).toBeGreaterThanOrEqual(0);
  expect(timeToClosestApproach).toBeLessThanOrEqual(1);
  expect(closestApproachDistance).toBeLessThanOrEqual(250);
});

test("a flare diverts an approaching enemy missile", () => {
  const combat = new CombatSystem();
  const snapshot = playerSnapshot();
  combat.reset(snapshot);
  takeoffAndSpawnFirstWave(combat, snapshot);
  step(combat, snapshot, 0, 1_250);
  step(combat, snapshot, BTN_FLARE_DROP);
  expect(combat.getFrame(snapshot).flares).toBe(4);
  expect(combat.getFrame(snapshot).flareEffects).toHaveLength(1);

  let diverted = false;
  for (let i = 0; i < 1_500 && !diverted; i++) {
    step(combat, snapshot);
    diverted = combat.getFrame(snapshot).missiles.some(
      (missile) => missile.team === "enemy" && missile.targetId.startsWith("flare-")
    );
  }
  expect(diverted).toBe(true);
});

test("unarmed aircraft cannot lock or fire and flares consume one countermeasure", () => {
  const combat = new CombatSystem();
  const snapshot = playerSnapshot();
  combat.reset(snapshot, false);
  takeoffAndSpawnFirstWave(combat, snapshot);
  step(combat, snapshot, BTN_LOCK_CYCLE);
  expect(combat.getFrame(snapshot).lockedTargetId).toBeNull();
  step(combat, snapshot, BTN_MISSILE_FIRE | BTN_FLARE_DROP);
  expect(combat.getFrame(snapshot).ammo).toBe(0);
  expect(combat.getFrame(snapshot).flares).toBe(0);
});

test("enemy toggle clears active threats and suppresses waves until re-enabled", () => {
  const combat = new CombatSystem();
  const snapshot = playerSnapshot();
  combat.reset(snapshot);
  takeoffAndSpawnFirstWave(combat, snapshot);
  expect(combat.getFrame(snapshot).enemies.length).toBeGreaterThan(0);

  combat.setEnemiesEnabled(false, snapshot);
  expect(combat.getFrame(snapshot).enemies).toHaveLength(0);
  expect(combat.getFrame(snapshot).missiles).toHaveLength(0);
  step(combat, snapshot, 0, 2_000);
  expect(combat.getFrame(snapshot).enemies).toHaveLength(0);

  combat.setEnemiesEnabled(true, snapshot);
  step(combat, snapshot, 0, 730);
  expect(combat.getFrame(snapshot).enemies.length).toBeGreaterThan(0);
});

test("resupply restores configured missiles and flares", () => {
  const combat = new CombatSystem();
  const snapshot = playerSnapshot();
  combat.reset(snapshot, true, { missileCount: 2, flareCount: 3 });
  takeoffAndSpawnFirstWave(combat, snapshot);
  step(combat, snapshot, BTN_FLARE_DROP);
  expect(combat.getFrame(snapshot).flares).toBe(2);

  combat.resupply();

  expect(combat.getFrame(snapshot).ammo).toBe(2);
  expect(combat.getFrame(snapshot).flares).toBe(3);
});

test("the first wave waits for takeoff and contains one enemy", () => {
  const combat = new CombatSystem();
  const snapshot = playerSnapshot();
  combat.reset(snapshot);
  step(combat, snapshot, 0, 600);
  expect(combat.getFrame(snapshot).enemies).toHaveLength(0);

  snapshot[1] = 100;
  snapshot[5] = -250;
  snapshot[10] = 250;
  step(combat, snapshot, 0, 600);
  expect(combat.getFrame(snapshot).enemies).toHaveLength(0);
  step(combat, snapshot, 0, 130);
  expect(combat.getFrame(snapshot).enemies).toHaveLength(1);
});

test("enemy waves progress through four aircraft waves with a reload before wave four", () => {
  const combat = new CombatSystem(() => 0.8);
  const snapshot = playerSnapshot();
  combat.reset(snapshot);
  takeoffAndSpawnFirstWave(combat, snapshot);
  step(combat, snapshot, 0, 132);
  step(combat, snapshot, BTN_MISSILE_FIRE);
  step(combat, snapshot, BTN_MISSILE_FIRE, 240);
  step(combat, snapshot, 0, 1_740);
  expect(combat.getFrame(snapshot).score).toBe(1);

  step(combat, snapshot, 0, 1_000);
  const enemies = combat.getFrame(snapshot).enemies;
  expect(enemies).toHaveLength(2);
  const selected = combat.getFrame(snapshot).lockedTargetId;
  step(combat, snapshot, BTN_LOCK_CYCLE);
  expect(combat.getFrame(snapshot).lockedTargetId).not.toBe(selected);
  step(combat, snapshot, 0, 132);
  step(combat, snapshot, BTN_MISSILE_FIRE);
  step(combat, snapshot, BTN_MISSILE_FIRE, 240);
  step(combat, snapshot, 0, 1_740);
  expect(combat.getFrame(snapshot).score).toBe(2);
  expect(combat.getFrame(snapshot).enemies).toHaveLength(1);

  for (const enemy of combat["enemies"]) enemy.health = 0;
  step(combat, snapshot, 0, 1_000);
  expect(combat.getFrame(snapshot).enemies).toHaveLength(0);
  expect(combat.resupply()).toBe(true);
  step(combat, snapshot, 0, 479);
  expect(combat.getFrame(snapshot).enemies).toHaveLength(0);
  step(combat, snapshot, 0, 2);
  expect(combat.getFrame(snapshot).enemies).toHaveLength(3);

  expect(combat.getFrame(snapshot).missionComplete).toBe(false);
  for (const enemy of combat["enemies"]) enemy.health = 0;
  step(combat, snapshot, 0, 1_000);
  expect(combat.getFrame(snapshot).enemies).toHaveLength(0);
  expect(combat.resupply()).toBe(true);
  step(combat, snapshot, 0, 479);
  expect(combat.getFrame(snapshot).enemies).toHaveLength(0);
  step(combat, snapshot, 0, 2);
  expect(combat.getFrame(snapshot).wave).toBe(4);
  expect(combat.getFrame(snapshot).enemies).toHaveLength(4);
  expect(combat.getFrame(snapshot).missionComplete).toBe(false);

  for (const enemy of combat["enemies"]) enemy.health = 0;
  step(combat, snapshot);
  expect(combat.getFrame(snapshot).missionComplete).toBe(true);
});

test("wave four spawns aircraft at randomized angles around the full circle", () => {
  const randomValues = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0, 0.25, 0.5, 0.75];
  let randomIndex = 0;
  const combat = new CombatSystem(() => randomValues[randomIndex++] ?? 0.75);
  const snapshot = playerSnapshot();
  combat.reset(snapshot);
  takeoffAndSpawnFirstWave(combat, snapshot);

  for (let wave = 1; wave <= 2; wave++) {
    for (const enemy of combat["enemies"]) enemy.health = 0;
    step(combat, snapshot, 0, 1_000);
  }
  expect(combat.resupply()).toBe(true);
  step(combat, snapshot, 0, 479);
  expect(combat.getFrame(snapshot).enemies).toHaveLength(0);
  step(combat, snapshot, 0, 2);
  expect(combat.getFrame(snapshot).wave).toBe(3);

  for (const enemy of combat["enemies"]) enemy.health = 0;
  step(combat, snapshot, 0, 1_000);
  expect(combat.resupply()).toBe(true);
  step(combat, snapshot, 0, 479);
  expect(combat.getFrame(snapshot).enemies).toHaveLength(0);
  step(combat, snapshot, 0, 2);

  const enemies = combat.getFrame(snapshot).enemies;
  expect(enemies).toHaveLength(4);
  expect(enemies.map(({ x, z }) => [Math.round(x), Math.round(z) || 0])).toEqual([
    [-2_700, -12_000],
    [11_100, 0],
    [900, 12_000],
    [-9_300, 0],
  ]);
});
