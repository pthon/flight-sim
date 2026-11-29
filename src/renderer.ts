import * as THREE from "three";
import type { AircraftPresetId } from "./sim";

export class FlightRenderer {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private jetGroup: THREE.Group;
  private plumeMesh: THREE.Mesh;
  private gridHelper: THREE.GridHelper;
  private tmpQuat = new THREE.Quaternion();
  private tmpOffset = new THREE.Vector3();
  private tmpDesiredPos = new THREE.Vector3();
  private tmpLookTarget = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement) {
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

    this.jetGroup = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.5,
      roughness: 0.35,
    });

    const fuse = new THREE.Mesh(new THREE.ConeGeometry(1.1, 14, 6), hullMat);
    fuse.rotation.x = -Math.PI / 2;
    this.jetGroup.add(fuse);

    const wing = new THREE.Mesh(new THREE.BoxGeometry(12, 0.2, 4.2), hullMat);
    wing.position.set(0, -0.1, 1.5);
    this.jetGroup.add(wing);

    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.8, 2.2), hullMat);
    tail.position.set(0, 1.2, 4.5);
    this.jetGroup.add(tail);

    const plumeGeo = new THREE.ConeGeometry(0.75, 5.5, 12);
    plumeGeo.rotateX(Math.PI / 2);
    this.plumeMesh = new THREE.Mesh(
      plumeGeo,
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85 })
    );
    this.plumeMesh.position.set(0, 0, 9.5);
    this.plumeMesh.visible = false;
    this.jetGroup.add(this.plumeMesh);
    this.scene.add(this.jetGroup);

    window.addEventListener("resize", () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  public setAircraftStyle(preset: AircraftPresetId): void {
    const scale = preset === "b52" ? 2.4 : 1;
    this.jetGroup.scale.set(scale, scale, scale);
  }

  public render(snap: Float64Array): void {
    const x = snap[0];
    const y = snap[1];
    const z = snap[2];
    const throttleEff = snap[15];
    const afterburner = snap[16] > 0.5;

    this.tmpQuat.set(snap[7], snap[8], snap[9], snap[6]).normalize();
    this.jetGroup.position.set(x, y, z);
    this.jetGroup.quaternion.copy(this.tmpQuat);

    this.plumeMesh.visible = afterburner && throttleEff > 0.85;
    if (this.plumeMesh.visible) {
      this.plumeMesh.scale.set(1, 1, 0.7 + throttleEff * 0.9);
    }

    const gridSnap = 200;
    this.gridHelper.position.x = Math.round(x / gridSnap) * gridSnap;
    this.gridHelper.position.z = Math.round(z / gridSnap) * gridSnap;

    this.tmpOffset.set(0, 5.5, 18).applyQuaternion(this.tmpQuat);
    this.tmpDesiredPos.set(x, y, z).add(this.tmpOffset);
    if (this.tmpDesiredPos.y < 1.5) this.tmpDesiredPos.y = 1.5;

    this.camera.position.lerp(this.tmpDesiredPos, 0.22);
    this.tmpLookTarget.set(0, 1, -25).applyQuaternion(this.tmpQuat).add(this.jetGroup.position);
    this.camera.lookAt(this.tmpLookTarget);

    this.renderer.render(this.scene, this.camera);
  }
}
