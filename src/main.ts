import { AIRCRAFT_PRESET_IDS, loadAircraftConfigs } from "./aircraftConfig";
import type { AircraftPresetId } from "./aircraftConfig";
import { FighterHud } from "./hud";
import { KeyboardStick } from "./input";
import { FlightRenderer } from "./renderer";
import { FlightSim } from "./sim";

const selectEl = document.getElementById("aircraft-select") as HTMLSelectElement;
const resetBtn = document.getElementById("reset-btn") as HTMLButtonElement;
const sceneCanvas = document.getElementById("scene") as HTMLCanvasElement;
const hudCanvas = document.getElementById("hud") as HTMLCanvasElement;
const statusEl = document.getElementById("status") as HTMLDivElement;

function currentPreset(): AircraftPresetId {
  if (selectEl.value === "b52" || selectEl.value === "b2") {
    return selectEl.value;
  }
  return "f22";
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

  const sim = new FlightSim(configs.f22.physics);
  const stick = new KeyboardStick(() => sim.setAircraft(configs[currentPreset()].physics));
  const renderer = new FlightRenderer(sceneCanvas, configs);
  const hud = new FighterHud(hudCanvas);

  const initialPreset = currentPreset();
  void renderer
    .setAircraftPreset(initialPreset)
    .then(() => {
      if (currentPreset() === initialPreset) setStatus("");
    })
    .catch(showError);

  selectEl.addEventListener("change", () => {
    const preset = currentPreset();
    sim.setAircraft(configs[preset].physics);
    setStatus(`Loading ${configs[preset].displayName} model...`);
    void renderer
      .setAircraftPreset(preset)
      .then(() => {
        if (currentPreset() === preset) setStatus("");
      })
      .catch(showError);
  });

  resetBtn.addEventListener("click", () => {
    sim.setAircraft(configs[currentPreset()].physics);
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
    hud.draw(sim.snapshot);
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

void start().catch(showError);
