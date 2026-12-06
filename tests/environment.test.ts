import { getAircraftConfig } from "../src/aircraftConfig";
import { expect, test } from "bun:test";
import * as THREE from "three";
import { Sky } from "three/addons/objects/Sky.js";
import { Water } from "three/addons/objects/Water.js";
import { MapEnvironmentController } from "../src/maps";
import { configureWaterReflections } from "../src/renderer";
import { CARRIER_CATAPULT_THROTTLE, FlightSim } from "../src/sim";
import {
  advanceSceneHour,
  nightLightingFactor,
  randomSceneHour,
  SceneLightingController,
} from "../src/scenes";

function fakeOcean(): Water {
  const ocean = new THREE.Object3D();
  return Object.assign(ocean, {
    material: {
      uniforms: {
        time: { value: 0 },
        sunDirection: { value: new THREE.Vector3() },
        sunColor: { value: new THREE.Color() },
      },
    },
  }) as unknown as Water;
}

test("stale carrier requests cannot reveal an older same-preset load", async () => {
  const maps = new MapEnvironmentController(fakeOcean());
  const resolvers: (() => void)[] = [];
  maps["loadCarrier"] = () => new Promise((resolve) => resolvers.push(resolve));
  const first = maps.setMap("carrier", 12);
  await maps.setMap("ocean", 12);
  const latest = maps.setMap("carrier", 12);
  resolvers[0]();
  await first;
  expect(maps["carrierGroup"].visible).toBe(false);
  resolvers[1]();
  await latest;
  expect(maps["carrierGroup"].visible).toBe(true);
});

test("water reflections can be disabled without stopping water animation", () => {
  const ocean = new Water(new THREE.PlaneGeometry(), {});
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(1, 2, 3);
  camera.updateMatrixWorld();
  let reflectionPasses = 0;
  ocean.onBeforeRender = () => { reflectionPasses++; };
  const setReflections = configureWaterReflections(ocean);
  const render = () => ocean.onBeforeRender(
    {} as THREE.WebGLRenderer, new THREE.Scene(), camera, ocean.geometry, ocean.material, null
  );
  render();
  expect(reflectionPasses).toBe(1);
  setReflections(false);
  render();
  expect(reflectionPasses).toBe(1);
  expect(ocean.material.uniforms["reflectionsEnabled"].value).toBe(false);
  expect(ocean.material.uniforms["eye"].value.toArray()).toEqual([1, 2, 3]);
  expect(ocean.material.fragmentShader).toContain("reflectionsEnabled ?");
  setReflections(true);
  render();
  expect(reflectionPasses).toBe(2);
  expect(ocean.material.uniforms["reflectionsEnabled"].value).toBe(true);
});

test("scene clock starts at a random hour and advances continuously at two hours per minute", () => {
  expect(randomSceneHour(() => 0)).toBe(0);
  expect(randomSceneHour(() => 0.99)).toBe(23);
  expect(advanceSceneHour(6, 60)).toBe(8);
  expect(advanceSceneHour(6, 15)).toBe(6.5);
  expect(advanceSceneHour(6, 5)).toBeCloseTo(6 + 1 / 6);
  expect(advanceSceneHour(6, 60, 1)).toBe(7);
  expect(advanceSceneHour(23, 30)).toBe(0);
  expect(nightLightingFactor(0)).toBe(1);
  expect(nightLightingFactor(12)).toBe(0);
  expect(nightLightingFactor(5.99)).toBeCloseTo(nightLightingFactor(6.01));
});

