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

test("carrier bracket follows selection and disappears with the target", () => {
  const combat = new CombatSystem();
  const snapshot = new Float64Array(18);
  combat.setCarrierBattle(true, { x: 100, y: 20, z: 0 });
  const frame = combat.getFrame(snapshot);
  const visuals = new CombatVisuals();
  const camera = new THREE.PerspectiveCamera();
  visuals.update(frame, camera, 0);
  const marker = visuals["carrierMarker"];
  expect(visuals.group.children).toContain(marker);
  expect(marker.position.toArray()).toEqual([100, 20, -35_000]);
  expect(marker.material.color.getHex()).toBe(0x34d399);
  visuals.update({ ...frame, lockedTargetId: "enemy-carrier", lockProgress: 1 }, camera, 0);
  expect(marker.material.color.getHex()).toBe(0xfde047);
  visuals.update({ ...frame, carrierBattle: undefined }, camera, 0);
  expect(visuals.group.children).not.toContain(marker);
});

test("LRASM exhaust and trail start only after deployment", () => {
  const visuals = new CombatVisuals();
  const camera = new THREE.PerspectiveCamera();
  const frame = new CombatSystem().getFrame(new Float64Array(18));
  const missile = {
    id: "lrasm", team: "player" as const, targetId: "enemy-carrier", type: "lrasm" as const,
    x: 0, y: 100, z: 0, vx: 0, vy: 0, vz: -30, deploying: true,
  };
  visuals.update({ ...frame, missiles: [missile] }, camera, 0);
  const visual = visuals["missileVisuals"].get(missile.id)!;
  expect([visual.exhaustCore.visible, visual.exhaustGlow.visible, visual.exhaustPlume.visible]).toEqual([false, false, false]);
  expect(visual.positions).toHaveLength(0);
  visuals.update({ ...frame, missiles: [{ ...missile, y: 97, deploying: false }] }, camera, 0);
  expect([visual.exhaustCore.visible, visual.exhaustGlow.visible, visual.exhaustPlume.visible]).toEqual([true, true, true]);
  expect(visual.positions).toHaveLength(1);
});

test("flare smoke follows the moving flare, lingers, and clears on reset", () => {
  const visuals = new CombatVisuals();
  const camera = new THREE.PerspectiveCamera();
  const frame = new CombatSystem().getFrame(new Float64Array(18));
  const smoke = visuals["flareSmoke"];
  const opacities = smoke.geometry.getAttribute("opacity") as THREE.BufferAttribute;
  const positions = smoke.geometry.getAttribute("position") as THREE.BufferAttribute;
  const activePuffs = () => Array.from(opacities.array).filter((opacity) => opacity > 0).length;
  const flare = { id: "flare-1", x: 0, y: 100, z: 0, age: 0 };

  visuals.update({ ...frame, flareEffects: [flare] }, camera, 0, 800);
  expect(activePuffs()).toBe(1);
  const glow = visuals.group.children.find((child) => child instanceof THREE.Sprite) as THREE.Sprite;
  expect(glow.material.map).not.toBeNull();
  expect((smoke.material as THREE.ShaderMaterial).uniforms["viewportHeight"].value).toBe(800);

  visuals.update({
    ...frame, flareEffects: [{ ...flare, x: 30, y: 90, age: 0.2 }],
  }, camera, 0.2, 800);
  expect(activePuffs()).toBe(17);
  expect(positions.getX(0)).toBe(0);
  expect(Math.abs(positions.getX(16) - 30)).toBeLessThan(1);
  visuals.update({ ...frame, flareEffects: [] }, camera, 0.1, 800);
  expect(activePuffs()).toBe(17);
  expect(visuals.group.children).not.toContain(glow);

  visuals.update(frame, camera, 3, 800);
  expect(activePuffs()).toBe(0);
  visuals.update({ ...frame, flareEffects: [flare] }, camera, 0, 800);
  expect(activePuffs()).toBe(1);
  visuals.resetFlares();
  expect(activePuffs()).toBe(0);
  expect(visuals.group.children.some((child) => child instanceof THREE.Sprite)).toBe(false);
});

