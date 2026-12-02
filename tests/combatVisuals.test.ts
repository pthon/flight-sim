import { expect, test } from "bun:test";
import * as THREE from "three";
import { CombatSystem, type CombatContact } from "../src/combat";
import { CombatVisuals } from "../src/combatVisuals";

test("enemy brackets track all contacts and preserve the selected lock cue", () => {
  const visuals = new CombatVisuals();
  const camera = new THREE.PerspectiveCamera();
  camera.rotation.y = 0.5;
  const enemy = (id: string, x: number): CombatContact => ({
    id, x, y: 100, z: -1000, vx: 0, vy: 0, vz: 0, heading: 0, state: "PATROL", health: 1,
  });
  const first = enemy("first", 0);
  const second = enemy("second", 200);
  const frame = {
    ...new CombatSystem().getFrame(new Float64Array(18)),
    enemies: [first, second],
    lockedTargetId: "first",
    lockProgress: 1,
  };
  const markers = () => visuals.group.children.filter(
    (child): child is THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial> =>
      child instanceof THREE.LineSegments
  );
  visuals.update(frame, camera, 0);
  expect(markers()).toHaveLength(2);
  const [firstMarker, secondMarker] = markers();
  expect(firstMarker.position.toArray()).toEqual([0, 100, -1000]);
  expect(secondMarker.position.toArray()).toEqual([200, 100, -1000]);
  expect(firstMarker.quaternion.equals(camera.quaternion)).toBe(true);
  expect(firstMarker.material.color.getHex()).toBe(0xfde047);
  expect(secondMarker.material.color.getHex()).toBe(0x34d399);

  visuals.update({ ...frame, enemies: [{ ...second, x: 300 }], lockedTargetId: null }, camera, 0);
  expect(markers()).toEqual([secondMarker]);
  expect(secondMarker.position.x).toBe(300);
  expect(secondMarker.material.color.getHex()).toBe(0x34d399);
  visuals.update({ ...frame, enemies: [], lockedTargetId: null }, camera, 0);
  expect(markers()).toHaveLength(0);
});