test("map switching preserves the runway, cleans up geometry, and restores water", () => {
  const ocean = fakeOcean();
  const maps = new MapEnvironmentController(ocean);
  const runway = maps.group.children[0] as THREE.Mesh;
  const content = maps.group.children[2] as THREE.Group;
  maps.setMap("island", 12);
  expect(maps.group.children[0]).toBe(runway);
  expect(runway.position.toArray()).toEqual([0, 0.25, 0]);
  expect((runway.geometry as THREE.BoxGeometry).parameters.depth).toBe(2500);
  expect(content.children).toHaveLength(3);
  expect((content.children[1] as THREE.InstancedMesh).count).toBeGreaterThan(0);
  expect((content.children[2] as THREE.InstancedMesh).count).toBeGreaterThan(0);
  const terrain = content.children[0] as THREE.Mesh;
  let disposed = false;
  terrain.geometry.addEventListener("dispose", () => { disposed = true; });
  const positions = terrain.geometry.getAttribute("position");
  for (let i = 0; i < positions.count; i++) {
    if (Math.abs(positions.getX(i)) <= 400 && Math.abs(positions.getZ(i)) <= 1600) {
      expect(positions.getY(i)).toBeCloseTo(0.1);
    }
  }
  maps.setMap("moon", 12);
  expect(disposed).toBe(true);
  expect(ocean.visible).toBe(false);
  expect(maps.group.children[0]).toBe(runway);
  expect(content.children).toHaveLength(1);
  maps.update(123, 456, 0.5);
  expect(ocean.material.uniforms["time"].value).toBe(0);
  maps.setMap("ocean", 12);
  maps.update(123, 456, 0.5);
  expect(ocean.visible).toBe(true);
  expect(ocean.position.toArray()).toEqual([123, 0, 456]);
  expect(ocean.material.uniforms["time"].value).toBe(0.5);
});

test("city keeps the runway approach clear and smoothly fades window lighting", () => {
  const maps = new MapEnvironmentController(fakeOcean());
  const content = maps.group.children[2] as THREE.Group;
  maps.setMap("manhattan", 0);
  const towers = content.children[1] as THREE.InstancedMesh;
  const material = towers.material as THREE.MeshStandardMaterial;
  expect(material.emissiveIntensity).toBeGreaterThan(0);
  const lights = material.emissiveMap;
  expect(lights).not.toBe(material.map);
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  for (let i = 0; i < towers.count; i++) {
    towers.getMatrixAt(i, matrix);
    position.setFromMatrixPosition(matrix);
    expect(Math.abs(position.x) >= 350 || Math.abs(position.z) >= 2300).toBe(true);
  }
  maps.onTimeOfDay(12);
  expect(material.emissiveIntensity).toBe(0);
  expect(material.emissiveMap).toBe(lights);
  maps.onTimeOfDay(6);
  expect(material.emissiveIntensity).toBeCloseTo(0.7);
  maps.onTimeOfDay(0);
  let textureDisposed = false;
  lights?.addEventListener("dispose", () => { textureDisposed = true; });
  maps.setMap("ocean", 0);
  expect(textureDisposed).toBe(true);
});

test("scene lighting remains independent of the moon map and restores Earth atmosphere", () => {
  const renderer = { toneMappingExposure: 0 } as THREE.WebGLRenderer;
  const scene = new THREE.Scene();
  const sky = new Sky();
  const ocean = fakeOcean();
  const sun = new THREE.DirectionalLight();
  const hemi = new THREE.HemisphereLight();
  const direction = new THREE.Vector3();
  const lighting = new SceneLightingController(renderer, scene, sky, ocean, sun, hemi, direction);
  lighting.applyTimeOfDay(18, false);
  expect(sky.visible).toBe(true);
  expect((scene.fog as THREE.FogExp2).color.getHex()).toBe(0xc47d58);
  expect(direction.y).toBeCloseTo(Math.sin(4 * Math.PI / 180));
  lighting.applyTimeOfDay(0, false);
  expect(sky.visible).toBe(true);
  expect(direction.y).toBeCloseTo(Math.sin(35 * Math.PI / 180));
  expect(sky.material.uniforms["sunPosition"].value.y).toBeLessThan(0);
  lighting.applyTimeOfDay(6, true);
  expect(sky.visible).toBe(false);
  expect(scene.fog).toBeNull();
  expect((scene.background as THREE.Color).getHex()).toBe(0x020307);
  lighting.applyTimeOfDay(6, false);
  expect(sky.visible).toBe(true);
  expect((scene.fog as THREE.FogExp2).color.getHex()).toBe(0x9cb8ce);
});

