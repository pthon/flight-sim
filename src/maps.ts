import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { Water } from "three/addons/objects/Water.js";
import { nightLightingFactor } from "./scenes";
import type { Point3 } from "./crash";
import { intersectsBuilding, terrainHeight, type BuildingBounds, type TerrainGrid } from "./worldCollision";
import type { CarrierMotion, CarrierPose, MapPresetId, MapStartPosition } from "./world";

export type { CarrierMotion, CarrierPose, MapPresetId, MapStartPosition } from "./world";

const CARRIER_LENGTH_METERS = 300;
const CARRIER_DRAFT_METERS = 10;
const CARRIER_SINK_TILT_SEC = 15;
const CARRIER_SINK_DESCENT_SEC = 30;
const CARRIER_SINK_DEPTH_METERS = 220;
const CARRIER_SINK_TILT_RAD = 80 * Math.PI / 180;
const CARRIER_SPEED_MPS = 30 * 1852 / 3600;
const CARRIER_TURN_RADIUS_METERS = 5_000;
const CARRIER_ANGULAR_VELOCITY = -CARRIER_SPEED_MPS / CARRIER_TURN_RADIUS_METERS;
const FORWARD_RUNWAY_X_FRACTION = 0.72;
const FORWARD_RUNWAY_Z_FRACTION = 0.45;
const HALF_F22_WINGSPAN_METERS = 6.78;
const CARRIER_CATAPULT_LEFT_OFFSET_METERS = 9;
const CARRIER_CATAPULT_FORWARD_OFFSET_METERS = 30;
const CARRIER_START_HEADING_RAD = Math.PI / 100;
const PARKED_F35_COUNT = 5;
const PARKED_F35_SPACING_METERS = 19;
const PARKED_F35_LENGTH_METERS = 15.7;
const PARKED_F35_HEADING_RAD = Math.PI;
const PARKED_F35_RIGHT_OFFSET_METERS = 10;
const PARKED_F35_BACK_OFFSET_METERS = 50;

function carrierModelUrl(): string {
  const baseUrl = new URL(import.meta.env.BASE_URL, document.baseURI);
  return new URL(
    "models/Carrier%20Gerald%20R%20Ford/gerald_r_ford_aircraft_carrier.glb",
    baseUrl
  ).href;
}

function parkedF35ModelUrl(): string {
  const baseUrl = new URL(import.meta.env.BASE_URL, document.baseURI);
  return new URL(
    "models/F35A%20Lightning%20II%20CAS/f-35_lightning_ii_parked.glb",
    baseUrl
  ).href;
}

function noise(x: number, z: number): number {
  return (Math.sin(x * 0.0017 + z * 0.0011) +
    Math.cos(x * 0.0043 - z * 0.0037) + Math.sin((x + z) * 0.00065)) / 3;
}

function runwayDistance(x: number, z: number): number {
  return Math.max(Math.abs(x) - 500, Math.abs(z) - 1800);
}

function islandHeight(x: number, z: number): number {
  const land = 1 - THREE.MathUtils.smoothstep(Math.hypot(x, z), 12_000, 19_000);
  const hills = Math.pow((noise(x, z) + 1) / 2, 2) * 1200;
  const height = land * (40 + hills) - 20;
  const outsideRunway = THREE.MathUtils.smoothstep(runwayDistance(x, z), 0, 1200);
  return THREE.MathUtils.lerp(0.1, height, outsideRunway);
}

