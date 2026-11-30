import { AIRCRAFT_PRESET_IDS, loadAircraftConfigs } from "./aircraftConfig";
import type { AircraftPresetId } from "./aircraftConfig";
import { getStartCompatibilityError } from "./aircraftCompatibility";
import { SIMULATION_FEATURES } from "./features";
import { AircraftAudio } from "./aircraftAudio";
import { CrashDetector } from "./crash";
import { CombatAudio } from "./combatAudio";
import { CombatSystem } from "./combat";
import { ExplosionAudio } from "./explosionAudio";
import { FighterHud } from "./hud";
import { KeyboardStick } from "./input";
import type { MapPresetId } from "./maps";
import { FlightRenderer } from "./renderer";
import type { ScenePresetId } from "./scenes";
import { BTN_MISSILE_FIRE, FlightSim, type StartMode } from "./sim";
import { SoundtrackAudio } from "./soundtrackAudio";
import { StallAudio } from "./stallAudio";

interface FullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface FullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

const selectEl = document.getElementById("aircraft-select") as HTMLSelectElement;
const startModeEl = document.getElementById("start-mode") as HTMLSelectElement;
const sceneSelectEl = document.getElementById("scene-select") as HTMLSelectElement;
const mapSelectEl = document.getElementById("map-select") as HTMLSelectElement;
const settingsBtn = document.getElementById("settings-btn") as HTMLButtonElement;
const settingsPanel = document.getElementById("settings-panel") as HTMLDivElement;
const helpToggle = document.getElementById("help-toggle") as HTMLButtonElement;
const helpPanel = document.getElementById("help") as HTMLDivElement;
const mouseControlStatus = document.getElementById("mouse-control-enabled") as HTMLSpanElement;
const mouseControlButton = document.getElementById("mouse-control-btn") as HTMLButtonElement;
const resetBtn = document.getElementById("reset-btn") as HTMLButtonElement;
const viewBtn = document.getElementById("view-btn") as HTMLButtonElement;
const audioBtn = document.getElementById("audio-btn") as HTMLButtonElement;
const mobileAudioBtn = document.getElementById("mobile-audio-btn") as HTMLButtonElement;
const mobileFullscreenBtn = document.getElementById("mobile-fullscreen-btn") as HTMLButtonElement;
const audioMixEl = document.getElementById("audio-mix") as HTMLInputElement;
const audioMixValueEl = document.getElementById("audio-mix-value") as HTMLOutputElement;
const touchStickEl = document.getElementById("touch-stick") as HTMLDivElement;
const afterburnerBtn = document.getElementById("afterburner-btn") as HTMLButtonElement;
const touchThrottleEl = document.getElementById("touch-throttle") as HTMLInputElement;
const sceneCanvas = document.getElementById("scene") as HTMLCanvasElement;
const hudCanvas = document.getElementById("hud") as HTMLCanvasElement;
const statusEl = document.getElementById("status") as HTMLDivElement;
const crashOverlay = document.getElementById("crash-overlay") as HTMLDivElement;
const crashRestartBtn = crashOverlay.querySelector("button") as HTMLButtonElement;

function currentPreset(): AircraftPresetId {
  return AIRCRAFT_PRESET_IDS.find((id) => id === selectEl.value) ?? "f22";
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
  if (value === "ocean" || value === "island" || value === "manhattan" || value === "moon" ||
      value === "carrier") return value;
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
  mobileAudioBtn.setAttribute("aria-pressed", String(enabled));
  const label = enabled ? "Mute sound" : "Enable sound";
  mobileAudioBtn.setAttribute("aria-label", label);
  mobileAudioBtn.title = label;
}

function setSettingsOpen(open: boolean): void {
  settingsPanel.hidden = !open;
  settingsBtn.setAttribute("aria-expanded", String(open));
}

