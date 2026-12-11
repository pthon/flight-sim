import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { AircraftConfig, AircraftPresetId } from "./aircraftConfig";
import {
  F22_EXTERNAL_MISSILES, F35C_EXTERNAL_MISSILES, F35C_EXTERNAL_SIDEWINDERS,
  f22ExternalMissileMount, f35cExternalMissileMount,
} from "./aircraftConfig";
import { THROTTLE_MIL_DETENT } from "./sim";

function createFlameGeometry(
  radius: number,
  length: number,
  squareProfile = false
): THREE.ConeGeometry {
  const geometry = new THREE.ConeGeometry(radius, length, squareProfile ? 16 : 12);
  if (!squareProfile) {
    geometry.rotateX(Math.PI / 2);
    return geometry;
  }

  const positions = geometry.getAttribute("position");
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    const radialLength = Math.hypot(x, z);
    if (radialLength === 0) continue;

    const diagonalX = Math.abs((x + z) / (radialLength * Math.SQRT2));
    const diagonalZ = Math.abs((x - z) / (radialLength * Math.SQRT2));
    const squareFactor = 1 / (diagonalX ** 12 + diagonalZ ** 12) ** (1 / 12);
    positions.setX(i, x * squareFactor);
    positions.setZ(i, z * squareFactor);
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.rotateX(Math.PI / 2);
  return geometry;
}

function createRippleFlameMaterial(color: number, opacity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewPosition;
      void main() {
        vUv = uv;
        vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
        vViewNormal = normalize(normalMatrix * normal);
        vViewPosition = viewPosition.xyz;
        gl_Position = projectionMatrix * viewPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewPosition;
      void main() {
        float phase = vUv.y * 34.0 - uTime * 8.0
          + sin(vUv.x * 6.28318 + uTime * 1.7) * 1.3;
        float ripple = 0.5 + 0.5 * cos(phase);
        float diamond = smoothstep(0.2, 0.86, ripple);
        float shimmer = 0.9 + 0.1 * sin(vUv.y * 100.0 - uTime * 18.0
          + sin(vUv.x * 12.56636 + uTime * 2.4) * 1.5);
        float facing = abs(dot(normalize(vViewNormal), normalize(-vViewPosition)));
        float edgeFade = 0.2 + facing * 0.8;
        float endFade = smoothstep(0.0, 0.07, vUv.y)
          * (1.0 - smoothstep(0.9, 1.0, vUv.y));
        float alpha = uOpacity * endFade * edgeFade * shimmer
          * (0.25 + diamond * 0.75);
        vec3 flameColor = uColor * (0.55 + diamond * 0.75);
        gl_FragColor = vec4(flameColor, alpha);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
}

function findWingVaporAnchors(model: THREE.Object3D, root: THREE.Object3D, bounds: THREE.Box3): THREE.Vector3[] {
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const inverseRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const localMatrix = new THREE.Matrix4();
  const vertex = new THREE.Vector3();
  const sums = [new THREE.Vector3(), new THREE.Vector3()];
  const counts = [0, 0];
  model.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const positions = object.geometry.getAttribute("position");
    if (!positions) return;
    localMatrix.multiplyMatrices(inverseRoot, object.matrixWorld);
    for (let i = 0; i < positions.count; i++) {
      vertex.fromBufferAttribute(positions, i).applyMatrix4(localMatrix);
      const spanFraction = (vertex.x - center.x) / (size.x * 0.5);
      if (Math.abs(spanFraction) < 0.84 || Math.abs(spanFraction) > 0.94 ||
          Math.abs(vertex.y - center.y) > size.y * 0.3) continue;
      const side = spanFraction < 0 ? 0 : 1;
      sums[side].add(vertex);
      counts[side]++;
    }
  });
  return sums.map((sum, i) => counts[i] > 0
    ? sum.multiplyScalar(1 / counts[i]).add(new THREE.Vector3(0, size.y * 0.02, 0))
    : new THREE.Vector3(center.x + (i === 0 ? -1 : 1) * size.x * 0.45,
      center.y, center.z + size.z * 0.2));
}

