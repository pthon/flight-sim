import { getAircraftConfig } from "../src/aircraftConfig";
import { expect, test } from "bun:test";
import * as THREE from "three";
import { AircraftRig } from "../src/aircraftRig";

test("an older load cannot replace a newer request for the same aircraft", async () => {
  const config = getAircraftConfig("f22", new URL("http://localhost/"));
  delete config.missiles;
  delete config.sidewinders;
  const rig = new AircraftRig();
  const resolvers: ((model: THREE.Group) => void)[] = [];
  rig["loadModel"] = () => new Promise((resolve) => resolvers.push(resolve));
  const first = rig.setPreset(config);
  const second = rig.setPreset({ ...config, id: "b2" });
  const third = rig.setPreset(config);
  const model = () => {
    const group = new THREE.Group();
    group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)));
    return group;
  };
  const newest = model();
  resolvers[2](newest);
  await third;
  resolvers[0](model());
  resolvers[1](model());
  await Promise.all([first, second]);
  expect(rig["loadedGroup"]).toBe(newest);
});

test("vapor anchors use model-local bounds or named wingtips after moving the aircraft", async () => {
  const config = getAircraftConfig("f22", new URL("http://localhost/"));
  delete config.missiles;
  const rig = new AircraftRig();
  const model = new THREE.Group();
  model.add(new THREE.Mesh(new THREE.BoxGeometry(12, 4, 20)));
  const left = new THREE.Object3D();
  left.name = "Wingtip_L";
  left.position.set(-5, 1, 2);
  model.add(left);
  rig["loadModel"] = async () => model;
  rig.root.position.set(1000, 500, -200);
  rig.root.rotation.y = Math.PI / 2;
  await rig.setPreset(config);
  const geometry = rig.getVaporGeometry();
  expect(geometry.bounds.getSize(new THREE.Vector3()).toArray()).toEqual([12, 4, 20]);
  expect(geometry.left.x).toBeCloseTo(-5);
  expect(geometry.left.y).toBeCloseTo(1);
  expect(geometry.left.z).toBeCloseTo(2);
  expect(geometry.right.x).toBeCloseTo(5.4);
  expect(geometry.right.z).toBeCloseTo(4);
});

test("fallback vapor anchors follow swept wing geometry instead of the fuselage center", async () => {
  const config = getAircraftConfig("f22", new URL("http://localhost/"));
  delete config.missiles;
  const rig = new AircraftRig();
  const model = new THREE.Group();
  model.add(new THREE.Mesh(new THREE.BoxGeometry(12, 4, 20)));
  const wings = new THREE.BufferGeometry();
  wings.setAttribute("position", new THREE.Float32BufferAttribute([
    -5.3, 0, 3, -5.4, 0, 5, -5.2, 0, 4,
    5.3, 0, 3, 5.4, 0, 5, 5.2, 0, 4,
  ], 3));
  model.add(new THREE.Mesh(wings));
  rig["loadModel"] = async () => model;
  await rig.setPreset(config);
  const { left, right } = rig.getVaporGeometry();
  expect(left.x).toBeCloseTo(-5.3);
  expect(right.x).toBeCloseTo(5.3);
  expect(left.z).toBeCloseTo(4);
  expect(right.z).toBeCloseTo(4);
  expect(left.y).toBeCloseTo(0.08);
});

test("F-22 stores are hidden inside the main and side bays", async () => {
  const config = getAircraftConfig("f22", new URL("http://localhost/"));
  config.missiles.modelUrl = "amraam.glb";
  config.sidewinders.modelUrl = "sidewinder.glb";
  const rig = new AircraftRig();
  rig["loadMissileModel"] = async () => {
    const model = new THREE.Group();
    model.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 4)));
    return model;
  };
  const rack = await rig["buildMissileRack"](config);
  expect(rack).not.toBeNull();
  expect(rack!.children).toHaveLength(9);
  expect(rack!.children.slice(0, 8).every((mount) => !mount.visible)).toBe(true);
  expect(rack!.children[6].position.x).toBeLessThan(0);
  expect(rack!.children[7].position.x).toBeGreaterThan(0);
  const external = rack!.getObjectByName("external-amraams")!;
  expect(external.visible).toBe(false);
  expect(external.children.map((mount) => mount.position.toArray())).toEqual([
    [-2.8, -1, 0], [2.8, -1, 0], [-4.3, -1, 1.8], [4.3, -1, 1.8],
  ]);
  rig["activePreset"] = "f22";
  rig["missileRack"] = rack;
  rig.setMissilesRemaining(12, 4);
  expect(external.children.every((mount) => mount.visible)).toBe(true);
  rig.setMissilesRemaining(11, 3);
  expect(external.children[3].visible).toBe(false);
  rig.setMissilesRemaining(8, 0);
  expect(external.visible).toBe(false);
  rig.setMissilesRemaining(12, 4);
  expect(external.visible).toBe(true);
  expect(external.children.every((mount) => mount.visible)).toBe(true);
});

