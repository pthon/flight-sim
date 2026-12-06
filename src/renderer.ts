import * as THREE from "three";
import { FlightVapor } from "./flightVapor";
import { Sky } from "three/addons/objects/Sky.js";
import { Water } from "three/addons/objects/Water.js";
import { AircraftRig } from "./aircraftRig";
import type { NetAircraftState } from "./net/lanChannel";
import type { AircraftConfig, AircraftPresetId } from "./aircraftConfig";
import type { CombatFrame } from "./combat";
import { CombatVisuals } from "./combatVisuals";
import type { CollisionWorld } from "./crash";
import { Explosion, type ExplosionStyle } from "./explosion";
import { calculateGunLead } from "./gunLead";
import type { ControlFrame } from "./input";
import { MapEnvironmentController, type MapPresetId, type MapStartPosition } from "./maps";
import {
  advanceSceneHour,
  SceneLightingController,
} from "./scenes";
import { SnapshotInterpolator } from "./snapshotInterpolation";

const GUN_AIM_DISTANCE = 10_000;

export type CameraMode = "aircraft" | "horizon" | "flight-path" | "flight-path-aircraft";

function isFlightPathMode(mode: CameraMode): boolean {
  return mode === "flight-path" || mode === "flight-path-aircraft";
}

export class FlightPathOrientation {
  private readonly orientation = new THREE.Quaternion();
  private readonly target = new THREE.Quaternion();
  private readonly direction = new THREE.Vector3();
  private readonly origin = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly aircraftUp = new THREE.Vector3();
  private readonly bankedOrientation = new THREE.Quaternion();
  private readonly matrix = new THREE.Matrix4();

  public reset(aircraftOrientation: THREE.Quaternion): void {
    this.orientation.copy(aircraftOrientation);
  }

  public update(
    velocity: THREE.Vector3,
    aircraftOrientation: THREE.Quaternion,
    deltaSeconds: number,
    followAircraftRoll = false
  ): THREE.Quaternion {
    if (velocity.lengthSq() < 1) {
      this.target.copy(aircraftOrientation);
    } else {
      this.direction.copy(velocity).normalize();
      this.matrix.lookAt(this.origin, this.direction, this.up);
      this.target.setFromRotationMatrix(this.matrix);
    }
    this.orientation.slerp(this.target, 1 - Math.exp(-3 * Math.max(0, deltaSeconds)));
    if (!followAircraftRoll) return this.orientation;

    this.direction.set(0, 0, -1).applyQuaternion(this.orientation);
    this.aircraftUp.set(0, 1, 0).applyQuaternion(aircraftOrientation);
    this.matrix.lookAt(this.origin, this.direction, this.aircraftUp);
    return this.bankedOrientation.setFromRotationMatrix(this.matrix);
  }
}

export function adjustCameraZoom(
  camera: THREE.PerspectiveCamera,
  deltaY: number,
  deltaMode: number,
  pageHeight: number
): number {
  const deltaPixels = deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? pageHeight : 1);
  let zoom = THREE.MathUtils.clamp(Math.round((camera.zoom - deltaPixels / 1000) * 1000) / 1000, 0.5, 4);
  if ((camera.zoom < 1 && zoom > 1) || (camera.zoom > 1 && zoom < 1)) zoom = 1;
  if (zoom !== camera.zoom) {
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
  }
  return zoom * 100;
}

export function applyFreeViewOrbit(
  offset: THREE.Vector3,
  lookTarget: THREE.Vector3,
  up: THREE.Vector3,
  aircraftOrientation: THREE.Quaternion,
  orbitRotation: THREE.Quaternion,
  inverseOrientation: THREE.Quaternion,
  cameraSide: number,
  yaw: number,
  pitch: number
): void {
  const halfYaw = yaw / 2;
  const halfPitch = -cameraSide * pitch / 2;
  const sinYaw = Math.sin(halfYaw);
  const cosYaw = Math.cos(halfYaw);
  const sinPitch = Math.sin(halfPitch);
  const cosPitch = Math.cos(halfPitch);
  orbitRotation.set(
    cosYaw * sinPitch, sinYaw * cosPitch, -sinYaw * sinPitch, cosYaw * cosPitch
  );
  offset.applyQuaternion(orbitRotation);
  lookTarget.applyQuaternion(orbitRotation);
  up.applyQuaternion(inverseOrientation.copy(aircraftOrientation).invert())
    .applyQuaternion(orbitRotation)
    .applyQuaternion(aircraftOrientation);
}

