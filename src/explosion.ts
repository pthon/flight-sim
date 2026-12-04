import * as THREE from "three";

export class Explosion {
  private static readonly geometry = new THREE.IcosahedronGeometry(1, 1);
  public readonly group = new THREE.Group();
  private readonly flames: THREE.Mesh[] = [];
  private readonly smoke: THREE.Mesh[] = [];
  private readonly flameMaterial = new THREE.MeshBasicMaterial({
    color: 0xff8a16, transparent: true, depthWrite: false,
  });
  private readonly coreMaterial = new THREE.MeshBasicMaterial({
    color: 0xffe6a3, transparent: true, depthWrite: false,
  });
  private readonly smokeMaterial = new THREE.MeshBasicMaterial({
    color: 0x383330, transparent: true, opacity: 0.7, depthWrite: false,
  });
  private readonly light = new THREE.PointLight(0xff8b2e, 0, 500);
  private elapsed = 0;
  private size = 1;

  constructor(lightingEnabled = true) {
    this.light.visible = lightingEnabled;
    for (let i = 0; i < 22; i++) {
      const flame = new THREE.Mesh(Explosion.geometry, i === 0 ? this.coreMaterial : this.flameMaterial);
      this.flames.push(flame);
      this.group.add(flame);
    }
    for (let i = 0; i < 12; i++) {
      const smoke = new THREE.Mesh(Explosion.geometry, this.smokeMaterial);
      this.smoke.push(smoke);
      this.group.add(smoke);
    }
    this.group.add(this.light);
    this.group.visible = false;
  }

  public setLightingEnabled(enabled: boolean): void {
    this.light.visible = enabled;
  }

  public start(x: number, y: number, z: number, aircraftSize: number): void {
    this.group.position.set(x, y, z);
    this.size = Math.max(10, aircraftSize);
    this.elapsed = 0;
    this.group.visible = true;
    this.update(0);
  }

  public reset(): void {
    this.group.visible = false;
    this.light.intensity = 0;
  }

  public dispose(): void {
    this.reset();
    this.flameMaterial.dispose();
    this.coreMaterial.dispose();
    this.smokeMaterial.dispose();
  }

  public update(delta: number): void {
    if (!this.group.visible) return;
    this.elapsed += delta;
    const t = this.elapsed;
    const expansion = Math.min(1, t / 0.65);
    const fade = Math.max(0, 1 - Math.max(0, t - 0.8) / 1.4);
    this.flameMaterial.opacity = fade * 0.9;
    this.coreMaterial.opacity = Math.max(0, 1 - t / 0.8);
    this.smokeMaterial.opacity = Math.min(0.75, t * 1.5) * Math.max(0, 1 - Math.max(0, t - 2) / 3);
    this.light.intensity = 4000 * fade;
    this.flames.forEach((mesh, i) => {
      const angle = i * 2.399963;
      const spread = this.size * expansion * (0.25 + (i % 5) * 0.16);
      mesh.position.set(Math.cos(angle) * spread, (i % 4 - 1) * spread * 0.5, Math.sin(angle) * spread);
      mesh.scale.setScalar(this.size * (i === 0 ? 0.55 : 0.22 + (i % 3) * 0.06) * Math.max(0.05, expansion));
    });
    this.smoke.forEach((mesh, i) => {
      const angle = i * 2.399963;
      const spread = this.size * Math.min(1.5, t * 0.55) * (0.3 + i % 4 * 0.15);
      mesh.position.set(Math.cos(angle) * spread, this.size * (t * 0.4 + (i % 3) * 0.15), Math.sin(angle) * spread);
      mesh.scale.setScalar(this.size * (0.2 + i % 3 * 0.08) * Math.min(2, t + 0.1));
    });
    if (t >= 5) this.reset();
  }
}
