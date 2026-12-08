import { getAircraftConfig } from "../src/aircraftConfig";
import { expect, test } from "bun:test";
import * as THREE from "three";
import { CrashDetector, type CollisionWorld } from "../src/crash";
import { Explosion } from "../src/explosion";
import { FlightSim } from "../src/sim";

function snapshot(x: number, y: number, z = 0): Float64Array {
  const result = new Float64Array(18);
  result[0] = x;
  result[1] = y;
  result[2] = z;
  result[6] = 1;
  return result;
}

test("ground start and gentle landing are safe; hard touchdowns crash", () => {
  const world: CollisionWorld = {
    groundHeight: () => 0,
    hitsBuilding: () => false,
    isWater: () => false,
  };
  const detector = new CrashDetector();
  const ground = snapshot(0, 2);
  detector.reset(ground);
  expect(detector.check(ground, snapshot(10, 2), world, 5, 0)).toBe("none");
  expect(detector.check(ground, snapshot(10, 5), world, 5, 1)).toBe("none");
  expect(detector.check(snapshot(10, 5), ground, world, 5, -5)).toBe("landed");
  expect(detector.check(ground, ground, world, 5, 0)).toBe("none");
  detector.reset(snapshot(0, 100));
  expect(detector.check(snapshot(0, 100), ground, world, 5, -5.01)).toBe("crash");
  expect(detector.reason).toBe("DESCENT 5.01 M/S (MAX 5)");
  detector.reset(ground);
  expect(detector.check(ground, ground, world, 5, 0)).toBe("none");
  detector.reset(snapshot(0, 100));
  expect(detector.check(snapshot(0, 100), ground, world, 5, -3)).toBe("landed");
});

test("carrier deck edge impacts from below crash instead of becoming landings", () => {
  const detector = new CrashDetector();
  const world: CollisionWorld = {
    groundHeight: (x) => x >= 0 && x <= 100 ? 20 : 0,
    isOnCarrierDeck: (x) => x >= 0 && x <= 100,
    hitsBuilding: () => false,
    isWater: (x) => x < 0 || x > 100,
  };
  const check = (start: Float64Array, end: Float64Array, speed: number) => {
    detector.reset(start);
    return detector.check(start, end, world, 5, speed);
  };
  expect(check(snapshot(-1, 19), snapshot(1, 19), -1)).toBe("crash");
  expect(detector.reason).toBe("STRUCK CARRIER BELOW DECK");
  expect(check(snapshot(1, 19), snapshot(2, 22), -1)).toBe("crash");
  expect(detector.reason).toBe("STRUCK CARRIER BELOW DECK");
  expect(check(snapshot(-1, 23), snapshot(1, 21), -1)).toBe("landed");
  expect(check(snapshot(-1, 22), snapshot(1, 22), -1)).toBe("landed");
  expect(check(snapshot(1, 24), snapshot(1, 22), -3)).toBe("landed");
});

test("water and excessive pitch or bank cause crashes; rising terrain can be landed on", () => {
  const detector = new CrashDetector();
  const world: CollisionWorld = {
    groundHeight: (x) => x >= 50 ? 50 : 0,
    hitsBuilding: () => false,
    isWater: (x) => x >= 30 && x < 50,
  };
  detector.reset(snapshot(0, 2));
  expect(detector.check(snapshot(0, 2), snapshot(40, 2), world, 5, 0)).toBe("crash");
  detector.reset(snapshot(0, 40));
  expect(detector.check(snapshot(50, 80), snapshot(100, 40), world, 5, -2)).toBe("landed");
  for (const [axis, degrees] of [["x", 21], ["z", 16]] as const) {
    const touchdown = snapshot(0, 2);
    const q = new THREE.Quaternion().setFromAxisAngle(
      axis === "x" ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1),
      THREE.MathUtils.degToRad(degrees)
    );
    touchdown.set([q.w, q.x, q.y, q.z], 6);
    detector.reset(snapshot(0, 5));
    expect(detector.check(snapshot(0, 5), touchdown, world, 5, -2)).toBe("crash");
    expect(detector.reason).toContain(axis === "x" ? "PITCH 21.00°" : "BANK 16.00°");
  }
});

test("plain quaternion touchdown checks match YXZ pitch and bank at arbitrary attitudes", () => {
  const detector = new CrashDetector();
  const world: CollisionWorld = {
    groundHeight: () => 0, hitsBuilding: () => false, isWater: () => false,
  };
  let seed = 41;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  for (let i = 0; i < 500; i++) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(
      (random() - 0.5) * Math.PI, (random() - 0.5) * 2 * Math.PI,
      (random() - 0.5) * 2 * Math.PI, "YXZ"
    ));
    const angles = new THREE.Euler().setFromQuaternion(q, "YXZ");
    const touchdown = snapshot(0, 2);
    touchdown.set([q.w, q.x, q.y, q.z], 6);
    detector.reset(snapshot(0, 5));
    const expected = Math.abs(angles.x) > 20 * Math.PI / 180 ||
      Math.abs(angles.z) > 15 * Math.PI / 180 ? "crash" : "landed";
    expect(detector.check(snapshot(0, 5), touchdown, world, 5, -2)).toBe(expected);
  }
});

