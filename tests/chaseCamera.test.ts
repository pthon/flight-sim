import { expect, test } from "bun:test";
import * as THREE from "three";
import { FlightPathOrientation, projectGunAim, updateChaseCamera, type CameraMode } from "../src/renderer";

const position = new THREE.Vector3(100, 1000, -200);
const orientation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, -0.8, 1.2));

function update(
  camera: THREE.Camera,
  rotation: THREE.Quaternion,
  side: number,
  mode: CameraMode,
  freeView?: { active: boolean; yaw: number; pitch: number }
) {
  updateChaseCamera(
    camera, position, rotation, new THREE.Vector3(0, 5.5, 18 * side),
    new THREE.Vector3(0, 1, -25 * side), new THREE.Quaternion(), new THREE.Quaternion(),
    side, mode, 0.25, freeView
  );
}

test("orientation-following camera stays fixed relative to the aircraft through turns and rolls", () => {
  for (const side of [1, -1]) {
    for (const freeView of [undefined, { active: true, yaw: 0.7, pitch: -0.4 }]) {
      const straight = new THREE.PerspectiveCamera();
      const banked = new THREE.PerspectiveCamera();
      update(straight, new THREE.Quaternion(), side, "aircraft", freeView);
      update(banked, orientation, side, "aircraft", freeView);
      const inverse = orientation.clone().invert();
      expect(banked.position.clone().sub(position).applyQuaternion(inverse)
        .distanceTo(straight.position.clone().sub(position))).toBeLessThan(1e-10);
      expect(inverse.multiply(banked.quaternion).angleTo(straight.quaternion)).toBeLessThan(1e-7);
    }
  }
});

test("legacy mode restores world-up and damped position after following orientation", () => {
  const camera = new THREE.PerspectiveCamera();
  update(camera, orientation, 1, "aircraft");
  const previous = camera.position.clone();
  const desired = new THREE.Vector3(0, 5.5, -18).applyQuaternion(orientation).add(position);
  update(camera, orientation, -1, "horizon");
  expect(camera.up.distanceTo(new THREE.Vector3(0, 1, 0))).toBeLessThan(1e-10);
  expect(camera.position.distanceTo(previous.lerp(desired, 0.25))).toBeLessThan(1e-10);
  update(camera, orientation, -1, "aircraft");
  expect(camera.position.distanceTo(desired)).toBeLessThan(1e-10);
  expect(camera.up.distanceTo(new THREE.Vector3(0, 1, 0).applyQuaternion(orientation))).toBeLessThan(1e-10);
});

test("orientation-following camera remains above the ground", () => {
  const camera = new THREE.PerspectiveCamera();
  updateChaseCamera(
    camera, new THREE.Vector3(0, 2, 0), new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 0, 1), Math.PI
    ), new THREE.Vector3(0, 5.5, 18), new THREE.Vector3(0, 1, -25),
    new THREE.Quaternion(), new THREE.Quaternion(), 1, "aircraft", 0.25
  );
  expect(camera.position.y).toBe(1.5);
});

test("flight path follows velocity smoothly rather than aircraft attitude", () => {
  const path = new FlightPathOrientation();
  const initial = new THREE.Quaternion();
  const velocity = new THREE.Vector3(100, 0, 0);
  path.reset(initial);
  const first = path.update(velocity, orientation, 0.1).clone();
  const target = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2);
  expect(first.angleTo(initial)).toBeGreaterThan(0);
  expect(first.angleTo(target)).toBeGreaterThan(0.1);
  for (let i = 0; i < 100; i++) path.update(velocity, orientation, 0.05);
  const aligned = path.update(velocity, orientation, 0);
  expect(new THREE.Vector3(0, 0, -1).applyQuaternion(aligned).distanceTo(velocity.normalize())).toBeLessThan(1e-5);
  expect(aligned.angleTo(orientation)).toBeGreaterThan(0.1);

  for (const side of [1, -1]) {
    const camera = new THREE.PerspectiveCamera();
    update(camera, aligned, side, "flight-path", { active: true, yaw: 0.2, pitch: 0.1 });
    expect(camera.position.distanceTo(position)).toBeCloseTo(Math.hypot(5.5, 18));
    expect(Number.isFinite(camera.quaternion.w)).toBe(true);
  }
});

test("flight path damping is frame-rate independent and falls back to attitude at low speed", () => {
  const a = new FlightPathOrientation();
  const b = new FlightPathOrientation();
  const velocity = new THREE.Vector3(20, 10, -50);
  a.reset(new THREE.Quaternion());
  b.reset(new THREE.Quaternion());
  const once = a.update(velocity, orientation, 1).clone();
  for (let i = 0; i < 10; i++) b.update(velocity, orientation, 0.1);
  expect(once.angleTo(b.update(velocity, orientation, 0))).toBeLessThan(1e-6);
  for (let i = 0; i < 100; i++) a.update(new THREE.Vector3(), orientation, 0.05);
  expect(a.update(new THREE.Vector3(), orientation, 0).angleTo(orientation)).toBeLessThan(1e-5);
});

test("flight path view keeps aircraft turns and gun direction visible relative to travel", () => {
  const camera = new THREE.PerspectiveCamera(65, 16 / 9, 0.5, 200_000);
  const path = new FlightPathOrientation();
  path.reset(new THREE.Quaternion());
  const flightDirection = path.update(new THREE.Vector3(0, 0, -100), orientation, 1);
  update(camera, flightDirection, 1, "flight-path");
  camera.updateMatrixWorld();
  const turnedAircraft = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.2);
  const aim = projectGunAim(camera, position, turnedAircraft);
  expect(aim).not.toBeNull();
  expect(Math.abs(aim!.x)).toBeGreaterThan(0.1);
  expect(camera.up.distanceTo(new THREE.Vector3(0, 1, 0))).toBeLessThan(1e-10);
});

test("aircraft-roll flight path follows bank without changing the delayed direction", () => {
  const path = new FlightPathOrientation();
  path.reset(new THREE.Quaternion());
  const velocity = new THREE.Vector3(100, 0, 0);
  const banked = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.3, Math.PI * 0.75));
  const level = path.update(velocity, banked, 0.1).clone();
  const rolling = path.update(velocity, banked, 0, true).clone();
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(level);
  expect(new THREE.Vector3(0, 0, -1).applyQuaternion(rolling).distanceTo(forward)).toBeLessThan(1e-10);
  expect(forward.distanceTo(velocity.clone().normalize())).toBeGreaterThan(0.1);
  const expectedUp = new THREE.Vector3(0, 1, 0).applyQuaternion(banked).projectOnPlane(forward).normalize();
  expect(new THREE.Vector3(0, 1, 0).applyQuaternion(rolling).distanceTo(expectedUp)).toBeLessThan(1e-10);
  expect(level.angleTo(rolling)).toBeGreaterThan(1);

  for (const side of [1, -1]) {
    const camera = new THREE.PerspectiveCamera();
    update(camera, rolling, side, "flight-path-aircraft");
    expect(camera.up.distanceTo(expectedUp)).toBeLessThan(1e-10);
    update(camera, rolling, side, "flight-path-aircraft", { active: true, yaw: 0.3, pitch: -0.2 });
    expect(camera.position.distanceTo(position)).toBeCloseTo(Math.hypot(5.5, 18));
    expect(Number.isFinite(camera.quaternion.w)).toBe(true);
  }
  expect(path.update(velocity, banked, 0).angleTo(level)).toBeLessThan(1e-7);
});