export function updateChaseCamera(
  camera: THREE.Camera,
  aircraftPosition: THREE.Vector3,
  aircraftOrientation: THREE.Quaternion,
  offset: THREE.Vector3,
  lookTarget: THREE.Vector3,
  orbitRotation: THREE.Quaternion,
  inverseOrientation: THREE.Quaternion,
  cameraSide: number,
  mode: CameraMode,
  followAlpha: number,
  freeView?: ControlFrame["freeView"]
): void {
  camera.up.set(0, 1, 0);
  if (mode === "aircraft" || mode === "flight-path-aircraft") camera.up.applyQuaternion(aircraftOrientation);
  if (freeView?.active) {
    applyFreeViewOrbit(
      offset, lookTarget, camera.up, aircraftOrientation,
      orbitRotation, inverseOrientation, cameraSide, freeView.yaw, freeView.pitch
    );
  }
  offset.applyQuaternion(aircraftOrientation).add(aircraftPosition);
  offset.y = Math.max(offset.y, 1.5);
  if (mode !== "horizon") camera.position.copy(offset);
  else camera.position.lerp(offset, followAlpha);
  lookTarget.applyQuaternion(aircraftOrientation).add(aircraftPosition);
  camera.lookAt(lookTarget);
}

export function gunAimWorldPoint(
  aircraftPosition: THREE.Vector3,
  aircraftOrientation: THREE.Quaternion,
  target: THREE.Vector3
): THREE.Vector3 {
  return target.set(0, 0, -GUN_AIM_DISTANCE).applyQuaternion(aircraftOrientation).add(aircraftPosition);
}

export function projectGunAim(
  camera: THREE.Camera,
  aircraftPosition: THREE.Vector3,
  aircraftOrientation: THREE.Quaternion
): { x: number; y: number } | null {
  const point = gunAimWorldPoint(aircraftPosition, aircraftOrientation, new THREE.Vector3())
    .project(camera);
  if (point.z < -1 || point.z > 1 || Math.abs(point.x) > 1 || Math.abs(point.y) > 1) return null;
  return { x: point.x, y: point.y };
}

export function projectGunLead(
  camera: THREE.Camera,
  aircraftPosition: THREE.Vector3,
  snapshot: Float64Array,
  combat: CombatFrame
): { x: number; y: number } | null {
  if (combat.gunCapacity <= 0 || combat.lockProgress < 1 || !combat.lockedTargetId) return null;
  const target = combat.enemies.find((enemy) => enemy.id === combat.lockedTargetId);
  if (!target) return null;
  const lead = calculateGunLead(snapshot, target);
  if (!lead) return null;
  const point = new THREE.Vector3(lead.x, lead.y, lead.z)
    .multiplyScalar(10_000)
    .add(aircraftPosition)
    .project(camera);
  if (point.z < -1 || point.z > 1 || Math.abs(point.x) > 1 || Math.abs(point.y) > 1) return null;
  return { x: point.x, y: point.y };
}