test("F-35C hides internal missiles and tracks both kinds of external stores", async () => {
  const config = getAircraftConfig("f35c", new URL("http://localhost/"));
  config.missiles.modelUrl = "amraam.glb";
  config.sidewinders.modelUrl = "sidewinder.glb";
  const rig = new AircraftRig();
  rig["loadMissileModel"] = async () => {
    const model = new THREE.Group();
    model.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 4)));
    return model;
  };
  const rack = await rig["buildMissileRack"](config);
  expect(rack).not.toBeNull();
  expect(rack!.children.slice(0, 6).every((mount) => !mount.visible)).toBe(true);
  const amraams = rack!.getObjectByName("external-amraams")!;
  const sidewinders = rack!.getObjectByName("f35c-external-sidewinders")!;
  const lrasms = rack!.getObjectByName("lrasm-rack")!;
  expect(amraams.visible).toBe(false);
  expect(sidewinders.visible).toBe(false);
  expect(lrasms.visible).toBe(false);
  rig["activePreset"] = "f35c";
  rig["missileRack"] = rack;
  rig.setMissilesRemaining(8, 0, 2, 2);
  expect(lrasms.children.every((mount) => mount.visible)).toBe(true);
  rig.setMissilesRemaining(8, 0, 2, 1);
  expect(lrasms.children.filter((mount) => mount.visible)).toHaveLength(1);
  rig.setMissilesRemaining(8, 0, 2, 0);
  expect(lrasms.visible).toBe(false);
  expect(amraams.children.map((mount) => mount.position.toArray())).toEqual([
    [-2.8, -1.1, 0], [2.8, -1.1, 0], [-4.3, -1.1, 1.8], [4.3, -1.1, 1.8],
  ]);
  expect(sidewinders.children.map((mount) => mount.position.toArray())).toEqual([
    [-5.8, -1.1, 2.6], [5.8, -1.1, 2.6],
  ]);
  rig["activePreset"] = "f35c";
  rig["missileRack"] = rack;
  rig.setMissilesRemaining(12, 4, 2);
  expect(amraams.visible).toBe(true);
  expect(sidewinders.visible).toBe(true);
  rig.setMissilesRemaining(10, 4, 0);
  expect(sidewinders.visible).toBe(false);
  expect(amraams.visible).toBe(true);
  rig.setMissilesRemaining(6, 0, 0);
  expect(amraams.visible).toBe(false);
});

test("F-22 exhaust cones retain their afterburner-only appearance", async () => {
  const config = getAircraftConfig("f22", new URL("http://localhost/"));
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
  const config = getAircraftConfig("f35c", new URL("http://localhost/"));
  const rig = new AircraftRig();
  rig["rebuildPlumes"](config);
  const outerCone = rig["plumes"][0];
  const innerCone = rig["plumeCores"][0];
  const outerMaterial = rig["plumeMaterial"] as THREE.ShaderMaterial;
  const innerMaterial = rig["plumeCoreMaterial"] as THREE.ShaderMaterial;

  outerCone.geometry.computeBoundingBox();
  innerCone.geometry.computeBoundingBox();
  const outerWidth = outerCone.geometry.boundingBox!.getSize(new THREE.Vector3()).x;
  const innerWidth = innerCone.geometry.boundingBox!.getSize(new THREE.Vector3()).x;
  expect(outerWidth).toBeGreaterThan(0.75);
  expect(outerWidth).toBeLessThan(0.85);
  expect(innerWidth / outerWidth).toBeCloseTo(0.4);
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
