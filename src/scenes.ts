import * as THREE from "three";
import type { Sky } from "three/addons/objects/Sky.js";
import type { Water } from "three/addons/objects/Water.js";

export const DEFAULT_TIMERATE = 2;
export const SCENE_TIME_SAMPLING_RATE = 0.3;

export function randomSceneHour(random = Math.random): number {
  const value = random();
  if (!Number.isFinite(value) || value < 0 || value >= 1) {
    throw new RangeError("Random value must be in the range [0, 1)");
  }
  return Math.floor(value * 24);
}

export function advanceSceneHour(
  hour: number,
  elapsedRealSeconds: number,
  timerate = DEFAULT_TIMERATE
): number {
  if (
    !Number.isFinite(hour) ||
    !Number.isFinite(elapsedRealSeconds) ||
    elapsedRealSeconds < 0 ||
    !Number.isFinite(timerate) ||
    timerate < 0
  ) {
    throw new RangeError("Scene time, elapsed seconds, and timerate must be finite and non-negative");
  }
  return ((hour + elapsedRealSeconds * timerate / 60) % 24 + 24) % 24;
}

export function nightLightingFactor(hour: number): number {
  if (!Number.isFinite(hour)) throw new RangeError("Scene hour must be finite");
  const normalizedHour = ((hour % 24) + 24) % 24;
  return (1 + Math.cos((normalizedHour / 24) * Math.PI * 2)) / 2;
}

interface LightingTuning {
  elevation: number;
  azimuth: number;
  turbidity: number;
  rayleigh: number;
  mie: number;
  mieDirection: number;
  exposure: number;
  fog: number;
  fogDensity: number;
  sun: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
}

const LIGHTING_KEYFRAMES: readonly LightingTuning[] = [
  {
    elevation: -8, azimuth: 200, turbidity: 1.5, rayleigh: 0.25, mie: 0.0005,
    mieDirection: 0.7, exposure: 0.48, fog: 0x070d19, fogDensity: 0.000004,
    sun: 0x9ab3ff, sunIntensity: 1.1, hemiSky: 0x8798ba, hemiGround: 0x505878,
    hemiIntensity: 0.8,
  },
  {
    elevation: 14, azimuth: 110, turbidity: 4.5, rayleigh: 1.4, mie: 0.004,
    mieDirection: 0.82, exposure: 0.55, fog: 0x9cb8ce, fogDensity: 0.0000035,
    sun: 0xffdfb8, sunIntensity: 2.8, hemiSky: 0xcfe4f7, hemiGround: 0x2c3a47,
    hemiIntensity: 1.05,
  },
  {
    elevation: 62, azimuth: 180, turbidity: 2, rayleigh: 0.8, mie: 0.001,
    mieDirection: 0.8, exposure: 0.52, fog: 0x9bbbd0, fogDensity: 0.0000025,
    sun: 0xfffaf0, sunIntensity: 3.4, hemiSky: 0xdbeafe, hemiGround: 0x263646,
    hemiIntensity: 1.15,
  },
  {
    elevation: 4, azimuth: 255, turbidity: 8.5, rayleigh: 2.2, mie: 0.009,
    mieDirection: 0.88, exposure: 0.58, fog: 0xc47d58, fogDensity: 0.0000045,
    sun: 0xff9e5e, sunIntensity: 3, hemiSky: 0xf3b38f, hemiGround: 0x2a1e24,
    hemiIntensity: 0.9,
  },
];

function interpolateNumber(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}

function interpolateColor(from: number, to: number, amount: number): number {
  const red = Math.round(interpolateNumber((from >> 16) & 0xff, (to >> 16) & 0xff, amount));
  const green = Math.round(interpolateNumber((from >> 8) & 0xff, (to >> 8) & 0xff, amount));
  const blue = Math.round(interpolateNumber(from & 0xff, to & 0xff, amount));
  return (red << 16) | (green << 8) | blue;
}

function interpolateTuning(
  from: LightingTuning,
  to: LightingTuning,
  amount: number
): LightingTuning {
  return {
    elevation: interpolateNumber(from.elevation, to.elevation, amount),
    azimuth: interpolateNumber(from.azimuth, to.azimuth, amount),
    turbidity: interpolateNumber(from.turbidity, to.turbidity, amount),
    rayleigh: interpolateNumber(from.rayleigh, to.rayleigh, amount),
    mie: interpolateNumber(from.mie, to.mie, amount),
    mieDirection: interpolateNumber(from.mieDirection, to.mieDirection, amount),
    exposure: interpolateNumber(from.exposure, to.exposure, amount),
    fog: interpolateColor(from.fog, to.fog, amount),
    fogDensity: interpolateNumber(from.fogDensity, to.fogDensity, amount),
    sun: interpolateColor(from.sun, to.sun, amount),
    sunIntensity: interpolateNumber(from.sunIntensity, to.sunIntensity, amount),
    hemiSky: interpolateColor(from.hemiSky, to.hemiSky, amount),
    hemiGround: interpolateColor(from.hemiGround, to.hemiGround, amount),
    hemiIntensity: interpolateNumber(from.hemiIntensity, to.hemiIntensity, amount),
  };
}