test("scene lighting transitions continuously as the clock advances", () => {
  const renderer = { toneMappingExposure: 0 } as THREE.WebGLRenderer;
  const scene = new THREE.Scene();
  const sky = new Sky();
  const ocean = fakeOcean();
  const sun = new THREE.DirectionalLight();
  const hemi = new THREE.HemisphereLight();
  const direction = new THREE.Vector3();
  const lighting = new SceneLightingController(renderer, scene, sky, ocean, sun, hemi, direction);

  lighting.applyTimeOfDay(3, false);
  expect(sky.visible).toBe(true);
  expect(sky.material.uniforms["sunPosition"].value.y).toBeCloseTo(Math.sin(3 * Math.PI / 180));
  expect(renderer.toneMappingExposure).toBeCloseTo((0.48 + 0.55) / 2);
  const replacement = { toneMappingExposure: 0 } as THREE.WebGLRenderer;
  lighting.setRenderer(replacement);
  lighting.applyTimeOfDay(12, false);
  expect(replacement.toneMappingExposure).toBeGreaterThan(0);
});

test("stars follow the camera and fade with the night sky on Earth and the moon", () => {
  const scene = new THREE.Scene();
  const lighting = new SceneLightingController(
    { toneMappingExposure: 0 } as THREE.WebGLRenderer,
    scene, new Sky(), fakeOcean(), new THREE.DirectionalLight(),
    new THREE.HemisphereLight(), new THREE.Vector3()
  );
  const stars = scene.children[0] as THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  expect(stars.geometry.getAttribute("position").count).toBeGreaterThan(0);
  expect(stars.material.depthTest).toBe(true);
  expect(stars.material.depthWrite).toBe(false);
  lighting.positionStars(new THREE.Vector3(100, 200, -300), 2);
  expect(stars.position.toArray()).toEqual([100, 200, -300]);
  expect(stars.material.uniforms["pixelRatio"].value).toBe(2);

  lighting.applyTimeOfDay(12, false);
  expect(stars.visible).toBe(false);
  lighting.applyTimeOfDay(21, false);
  const duskOpacity = stars.material.uniforms["opacity"].value;
  expect(duskOpacity).toBeGreaterThan(0);
  expect(duskOpacity).toBeLessThan(1);
  lighting.applyTimeOfDay(0, false);
  expect(stars.visible).toBe(true);
  expect(stars.material.uniforms["opacity"].value).toBe(1);
  lighting.applyTimeOfDay(0, true);
  expect(stars.visible).toBe(true);
  lighting.applyTimeOfDay(12, true);
  expect(stars.visible).toBe(false);
});

test("terrain collision height matches rendered triangles and map switches clear collision geometry", () => {
  const maps = new MapEnvironmentController(fakeOcean());
  for (const preset of ["island", "moon"] as const) {
    maps.setMap(preset, 12);
    const terrain = (maps.group.children[2] as THREE.Group).children[0] as THREE.Mesh;
    const raycaster = new THREE.Raycaster();
    for (const [x, z] of [[3510, 4150], [-1234, -3123], [100, 100]]) {
      raycaster.set(new THREE.Vector3(x, 10000, z), new THREE.Vector3(0, -1, 0));
      const intersection = raycaster.intersectObject(terrain)[0];
      expect(intersection).toBeDefined();
      const expected = preset === "island" ? Math.max(0, intersection.point.y) : intersection.point.y;
      expect(maps.groundHeight(x, z)).toBeCloseTo(expected, 3);
    }
  }
  maps.setMap("ocean", 12);
  expect(maps.groundHeight(3500, 4100)).toBe(0);
  expect(maps.isWater(0, 0)).toBe(false);
  expect(maps.isWater(31, 0)).toBe(true);
});

