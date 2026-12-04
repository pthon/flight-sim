import { expect, test } from "bun:test";
import * as THREE from "three";
import { adjustCameraZoom } from "../src/renderer";

test("wheel zoom updates the camera projection and returns to the default", () => {
  const camera = new THREE.PerspectiveCamera(65, 1, 0.5, 200_000);
  const originalProjection = camera.projectionMatrix.clone();
  expect(adjustCameraZoom(camera, -100, 0, 800)).toBeCloseTo(110);
  expect(camera.zoom).toBeCloseTo(1.1);
  expect(camera.projectionMatrix.elements[5]).toBeGreaterThan(originalProjection.elements[5]);
  expect(adjustCameraZoom(camera, 100, 0, 800)).toBe(100);
  expect(camera.projectionMatrix.equals(originalProjection)).toBe(true);
});

test("zoom respects wheel units and limits without trapping reversal at the bounds", () => {
  const camera = new THREE.PerspectiveCamera();
  expect(adjustCameraZoom(camera, -1, 1, 800)).toBeCloseTo(101.6);
  expect(adjustCameraZoom(camera, 1, 1, 800)).toBe(100);
  expect(adjustCameraZoom(camera, -1, 2, 800)).toBe(180);
  expect(adjustCameraZoom(camera, -100_000, 0, 800)).toBe(400);
  expect(adjustCameraZoom(camera, 100, 0, 800)).toBeCloseTo(390);
  expect(adjustCameraZoom(camera, 100_000, 0, 800)).toBe(100);
  expect(adjustCameraZoom(camera, 100_000, 0, 800)).toBe(50);
  expect(adjustCameraZoom(camera, -100, 0, 800)).toBeCloseTo(60);
});

test("zoom snaps to 100% when crossing it from either limit, then can move past it", () => {
  const camera = new THREE.PerspectiveCamera();
  adjustCameraZoom(camera, -100_000, 0, 800);
  for (let i = 0; i < 17; i++) adjustCameraZoom(camera, 170, 0, 800);
  expect(adjustCameraZoom(camera, 170, 0, 800)).toBe(100);
  expect(camera.zoom).toBe(1);
  expect(adjustCameraZoom(camera, 170, 0, 800)).toBeCloseTo(83);

  adjustCameraZoom(camera, 100_000, 0, 800);
  for (let i = 0; i < 2; i++) adjustCameraZoom(camera, -170, 0, 800);
  expect(adjustCameraZoom(camera, -170, 0, 800)).toBe(100);
  expect(camera.zoom).toBe(1);
  expect(adjustCameraZoom(camera, -170, 0, 800)).toBeCloseTo(117);
});
