import { expect, test } from "bun:test";
import * as THREE from "three";
import { AircraftRig } from "../src/aircraftRig";

test("F-22 exhaust cones retain their afterburner-only appearance", async () => {
  const config = await Bun.file(new URL("../public/models/f22.json", import.meta.url)).json();
  const rig = new AircraftRig();
  rig["rebuildPlumes"](config);
  const dryCone = rig["plumeCores"][0];
  const afterburnerCone = rig["plumes"][0];
  const dryMaterial = rig["plumeCoreMaterial"];
  const afterburnerMaterial = rig["plumeMaterial"] as THREE.ShaderMaterial;

  rig.updateVisuals(0, 0, 0, 0, 0);
  expect(dryCone.visible).toBe(false);
  expect(afterburnerCone.visible).toBe(false);

  rig.updateVisuals(0, 0, 0, 0.4, 0);
  expect(dryCone.visible).toBe(false);
  expect(afterburnerCone.visible).toBe(false);

  rig.updateVisuals(0, 0, 0, 0.8, 0);
  expect(dryCone.visible).toBe(false);
  expect(afterburnerCone.visible).toBe(false);

  rig.updateVisuals(0, 0, 0, 0.9, 0.01);
  expect(dryCone.visible).toBe(true);
  expect(afterburnerCone.visible).toBe(true);
  expect(dryCone.scale.z).toBeGreaterThan(0.9);
  expect(dryMaterial?.opacity).toBeCloseTo(0.42 + Math.sin(2.45) * 0.035);
  const halfStageOpacity = afterburnerMaterial.uniforms["uOpacity"].value as number;

  rig.updateVisuals(0, 0, 0, 1, 0.04);
  const fullStageOpacity = afterburnerMaterial.uniforms["uOpacity"].value as number;
  expect(fullStageOpacity).toBeGreaterThan(0.46);
  expect(fullStageOpacity).toBeLessThan(0.5);
  expect(halfStageOpacity).toBeGreaterThan(0.46);
  expect(halfStageOpacity).toBeLessThan(0.5);
});
