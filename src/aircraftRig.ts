import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { AircraftConfig, AircraftPresetId } from "./aircraftConfig";

export class AircraftRig {
  public readonly root = new THREE.Group();

  private readonly loader = new GLTFLoader();
  private readonly placeholder: THREE.Group;
  private loadedGroup: THREE.Group | null = null;
  private readonly cache = new Map<AircraftPresetId, Promise<THREE.Group>>();
  private readonly plumes: THREE.Mesh[] = [];
  private plumeGeometry: THREE.ConeGeometry | null = null;
  private plumeMaterial: THREE.MeshBasicMaterial | null = null;
  private activePreset: AircraftPresetId | null = null;
  private targetMaxDimensionMeters = 18.9;

  private elevL?: THREE.Object3D;
  private elevR?: THREE.Object3D;
  private ailL?: THREE.Object3D;
  private ailR?: THREE.Object3D;
  private rudL?: THREE.Object3D;
  private rudR?: THREE.Object3D;

  constructor() {
    this.placeholder = this.buildPlaceholder();
    this.root.add(this.placeholder);
  }

  private buildPlaceholder(): THREE.Group {
    const group = new THREE.Group();
    const material = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.5,
      roughness: 0.35,
    });

    const fuselage = new THREE.Mesh(new THREE.ConeGeometry(1.1, 14, 6), material);
    fuselage.rotation.x = -Math.PI / 2;
    group.add(fuselage);

    const wing = new THREE.Mesh(new THREE.BoxGeometry(12, 0.2, 4.2), material);
    wing.position.set(0, -0.1, 1.5);
    group.add(wing);

    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.8, 2.2), material);
    tail.position.set(0, 1.2, 4.5);
    group.add(tail);

    return group;
  }

  private rebuildPlumes(config: AircraftConfig): void {
    for (const plume of this.plumes) {
      this.root.remove(plume);
    }
    this.plumes.length = 0;
    this.plumeGeometry?.dispose();
    this.plumeMaterial?.dispose();
    this.plumeGeometry = null;
    this.plumeMaterial = null;

    if (config.exhaust.count === 0) return;

    this.plumeGeometry = new THREE.ConeGeometry(0.75, 5.5, 12);
    this.plumeGeometry.rotateX(Math.PI / 2);
    this.plumeMaterial = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
    });

    const firstX = -((config.exhaust.count - 1) * config.exhaust.spacingX) * 0.5;
    for (let i = 0; i < config.exhaust.count; i++) {
      const plume = new THREE.Mesh(this.plumeGeometry, this.plumeMaterial);
      plume.position.set(firstX + i * config.exhaust.spacingX, 0, config.exhaust.z);
      plume.visible = false;
      this.root.add(plume);
      this.plumes.push(plume);
    }
  }

  private loadModel(config: AircraftConfig): Promise<THREE.Group> {
    let pending = this.cache.get(config.id);
    if (!pending) {
      pending = this.loader
        .loadAsync(config.modelUrl)
        .then((gltf) => this.normalizeModel(gltf.scene, config));
      this.cache.set(config.id, pending);
    }
    return pending;
  }

  private normalizeModel(raw: THREE.Group, config: AircraftConfig): THREE.Group {
    const wrapper = new THREE.Group();
    const model = raw.clone(true);
    model.rotateY(config.yawOffsetRad);

    const bounds = new THREE.Box3().setFromObject(model);
    const size = bounds.getSize(new THREE.Vector3());
    const maxDimension = Math.max(size.x, size.y, size.z);
    if (!Number.isFinite(maxDimension) || maxDimension <= 0) {
      throw new Error(`Aircraft model ${config.modelFile} has no measurable geometry`);
    }

    const scale = config.targetMaxDimensionMeters / maxDimension;
    const center = bounds.getCenter(new THREE.Vector3());
    const centeredModel = new THREE.Group();
    centeredModel.add(model);
    centeredModel.position.sub(center);
    model.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = false;
        object.receiveShadow = false;
      }
    });

    wrapper.add(centeredModel);
    wrapper.scale.setScalar(scale);
    return wrapper;
  }

  private bindControlSurfaces(group: THREE.Object3D): void {
    this.elevL = undefined;
    this.elevR = undefined;
    this.ailL = undefined;
    this.ailR = undefined;
    this.rudL = undefined;
    this.rudR = undefined;

    group.traverse((object) => {
      const name = object.name.toLowerCase();
      if (name.includes("elev") && name.includes("_l")) this.elevL = object;
      else if (name.includes("elev") && name.includes("_r")) this.elevR = object;
      else if (name.includes("ail") && name.includes("_l")) this.ailL = object;
      else if (name.includes("ail") && name.includes("_r")) this.ailR = object;
      else if (name.includes("rud") && name.includes("_l")) this.rudL = object;
      else if (name.includes("rud") && name.includes("_r")) this.rudR = object;
    });
  }

  public async setPreset(config: AircraftConfig): Promise<void> {
    this.activePreset = config.id;
    this.targetMaxDimensionMeters = config.targetMaxDimensionMeters;
    this.placeholder.scale.setScalar(config.targetMaxDimensionMeters / 14);
    this.placeholder.visible = true;
    if (this.loadedGroup) this.root.remove(this.loadedGroup);
    this.loadedGroup = null;
    this.rebuildPlumes(config);

    const pending = this.loadModel(config);
    let model: THREE.Group;
    try {
      model = await pending;
    } catch (error) {
      if (this.activePreset !== config.id) return;
      if (this.cache.get(config.id) === pending) this.cache.delete(config.id);
      throw new Error(`Could not load ${config.displayName} from ${config.modelUrl}`, {
        cause: error,
      });
    }

    if (this.activePreset !== config.id) return;

    this.loadedGroup = model;
    this.bindControlSurfaces(model);
    this.placeholder.visible = false;
    this.root.add(model);
  }

  public updateVisuals(
    pitchInput: number,
    rollInput: number,
    yawInput: number,
    throttleEff: number,
    afterburner: boolean
  ): void {
    const elevatorAngle = pitchInput * 0.35;
    if (this.elevL) this.elevL.rotation.x = elevatorAngle;
    if (this.elevR) this.elevR.rotation.x = elevatorAngle;

    const aileronAngle = rollInput * 0.35;
    if (this.ailL) this.ailL.rotation.x = -aileronAngle;
    if (this.ailR) this.ailR.rotation.x = aileronAngle;

    const rudderAngle = yawInput * 0.3;
    if (this.rudL) this.rudL.rotation.y = rudderAngle;
    if (this.rudR) this.rudR.rotation.y = rudderAngle;

    const showPlumes = afterburner && throttleEff > 0.85;
    for (const plume of this.plumes) {
      plume.visible = showPlumes;
      if (showPlumes) {
        plume.scale.set(1, 1, 0.7 + throttleEff * 0.9);
      }
    }
  }

  public get cameraDistance(): number {
    return Math.max(18, this.targetMaxDimensionMeters * 0.85);
  }

  public get cameraHeight(): number {
    return Math.max(5.5, this.targetMaxDimensionMeters * 0.2);
  }
}