test("enemy explosion lighting can be toggled for active and pooled effects", () => {
  const visuals = new CombatVisuals();
  const camera = new THREE.PerspectiveCamera();
  const frame = new CombatSystem().getFrame(new Float64Array(18));
  const first = { id: "first", x: 0, y: 100, z: 0, vx: 0, vy: 0, vz: 0, age: 0 };
  const second = { id: "second", x: 20, y: 100, z: 0, vx: 0, vy: 0, vz: 0, age: 0 };
  visuals.update({ ...frame, enemyExplosions: [first, second] }, camera, 0.1);
  const effects = [...visuals["enemyExplosionVisuals"].values()].map((visual) => visual.effect);
  const lights = effects.map((effect) => effect.group.children.find(
    (child): child is THREE.PointLight => child instanceof THREE.PointLight
  )!);
  expect(effects.every((effect) => effect.group.visible)).toBe(true);
  expect(lights.every((light) => !light.visible)).toBe(true);
  visuals.setEnemyExplosionLightingEnabled(true);
  expect(lights.every((light) => light.visible && light.intensity > 0)).toBe(true);
  const third = { id: "third", x: 40, y: 100, z: 0, vx: 0, vy: 0, vz: 0, age: 0 };
  visuals.update({ ...frame, enemyExplosions: [first, second, third] }, camera, 0.1);
  const thirdLight = visuals["enemyExplosionVisuals"].get("third")!.effect.group.children.find(
    (child): child is THREE.PointLight => child instanceof THREE.PointLight
  )!;
  expect(thirdLight.visible).toBe(true);
  visuals.update(frame, camera, 0);
  visuals.setEnemyExplosionLightingEnabled(false);
  visuals.update({ ...frame, enemyExplosions: [first, second, third] }, camera, 0.1);
  expect([...lights, thirdLight].every((light) => !light.visible)).toBe(true);
});

test("carrier impacts use 5x and fatal hits 15x explosion size without affecting pooled effects", () => {
  const visuals = new CombatVisuals();
  const camera = new THREE.PerspectiveCamera();
  const frame = new CombatSystem().getFrame(new Float64Array(18));
  const explosion = { id: "impact", x: 0, y: 100, z: 0, vx: 0, vy: 0, vz: 0, age: 0 };
  visuals.update({ ...frame, enemyExplosions: [{ ...explosion, kind: "carrier-hit" }] }, camera, 0.1);
  const effect = visuals["enemyExplosionVisuals"].get("impact")!.effect;
  expect(effect["size"]).toBeCloseTo(18.9 * 5);
  visuals.update(frame, camera, 0);
  visuals.update({ ...frame, enemyExplosions: [{ ...explosion, id: "fatal", kind: "carrier-fatal" }] }, camera, 0.1);
  expect(visuals["enemyExplosionVisuals"].get("fatal")!.effect).toBe(effect);
  expect(effect["size"]).toBeCloseTo(18.9 * 15);
  visuals.setExplosionStyle("arcade");
  expect(effect["size"]).toBeCloseTo(18.9 * 15);
  visuals.update(frame, camera, 0);
  visuals.update({ ...frame, enemyExplosions: [explosion] }, camera, 0.1);
  expect(effect["size"]).toBeCloseTo(18.9);
});

test("enemy explosion style applies to active, pooled and newly created effects", () => {
  const visuals = new CombatVisuals();
  const camera = new THREE.PerspectiveCamera();
  const frame = new CombatSystem().getFrame(new Float64Array(18));
  const first = { id: "first", x: 0, y: 100, z: 0, vx: 0, vy: 0, vz: 0, age: 0 };
  visuals.update({ ...frame, enemyExplosions: [first] }, camera, 0.5);
  const active = visuals["enemyExplosionVisuals"].get("first")!.effect;
  expect(active.group.children[0].visible).toBe(true);
  visuals.setExplosionStyle("arcade");
  expect(active.group.children[0].visible).toBe(false);
  visuals.update(frame, camera, 0);
  const second = { ...first, id: "second" };
  visuals.update({ ...frame, enemyExplosions: [first, second] }, camera, 0.1);
  const effects = [...visuals["enemyExplosionVisuals"].values()].map((visual) => visual.effect);
  expect(effects).toContain(active);
  expect(effects.every((effect) => !effect.group.children[0].visible)).toBe(true);
  visuals.update(frame, camera, 0);
  visuals.setExplosionStyle("realistic");
  visuals.update({ ...frame, enemyExplosions: [first, second] }, camera, 0.1);
  expect(effects.every((effect) => effect.group.children[0].visible)).toBe(true);
});
