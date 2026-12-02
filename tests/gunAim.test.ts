import { expect, test } from "bun:test";
import * as THREE from "three";
import { gunAimWorldPoint, projectGunAim } from "../src/renderer";

test("the gun-aligned chase camera centers the bore through turns and camera offsets", () => {
  const camera = new THREE.PerspectiveCamera(65, 16 / 9, 0.5, 200_000);
  const position = new THREE.Vector3(500, 3000, -700);
  const aimPoint = new THREE.Vector3();
  for (const [rotation, offset] of [
    [new THREE.Euler(0, 0, 0), new THREE.Vector3(0, 10, 30)],
    [new THREE.Euler(0.3, 0.6, -0.5), new THREE.Vector3(80, 30, 60)],
  ] as const) {
    const orientation = new THREE.Quaternion().setFromEuler(rotation);
    camera.position.copy(position).add(offset);
    camera.lookAt(gunAimWorldPoint(position, orientation, aimPoint));
    camera.updateMatrixWorld();
    const aim = projectGunAim(camera, position, orientation);
    expect(aim).not.toBeNull();
    expect(aim!.x).toBeCloseTo(0, 10);
    expect(aim!.y).toBeCloseTo(0, 10);
  }
});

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