test("building collision checks swept paths and clears when leaving the city", () => {
  const maps = new MapEnvironmentController(fakeOcean());
  maps.setMap("manhattan", 12);
  const towers = (maps.group.children[2] as THREE.Group).children[1] as THREE.InstancedMesh;
  const matrix = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const size = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  towers.getMatrixAt(0, matrix);
  matrix.decompose(pos, rotation, size);
  const from = pos.clone().add(new THREE.Vector3(-size.x, 0, 0));
  const to = pos.clone().add(new THREE.Vector3(size.x, 0, 0));
  expect(maps.hitsBuilding(from, to, 3)).toBe(true);
  expect(maps.hitsBuilding(pos, pos, 3)).toBe(true);
  expect(maps.hitsBuilding(new THREE.Vector3(0, 100, 0), new THREE.Vector3(0, 100, -500), 3)).toBe(false);
  const material = towers.material as THREE.MeshStandardMaterial;
  expect(material.map).not.toBeNull();
  let disposed = false;
  material.map?.addEventListener("dispose", () => { disposed = true; });
  maps.setMap("ocean", 12);
  expect(disposed).toBe(true);
  expect(maps.hitsBuilding(from, to, 3)).toBe(false);
});

test("carrier radar position follows the active map and loaded deck", () => {
  const maps = new MapEnvironmentController(fakeOcean());
  expect(maps.carrierPosition).toBeUndefined();
  maps["activeMap"] = "carrier";
  expect(maps.carrierPosition).toBeUndefined();
  maps["carrierDeck"] = new THREE.Box3(
    new THREE.Vector3(-30, 10, -140),
    new THREE.Vector3(40, 12, 160)
  );
  expect(maps.carrierPosition).toEqual({ x: 5, y: 12, z: 10 });
  maps.setMap("ocean", 12);
  expect(maps.carrierPosition).toBeUndefined();
});

test("destroyed enemy carrier tips forward to 80 degrees before slowly sinking and resets", () => {
  const maps = new MapEnvironmentController(fakeOcean());
  maps["activeMap"] = "carrier";
  maps["carrierDeck"] = new THREE.Box3(new THREE.Vector3(-35, 10, -150), new THREE.Vector3(35, 12, 150));
  const target = { x: 200, y: 12, z: -35_000, health: 2 };
  maps.updateEnemyCarrier(target, 1);
  const carrier = maps["enemyCarrierGroup"]!;
  expect(carrier.visible).toBe(true);
  expect(carrier.position.y).toBeCloseTo(0);
  maps.updateEnemyCarrier({ ...target, health: 1 }, 1);
  expect(carrier.rotation.x).toBeCloseTo(0);
  maps.updateEnemyCarrier({ ...target, health: 0 }, 7.5);
  expect(carrier.visible).toBe(true);
  expect(carrier.rotation.x).toBeCloseTo(-40 * Math.PI / 180);
  expect(carrier.position.y).toBeCloseTo(0);
  const forward = new THREE.Vector3(0, 0, -1).applyEuler(carrier.rotation);
  expect(forward.y).toBeLessThan(0);
  maps.updateEnemyCarrier({ ...target, health: 0 }, 7.5);
  expect(carrier.rotation.x).toBeCloseTo(-80 * Math.PI / 180);
  expect(carrier.position.y).toBeCloseTo(0);
  maps.updateEnemyCarrier({ ...target, health: 0 }, 15);
  expect(carrier.position.y).toBeCloseTo(-110);
  expect(carrier.rotation.x).toBeCloseTo(-80 * Math.PI / 180);
  maps.updateEnemyCarrier({ ...target, health: 0 }, 30);
  expect(carrier.position.y).toBe(-220);
  maps.updateEnemyCarrier(target);
  expect(carrier.position.y).toBeCloseTo(0);
  expect(carrier.rotation.x).toBeCloseTo(0);
  maps.updateEnemyCarrier(undefined);
  expect(carrier.visible).toBe(false);
  maps.updateEnemyCarrier({ ...target, health: 0 }, 1);
  expect(carrier.rotation.x).toBeCloseTo(-80 * Math.PI / 180 / 15);
});

