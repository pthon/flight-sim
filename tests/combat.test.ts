import { f35cExternalMissileMount, getAircraftConfig } from "../src/aircraftConfig";
import { expect, test } from "bun:test";
import { CombatSystem, createCombatFrameBuffer, GUN_PROJECTILE_MASS_KG, getExternalStoresDragAreaM2, getStoresMassKg } from "../src/combat";
import {
  BTN_FLARE_DROP,
  BTN_GUN_FIRE,
  BTN_LOCK_CYCLE,
  BTN_MISSILE_FIRE,
  FlightSim,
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

test("both LRASMs drop from their own mounts for half a second before ignition", () => {
  const combat = new CombatSystem(() => 0.5);
  const snapshot = playerSnapshot();
  snapshot[1] = 100;
  snapshot[2] = -30_000;
  combat.reset(snapshot, true, { missileCount: 6, flareCount: 6, lrasmCount: 2, externalMountAircraft: "f35c" });
  combat.setEnemiesEnabled(false, snapshot);
  combat.setCarrierBattle(true, { x: 0, y: 100, z: 0 });
  combat["lockTargetId"] = "enemy-carrier";
  combat["lockProgress"] = 1;
  combat["fireLrasm"](snapshot);
  combat["fireLrasm"](snapshot);
  expect(combat["missiles"].map((missile) => missile.x)).toEqual([
    f35cExternalMissileMount(1, "lrasm").x, f35cExternalMissileMount(0, "lrasm").x,
  ]);
  combat["updateMissiles"](0.49, snapshot);
  for (const missile of combat["missiles"]) {
    expect(missile.deploying).toBe(true);
    expect(missile.y).toBeCloseTo(100 + f35cExternalMissileMount(0, "lrasm").y - 3 * 0.98);
    expect(missile.hitChance).toBe(0.5);
    expect(missile.lrasmTracking).toBeUndefined();
  }
  snapshot[2] -= 100;
  combat["updateMissiles"](0.01, snapshot);
  for (const missile of combat["missiles"]) {
    expect(missile.deploying).toBe(false);
    expect(missile.y).toBeCloseTo(100 + f35cExternalMissileMount(0, "lrasm").y - 3);
    expect(missile.z).toBeCloseTo(snapshot[2] + f35cExternalMissileMount(0, "lrasm").z);
    expect(missile.lrasmTracking).toBeUndefined();
  }
  const first = combat["missiles"][0];
  const distanceAtIgnition = Math.hypot(first.x, first.y - 100, first.z + 35_000);
  combat["updateMissiles"](0.01, snapshot);
  expect(first.lrasmTracking?.initialDistanceM).toBeCloseTo(distanceAtIgnition - 100);
  combat.resupply();
  combat["lockTargetId"] = "enemy-carrier";
  combat["lockProgress"] = 1;
  combat["fireLrasm"](snapshot);
  const third = combat["missiles"][2];
  for (let i = 0; i < 9; i++) combat["updateMissiles"](0.05, snapshot);
  expect(third.deploying).toBe(true);
  combat["updateMissiles"](0.05, snapshot);
  expect(third.deploying).toBe(false);
});

test("air-to-air impacts do not roll", () => {
  for (const type of ["amraam", "sidewinder"] as const) {
    for (const assist of [false, true]) {
      let rolls = 0;
      const combat = new CombatSystem(() => { rolls++; return 0.99; });
      const snapshot = playerSnapshot();
      snapshot[1] = 100;
      combat.reset(snapshot, true, {
        missileCount: type === "amraam" ? 1 : 0,
        sidewinderCount: type === "sidewinder" ? 1 : 0, flareCount: 0,
      });
      combat.setGuaranteedPlayerMissileHits(assist);
      combat["enemies"].push({
        id: "target", x: 0, y: 100, z: -3000, vx: 0, vy: 0, vz: 0,
        heading: 0, state: "PATROL", health: 1, fireCooldown: 100, trackingTimeSec: 0,
      });
      combat["lockTargetId"] = "target";
      combat["lockProgress"] = 1;
      combat["lockTrackingTimeSec"] = 3.6;
      combat["firePlayerMissile"](snapshot);
      const missile = combat["missiles"][0];
      expect(missile.type).toBe(type === "sidewinder" ? "sidewinder" : undefined);
      const buffer = createCombatFrameBuffer();
      expect(combat.getFrame(snapshot, buffer).missiles[0].hitChance).toBeUndefined();
      expect(combat.getFrame(snapshot, buffer).missiles[0].guidancePhase).toBe(
        type === "sidewinder" ? "infrared" : "supported"
      );
      combat.setGuaranteedPlayerMissileHits(!assist);
      combat["lockProgress"] = 0;
      for (let i = 0; i < 2000 && combat["missiles"].length; i++) {
        combat["updateMissiles"](0.01, snapshot);
      }
      expect(combat["missiles"]).toHaveLength(0);
      expect(combat.getFrame(snapshot).score).toBe(1);
      expect(rolls).toBe(0);
    }
  }
});

test("longer prelaunch tracking improves each radar missile's velocity estimate", () => {
  const combat = new CombatSystem(() => 0.9);
  const snapshot = playerSnapshot();
  snapshot[1] = 100;
  combat.reset(snapshot, true, { missileCount: 2, flareCount: 0 });
  combat["enemies"].push({
    id: "target", x: 0, y: 100, z: -9000, vx: 0, vy: 0, vz: 200,
    heading: 0, state: "PATROL", health: 1, fireCooldown: 100, trackingTimeSec: 0,
  });
  combat["lockTargetId"] = "target";
  combat["lockProgress"] = 1;
  combat["lockTrackingTimeSec"] = 1.1;
  combat["firePlayerMissile"](snapshot);
  combat["lockTrackingTimeSec"] = 3.6;
  combat["firePlayerMissile"](snapshot);
  const [first, second] = combat["missiles"];
  expect(first.radar!.vz).toBeCloseTo(170);
  expect(second.radar!.vz).toBeCloseTo(200);
  combat["lockProgress"] = 0;
  for (let i = 0; i < 5; i++) combat["updateMissiles"](0.1, snapshot);
  expect(first.radar!.z).toBeCloseTo(-9000 + 85);
  expect(second.radar!.z).toBeCloseTo(-9000 + 100);
  expect(combat.getFrame(snapshot).missiles.map((missile) => missile.guidancePhase)).toEqual(["coast", "coast"]);
});

test("radar lock maintains within 55 degrees and breaks beyond the gimbal", () => {
  const combat = new CombatSystem(() => 0);
  const snapshot = playerSnapshot();
  snapshot[1] = 100;
  combat.reset(snapshot);
  const target = {
    id: "target", x: 0, y: 100, z: -12_000, vx: 0, vy: 0, vz: 0,
    heading: 0, state: "PATROL" as const, health: 1, fireCooldown: 100, trackingTimeSec: 0,
  };
  combat["enemies"].push(target);
  combat["lockTargetId"] = target.id;
  combat["lockProgress"] = 1;
  target.x = Math.sin(50 * Math.PI / 180) * 12_000;
  target.z = -Math.cos(50 * Math.PI / 180) * 12_000;
  combat["updateLock"](0.1, snapshot);
  expect(combat.getFrame(snapshot).lockProgress).toBe(1);
  target.x = Math.sin(56 * Math.PI / 180) * 12_000;
  target.z = -Math.cos(56 * Math.PI / 180) * 12_000;
  combat["updateLock"](0.1, snapshot);
  expect(combat.getFrame(snapshot).lockProgress).toBeLessThan(1);
});

test("radar missiles coast on the last track and resume live datalink after reacquisition", () => {
  const combat = new CombatSystem(() => 0);
  const snapshot = playerSnapshot();
  snapshot[1] = 100;
  combat.reset(snapshot);
  const target = {
    id: "target", x: 0, y: 100, z: -12_000, vx: 100, vy: 0, vz: 0,
    heading: 0, state: "PATROL" as const, health: 1, fireCooldown: 100, trackingTimeSec: 0,
  };
  combat["enemies"].push(target);
  combat["lockTargetId"] = target.id;
  combat["lockProgress"] = 1;
  combat["lockTrackingTimeSec"] = 3.6;
  combat["firePlayerMissile"](snapshot);
  const missile = combat["missiles"][0];
  combat["updateMissiles"](0.1, snapshot);
  expect(missile.radar!.phase).toBe("supported");
  target.x = 100;
  combat["updateMissiles"](0.1, snapshot);
  expect(missile.radar!.x).toBe(100);
  snapshot[6] = Math.cos(70 * Math.PI / 360);
  snapshot[8] = Math.sin(70 * Math.PI / 360);
  combat["updateLock"](0.1, snapshot);
  target.x = 3000;
  target.vx = 500;
  combat["updateMissiles"](0.1, snapshot);
  expect(missile.radar!.phase).toBe("coast");
  expect(missile.radar!.x).toBeCloseTo(110);
  snapshot[6] = 1;
  snapshot[8] = 0;
  combat["updateLock"](0.2, snapshot);
  combat["updateMissiles"](0.1, snapshot);
  expect(missile.radar!.phase).toBe("supported");
  expect(missile.radar!.x).toBe(3000);
});

test("each radar missile receives updates only for its own currently locked target", () => {
  const combat = new CombatSystem(() => 0);
  const snapshot = playerSnapshot();
  snapshot[1] = 100;
  combat.reset(snapshot, true, { missileCount: 2, flareCount: 0 });
  combat["enemies"].push(...[-1000, 1000].map((x, index) => ({
    id: `target-${index}`, x, y: 100, z: -12_000, vx: 0, vy: 0, vz: 0,
    heading: 0, state: "PATROL" as const, health: 1, fireCooldown: 100, trackingTimeSec: 0,
  })));
  combat["lockTargetId"] = "target-0";
  combat["lockProgress"] = 1;
  combat["firePlayerMissile"](snapshot);
  combat["lockTargetId"] = "target-1";
  combat["firePlayerMissile"](snapshot);
  combat["updateMissiles"](0.01, snapshot);
  expect(combat.getFrame(snapshot).missiles.map((missile) => missile.guidancePhase)).toEqual(["coast", "supported"]);
  combat["lockTargetId"] = "target-0";
  combat["updateMissiles"](0.01, snapshot);
  expect(combat.getFrame(snapshot).missiles.map((missile) => missile.guidancePhase)).toEqual(["supported", "coast"]);
});

test("an unsupported seeker starts searching based on estimated rather than hidden target range", () => {
  const combat = new CombatSystem(() => 0);
  const snapshot = playerSnapshot();
  snapshot[1] = 100;
  combat.reset(snapshot);
  const target = {
    id: "target", x: 0, y: 100, z: -12_000, vx: 0, vy: 0, vz: 0,
    heading: 0, state: "PATROL" as const, health: 1, fireCooldown: 100, trackingTimeSec: 0,
  };
  combat["enemies"].push(target);
  combat["lockTargetId"] = target.id;
  combat["lockProgress"] = 1;
  combat["firePlayerMissile"](snapshot);
  const missile = combat["missiles"][0];
  combat["lockProgress"] = 0;
  target.z = -7000;
  combat["updateMissiles"](0.01, snapshot);
  expect(missile.radar!.phase).toBe("coast");
  expect(missile.radar!.terminal).toBe(false);
  missile.z = -4100;
  combat["updateMissiles"](0.01, snapshot);
  expect(missile.radar!.phase).toBe("active");
});

test("radar missiles acquire at 8 km and remain autonomous after the launcher turns away", () => {
  const combat = new CombatSystem(() => 0);
  const snapshot = playerSnapshot();
  snapshot[1] = 100;
  combat.reset(snapshot);
  const target = {
    id: "target", x: 0, y: 100, z: -8100, vx: 0, vy: 0, vz: 0,
    heading: 0, state: "PATROL" as const, health: 1, fireCooldown: 100, trackingTimeSec: 0,
  };
  combat["enemies"].push(target);
  combat["lockTargetId"] = target.id;
  combat["lockProgress"] = 1;
  combat["firePlayerMissile"](snapshot);
  const missile = combat["missiles"][0];
  combat["updateMissiles"](0.01, snapshot);
  expect(missile.radar!.phase).toBe("supported");
  target.z = missile.z - 7999;
  combat["updateMissiles"](0.01, snapshot);
  expect(missile.radar!.phase).toBe("active");
  combat["lockProgress"] = 0;
  target.x = 100;
  target.vx = 100;
  combat["updateMissiles"](0.01, snapshot);
  expect(missile.radar!.phase).toBe("active");
  expect(missile.radar!.x).toBe(100);
  target.x = 3000;
  target.z = missile.z - 5000;
  combat["updateMissiles"](0.01, snapshot);
  expect(missile.radar!.phase).toBe("active");
  expect(missile.radar!.x).toBe(3000);
  target.x = 12_000;
  combat["updateMissiles"](0.01, snapshot);
  expect(missile.radar!.phase).toBe("search");
  expect(missile.radar!.x).toBeCloseTo(3001);
});

test("unsupported missiles can intercept a straight target but miss a target that leaves the search cone", () => {
  for (const turning of [false, true]) {
    const combat = new CombatSystem(() => 0.99);
    const snapshot = playerSnapshot();
    snapshot[1] = 100;
    combat.reset(snapshot);
    const target = {
      id: "target", x: 0, y: 100, z: -12_000, vx: 0, vy: 0, vz: 0,
      heading: 0, state: "PATROL" as const, health: 1, fireCooldown: 100, trackingTimeSec: 0,
    };
    combat["enemies"].push(target);
    combat["lockTargetId"] = target.id;
    combat["lockProgress"] = 1;
    combat["lockTrackingTimeSec"] = 3.6;
    combat["firePlayerMissile"](snapshot);
    const missile = combat["missiles"][0];
    combat["lockProgress"] = 0;
    for (let i = 0; i < 2000 && combat["missiles"].length; i++) {
      target.vx = turning ? 450 : 0;
      target.x += target.vx * 0.01;
      combat["updateMissiles"](0.01, snapshot);
    }
    expect(target.health).toBe(turning ? 1 : 0);
    expect(missile.radar!.active).toBe(!turning);
  }
});

test("reused missile telemetry clears phases and impact chances when weapon types change", () => {
  const combat = new CombatSystem(() => 0);
  const snapshot = playerSnapshot();
  snapshot[1] = 100;
  snapshot[2] = -30_000;
  combat.reset(snapshot, true, { missileCount: 2, lrasmCount: 1, externalMountAircraft: "f35c", flareCount: 0 });
  combat.setCarrierBattle(true, { x: 0, y: 100, z: 0 });
  combat["enemies"].push({
    id: "target", x: 0, y: 100, z: -33_000, vx: 0, vy: 0, vz: 0,
    heading: 0, state: "PATROL", health: 1, fireCooldown: 100, trackingTimeSec: 0,
  });
  combat["lockTargetId"] = "target";
  combat["lockProgress"] = 1;
  combat["firePlayerMissile"](snapshot);
  const buffer = createCombatFrameBuffer();
  const out = combat.getFrame(snapshot, buffer).missiles[0];
  expect(out.guidancePhase).toBe("supported");
  expect(out.hitChance).toBeUndefined();
  combat["missiles"].length = 0;
  combat["lockTargetId"] = "enemy-carrier";
  combat["fireLrasm"](snapshot);
  expect(combat.getFrame(snapshot, buffer).missiles[0]).toBe(out);
  expect(out.hitChance).toBe(0.5);
  expect(out.guidancePhase).toBeUndefined();
  combat["missiles"].length = 0;
  combat["lockTargetId"] = "target";
  combat["firePlayerMissile"](snapshot);
  combat.getFrame(snapshot, buffer);
  expect(out.hitChance).toBeUndefined();
  expect(out.guidancePhase).toBe("supported");
});

test("flare diversion does not damage the original target", () => {
  let rolls = 0;
  const combat = new CombatSystem(() => { rolls++; return 0; });
  const snapshot = playerSnapshot();
  snapshot[1] = 100;
  combat.reset(snapshot);
  combat["enemies"].push({
    id: "launcher", x: 0, y: 100, z: 3000, vx: 0, vy: 0, vz: 0,
    heading: 0, state: "ENGAGE", health: 1, fireCooldown: 0, trackingTimeSec: 5,
  });
  combat["fireEnemyMissiles"](snapshot);
  const missile = combat["missiles"][0];
  combat["updateMissiles"](0.1, snapshot);
  combat["flares"].push({
    id: "flare-1", x: missile.x, y: missile.y, z: missile.z - 10,
    vx: 0, vy: 0, vz: 0, age: 0,
  });
  combat["updateMissiles"](0.01, snapshot);
  expect(missile.decoyed).toBe(true);
  expect(combat["missiles"]).toHaveLength(0);
  expect(combat.getFrame(snapshot).playerHealth).toBe(3);
  expect(rolls).toBe(0);
});

test("enemy missile impacts do not roll after losing track of player or carrier", () => {
  for (const target of ["player", "carrier"] as const) {
    let rolls = 0;
    const combat = new CombatSystem(() => { rolls++; return 0.99; });
    const snapshot = playerSnapshot();
    snapshot[0] = target === "carrier" ? 30_000 : 0;
    snapshot[1] = 100;
    combat.reset(snapshot);
    if (target === "carrier") combat.setCarrierBattle(true, { x: 0, y: 100, z: 0 });
    const launcher = {
      id: "launcher", x: 0, y: 100, z: target === "carrier" ? -3000 : 3000,
      vx: 0, vy: 0, vz: 0, heading: target === "carrier" ? Math.PI : 0,
      state: "ENGAGE" as const, health: 1, fireCooldown: 0, trackingTimeSec: 5,
    };
    combat["enemies"].push(launcher);
    combat["fireEnemyMissiles"](snapshot);
    const missile = combat["missiles"][0];
    expect(missile.targetId).toBe(target === "carrier" ? "friendly-carrier" : "player");
    launcher.trackingTimeSec = 0;
    launcher.heading += Math.PI;
    for (let i = 0; i < 2000 && combat["missiles"].length; i++) {
      combat["updateMissiles"](0.01, snapshot);
    }
    expect(combat["missiles"]).toHaveLength(0);
    const frame = combat.getFrame(snapshot);
    expect(target === "player" ? frame.playerHealth : frame.carrierBattle?.friendly.health).toBe(target === "player" ? 2 : 1);
    expect(rolls).toBe(0);
  }
});

test("enemy radar missiles depend on their own live launcher until autonomous acquisition", () => {
  const combat = new CombatSystem(() => 0);
  const snapshot = playerSnapshot();
  snapshot[1] = 100;
  combat.reset(snapshot);
  const launcher = {
    id: "launcher", x: 0, y: 100, z: 11_000, vx: 0, vy: 0, vz: 0,
    heading: 0, state: "ENGAGE" as const, health: 1, fireCooldown: 0, trackingTimeSec: 5,
  };
  combat["enemies"].push(launcher, { ...launcher, id: "other", fireCooldown: 100 });
  combat["fireEnemyMissiles"](snapshot);
  const missile = combat["missiles"][0];
  missile.type = undefined;
  missile.radar = combat["createRadarTrack"]({
    x: snapshot[0], y: snapshot[1], z: snapshot[2],
    vx: snapshot[3], vy: snapshot[4], vz: snapshot[5],
  }, launcher.trackingTimeSec, launcher.id);
  combat["updateMissiles"](0.01, snapshot);
  expect(missile.radar!.phase).toBe("supported");
  launcher.health = 0;
  snapshot[0] = 2000;
  snapshot[3] = 100;
  combat["updateMissiles"](0.01, snapshot);
  expect(missile.radar!.phase).toBe("coast");
  expect(missile.radar!.x).toBe(0);
  launcher.health = 1;
  combat["updateMissiles"](0.01, snapshot);
  expect(missile.radar!.phase).toBe("supported");
  expect(missile.radar!.x).toBe(2000);
  missile.x = snapshot[0];
  missile.z = snapshot[2] + 7990;
  launcher.health = 0;
  combat["updateMissiles"](0.01, snapshot);
  expect(missile.radar!.phase).toBe("active");
  snapshot[0] += 10;
  combat["updateMissiles"](0.01, snapshot);
  expect(missile.radar!.phase).toBe("active");
  expect(missile.radar!.x).toBe(snapshot[0]);
});

test("carrier landing practice begins in recovery without threats and resets cleanly", () => {
  const combat = new CombatSystem(() => 0.5);
  const snapshot = playerSnapshot();
  combat.reset(snapshot, true);
  combat.setCarrierBattle(true, { x: 0, y: 20, z: 0 }, true);
  step(combat, snapshot, 0, 1000);
  let frame = combat.getFrame(snapshot);
  expect(frame.carrierBattle?.landingPractice).toBe(true);
  expect(frame.enemies).toHaveLength(0);
  expect(frame.missiles).toHaveLength(0);
  expect(combat.carrierRecoveryPending).toBe(true);
  expect(frame.missionComplete).toBe(false);
  combat.completeCarrierRecovery();
  expect(combat.getFrame(snapshot).missionComplete).toBe(true);
  combat.setCarrierBattle(true, { x: 0, y: 20, z: 0 }, true);
  expect(combat.getFrame(snapshot).missionComplete).toBe(false);
  combat.setCarrierBattle(true, { x: 0, y: 20, z: 0 });
  frame = combat.getFrame(snapshot);
  expect(frame.carrierBattle?.landingPractice).toBe(false);
  expect(frame.carrierBattle?.enemy.health).toBe(2);
  expect(combat.carrierRecoveryPending).toBe(false);
});

test("challenge attackers approach the friendly carrier even while waves await resupply", () => {
  const combat = new CombatSystem(() => 0.5);
  const snapshot = playerSnapshot();
  snapshot[1] = 1001;
  snapshot[10] = 100;
  combat.reset(snapshot, true, { missileCount: 6, flareCount: 6, lrasmCount: 2, externalMountAircraft: "f35c" });
  combat.setCarrierBattle(true, { x: 0, y: 20, z: 0 }, false, true);
  combat["awaitingWaveResupply"] = true;
  step(combat, snapshot, 0, 1500);
  const frame = combat.getFrame(snapshot);
  const attackers = frame.enemies.filter((enemy) => enemy.role === "attacker");
  expect(attackers).toHaveLength(2);
  expect(frame.carrierBattle?.attackerEtaSec).toBeGreaterThan(0);
  expect(frame.carrierBattle?.attackerBearingDeg).toBeDefined();
  const initialDistance = Math.hypot(attackers[0].x, attackers[0].z);
  step(combat, snapshot, 0, 120);
  const next = combat.getFrame(snapshot).enemies.find((enemy) => enemy.id === attackers[0].id)!;
  expect(Math.hypot(next.x, next.z)).toBeLessThan(initialDistance);
  combat["destroyEnemy"](combat["enemies"].find((enemy) => enemy.id === next.id)!);
  expect(combat.getFrame(snapshot).carrierBattle?.attackersDestroyed).toBe(1);
});

test("challenge warns before each attack group, including when the prior group lasts past its timer", () => {
  const combat = new CombatSystem(() => 0.5);
  const snapshot = playerSnapshot();
  snapshot[1] = 1001;
  snapshot[10] = 100;
  combat.reset(snapshot, true, { missileCount: 6, flareCount: 6, lrasmCount: 2, externalMountAircraft: "f35c" });
  combat.setCarrierBattle(true, { x: 0, y: 20, z: 0 }, false, true);
  combat["awaitingWaveResupply"] = true;
  expect(combat.getFrame(snapshot).carrierBattle?.nextAttackerLaunchSec).toBe(12);
  step(combat, snapshot, 0, 1441);
  expect(combat.getFrame(snapshot).carrierBattle?.nextAttackerLaunchSec).toBeUndefined();
  combat["challengeAttackTimer"] = -5;
  for (const enemy of combat["enemies"]) {
    if (enemy.role === "attacker") combat["destroyEnemy"](enemy);
  }
  step(combat, snapshot);
  const warning = combat.getFrame(snapshot).carrierBattle?.nextAttackerLaunchSec;
  expect(warning).toBeGreaterThan(14.9);
  step(combat, snapshot, 0, 1680);
  expect(combat.getFrame(snapshot).enemies.filter((enemy) => enemy.role === "attacker")).toHaveLength(0);
  step(combat, snapshot, 0, 120);
  expect(combat.getFrame(snapshot).enemies.filter((enemy) => enemy.role === "attacker")).toHaveLength(2);
  combat.setEnemiesEnabled(false, snapshot);
  expect(combat.getFrame(snapshot).carrierBattle?.nextAttackerLaunchSec).toBeUndefined();
});

test("challenge interceptors approach from the flank and can fire radar missiles", () => {
  const combat = new CombatSystem(() => 0.5);
  const snapshot = playerSnapshot();
  snapshot[1] = 1000;
  snapshot[2] = -20_000;
  combat.reset(snapshot, true, {
    missileCount: 6, flareCount: 6, lrasmCount: 2, externalMountAircraft: "f35c", enemyRadarProfile: "beast",
  });
  combat.setCarrierBattle(true, { x: 0, y: 20, z: 0 }, false, true);
  combat["spawnWave"](2, snapshot, () => 0);
  const interceptor = combat["enemies"][0];
  expect(interceptor.role).toBe("interceptor");
  expect(Math.abs(interceptor.x)).toBeGreaterThan(9000);
  expect(interceptor.radarArmed).toBe(true);
  combat["enemies"].splice(1);
  Object.assign(interceptor, { x: 0, y: 1000, z: -15_000, heading: 0, fireCooldown: 0, trackingTimeSec: 2 });
  step(combat, snapshot);
  const missile = combat["missiles"].find((item) => item.targetId === "player")!;
  expect(missile.radar?.sourceEnemyId).toBe(interceptor.id);
  combat["flares"].push({ id: "flare-test", x: missile.x, y: missile.y, z: missile.z, vx: 0, vy: 0, vz: 0, age: 0 });
  step(combat, snapshot);
  expect(missile.targetId).toBe("player");
});

test("unopposed challenge attackers can defeat the friendly carrier", () => {
  const combat = new CombatSystem(() => 0.5);
  const snapshot = playerSnapshot();
  snapshot[1] = 1001;
  snapshot[10] = 100;
  combat.reset(snapshot, true, { missileCount: 6, flareCount: 6, lrasmCount: 2, externalMountAircraft: "f35c" });
  combat.setCarrierBattle(true, { x: 0, y: 20, z: 0 }, false, true);
  combat["awaitingWaveResupply"] = true;
  step(combat, snapshot, 0, 12_000);
  expect(combat.getFrame(snapshot).carrierBattle?.failed).toBe(true);
});

test("challenge carrier radar warns, acquires, and loses support outside tracking range", () => {
  const combat = new CombatSystem(() => 0.5);
  const snapshot = playerSnapshot();
  snapshot[1] = 100;
  snapshot[2] = -26_000;
  combat.reset(snapshot, true, { missileCount: 6, flareCount: 6, lrasmCount: 2, externalMountAircraft: "f35c" });
  combat.setCarrierBattle(true, { x: 0, y: 100, z: 0 }, false, true);
  expect(combat.getFrame(snapshot).carrierBattle?.defenseRangeM).toBe(9_000);
  step(combat, snapshot, 0, 479);
  expect(combat.getFrame(snapshot).missiles).toHaveLength(0);
  step(combat, snapshot, 0, 2);
  const missile = combat["missiles"].find((item) => item.radar?.sourceEnemyId === "enemy-carrier")!;
  expect(missile).toBeDefined();
  expect(combat.getFrame(snapshot).incomingMissileType).toBe("radar");
  combat["flares"].push({ id: "flare-test", x: missile.x, y: missile.y, z: missile.z, vx: 0, vy: 0, vz: 0, age: 0 });
  snapshot[2] = -24_000;
  step(combat, snapshot);
  expect(missile.targetId).toBe("player");
  expect(missile.radar?.supported).toBe(false);
  expect(missile.radar?.active).toBe(false);
});

test("carrier SAM has a 5 km seeker, 20 g turn limit and accurate threat telemetry", () => {
  const combat = new CombatSystem(() => 0.5);
  const snapshot = playerSnapshot();
  snapshot[1] = 100;
  snapshot[2] = -26_000;
  combat.reset(snapshot, true, { missileCount: 6, flareCount: 6, lrasmCount: 2, externalMountAircraft: "f35c" });
  combat.setCarrierBattle(true, { x: 0, y: 100, z: 0 }, false, true);
  step(combat, snapshot, 0, 481);
  const missile = combat["missiles"].find((item) => item.radar?.sourceEnemyId === "enemy-carrier")!;
  Object.assign(missile, { x: 0, y: 100, z: -35_000, vx: 740, vy: 0, vz: 0, age: 2 });
  snapshot[2] = -29_000;
  combat["updateMissiles"](0.05, snapshot);
  const turn = Math.atan2(missile.vz, missile.vx);
  expect(turn).toBeCloseTo((20 * 9.81 / 749) * 0.05, 6);
  expect(missile.radar?.active).toBe(false);
  const supported = combat.getFrame(snapshot).carrierBattle?.carrierSam;
  expect(supported?.phase).toBe("supported");
  expect(supported?.remainingSec).toBeCloseTo(13.95);
  expect(supported?.distanceM).toBeCloseTo(Math.hypot(missile.x, snapshot[2] - missile.z));

  Object.assign(missile, { x: 0, y: 100, z: snapshot[2] - 5001, vx: 0, vy: 0, vz: 740 });
  combat["updateRadarTrack"](missile, snapshot, 0.01);
  expect(missile.radar?.active).toBe(false);
  missile.z = snapshot[2] - 4999;
  combat["updateRadarTrack"](missile, snapshot, 0.01);
  expect(combat.getFrame(snapshot).carrierBattle?.carrierSam?.phase).toBe("active");
  combat["missiles"].splice(combat["missiles"].indexOf(missile), 1);
  expect(combat.getFrame(snapshot).carrierBattle?.carrierSam).toBeUndefined();
});

test("challenge interceptor evasion changes heading and speed progressively", () => {
  const combat = new CombatSystem(() => 0.5);
  const snapshot = playerSnapshot();
  snapshot[1] = 1000;
  combat.reset(snapshot, true, { missileCount: 6, flareCount: 6, lrasmCount: 2, externalMountAircraft: "f35c" });
  combat.setCarrierBattle(true, { x: 0, y: 20, z: 0 }, false, true);
  combat["spawnWave"](1, snapshot, () => 0);
  const enemy = combat["enemies"][0];
  Object.assign(enemy, { x: 0, y: 1000, z: -10000, heading: 0, vx: 0, vz: -300 });
  combat["missiles"].push({
    id: "test", team: "player", targetId: enemy.id, x: 0, y: 1000, z: -9500,
    vx: 0, vy: 0, vz: -700, age: 0, distanceTravelled: 0,
    decoyed: false, nearMissWarned: false, assisted: false,
  });
  combat["updateEnemies"](0.05, snapshot, () => 0);
  expect(enemy.state).toBe("EVADE");
  expect(Math.abs(enemy.heading)).toBeCloseTo(0.45 * 0.05, 6);
  expect(Math.hypot(enemy.vx, enemy.vz)).toBeCloseTo(301.5, 6);
});

test("the adjusted challenge interceptor can be intercepted in a previously missed geometry", () => {
  for (const [challenge, expectedHealth] of [[false, 1], [true, 0]] as const) {
    const combat = new CombatSystem(() => 0.5);
    const snapshot = playerSnapshot();
    snapshot[1] = 1000;
    combat.reset(snapshot, true, { missileCount: 6, flareCount: 6, lrasmCount: 2, externalMountAircraft: "f35c" });
    combat.setCarrierBattle(true, { x: 0, y: 20, z: 0 }, false, challenge);
    const enemy = {
      id: "interceptor", x: 1500, y: 1000, z: -14000, vx: 0, vy: 0, vz: -300,
      heading: 0, state: "PATROL" as const, health: 1, fireCooldown: 100, trackingTimeSec: 0,
      role: "interceptor" as const,
    };
    combat["enemies"].push(enemy);
    combat["lockTargetId"] = enemy.id;
    combat["lockProgress"] = 1;
    combat["lockTrackingTimeSec"] = 3.6;
    combat["firePlayerMissile"](snapshot);
    for (let i = 0; i < 1900 && combat["missiles"].length; i++) {
      combat["updateEnemies"](0.01, snapshot, () => 0);
      combat["updateMissiles"](0.01, snapshot);
    }
    expect(enemy.health).toBe(expectedHealth);
  }
});

test("the original carrier battle does not enable challenge defenses", () => {
  const combat = new CombatSystem(() => 0.5);
  const snapshot = playerSnapshot();
  snapshot[1] = 100;
  snapshot[2] = -26_000;
  combat.reset(snapshot, true, { missileCount: 6, flareCount: 6, lrasmCount: 2, externalMountAircraft: "f35c" });
  combat.setCarrierBattle(true, { x: 0, y: 100, z: 0 });
  step(combat, snapshot, 0, 720);
  const frame = combat.getFrame(snapshot);
  expect(frame.carrierBattle?.defenseRangeM).toBeUndefined();
  expect(frame.missiles).toHaveLength(0);
  expect(frame.enemies).toHaveLength(0);
});

test("carrier recovery checkpoint restores the strike result and stores without completing the mission", () => {
  const combat = new CombatSystem(() => 0.5);
  const snapshot = playerSnapshot();
  combat.reset(snapshot, true, { missileCount: 6, flareCount: 6, lrasmCount: 2, externalMountAircraft: "f35c" });
  combat.setCarrierBattle(true, { x: 0, y: 20, z: 0 }, false, true);
  combat["carrierBattle"]!.enemy.health = 0;
  combat["ammo"] = 3;
  combat["lrasmAmmo"] = 0;
  combat["score"] = 4;
  combat["playerMissilesFired"] = 5;
  const checkpoint = combat.captureCarrierRecovery();
  combat["ammo"] = 0;
  combat["playerHealth"] = 0;
  combat["score"] = 9;
  combat.restoreCarrierRecovery(checkpoint);
  const frame = combat.getFrame(snapshot);
  expect(frame.ammo).toBe(3);
  expect(frame.playerHealth).toBe(3);
  expect(frame.score).toBe(4);
  expect(frame.carrierBattle?.playerMissilesFired).toBe(5);
  expect(frame.carrierBattle?.enemy.health).toBe(0);
  expect(frame.missionComplete).toBe(false);
  combat.completeCarrierRecovery();
  expect(combat.getFrame(snapshot).missionComplete).toBe(true);
});

test("LRASM acquisition is limited to 10 km and two fully tracked missiles destroy the carrier", () => {
  const combat = new CombatSystem(() => 1 - Number.EPSILON);
  const snapshot = playerSnapshot();
  snapshot[1] = 100;
  const config = getAircraftConfig("f35c", new URL("http://localhost/"));
  const loadout = {
    missileCount: 6, sidewinderCount: 2, externalSidewinderCount: 2,
    externalMountAircraft: "f35c" as const, lrasmCount: 2, flareCount: 6,
  };
  combat.reset(snapshot, true, loadout);
  combat.setEnemiesEnabled(false, snapshot);
  combat.setCarrierBattle(true, { x: 0, y: 100, z: 0 });
  expect(combat.getFrame(snapshot).carrierBattle?.enemy.z).toBe(-35_000);
  const fullMass = getStoresMassKg(config, loadout);
  snapshot[2] = -24_999;
  step(combat, snapshot, 0, 150);
  expect(combat.getFrame(snapshot).lockedTargetId).toBeNull();
  snapshot[2] = -25_000;
  step(combat, snapshot, 0, 150);
  expect(combat.getFrame(snapshot).lockedTargetId).toBe("enemy-carrier");
  expect(combat.getFrame(snapshot).lockProgress).toBe(1);
  snapshot[2] = -24_999;
  step(combat, snapshot, BTN_MISSILE_FIRE);
  expect(combat.getFrame(snapshot).lrasmAmmo).toBe(2);
  snapshot[2] = -25_000;
  step(combat, snapshot, 0, 5);
  step(combat, snapshot, BTN_MISSILE_FIRE);
  expect(combat.getFrame(snapshot).lrasmAmmo).toBe(1);
  expect(combat.getPayloadMassKg(config)).toBe(fullMass - 1250);
  step(combat, snapshot);
  step(combat, snapshot, BTN_MISSILE_FIRE);
  expect(combat.getFrame(snapshot).lrasmAmmo).toBe(0);
  expect(combat.hasLowConsumable(1)).toBe(true);
  expect(combat.hasLowConsumable(1, false)).toBe(false);
  expect(combat.getFrame(snapshot).lockedTargetId).toBe("enemy-carrier");
  expect(combat.getFrame(snapshot).lockProgress).toBe(1);
  step(combat, snapshot, 0, 6500);
  const result = combat.getFrame(snapshot);
  expect(result.carrierBattle?.enemy.health).toBe(0);
  expect(result.missionComplete).toBe(false);
  expect(combat.carrierRecoveryPending).toBe(true);
  combat.resupply();
  expect(combat.getFrame(snapshot).lrasmAmmo).toBe(2);
  expect(combat.getPayloadMassKg(config)).toBe(fullMass);
});

test("LRASM lock bonus is per missile, pauses on lock loss, and resumes after reacquisition", () => {
  const combat = new CombatSystem(() => 0.99);
  const snapshot = playerSnapshot();
  snapshot[1] = 100;
  snapshot[2] = -29_000;
  combat.reset(snapshot, true, { missileCount: 6, flareCount: 6, lrasmCount: 2, externalMountAircraft: "f35c" });
  combat.setEnemiesEnabled(false, snapshot);
  combat.setCarrierBattle(true, { x: 0, y: 100, z: 0 });
  step(combat, snapshot, 0, 150);
  step(combat, snapshot, BTN_MISSILE_FIRE);
  step(combat, snapshot, 0, 240);
  step(combat, snapshot, BTN_MISSILE_FIRE);
  step(combat, snapshot, 0, 240);
  const missiles = combat.getFrame(snapshot).missiles;
  expect(missiles).toHaveLength(2);
  expect(missiles[0].hitChance!).toBeGreaterThan(missiles[1].hitChance!);
  expect(missiles[1].hitChance!).toBeGreaterThan(0.5);
  expect(combat.getFrame(snapshot).lockProgress).toBe(1);
  snapshot[6] = 0;
  snapshot[8] = 1;
  step(combat, snapshot, 0, 240);
  const paused = combat.getFrame(snapshot).missiles.map((missile) => missile.hitChance!);
  step(combat, snapshot, 0, 240);
  expect(combat.getFrame(snapshot).missiles.map((missile) => missile.hitChance)).toEqual(paused);
  snapshot[6] = 1;
  snapshot[8] = 0;
  step(combat, snapshot, 0, 240);
  const resumed = combat.getFrame(snapshot).missiles;
  expect(resumed[0].hitChance!).toBeGreaterThan(paused[0]);
  expect(resumed[1].hitChance!).toBeGreaterThan(paused[1]);
  combat["enemies"].push({
    id: "fighter", x: 1000, y: 100, z: -32_000, vx: 0, vy: 0, vz: 0,
    heading: 0, state: "PATROL", health: 1, fireCooldown: 100, trackingTimeSec: 0,
  });
  step(combat, snapshot, BTN_LOCK_CYCLE);
  expect(combat.getFrame(snapshot).lockedTargetId).toBe("fighter");
  step(combat, snapshot);
  step(combat, snapshot, BTN_LOCK_CYCLE);
  expect(combat.getFrame(snapshot).lockedTargetId).toBe("enemy-carrier");
  step(combat, snapshot, 0, 150);
  expect(combat.getFrame(snapshot).lockProgress).toBe(1);
  const first = combat["missiles"][0];
  first.x = 0;
  first.y = 100;
  first.z = -34_910;
  step(combat, snapshot);
  expect(combat.getFrame(snapshot).missiles).toHaveLength(1);
  expect(combat.getFrame(snapshot).lockedTargetId).toBe("enemy-carrier");
});

test("LRASM impacts use the earned chance and can miss or hit without continued lock", () => {
  for (const [random, expectedHealth] of [[0.49, 1], [0.75, 2]] as const) {
    const combat = new CombatSystem(() => random);
    const snapshot = playerSnapshot();
    snapshot[1] = 100;
    snapshot[2] = -30_000;
    combat.reset(snapshot, true, { missileCount: 6, flareCount: 6, lrasmCount: 2, externalMountAircraft: "f35c" });
    combat.setEnemiesEnabled(false, snapshot);
    combat.setCarrierBattle(true, { x: 0, y: 100, z: 0 });
    step(combat, snapshot, 0, 150);
    step(combat, snapshot, BTN_MISSILE_FIRE);
    step(combat, snapshot, 0, 60);
    snapshot[6] = 0;
    snapshot[8] = 1;
    step(combat, snapshot, 0, 2500);
    expect(combat.getFrame(snapshot).carrierBattle?.enemy.health).toBe(expectedHealth);
    expect(combat.getFrame(snapshot).missiles).toHaveLength(0);
  }
});

test("carrier impacts identify ordinary and fatal explosions in reusable combat frames", () => {
  const combat = new CombatSystem(() => 0);
  const snapshot = playerSnapshot();
  snapshot[1] = 100;
  snapshot[2] = -30_000;
  combat.reset(snapshot, true, { missileCount: 6, flareCount: 6, lrasmCount: 2, externalMountAircraft: "f35c" });
  combat.setEnemiesEnabled(false, snapshot);
  combat.setCarrierBattle(true, { x: 0, y: 100, z: 0 });
  step(combat, snapshot, 0, 150);
  step(combat, snapshot, BTN_MISSILE_FIRE);
  step(combat, snapshot);
  step(combat, snapshot, BTN_MISSILE_FIRE);
  step(combat, snapshot, 0, 60);
  for (const missile of combat["missiles"]) {
    missile.x = 0;
    missile.y = 100;
    missile.z = -34_900;
    missile.vx = 0;
    missile.vy = 0;
    missile.vz = -310;
  }
  step(combat, snapshot);
  const buffer = createCombatFrameBuffer();
  const explosions = combat.getFrame(snapshot, buffer).enemyExplosions;
  expect(explosions.map((explosion) => explosion.kind)).toEqual(["carrier-hit", "carrier-fatal"]);
  expect(buffer.lockedTargetId).toBeNull();
  expect(buffer.hitConfirmedRemainingSec).toBeGreaterThan(0);
  step(combat, snapshot, 0, 240);
  expect(combat.getFrame(snapshot).hitConfirmedRemainingSec).toBeGreaterThan(0);
  step(combat, snapshot, 0, 360);
  expect(combat.getFrame(snapshot).hitConfirmedRemainingSec).toBe(0);
  combat["enemyExplosions"].splice(0, 2, {
    id: "ordinary", x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0,
  });
  expect(combat.getFrame(snapshot, buffer).enemyExplosions[0].kind).toBeUndefined();
});

test("carrier lock is cleared when the final LRASM hits or misses", () => {
  for (const [random, expectedHealth] of [[0, 1], [0.99, 2]] as const) {
    const combat = new CombatSystem(() => random);
    const snapshot = playerSnapshot();
    snapshot[1] = 100;
    snapshot[2] = -30_000;
    combat.reset(snapshot, true, { missileCount: 6, flareCount: 6, lrasmCount: 1, externalMountAircraft: "f35c" });
    combat.setEnemiesEnabled(false, snapshot);
    combat.setCarrierBattle(true, { x: 0, y: 100, z: 0 });
    step(combat, snapshot, 0, 150);
    step(combat, snapshot, BTN_MISSILE_FIRE);
    step(combat, snapshot, 0, 60);
    expect(combat.getFrame(snapshot).lockedTargetId).toBe("enemy-carrier");
    const missile = combat["missiles"][0];
    missile.x = 0;
    missile.y = 100;
    missile.z = -34_910;
    missile.lrasmTracking = { initialDistanceM: 5000, previousDistanceM: 90, trackedDistanceM: 0 };
    step(combat, snapshot);
    const frame = combat.getFrame(snapshot);
    expect(frame.carrierBattle?.enemy.health).toBe(expectedHealth);
    expect(frame.missiles).toHaveLength(0);
    expect(frame.lockedTargetId).toBeNull();
    expect(frame.lockProgress).toBe(0);
  }
});

test("enemy fighters can attack the friendly carrier and its loss fails the mission", () => {
  const combat = new CombatSystem(() => 0.5);
  const snapshot = playerSnapshot();
  snapshot[0] = 30_000;
  snapshot[1] = 100;
  combat.reset(snapshot, true, {
    missileCount: 6, flareCount: 6, lrasmCount: 2, externalMountAircraft: "f35c",
    enemyRadarProfile: "beast",
  });
  combat.setCarrierBattle(true, { x: 0, y: 100, z: 0 });
  combat["enemies"].push({
    id: "attacker", x: 0, y: 100, z: -3000, vx: 0, vy: 0, vz: 0,
    heading: Math.PI, state: "PATROL", health: 1, fireCooldown: 0, trackingTimeSec: 0,
  });
  step(combat, snapshot);
  expect(combat.getFrame(snapshot).missiles[0]?.targetId).toBe("friendly-carrier");
  step(combat, snapshot, 0, 8000);
  const result = combat.getFrame(snapshot);
  expect(result.carrierBattle?.friendly.health).toBe(0);
  expect(result.carrierBattle?.failed).toBe(true);
  expect(result.missionComplete).toBe(false);
});

test("reusable combat frames preserve prior snapshots and match ordinary frames", () => {
  const combat = new CombatSystem(() => 0.5);
  const snapshot = playerSnapshot();
  snapshot[1] = 10000;
  combat.reset(snapshot);
  combat["spawnWave"](1, snapshot, () => 0);
  const firstBuffer = createCombatFrameBuffer();
  const secondBuffer = createCombatFrameBuffer();
  const first = combat.getFrame(snapshot, firstBuffer);
  const enemy = first.enemies[0];
  const originalX = enemy.x;
  combat["enemies"][0].x += 50;
  const second = combat.getFrame(snapshot, secondBuffer);
  expect(second).toEqual(combat.getFrame(snapshot));
  expect(first.enemies[0].x).toBe(originalX);
  expect(second.enemies[0].x).toBe(originalX + 50);
  combat.getFrame(snapshot, firstBuffer);
  expect(first.enemies[0]).toBe(enemy);
  expect(first.enemies[0].x).toBe(originalX + 50);
});

test("fighter radar profiles gate pursuit and tracking at their detection ranges", () => {
  for (const [profile, range] of [["stealth", 8000], ["beast", 12000]] as const) {
    const combat = new CombatSystem(() => 0.5);
    const snapshot = playerSnapshot();
    snapshot[1] = 10000;
    combat.reset(snapshot, true, { missileCount: 6, flareCount: 6, enemyRadarProfile: profile });
    combat["enemies"].push({
      id: "target", x: 0, y: snapshot[1], z: -range - 1, heading: Math.PI, state: "PATROL",
      health: 1, vx: 0, vy: 0, vz: 0, fireCooldown: 0, trackingTimeSec: 0,
    });
    const enemy = combat["enemies"][0];
    combat["updateEnemies"](0.001, snapshot, () => 0);
    expect(enemy.state).toBe("PATROL");
    expect(combat.getFrame(snapshot).enemyTrackingPlayer).toBe(false);
    combat["fireEnemyMissiles"](snapshot);
    expect(combat["missiles"]).toHaveLength(0);

    enemy.z = -range;
    combat["updateEnemies"](0.001, snapshot, () => 0);
    expect(enemy.state).toBe("ENGAGE");
    expect(combat.getFrame(snapshot).enemyTrackingPlayer).toBe(true);
    enemy.heading = 0;
    combat["updateEnemies"](0.001, snapshot, () => 0);
    expect(combat.getFrame(snapshot).enemyTrackingPlayer).toBe(false);
  }

  const combat = new CombatSystem();
  const snapshot = playerSnapshot();
  snapshot[1] = 10000;
  combat.reset(snapshot, true, { missileCount: 6, flareCount: 6, enemyRadarProfile: "stealth" });
  combat["enemies"].push({
    id: "patrol", x: 0, y: 10200, z: -10000, heading: 0, state: "PATROL",
    health: 1, vx: 0, vy: 0, vz: 0, fireCooldown: 0, trackingTimeSec: 0,
  });
  const enemy = combat["enemies"][0];
  combat["updateEnemies"](0.05, snapshot, () => 0);
  expect(enemy.heading).toBe(0);
  expect(enemy.y).toBe(10200);
  expect(enemy.state).toBe("PATROL");
});

test("undetected fighters evade incoming missiles without steering toward the player", () => {
  const headings: number[] = [];
  for (const playerX of [-5000, 5000]) {
    const combat = new CombatSystem();
    const snapshot = playerSnapshot();
    snapshot[0] = playerX;
    snapshot[1] = 10000;
    combat.reset(snapshot, true, { missileCount: 1, flareCount: 0, enemyRadarProfile: "stealth" });
    combat["enemies"].push({
      id: "target", x: 0, y: 10200, z: -10000, heading: -1, state: "PATROL",
      health: 1, vx: 0, vy: 0, vz: 0, fireCooldown: 0, trackingTimeSec: 0,
    });
    combat["lockTargetId"] = "target";
    combat["lockProgress"] = 1;
    combat["firePlayerMissile"](snapshot);
    const missile = combat["missiles"][0];
    missile.x = 1000;
    missile.y = 10200;
    missile.z = -10000;
    combat["updateEnemies"](0.05, snapshot, () => 0);
    const enemy = combat["enemies"][0];
    expect(enemy.state).toBe("EVADE");
    expect(enemy.y).toBe(10200);
    expect(combat.getFrame(snapshot).enemyTrackingPlayer).toBe(false);
    headings.push(enemy.heading);
  }
  expect(headings[0]).toBe(headings[1]);
  expect(headings[0]).not.toBe(-1);
});

test("fighter radar profiles affect first engagement timing while other aircraft retain their cooldown", () => {
  for (const profile of ["stealth", "beast", undefined] as const) {
    const combat = new CombatSystem(() => 0.5);
    const snapshot = playerSnapshot();
    snapshot[1] = 10000;
    snapshot[5] = -250;
    snapshot[10] = 250;
    combat.reset(snapshot, true, { missileCount: 6, flareCount: 6, enemyRadarProfile: profile });
    combat["spawnWave"](1, snapshot, () => 0);
    const enemy = combat["enemies"][0];
    expect(enemy.fireCooldown).toBe(profile ? 3 : 10);
    enemy.y = snapshot[1];
    for (let i = 0; i < 600; i++) {
      snapshot[2] -= 250 / 120;
      step(combat, snapshot);
    }
    expect(combat["missiles"].some((missile) => missile.team === "enemy")).toBe(profile === "beast");
    if (profile === "beast") expect(enemy.fireCooldown).toBeGreaterThan(4);
    if (profile === "stealth") {
      for (let i = 0; i < 600; i++) {
        snapshot[2] -= 250 / 120;
        step(combat, snapshot);
        if (combat["missiles"].some((missile) => missile.team === "enemy")) break;
      }
      expect(combat["missiles"].some((missile) => missile.team === "enemy")).toBe(true);
    }
  }
});

test("fighter enemies respect the three-second initial and seven-second repeat cooldowns", () => {
  const combat = new CombatSystem(() => 0.5);
  const snapshot = playerSnapshot();
  snapshot[1] = 10000;
  combat.reset(snapshot, true, { missileCount: 6, flareCount: 6, enemyRadarProfile: "beast" });
  combat["spawnWave"](1, snapshot, () => 0);
  const enemy = combat["enemies"][0];
  enemy.y = snapshot[1];
  enemy.z = -6000;
  enemy.heading = Math.PI;
  const advance = (count: number) => {
    for (let i = 0; i < count; i++) {
      combat["updateEnemies"](0.05, snapshot, () => 0);
      combat["fireEnemyMissiles"](snapshot);
    }
  };
  advance(59);
  expect(combat["missiles"]).toHaveLength(0);
  advance(2);
  expect(combat["missiles"]).toHaveLength(1);
  advance(138);
  expect(combat["missiles"]).toHaveLength(1);
  advance(4);
  expect(combat["missiles"]).toHaveLength(2);
});

test("stealth does not reduce the player's 18 km lock range", () => {
  const combat = new CombatSystem();
  const snapshot = playerSnapshot();
  snapshot[1] = 10000;
  combat.reset(snapshot, true, { missileCount: 6, flareCount: 6, enemyRadarProfile: "stealth" });
  combat["enemies"].push({
    id: "target", x: 0, y: 10000, z: -16000, heading: 0, state: "PATROL",
    health: 1, vx: 0, vy: 0, vz: 0, fireCooldown: 10, trackingTimeSec: 0,
  });
  step(combat, snapshot, 0, 140);
  expect(combat.getFrame(snapshot).lockedTargetId).toBe("target");
  expect(combat.getFrame(snapshot).lockProgress).toBe(1);
  expect(combat.getFrame(snapshot).enemyTrackingPlayer).toBe(false);
});

test("beast radar signature persists after firing external stores and resupplying", () => {
  for (const aircraft of ["f22", "f35c"] as const) {
    const combat = new CombatSystem();
    const snapshot = playerSnapshot();
    snapshot[1] = 10000;
    combat.reset(snapshot, true, {
      missileCount: 10, externalMissileCount: 4, sidewinderCount: 2,
      externalSidewinderCount: aircraft === "f35c" ? 2 : 0,
      externalMountAircraft: aircraft, flareCount: 6, enemyRadarProfile: "beast",
    });
    combat["enemies"].push({
      id: "target", x: 0, y: 10000, z: -10000, heading: Math.PI, state: "PATROL",
      health: 1, vx: 0, vy: 0, vz: 0, fireCooldown: 10, trackingTimeSec: 0,
    });
    combat["lockTargetId"] = "target";
    combat["lockProgress"] = 1;
    for (let i = 0; i < 12; i++) combat["firePlayerMissile"](snapshot);
    expect(combat.getFrame(snapshot).ammo).toBe(0);
    combat["missiles"].length = 0;
    combat["updateEnemies"](0.05, snapshot, () => 0);
    expect(combat.getFrame(snapshot).enemyTrackingPlayer).toBe(true);
    combat.resupply();
    combat["updateEnemies"](0.05, snapshot, () => 0);
    expect(combat.getFrame(snapshot).enemyTrackingPlayer).toBe(true);
  }
});

test("crazy mode repeats weak waves without reload or mission completion", () => {
  const combat = new CombatSystem(() => 0.5);
  const snapshot = playerSnapshot();
  combat.reset(snapshot);
  combat.setCrazyMode(true, snapshot);
  takeoffAndSpawnFirstWave(combat, snapshot);
  for (let wave = 1; wave <= 6; wave++) {
    const frame = combat.getFrame(snapshot);
    expect(frame.wave).toBe(wave);
    expect(frame.enemies).toHaveLength(Math.min(wave, 5));
    expect(frame.missionComplete).toBe(false);
    for (const enemy of frame.enemies) {
      expect(enemy.health).toBeCloseTo(0.2);
      expect(Math.hypot(enemy.vx, enemy.vz)).toBeCloseTo(150);
    }
    for (const enemy of combat["enemies"]) enemy.health = 0;
    step(combat, snapshot, 0, 970);
  }
  combat.setCrazyMode(false, snapshot);
  expect(combat.getFrame(snapshot).wave).toBe(0);
  expect(combat.getFrame(snapshot).missionComplete).toBe(false);
  step(combat, snapshot, 0, 730);
  expect(combat.getFrame(snapshot).enemies[0].health).toBe(1);
});

test("crazy mode refills and preserves equipped stores while weapons still fire", () => {
  const combat = new CombatSystem(() => 0.5);
  const snapshot = playerSnapshot();
  snapshot[1] = 10000;
  combat.reset(snapshot, true, { missileCount: 1, flareCount: 1, gunRounds: 1 });
  step(combat, snapshot, BTN_GUN_FIRE | BTN_FLARE_DROP);
  expect(combat.getFrame(snapshot).gunAmmo).toBe(0);
  expect(combat.getFrame(snapshot).flares).toBe(0);
  combat.setCrazyMode(true, snapshot);
  step(combat, snapshot, 0, 730);
  const enemy = combat["enemies"][0];
  combat["lockTargetId"] = enemy.id;
  combat["lockProgress"] = 1;
  step(combat, snapshot, BTN_MISSILE_FIRE | BTN_FLARE_DROP | BTN_GUN_FIRE, 120);
  let frame = combat.getFrame(snapshot);
  expect(frame.ammo).toBe(1);
  expect(frame.flares).toBe(1);
  expect(frame.gunAmmo).toBe(1);
  expect(frame.missileLaunchCount).toBeGreaterThan(0);
  expect(frame.flareDropCount).toBe(2);
  expect(frame.gunShotCount).toBeGreaterThan(1);
  expect(frame.gunProjectiles.length).toBeGreaterThan(1);
  combat["lockTargetId"] = enemy.id;
  combat["lockProgress"] = 1;
  combat["firePlayerMissile"](snapshot);
  step(combat, snapshot, 0);
  step(combat, snapshot, BTN_FLARE_DROP);
  frame = combat.getFrame(snapshot);
  expect(frame.ammo).toBe(1);
  expect(frame.flares).toBe(1);
  expect(frame.missileLaunchCount).toBe(2);
  expect(frame.flareDropCount).toBe(3);
  combat.setCrazyMode(false, snapshot);
  step(combat, snapshot, 0);
  step(combat, snapshot, BTN_FLARE_DROP | BTN_GUN_FIRE, 3);
  frame = combat.getFrame(snapshot);
  expect(frame.flares).toBe(0);
  expect(frame.gunAmmo).toBe(0);

  combat.reset(snapshot, false, { missileCount: 0, flareCount: 0 });
  combat.setCrazyMode(true, snapshot);
  step(combat, snapshot, BTN_GUN_FIRE | BTN_FLARE_DROP, 120);
  expect(combat.getFrame(snapshot).gunProjectiles).toHaveLength(0);
  expect(combat.getFrame(snapshot).flareDropCount).toBe(0);
});

test("crazy mode respects the enemies switch and survives a flight reset", () => {
  const combat = new CombatSystem(() => 0.5);
  const snapshot = playerSnapshot();
  snapshot[1] = 10000;
  combat.reset(snapshot);
  combat.setEnemiesEnabled(false, snapshot);
  combat.setCrazyMode(true, snapshot);
  combat.reset(snapshot, true, { missileCount: 1, flareCount: 1, gunRounds: 1 });
  step(combat, snapshot, BTN_GUN_FIRE, 1_000);
  expect(combat.getFrame(snapshot).enemies).toHaveLength(0);
  expect(combat.getFrame(snapshot).gunAmmo).toBe(1);
  combat.setEnemiesEnabled(true, snapshot);
  step(combat, snapshot, 0, 730);
  expect(combat.getFrame(snapshot).enemies[0].health).toBe(0.2);
});

test("crazy mode enemies still launch missiles but cannot damage the player", () => {
  const combat = new CombatSystem(() => 0.5);
  const snapshot = playerSnapshot();
  combat.reset(snapshot);
  combat.setCrazyMode(true, snapshot);
  takeoffAndSpawnFirstWave(combat, snapshot);
  step(combat, snapshot, 0, 1_250);
  const missile = combat["missiles"].find((item) => item.team === "enemy");
  expect(missile).toBeDefined();
  if (!missile) throw new Error("Expected enemy missile");
  missile.x = snapshot[0];
  missile.y = snapshot[1];
  missile.z = snapshot[2];
  missile.vx = 0;
  missile.vy = 0;
  missile.vz = 0;
  combat["updateMissiles"](1 / 120, snapshot);
  expect(combat.getFrame(snapshot).playerHealth).toBe(3);
  expect(combat["missiles"]).not.toContain(missile);
});

test("F-35C arcade gun fires at its configured cadence, exhausts ammunition, and resupplies", () => {
  const combat = new CombatSystem();
  const snapshot = playerSnapshot();
  snapshot[1] = 10000;
  combat.reset(snapshot, true, { missileCount: 4, flareCount: 5, gunRounds: 181 });
  step(combat, snapshot, BTN_GUN_FIRE, 120);
  expect(combat.getFrame(snapshot).gunAmmo).toBe(126);
  step(combat, snapshot, BTN_GUN_FIRE, 480);
  expect(combat.getFrame(snapshot).gunAmmo).toBe(0);
  combat.resupply();
  expect(combat.getFrame(snapshot).gunAmmo).toBe(181);
  combat.reset(snapshot, true, { missileCount: 4, flareCount: 5 });
  step(combat, snapshot, BTN_GUN_FIRE, 120);
  expect(combat.getFrame(snapshot).gunProjectiles).toHaveLength(0);
});

test("F-22 selects missiles by range, deploys from the bays, and restores both types", async () => {
  const config = getAircraftConfig("f22", new URL("http://localhost/"));
  const combat = new CombatSystem(() => 0.5);
  const snapshot = playerSnapshot();
  snapshot[1] = 10000;
  snapshot[5] = -250;
  const loadout = {
    missileCount: config.missiles.count,
    sidewinderCount: config.sidewinders.count,
    flareCount: config.flares.count,
    gunRounds: config.gun.rounds,
    gunRoundsPerMinute: config.gun.roundsPerMinute,
    internalMissileBay: true,
  };
  combat.reset(snapshot, true, loadout);
  step(combat, snapshot, 0, 970);
  const enemy = combat["enemies"][0];
  enemy.x = snapshot[0];
  enemy.y = snapshot[1];
  enemy.z = snapshot[2] - 10000;
  combat["lockTargetId"] = enemy.id;
  combat["lockProgress"] = 1;
  combat["firePlayerMissile"](snapshot);
  let frame = combat.getFrame(snapshot);
  expect(frame.ammo).toBe(7);
  expect(frame.sidewinderAmmo).toBe(2);
  const amraam = combat["missiles"].find((missile) => missile.team === "player")!;
  expect(amraam.deploying).toBe(true);
  for (let i = 0; i < 12; i++) combat["updateMissiles"](0.05, snapshot);
  expect(amraam.deploying).toBe(false);
  expect(amraam.y).toBeCloseTo(snapshot[1] - 3.5);
  expect(amraam.z).toBeCloseTo(snapshot[2]);

  enemy.z = snapshot[2] - 7000;
  combat["firePlayerMissile"](snapshot);
  frame = combat.getFrame(snapshot);
  expect(frame.ammo).toBe(6);
  expect(frame.sidewinderAmmo).toBe(1);
  const sidewinder = combat["missiles"].find((missile) => missile.type === "sidewinder")!;
  for (let i = 0; i < 12; i++) combat["updateMissiles"](0.05, snapshot);
  expect(sidewinder.deploying).toBe(false);
  expect(sidewinder.x).toBeCloseTo(snapshot[0] - 3.5);
  expect(sidewinder.y).toBeCloseTo(snapshot[1] - 1);
  combat["updateMissiles"](0.05, snapshot);
  expect(Math.hypot(sidewinder.vx, sidewinder.vy, sidewinder.vz)).toBeCloseTo(288.5);
  sidewinder.vx = 0;
  sidewinder.vy = 0;
  sidewinder.vz = -849;
  combat["updateMissiles"](0.05, snapshot);
  expect(Math.hypot(sidewinder.vx, sidewinder.vy, sidewinder.vz)).toBeCloseTo(850);
  sidewinder.distanceTravelled = 17990;
  combat["updateMissiles"](0.05, snapshot);
  expect(combat["missiles"]).not.toContain(sidewinder);

  combat["ammo"] = 0;
  enemy.z = snapshot[2] - 17000;
  combat["firePlayerMissile"](snapshot);
  expect(combat.getFrame(snapshot).sidewinderAmmo).toBe(0);
  expect(combat["missiles"].filter((missile) => missile.type === "sidewinder")).toHaveLength(1);
  combat.resupply();
  frame = combat.getFrame(snapshot);
  expect(frame.ammo).toBe(8);
  expect(frame.sidewinderAmmo).toBe(2);
  expect(frame.gunAmmo).toBe(480);
});

test("F-22 gun cadence and mixed stores mass track firing and resupply", async () => {
  const config = getAircraftConfig("f22", new URL("http://localhost/"));
  const combat = new CombatSystem();
  const snapshot = playerSnapshot();
  snapshot[1] = 10000;
  const loadout = {
    missileCount: config.missiles.count,
    sidewinderCount: config.sidewinders.count,
    flareCount: config.flares.count,
    gunRounds: config.gun.rounds,
    gunRoundsPerMinute: config.gun.roundsPerMinute,
  };
  const fullMass = getStoresMassKg(config, loadout);
  expect(fullMass).toBeCloseTo(6 * 152 + 2 * 85.3 + 6 * 0.45 + 480 * 0.26);
  combat.reset(snapshot, true, loadout);
  step(combat, snapshot, BTN_GUN_FIRE, 120);
  const frame = combat.getFrame(snapshot);
  expect(frame.gunAmmo).toBe(380);
  expect(getStoresMassKg(config, { ...loadout, gunRounds: frame.gunAmmo })).toBeCloseTo(fullMass - 26);
  expect(combat.getPayloadMassKg(config)).toBeCloseTo(fullMass - 26);
  step(combat, snapshot, BTN_FLARE_DROP);
  expect(combat.getPayloadMassKg(config)).toBeCloseTo(fullMass - 26 - config.flares.massKg);
  step(combat, snapshot, BTN_GUN_FIRE, 600);
  expect(combat.getFrame(snapshot).gunAmmo).toBe(0);
  combat.resupply();
  expect(combat.getFrame(snapshot).gunAmmo).toBe(480);
  expect(combat.getPayloadMassKg(config)).toBeCloseTo(fullMass);
});

test("F-22 beast mode fires external AIM-120s first and resupplies all stores", async () => {
  const config = getAircraftConfig("f22", new URL("http://localhost/"));
  const combat = new CombatSystem(() => 0.5);
  const snapshot = playerSnapshot();
  snapshot[1] = 10000;
  const loadout = {
    missileCount: 10, externalMissileCount: 4, sidewinderCount: 2,
    flareCount: 6, gunRounds: 480, internalMissileBay: true,
  };
  combat.reset(snapshot, true, loadout);
  step(combat, snapshot, 0, 970);
  const enemy = combat["enemies"][0];
  enemy.x = snapshot[0];
  enemy.y = snapshot[1];
  enemy.z = snapshot[2] - 10000;
  combat["lockTargetId"] = enemy.id;
  combat["lockProgress"] = 1;
  const fullMass = getStoresMassKg(config, loadout);
  expect(combat.getFrame(snapshot).ammo).toBe(12);
  const fullDrag = getExternalStoresDragAreaM2(4, combat.getFrame(snapshot).externalMissileAmmo ?? 0);
  for (let i = 0; i < 4; i++) {
    combat["firePlayerMissile"](snapshot);
    const missile = combat["missiles"].at(-1)!;
    expect(missile.deploying).toBe(false);
    expect(missile.x).toBeCloseTo(snapshot[0] + (i % 2 === 0 ? 1 : -1) * (i < 2 ? 4.3 : 2.8));
    expect(combat.getFrame(snapshot).externalMissileAmmo).toBe(3 - i);
  }
  const remaining = combat.getFrame(snapshot);
  expect(getExternalStoresDragAreaM2(4, remaining.externalMissileAmmo ?? 0)).toBeLessThan(fullDrag);
  expect(getExternalStoresDragAreaM2(4, remaining.externalMissileAmmo ?? 0)).toBeGreaterThan(0);
  expect(getStoresMassKg(config, {
    missileCount: remaining.ammo - (remaining.sidewinderAmmo ?? 0),
    sidewinderCount: remaining.sidewinderAmmo, flareCount: remaining.flares, gunRounds: remaining.gunAmmo,
  })).toBeCloseTo(fullMass - 4 * 152);
  combat["firePlayerMissile"](snapshot);
  expect(combat["missiles"].at(-1)!.deploying).toBe(true);
  expect(combat.getFrame(snapshot).ammo).toBe(7);
  combat.resupply();
  const refilled = combat.getFrame(snapshot);
  expect(refilled.ammo).toBe(12);
  expect(refilled.externalMissileAmmo).toBe(4);
  expect(getExternalStoresDragAreaM2(4, refilled.externalMissileAmmo ?? 0)).toBe(fullDrag);
  expect(refilled.sidewinderAmmo).toBe(2);
});

test("F-35C loadouts track internal and external missiles, weight, drag and resupply", async () => {
  const config = getAircraftConfig("f35c", new URL("http://localhost/"));
  const combat = new CombatSystem(() => 0.5);
  const snapshot = playerSnapshot();
  snapshot[1] = 10000;
  const stealth = { missileCount: config.missiles.count, flareCount: 6, internalMissileBay: true };
  combat.reset(snapshot, true, stealth);
  expect(combat.getFrame(snapshot).ammo).toBe(6);
  expect(getExternalStoresDragAreaM2(0, 0)).toBe(0);
  expect(combat.getPayloadDragAreaM2()).toBe(0);
  const beast = {
    ...stealth, missileCount: 10, externalMissileCount: 4, sidewinderCount: 2,
    externalSidewinderCount: 2, externalMountAircraft: "f35c" as const,
  };
  const fullMass = getStoresMassKg(config, beast);
  expect(fullMass - getStoresMassKg(config, stealth)).toBeCloseTo(4 * 152 + 2 * 85.3);
  combat.reset(snapshot, true, beast);
  expect(combat.getPayloadMassKg(config)).toBeCloseTo(fullMass);
  expect(combat.getPayloadDragAreaM2()).toBeCloseTo(getExternalStoresDragAreaM2(6, 6));
  step(combat, snapshot, 0, 970);
  const enemy = combat["enemies"][0];
  enemy.x = snapshot[0];
  enemy.y = snapshot[1];
  enemy.z = snapshot[2] - 7000;
  combat["lockTargetId"] = enemy.id;
  combat["lockProgress"] = 1;
  combat["firePlayerMissile"](snapshot);
  let missile = combat["missiles"].at(-1)!;
  expect(missile.type).toBe("sidewinder");
  expect(missile.deploying).toBe(false);
  expect(missile.x).toBeCloseTo(f35cExternalMissileMount(1, "sidewinder").x);
  expect(missile.y).toBeCloseTo(snapshot[1] + f35cExternalMissileMount(1, "sidewinder").y);
  expect(missile.z).toBeCloseTo(snapshot[2] + f35cExternalMissileMount(1, "sidewinder").z);
  let frame = combat.getFrame(snapshot);
  expect(frame.ammo).toBe(11);
  expect(frame.externalSidewinderAmmo).toBe(1);
  expect(frame.externalMissileAmmo).toBe(4);
  expect(combat.getPayloadMassKg(config)).toBeCloseTo(fullMass - 85.3);
  expect(combat.getPayloadDragAreaM2()).toBeCloseTo(getExternalStoresDragAreaM2(6, 5));
  expect(getStoresMassKg(config, {
    missileCount: frame.ammo - (frame.sidewinderAmmo ?? 0),
    sidewinderCount: frame.sidewinderAmmo, flareCount: frame.flares,
  })).toBeCloseTo(fullMass - 85.3);
  expect(getExternalStoresDragAreaM2(6, 5)).toBeLessThan(getExternalStoresDragAreaM2(6, 6));
  combat["firePlayerMissile"](snapshot);
  expect(combat["missiles"].at(-1)!.x).toBeCloseTo(f35cExternalMissileMount(0, "sidewinder").x);
  expect(combat["missiles"].at(-1)!.y).toBeCloseTo(snapshot[1] + f35cExternalMissileMount(0, "sidewinder").y);
  expect(combat["missiles"].at(-1)!.z).toBeCloseTo(snapshot[2] + f35cExternalMissileMount(0, "sidewinder").z);
  enemy.z = snapshot[2] - 10000;
  for (let i = 0; i < 4; i++) {
    combat["firePlayerMissile"](snapshot);
    missile = combat["missiles"].at(-1)!;
    expect(missile.deploying).toBe(false);
    const mount = f35cExternalMissileMount(3 - i);
    expect(missile.x).toBeCloseTo(snapshot[0] + mount.x);
    expect(missile.y).toBeCloseTo(snapshot[1] + mount.y);
    expect(missile.z).toBeCloseTo(snapshot[2] + mount.z);
  }
  frame = combat.getFrame(snapshot);
  expect(frame.ammo).toBe(6);
  expect(frame.externalMissileAmmo).toBe(0);
  expect(frame.externalSidewinderAmmo).toBe(0);
  expect(getExternalStoresDragAreaM2(6, 0)).toBeGreaterThan(0);
  expect(combat.getPayloadMassKg(config)).toBeCloseTo(fullMass - 2 * 85.3 - 4 * 152);
  expect(combat.getPayloadDragAreaM2()).toBeCloseTo(getExternalStoresDragAreaM2(6, 0));
  combat["firePlayerMissile"](snapshot);
  expect(combat["missiles"].at(-1)!.deploying).toBe(true);
  combat.resupply();
  frame = combat.getFrame(snapshot);
  expect(frame.ammo).toBe(12);
  expect(frame.externalMissileAmmo).toBe(4);
  expect(frame.externalSidewinderAmmo).toBe(2);
  expect(getExternalStoresDragAreaM2(6, frame.externalMissileAmmo! + frame.externalSidewinderAmmo!))
    .toBeCloseTo(getExternalStoresDragAreaM2(6, 6));
  expect(combat.getPayloadMassKg(config)).toBeCloseTo(fullMass);
  expect(combat.getPayloadDragAreaM2()).toBeCloseTo(getExternalStoresDragAreaM2(6, 6));
  combat.reset(snapshot, false, beast);
  expect(combat.getPayloadMassKg(config)).toBe(0);
  expect(combat.getPayloadDragAreaM2()).toBe(0);
});

test("fired gun rounds reduce payload mass and resupply restores it", async () => {
  const config = getAircraftConfig("f35c", new URL("http://localhost/"));
  const loadout = { missileCount: 4, flareCount: 5, gunRounds: 181 };
  const sim = new FlightSim(config.physics, "fl100");
  sim.setAircraft(config.physics, "fl100", undefined, getStoresMassKg(config, loadout));
  const combat = new CombatSystem();
  combat.reset(sim.snapshot, true, loadout);
  const fullMass = sim.currentMassKg;
  const fullStallSpeed = sim.currentStallSpeedMps;
  const syncMass = () => {
    const frame = combat.getFrame(sim.snapshot);
    sim.setPayloadMassKg(getStoresMassKg(config, {
      missileCount: frame.ammo, flareCount: frame.flares, gunRounds: frame.gunAmmo,
    }));
    return frame.gunAmmo;
  };

  step(combat, sim.snapshot, BTN_GUN_FIRE);
  expect(syncMass()).toBe(180);
  expect(sim.currentMassKg).toBeCloseTo(fullMass - GUN_PROJECTILE_MASS_KG);
  step(combat, sim.snapshot, BTN_GUN_FIRE, 480);
  expect(syncMass()).toBe(0);
  expect(sim.currentMassKg).toBeCloseTo(fullMass - 181 * GUN_PROJECTILE_MASS_KG);
  expect(sim.currentStallSpeedMps).toBeLessThan(fullStallSpeed);

  combat.resupply();
  expect(syncMass()).toBe(181);
  expect(sim.currentMassKg).toBeCloseTo(fullMass);
  expect(sim.currentStallSpeedMps).toBeCloseTo(fullStallSpeed);
  expect(getStoresMassKg(config, { missileCount: 4, flareCount: 5 })).toBeCloseTo(4 * 152 + 5 * 0.45);
});

test("gun projectiles inherit aircraft velocity, travel over time, drop and slow down", () => {
  const combat = new CombatSystem();
  const snapshot = playerSnapshot();
  snapshot[1] = 1000;
  snapshot[3] = 100;
  combat.reset(snapshot, true, { missileCount: 0, flareCount: 0, gunRounds: 1 });
  step(combat, snapshot, BTN_GUN_FIRE);
  const first = combat.getFrame(snapshot).gunProjectiles[0];
  expect(first).toBeDefined();
  expect(first.x).toBeGreaterThan(0);
  expect(first.z).toBeLessThan(-8);
  expect(first.z).toBeGreaterThan(-20);
  step(combat, snapshot, 0, 119);
  const projectile = combat.getFrame(snapshot).gunProjectiles[0];
  expect(projectile.x).toBeGreaterThan(80);
  expect(projectile.y).toBeLessThan(996);
  expect(projectile.z).toBeLessThan(-700);
  expect(projectile.z).toBeGreaterThan(-978);
  expect(projectile.vz).toBeGreaterThan(-970);
});

test("combat frames include target velocity for gun lead prediction", () => {
  const combat = new CombatSystem();
  const snapshot = playerSnapshot();
  combat["enemies"].push({
    id: "moving", x: 0, y: 1000, z: -1000, heading: 0, state: "PATROL",
    health: 1, vx: 120, vy: -10, vz: -250, fireCooldown: 10, trackingTimeSec: 0,
  });
  expect(combat.getFrame(snapshot).enemies[0]).toMatchObject({ vx: 120, vy: -10, vz: -250 });
});

test("gun hits are swept against enemies, apply damage, and score one destruction", () => {
  const combat = new CombatSystem();
  const snapshot = playerSnapshot();
  snapshot[1] = 1000;
  combat.reset(snapshot, true, { missileCount: 4, flareCount: 5, gunRounds: 5 });
  combat["enemies"].push({
    id: "test-enemy", x: 0, y: 1000, z: -100, heading: 0, state: "PATROL",
    health: 1, vx: 0, vy: 0, vz: 0, fireCooldown: 10, trackingTimeSec: 0,
  });
  const enemy = combat["enemies"][0];
  enemy.vx = 25;
  for (let i = 0; i < 5; i++) {
    const projectile = { x: 0, y: 1000, z: -80, vx: 0, vy: 0, vz: -970, age: 0 };
    expect(combat["advanceGunProjectile"](projectile, 0.05, () => 0)).toBe(false);
    if (i < 4) expect(enemy.health).toBeCloseTo(1 - (i + 1) * 0.2);
  }
  const frame = combat.getFrame(snapshot);
  expect(frame.score).toBe(1);
  expect(frame.enemyExplosions).toHaveLength(1);
  expect(frame.enemyExplosions[0].vx).toBe(25);
  expect(frame.hitConfirmedRemainingSec).toBeGreaterThan(0);
});

test("gun proximity radius is configurable and applies to swept projectile paths", () => {
  const combat = new CombatSystem();
  const snapshot = playerSnapshot();
  snapshot[1] = 1000;
  combat.reset(snapshot, true, { missileCount: 4, flareCount: 5, gunRounds: 1 });
  combat["enemies"].push({
    id: "test-enemy", x: 25.1, y: 1000, z: -100, heading: 0, state: "PATROL",
    health: 1, vx: 0, vy: 0, vz: 0, fireCooldown: 10, trackingTimeSec: 0,
  });
  const shot = () => ({ x: 0, y: 1000, z: -80, vx: 0, vy: 0, vz: -970, age: 0 });
  expect(combat["advanceGunProjectile"](shot(), 0.05, () => 0)).toBe(true);
  combat["enemies"][0].x = 24.9;
  expect(combat["advanceGunProjectile"](shot(), 0.05, () => 0)).toBe(false);
  combat["enemies"][0].x = 25.1;
  combat.setGunHitRadius(26);
  expect(combat["advanceGunProjectile"](shot(), 0.05, () => 0)).toBe(false);
  expect(combat["enemies"][0].health).toBeCloseTo(0.6);
  combat.setGunHitRadius(7);
  expect(combat["advanceGunProjectile"](shot(), 0.05, () => 0)).toBe(true);
  for (const invalid of [-1, 0, 6, 251, Infinity, NaN]) {
    expect(() => combat.setGunHitRadius(invalid)).toThrow(RangeError);
  }
});

test("F-22 configured gun radius distinguishes hits at 18 meters", async () => {
  const config = getAircraftConfig("f22", new URL("http://localhost/"));
  const combat = new CombatSystem();
  combat.setGunHitRadius(config.gun.hitRadiusM);
  combat["enemies"].push({
    id: "target", x: 18.1, y: 1000, z: -100, heading: 0, state: "PATROL",
    health: 1, vx: 0, vy: 0, vz: 0, fireCooldown: 10, trackingTimeSec: 0,
  });
  const shot = () => ({ x: 0, y: 1000, z: -80, vx: 0, vy: 0, vz: -970, age: 0 });
  expect(combat["advanceGunProjectile"](shot(), 0.05, () => 0)).toBe(true);
  combat["enemies"][0].x = 17.9;
  expect(combat["advanceGunProjectile"](shot(), 0.05, () => 0)).toBe(false);
});

test("target lock acquires enemies in the forward cone and cycles on a press edge", () => {
  const combat = new CombatSystem();
  const snapshot = playerSnapshot();
  combat.reset(snapshot);
  takeoffAndSpawnFirstWave(combat, snapshot);
  while (combat.getFrame(snapshot).lockProgress < 1) step(combat, snapshot);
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
  combat.setGuaranteedPlayerMissileHits(true);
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

test("sustained target tracking improves track quality until lock is interrupted", () => {
  const combat = new CombatSystem();
  const snapshot = playerSnapshot();
  combat.reset(snapshot);
  takeoffAndSpawnFirstWave(combat, snapshot);
  while (combat.getFrame(snapshot).lockProgress < 1) step(combat, snapshot);

  expect(combat.getFrame(snapshot).lockTrackQuality).toBeCloseTo(0);
  step(combat, snapshot, 0, 300);
  expect(combat.getFrame(snapshot).lockProgress).toBe(1);
  expect(combat.getFrame(snapshot).lockTrackQuality).toBeCloseTo(1);
  snapshot[6] = 0;
  snapshot[8] = 1;
  step(combat, snapshot, 0, 120);
  expect(combat.getFrame(snapshot).lockedTargetId).toBeNull();
  snapshot[6] = 1;
  snapshot[8] = 0;
  while (combat.getFrame(snapshot).lockProgress < 1) step(combat, snapshot);
  expect(combat.getFrame(snapshot).lockTrackQuality).toBeCloseTo(0);
});

test("the optional missile assist is captured at launch", () => {
  for (const [assistEnabled, expectedScore] of [[true, 1], [false, 0]] as const) {
    const combat = new CombatSystem(() => 0.1);
    combat.setGuaranteedPlayerMissileHits(assistEnabled);
    const snapshot = playerSnapshot();
    combat.reset(snapshot);
    takeoffAndSpawnFirstWave(combat, snapshot);
    step(combat, snapshot, 0, 132);
    step(combat, snapshot, BTN_MISSILE_FIRE);
    combat.setGuaranteedPlayerMissileHits(!assistEnabled);

    const missile = combat["missiles"][0];
    if (!missile) throw new Error("Expected the locked missile to launch");
    missile.age = 100;
    step(combat, snapshot);
    expect(combat.getFrame(snapshot).score).toBe(expectedScore);
  }
});

test("radar missiles obey the physical turn limit", () => {
  const combat = new CombatSystem(() => 0.99);
  const snapshot = playerSnapshot();
  combat.reset(snapshot);
  takeoffAndSpawnFirstWave(combat, snapshot);
  step(combat, snapshot, 0, 132);
  step(combat, snapshot, BTN_MISSILE_FIRE);
  const missile = combat["missiles"][0];
  const enemy = combat["enemies"][0];
  if (!missile || !enemy) throw new Error("Expected missile and target");
  enemy.x = missile.x + 3_000;
  enemy.y = missile.y;
  enemy.z = missile.z - 3_000;
  enemy.vx = 0;
  enemy.vy = 0;
  enemy.vz = 300;
  missile.vx = 0;
  missile.vy = 0;
  missile.vz = -700;
  combat["updateMissiles"](0.05, snapshot);
  const turn = Math.atan2(missile.vx, -missile.vz);
  expect(turn).toBeGreaterThan(0);
  expect(turn).toBeLessThanOrEqual(40 * 9.81 / Math.hypot(missile.vx, missile.vy, missile.vz) * 0.05 + 1e-10);
});

test("missiles accelerate until six seconds, including across a timestep boundary", () => {
  function run(steps: number[]): number {
    const combat = new CombatSystem();
    const snapshot = playerSnapshot();
    snapshot[1] = 100;
    snapshot[2] = -20_000;
    combat.reset(snapshot);
    combat["missiles"].push({
      id: "missile", team: "enemy", targetId: "player", x: 0, y: 100, z: 0,
      vx: 0, vy: 0, vz: -600, age: 5.9, distanceTravelled: 0,
      decoyed: false, nearMissWarned: false, assisted: false,
    });
    const missile = combat["missiles"][0];
    for (const dt of steps) combat["updateMissiles"](dt, snapshot);
    return Math.hypot(missile.vx, missile.vy, missile.vz);
  }
  const atBurnout = run([0.1]);
  const afterBurnout = run([0.2]);
  expect(atBurnout).toBeGreaterThan(600);
  expect(afterBurnout).toBeLessThan(atBurnout);
  expect(afterBurnout).toBeCloseTo(run([0.1, 0.1]), 8);
});

test("all missile types lose more speed when turning and in denser air", () => {
  function run(type: "sidewinder" | "lrasm" | undefined, altitude: number, turning: boolean): number {
    const combat = new CombatSystem();
    const snapshot = playerSnapshot();
    snapshot[0] = turning ? 10_000 : 0;
    snapshot[1] = altitude;
    snapshot[2] = -20_000;
    combat.reset(snapshot);
    const initialSpeed = type === "lrasm" ? 300 : 800;
    combat["missiles"].push({
      id: "missile", team: "enemy", targetId: "player", type, x: 0, y: altitude, z: 0,
      vx: 0, vy: 0, vz: -initialSpeed, age: 6, distanceTravelled: 0,
      decoyed: false, nearMissWarned: false, assisted: false,
    });
    const missile = combat["missiles"][0];
    for (let i = 0; i < 80; i++) combat["updateMissiles"](0.05, snapshot);
    return Math.hypot(missile.vx, missile.vy, missile.vz);
  }
  for (const type of [undefined, "sidewinder", "lrasm"] as const) {
    const initialSpeed = type === "lrasm" ? 300 : 800;
    const straightLow = run(type, 0, false);
    const turningLow = run(type, 0, true);
    const turningHigh = run(type, 20_000, true);
    expect(straightLow).toBeLessThan(initialSpeed * 0.995);
    expect(turningLow).toBeLessThan(straightLow - 2);
    expect(turningHigh).toBeGreaterThan(turningLow + 2);
  }
});

test("a low-altitude lateral maneuver can leave a coasting missile short", () => {
  function playerHealth(altitude: number, lateralSpeed: number): number {
    const combat = new CombatSystem(() => 0.5);
    const snapshot = playerSnapshot();
    snapshot[1] = altitude;
    snapshot[2] = -8_250;
    snapshot[3] = lateralSpeed;
    combat.reset(snapshot);
    combat["missiles"].push({
      id: "missile", team: "enemy", targetId: "player", x: 0, y: altitude, z: 0,
      vx: 0, vy: 0, vz: -900, age: 6, distanceTravelled: 0,
      decoyed: false, nearMissWarned: false, assisted: false,
    });
    for (let i = 0; i < 1000 && combat["missiles"].length; i++) {
      snapshot[0] += lateralSpeed * 0.01;
      combat["updateMissiles"](0.01, snapshot);
    }
    return combat["playerHealth"];
  }
  expect(playerHealth(0, 0)).toBe(2);
  expect(playerHealth(0, 300)).toBe(3);
  expect(playerHealth(20_000, 300)).toBe(2);
});

test("a non-assisted expired missile does not automatically hit", () => {
  const combat = new CombatSystem(() => 0.5);
  const snapshot = playerSnapshot();
  combat.reset(snapshot);
  takeoffAndSpawnFirstWave(combat, snapshot);
  step(combat, snapshot, 0, 432);
  step(combat, snapshot, BTN_MISSILE_FIRE);
  const missile = combat["missiles"][0];
  if (!missile) throw new Error("Expected missile");
  missile.age = 100;
  step(combat, snapshot);
  expect(combat.getFrame(snapshot).score).toBe(0);
  expect(combat.getFrame(snapshot).missiles.filter(({ team }) => team === "player")).toHaveLength(0);
});

test("enemy targeting quality accumulates and resets when tracking is interrupted", () => {
  const combat = new CombatSystem(() => 0.5);
  const snapshot = playerSnapshot();
  combat.reset(snapshot);
  takeoffAndSpawnFirstWave(combat, snapshot);
  const enemy = combat["enemies"][0];
  if (!enemy) throw new Error("Expected an enemy");
  enemy.x = snapshot[0];
  enemy.y = snapshot[1];
  enemy.z = snapshot[2] - 4_000;
  enemy.heading = Math.PI;
  enemy.fireCooldown = 100;
  step(combat, snapshot, 0, 240);
  expect(enemy.trackingTimeSec).toBeGreaterThan(1.9);
  snapshot[0] += 30_000;
  step(combat, snapshot);
  expect(enemy.trackingTimeSec).toBe(0);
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

test("the first enemy spawns within the randomized 40-degree forward cone", () => {
  const combat = new CombatSystem(() => 1);
  const snapshot = playerSnapshot();
  combat.reset(snapshot);
  takeoffAndSpawnFirstWave(combat, snapshot);

  const enemy = combat.getFrame(snapshot).enemies[0];
  const angleFromNose = Math.atan2(enemy.x - snapshot[0], snapshot[2] - enemy.z);
  expect(angleFromNose).toBeGreaterThan((19 * Math.PI) / 180);
  expect(angleFromNose).toBeLessThan((20.5 * Math.PI) / 180);
});

test("wave three uses the wider forward spread on both sides", () => {
  const rolls = [0, 0.5, 1];
  let index = 0;
  const combat = new CombatSystem(() => rolls[index++]);
  const snapshot = playerSnapshot();
  combat.reset(snapshot);
  combat["spawnWave"](3, snapshot, () => 0);
  const angles = combat.getFrame(snapshot).enemies.map((enemy, i) =>
    Math.atan2(enemy.x - (i - 1) * 1_800, -enemy.z) * 180 / Math.PI
  );
  expect(angles[0]).toBeCloseTo(-20);
  expect(angles[1]).toBeCloseTo(0);
  expect(angles[2]).toBeCloseTo(20);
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

test("flare charges deploy five falling decoys at half-second intervals", () => {
  const combat = new CombatSystem();
  const snapshot = playerSnapshot();
  snapshot[1] = 1000;
  snapshot[3] = 70;
  snapshot[4] = 0;
  snapshot[5] = -200;
  snapshot[6] = Math.SQRT1_2;
  snapshot[8] = Math.SQRT1_2;
  combat.reset(snapshot);
  step(combat, snapshot, BTN_FLARE_DROP);
  const first = combat.getFrame(snapshot);
  expect(first.flares).toBe(5);
  expect(first.flareDropCount).toBe(1);
  expect(first.flareEffects).toHaveLength(1);
  expect(first.flareEffects[0].y).toBeLessThan(snapshot[1]);
  for (let i = 1; i < 5; i++) {
    step(combat, snapshot, BTN_FLARE_DROP, 59);
    expect(combat.getFrame(snapshot).flareEffects).toHaveLength(i);
    snapshot[0] += 100;
    step(combat, snapshot, BTN_FLARE_DROP);
    const frame = combat.getFrame(snapshot);
    expect(frame.flareEffects).toHaveLength(i + 1);
    expect(frame.flareEffects[i].x).toBeGreaterThan(snapshot[0] - 3);
    expect(frame.flareEffects[i].y).toBeLessThan(snapshot[1]);
  }
  const next = combat.getFrame(snapshot);
  expect(next.flares).toBe(5);
  expect(next.flareDropCount).toBe(1);
  expect(next.flareEffects).toHaveLength(5);
  expect(new Set(next.flareEffects.map((flare) => flare.id)).size).toBe(5);
  expect(next.flareEffects[0].y).toBeLessThan(first.flareEffects[0].y);
  step(combat, snapshot, 0, 730);
  expect(combat.getFrame(snapshot).flareEffects).toHaveLength(0);
});

test("flare ejection follows aircraft attitude and inherits aircraft velocity", () => {
  for (const { quaternion, offset, velocity } of [
    { quaternion: [1, 0, 0, 0], offset: [2, -2, 0], velocity: [10, -25, 0] },
    { quaternion: [0, 0, 0, 1], offset: [-2, 2, 0], velocity: [-10, 25, 0] },
    { quaternion: [Math.SQRT1_2, 0, 0, Math.SQRT1_2], offset: [2, 2, 0], velocity: [25, 10, 0] },
    { quaternion: [Math.SQRT1_2, Math.SQRT1_2, 0, 0], offset: [2, 0, -2], velocity: [10, 0, -25] },
  ]) {
    const combat = new CombatSystem();
    const snapshot = playerSnapshot();
    snapshot.set([100, 1000, -200, 70, 150, -250, ...quaternion]);
    combat.reset(snapshot);
    combat["dropFlare"](snapshot);
    const flare = combat["flares"][0];
    expect(flare.x).toBeCloseTo(snapshot[0] + offset[0]);
    expect(flare.y).toBeCloseTo(snapshot[1] + offset[1]);
    expect(flare.z).toBeCloseTo(snapshot[2] + offset[2]);
    expect(flare.vx).toBeCloseTo(snapshot[3] + velocity[0]);
    expect(flare.vy).toBeCloseTo(snapshot[4] + velocity[1]);
    expect(flare.vz).toBeCloseTo(snapshot[5] + velocity[2]);
    const initialVy = flare.vy;
    combat["updateFlares"](0.5);
    expect(flare.vy).toBeLessThan(initialVy);
  }
});

test("each flare in a sequence uses the aircraft attitude at release", () => {
  const combat = new CombatSystem();
  const snapshot = playerSnapshot();
  snapshot[1] = 1000;
  combat.reset(snapshot);
  step(combat, snapshot, BTN_FLARE_DROP);
  expect(combat["flares"][0].vy).toBeLessThan(0);
  snapshot[6] = 0;
  snapshot[9] = 1;
  step(combat, snapshot, BTN_FLARE_DROP, 60);
  const flares = combat["flares"];
  expect(flares).toHaveLength(2);
  expect(flares[1].y).toBeGreaterThan(snapshot[1]);
  expect(flares[1].vy).toBeGreaterThan(0);
});

test("fighter loadouts provide six flare charges and resupply restores them", async () => {
  for (const aircraft of ["f22", "f35c"] as const) {
    const config = getAircraftConfig(aircraft, new URL("http://localhost/"));
    const combat = new CombatSystem();
    const snapshot = playerSnapshot();
    combat.reset(snapshot, true, { missileCount: 0, flareCount: config.flares.count });
    expect(combat.getFrame(snapshot).flares).toBe(6);
    for (let i = 0; i < 6; i++) {
      step(combat, snapshot, BTN_FLARE_DROP);
      const frame = combat.getFrame(snapshot);
      expect(frame.flares).toBe(5 - i);
      expect(frame.flareEffects).toHaveLength(1);
      expect(frame.flareDropCount).toBe(i + 1);
      step(combat, snapshot);
    }
    step(combat, snapshot, BTN_FLARE_DROP);
    const empty = combat.getFrame(snapshot);
    expect(empty.flares).toBe(0);
    expect(empty.flareEffects).toHaveLength(1);
    expect(empty.flareDropCount).toBe(6);
    const deployed = new Set(empty.flareEffects.map((flare) => flare.id));
    for (let i = 0; i < 1_800; i++) {
      step(combat, snapshot);
      for (const flare of combat.getFrame(snapshot).flareEffects) deployed.add(flare.id);
    }
    expect(deployed.size).toBe(30);
    combat.resupply();
    expect(combat.getFrame(snapshot).flares).toBe(6);
  }
});

test("rapid flare charges queue without shortening the interval", () => {
  const combat = new CombatSystem();
  const snapshot = playerSnapshot();
  combat.reset(snapshot);
  step(combat, snapshot, BTN_FLARE_DROP);
  step(combat, snapshot);
  step(combat, snapshot, BTN_FLARE_DROP);
  expect(combat.getFrame(snapshot).flares).toBe(4);
  expect(combat.getFrame(snapshot).flareEffects).toHaveLength(1);
  step(combat, snapshot, 0, 57);
  for (let count = 2; count <= 10; count++) {
    step(combat, snapshot);
    expect(combat.getFrame(snapshot).flareEffects).toHaveLength(count);
    if (count < 10) {
      step(combat, snapshot, 0, 59);
      expect(combat.getFrame(snapshot).flareEffects).toHaveLength(count);
    }
  }
});

test("flight and encounter resets cancel pending flare sequences", () => {
  for (const reset of [
    (combat: CombatSystem, snapshot: Float64Array) => combat.reset(snapshot),
    (combat: CombatSystem, snapshot: Float64Array) => combat.setEnemiesEnabled(false, snapshot),
  ]) {
    const combat = new CombatSystem();
    const snapshot = playerSnapshot();
    combat.reset(snapshot);
    step(combat, snapshot, BTN_FLARE_DROP);
    reset(combat, snapshot);
    step(combat, snapshot, 0, 300);
    expect(combat.getFrame(snapshot).flareEffects).toHaveLength(0);
  }
});

test("all enemy missiles are infrared and flares divert each within range", () => {
  for (const target of ["player", "carrier"] as const) {
    const combat = new CombatSystem(() => 0);
    const snapshot = playerSnapshot();
    snapshot[0] = target === "carrier" ? 30_000 : 0;
    snapshot[1] = 100;
    combat.reset(snapshot);
    if (target === "carrier") combat.setCarrierBattle(true, { x: 0, y: 100, z: 0 });
    const launcher = {
      id: "launcher", x: 0, y: 100, z: target === "carrier" ? -3000 : 3000,
      vx: 0, vy: 0, vz: 0, heading: target === "carrier" ? Math.PI : 0,
      state: "ENGAGE" as const, health: 1, fireCooldown: 0, trackingTimeSec: 5,
    };
    combat["enemies"].push(launcher);
    for (let i = 0; i < 3; i++) {
      combat["fireEnemyMissiles"](snapshot);
      launcher.fireCooldown = 0;
    }
    const missiles = [...combat["missiles"]];
    expect(missiles).toHaveLength(3);
    expect(missiles.every((missile) => missile.type === "sidewinder" && !missile.radar)).toBe(true);
    if (target === "player") expect(combat.getFrame(snapshot).incomingMissileType).toBe("infrared");
    const first = missiles[0];
    combat["flares"].push({
      id: "flare-1", x: first.x, y: first.y, z: first.z + (target === "carrier" ? -2600 : 2600),
      vx: 0, vy: 0, vz: 0, age: 0,
    });
    combat["updateMissiles"](0.01, snapshot);
    expect(missiles.every((missile) => !missile.decoyed)).toBe(true);
    combat["flares"][0].z = first.z + (target === "carrier" ? -10 : 10);
    combat["updateMissiles"](0.01, snapshot);
    expect(missiles.every((missile) => missile.decoyed && missile.targetId === "flare-1")).toBe(true);
    expect(combat.getFrame(snapshot).playerHealth).toBe(3);
    if (target === "carrier") expect(combat.getFrame(snapshot).carrierBattle?.friendly.health).toBe(2);
  }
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

test("five enemy waves progress without a fixed reload break", () => {
  const combat = new CombatSystem(() => 0.8);
  const snapshot = playerSnapshot();
  combat.reset(snapshot);
  takeoffAndSpawnFirstWave(combat, snapshot);
  for (let wave = 1; wave <= 5; wave++) {
    expect(combat.getFrame(snapshot).wave).toBe(wave);
    expect(combat.getFrame(snapshot).enemies).toHaveLength(wave);
    expect(combat.getFrame(snapshot).missionComplete).toBe(false);
    for (const enemy of combat["enemies"]) enemy.health = 0;
    step(combat, snapshot, 0, wave === 5 ? 1 : 970);
  }
  expect(combat.getFrame(snapshot).missionComplete).toBe(true);
});

test("each equipped consumable triggers at 25%, while absent stores are ignored", () => {
  const combat = new CombatSystem();
  const snapshot = playerSnapshot();
  combat.reset(snapshot, true, { missileCount: 6, sidewinderCount: 2, flareCount: 4, gunRounds: 8 });
  expect(combat.hasLowConsumable(0.251)).toBe(false);
  expect(combat.hasLowConsumable(0.25)).toBe(true);
  combat["ammo"] = 1;
  expect(combat.hasLowConsumable(1)).toBe(false);
  combat["sidewinderAmmo"] = 1;
  expect(combat.hasLowConsumable(1)).toBe(true);
  combat.resupply();
  combat["flaresRemaining"] = 1;
  expect(combat.hasLowConsumable(1)).toBe(true);
  combat.resupply();
  combat["gunAmmo"] = 2;
  expect(combat.hasLowConsumable(1)).toBe(true);
  combat.reset(snapshot, false);
  expect(combat.hasLowConsumable(1)).toBe(false);
});

test("low supplies hold the next wave without removing active enemies, until each reload", () => {
  const combat = new CombatSystem(() => 0.5);
  const snapshot = playerSnapshot();
  combat.reset(snapshot, true, { missileCount: 4, flareCount: 4 });
  takeoffAndSpawnFirstWave(combat, snapshot);
  for (let i = 0; i < 3; i++) {
    step(combat, snapshot, BTN_FLARE_DROP);
    step(combat, snapshot);
  }
  expect(combat.getFrame(snapshot).flares).toBe(1);
  expect(combat.getFrame(snapshot).enemies).toHaveLength(1);
  for (const enemy of combat["enemies"]) enemy.health = 0;
  step(combat, snapshot, 0, 1_200);
  expect(combat.getFrame(snapshot).wave).toBe(1);
  expect(combat.resupply()).toBe(true);
  step(combat, snapshot, 0, 479);
  expect(combat.getFrame(snapshot).wave).toBe(1);
  step(combat, snapshot, 0, 2);
  expect(combat.getFrame(snapshot).wave).toBe(2);

  combat["ammo"] = 1;
  step(combat, snapshot);
  expect(combat.resupply()).toBe(true);
  expect(combat.getFrame(snapshot).enemies).toHaveLength(2);
  for (const enemy of combat["enemies"]) enemy.health = 0;
  step(combat, snapshot, 0, 481);
  expect(combat.getFrame(snapshot).wave).toBe(3);
});

test("low fuel holds an already counting wave and crazy mode bypasses the hold", () => {
  const combat = new CombatSystem(() => 0.5);
  const snapshot = playerSnapshot();
  combat.reset(snapshot, false);
  takeoffAndSpawnFirstWave(combat, snapshot);
  for (const enemy of combat["enemies"]) enemy.health = 0;
  step(combat, snapshot, 0, 500);
  for (let i = 0; i < 1_200; i++) combat.step(1 / 120, snapshot, 0, () => 0, 0.25);
  expect(combat.getFrame(snapshot).wave).toBe(1);
  expect(combat.resupply()).toBe(true);
  step(combat, snapshot, 0, 481);
  expect(combat.getFrame(snapshot).wave).toBe(2);
  combat.setCrazyMode(true, snapshot);
  for (let i = 0; i < 730; i++) combat.step(1 / 120, snapshot, 0, () => 0, 0.25);
  expect(combat.getFrame(snapshot).wave).toBe(1);
});

test("low fuel can hold the first wave until resupply", () => {
  const combat = new CombatSystem(() => 0.5);
  const snapshot = playerSnapshot();
  snapshot[1] = 100;
  snapshot[10] = 250;
  combat.reset(snapshot, false);
  for (let i = 0; i < 1_200; i++) combat.step(1 / 120, snapshot, 0, () => 0, 0.25);
  expect(combat.getFrame(snapshot).wave).toBe(0);
  expect(combat.resupply()).toBe(true);
  step(combat, snapshot, 0, 481);
  expect(combat.getFrame(snapshot).wave).toBe(1);
});

test("waves four and five spawn aircraft at randomized angles around the full circle", () => {
  const snapshot = playerSnapshot();
  for (const wave of [4, 5]) {
    const randomValues = [0, 0.25, 0.5, 0.75, 0];
    let randomIndex = 0;
    const combat = new CombatSystem(() => randomValues[randomIndex++]);
    combat.reset(snapshot);
    combat["spawnWave"](wave, snapshot, () => 0);
    const enemies = combat.getFrame(snapshot).enemies;
    expect(enemies).toHaveLength(wave);
    const offsets = enemies.map((_, i) => (i - (wave - 1) / 2) * 1_800);
    expect(enemies.map(({ x, z }, i) => [Math.round(x - offsets[i]), Math.round(z) || 0])).toEqual([
      [0, -12_000],
      [12_000, 0],
      [0, 12_000],
      [-12_000, 0],
      ...(wave === 5 ? [[0, -12_000]] : []),
    ]);
  }
});
