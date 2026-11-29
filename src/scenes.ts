import * as THREE from "three";
import type { Sky } from "three/addons/objects/Sky.js";
import type { Water } from "three/addons/objects/Water.js";

export type ScenePresetId = "morning" | "noon" | "sunset" | "night";

interface SceneTuning {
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

const SCENES: Record<ScenePresetId, SceneTuning> = {
  morning: {
    elevation: 14, azimuth: 110, turbidity: 4.5, rayleigh: 1.4, mie: 0.004,
    mieDirection: 0.82, exposure: 0.55, fog: 0x9cb8ce, fogDensity: 0.0000035,
    sun: 0xffdfb8, sunIntensity: 2.8, hemiSky: 0xcfe4f7, hemiGround: 0x2c3a47,
    hemiIntensity: 1.05,
  },
  noon: {
    elevation: 62, azimuth: 180, turbidity: 2, rayleigh: 0.8, mie: 0.001,
    mieDirection: 0.8, exposure: 0.52, fog: 0x9bbbd0, fogDensity: 0.0000025,
    sun: 0xfffaf0, sunIntensity: 3.4, hemiSky: 0xdbeafe, hemiGround: 0x263646,
    hemiIntensity: 1.15,
  },
  sunset: {
    elevation: 4, azimuth: 255, turbidity: 8.5, rayleigh: 2.2, mie: 0.009,
    mieDirection: 0.88, exposure: 0.58, fog: 0xc47d58, fogDensity: 0.0000045,
    sun: 0xff9e5e, sunIntensity: 3, hemiSky: 0xf3b38f, hemiGround: 0x2a1e24,
    hemiIntensity: 0.9,
  },
  night: {
    elevation: -8, azimuth: 200, turbidity: 1.5, rayleigh: 0.25, mie: 0.0005,
    mieDirection: 0.7, exposure: 0.48, fog: 0x070d19, fogDensity: 0.000004,
    sun: 0x9ab3ff, sunIntensity: 1.1, hemiSky: 0x8798ba, hemiGround: 0x505878,
    hemiIntensity: 0.8,
  },
};

export class SceneLightingController {
  private readonly skyDirection = new THREE.Vector3();

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly sky: Sky,
    private readonly ocean: Water,
    private readonly sunLight: THREE.DirectionalLight,
    private readonly hemiLight: THREE.HemisphereLight,
    private readonly sunDirection: THREE.Vector3
  ) {}

  public applyScene(preset: ScenePresetId, moon: boolean): void {
    const tuning = SCENES[preset];
    const azimuth = THREE.MathUtils.degToRad(tuning.azimuth);
    this.skyDirection.setFromSphericalCoords(
      1, THREE.MathUtils.degToRad(90 - tuning.elevation), azimuth
    );
    // At night the visible sun is below the horizon, but moonlight comes from above.
    this.sunDirection.setFromSphericalCoords(
      1, THREE.MathUtils.degToRad(90 - (preset === "night" ? 35 : tuning.elevation)), azimuth
    );

    const uniforms = this.sky.material.uniforms;
    uniforms["sunPosition"].value.copy(this.skyDirection);
    uniforms["turbidity"].value = tuning.turbidity;
    uniforms["rayleigh"].value = tuning.rayleigh;
    uniforms["mieCoefficient"].value = tuning.mie;
    uniforms["mieDirectionalG"].value = tuning.mieDirection;
    this.sky.visible = !moon && preset !== "night";

    this.renderer.toneMappingExposure = tuning.exposure;
    this.scene.background = new THREE.Color(moon ? 0x020307 : tuning.fog);
    this.scene.fog = moon ? null : new THREE.FogExp2(tuning.fog, tuning.fogDensity);
    this.sunLight.color.setHex(tuning.sun);
    this.sunLight.intensity = tuning.sunIntensity;
    this.hemiLight.color.setHex(tuning.hemiSky);
    this.hemiLight.groundColor.setHex(tuning.hemiGround);
    this.hemiLight.intensity = tuning.hemiIntensity;
    this.ocean.material.uniforms["sunDirection"].value.copy(this.sunDirection);
    this.ocean.material.uniforms["sunColor"].value.setHex(
      preset === "night" ? 0x223355 : tuning.sun
    );
  }
}
