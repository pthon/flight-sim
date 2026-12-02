import { expect, test } from "bun:test";
import * as THREE from "three";
import { projectGunAim } from "../src/renderer";

test("gun reticle projects the aircraft forward direction through the chase camera", () => {
  const camera = new THREE.PerspectiveCamera(65, 16 / 9, 0.5, 200_000);
  camera.position.set(0, 10, 30);
  camera.lookAt(0, 0, -25);
  camera.updateMatrixWorld();
  const aim = projectGunAim(camera, new THREE.Vector3(), new THREE.Quaternion());
  expect(aim).not.toBeNull();
  expect(aim!.x).toBeCloseTo(0);
  expect(aim!.y).toBeGreaterThan(0);

  camera.position.set(0, 10, -30);
  camera.lookAt(0, 0, 25);
  camera.updateMatrixWorld();
  expect(projectGunAim(camera, new THREE.Vector3(), new THREE.Quaternion())).toBeNull();
});