function createWaterNormals(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  let seed = 0x51f15e;
  const random = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x1_0000_0000;
  };
  const waves = Array.from({ length: 12 }, () => {
    const frequency = 1 + Math.floor(random() * 5);
    const angle = random() * Math.PI * 2;
    let kx = Math.round(Math.cos(angle) * frequency);
    let ky = Math.round(Math.sin(angle) * frequency);
    if (kx === 0 && ky === 0) kx = 1;
    return {
      kx,
      ky,
      phase: random() * Math.PI * 2,
      amplitude: 0.4 / (frequency * frequency),
    };
  });

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      let dx = 0;
      let dy = 0;
      for (const wave of waves) {
        const phase = wave.kx * u + wave.ky * v + wave.phase;
        const slope = wave.amplitude * Math.cos(phase) * 2 * Math.PI;
        dx += slope * wave.kx;
        dy += slope * wave.ky;
      }
      let nx = -dx * 0.05;
      let ny = -dy * 0.05;
      let nz = 1;
      const inverseLength = 1 / Math.hypot(nx, ny, nz);
      nx *= inverseLength;
      ny *= inverseLength;
      nz *= inverseLength;

      const offset = (y * size + x) * 4;
      data[offset] = Math.round((nx * 0.5 + 0.5) * 255);
      data[offset + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[offset + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[offset + 3] = 255;
    }
  }

  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export function configureWaterReflections(ocean: Water): (enabled: boolean) => void {
  const reflectionSample =
    "vec3 reflectionSample = vec3( texture2D( mirrorSampler, mirrorCoord.xy / mirrorCoord.w + distortion ) );";
  if (!ocean.material.fragmentShader.includes(reflectionSample)) {
    throw new Error("Water reflection shader is incompatible");
  }
  ocean.material.uniforms["reflectionsEnabled"] = { value: true };
  ocean.material.fragmentShader = ocean.material.fragmentShader
    .replace("uniform sampler2D mirrorSampler;", "uniform sampler2D mirrorSampler;\n\t\t\t\tuniform bool reflectionsEnabled;")
    .replace(reflectionSample,
      "vec3 reflectionSample = reflectionsEnabled ? vec3( texture2D( mirrorSampler, mirrorCoord.xy / mirrorCoord.w + distortion ) ) : mix( waterColor, sunColor, 0.2 );");
  const renderReflection = ocean.onBeforeRender;
  let enabled = true;
  ocean.onBeforeRender = (...args) => {
    if (enabled) renderReflection.apply(ocean, args);
    else ocean.material.uniforms["eye"].value.setFromMatrixPosition(args[2].matrixWorld);
  };
  return (value) => {
    enabled = value;
    ocean.material.uniforms["reflectionsEnabled"].value = value;
  };
}

export class FlightRenderer {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private rig: AircraftRig;
  private readonly remoteRig = new AircraftRig();
  private remotePositionInitialized = false;
  private readonly remotePosition = new THREE.Vector3();
  private readonly remoteOrientation = new THREE.Quaternion();
  private vapor: FlightVapor;
  private ocean: Water;
  private sky: Sky;
  private sunLight: THREE.DirectionalLight;
  private sunDirection = new THREE.Vector3();
  private sceneCtrl: SceneLightingController;
  private mapCtrl: MapEnvironmentController;
  private readonly explosion = new Explosion();
  private readonly warmupExplosion = new Explosion(false);
  private readonly combatVisuals = new CombatVisuals();
  private readonly snapshotInterpolator = new SnapshotInterpolator();
  private crashed = false;
  private sceneHour = 12;
  private mapPreset: MapPresetId = "carrier";
  private mapGeneration = 0;
  private aircraftGeneration = 0;
  private tmpQuat = new THREE.Quaternion();
  private tmpOrbitQuat = new THREE.Quaternion();
  private tmpInverseQuat = new THREE.Quaternion();
  private tmpOffset = new THREE.Vector3();
  private tmpLookTarget = new THREE.Vector3();
  private configs: Record<AircraftPresetId, AircraftConfig>;
  private view: "rear" | "front" = "rear";
  private cameraMode: CameraMode = "aircraft";
  private readonly flightPathOrientation = new FlightPathOrientation();
  private readonly cameraVelocity = new THREE.Vector3();
  private resolutionScale = 1;
  private antialias = true;
  private readonly setWaterReflections: (enabled: boolean) => void;

