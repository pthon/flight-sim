import * as THREE from "three";
import { AircraftRig } from "./aircraftRig";
import type { AircraftConfig, AircraftPresetId } from "./aircraftConfig";

export class FlightRenderer {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private rig: AircraftRig;
  private gridHelper: THREE.GridHelper;
  private tmpQuat = new THREE.Quaternion();
  private tmpOffset = new THREE.Vector3();
  private tmpDesiredPos = new THREE.Vector3();
  private tmpLookTarget = new THREE.Vector3();
  private configs: Record<AircraftPresetId, AircraftConfig>;

  constructor(canvas: HTMLCanvasElement, configs: Record<AircraftPresetId, AircraftConfig>) {
    this.configs = configs;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x163859);
    this.scene.fog = new THREE.FogExp2(0x163859, 0.000045);

    this.camera = new THREE.PerspectiveCamera(
      65,
      window.innerWidth / window.innerHeight,
      0.5,
      60_000
    );

    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 1.3);
    this.scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffffff, 1.8);
    dir.position.set(1200, 2500, 1000);
    this.scene.add(dir);

    this.gridHelper = new THREE.GridHelper(24_000, 120, 0x3b82f6, 0x1e3a5f);
    this.scene.add(this.gridHelper);

    const runway = new THREE.Mesh(
      new THREE.BoxGeometry(60, 0.5, 2500),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 })
    );
    runway.position.set(0, 0.25, 0);
    this.scene.add(runway);

    this.rig = new AircraftRig();
    this.scene.add(this.rig.root);

    window.addEventListener("resize", () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  public async setAircraftPreset(preset: AircraftPresetId): Promise<void> {
    await this.rig.setPreset(this.configs[preset]);
  }

  public render(snap: Float64Array, pitch = 0, roll = 0, yaw = 0): void {
    const x = snap[0];
    const y = snap[1];
    const z = snap[2];
    const throttleEff = snap[15];
    const afterburner = snap[16] > 0.5;

    this.tmpQuat.set(snap[7], snap[8], snap[9], snap[6]).normalize();
    this.rig.root.position.set(x, y, z);
    this.rig.root.quaternion.copy(this.tmpQuat);
    this.rig.updateVisuals(pitch, roll, yaw, throttleEff, afterburner);

    this.gridHelper.position.x = Math.round(x / 200) * 200;
    this.gridHelper.position.z = Math.round(z / 200) * 200;

    this.tmpOffset
      .set(0, this.rig.cameraHeight, this.rig.cameraDistance)
      .applyQuaternion(this.tmpQuat);
    this.tmpDesiredPos.set(x, y, z).add(this.tmpOffset);
    if (this.tmpDesiredPos.y < 1.5) this.tmpDesiredPos.y = 1.5;

    this.camera.position.lerp(this.tmpDesiredPos, 0.22);
    this.tmpLookTarget.set(0, 1, -25).applyQuaternion(this.tmpQuat).add(this.rig.root.position);
    this.camera.lookAt(this.tmpLookTarget);

    this.renderer.render(this.scene, this.camera);
  }
}
