import * as THREE from "three";

const TRAIL_LIFETIME_SEC = 1.6;
const MAX_PUFFS = 384;
const PUFF_PAIRS_PER_SECOND = 110;

interface Puff {
  position: THREE.Vector3;
  age: number;
  strength: number;
  size: number;
}

function vaporMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { opacity: { value: 0 } },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vPositionView;
      void main() {
        vUv = uv;
        vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vPositionView = viewPosition.xyz;
        gl_Position = projectionMatrix * viewPosition;
      }
    `,
    fragmentShader: `
      uniform float opacity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vPositionView;
      void main() {
        float facing = abs(dot(normalize(vNormalView), normalize(-vPositionView)));
        float edge = 0.35 + 0.65 * pow(1.0 - facing, 1.5);
        float fade = smoothstep(0.0, 0.18, vUv.y) * (1.0 - smoothstep(0.72, 1.0, vUv.y));
        gl_FragColor = vec4(0.88, 0.94, 1.0, opacity * edge * fade);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

export class FlightVapor {
  public readonly trail = new THREE.Points();
  private readonly coneMaterial = vaporMaterial();
  private readonly cone = new THREE.Mesh(
    new THREE.ConeGeometry(1, 1, 48, 8, true),
    this.coneMaterial
  );
  private readonly sheetMaterial = new THREE.ShaderMaterial({
    uniforms: { opacity: { value: 0 } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float opacity;
      varying vec2 vUv;
      void main() {
        float d = length((vUv - 0.5) * 2.0);
        float fade = 1.0 - smoothstep(0.1, 1.0, d);
        gl_FragColor = vec4(0.88, 0.94, 1.0, opacity * fade * fade);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  private readonly sheets = [new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.sheetMaterial),
    new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.sheetMaterial)];
  private readonly positions = new Float32Array((MAX_PUFFS + 2) * 3);
  private readonly sizes = new Float32Array(MAX_PUFFS + 2);
  private readonly opacities = new Float32Array(MAX_PUFFS + 2);
  private readonly puffs: Puff[] = Array.from({ length: MAX_PUFFS }, () => ({
    position: new THREE.Vector3(), age: TRAIL_LIFETIME_SEC, strength: 0, size: 0,
  }));
  private readonly anchors = [new THREE.Vector3(), new THREE.Vector3()];
  private readonly previousAnchors = [new THREE.Vector3(), new THREE.Vector3()];
  private readonly currentAnchors = [new THREE.Vector3(), new THREE.Vector3()];
  private hasPreviousAnchors = false;
  private emitAccumulator = 0;
  private nextPuff = 0;
  private aircraftSize = 15;
  private coneOpacity = 0;
  private sheetOpacity = 0;
  private enabled = true;

  constructor(private readonly aircraft: THREE.Object3D) {
    this.cone.geometry.rotateX(-Math.PI / 2);
    this.cone.visible = false;
    this.aircraft.add(this.cone);
    for (const sheet of this.sheets) {
      sheet.rotation.x = -Math.PI / 2;
      sheet.visible = false;
      this.aircraft.add(sheet);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("size", new THREE.BufferAttribute(this.sizes, 1).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("opacity", new THREE.BufferAttribute(this.opacities, 1).setUsage(THREE.DynamicDrawUsage));
    this.trail.geometry = geometry;
    this.trail.material = new THREE.ShaderMaterial({
      uniforms: { viewportHeight: { value: 1 } },
      vertexShader: `
        attribute float size;
        attribute float opacity;
        uniform float viewportHeight;
        varying float vOpacity;
        void main() {
          vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * viewPosition;
          gl_PointSize = min(128.0, size * viewportHeight * projectionMatrix[1][1] / max(1.0, -viewPosition.z) * 0.5);
          vOpacity = opacity;
        }
      `,
      fragmentShader: `
        varying float vOpacity;
        void main() {
          float distanceFromCenter = length(gl_PointCoord - 0.5) * 2.0;
          float fade = 1.0 - smoothstep(0.05, 1.0, distanceFromCenter);
          gl_FragColor = vec4(0.9, 0.95, 1.0, vOpacity * fade * fade);
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
    });
    this.trail.frustumCulled = false;
  }

  public configure(bounds: THREE.Box3, left: THREE.Vector3, right: THREE.Vector3): void {
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    this.aircraftSize = Math.max(size.x, size.z);
    this.anchors[0].copy(left);
    this.anchors[1].copy(right);
    this.cone.scale.set(size.x * 0.38, size.y * 1.4, size.z * 0.7);
    this.cone.position.set(center.x, center.y, center.z - size.z * 0.12);
    for (let i = 0; i < this.sheets.length; i++) {
      const sheet = this.sheets[i];
      sheet.position.set(center.x + (i === 0 ? -1 : 1) * size.x * 0.23,
        center.y + size.y * 0.12, center.z);
      sheet.scale.set(size.x * 0.42, size.z * 0.5, 1);
    }
    this.reset();
  }

  public reset(): void {
    this.coneOpacity = 0;
    this.sheetOpacity = 0;
    this.coneMaterial.uniforms["opacity"].value = 0;
    this.sheetMaterial.uniforms["opacity"].value = 0;
    this.cone.visible = false;
    for (const sheet of this.sheets) sheet.visible = false;
    for (const puff of this.puffs) puff.age = TRAIL_LIFETIME_SEC;
    this.opacities.fill(0);
    this.trail.geometry.getAttribute("opacity").needsUpdate = true;
    this.hasPreviousAnchors = false;
    this.emitAccumulator = 0;
    this.nextPuff = 0;
  }

  public setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    if (!enabled) this.reset();
    this.trail.visible = enabled;
  }

  public update(
    dt: number, mach: number, gLoad: number, altitudeM: number, atmosphere: boolean, viewportHeight: number
  ): void {
    if (!this.enabled) return;
    const density = atmosphere ? Math.exp(-Math.max(0, altitudeM) / 12_000) : 0;
    const transonic = Math.max(0, 1 - Math.abs(mach - 1) / 0.18);
    const highG = THREE.MathUtils.clamp((gLoad - 3.5) / 5.5, 0, 1);
    const smoothing = 1 - Math.exp(-8 * dt);
    this.coneOpacity = THREE.MathUtils.lerp(this.coneOpacity, transonic * density * 0.32, smoothing);
    this.sheetOpacity = THREE.MathUtils.lerp(this.sheetOpacity, highG * density * 0.28, smoothing);
    this.coneMaterial.uniforms["opacity"].value = this.coneOpacity;
    this.sheetMaterial.uniforms["opacity"].value = this.sheetOpacity;
    this.cone.visible = this.coneOpacity > 0.005;
    for (const sheet of this.sheets) sheet.visible = this.sheetOpacity > 0.005;

    this.aircraft.updateWorldMatrix(true, false);
    for (let i = 0; i < 2; i++) {
      this.currentAnchors[i].copy(this.anchors[i]).applyMatrix4(this.aircraft.matrixWorld);
    }
    const strength = highG * density;
    if (strength > 0.01 && dt > 0 && this.hasPreviousAnchors) {
      const start = this.emitAccumulator;
      const rate = PUFF_PAIRS_PER_SECOND * Math.sqrt(strength);
      this.emitAccumulator += rate * dt;
      const count = Math.floor(this.emitAccumulator);
      this.emitAccumulator -= count;
      for (let i = 0; i < count; i++) {
        const fraction = Math.min(1, (i + 1 - start) / (rate * dt));
        for (let side = 0; side < 2; side++) {
          const puff = this.puffs[this.nextPuff];
          this.nextPuff = (this.nextPuff + 1) % MAX_PUFFS;
          puff.position.lerpVectors(this.previousAnchors[side], this.currentAnchors[side], fraction);
          puff.age = dt * (1 - fraction);
          puff.strength = strength;
          puff.size = this.aircraftSize * (0.12 + 0.06 * highG);
        }
      }
    } else if (strength <= 0.01) {
      this.emitAccumulator = 0;
    }
    for (let i = 0; i < 2; i++) this.previousAnchors[i].copy(this.currentAnchors[i]);
    this.hasPreviousAnchors = true;

    for (let i = 0; i < 2; i++) {
      const index = MAX_PUFFS + i;
      const anchor = this.currentAnchors[i];
      this.positions[index * 3] = anchor.x;
      this.positions[index * 3 + 1] = anchor.y;
      this.positions[index * 3 + 2] = anchor.z;
      this.sizes[index] = this.aircraftSize * (0.12 + 0.06 * highG);
      this.opacities[index] = strength * 0.3;
    }
    for (let i = 0; i < MAX_PUFFS; i++) {
      const puff = this.puffs[i];
      if (puff.age >= TRAIL_LIFETIME_SEC) continue;
      const progress = puff.age / TRAIL_LIFETIME_SEC;
      this.positions[i * 3] = puff.position.x;
      this.positions[i * 3 + 1] = puff.position.y;
      this.positions[i * 3 + 2] = puff.position.z;
      this.sizes[i] = puff.size * (1 + progress * 0.8);
      this.opacities[i] = puff.strength * 0.3 * (1 - progress) ** 2;
      puff.age += dt;
      if (puff.age >= TRAIL_LIFETIME_SEC) this.opacities[i] = 0;
    }
    this.trail.geometry.getAttribute("position").needsUpdate = true;
    this.trail.geometry.getAttribute("size").needsUpdate = true;
    this.trail.geometry.getAttribute("opacity").needsUpdate = true;
    (this.trail.material as THREE.ShaderMaterial).uniforms["viewportHeight"].value = viewportHeight;
  }
}