test("negative terrain does not get clamped to sea level", async () => {
  const config = getAircraftConfig("f22", new URL("http://localhost/"));
  const sim = new FlightSim(config.physics, "ground");
  sim["s0"][1] = -9;
  sim["s0"][4] = -30;
  sim.step(1 / 120, 0, { pitch: 0, roll: 0, yaw: 0 }, -10);
  expect(sim.snapshot[1]).toBe(-8);
});

test("touchdown uses velocity before the simulator clamps ground contact", async () => {
  const config = getAircraftConfig("f22", new URL("http://localhost/"));
  const sim = new FlightSim(config.physics, "ground");
  const world: CollisionWorld = {
    groundHeight: () => 0,
    hitsBuilding: () => false,
    isWater: () => false,
  };
  sim["s0"][1] = 2.1;
  sim["s0"][4] = -10;
  sim["writeSnapshot"]();
  const previous = sim.snapshot.slice();
  const detector = new CrashDetector();
  detector.reset(previous);
  sim.step(0.05, 0, { pitch: 0, roll: 0, yaw: 0 });
  expect(sim.snapshot[4]).toBe(0);
  expect(detector.check(previous, sim.snapshot, world, 5, sim.verticalSpeedBeforeContact)).toBe("crash");
});

test("explosion expands, fades, and resets for subsequent crashes", () => {
  const explosion = new Explosion();
  const light = explosion.group.children.find((child): child is THREE.PointLight => child instanceof THREE.PointLight);
  expect(light?.visible).toBe(true);
  explosion.start(10, 20, 30, 20);
  expect(explosion.group.visible).toBe(true);
  expect(explosion.group.position.toArray()).toEqual([10, 20, 30]);
  const particles = explosion.group.children[0] as THREE.Mesh;
  const sizes = particles.geometry.getAttribute("particleSize");
  const opacity = particles.geometry.getAttribute("particleOpacity");
  const initialSize = sizes.getX(33);
  explosion.update(0.5);
  expect(sizes.getX(33)).toBeGreaterThan(initialSize);
  expect(opacity.getX(0)).toBeGreaterThan(0);
  expect(opacity.getX(32)).toBe(0);
  explosion.update(5);
  expect(explosion.group.visible).toBe(false);
  explosion.start(0, 0, 0, 40);
  expect(explosion.group.visible).toBe(true);
  explosion.reset();
  expect(explosion.group.visible).toBe(false);
});

test("explosions reuse their particle material and trail in the aircraft's direction", () => {
  const first = new Explosion();
  const second = new Explosion();
  const firstParticles = first.group.children[0] as THREE.Mesh;
  const secondParticles = second.group.children[0] as THREE.Mesh;
  expect(firstParticles.material).toBe(secondParticles.material);
  first.start(0, 0, 0, 20, 200, 0, 0);
  second.start(0, 0, 0, 20);
  first.update(1);
  second.update(1);
  const moving = firstParticles.geometry.getAttribute("particlePosition");
  const stationary = secondParticles.geometry.getAttribute("particlePosition");
  expect(moving.getX(16) - stationary.getX(16)).toBeCloseTo(35);
  first.start(0, 0, 0, 20);
  first.update(1);
  expect(moving.getX(16)).toBeCloseTo(stationary.getX(16));
});

test("explosion styles switch immediately without restarting an active effect", () => {
  const explosion = new Explosion(false);
  const particles = explosion.group.children[0] as THREE.Mesh;
  explosion.start(0, 0, 0, 20);
  explosion.update(0.5);
  expect(particles.visible).toBe(true);
  explosion.setStyle("arcade");
  const arcade = explosion.group.children.find((child) => child instanceof THREE.Group) as THREE.Group;
  expect(particles.visible).toBe(false);
  expect(arcade.visible).toBe(true);
  expect(arcade.children).toHaveLength(34);
  const core = arcade.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  expect(core.material.opacity).toBeCloseTo(0.375);
  explosion.update(0.2);
  explosion.setStyle("realistic");
  expect(arcade.visible).toBe(false);
  expect(particles.visible).toBe(true);
  explosion.setStyle("arcade");
  expect(core.material.opacity).toBeCloseTo(0.125);
  explosion.update(4.3);
  expect(explosion.group.visible).toBe(false);
  explosion.start(0, 0, 0, 20);
  expect(arcade.visible).toBe(true);
});
