import { expect, test } from "bun:test";
import * as THREE from "three";
import { FlightVapor } from "../src/flightVapor";

function createVapor(): { aircraft: THREE.Group; vapor: FlightVapor } {
  const aircraft = new THREE.Group();
  const vapor = new FlightVapor(aircraft);
  vapor.configure(
    new THREE.Box3(new THREE.Vector3(-6, -2, -8), new THREE.Vector3(6, 2, 8)),
    new THREE.Vector3(-6, 0, 0),
    new THREE.Vector3(6, 0, 0)
  );
  return { aircraft, vapor };
}

test("transonic collar fades with Mach, altitude and lack of atmosphere", () => {
  const { vapor } = createVapor();
  for (let i = 0; i < 60; i++) vapor.update(1 / 60, 0.6, 1, 0, true, 800);
  expect(vapor["cone"].visible).toBe(false);
  for (let i = 0; i < 60; i++) vapor.update(1 / 60, 1, 1, 0, true, 800);
  expect(vapor["coneMaterial"].uniforms["opacity"].value).toBeGreaterThan(0.3);
  for (let i = 0; i < 60; i++) vapor.update(1 / 60, 1, 1, 12_000, true, 800);
  expect(vapor["coneMaterial"].uniforms["opacity"].value).toBeCloseTo(0.32 / Math.E, 2);
  for (let i = 0; i < 120; i++) vapor.update(1 / 60, 1.5, 1, 0, false, 800);
  expect(vapor["cone"].visible).toBe(false);
});

test("high-G trails are bounded, remain in world space, fade, and reset", () => {
  const { aircraft, vapor } = createVapor();
  vapor.update(0.05, 0.8, 3.5, 0, true, 800);
  expect(vapor["puffs"].every((puff) => puff.age >= 1.6)).toBe(true);
  vapor.update(0.05, 0.8, 9, 0, true, 800);
  aircraft.position.set(10, 0, 0);
  aircraft.rotation.y = Math.PI / 2;
  vapor.update(0.05, 0.8, 9, 0, true, 800);
  const puff = vapor["puffs"][0];
  const original = puff.position.clone();
  expect(vapor["puffs"].filter((p) => p.age < 1.6).length).toBeGreaterThan(2);
  expect(vapor["sheetMaterial"].uniforms["opacity"].value).toBeGreaterThan(0);
  expect(vapor.trail.parent).toBeNull();
  aircraft.position.set(100, 0, 0);
  vapor.update(0.05, 0.8, 1, 0, true, 800);
  expect(puff.position.equals(original)).toBe(true);
  for (let i = 0; i < 40; i++) vapor.update(0.05, 0.8, 1, 0, true, 800);
  expect(vapor["opacities"].every((opacity) => opacity === 0)).toBe(true);
  for (let i = 0; i < 100; i++) vapor.update(0.05, 0.8, 9, 0, true, 800);
  expect(vapor["puffs"]).toHaveLength(384);
  vapor.reset();
  expect(vapor["opacities"].every((opacity) => opacity === 0)).toBe(true);
  expect(vapor["sheets"].every((sheet) => !sheet.visible)).toBe(true);
});

test("high-G vapor is not emitted without an atmosphere", () => {
  const { vapor } = createVapor();
  for (let i = 0; i < 120; i++) vapor.update(1 / 60, 1, 9, 0, false, 800);
  expect(vapor["puffs"].every((puff) => puff.age >= 1.6)).toBe(true);
  expect(vapor["sheets"].every((sheet) => !sheet.visible)).toBe(true);
  expect(vapor["cone"].visible).toBe(false);
});

test("trail heads follow the current wingtips even during fast motion", () => {
  const { aircraft, vapor } = createVapor();
  vapor.update(1 / 60, 0.8, 6, 0, true, 800);
  aircraft.position.set(0, 0, -5);
  vapor.update(1 / 60, 0.8, 6, 0, true, 800);
  const positions = vapor.trail.geometry.getAttribute("position");
  const opacities = vapor.trail.geometry.getAttribute("opacity");
  expect(positions.getX(384)).toBeCloseTo(-6);
  expect(positions.getZ(384)).toBeCloseTo(-5);
  expect(positions.getX(385)).toBeCloseTo(6);
  expect(positions.getZ(385)).toBeCloseTo(-5);
  expect(opacities.getX(384)).toBeGreaterThan(0);
  vapor.update(1 / 60, 0.8, 1, 0, true, 800);
  expect(opacities.getX(384)).toBe(0);
});

test("vapor toggle clears active effects, stays off through resets, and can be re-enabled", () => {
  const { vapor } = createVapor();
  for (let i = 0; i < 60; i++) vapor.update(1 / 60, 1, 9, 0, true, 800);
  expect(vapor["cone"].visible).toBe(true);
  expect(vapor["opacities"].some((opacity) => opacity > 0)).toBe(true);
  vapor.setEnabled(false);
  expect(vapor["cone"].visible).toBe(false);
  expect(vapor["sheets"].every((sheet) => !sheet.visible)).toBe(true);
  expect(vapor.trail.visible).toBe(false);
  expect(vapor["opacities"].every((opacity) => opacity === 0)).toBe(true);
  vapor.reset();
  for (let i = 0; i < 60; i++) vapor.update(1 / 60, 1, 9, 0, true, 800);
  expect(vapor["cone"].visible).toBe(false);
  expect(vapor["opacities"].every((opacity) => opacity === 0)).toBe(true);
  vapor.setEnabled(true);
  for (let i = 0; i < 60; i++) vapor.update(1 / 60, 1, 9, 0, true, 800);
  expect(vapor.trail.visible).toBe(true);
  expect(vapor["cone"].visible).toBe(true);
  expect(vapor["opacities"].some((opacity) => opacity > 0)).toBe(true);
});