test("carrier start is offset onto the catapult line and parked F-35s form a deck row", () => {
  const maps = new MapEnvironmentController(fakeOcean());
  const deck = new THREE.Box3(
    new THREE.Vector3(-35, 10, -150),
    new THREE.Vector3(35, 12, 150)
  );
  maps["activeMap"] = "carrier";
  maps["carrierDeck"] = deck;

  expect(maps.startPosition.x).toBeCloseTo(-0.38);
  expect(maps.startPosition.z).toBe(-45);
  expect(maps.startPosition.groundHeight).toBe(12);
  expect(maps.startPosition.headingRad).toBeCloseTo(Math.PI / 100);
  expect(maps.groundHeight(maps.startPosition.x, maps.startPosition.z)).toBe(12);
  expect(maps.isWater(maps.startPosition.x, maps.startPosition.z)).toBe(false);

  const source = new THREE.Group();
  source.add(new THREE.Mesh(
    new THREE.BoxGeometry(15.7, 4, 10.7),
    new THREE.MeshBasicMaterial()
  ));
  maps["addParkedF35s"](source);
  const parkedAircraft = maps["carrierGroup"].children[0];
  expect(parkedAircraft.children).toHaveLength(5);
  for (const [index, aircraft] of parkedAircraft.children.entries()) {
    expect(aircraft.position.x).toBeCloseTo(25.4);
    expect(aircraft.position.z).toBeCloseTo(-64 + index * 19);
    expect(new THREE.Box3().setFromObject(aircraft).min.y).toBeCloseTo(deck.max.y);
    let facesLeft = false;
    aircraft.traverse((part) => {
      if (Math.abs(Math.abs(part.quaternion.y) - 1) < 0.001 &&
          Math.abs(part.quaternion.w) < 0.001) {
        facesLeft = true;
      }
    });
    expect(facesLeft).toBe(true);
  }
});

test("carrier travels at 30 knots around a 10 km right-hand circle with moving deck bounds", () => {
  const maps = new MapEnvironmentController(fakeOcean());
  maps["activeMap"] = "carrier";
  maps["carrierDeck"] = new THREE.Box3(
    new THREE.Vector3(-35, 10, -150),
    new THREE.Vector3(35, 12, 150)
  );
  const parked = new THREE.Object3D();
  parked.position.set(20, 12, 50);
  maps["carrierGroup"].add(parked);
  const speed = 30 * 1852 / 3600;
  const quarterTurn = Math.PI * 5000 / (2 * speed);
  const motion = maps.advanceCarrier(quarterTurn);
  expect(motion).toBeDefined();
  expect(motion!.current.x).toBeCloseTo(5000, 5);
  expect(motion!.current.z).toBeCloseTo(-5000, 5);
  expect(motion!.current.heading).toBeCloseTo(-Math.PI / 2);
  expect(Math.hypot(motion!.current.velocityX, motion!.current.velocityZ)).toBeCloseTo(speed);
  maps.group.updateMatrixWorld(true);
  const parkedWorld = parked.getWorldPosition(new THREE.Vector3());
  expect(parkedWorld.x).toBeCloseTo(4950);
  expect(parkedWorld.z).toBeCloseTo(-4980);
  expect(maps.groundHeight(parkedWorld.x, parkedWorld.z)).toBe(12);
  expect(maps.isWater(parkedWorld.x, parkedWorld.z)).toBe(false);
  expect(maps.isWater(0, 0)).toBe(true);
  expect(maps.groundHeight(0, 0)).toBe(0);
  expect(maps.startPosition.headingRad).toBeCloseTo(Math.PI / 100 - Math.PI / 2);
  expect(maps.carrierPosition!.x).toBeCloseTo(5000);
  expect(maps.carrierPosition!.z).toBeCloseTo(-5000);
  expect(maps.isOnCarrierLandingArea(4950, -5000)).toBe(true);
  expect(maps.isOnCarrierLandingArea(5050, -5000)).toBe(false);
  expect(maps.getCarrierPose()!.heading).toBeCloseTo(-Math.PI / 2);
  maps.advanceCarrier(quarterTurn * 3);
  expect(maps.carrierPosition!.x).toBeCloseTo(0);
  expect(maps.carrierPosition!.z).toBeCloseTo(0);
});

