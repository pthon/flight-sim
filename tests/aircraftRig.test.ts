import { expect, test } from "bun:test";
import * as THREE from "three";
import { AircraftRig } from "../src/aircraftRig";

test("F-22 exhaust cones retain their afterburner-only appearance", async () => {
  const config = await Bun.file(new URL("../public/models/f22.json", import.meta.url)).json();
  const rig = new AircraftRig();
  rig["rebuildPlumes"](config);
  const dryCone = rig["plumeCores"][0];
  const afterburnerCone = rig["plumes"][0];
  const dryMaterial = rig["plumeCoreMaterial"] as THREE.MeshBasicMaterial;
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

test("F-35 exhaust ramps orange before adding blue, with independent flicker", async () => {
  const config = await Bun.file(new URL("../public/models/f35a.json", import.meta.url)).json();
  const rig = new AircraftRig();
  rig["rebuildPlumes"](config);
  const outerCone = rig["plumes"][0];
  const innerCone = rig["plumeCores"][0];
  const outerMaterial = rig["plumeMaterial"] as THREE.ShaderMaterial;
  const innerMaterial = rig["plumeCoreMaterial"] as THREE.ShaderMaterial;

  expect(outerCone.position.z).toBeCloseTo(config.exhaust.z);
  expect(outerCone.position.y).toBe(config.exhaust.y);
  expect(innerCone.position.z).toBeCloseTo(config.exhaust.z);
  expect(innerCone.position.y).toBe(config.exhaust.y);
  expect((outerMaterial.uniforms["uColor"].value as THREE.Color).getHex()).toBe(0x4ab7ff);
  expect((innerMaterial.uniforms["uColor"].value as THREE.Color).getHex()).toBe(0xff5a12);

  rig.updateVisuals(0, 0, 0, 0, 0);
  expect(innerCone.visible).toBe(true);
  expect(innerCone.scale.z).toBe(0);
  expect(innerMaterial.uniforms["uOpacity"].value).toBe(0);
  expect(outerCone.visible).toBe(false);
  expect(outerMaterial.uniforms["uOpacity"].value).toBe(0);

  rig.updateVisuals(0, 0, 0, 0.4, 0);
  const halfThrottleInnerScale = innerCone.scale.z;
  const halfThrottleInnerOpacity = innerMaterial.uniforms["uOpacity"].value as number;
  expect(halfThrottleInnerScale).toBeGreaterThan(0);
  expect(outerCone.visible).toBe(false);

  rig.updateVisuals(0, 0, 0, 0.8, 0);
  expect(innerCone.scale.z).toBeCloseTo(halfThrottleInnerScale * 2);
  expect(innerMaterial.uniforms["uOpacity"].value).toBeCloseTo(halfThrottleInnerOpacity * 2);
  expect(outerCone.visible).toBe(false);

  rig.updateVisuals(0, 0, 0, 0.9, 0);
  const halfStageOuterScale = outerCone.scale.z;
  const halfStageOuterOpacity = outerMaterial.uniforms["uOpacity"].value as number;
  expect(outerCone.visible).toBe(true);

  rig.updateVisuals(0, 0, 0, 1, 0);
  expect(outerCone.scale.z).toBeCloseTo(halfStageOuterScale * 2);
  expect(outerMaterial.uniforms["uOpacity"].value).toBeCloseTo(halfStageOuterOpacity * 2);

  rig.updateVisuals(0, 0, 0, 0.9, 0.01);
  const firstOuterScale = outerCone.scale.z;
  const firstInnerScale = innerCone.scale.z;
  const firstOuterOpacity = outerMaterial.uniforms["uOpacity"].value as number;
  const firstInnerOpacity = innerMaterial.uniforms["uOpacity"].value as number;
  rig.updateVisuals(0, 0, 0, 0.9, 0.04);

  expect(outerCone.scale.z).not.toBe(firstOuterScale);
  expect(innerCone.scale.z).not.toBe(firstInnerScale);
  expect(outerMaterial.uniforms["uOpacity"].value).not.toBe(firstOuterOpacity);
  expect(innerMaterial.uniforms["uOpacity"].value).not.toBe(firstInnerOpacity);
  expect(outerMaterial.uniforms["uTime"].value).toBe(0.05);
  expect(innerMaterial.uniforms["uTime"].value).toBe(0.05);
});