export class AircraftRig {
  public readonly root = new THREE.Group();

  private readonly loader = new GLTFLoader();
  private readonly placeholder: THREE.Group;
  private loadedGroup: THREE.Group | null = null;
  private missileRack: THREE.Group | null = null;
  private readonly missileCache = new Map<string, Promise<THREE.Group>>();
  private readonly cache = new Map<AircraftPresetId, Promise<THREE.Group>>();
  private readonly plumes: THREE.Mesh[] = [];
  private readonly plumeCores: THREE.Mesh[] = [];
  private plumeGeometry: THREE.ConeGeometry | null = null;
  private plumeCoreGeometry: THREE.ConeGeometry | null = null;
  private plumeMaterial: THREE.Material | null = null;
  private plumeCoreMaterial: THREE.Material | null = null;
  private plumeTime = 0;
  private hasAfterburner = false;
  private animatedAfterburner = false;
  private f35Afterburner = false;
  private activePreset: AircraftPresetId | null = null;
  private presetGeneration = 0;
  private targetMaxDimensionMeters = 18.9;
  private vaporBounds = new THREE.Box3(
    new THREE.Vector3(-6, -1.4, -7),
    new THREE.Vector3(6, 1.4, 7)
  );
  private vaporAnchors = [new THREE.Vector3(-6, 0, 1.5), new THREE.Vector3(6, 0, 1.5)];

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
    for (const core of this.plumeCores) {
      this.root.remove(core);
    }
    this.plumeCores.length = 0;
    this.plumeGeometry?.dispose();
    this.plumeCoreGeometry?.dispose();
    this.plumeMaterial?.dispose();
    this.plumeCoreMaterial?.dispose();
    this.plumeGeometry = null;
    this.plumeCoreGeometry = null;
    this.plumeMaterial = null;
    this.plumeCoreMaterial = null;
    this.hasAfterburner = config.physics.abThrustN > 0;
    this.f35Afterburner = config.id === "f35c";
    this.animatedAfterburner = config.id === "f22" || this.f35Afterburner;

    if (config.exhaust.count === 0) return;