test("catapult aircraft follows the deck and inherits its velocity on launch", async () => {
  const config = getAircraftConfig("f22", new URL("http://localhost/"));
  const maps = new MapEnvironmentController(fakeOcean());
  maps["activeMap"] = "carrier";
  maps["carrierDeck"] = new THREE.Box3(
    new THREE.Vector3(-35, 10, -150),
    new THREE.Vector3(35, 12, 150)
  );
  const sim = new FlightSim(config.physics);
  sim.setAircraft(config.physics, "ground", maps.startPosition);
  sim.configureCarrierCatapult(true);
  const controls = { pitch: 0, roll: 0, yaw: 0 };
  const dt = 1 / 120;
  for (let i = 0; i < 1200; i++) {
    sim.step(dt, 0, controls, 12, 0, maps.advanceCarrier(dt));
  }
  expect(sim.snapshot[0]).toBeCloseTo(maps.startPosition.x, 5);
  expect(sim.snapshot[2]).toBeCloseTo(maps.startPosition.z, 5);
  expect(2 * Math.atan2(sim.snapshot[8], sim.snapshot[6]))
    .toBeCloseTo(maps.startPosition.headingRad!, 5);
  expect(sim.snapshot[10]).toBeCloseTo(30 * 1852 / 3600, 0);

  sim.step(dt, 0, controls, 12, CARRIER_CATAPULT_THROTTLE + 0.01, maps.advanceCarrier(dt));
  expect(sim.snapshot[10]).toBeGreaterThan(30 * 1852 / 3600);
  expect(sim.isCarrierCatapultReady).toBe(false);
  const launchVelocityZ = sim.snapshot[5];
  for (let i = 0; i < 120; i++) {
    maps.advanceCarrier(dt);
    sim.step(dt, 0, controls, 0, 1);
  }
  expect(sim.snapshot[5]).toBeLessThan(launchVelocityZ);
  expect(sim.snapshot[2]).toBeLessThan(maps.startPosition.z - 10);
});

test("an immediate catapult launch inherits carrier speed", async () => {
  const config = getAircraftConfig("f22", new URL("http://localhost/"));
  const maps = new MapEnvironmentController(fakeOcean());
  maps["activeMap"] = "carrier";
  maps["carrierDeck"] = new THREE.Box3(
    new THREE.Vector3(-35, 10, -150),
    new THREE.Vector3(35, 12, 150)
  );
  const sim = new FlightSim(config.physics);
  sim.setAircraft(config.physics, "ground", maps.startPosition);
  sim.configureCarrierCatapult(true);
  sim.step(1 / 120, 0, { pitch: 0, roll: 0, yaw: 0 }, 12, 1, maps.advanceCarrier(1 / 120));
  expect(sim.snapshot[10]).toBeGreaterThan(30 * 1852 / 3600);
});

test("a stationary aircraft on the deck stays with the turning carrier", async () => {
  const config = getAircraftConfig("f22", new URL("http://localhost/"));
  const maps = new MapEnvironmentController(fakeOcean());
  maps["activeMap"] = "carrier";
  maps["carrierDeck"] = new THREE.Box3(
    new THREE.Vector3(-35, 10, -150),
    new THREE.Vector3(35, 12, 150)
  );
  const sim = new FlightSim(config.physics);
  sim.setAircraft(config.physics, "ground", maps.startPosition);
  const pose = maps.advanceCarrier(0)!.current;
  sim["s0"][3] = pose.velocityX + pose.angularVelocity * (sim.snapshot[2] - pose.z);
  sim["s0"][5] = pose.velocityZ - pose.angularVelocity * (sim.snapshot[0] - pose.x);
  const dt = 1 / 120;
  for (let i = 0; i < 30 / dt; i++) {
    sim.step(dt, 0, { pitch: 0, roll: 0, yaw: 0 }, 12, 0, maps.advanceCarrier(dt));
  }
  expect(sim.snapshot[0]).toBeCloseTo(maps.startPosition.x, 5);
  expect(sim.snapshot[2]).toBeCloseTo(maps.startPosition.z, 5);
  expect(maps.isOnCarrierDeck(sim.snapshot[0], sim.snapshot[2])).toBe(true);
});
