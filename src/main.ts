import { FlightSim } from "./sim";
import type { AircraftPresetId } from "./sim";
import { KeyboardStick } from "./input";
import { FlightRenderer } from "./renderer";
import { FighterHud } from "./hud";

const selectEl = document.getElementById("aircraft-select") as HTMLSelectElement;
const resetBtn = document.getElementById("reset-btn") as HTMLButtonElement;
const sceneCanvas = document.getElementById("scene") as HTMLCanvasElement;
const hudCanvas = document.getElementById("hud") as HTMLCanvasElement;

function currentPreset(): AircraftPresetId {
  return selectEl.value === "b52" ? "b52" : "f22";
}

const sim = new FlightSim(currentPreset());
const stick = new KeyboardStick(() => sim.setAircraft(currentPreset()));
const renderer = new FlightRenderer(sceneCanvas);
const hud = new FighterHud(hudCanvas);

renderer.setAircraftStyle(currentPreset());

selectEl.addEventListener("change", () => {
  const preset = currentPreset();
  sim.setAircraft(preset);
  renderer.setAircraftStyle(preset);
});

resetBtn.addEventListener("click", () => {
  sim.setAircraft(currentPreset());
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

  renderer.render(sim.snapshot);
  hud.draw(sim.snapshot);

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