    this.plumeGeometry = createFlameGeometry(
      this.f35Afterburner ? 0.3 : this.animatedAfterburner ? 0.4 : 0.75,
      this.f35Afterburner ? 5.5 : this.animatedAfterburner ? 3.6 : 5.5,
      this.animatedAfterburner
    );
    this.plumeMaterial = this.f35Afterburner
      ? createRippleFlameMaterial(0x4ab7ff, 0.58)
      : this.animatedAfterburner
      ? new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: 0.48 },
        },
        vertexShader: `
            varying vec2 vUv;
            varying vec3 vViewNormal;
            varying vec3 vViewPosition;
            void main() {
              vUv = uv;
              vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
              vViewNormal = normalize(normalMatrix * normal);
              vViewPosition = viewPosition.xyz;
              gl_Position = projectionMatrix * viewPosition;
            }
          `,
        fragmentShader: `
            uniform float uTime;
            uniform float uOpacity;
            varying vec2 vUv;
            varying vec3 vViewNormal;
            varying vec3 vViewPosition;
            void main() {
              float phase = vUv.y * 46.0 - uTime * 8.0
                + sin(vUv.x * 6.28318 + uTime * 2.0) * 1.35;
              float ripple = 0.5 + 0.5 * sin(phase);
              float hotBand = smoothstep(0.38, 0.92, ripple);
              float facing = abs(dot(normalize(vViewNormal), normalize(-vViewPosition)));
              float edgeFade = smoothstep(0.02, 0.85, facing);
              float bodyFade = smoothstep(0.0, 0.08, vUv.y)
                * (1.0 - smoothstep(0.92, 1.0, vUv.y));
              vec3 orange = vec3(1.0, 0.2, 0.025);
              vec3 gold = vec3(1.0, 0.82, 0.38);
              vec3 flameColor = mix(orange, gold, hotBand);
              float alpha = uOpacity * bodyFade * (0.08 + edgeFade * 0.92)
                * (0.48 + ripple * 0.42);
              gl_FragColor = vec4(flameColor, alpha);
              #include <colorspace_fragment>
            }
          `,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      })
      : new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.85,
      });
    if (this.animatedAfterburner) {
      this.plumeCoreGeometry = createFlameGeometry(
        this.f35Afterburner ? 0.12 : 0.22,
        this.f35Afterburner ? 4.1 : 3.6,
        true
      );
      this.plumeCoreMaterial = this.f35Afterburner
        ? createRippleFlameMaterial(0xff5a12, 0.82)
        : new THREE.MeshBasicMaterial({
          color: 0xffe4ac,
          transparent: true,
          opacity: 0.42,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        });
    }

    const firstX = -((config.exhaust.count - 1) * config.exhaust.spacingX) * 0.5;
    for (let i = 0; i < config.exhaust.count; i++) {
      const plume = new THREE.Mesh(this.plumeGeometry, this.plumeMaterial);
      plume.position.set(
        firstX + i * config.exhaust.spacingX,
        config.exhaust.y ?? 0,
        config.exhaust.z
      );
      plume.visible = false;
      this.root.add(plume);
      this.plumes.push(plume);
      if (this.plumeCoreGeometry && this.plumeCoreMaterial) {
        const core = new THREE.Mesh(this.plumeCoreGeometry, this.plumeCoreMaterial);
        core.position.copy(plume.position);
        core.visible = false;
        this.root.add(core);
        this.plumeCores.push(core);
      }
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

  public async cloneModel(config: AircraftConfig): Promise<THREE.Group> {
    return (await this.loadModel(config)).clone(true);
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

  private loadMissileModel(url: string): Promise<THREE.Group> {
    let pending = this.missileCache.get(url);
    if (!pending) {
      pending = this.loader.loadAsync(url)
        .then((gltf) => gltf.scene)
        .catch((error: unknown) => {
          if (this.missileCache.get(url) === pending) this.missileCache.delete(url);
          throw error;
        });
      this.missileCache.set(url, pending);
    }
    return pending;
  }

  private async buildMissileRack(config: AircraftConfig): Promise<THREE.Group | null> {
    if (!config.missiles?.modelUrl) return null;
    const source = await this.loadMissileModel(config.missiles.modelUrl);
    const rack = new THREE.Group();
    const missileCount = config.missiles.count;

    for (let i = 0; i < missileCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const row = Math.floor(i / 2);
      const body = source.clone(true);
      const size = new THREE.Box3().setFromObject(body).getSize(new THREE.Vector3());
      const longestAxis = Math.max(size.x, size.y, size.z);
      if (!Number.isFinite(longestAxis) || longestAxis <= 0) {
        throw new Error("AIM-120 model has no measurable geometry");
      }

      if (size.x >= size.y && size.x >= size.z) body.rotation.y = Math.PI / 2;
      else if (size.y >= size.z) body.rotation.x = -Math.PI / 2;
      body.scale.setScalar(3.6 / longestAxis);
      const bounds = new THREE.Box3().setFromObject(body);
      const center = bounds.getCenter(new THREE.Vector3());
      body.position.sub(center);

      const mount = new THREE.Group();
      if (config.id === "f22" || config.id === "f35c") mount.position.set(side * (0.5 + row * 0.4), -0.5, 0);
      else mount.position.set(side * (2.8 + row * 1.5), -1.1, row * 1.8);
      mount.rotation.x = Math.PI;
      mount.add(body);
      rack.add(mount);
    }
    if (config.id === "f22" || config.id === "f35c") {
      const externalRack = new THREE.Group();
      externalRack.name = "external-amraams";
      externalRack.visible = false;
      const externalCount = config.id === "f22" ? F22_EXTERNAL_MISSILES : F35C_EXTERNAL_MISSILES;
      for (let i = 0; i < externalCount; i++) {
        const mount = rack.children[0].clone(true);
        const position = config.id === "f22" ? f22ExternalMissileMount(i) : f35cExternalMissileMount(i);
        mount.position.set(position.x, position.y, position.z);
        externalRack.add(mount);
      }
      const externalSidewinders = new THREE.Group();
      externalSidewinders.name = "f35c-external-sidewinders";
      externalSidewinders.visible = false;
      if (config.sidewinders?.modelUrl) {
        const sidewinder = await this.cloneSidewinderModel(config);
        const sidewinderCount = config.id === "f22" ? config.sidewinders.count : F35C_EXTERNAL_SIDEWINDERS;
        for (let i = 0; i < sidewinderCount; i++) {
          const mount = new THREE.Group();
          const position = config.id === "f22"
            ? { x: i === 0 ? -1.5 : 1.5, y: -0.5, z: 0 }
            : f35cExternalMissileMount(i, "sidewinder");
          mount.position.set(position.x, position.y, position.z);
          mount.add(sidewinder.clone(true));
          if (config.id === "f22") rack.add(mount);
          else externalSidewinders.add(mount);
        }
      }
      for (const mount of rack.children) mount.visible = false;
      rack.add(externalRack);
      if (config.id === "f35c") rack.add(externalSidewinders);
      if (config.id === "f35c") {
        const lrasmRack = new THREE.Group();
        lrasmRack.name = "lrasm-rack";
        const lrasm = await this.cloneLrasmModel(config);
        for (let i = 0; i < 2; i++) {
          const mount = new THREE.Group();
          const position = f35cExternalMissileMount(i, "lrasm");
          mount.position.set(position.x, position.y, position.z);
          mount.add(lrasm.clone(true));
          lrasmRack.add(mount);
        }
        lrasmRack.visible = false;
        rack.add(lrasmRack);
      }
    }
    return rack;
  }

  public async cloneLrasmModel(config: AircraftConfig): Promise<THREE.Group> {
    const url = new URL("../agm-158_-_wings_extended.glb", config.modelUrl);
    const body = (await this.loadMissileModel(url.href)).clone(true);
    const size = new THREE.Box3().setFromObject(body).getSize(new THREE.Vector3());
    const longestAxis = Math.max(size.x, size.y, size.z);
    if (!Number.isFinite(longestAxis) || longestAxis <= 0) {
      throw new Error("LRASM model has no measurable geometry");
    }
    if (size.x >= size.y && size.x >= size.z) body.rotation.y = Math.PI / 2;
    else if (size.y >= size.z) body.rotation.x = -Math.PI / 2;
    body.scale.setScalar(4.26 / longestAxis);
    body.position.sub(new THREE.Box3().setFromObject(body).getCenter(new THREE.Vector3()));
    const model = new THREE.Group();
    model.rotation.x = Math.PI;
    model.add(body);
    return model;
  }

  public async cloneSidewinderModel(config: AircraftConfig): Promise<THREE.Group> {
    if (!config.sidewinders?.modelUrl) throw new Error("Sidewinder model URL is missing");
    const body = (await this.loadMissileModel(config.sidewinders.modelUrl)).clone(true);
    const size = new THREE.Box3().setFromObject(body).getSize(new THREE.Vector3());
    const longestAxis = Math.max(size.x, size.y, size.z);
    if (!Number.isFinite(longestAxis) || longestAxis <= 0) {
      throw new Error("Sidewinder model has no measurable geometry");
    }
    if (size.x >= size.y && size.x >= size.z) body.rotation.y = Math.PI / 2;
    else if (size.y >= size.z) body.rotation.x = -Math.PI / 2;
    body.scale.setScalar(3.02 / longestAxis);
    body.position.sub(new THREE.Box3().setFromObject(body).getCenter(new THREE.Vector3()));
    const model = new THREE.Group();
    model.rotation.x = Math.PI;
    model.add(body);
    return model;
  }

  public setMissilesRemaining(count: number, externalCount = 0, externalSidewinderCount = 0, lrasmCount = 0): void {
    const rack = this.missileRack;
    if (!rack) return;
    if (this.activePreset === "f22" || this.activePreset === "f35c") {
      const externalRack = rack.getObjectByName("external-amraams");
      if (externalRack) {
        externalRack.visible = externalCount > 0;
        for (let i = 0; i < externalRack.children.length; i++) {
          externalRack.children[i].visible = i < externalCount;
        }
        const sidewinders = rack.getObjectByName("f35c-external-sidewinders");
        if (sidewinders) {
          sidewinders.visible = externalSidewinderCount > 0;
          for (let i = 0; i < sidewinders.children.length; i++) {
            sidewinders.children[i].visible = i < externalSidewinderCount;
          }
          const lrasm = rack.getObjectByName("lrasm-rack");
          if (lrasm) {
            lrasm.visible = lrasmCount > 0;
            for (let i = 0; i < lrasm.children.length; i++) lrasm.children[i].visible = i < lrasmCount;
          }
        }
      }
      return;
    }
    for (let i = 0; i < rack.children.length; i++) rack.children[i].visible = i < count;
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
    const generation = ++this.presetGeneration;
    this.activePreset = config.id;
    this.targetMaxDimensionMeters = config.targetMaxDimensionMeters;
    this.placeholder.scale.setScalar(config.targetMaxDimensionMeters / 14);
    const scale = config.targetMaxDimensionMeters / 14;
    this.vaporBounds.set(
      new THREE.Vector3(-6 * scale, -1.4 * scale, -7 * scale),
      new THREE.Vector3(6 * scale, 1.4 * scale, 7 * scale)
    );
    this.vaporAnchors[0].set(-6 * scale, 0, 1.5 * scale);
    this.vaporAnchors[1].set(6 * scale, 0, 1.5 * scale);
    this.placeholder.visible = true;
    if (this.loadedGroup) this.root.remove(this.loadedGroup);
    if (this.missileRack) this.root.remove(this.missileRack);
    this.loadedGroup = null;
    this.missileRack = null;
    this.rebuildPlumes(config);

    const pending = this.loadModel(config);
    let model: THREE.Group;
    try {
      model = await pending;
    } catch (error) {
      if (generation !== this.presetGeneration) return;
      if (this.cache.get(config.id) === pending) this.cache.delete(config.id);
      throw new Error(`Could not load ${config.displayName} from ${config.modelUrl}`, {
        cause: error,
      });
    }

    if (generation !== this.presetGeneration) return;

    let missileRack: THREE.Group | null;
    try {
      missileRack = await this.buildMissileRack(config);
    } catch (error) {
      if (generation !== this.presetGeneration) return;
      throw error;
    }
    if (generation !== this.presetGeneration) return;
    this.loadedGroup = model;
    this.missileRack = missileRack;
    this.bindControlSurfaces(model);
    this.placeholder.visible = false;
    this.vaporBounds.setFromObject(model);
    this.root.add(model);
    this.root.updateWorldMatrix(true, true);
    const fallbackAnchors = findWingVaporAnchors(model, this.root, this.vaporBounds);
    for (let i = 0; i < 2; i++) {
      const namedAnchor = model.getObjectByName(i === 0 ? "Wingtip_L" : "Wingtip_R");
      if (namedAnchor) {
        namedAnchor.getWorldPosition(this.vaporAnchors[i]);
        this.root.worldToLocal(this.vaporAnchors[i]);
      } else {
        this.vaporAnchors[i].copy(fallbackAnchors[i]);
      }
    }
    if (missileRack) this.root.add(missileRack);
  }

  public getVaporGeometry(): { bounds: THREE.Box3; left: THREE.Vector3; right: THREE.Vector3 } {
    return { bounds: this.vaporBounds, left: this.vaporAnchors[0], right: this.vaporAnchors[1] };
  }

  public updateVisuals(
    pitchInput: number,
    rollInput: number,
    yawInput: number,
    throttleEff: number,
    deltaSeconds = 1 / 60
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

    const throttle = Math.max(0, Math.min(1, throttleEff));
    const afterburnerStage = Math.max(
      0,
      Math.min(1, (throttle - THROTTLE_MIL_DETENT) / (1 - THROTTLE_MIL_DETENT))
    );
    const f35InnerStage = Math.min(1, throttle / 0.8);
    const f35OuterStage = Math.max(0, Math.min(1, (throttle - 0.8) / 0.2));
    const showPlumes = this.f35Afterburner
      ? f35OuterStage > 0
      : this.hasAfterburner && throttle > THROTTLE_MIL_DETENT;
    this.plumeTime += deltaSeconds;
    for (let i = 0; i < this.plumes.length; i++) {
      const plume = this.plumes[i];
      plume.visible = showPlumes;
      if (showPlumes) {
        const baseLength = this.animatedAfterburner
          ? this.f35Afterburner ? 1.1 : 0.85 + afterburnerStage * 0.25
          : 0.7 + afterburnerStage * 0.9;
        if (this.animatedAfterburner) {
          const flicker = Math.sin(this.plumeTime * 20 + i * 1.7);
          const flutter = Math.sin(this.plumeTime * 39 + i * 2.9);
          const width = 1 + flicker * 0.05 + flutter * 0.018;
          const scale = this.f35Afterburner ? f35OuterStage : 1;
          plume.scale.set(
            width * scale,
            width * scale,
            baseLength * scale * (1 + flicker * 0.06 + flutter * 0.025)
          );
        } else {
          plume.scale.set(1, 1, baseLength);
        }
      }
      const core = this.plumeCores[i];
      if (core) {
        core.visible = this.f35Afterburner || showPlumes;
        if (core.visible) {
          const coreFlicker = Math.sin(this.plumeTime * 17 + i * 1.7 + 1.4);
          const coreFlutter = Math.sin(this.plumeTime * 33 + i * 2.9 + 2.2);
          const coreWidth = 1 + coreFlicker * 0.025 + coreFlutter * 0.008;
          const baseLength = this.f35Afterburner ? 1.1 : 0.85 + afterburnerStage * 0.25;
          const scale = this.f35Afterburner ? f35InnerStage : 1;
          core.scale.set(
            coreWidth * scale,
            coreWidth * scale,
            baseLength * scale * (1 + coreFlicker * 0.035 + coreFlutter * 0.015)
          );
        }
      }
    }
    if (this.plumeMaterial instanceof THREE.ShaderMaterial) {
      this.plumeMaterial.uniforms["uTime"].value = this.plumeTime;
      this.plumeMaterial.uniforms["uOpacity"].value = this.f35Afterburner
        ? 0.58 * f35OuterStage * (1 + Math.sin(this.plumeTime * 19 + 0.7) * 0.2)
        : 0.48 + Math.sin(this.plumeTime * 25) * 0.02;
    }
    if (this.plumeCoreMaterial instanceof THREE.ShaderMaterial) {
      this.plumeCoreMaterial.uniforms["uTime"].value = this.plumeTime;
      this.plumeCoreMaterial.uniforms["uOpacity"].value =
        0.82 * f35InnerStage * (1 + Math.sin(this.plumeTime * 15 + 2.3) * 0.12);
    } else if (this.plumeCoreMaterial instanceof THREE.MeshBasicMaterial) {
      this.plumeCoreMaterial.opacity = 0.42 + Math.sin(this.plumeTime * 15 + 2.3) * 0.035;
    }
  }

  public get cameraDistance(): number {
    return Math.max(18, this.targetMaxDimensionMeters * 0.85);
  }

  public get cameraHeight(): number {
    return Math.max(5.5, this.targetMaxDimensionMeters * 0.2);
  }
}