function facadeTexture(emissive: boolean): THREE.DataTexture {
  const width = 64;
  const height = 128;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const window = x % 8 >= 2 && x % 8 <= 5 && y % 8 >= 2 && y % 8 <= 5;
      const lit = window && ((Math.floor(x / 8) * 7 + Math.floor(y / 8) * 11) % 5 !== 0);
      const i = (y * width + x) * 4;
      const structure = y % 8 === 0 ? 190 : 155;
      data[i] = emissive ? (lit ? 255 : 0) : (window ? 65 : structure);
      data[i + 1] = emissive ? (lit ? 210 : 0) : (window ? 92 : structure);
      data[i + 2] = emissive ? (lit ? 145 : 0) : (window ? 115 : structure + 5);
      data[i + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export class MapEnvironmentController {
  public readonly group = new THREE.Group();
  private readonly content = new THREE.Group();
  private readonly carrierGroup = new THREE.Group();
  private enemyCarrierGroup?: THREE.Group;
  private enemyCarrierSinkElapsed = 0;
  private readonly carrierLoader = new GLTFLoader();
  private activeMap: MapPresetId = "ocean";
  private mapGeneration = 0;
  private runway: THREE.Mesh;
  private markings: THREE.InstancedMesh;
  private carrierLoad?: Promise<void>;
  private carrierDeck?: THREE.Box3;
  private carrierHeading = 0;
  private readonly carrierMotion: CarrierMotion = {
    previous: { x: 0, z: 0, heading: 0, velocityX: 0, velocityZ: 0, angularVelocity: 0 },
    current: { x: 0, z: 0, heading: 0, velocityX: 0, velocityZ: 0, angularVelocity: 0 },
  };
  private readonly carrierPoseScratch: CarrierPose = {
    x: 0, z: 0, heading: 0, velocityX: 0, velocityZ: 0, angularVelocity: 0,
  };
  private windows?: THREE.MeshStandardMaterial;
  private windowLights?: THREE.DataTexture;
  private terrain?: TerrainGrid;
  private readonly buildings: BuildingBounds[] = [];
  private readonly dayWindowColor = new THREE.Color(0x8290a3);
  private readonly nightWindowColor = new THREE.Color(0xffc777);
  private readonly runwayMarkings = new THREE.MeshStandardMaterial({
    color: 0xd9d9c8, roughness: 0.9, emissive: 0xcee2ff, emissiveIntensity: 0,
  });

  constructor(private readonly ocean: Water) {
    this.runway = new THREE.Mesh(
      new THREE.BoxGeometry(60, 0.5, 2500),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 })
    );
    this.runway.position.y = 0.25;
    this.markings = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(3, 35),
      this.runwayMarkings,
      40
    );
    const marker = new THREE.Object3D();
    marker.rotation.x = -Math.PI / 2;
    for (let i = 0; i < this.markings.count; i++) {
      marker.position.set(0, 0.51, -1170 + i * 60);
      marker.updateMatrix();
      this.markings.setMatrixAt(i, marker.matrix);
    }
    this.markings.instanceMatrix.needsUpdate = true;
    this.group.add(this.runway, this.markings, this.content, this.carrierGroup);
  }

  public async setMap(preset: MapPresetId, hour: number): Promise<void> {
    const generation = ++this.mapGeneration;
    this.clearMap();
    this.activeMap = preset;
    this.ocean.visible = preset !== "moon";
    this.runway.visible = preset !== "carrier";
    this.markings.visible = preset !== "carrier";
    this.carrierGroup.visible = false;
    if (preset === "island") this.buildIsland();
    if (preset === "manhattan") this.buildManhattan();
    if (preset === "moon") this.buildMoon();
    this.onTimeOfDay(hour);
    if (preset === "carrier") {
      try {
        await this.loadCarrier();
      } catch (error) {
        if (generation !== this.mapGeneration) return;
        throw error;
      }
      if (generation === this.mapGeneration) this.carrierGroup.visible = true;
    }
  }

  public onTimeOfDay(hour: number): void {
    const nightFactor = nightLightingFactor(hour);
    this.runwayMarkings.emissiveIntensity = nightFactor * 0.6;
    if (this.windows && this.windowLights) {
      this.windows.emissiveMap = this.windowLights;
      this.windows.emissive.copy(this.dayWindowColor).lerp(this.nightWindowColor, nightFactor);
      this.windows.emissiveIntensity = nightFactor * 1.4;
    }
  }

  public update(x: number, z: number, deltaSeconds: number): void {
    if (this.activeMap !== "moon") {
      this.ocean.position.set(x, 0, z);
      this.ocean.material.uniforms["time"].value += deltaSeconds;
    }
  }

  private get carrierPose(): CarrierPose {
    return this.writeCarrierPose(this.carrierPoseScratch);
  }

  private writeCarrierPose(pose: CarrierPose): CarrierPose {
    const heading = this.carrierHeading;
    pose.x = CARRIER_TURN_RADIUS_METERS * (1 - Math.cos(heading));
    pose.z = CARRIER_TURN_RADIUS_METERS * Math.sin(heading);
    pose.heading = heading;
    pose.velocityX = -CARRIER_SPEED_MPS * Math.sin(heading);
    pose.velocityZ = -CARRIER_SPEED_MPS * Math.cos(heading);
    pose.angularVelocity = CARRIER_ANGULAR_VELOCITY;
    return pose;
  }

  // The returned motion is reused by the next call.
  public advanceCarrier(deltaSeconds: number): CarrierMotion | undefined {
    if (this.activeMap !== "carrier" || !this.carrierDeck) return undefined;
    this.writeCarrierPose(this.carrierMotion.previous);
    this.carrierHeading += CARRIER_ANGULAR_VELOCITY * deltaSeconds;
    const current = this.writeCarrierPose(this.carrierMotion.current);
    this.carrierGroup.position.set(current.x, 0, current.z);
    this.carrierGroup.rotation.y = current.heading;
    return this.carrierMotion;
  }

  public isOnCarrierDeck(x: number, z: number): boolean {
    if (this.activeMap !== "carrier" || !this.carrierDeck) return false;
    const pose = this.carrierPose;
    const dx = x - pose.x;
    const dz = z - pose.z;
    const cos = Math.cos(pose.heading);
    const sin = Math.sin(pose.heading);
    const localX = cos * dx - sin * dz;
    const localZ = sin * dx + cos * dz;
    return localX >= this.carrierDeck.min.x && localX <= this.carrierDeck.max.x &&
      localZ >= this.carrierDeck.min.z && localZ <= this.carrierDeck.max.z;
  }

  public isOnCarrierLandingArea(x: number, z: number): boolean {
    if (!this.isOnCarrierDeck(x, z) || !this.carrierDeck) return false;
    const pose = this.carrierPose;
    const localZ = Math.sin(pose.heading) * (x - pose.x) +
      Math.cos(pose.heading) * (z - pose.z);
    return localZ >= (this.carrierDeck.min.z + this.carrierDeck.max.z) / 2;
  }

  public getCarrierPose(): CarrierPose | undefined {
    if (this.activeMap !== "carrier" || !this.carrierDeck) return undefined;
    return this.writeCarrierPose({ x: 0, z: 0, heading: 0, velocityX: 0, velocityZ: 0, angularVelocity: 0 });
  }

  private terrainHeight(x: number, z: number): number | undefined {
    return terrainHeight(this.terrain, x, z);
  }

  public groundHeight(x: number, z: number): number {
    if (this.isOnCarrierDeck(x, z) && this.carrierDeck) {
      return this.carrierDeck.max.y;
    }
    const height = this.terrainHeight(x, z) ?? 0;
    return this.activeMap === "island" ? Math.max(0, height) : height;
  }

  public get startPosition(): MapStartPosition {
    return this.getStartPosition({ x: 0, z: 0, groundHeight: 0 });
  }

  public getStartPosition(out: MapStartPosition): MapStartPosition {
    if (this.activeMap === "carrier" && this.carrierDeck) {
      const deckWidth = this.carrierDeck.max.x - this.carrierDeck.min.x;
      const deckLength = this.carrierDeck.max.z - this.carrierDeck.min.z;
      const localX = this.carrierDeck.min.x + deckWidth * FORWARD_RUNWAY_X_FRACTION -
        HALF_F22_WINGSPAN_METERS - CARRIER_CATAPULT_LEFT_OFFSET_METERS;
      const localZ = this.carrierDeck.min.z + deckLength * FORWARD_RUNWAY_Z_FRACTION -
        CARRIER_CATAPULT_FORWARD_OFFSET_METERS;
      const pose = this.carrierPose;
      const cos = Math.cos(pose.heading);
      const sin = Math.sin(pose.heading);
      out.x = pose.x + cos * localX + sin * localZ;
      out.z = pose.z - sin * localX + cos * localZ;
      out.groundHeight = this.carrierDeck.max.y;
      out.headingRad = CARRIER_START_HEADING_RAD + pose.heading;
      return out;
    }
    out.x = 0;
    out.z = 0;
    out.groundHeight = this.groundHeight(0, 0);
    out.headingRad = undefined;
    return out;
  }

  public get carrierPosition(): { x: number; y: number; z: number } | undefined {
    if (this.activeMap !== "carrier" || !this.carrierDeck) return undefined;
    const pose = this.carrierPose;
    const localX = (this.carrierDeck.min.x + this.carrierDeck.max.x) / 2;
    const localZ = (this.carrierDeck.min.z + this.carrierDeck.max.z) / 2;
    return {
      x: pose.x + Math.cos(pose.heading) * localX + Math.sin(pose.heading) * localZ,
      y: this.carrierDeck.max.y,
      z: pose.z - Math.sin(pose.heading) * localX + Math.cos(pose.heading) * localZ,
    };
  }

  public updateEnemyCarrier(
    position?: { x: number; y: number; z: number; health: number },
    deltaSeconds = 0
  ): void {
    if (!position || this.activeMap !== "carrier") {
      if (this.enemyCarrierGroup) this.enemyCarrierGroup.visible = false;
      this.enemyCarrierSinkElapsed = 0;
      return;
    }
    if (!this.enemyCarrierGroup) {
      if (!this.carrierDeck) throw new Error("Cannot display enemy carrier before the carrier map loads");
      this.enemyCarrierGroup = this.carrierGroup.clone(true);
      this.enemyCarrierGroup.rotation.order = "YXZ";
      this.group.add(this.enemyCarrierGroup);
    }
    this.enemyCarrierSinkElapsed = position.health > 0
      ? 0 : this.enemyCarrierSinkElapsed + Math.max(0, deltaSeconds);
    const tiltProgress = Math.min(1, this.enemyCarrierSinkElapsed / CARRIER_SINK_TILT_SEC);
    const sinkProgress = Math.min(1, Math.max(0, this.enemyCarrierSinkElapsed - CARRIER_SINK_TILT_SEC) /
      CARRIER_SINK_DESCENT_SEC);
    this.enemyCarrierGroup.visible = true;
    this.enemyCarrierGroup.position.set(position.x, -CARRIER_SINK_DEPTH_METERS * sinkProgress, position.z);
    this.enemyCarrierGroup.rotation.y = Math.PI;
    this.enemyCarrierGroup.rotation.x = -CARRIER_SINK_TILT_RAD * tiltProgress;
  }

  public isWater(x: number, z: number): boolean {
    if (this.isOnCarrierDeck(x, z)) return false;
    if (this.activeMap === "carrier") return true;
    if (Math.abs(x) <= 30 && Math.abs(z) <= 1250) return false;
    if (this.activeMap === "ocean") return true;
    if (this.activeMap === "moon") return false;
    if (this.activeMap === "manhattan") return Math.abs(x) > 3800 || Math.abs(z) > 4700;
    return (this.terrainHeight(x, z) ?? -1) <= 0;
  }

  public hitsBuilding(start: Point3, end: Point3, radius: number): boolean {
    return intersectsBuilding(this.buildings, start, end, radius);
  }

  private clearMap(): void {
    this.content.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      if (object instanceof THREE.InstancedMesh) object.dispose();
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (material instanceof THREE.MeshStandardMaterial) material.map?.dispose();
        material.dispose();
      }
    });
    this.content.clear();
    this.windowLights?.dispose();
    this.windows = undefined;
    this.windowLights = undefined;
    this.terrain = undefined;
    this.buildings.length = 0;
  }

  private async loadCarrier(): Promise<void> {
    if (!this.carrierLoad) {
      const url = carrierModelUrl();
      this.carrierLoad = Promise.all([
        this.carrierLoader.loadAsync(url),
        this.carrierLoader.loadAsync(parkedF35ModelUrl()),
      ]).then(([gltf, parkedF35]) => {
        const model = new THREE.Group();
        model.add(gltf.scene);
        model.rotation.y = Math.PI;
        const bounds = new THREE.Box3().setFromObject(model);
        const size = bounds.getSize(new THREE.Vector3());
        if (!Number.isFinite(size.z) || size.z <= 0) {
          throw new Error("Aircraft carrier model has no measurable length");
        }

        const center = bounds.getCenter(new THREE.Vector3());
        const scale = CARRIER_LENGTH_METERS / size.z;
        model.scale.setScalar(scale);
        model.position.set(
          -center.x * scale,
          -bounds.min.y * scale - CARRIER_DRAFT_METERS,
          -center.z * scale
        );
        model.updateWorldMatrix(true, true);

        const deck = model.getObjectByName("ship_deck_ship_0");
        if (!deck) throw new Error("Aircraft carrier model is missing its flight deck");
        this.carrierDeck = new THREE.Box3().setFromObject(deck);
        this.addParkedF35s(parkedF35.scene);
        this.carrierGroup.add(model);
      });
    }

    const pending = this.carrierLoad;
    try {
      await pending;
    } catch (error) {
      if (this.carrierLoad === pending) this.carrierLoad = undefined;
      throw new Error(
        `Could not load carrier map assets from ${carrierModelUrl()} and ${parkedF35ModelUrl()}`,
        { cause: error }
      );
    }
  }

  private addParkedF35s(source: THREE.Group): void {
    if (!this.carrierDeck) throw new Error("Carrier deck bounds are unavailable");

    const aircraft = source.clone(true);
    aircraft.rotation.y = PARKED_F35_HEADING_RAD;
    const bounds = new THREE.Box3().setFromObject(aircraft);
    const size = bounds.getSize(new THREE.Vector3());
    const maxDimension = Math.max(size.x, size.y, size.z);
    if (!Number.isFinite(maxDimension) || maxDimension <= 0) {
      throw new Error("Parked F-35 model has no measurable geometry");
    }

    const center = bounds.getCenter(new THREE.Vector3());
    const centeredAircraft = new THREE.Group();
    centeredAircraft.add(aircraft);
    centeredAircraft.position.sub(center);
    const model = new THREE.Group();
    model.add(centeredAircraft);
    model.scale.setScalar(PARKED_F35_LENGTH_METERS / maxDimension);
    model.updateWorldMatrix(true, true);
    const aircraftBounds = new THREE.Box3().setFromObject(model);
    const deckWidth = this.carrierDeck.max.x - this.carrierDeck.min.x;
    const deckLength = this.carrierDeck.max.z - this.carrierDeck.min.z;
    const rowX = this.carrierDeck.min.x + deckWidth * 0.72 +
      PARKED_F35_RIGHT_OFFSET_METERS;
    const firstZ = this.carrierDeck.min.z + deckLength * 0.12 +
      PARKED_F35_BACK_OFFSET_METERS;
    const parkedAircraft = new THREE.Group();

    for (let index = 0; index < PARKED_F35_COUNT; index++) {
      const parked = model.clone(true);
      parked.position.set(
        rowX,
        this.carrierDeck.max.y - aircraftBounds.min.y,
        firstZ + index * PARKED_F35_SPACING_METERS
      );
      parkedAircraft.add(parked);
    }
    this.carrierGroup.add(parkedAircraft);
  }

  private buildIsland(): void {
    const geometry = new THREE.PlaneGeometry(48_000, 48_000, 240, 240);
    geometry.rotateX(-Math.PI / 2);
    const positions = geometry.attributes.position;
    const colors = new Float32Array(positions.count * 3);
    const sand = new THREE.Color(0xd6c292);
    const grass = new THREE.Color(0x3b6e3c);
    const rock = new THREE.Color(0x6e7278);
    const color = new THREE.Color();
    for (let i = 0; i < positions.count; i++) {
      const height = islandHeight(positions.getX(i), positions.getZ(i));
      positions.setY(i, height);
      if (height < 35) color.copy(sand);
      else color.lerpColors(grass, rock, THREE.MathUtils.smoothstep(height, 350, 800));
      colors.set([color.r, color.g, color.b], i * 3);
    }
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    this.terrain = this.captureTerrain(positions, 48_000, 240);
    this.content.add(new THREE.Mesh(
      geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })
    ));

    const trees = new THREE.InstancedMesh(
      new THREE.ConeGeometry(1, 1, 6),
      new THREE.MeshStandardMaterial({ color: 0x295a32, roughness: 1 }),
      450
    );
    const rocks = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(1, 0),
      new THREE.MeshStandardMaterial({ color: 0x777974, roughness: 1 }),
      180
    );
    const object = new THREE.Object3D();
    let treeCount = 0;
    let rockCount = 0;
    for (let i = 0; i < 3000 && (treeCount < trees.count || rockCount < rocks.count); i++) {
      const angle = i * 2.399963;
      const radius = 1500 + (i * 7919 % 13_500);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const height = islandHeight(x, z);
      if (runwayDistance(x, z) < 800 || height < 45 || height > 650) continue;
      if (i % 3 === 0 && rockCount < rocks.count) {
        const size = 10 + i % 17;
        object.position.set(x, height + size * 0.4, z);
        object.scale.set(size, size * 0.7, size);
        object.updateMatrix();
        rocks.setMatrixAt(rockCount++, object.matrix);
      } else if (treeCount < trees.count) {
        const treeHeight = 30 + i % 30;
        object.position.set(x, height + treeHeight / 2, z);
        object.scale.set(treeHeight * 0.35, treeHeight, treeHeight * 0.35);
        object.updateMatrix();
        trees.setMatrixAt(treeCount++, object.matrix);
      }
    }
    trees.count = treeCount;
    rocks.count = rockCount;
    trees.instanceMatrix.needsUpdate = true;
    rocks.instanceMatrix.needsUpdate = true;
    this.content.add(trees, rocks);
  }

  private buildManhattan(): void {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(7600, 9400),
      new THREE.MeshStandardMaterial({ color: 0x46505a, roughness: 0.95 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = 0.1;
    this.content.add(ground);

    this.windowLights = facadeTexture(true);
    this.windows = new THREE.MeshStandardMaterial({
      color: 0x64748b, roughness: 0.55, metalness: 0.25,
      map: facadeTexture(false),
      emissive: 0xffc777, emissiveMap: this.windowLights, emissiveIntensity: 0,
    });
    const towers = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.windows, 32 * 40);
    const object = new THREE.Object3D();
    const color = new THREE.Color();
    let count = 0;
    for (let gx = 0; gx < 32; gx++) {
      for (let gz = 0; gz < 40; gz++) {
        const x = (gx - 15.5) * 220;
        const z = (gz - 19.5) * 220;
        if (Math.abs(x) < 350 && Math.abs(z) < 2300) continue;
        const variation = Math.abs(Math.sin(gx * 12.9898 + gz * 78.233) * 43758.5453) % 1;
        const widthVariation = Math.abs(Math.cos(gx * 39.3467 + gz * 11.135) * 24634.6345) % 1;
        const height = 45 + variation * 260 + Math.max(0, 1 - Math.hypot(x, z) / 3500) * 240;
        object.position.set(x, height / 2 + 0.1, z);
        object.scale.set(55 + widthVariation * 65, height, 55 + variation * 65);
        this.buildings.push({
          min: { x: x - object.scale.x / 2, y: 0.1, z: z - object.scale.z / 2 },
          max: { x: x + object.scale.x / 2, y: height + 0.1, z: z + object.scale.z / 2 },
        });
        object.updateMatrix();
        towers.setMatrixAt(count, object.matrix);
        color.setHSL(0.58, 0.14, 0.5 + widthVariation * 0.3);
        towers.setColorAt(count++, color);
      }
    }
    towers.count = count;
    towers.instanceMatrix.needsUpdate = true;
    if (towers.instanceColor) towers.instanceColor.needsUpdate = true;
    this.content.add(towers);
  }

  private buildMoon(): void {
    const geometry = new THREE.PlaneGeometry(100_000, 100_000, 250, 250);
    geometry.rotateX(-Math.PI / 2);
    const craters = [
      { x: -1800, z: -2200, r: 1400, depth: 220 },
      { x: 2400, z: -1100, r: 950, depth: 160 },
      { x: -900, z: 2500, r: 1800, depth: 260 },
      { x: 3200, z: 2900, r: 2200, depth: 300 },
      { x: -4500, z: 400, r: 2600, depth: 340 },
    ];
    const positions = geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i);
      const z = positions.getZ(i);
      let height = noise(x * 1.4, z * 1.4) * 55;
      for (const crater of craters) {
        const distance = Math.hypot(x - crater.x, z - crater.z) / crater.r;
        if (distance < 1) height -= crater.depth * (1 - distance * distance);
        else if (distance < 1.3) height += crater.depth * 0.28 * Math.sin((distance - 1) * Math.PI / 0.3);
      }
      const outsideRunway = THREE.MathUtils.smoothstep(runwayDistance(x, z), 0, 1200);
      positions.setY(i, THREE.MathUtils.lerp(0.1, height, outsideRunway));
    }
    geometry.computeVertexNormals();
    this.terrain = this.captureTerrain(positions, 100_000, 250);
    this.content.add(new THREE.Mesh(
      geometry, new THREE.MeshStandardMaterial({ color: 0x7c8087, roughness: 0.96 })
    ));
  }

  private captureTerrain(positions: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, size: number, segments: number): TerrainGrid {
    const heights = new Float32Array(positions.count);
    for (let i = 0; i < heights.length; i++) heights[i] = positions.getY(i);
    return { size, segments, heights };
  }
}
