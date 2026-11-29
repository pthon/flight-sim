import { AIRCRAFT_PRESET_IDS, loadAircraftConfigs } from "./aircraftConfig";
import type { AircraftPresetId } from "./aircraftConfig";
import { AircraftAudio } from "./aircraftAudio";
import { FighterHud } from "./hud";
import { KeyboardStick } from "./input";
import type { MapPresetId } from "./maps";
import { FlightRenderer } from "./renderer";
import type { ScenePresetId } from "./scenes";
import { FlightSim, type StartMode } from "./sim";
import { SoundtrackAudio } from "./soundtrackAudio";
import { StallAudio } from "./stallAudio";

const selectEl = document.getElementById("aircraft-select") as HTMLSelectElement;
const startModeEl = document.getElementById("start-mode") as HTMLSelectElement;
const sceneSelectEl = document.getElementById("scene-select") as HTMLSelectElement;
const mapSelectEl = document.getElementById("map-select") as HTMLSelectElement;
const resetBtn = document.getElementById("reset-btn") as HTMLButtonElement;
const viewBtn = document.getElementById("view-btn") as HTMLButtonElement;
const audioBtn = document.getElementById("audio-btn") as HTMLButtonElement;
const audioMixEl = document.getElementById("audio-mix") as HTMLInputElement;
const audioMixValueEl = document.getElementById("audio-mix-value") as HTMLOutputElement;
const sceneCanvas = document.getElementById("scene") as HTMLCanvasElement;
const hudCanvas = document.getElementById("hud") as HTMLCanvasElement;
const statusEl = document.getElementById("status") as HTMLDivElement;

function currentPreset(): AircraftPresetId {
  if (selectEl.value === "b52" || selectEl.value === "b2") {
    return selectEl.value;
  }
  return "f22";
}

function currentStartMode(): StartMode {
  if (startModeEl.value === "fl350" || startModeEl.value === "fl100") {
    return startModeEl.value;
  }
  return "ground";
}

function currentScene(): ScenePresetId {
  const value = sceneSelectEl.value;
  if (value === "morning" || value === "noon" || value === "sunset" || value === "night") return value;
  throw new Error(`Unknown scene: ${value}`);
}

function currentMap(): MapPresetId {
  const value = mapSelectEl.value;
  if (value === "ocean" || value === "island" || value === "manhattan" || value === "moon") return value;
  throw new Error(`Unknown map: ${value}`);
}

function setStatus(message: string, isError = false): void {
  statusEl.textContent = message;
  statusEl.hidden = message.length === 0;
  statusEl.classList.toggle("error", isError);
}

function showError(error: unknown): void {
  console.error(error);
  const message = error instanceof Error ? error.message : String(error);
  setStatus(message, true);
}

function updateAudioButton(enabled: boolean): void {
  audioBtn.textContent = enabled ? "Sound: On" : "Sound: Off";
  audioBtn.setAttribute("aria-pressed", String(enabled));
}

async function start(): Promise<void> {
  setStatus("Loading aircraft configuration...");
  const configs = await loadAircraftConfigs();

  selectEl.replaceChildren(
    ...AIRCRAFT_PRESET_IDS.map((id) => {
      const option = document.createElement("option");
      option.value = id;
      option.textContent = configs[id].displayName;
      return option;
    })
  );
  selectEl.value = "f22";

  const sim = new FlightSim(configs.f22.physics, currentStartMode());
  const stick = new KeyboardStick(() =>
    sim.setAircraft(configs[currentPreset()].physics, currentStartMode())
  );
  const renderer = new FlightRenderer(sceneCanvas, configs);
  renderer.setScenePreset(currentScene());
  renderer.setMapPreset(currentMap());
  const hud = new FighterHud(hudCanvas);
  const stallAudio = new StallAudio(showError);
  let aircraftAudio: AircraftAudio | undefined;
  aircraftAudio = new AircraftAudio((error) => {
    showError(error);
  });
  let soundtrackAudio: SoundtrackAudio | undefined;
  soundtrackAudio = new SoundtrackAudio((error) => {
    showError(error);
  });
  let audioEnabled = true;
  const initialMix = Number(audioMixEl.value);
  aircraftAudio.setMix(initialMix);
  soundtrackAudio.setMix(initialMix);
  stallAudio.setMix(initialMix);
  audioMixValueEl.value = String(initialMix);
  updateAudioButton(audioEnabled);

  const initialPreset = currentPreset();
  void aircraftAudio
    .setAircraft(initialPreset)
    .catch(showError);
  void soundtrackAudio.setEnabled(audioEnabled).catch(showError);
  void renderer
    .setAircraftPreset(initialPreset)
    .then(() => {
      if (currentPreset() === initialPreset) setStatus("");
    })
    .catch(showError);

  selectEl.addEventListener("change", () => {
    const preset = currentPreset();
    sim.setAircraft(configs[preset].physics, currentStartMode());
    void aircraftAudio
      .setAircraft(preset)
      .catch(showError);
    setStatus(`Loading ${configs[preset].displayName} model...`);
    void renderer
      .setAircraftPreset(preset)
      .then(() => {
        if (currentPreset() === preset) setStatus("");
      })
      .catch(showError);
  });

  sceneSelectEl.addEventListener("change", () => renderer.setScenePreset(currentScene()));
  mapSelectEl.addEventListener("change", () => renderer.setMapPreset(currentMap()));

  resetBtn.addEventListener("click", () => {
    sim.setAircraft(configs[currentPreset()].physics, currentStartMode());
  });

  viewBtn.addEventListener("click", () => {
    const view = renderer.toggleView();
    viewBtn.textContent = view === "rear" ? "View: Rear" : "View: Front";
    viewBtn.setAttribute("aria-pressed", String(view === "front"));
  });

  audioBtn.addEventListener("click", () => {
    audioEnabled = !audioEnabled;
    updateAudioButton(audioEnabled);
    stallAudio.setEnabled(audioEnabled);
    void aircraftAudio
      .setEnabled(audioEnabled)
      .catch(showError);
    void soundtrackAudio.setEnabled(audioEnabled).catch(showError);
  });

  audioMixEl.addEventListener("input", () => {
    const mix = Number(audioMixEl.value);
    aircraftAudio.setMix(mix);
    soundtrackAudio.setMix(mix);
    stallAudio.setMix(mix);
    audioMixValueEl.value = String(mix);
  });

  const fixedDt = 1 / 120;
  let accumulator = 0;
  let lastTime = performance.now();

  function frame(now: number): void {
    const rawDt = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;
    accumulator += rawDt;

    const ctrl = stick.sample(rawDt);
    while (accumulator >= fixedDt) {
      sim.step(fixedDt, ctrl.buttons, ctrl.pitch, ctrl.roll, ctrl.yaw);
      accumulator -= fixedDt;
    }

    renderer.render(sim.snapshot, ctrl.pitch, ctrl.roll, ctrl.yaw, rawDt);
    stallAudio.setStalled(sim.stalled);
    hud.draw(sim.snapshot, sim.stalled, now);
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

void start().catch(showError);
