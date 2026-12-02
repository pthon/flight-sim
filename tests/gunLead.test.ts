import { expect, test } from "bun:test";
import * as THREE from "three";
import {
  CombatSystem, GUN_MUZZLE_OFFSET_M, GUN_MUZZLE_SPEED_MPS, integrateGunProjectile,
} from "../src/combat";
import type { CombatContact } from "../src/combat";
import { calculateGunLead } from "../src/gunLead";
import { projectGunLead } from "../src/renderer";

const target: CombatContact = {
  id: "target", x: 0, y: 2000, z: -1000, vx: 0, vy: 0, vz: 0,
  heading: 0, state: "ENGAGE", health: 1,
};

function snapshot(vx = 0, vy = 0, vz = 0): Float64Array {
  const result = new Float64Array(18);
  result[1] = 2000;
  result[3] = vx;
  result[4] = vy;
  result[5] = vz;
  return result;
}

function expectIntercept(player: Float64Array, enemy: CombatContact): void {
  const lead = calculateGunLead(player, enemy);
  expect(lead).not.toBeNull();
  if (!lead) throw new Error("Expected an intercept");
  const projectile = {
    x: player[0] + lead.x * GUN_MUZZLE_OFFSET_M,
    y: player[1] + lead.y * GUN_MUZZLE_OFFSET_M,
    z: player[2] + lead.z * GUN_MUZZLE_OFFSET_M,
    vx: player[3] + lead.x * GUN_MUZZLE_SPEED_MPS,
    vy: player[4] + lead.y * GUN_MUZZLE_SPEED_MPS,
    vz: player[5] + lead.z * GUN_MUZZLE_SPEED_MPS,
    age: 0,
  };
  while (projectile.age < lead.time - 1e-10) {
    integrateGunProjectile(projectile, Math.min(1 / 120, lead.time - projectile.age));
  }
  expect(Math.hypot(
    projectile.x - enemy.x - enemy.vx * lead.time,
    projectile.y - enemy.y - enemy.vy * lead.time,
    projectile.z - enemy.z - enemy.vz * lead.time
  )).toBeLessThan(1);
}

test("gun lead compensates for drag, gravity, and target and aircraft velocity", () => {
  const stationary = calculateGunLead(snapshot(), target);
  expect(stationary).not.toBeNull();
  expect(stationary!.y).toBeGreaterThan(0);
  expect(stationary!.time).toBeGreaterThan(1000 / GUN_MUZZLE_SPEED_MPS);
  expectIntercept(snapshot(), target);

  const moving = { ...target, vx: 250, vy: 20, vz: -100 };
  expect(calculateGunLead(snapshot(), moving)!.x).toBeGreaterThan(0);
  expectIntercept(snapshot(), moving);
  const player = snapshot(200, 15, -220);
  expectIntercept(player, moving);
  expect(calculateGunLead(player, moving)!.x).toBeLessThan(calculateGunLead(snapshot(), moving)!.x);
  expectIntercept(snapshot(0, 0, -200), { ...target, z: -3000, vx: 100, vz: 300 });
});

test("gun lead rejects unreachable and degenerate intercepts", () => {
  expect(calculateGunLead(snapshot(), { ...target, z: -20_000 })).toBeNull();
  expect(calculateGunLead(snapshot(), { ...target, vz: -1500 })).toBeNull();
  expect(calculateGunLead(snapshot(), { ...target, z: 0 })).toBeNull();
});

test("gun lead projects only a locked, reachable, on-screen target with a gun", () => {
  const player = snapshot();
  const camera = new THREE.PerspectiveCamera(65, 16 / 9, 0.5, 200_000);
  const aircraftPosition = new THREE.Vector3(0, 2000, 0);
  camera.position.copy(aircraftPosition).add(new THREE.Vector3(0, 10, 30));
  camera.lookAt(aircraftPosition.clone().add(new THREE.Vector3(0, 0, -10_000)));
  camera.updateMatrixWorld();
  const combat = {
    ...new CombatSystem().getFrame(player),
    enemies: [target], gunCapacity: 181, lockedTargetId: target.id, lockProgress: 1,
  };
  const point = projectGunLead(camera, aircraftPosition, player, combat);
  expect(point).not.toBeNull();
  expect(point!.y).toBeGreaterThan(0);
  expect(projectGunLead(camera, aircraftPosition, player, { ...combat, gunCapacity: 0 })).toBeNull();
  expect(projectGunLead(camera, aircraftPosition, player, { ...combat, lockProgress: 0.9 })).toBeNull();
  expect(projectGunLead(camera, aircraftPosition, player, { ...combat, lockedTargetId: null })).toBeNull();
  expect(projectGunLead(camera, aircraftPosition, player, { ...combat, enemies: [] })).toBeNull();
  expect(projectGunLead(camera, aircraftPosition, player, {
    ...combat, enemies: [{ ...target, z: -20_000 }],
  })).toBeNull();
  camera.lookAt(aircraftPosition.clone().add(new THREE.Vector3(0, 0, 1000)));
  camera.updateMatrixWorld();
  expect(projectGunLead(camera, aircraftPosition, player, combat)).toBeNull();
});