  constructor(canvas: HTMLCanvasElement, configs: Record<AircraftPresetId, AircraftConfig>) {
    this.configs = configs;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    const pixelRatioCap = window.matchMedia("(pointer: coarse)").matches ? 1.25 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, pixelRatioCap));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.5;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9bbbd0);
    this.scene.fog = new THREE.FogExp2(0x9bbbd0, 0.0000025);

    this.camera = new THREE.PerspectiveCamera(
      65,
      window.innerWidth / window.innerHeight,
      0.5,
      200_000
    );

    this.sky = new Sky();
    this.sky.scale.setScalar(100_000);
    this.scene.add(this.sky);
    const skyUniforms = this.sky.material.uniforms;
    skyUniforms["turbidity"].value = 2;
    skyUniforms["rayleigh"].value = 0.8;
    skyUniforms["mieCoefficient"].value = 0.001;
    skyUniforms["mieDirectionalG"].value = 0.8;
    skyUniforms["cloudCoverage"].value = 0.12;
    skyUniforms["cloudDensity"].value = 0.35;
    skyUniforms["cloudElevation"].value = 0.38;
    skyUniforms["cloudSpeed"].value = 0.00002;

    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x263646, 1.1);
    this.scene.add(hemi);
    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 3.2);
    this.sunLight.position.copy(this.sunDirection).multiplyScalar(100_000);
    this.sunLight.target.position.set(0, 0, 0);
    this.scene.add(this.sunLight, this.sunLight.target);

    const waterNormals = createWaterNormals();
    const oceanGeometry = new THREE.PlaneGeometry(400_000, 400_000);
    this.ocean = new Water(oceanGeometry, {
      textureWidth: 512,
      textureHeight: 512,
      waterNormals,
      sunDirection: this.sunDirection.clone().normalize(),
      sunColor: 0xffffff,
      waterColor: 0x062b3e,
      distortionScale: 3.7,
      fog: true,
    });
    this.ocean.rotation.x = -Math.PI / 2;
    this.ocean.material.uniforms["size"].value = 1;
    this.setWaterReflections = configureWaterReflections(this.ocean);
    this.scene.add(this.ocean);

    this.sceneCtrl = new SceneLightingController(
      this.renderer, this.scene, this.sky, this.ocean, this.sunLight, hemi, this.sunDirection
    );
    this.mapCtrl = new MapEnvironmentController(this.ocean);
    this.scene.add(this.mapCtrl.group);
    this.sceneCtrl.applyTimeOfDay(this.sceneHour, false);
    this.mapCtrl.onTimeOfDay(this.sceneHour);

    this.rig = new AircraftRig();
    this.vapor = new FlightVapor(this.rig.root);
    const vaporGeometry = this.rig.getVaporGeometry();
    this.vapor.configure(vaporGeometry.bounds, vaporGeometry.left, vaporGeometry.right);
    this.scene.add(this.rig.root, this.vapor.trail, this.explosion.group, this.combatVisuals.group);
    this.remoteRig.root.visible = false;
    this.scene.add(this.remoteRig.root);

    window.addEventListener("resize", () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  public async setAircraftPreset(preset: AircraftPresetId): Promise<void> {
    const generation = ++this.aircraftGeneration;
    const pending = this.rig.setPreset(this.configs[preset]);
    let geometry = this.rig.getVaporGeometry();
    this.vapor.configure(geometry.bounds, geometry.left, geometry.right);
    await pending;
    if (generation !== this.aircraftGeneration) return;
    geometry = this.rig.getVaporGeometry();
    this.vapor.configure(geometry.bounds, geometry.left, geometry.right);
  }

  public setRemoteAircraftPreset(preset: AircraftPresetId): Promise<void> {
    return this.remoteRig.setPreset(this.configs[preset]);
  }

  public hideRemoteAircraft(): void {
    this.remoteRig.root.visible = false;
    this.remotePositionInitialized = false;
  }

  public updateRemoteAircraft(state: NetAircraftState, deltaSeconds: number): void {
    const root = this.remoteRig.root;
    const position = this.remotePosition.set(state.x, state.y, state.z);
    const orientation = this.remoteOrientation.set(state.qx, state.qy, state.qz, state.qw).normalize();
    if (!this.remotePositionInitialized) {
      root.position.copy(position);
      root.quaternion.copy(orientation);
      this.remotePositionInitialized = true;
    } else {
      const alpha = 1 - Math.exp(-12 * Math.min(Math.max(deltaSeconds, 0), 0.1));
      root.position.lerp(position, alpha);
      root.quaternion.slerp(orientation, alpha);
    }
    root.visible = true;
    this.remoteRig.updateVisuals(0, 0, 0, state.throttle, deltaSeconds);
  }

  public setVaporEnabled(enabled: boolean): void {
    this.vapor.setEnabled(enabled);
  }

  public setEnemyExplosionLightingEnabled(enabled: boolean): void {
    this.combatVisuals.setEnemyExplosionLightingEnabled(enabled);
  }

  public setExplosionStyle(style: ExplosionStyle): void {
    this.explosion.setStyle(style);
    this.combatVisuals.setExplosionStyle(style);
  }

  public setResolutionScale(scale: number): void {
    if (!Number.isFinite(scale) || scale < 0.5 || scale > 1) {
      throw new RangeError("Render resolution scale must be between 0.5 and 1");
    }
    this.resolutionScale = scale;
    const pixelRatioCap = window.matchMedia("(pointer: coarse)").matches ? 1.25 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, pixelRatioCap) * scale);
  }

  public setAntialias(enabled: boolean): void {
    if (enabled === this.antialias) return;
    const oldRenderer = this.renderer;
    const oldCanvas = oldRenderer.domElement;
    const canvas = oldCanvas.cloneNode(false) as HTMLCanvasElement;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: enabled });
    renderer.toneMapping = oldRenderer.toneMapping;
    renderer.toneMappingExposure = oldRenderer.toneMappingExposure;
    const pixelRatioCap = window.matchMedia("(pointer: coarse)").matches ? 1.25 : 2;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, pixelRatioCap) * this.resolutionScale);
    renderer.setSize(window.innerWidth, window.innerHeight);
    oldCanvas.replaceWith(canvas);
    this.renderer = renderer;
    this.sceneCtrl.setRenderer(renderer);
    this.antialias = enabled;
    oldRenderer.dispose();
    oldRenderer.forceContextLoss();
  }

  public setWaterReflectionsEnabled(enabled: boolean): void {
    this.setWaterReflections(enabled);
  }

  public async loadCombatAircraft(): Promise<void> {
    this.combatVisuals.setEnemyModel(await this.rig.cloneModel(this.configs.f35c));
    this.combatVisuals.setSidewinderModel(await this.rig.cloneSidewinderModel(this.configs.f22));
    this.combatVisuals.setLrasmModel(await this.rig.cloneLrasmModel(this.configs.f35c));
  }

  public async prewarmCrashEffects(): Promise<void> {
    const renderer = this.renderer;
    const warmupScene = new THREE.Scene();
    warmupScene.add(new THREE.DirectionalLight(), new THREE.HemisphereLight());
    const warmupCamera = new THREE.PerspectiveCamera(65, 1, 0.1, 1000);
    warmupCamera.position.z = 100;
    warmupCamera.lookAt(0, 0, 0);
    const renderTarget = new THREE.WebGLRenderTarget(1, 1);
    this.warmupExplosion.start(0, 0, 0, this.configs.f22.targetMaxDimensionMeters);
    warmupScene.add(this.warmupExplosion.group);
    try {
      for (const style of ["realistic", "arcade"] as const) {
        this.warmupExplosion.setStyle(style);
        for (const fog of [null, new THREE.FogExp2(0, 0)]) {
          warmupScene.fog = fog;
          await renderer.compileAsync(warmupScene, warmupCamera);
          const previousRenderTarget = renderer.getRenderTarget();
          try {
            renderer.setRenderTarget(renderTarget);
            renderer.render(warmupScene, warmupCamera);
          } finally {
            renderer.setRenderTarget(previousRenderTarget);
          }
        }
      }
    } finally {
      warmupScene.remove(this.warmupExplosion.group);
      this.warmupExplosion.reset();
      renderTarget.dispose();
    }
  }

  public get collisionWorld(): CollisionWorld {
    return this.mapCtrl;
  }

  public startCrash(snap: Float64Array, aircraftSize: number): void {
    this.crashed = true;
    this.vapor.reset();
    this.rig.root.visible = false;
    this.explosion.start(snap[0], snap[1], snap[2], aircraftSize, snap[3], snap[4], snap[5]);
    this.tmpQuat.set(snap[7], snap[8], snap[9], snap[6]).normalize();
    const cameraSide = this.view === "rear" ? 1 : -1;
    this.tmpOffset.set(0, this.rig.cameraHeight * 1.8, this.rig.cameraDistance * 3 * cameraSide)
      .applyQuaternion(this.tmpQuat);
    this.camera.position.set(snap[0], snap[1], snap[2]).add(this.tmpOffset);
    this.camera.position.y = Math.max(this.camera.position.y, 1.5);
  }

  public resetCrash(): void {
    this.crashed = false;
    this.vapor.reset();
    this.combatVisuals.resetFlares();
    this.rig.root.visible = true;
    this.explosion.reset();
  }

  public setTimeOfDay(hour: number): void {
    if (!Number.isFinite(hour) || hour < 0 || hour > 23) {
      throw new RangeError("Time of day must be between 0 and 23");
    }
    this.sceneHour = hour;
    this.sceneCtrl.applyTimeOfDay(hour, this.mapPreset === "moon");
    this.mapCtrl.onTimeOfDay(hour);
  }

  public advanceSceneClock(elapsedRealSeconds: number, timerate: number): void {
    this.sceneHour = advanceSceneHour(this.sceneHour, elapsedRealSeconds, timerate);
  }

  public applyCurrentTimeOfDay(): number {
    this.sceneCtrl.applyTimeOfDay(this.sceneHour, this.mapPreset === "moon");
    this.mapCtrl.onTimeOfDay(this.sceneHour);
    return this.sceneHour;
  }

  public async setMapPreset(preset: MapPresetId): Promise<void> {
    const generation = ++this.mapGeneration;
    this.mapPreset = preset;
    if (preset === "moon") this.vapor.reset();
    await this.mapCtrl.setMap(preset, this.sceneHour);
    if (generation !== this.mapGeneration) return;
    this.sceneCtrl.applyTimeOfDay(this.sceneHour, preset === "moon");
  }

  public get startPosition(): MapStartPosition {
    return this.mapCtrl.startPosition;
  }

  public getStartPosition(out: MapStartPosition): MapStartPosition {
    return this.mapCtrl.getStartPosition(out);
  }

  public get carrierPosition(): { x: number; y: number; z: number } | undefined {
    return this.mapCtrl.carrierPosition;
  }

  public isOnCarrierDeck(x: number, z: number): boolean {
    return this.mapCtrl.isOnCarrierDeck(x, z);
  }

  public isOnCarrierLandingArea(x: number, z: number): boolean {
    return this.mapCtrl.isOnCarrierLandingArea(x, z);
  }

  public getCarrierPose() {
    return this.mapCtrl.getCarrierPose();
  }

  public advanceCarrier(deltaSeconds: number) {
    return this.mapCtrl.advanceCarrier(deltaSeconds);
  }

  public toggleView(): "rear" | "front" {
    this.view = this.view === "rear" ? "front" : "rear";
    return this.view;
  }

  public setCameraMode(mode: CameraMode): void {
    if (isFlightPathMode(mode) && !isFlightPathMode(this.cameraMode)) {
      this.flightPathOrientation.reset(this.rig.root.quaternion);
    }
    this.cameraMode = mode;
  }

  public getGunAimPoint(): { x: number; y: number } | null {
    return projectGunAim(this.camera, this.rig.root.position, this.rig.root.quaternion);
  }

  public adjustZoom(deltaY: number, deltaMode: number, pageHeight: number): number {
    return adjustCameraZoom(this.camera, deltaY, deltaMode, pageHeight);
  }

  public getGunLeadPoint(snapshot: Float64Array, combat: CombatFrame): { x: number; y: number } | null {
    return projectGunLead(this.camera, this.rig.root.position, snapshot, combat);
  }

  public render(
    snap: Float64Array,
    pitch = 0,
    roll = 0,
    yaw = 0,
    deltaSeconds = 1 / 60,
    freeView?: ControlFrame["freeView"],
    previousSnap?: Float64Array,
    interpolationAlpha = 1,
    combat?: CombatFrame,
    rearView = false
  ): void {
    const renderSnap = previousSnap
      ? this.snapshotInterpolator.interpolate(previousSnap, snap, interpolationAlpha)
      : snap;
    const x = renderSnap[0];
    const y = renderSnap[1];
    const z = renderSnap[2];
    const throttleEff = renderSnap[15];
    const frameDelta = Math.min(Math.max(deltaSeconds, 0), 0.05);

    this.tmpQuat.set(renderSnap[7], renderSnap[8], renderSnap[9], renderSnap[6]).normalize();
    this.rig.root.position.set(x, y, z);
    this.rig.root.quaternion.copy(this.tmpQuat);
    this.rig.updateVisuals(pitch, roll, yaw, throttleEff, frameDelta);
    if (!this.crashed) {
      this.vapor.update(frameDelta, renderSnap[11], renderSnap[13], y,
        this.mapPreset !== "moon", this.renderer.domElement.height);
    }
    if (combat) {
      this.mapCtrl.updateEnemyCarrier(
        combat.carrierBattle?.landingPractice ? undefined : combat.carrierBattle?.enemy, frameDelta
      );
      this.combatVisuals.update(combat, this.camera, frameDelta, this.renderer.domElement.height);
      this.rig.setMissilesRemaining(combat.ammo, combat.externalMissileAmmo, combat.externalSidewinderAmmo,
        combat.lrasmAmmo);
    }

    this.explosion.update(frameDelta);
    this.mapCtrl.update(x, z, frameDelta);
    if (this.sky.visible) this.sky.material.uniforms["time"].value += frameDelta;

    const cameraSide = this.view === "rear" && !rearView ? 1 : -1;
    const cameraHeight = this.rig.cameraHeight * (this.crashed ? 1.8 : 1);
    const cameraDistance = this.rig.cameraDistance * (this.crashed ? 3 : 1);
    this.tmpOffset.set(0, cameraHeight, cameraDistance * cameraSide);
    if (combat && combat.gunCapacity > 0 && cameraSide === 1 && !this.crashed &&
        !isFlightPathMode(this.cameraMode)) {
      this.tmpLookTarget.set(0, 0, -GUN_AIM_DISTANCE);
    } else {
      this.tmpLookTarget.set(0, 1, this.crashed ? 0 : -25 * cameraSide);
    }
    // Exponential damping keeps camera follow consistent across frame rates; 15/s matches ~0.22 at 60 FPS.
    const cameraFollowAlpha = 1 - Math.exp(-15 * frameDelta);
    const cameraOrientation = isFlightPathMode(this.cameraMode)
      ? this.flightPathOrientation.update(
        this.cameraVelocity.set(renderSnap[3], renderSnap[4], renderSnap[5]), this.tmpQuat, frameDelta,
        this.cameraMode === "flight-path-aircraft"
      )
      : this.tmpQuat;
    updateChaseCamera(
      this.camera, this.rig.root.position, cameraOrientation, this.tmpOffset, this.tmpLookTarget,
      this.tmpOrbitQuat, this.tmpInverseQuat, cameraSide, this.cameraMode,
      cameraFollowAlpha, freeView
    );

    const target = this.sunLight.target.position;
    target.set(x, y, z);
    this.sunLight.position.copy(target).addScaledVector(this.sunDirection, 100_000);
    this.sky.position.copy(this.camera.position);
    this.sceneCtrl.positionStars(this.camera.position, this.renderer.getPixelRatio());

    this.renderer.render(this.scene, this.camera);
  }
}
