import { expect, test } from "bun:test";
import * as THREE from "three";
import { updateChaseCamera } from "../src/renderer";

const position = new THREE.Vector3(100, 1000, -200);
const orientation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, -0.8, 1.2));

function update(
  camera: THREE.Camera,
  rotation: THREE.Quaternion,
  side: number,
  follow: boolean,
  freeView?: { active: boolean; yaw: number; pitch: number }
) {
  updateChaseCamera(
    camera, position, rotation, new THREE.Vector3(0, 5.5, 18 * side),
    new THREE.Vector3(0, 1, -25 * side), new THREE.Quaternion(), new THREE.Quaternion(),
    side, follow, 0.25, freeView
  );
}

test("orientation-following camera stays fixed relative to the aircraft through turns and rolls", () => {
  for (const side of [1, -1]) {
    for (const freeView of [undefined, { active: true, yaw: 0.7, pitch: -0.4 }]) {
      const straight = new THREE.PerspectiveCamera();
      const banked = new THREE.PerspectiveCamera();
      update(straight, new THREE.Quaternion(), side, true, freeView);
      update(banked, orientation, side, true, freeView);
      const inverse = orientation.clone().invert();
      expect(banked.position.clone().sub(position).applyQuaternion(inverse)
        .distanceTo(straight.position.clone().sub(position))).toBeLessThan(1e-10);
      expect(inverse.multiply(banked.quaternion).angleTo(straight.quaternion)).toBeLessThan(1e-7);
    }
  }
});

test("legacy mode restores world-up and damped position after following orientation", () => {
  const camera = new THREE.PerspectiveCamera();
  update(camera, orientation, 1, true);
  const previous = camera.position.clone();
  const desired = new THREE.Vector3(0, 5.5, -18).applyQuaternion(orientation).add(position);
  update(camera, orientation, -1, false);
  expect(camera.up.distanceTo(new THREE.Vector3(0, 1, 0))).toBeLessThan(1e-10);
  expect(camera.position.distanceTo(previous.lerp(desired, 0.25))).toBeLessThan(1e-10);
  update(camera, orientation, -1, true);
  expect(camera.position.distanceTo(desired)).toBeLessThan(1e-10);
  expect(camera.up.distanceTo(new THREE.Vector3(0, 1, 0).applyQuaternion(orientation))).toBeLessThan(1e-10);
});

test("orientation-following camera remains above the ground", () => {
  const camera = new THREE.PerspectiveCamera();
  updateChaseCamera(
    camera, new THREE.Vector3(0, 2, 0), new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 0, 1), Math.PI
    ), new THREE.Vector3(0, 5.5, 18), new THREE.Vector3(0, 1, -25),
    new THREE.Quaternion(), new THREE.Quaternion(), 1, true, 0.25
  );
  expect(camera.position.y).toBe(1.5);
});