function createStars(): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const count = 3000;
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const brightness = new Float32Array(count);
  let seed = 0x5a17;
  const random = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x1_0000_0000;
  };
  for (let i = 0; i < count; i++) {
    const y = random() * 2 - 1;
    const angle = random() * Math.PI * 2;
    const horizontal = Math.sqrt(1 - y * y);
    positions[i * 3] = 40_000 * horizontal * Math.cos(angle);
    positions[i * 3 + 1] = 40_000 * y;
    positions[i * 3 + 2] = 40_000 * horizontal * Math.sin(angle);
    brightness[i] = 0.45 + random() * 0.55;
    sizes[i] = 1.5 + Math.pow(random(), 3) * 2;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("starSize", new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute("brightness", new THREE.BufferAttribute(brightness, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: { opacity: { value: 0 }, pixelRatio: { value: 1 } },
    vertexShader: `
      attribute float starSize;
      attribute float brightness;
      uniform float pixelRatio;
      varying float vBrightness;
      void main() {
        vBrightness = brightness;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = starSize * pixelRatio;
      }
    `,
    fragmentShader: `
      uniform float opacity;
      varying float vBrightness;
      void main() {
        float glow = 1.0 - smoothstep(0.1, 0.5, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(0.86, 0.91, 1.0, opacity * vBrightness * glow);
      }
    `,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const stars = new THREE.Points(geometry, material);
  stars.frustumCulled = false;
  stars.visible = false;
  return stars;
}

export class SceneLightingController {
  private readonly skyDirection = new THREE.Vector3();
  private readonly backgroundColor = new THREE.Color();
  private readonly moonBackground = new THREE.Color(0x020307);
  private readonly earthFog = new THREE.FogExp2(0x9bbbd0, 0.0000025);
  private readonly stars = createStars();

  constructor(
    private renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly sky: Sky,
    private readonly ocean: Water,
    private readonly sunLight: THREE.DirectionalLight,
    private readonly hemiLight: THREE.HemisphereLight,
    private readonly sunDirection: THREE.Vector3
  ) {
    this.scene.add(this.stars);
  }

  public setRenderer(renderer: THREE.WebGLRenderer): void {
    this.renderer = renderer;
  }

  public positionStars(cameraPosition: THREE.Vector3, pixelRatio: number): void {
    this.stars.position.copy(cameraPosition);
    this.stars.material.uniforms["pixelRatio"].value = pixelRatio;
  }

  public applyTimeOfDay(hour: number, moon: boolean): void {
    const normalizedHour = ((hour % 24) + 24) % 24;
    const segment = Math.floor(normalizedHour / 6);
    const segmentStart = segment * 6;
    const tuning = interpolateTuning(
      LIGHTING_KEYFRAMES[segment],
      LIGHTING_KEYFRAMES[(segment + 1) % LIGHTING_KEYFRAMES.length],
      (normalizedHour - segmentStart) / 6
    );
    const azimuth = THREE.MathUtils.degToRad(tuning.azimuth);
    this.skyDirection.setFromSphericalCoords(
      1, THREE.MathUtils.degToRad(90 - tuning.elevation), azimuth
    );
    // At night the visible sun is below the horizon, but moonlight comes from above.
    const sunElevation = normalizedHour >= 18
      ? interpolateNumber(tuning.elevation, 35, (normalizedHour - 18) / 6)
      : normalizedHour < 6
        ? interpolateNumber(35, tuning.elevation, normalizedHour / 6)
        : tuning.elevation;
    this.sunDirection.setFromSphericalCoords(
      1, THREE.MathUtils.degToRad(90 - sunElevation), azimuth
    );

    const uniforms = this.sky.material.uniforms;
    uniforms["sunPosition"].value.copy(this.skyDirection);
    uniforms["turbidity"].value = tuning.turbidity;
    uniforms["rayleigh"].value = tuning.rayleigh;
    uniforms["mieCoefficient"].value = tuning.mie;
    uniforms["mieDirectionalG"].value = tuning.mieDirection;
    this.sky.visible = !moon;
    const starOpacity = THREE.MathUtils.smoothstep(-tuning.elevation, 1, 8);
    this.stars.material.uniforms["opacity"].value = starOpacity;
    this.stars.visible = starOpacity > 0;

    this.renderer.toneMappingExposure = tuning.exposure;
    this.backgroundColor.setHex(tuning.fog);
    this.earthFog.color.setHex(tuning.fog);
    this.earthFog.density = tuning.fogDensity;
    this.scene.background = moon ? this.moonBackground : this.backgroundColor;
    this.scene.fog = moon ? null : this.earthFog;
    this.sunLight.color.setHex(tuning.sun);
    this.sunLight.intensity = tuning.sunIntensity;
    this.hemiLight.color.setHex(tuning.hemiSky);
    this.hemiLight.groundColor.setHex(tuning.hemiGround);
    this.hemiLight.intensity = tuning.hemiIntensity;
    this.ocean.material.uniforms["sunDirection"].value.copy(this.sunDirection);
    this.ocean.material.uniforms["sunColor"].value.setHex(
      interpolateColor(tuning.sun, 0x223355, nightLightingFactor(normalizedHour))
    );
  }
}