function setHelpOpen(open: boolean): void {
  helpPanel.classList.toggle("collapsed", !open);
  helpPanel.setAttribute("aria-hidden", String(!open));
  helpToggle.setAttribute("aria-expanded", String(open));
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

  let lastValidAircraft = currentPreset();
  let lastValidStartMode = currentStartMode();
  let lastValidMap = currentMap();

  function validateSelection(): boolean {
    const error = getStartCompatibilityError(
      configs[currentPreset()],
      currentMap(),
      currentStartMode(),
      SIMULATION_FEATURES
    );
    if (!error) return true;

    selectEl.value = lastValidAircraft;
    startModeEl.value = lastValidStartMode;
    mapSelectEl.value = lastValidMap;
    setStatus(error, true);
    return false;
  }

  function rememberSelection(): void {
    lastValidAircraft = currentPreset();
    lastValidStartMode = currentStartMode();
    lastValidMap = currentMap();
  }

  const sim = new FlightSim(configs.f22.physics, currentStartMode());
  const combat = new CombatSystem();
  const renderer = new FlightRenderer(sceneCanvas, configs);
  renderer.setScenePreset(currentScene());
  await renderer.setMapPreset(currentMap());
  await renderer.loadCombatAircraft();
  sim.setAircraft(configs.f22.physics, currentStartMode(), renderer.startPosition);
  const hud = new FighterHud(hudCanvas);
  const stallAudio = new StallAudio(showError);
  const combatAudio = new CombatAudio(showError);
  const explosionAudio = new ExplosionAudio(showError);
  const aircraftAudio = new AircraftAudio((error) => {
    showError(error);
  });
  const soundtrackAudio = new SoundtrackAudio((error) => {
    showError(error);
  });
  let audioEnabled = true;
  let crashed = false;
  combat.reset(sim.snapshot, Boolean(configs[currentPreset()].missiles));
  let previousCombatAudioFrame = combat.getFrame(sim.snapshot);
  const crashDetector = new CrashDetector();
  const previous = new Float64Array(sim.snapshot.length);
  crashDetector.reset(sim.snapshot);
  previous.set(sim.snapshot);
  const isTouchDevice = window.matchMedia("(pointer: coarse)").matches;
  let syncTouchThrottle = (_value: number): void => {};

  function resetFlight(): void {
    if (!validateSelection()) return;
    explosionAudio.stop();
    sim.setAircraft(configs[currentPreset()].physics, currentStartMode(), renderer.startPosition);
    combat.reset(sim.snapshot, Boolean(configs[currentPreset()].missiles));
    previousCombatAudioFrame = combat.getFrame(sim.snapshot);
    combatAudio.setIncoming(false);
    previous.set(sim.snapshot);
    crashDetector.reset(sim.snapshot);
    crashed = false;
    renderer.resetCrash();
    crashOverlay.classList.remove("active");
    crashOverlay.setAttribute("aria-hidden", "true");
    crashRestartBtn.tabIndex = -1;
    hudCanvas.style.visibility = "";
    if (isTouchDevice) {
      touchThrottleEl.value = String(Math.round(sim.snapshot[14] * 100));
      syncTouchThrottle(sim.snapshot[14]);
    }
    if (audioEnabled) void aircraftAudio.setEnabled(true).catch(showError);
  }

  function triggerCrash(): void {
    if (crashed) return;
    crashed = true;
    renderer.startCrash(sim.snapshot, configs[currentPreset()].targetMaxDimensionMeters);
    explosionAudio.play();
    crashOverlay.classList.add("active");
    crashOverlay.setAttribute("aria-hidden", "false");
    crashRestartBtn.tabIndex = 0;
    hudCanvas.style.visibility = "hidden";
    stallAudio.setStalled(false);
    combatAudio.setIncoming(false);
    void aircraftAudio.setEnabled(false).catch(showError);
  }
  const stick = new KeyboardStick(
    resetFlight,
    sceneCanvas,
    (enabled) => {
      mouseControlStatus.hidden = !enabled;
      mouseControlButton.textContent = `Mouse control: ${enabled ? "On" : "Off"} (M)`;
    },
    {
      stick: touchStickEl,
      afterburner: afterburnerBtn,
      throttle: touchThrottleEl,
    }
  );
  syncTouchThrottle = (value) => stick.setTouchThrottle(value);
  if (isTouchDevice) {
    touchThrottleEl.value = String(Math.round(sim.snapshot[14] * 100));
    stick.setTouchThrottle(sim.snapshot[14]);
  }
  let helpTimeout: number | undefined;

  function showHelpTemporarily(): void {
    setHelpOpen(true);
    if (helpTimeout !== undefined) window.clearTimeout(helpTimeout);
    helpTimeout = window.setTimeout(() => {
      setHelpOpen(false);
      helpTimeout = undefined;
    }, 5000);
  }

  settingsBtn.addEventListener("click", () => {
    setSettingsOpen(settingsPanel.hasAttribute("hidden"));
  });

  const fullscreenDocument = document as FullscreenDocument;
  const fullscreenElement = document.documentElement as FullscreenElement;
  function updateFullscreenButton(): void {
    const active = Boolean(
      fullscreenDocument.fullscreenElement ?? fullscreenDocument.webkitFullscreenElement
    );
    mobileFullscreenBtn.setAttribute("aria-pressed", String(active));
    mobileFullscreenBtn.setAttribute("aria-label", active ? "Exit fullscreen" : "Enter fullscreen");
    mobileFullscreenBtn.title = active ? "Exit fullscreen" : "Enter fullscreen";
  }

  async function toggleFullscreen(): Promise<void> {
    if (fullscreenDocument.fullscreenElement || fullscreenDocument.webkitFullscreenElement) {
      const exitFullscreen = fullscreenDocument.exitFullscreen?.bind(fullscreenDocument) ??
        fullscreenDocument.webkitExitFullscreen?.bind(fullscreenDocument);
      if (!exitFullscreen) throw new Error("Exiting fullscreen is not supported by this browser");
      await exitFullscreen();
      return;
    }

    const requestFullscreen = fullscreenElement.requestFullscreen?.bind(fullscreenElement) ??
      fullscreenElement.webkitRequestFullscreen?.bind(fullscreenElement);
    if (!requestFullscreen) throw new Error("Fullscreen is not supported by this browser");
    await requestFullscreen();
  }

  mobileFullscreenBtn.addEventListener("click", () => {
    void toggleFullscreen().catch(showError);
  });
  document.addEventListener("fullscreenchange", updateFullscreenButton);
  document.addEventListener("webkitfullscreenchange", updateFullscreenButton);
  updateFullscreenButton();

  mouseControlButton.addEventListener("click", () => stick.toggleMouseControl());

  helpToggle.addEventListener("click", () => {
    if (helpPanel.classList.contains("collapsed")) showHelpTemporarily();
    else {
      setHelpOpen(false);
      if (helpTimeout !== undefined) window.clearTimeout(helpTimeout);
      helpTimeout = undefined;
    }
  });

  window.addEventListener("keydown", (event) => {
    const target = event.target;
    if (
      event.code === "KeyH" &&
      !event.repeat &&
      !(target instanceof HTMLInputElement) &&
      !(target instanceof HTMLSelectElement) &&
      !(target instanceof HTMLTextAreaElement) &&
      !(target instanceof HTMLElement && target.isContentEditable)
    ) {
      if (helpPanel.classList.contains("collapsed")) showHelpTemporarily();
      else {
        setHelpOpen(false);
        if (helpTimeout !== undefined) window.clearTimeout(helpTimeout);
        helpTimeout = undefined;
      }
    }
  });

  showHelpTemporarily();

  const initialMix = Number(audioMixEl.value);
  aircraftAudio.setMix(initialMix);
  soundtrackAudio.setMix(initialMix);
  stallAudio.setMix(initialMix);
  combatAudio.setMix(initialMix);
  explosionAudio.setMix(initialMix);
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
    if (!validateSelection()) return;
    rememberSelection();
    const preset = currentPreset();
    resetFlight();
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

  startModeEl.addEventListener("change", () => {
    if (!validateSelection()) return;
    rememberSelection();
    setStatus("");
  });

  sceneSelectEl.addEventListener("change", () => renderer.setScenePreset(currentScene()));
  mapSelectEl.addEventListener("change", () => {
    if (!validateSelection()) return;
    rememberSelection();
    if (currentMap() === "carrier") setStatus("Loading aircraft carrier...");
    void renderer
      .setMapPreset(currentMap())
      .then(() => {
        resetFlight();
        setStatus("");
      })
      .catch(showError);
  });

  resetBtn.addEventListener("click", resetFlight);
  crashOverlay.addEventListener("click", () => {
    if (crashed) resetFlight();
  });

  viewBtn.addEventListener("click", () => {
    const view = renderer.toggleView();
    viewBtn.textContent = view === "rear" ? "View: Rear" : "View: Front";
    viewBtn.setAttribute("aria-pressed", String(view === "front"));
  });

  function toggleAudio(): void {
    audioEnabled = !audioEnabled;
    updateAudioButton(audioEnabled);
    stallAudio.setEnabled(audioEnabled);
    combatAudio.setEnabled(audioEnabled);
    explosionAudio.setEnabled(audioEnabled);
    void aircraftAudio
      .setEnabled(audioEnabled && !crashed)
      .catch(showError);
    void soundtrackAudio.setEnabled(audioEnabled).catch(showError);
  }

  audioBtn.addEventListener("click", toggleAudio);
  mobileAudioBtn.addEventListener("click", toggleAudio);

  audioMixEl.addEventListener("input", () => {
    const mix = Number(audioMixEl.value);
    aircraftAudio.setMix(mix);
    soundtrackAudio.setMix(mix);
    stallAudio.setMix(mix);
    combatAudio.setMix(mix);
    explosionAudio.setMix(mix);
    audioMixValueEl.value = String(mix);
  });

  const fixedDt = 1 / 120;
  let accumulator = 0;
  let lastTime = performance.now();
  let pendingMouseFire = false;

  function frame(now: number): void {
    const rawDt = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;
    accumulator += rawDt;

    const ctrl = stick.sample(rawDt);
    pendingMouseFire ||= ctrl.mouseFireRequested;
    while (accumulator >= fixedDt) {
      if (!crashed) {
        previous.set(sim.snapshot);
        const world = renderer.collisionWorld;
        const groundHeight = world.groundHeight(previous[0], previous[2]);
        sim.step(fixedDt, ctrl.buttons, ctrl, groundHeight, ctrl.throttle);
        const combatButtons = ctrl.buttons | (pendingMouseFire ? BTN_MISSILE_FIRE : 0);
        combat.step(fixedDt, sim.snapshot, combatButtons, (x, z) => world.groundHeight(x, z));
        pendingMouseFire = false;
        const aircraftSize = configs[currentPreset()].targetMaxDimensionMeters;
        const contact = crashDetector.check(
          previous, sim.snapshot, world, aircraftSize * 0.35, sim.verticalSpeedBeforeContact
        );
        if (contact === "landed") {
          sim.settleOnGround(world.groundHeight(sim.snapshot[0], sim.snapshot[2]));
        } else if (contact === "crash") {
          triggerCrash();
        } else if (combat.isPlayerDestroyed) {
          triggerCrash();
        }
      }
      accumulator -= fixedDt;
    }
    if (crashed) pendingMouseFire = false;

    const combatFrame = combat.getFrame(sim.snapshot);
    if (!crashed) {
      if (
        combatFrame.lockProgress >= 1 &&
        (previousCombatAudioFrame.lockProgress < 1 ||
          combatFrame.lockedTargetId !== previousCombatAudioFrame.lockedTargetId)
      ) {
        combatAudio.playLockAcquired();
      }
      if (combatFrame.missileLaunchCount > previousCombatAudioFrame.missileLaunchCount) {
        combatAudio.playMissileLaunch();
      }
      if (combatFrame.nearMissCount > previousCombatAudioFrame.nearMissCount) {
        combatAudio.playMissileNearMiss();
      }
      if (combatFrame.flareDropCount > previousCombatAudioFrame.flareDropCount) {
        combatAudio.playFlare();
      }
      if (combatFrame.score > previousCombatAudioFrame.score) {
        explosionAudio.playEnemyHit();
      }
    }
    previousCombatAudioFrame = combatFrame;
    combatAudio.setIncoming(!crashed && combatFrame.nearestThreatDistM !== null);
    renderer.render(
      sim.snapshot,
      ctrl.pitch,
      ctrl.roll,
      ctrl.yaw,
      rawDt,
      ctrl.freeView,
      crashed ? sim.snapshot : previous,
      crashed ? 1 : accumulator / fixedDt,
      combatFrame
    );
    if (!crashed) {
      stallAudio.setStalled(sim.stalled);
      hud.draw(sim.snapshot, sim.stalled, now, combatFrame);
    }
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

void start().catch(showError);
