import * as THREE from "three";

const SMOKE_COUNT = 32;
const FIRE_COUNT = 28;
const DEBRIS_COUNT = 20;
const PARTICLE_COUNT = SMOKE_COUNT + FIRE_COUNT + DEBRIS_COUNT;

export type ExplosionStyle = "realistic" | "arcade";

interface ArcadeExplosion {
  group: THREE.Group;
  flames: THREE.Mesh[];
  smoke: THREE.Mesh[];
  flameMaterial: THREE.MeshBasicMaterial;
  coreMaterial: THREE.MeshBasicMaterial;
  smokeMaterial: THREE.MeshBasicMaterial;
}

function noiseHash(a: number, b: number): number {
  let value = Math.imul(a, 374761393) + Math.imul(b, 668265263);
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
}

function noise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const top = THREE.MathUtils.lerp(noiseHash(ix, iy), noiseHash(ix + 1, iy), sx);
  const bottom = THREE.MathUtils.lerp(noiseHash(ix, iy + 1), noiseHash(ix + 1, iy + 1), sx);
  return THREE.MathUtils.lerp(top, bottom, sy);
}

function createParticleTexture(): THREE.DataTexture {
  const size = 128;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size * 2 - 1;
      const v = (y + 0.5) / size * 2 - 1;
      const turbulence = noise(x / 32, y / 32) * 0.5 + noise(x / 16, y / 16) * 0.25
        + noise(x / 8, y / 8) * 0.15 + noise(x / 4, y / 4) * 0.1;
      const radius = Math.hypot(u, v);
      const edge = Math.max(0, Math.min(1, (1 - radius + (turbulence - 0.5) * 0.7) * 5));
      const border = Math.max(0, Math.min(1, (1 - radius) * 8));
      const alpha = edge * border * (0.25 + turbulence * 0.75);
      const offset = (y * size + x) * 4;
      pixels[offset] = Math.round(turbulence * 255);
      pixels[offset + 1] = pixels[offset + 2] = 255;
      pixels[offset + 3] = Math.round(alpha * 255);
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function random(index: number, salt: number): number {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

export class Explosion {
  private static readonly arcadeGeometry = new THREE.IcosahedronGeometry(1, 1);
  private static readonly texture = createParticleTexture();
  private static readonly material = new THREE.ShaderMaterial({
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      particleTexture: { value: Explosion.texture },
    },
    vertexShader: `
      attribute vec3 particlePosition;
      attribute float particleSize;
      attribute vec3 particleColor;
      attribute float particleOpacity;
      attribute float particleAngle;
      varying vec2 vParticleUv;
      varying vec3 vParticleColor;
      varying float vParticleOpacity;
      #include <fog_pars_vertex>
      void main() {
        float c = cos(particleAngle);
        float s = sin(particleAngle);
        vParticleUv = mat2(c, -s, s, c) * (uv - 0.5) + 0.5;
        vParticleColor = particleColor;
        vParticleOpacity = particleOpacity;
        vec4 mvPosition = modelViewMatrix * vec4(particlePosition, 1.0);
        mvPosition.xy += position.xy * particleSize;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      uniform sampler2D particleTexture;
      varying vec2 vParticleUv;
      varying vec3 vParticleColor;
      varying float vParticleOpacity;
      #include <fog_pars_fragment>
      void main() {
        vec4 texel = texture2D(particleTexture, vParticleUv);
        float alpha = texel.a * vParticleOpacity;
        if (alpha < 0.01) discard;
        float detail = mix(0.65, 1.35, texel.r);
        gl_FragColor = vec4(vParticleColor * detail, alpha);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    fog: true,
    toneMapped: false,
  });

  public readonly group = new THREE.Group();
  private readonly positions = new Float32Array(PARTICLE_COUNT * 3);
  private readonly sizes = new Float32Array(PARTICLE_COUNT);
  private readonly colors = new Float32Array(PARTICLE_COUNT * 3);
  private readonly opacities = new Float32Array(PARTICLE_COUNT);
  private readonly angles = new Float32Array(PARTICLE_COUNT);
  private readonly seeds = new Float32Array(PARTICLE_COUNT * 5);
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly dynamicAttributes: THREE.InstancedBufferAttribute[];
  private readonly particles: THREE.Mesh;
  private arcade: ArcadeExplosion | null = null;
  private style: ExplosionStyle = "realistic";
  private readonly light = new THREE.PointLight(0xff8b2e, 0, 500);
  private elapsed = 0;
  private size = 1;
  private vx = 0;
  private vy = 0;
  private vz = 0;

  constructor(lightingEnabled = true) {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geometry.setIndex(quad.getIndex()!.clone());
    this.geometry.setAttribute("position", quad.getAttribute("position").clone());
    this.geometry.setAttribute("uv", quad.getAttribute("uv").clone());
    quad.dispose();
    this.dynamicAttributes = [
      new THREE.InstancedBufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage),
      new THREE.InstancedBufferAttribute(this.sizes, 1).setUsage(THREE.DynamicDrawUsage),
      new THREE.InstancedBufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage),
      new THREE.InstancedBufferAttribute(this.opacities, 1).setUsage(THREE.DynamicDrawUsage),
    ];
    this.geometry.setAttribute("particlePosition", this.dynamicAttributes[0]);
    this.geometry.setAttribute("particleSize", this.dynamicAttributes[1]);
    this.geometry.setAttribute("particleColor", this.dynamicAttributes[2]);
    this.geometry.setAttribute("particleOpacity", this.dynamicAttributes[3]);
    this.geometry.setAttribute("particleAngle", new THREE.InstancedBufferAttribute(this.angles, 1));
    this.geometry.instanceCount = PARTICLE_COUNT;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      for (let j = 0; j < 5; j++) this.seeds[i * 5 + j] = random(i + 1, j + 1);
      this.angles[i] = this.seeds[i * 5 + 3] * Math.PI * 2;
    }
    this.particles = new THREE.Mesh(this.geometry, Explosion.material);
    this.particles.frustumCulled = false;
    this.light.visible = lightingEnabled;
    this.group.add(this.particles, this.light);
    this.group.visible = false;
  }

  public setLightingEnabled(enabled: boolean): void {
    this.light.visible = enabled;
  }

  public setStyle(style: ExplosionStyle): void {
    if (style === this.style) return;
    if (style === "arcade" && !this.arcade) {
      const group = new THREE.Group();
      const flameMaterial = new THREE.MeshBasicMaterial({
        color: 0xff8a16, transparent: true, depthWrite: false,
      });
      const coreMaterial = new THREE.MeshBasicMaterial({
        color: 0xffe6a3, transparent: true, depthWrite: false,
      });
      const smokeMaterial = new THREE.MeshBasicMaterial({
        color: 0x383330, transparent: true, opacity: 0.7, depthWrite: false,
      });
      const flames: THREE.Mesh[] = [];
      const smoke: THREE.Mesh[] = [];
      for (let i = 0; i < 22; i++) {
        const flame = new THREE.Mesh(Explosion.arcadeGeometry, i === 0 ? coreMaterial : flameMaterial);
        flames.push(flame);
        group.add(flame);
      }
      for (let i = 0; i < 12; i++) {
        const puff = new THREE.Mesh(Explosion.arcadeGeometry, smokeMaterial);
        smoke.push(puff);
        group.add(puff);
      }
      this.arcade = { group, flames, smoke, flameMaterial, coreMaterial, smokeMaterial };
      this.group.add(group);
    }
    this.style = style;
    this.particles.visible = style === "realistic";
    if (this.arcade) this.arcade.group.visible = style === "arcade";
    this.update(0);
  }

  public start(x: number, y: number, z: number, aircraftSize: number, vx = 0, vy = 0, vz = 0): void {
    this.group.position.set(x, y, z);
    this.size = Math.max(10, aircraftSize);
    this.vx = vx;
    this.vy = vy;
    this.vz = vz;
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
    this.geometry.dispose();
    this.arcade?.flameMaterial.dispose();
    this.arcade?.coreMaterial.dispose();
    this.arcade?.smokeMaterial.dispose();
  }

  public update(delta: number): void {
    if (!this.group.visible) return;
    this.elapsed += delta;
    const t = this.elapsed;
    if (this.style === "arcade" && this.arcade) {
      const { flames, smoke, flameMaterial, coreMaterial, smokeMaterial } = this.arcade;
      const expansion = Math.min(1, t / 0.65);
      const fade = Math.max(0, 1 - Math.max(0, t - 0.8) / 1.4);
      flameMaterial.opacity = fade * 0.9;
      coreMaterial.opacity = Math.max(0, 1 - t / 0.8);
      smokeMaterial.opacity = Math.min(0.75, t * 1.5) * Math.max(0, 1 - Math.max(0, t - 2) / 3);
      this.light.intensity = 4000 * fade;
      for (let i = 0; i < flames.length; i++) {
        const mesh = flames[i];
        const angle = i * 2.399963;
        const spread = this.size * expansion * (0.25 + (i % 5) * 0.16);
        mesh.position.set(Math.cos(angle) * spread, (i % 4 - 1) * spread * 0.5, Math.sin(angle) * spread);
        mesh.scale.setScalar(this.size * (i === 0 ? 0.55 : 0.22 + (i % 3) * 0.06) * Math.max(0.05, expansion));
      }
      for (let i = 0; i < smoke.length; i++) {
        const mesh = smoke[i];
        const angle = i * 2.399963;
        const spread = this.size * Math.min(1.5, t * 0.55) * (0.3 + i % 4 * 0.15);
        mesh.position.set(Math.cos(angle) * spread, this.size * (t * 0.4 + (i % 3) * 0.15), Math.sin(angle) * spread);
        mesh.scale.setScalar(this.size * (0.2 + i % 3 * 0.08) * Math.min(2, t + 0.1));
      }
      if (t >= 5) this.reset();
      return;
    }
    const size = this.size * 1.25;
    const fireFade = Math.max(0, 1 - Math.max(0, t - 0.3) / 1.8);
    this.light.intensity = 4000 * fireFade;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const s = i * 5;
      const p = i * 3;
      const a = this.seeds[s];
      const b = this.seeds[s + 1];
      const c = this.seeds[s + 2];
      const angle = a * Math.PI * 2;
      const dx = Math.cos(angle) * (0.4 + b * 0.6);
      const dy = (c - 0.4) * 1.4;
      const dz = Math.sin(angle) * (0.4 + b * 0.6);
      let travel: number;
      let spread: number;
      if (i < SMOKE_COUNT) {
        const delay = (i / SMOKE_COUNT) * 1.25;
        const age = Math.max(0, t - delay);
        travel = Math.min(delay, t) * 0.28;
        spread = size * (0.25 + age * 0.55);
        this.sizes[i] = size * (1.0 + age * 0.9) * (0.7 + b * 0.6);
        const shade = 0.035 + c * 0.09 + Math.min(age, 3) * 0.012;
        this.colors[p] = shade * 1.08;
        this.colors[p + 1] = shade;
        this.colors[p + 2] = shade * 0.95;
        this.opacities[i] = t >= delay ? Math.min(0.7, age * 1.4) * Math.min(1, (5 - t) / 1.5) : 0;
        this.positions[p + 1] = this.vy * travel + dy * spread + age * size * 0.18;
      } else if (i < SMOKE_COUNT + FIRE_COUNT) {
        travel = Math.min(t, 0.65) * 0.28;
        spread = size * Math.min(1.3, t * 1.7) * (0.2 + b * 0.8);
        this.sizes[i] = size * (0.55 + c * 0.8) * Math.min(1, 0.12 + t * 3);
        const flicker = 0.75 + 0.25 * Math.sin(t * (14 + b * 10) + a * 30);
        this.colors[p] = 1;
        this.colors[p + 1] = Math.max(0.08, (0.38 + c * 0.6) * fireFade);
        this.colors[p + 2] = Math.max(0.01, (0.09 + b * 0.35) * fireFade);
        this.opacities[i] = fireFade * flicker;
        if (i === SMOKE_COUNT) {
          this.sizes[i] = size * (0.5 + Math.min(t * 3, 1));
          this.colors[p + 1] = 0.9;
          this.colors[p + 2] = 0.7;
          this.opacities[i] = Math.max(0, 1 - t / 0.2);
        }
        this.positions[p + 1] = this.vy * travel + dy * spread;
      } else {
        travel = Math.min(t, 1.2) * 0.5;
        spread = size * t * (1.1 + b * 1.6);
        this.sizes[i] = size * (0.025 + c * 0.065);
        this.colors[p] = 0.3 + fireFade * 0.7;
        this.colors[p + 1] = 0.12 + fireFade * 0.4;
        this.colors[p + 2] = 0.04;
        this.opacities[i] = Math.max(0, 1 - t / (1.5 + c * 2));
        this.positions[p + 1] = this.vy * travel + dy * spread - 4.9 * t * t;
      }
      this.positions[p] = this.vx * travel + dx * spread;
      this.positions[p + 2] = this.vz * travel + dz * spread;
    }
    for (const attribute of this.dynamicAttributes) attribute.needsUpdate = true;
    if (t >= 5) this.reset();
  }
}
