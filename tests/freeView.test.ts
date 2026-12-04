import { expect, test } from "bun:test";
import * as THREE from "three";
import { setFreeViewOrbit } from "../src/renderer";

test("free view circles continuously through both poles in rear and front views", () => {
  const height = 5.5;
  const distance = 18;
  const initialElevation = Math.atan2(height, distance);
  const orientation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, 0.6, -0.5));
  const camera = new THREE.PerspectiveCamera();
  const offset = new THREE.Vector3();
  const lookTarget = new THREE.Vector3(0, 1, 0).applyQuaternion(orientation);

  for (const side of [1, -1]) {
    const pose = (pitch: number) => {
      setFreeViewOrbit(offset, camera.up, height, distance, side, 0.4, pitch);
      camera.position.copy(offset).applyQuaternion(orientation);
      camera.up.applyQuaternion(orientation);
      camera.lookAt(lookTarget);
      return { position: camera.position.clone(), rotation: camera.quaternion.clone() };
    };

    for (const elevation of [Math.PI / 2, -Math.PI / 2]) {
      const pitch = elevation - initialElevation;
      const before = pose(pitch - 0.0001);
      const after = pose(pitch + 0.0001);
      expect(before.position.distanceTo(after.position)).toBeLessThan(0.01);
      expect(before.rotation.angleTo(after.rotation)).toBeLessThan(0.01);
    }

    const start = pose(0);
    const halfway = pose(Math.PI);
    const fullTurn = pose(2 * Math.PI);
    expect(start.position.distanceTo(halfway.position)).toBeCloseTo(2 * Math.hypot(height, distance));
    expect(start.position.distanceTo(fullTurn.position)).toBeLessThan(1e-10);
    expect(start.rotation.angleTo(fullTurn.rotation)).toBeLessThan(1e-7);
  }
});
