import { expect, test } from "bun:test";
import * as THREE from "three";
import { applyFreeViewOrbit } from "../src/renderer";

function orbitPose(
  side: number,
  orientation: THREE.Quaternion,
  lookTarget: THREE.Vector3,
  yaw: number,
  pitch: number
) {
  const offset = new THREE.Vector3(0, 5.5, 18 * side);
  const target = lookTarget.clone();
  const up = new THREE.Vector3(0, 1, 0);
  applyFreeViewOrbit(
    offset, target, up, orientation, new THREE.Quaternion(), new THREE.Quaternion(),
    side, yaw, pitch
  );
  const camera = new THREE.PerspectiveCamera();
  camera.position.copy(offset).applyQuaternion(orientation);
  camera.up.copy(up);
  camera.lookAt(target.applyQuaternion(orientation));
  return { offset, target, up, rotation: camera.quaternion.clone() };
}

test("entering free view preserves the chase view, including banked and inverted attitudes", () => {
  for (const rotation of [
    new THREE.Euler(0, 0, 0),
    new THREE.Euler(0.5, -0.8, 1.2),
    new THREE.Euler(-0.2, 0.6, Math.PI),
  ]) {
    const orientation = new THREE.Quaternion().setFromEuler(rotation);
    for (const side of [1, -1]) {
      for (const localTarget of [new THREE.Vector3(0, 1, -25 * side), new THREE.Vector3(0, 0, -10_000)]) {
        const camera = new THREE.PerspectiveCamera();
        camera.position.set(0, 5.5, 18 * side).applyQuaternion(orientation);
        camera.lookAt(localTarget.clone().applyQuaternion(orientation));
        const pose = orbitPose(side, orientation, localTarget, 0, 0);
        expect(pose.offset.distanceTo(new THREE.Vector3(0, 5.5, 18 * side))).toBeLessThan(1e-10);
        expect(pose.target.distanceTo(localTarget.clone().applyQuaternion(orientation))).toBeLessThan(1e-10);
        expect(pose.up.distanceTo(new THREE.Vector3(0, 1, 0))).toBeLessThan(1e-10);
        expect(pose.rotation.angleTo(camera.quaternion)).toBeLessThan(1e-7);
        expect(orbitPose(side, orientation, localTarget, 0.0001, -0.0001)
          .rotation.angleTo(camera.quaternion)).toBeLessThan(0.001);
      }
    }
  }
});

test("free view circles continuously through both poles and a full turn", () => {
  const orientation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, 0.6, -0.5));
  for (const side of [1, -1]) {
    const target = new THREE.Vector3(0, 1, -25 * side);
    const initialElevation = Math.atan2(5.5, 18);
    for (const elevation of [Math.PI / 2, -Math.PI / 2]) {
      const pitch = elevation - initialElevation;
      const before = orbitPose(side, orientation, target, 0.4, pitch - 0.0001);
      const after = orbitPose(side, orientation, target, 0.4, pitch + 0.0001);
      expect(before.offset.distanceTo(after.offset)).toBeLessThan(0.01);
      expect(before.rotation.angleTo(after.rotation)).toBeLessThan(0.01);
    }
    const start = orbitPose(side, orientation, target, 0, 0);
    const halfway = orbitPose(side, orientation, target, 0, Math.PI);
    const fullTurn = orbitPose(side, orientation, target, 0, 2 * Math.PI);
    expect(start.offset.distanceTo(halfway.offset)).toBeCloseTo(2 * Math.hypot(5.5, 18));
    expect(start.offset.distanceTo(fullTurn.offset)).toBeLessThan(1e-10);
    expect(start.rotation.angleTo(fullTurn.rotation)).toBeLessThan(1e-7);
  }
});

test("free-view yaw turns the view in the mouse direction", () => {
  const orientation = new THREE.Quaternion();
  for (const side of [1, -1]) {
    const target = new THREE.Vector3(0, 1, -25 * side);
    const initial = orbitPose(side, orientation, target, 0, 0);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(initial.rotation);
    const leftView = new THREE.Vector3(0, 0, -1).applyQuaternion(
      orbitPose(side, orientation, target, 0.4, 0).rotation
    );
    const rightView = new THREE.Vector3(0, 0, -1).applyQuaternion(
      orbitPose(side, orientation, target, -0.4, 0).rotation
    );
    expect(leftView.dot(right)).toBeLessThan(0);
    expect(rightView.dot(right)).toBeGreaterThan(0);
  }
});
