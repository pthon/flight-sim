import { AIRCRAFT_PRESET_IDS, getAircraftConfigs } from "./aircraftConfig";
import type { AircraftPresetId } from "./aircraftConfig";
import { getStartCompatibilityError } from "./aircraftCompatibility";
import { AircraftAudio } from "./aircraftAudio";
import { AudioManager } from "./audio/AudioManager";
import { CrashDetector } from "./crash";
import { CombatAudio } from "./combatAudio";
import { CombatSystem, createCombatFrameBuffer, getExternalStoresDragAreaM2, getStoresMassKg } from "./combat";
import type { CarrierRecoveryCheckpoint } from "./combat";
import { ExplosionAudio } from "./explosionAudio";
import { FighterHud } from "./hud";
import { FrameRateCounter } from "./frameRate";
import type { MissionHudMessage, ResupplyHudData } from "./hud";
import { setFlightUnloadGuard } from "./flightUnloadGuard";
import { FlightSession, type FlightWorld } from "./flightSession";
import {
  getCombatLoadout, parseAircraftPreset, parseBoundedNumber, parseLoadoutMode,
  parseMapPreset, parseStartMode, type FlightSelection, type LoadoutMode,
} from "./flightSettings";
import { createMousePointerLock, installFlightShortcuts, KeyboardStick, PendingStepInput } from "./input";
import type { MapPresetId } from "./maps";
import { FlightRenderer } from "./renderer";
import {
  DEFAULT_TIMERATE,
  randomSceneHour,
  SCENE_TIME_SAMPLING_RATE,
} from "./scenes";
import { FlightSim } from "./sim";
import { ResupplyPassDetector } from "./resupply";
import { DEFAULT_MISSION } from "./mission";
import { SIMULATION_FEATURES } from "./features";
import { SoundtrackAudio } from "./soundtrackAudio";
import { StallAudio } from "./stallAudio";
import { MissionAudio } from "./missionAudio";
import { RadioChatterAudio } from "./radioChatterAudio";
import { LanFlightLink, type NetAircraftState } from "./net/lanChannel";

interface FullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface FullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

type LanState =
  | { kind: "disconnected" }
  | { kind: "signaling"; link: LanFlightLink; role: "host" | "joiner" }
  | { kind: "waiting-answer"; link: LanFlightLink }
  | { kind: "accepting-answer"; link: LanFlightLink }
  | { kind: "waiting-connection"; link: LanFlightLink }
  | { kind: "connected"; link: LanFlightLink };

type FlightState = { kind: "flying" } | { kind: "paused"; since: number } |
  { kind: "crashed" } | { kind: "completed" } | { kind: "failed" };

const DEFAULT_AIRCRAFT_PRESET: AircraftPresetId = "f35c";

const selectEl = document.getElementById("aircraft-select") as HTMLSelectElement;
const missionSelectEl = document.getElementById("mission-select") as HTMLSelectElement;
const loadoutEl = document.getElementById("loadout-select") as HTMLSelectElement;
const loadoutLabel = document.getElementById("loadout-label") as HTMLLabelElement;
const startModeEl = document.getElementById("start-mode") as HTMLSelectElement;
const timeOfDayInput = document.getElementById("time-of-day") as HTMLInputElement;
const timeOfDayClock = document.getElementById("time-of-day-clock") as HTMLOutputElement;
const timerateInput = document.getElementById("timerate") as HTMLInputElement;
const sceneUpdateIntervalInput = document.getElementById("scene-update-interval") as HTMLInputElement;
const renderResolutionEl = document.getElementById("render-resolution") as HTMLSelectElement;
const antialiasBtn = document.getElementById("antialias-btn") as HTMLButtonElement;
const waterReflectionsBtn = document.getElementById("water-reflections-btn") as HTMLButtonElement;
const cameraModeEl = document.getElementById("camera-mode") as HTMLSelectElement;
const explosionStyleToggle = document.getElementById("explosion-style") as HTMLInputElement;
const enemyExplosionLightingBtn = document.getElementById("enemy-explosion-lighting-btn") as HTMLButtonElement;
const fpsBtn = document.getElementById("fps-btn") as HTMLButtonElement;
const mapSelectEl = document.getElementById("map-select") as HTMLSelectElement;
const missionMenuBtn = document.getElementById("mission-menu-btn") as HTMLButtonElement;
const missionPanel = document.getElementById("mission-panel") as HTMLDivElement;
const graphicsMenuBtn = document.getElementById("graphics-menu-btn") as HTMLButtonElement;
const graphicsPanel = document.getElementById("graphics-panel") as HTMLDivElement;
const audioMenuBtn = document.getElementById("audio-menu-btn") as HTMLButtonElement;
const audioPanel = document.getElementById("audio-panel") as HTMLDivElement;
const multiplayerMenuBtn = document.getElementById("multiplayer-menu-btn") as HTMLButtonElement;
const multiplayerPanel = document.getElementById("multiplayer-panel") as HTMLDivElement;
const lanHostBtn = document.getElementById("lan-host") as HTMLButtonElement;
const lanJoinBtn = document.getElementById("lan-join") as HTMLButtonElement;
const lanAcceptBtn = document.getElementById("lan-accept") as HTMLButtonElement;
const lanDisconnectBtn = document.getElementById("lan-disconnect") as HTMLButtonElement;
const lanInput = document.getElementById("lan-input") as HTMLTextAreaElement;
const lanOutput = document.getElementById("lan-output") as HTMLTextAreaElement;
const lanStatus = document.getElementById("lan-status") as HTMLDivElement;
const musicTrackNameEl = document.getElementById("music-track-name") as HTMLDivElement;
const musicPreviousBtn = document.getElementById("music-previous-btn") as HTMLButtonElement;
const musicPlayBtn = document.getElementById("music-play-btn") as HTMLButtonElement;
const musicNextBtn = document.getElementById("music-next-btn") as HTMLButtonElement;
const helpToggle = document.getElementById("help-toggle") as HTMLButtonElement;
const helpPanel = document.getElementById("help") as HTMLDivElement;
const mouseControlStatus = document.getElementById("mouse-control-enabled") as HTMLSpanElement;
const mouseControlButton = document.getElementById("mouse-control-btn") as HTMLButtonElement;
const resetBtn = document.getElementById("reset-btn") as HTMLButtonElement;
const enemiesBtn = document.getElementById("enemies-btn") as HTMLButtonElement;
const crazyModeBtn = document.getElementById("crazy-mode-btn") as HTMLButtonElement;
const missileAssistBtn = document.getElementById("missile-assist-btn") as HTMLButtonElement;
const gunHitRadiusEl = document.getElementById("gun-hit-radius") as HTMLSelectElement;
const vaporEffectsBtn = document.getElementById("vapor-effects-btn") as HTMLButtonElement;
const viewBtn = document.getElementById("view-btn") as HTMLButtonElement;
const audioBtn = document.getElementById("audio-btn") as HTMLButtonElement;
const radioBtn = document.getElementById("radio-btn") as HTMLButtonElement;
const mobileAudioBtn = document.getElementById("mobile-audio-btn") as HTMLButtonElement;
const mobileFireBtn = document.getElementById("mobile-fire-btn") as HTMLButtonElement;
const mobileGunBtn = document.getElementById("mobile-gun-btn") as HTMLButtonElement;
const mobileFlareBtn = document.getElementById("mobile-flare-btn") as HTMLButtonElement;
const mobileTargetBtn = document.getElementById("mobile-target-btn") as HTMLButtonElement;
const mobileFullscreenBtn = document.getElementById("mobile-fullscreen-btn") as HTMLButtonElement;
const fullscreenBtn = document.getElementById("fullscreen-btn") as HTMLButtonElement;
const audioMixEl = document.getElementById("audio-mix") as HTMLInputElement;
const audioMixValueEl = document.getElementById("audio-mix-value") as HTMLOutputElement;
const touchStickEl = document.getElementById("touch-stick") as HTMLDivElement;
const touchThrottleEl = document.getElementById("touch-throttle") as HTMLInputElement;
const sceneCanvas = document.getElementById("scene") as HTMLCanvasElement;
const renderCanvas = document.getElementById("scene-render") as HTMLCanvasElement;
const hudCanvas = document.getElementById("hud") as HTMLCanvasElement;
const zoomIndicator = document.getElementById("zoom-indicator") as HTMLOutputElement;
const fpsIndicator = document.getElementById("fps-indicator") as HTMLOutputElement;
const statusEl = document.getElementById("status") as HTMLDivElement;
const pauseIndicator = document.getElementById("pause-indicator") as HTMLDivElement;
const crashOverlay = document.getElementById("crash-overlay") as HTMLDivElement;
const crashRestartBtn = crashOverlay.querySelector("button") as HTMLButtonElement;
const crashOverlayTitle = crashOverlay.querySelector("strong") as HTMLElement;
const landingFailureBanner = document.getElementById("landing-failure") as HTMLSpanElement;
const sortieDebrief = document.getElementById("sortie-debrief") as HTMLDivElement;
const retryRecoveryBtn = document.getElementById("retry-recovery") as HTMLButtonElement;
let timerate = DEFAULT_TIMERATE;

if (!window.matchMedia("(pointer: coarse)").matches) {
  sceneCanvas.addEventListener("contextmenu", (event) => event.preventDefault());
  sceneCanvas.addEventListener("dragstart", (event) => event.preventDefault());
  sceneCanvas.addEventListener("selectstart", (event) => event.preventDefault());
}

function currentTimeOfDay(): number {
  return parseBoundedNumber(timeOfDayInput.value, "Time of day", 0, 23);
}

function currentTimerate(): number {
  return parseBoundedNumber(timerateInput.value, "Timerate", 0, Number.MAX_SAFE_INTEGER);
}

function formatClock(hour: number): string {
  const minuteOfDay = Math.floor((((hour % 24) + 24) % 24) * 60);
  const hours = Math.floor(minuteOfDay / 60);
  const minutes = minuteOfDay % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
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

function updateRadioButton(enabled: boolean): void {
  radioBtn.textContent = `Radio: ${enabled ? "On" : "Off"}`;
  radioBtn.setAttribute("aria-pressed", String(enabled));
}

function setMissionOpen(open: boolean): void {
  missionPanel.hidden = !open;
  missionMenuBtn.setAttribute("aria-expanded", String(open));
}

function setGraphicsOpen(open: boolean): void {
  graphicsPanel.hidden = !open;
  graphicsMenuBtn.setAttribute("aria-expanded", String(open));
}

function setAudioOpen(open: boolean): void {
  audioPanel.hidden = !open;
  audioMenuBtn.setAttribute("aria-expanded", String(open));
}

function setMultiplayerOpen(open: boolean): void {
  multiplayerPanel.hidden = !open;
  multiplayerMenuBtn.setAttribute("aria-expanded", String(open));
}

function setHelpOpen(open: boolean): void {
  helpPanel.classList.toggle("collapsed", !open);
  helpPanel.setAttribute("aria-hidden", String(!open));
  helpToggle.setAttribute("aria-expanded", String(open));
}

async function start(): Promise<void> {
  setStatus("Loading aircraft...");
  const isTouchDevice = window.matchMedia("(pointer: coarse)").matches;
  const fullscreenDocument = document as FullscreenDocument;
  const fullscreenElement = document.documentElement as FullscreenElement;
  let mouseControlEnabled = false;
  let mouseControlReady = false;
  let defaultDisplayPending = true;
  let enableDefaultMouse = () => updateMouseControl(true);
  let onPointerLockLost = () => updateMouseControl(false);
  const setMousePointerLock = createMousePointerLock(
    sceneCanvas, () => onPointerLockLost(), showError
  );
  function updateMouseControl(enabled: boolean): void {
    mouseControlEnabled = enabled;
    mouseControlStatus.hidden = !enabled;
    mouseControlButton.textContent = `Mouse control: ${enabled ? "On" : "Off"} (M)`;
    setMousePointerLock(enabled);
  }
  function updateFullscreenButton(): void {
    const active = Boolean(
      fullscreenDocument.fullscreenElement ?? fullscreenDocument.webkitFullscreenElement
    );
    mobileFullscreenBtn.setAttribute("aria-pressed", String(active));
    mobileFullscreenBtn.setAttribute("aria-label", active ? "Exit fullscreen" : "Enter fullscreen");
    mobileFullscreenBtn.title = active ? "Exit fullscreen" : "Enter fullscreen";
    fullscreenBtn.textContent = `Fullscreen: ${active ? "On" : "Off"}`;
    fullscreenBtn.setAttribute("aria-pressed", String(active));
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
  mobileFullscreenBtn.addEventListener("click", () => { void toggleFullscreen().catch(showError); });
  fullscreenBtn.addEventListener("click", () => { void toggleFullscreen().catch(showError); });
  document.addEventListener("fullscreenchange", updateFullscreenButton);
  document.addEventListener("webkitfullscreenchange", updateFullscreenButton);
  updateFullscreenButton();

  function requestDefaultDisplay(event: MouseEvent | PointerEvent | KeyboardEvent): void {
    if (event instanceof KeyboardEvent) {
      if (event.repeat || event.ctrlKey || event.altKey || event.metaKey ||
          ["Escape", "Tab", "Shift", "Control", "Alt", "Meta"].includes(event.key) ||
          (event.target instanceof HTMLElement &&
            (event.target.isContentEditable || event.target.closest("button, input, select, textarea, a")))) return;
    }
    window.removeEventListener("click", requestDefaultDisplay);
    window.removeEventListener("keydown", requestDefaultDisplay);
    window.removeEventListener("pointerdown", requestDefaultDisplay);
    fullscreenBtn.removeEventListener("click", requestDefaultDisplay, true);
    mobileFullscreenBtn.removeEventListener("click", requestDefaultDisplay, true);
    defaultDisplayPending = false;
    const target = event.target instanceof Element ? event.target : null;
    const mouseToggle = target?.closest("#mouse-control-btn");
    const mouseKey = event instanceof KeyboardEvent && event.code === "KeyM" && mouseControlReady;
    // Fullscreen consumes the activation required by pointer lock.
    if (!isTouchDevice && !mouseControlEnabled && !mouseToggle && !mouseKey) enableDefaultMouse();
    if (!target?.closest("#fullscreen-btn, #mobile-fullscreen-btn") &&
        !(fullscreenDocument.fullscreenElement || fullscreenDocument.webkitFullscreenElement)) {
      void toggleFullscreen().catch(showError);
    }
  }
  window.addEventListener("click", requestDefaultDisplay);
  window.addEventListener("keydown", requestDefaultDisplay);
  fullscreenBtn.addEventListener("click", requestDefaultDisplay, true);
  mobileFullscreenBtn.addEventListener("click", requestDefaultDisplay, true);
  if (isTouchDevice) window.addEventListener("pointerdown", requestDefaultDisplay);

  const configs = getAircraftConfigs(new URL(import.meta.env.BASE_URL, document.baseURI));
  let enemiesEnabled = SIMULATION_FEATURES.enableEnemies;
  let guaranteedMissileHits = SIMULATION_FEATURES.guaranteePlayerMissileHits;

  selectEl.replaceChildren(
    ...AIRCRAFT_PRESET_IDS.map((id) => {
      const option = document.createElement("option");
      option.value = id;
      option.textContent = configs[id].displayName;
      return option;
    })
  );
  selectEl.value = DEFAULT_AIRCRAFT_PRESET;

  let selection: FlightSelection = {
    aircraft: parseAircraftPreset(selectEl.value),
    startMode: parseStartMode(startModeEl.value),
    map: parseMapPreset(mapSelectEl.value),
  };
  let carrierBattle = true;
  let carrierLanding = false;
  let carrierChallenge = false;
  let recoveryCheckpoint: { combat: CarrierRecoveryCheckpoint; fuelKg: number } | undefined;
  let recoveryRetries = 0;
  let loadoutMode: LoadoutMode = "anti-ship";
  const currentPreset = () => selection.aircraft;
  const currentStartMode = () => selection.startMode;
  const currentMap = () => selection.map;
  const currentLoadout = () => getCombatLoadout(configs[selection.aircraft], loadoutMode);

  function validateSelection(): boolean {
    try {
      const candidate: FlightSelection = {
        aircraft: parseAircraftPreset(selectEl.value),
        startMode: parseStartMode(startModeEl.value),
        map: parseMapPreset(mapSelectEl.value),
      };
      const error = getStartCompatibilityError(
        configs[candidate.aircraft], candidate.map, candidate.startMode, SIMULATION_FEATURES
      );
      if (error) throw new Error(error);
      selection = candidate;
      return true;
    } catch (error) {
      selectEl.value = selection.aircraft;
      startModeEl.value = selection.startMode;
      mapSelectEl.value = selection.map;
      showError(error);
      return false;
    }
  }

  const initialAircraft = configs[currentPreset()];
  const initialLoadout = currentLoadout();
  const sim = new FlightSim(initialAircraft.physics, currentStartMode());
  const mission = DEFAULT_MISSION;
  const combat = new CombatSystem(Math.random, mission);
  const gunRadiusByAircraft = new Map<AircraftPresetId, number>();
  const loadoutByAircraft = new Map<AircraftPresetId, LoadoutMode>();
  function updateAircraftOptions(): void {
    const aircraft = configs[currentPreset()];
    loadoutLabel.hidden = aircraft.id !== "f22" && aircraft.id !== "f35c";
    const antiShipOption = loadoutEl.querySelector<HTMLOptionElement>('option[value="anti-ship"]');
    if (antiShipOption) antiShipOption.disabled = aircraft.id !== "f35c";
    loadoutMode = carrierBattle ? "anti-ship" : carrierLanding ? "stealth" :
      loadoutByAircraft.get(aircraft.id) ?? "stealth";
    loadoutEl.value = loadoutMode;
    selectEl.disabled = carrierBattle || carrierLanding;
    mapSelectEl.disabled = carrierBattle || carrierLanding;
    loadoutEl.disabled = carrierBattle || carrierLanding;
    startModeEl.disabled = carrierLanding;
    startModeEl.value = carrierLanding ? "carrier-approach" : selection.startMode;
    updateEnemiesButton();
    const radius = gunRadiusByAircraft.get(aircraft.id) ?? aircraft.gun?.hitRadiusM ?? mission.gun.hitRadiusM;
    gunHitRadiusEl.value = String(radius);
    combat.setGunHitRadius(radius);
  }
  combat.setGuaranteedPlayerMissileHits(guaranteedMissileHits);
  updateAircraftOptions();
  const renderer = new FlightRenderer(renderCanvas, configs);
  const fpsCounter = new FrameRateCounter();
  let showFps = false;
  const world = renderer.collisionWorld;
  sceneCanvas.addEventListener("wheel", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.deltaY === 0) return;
    event.preventDefault();
    const zoomPercent = renderer.adjustZoom(event.deltaY, event.deltaMode, window.innerHeight);
    zoomIndicator.value = `Zoom: ${Number(zoomPercent.toFixed(1))}%`;
    zoomIndicator.hidden = zoomPercent === 100;
  }, { passive: false });
  let sceneRefreshAccumulator = 0;
  let sceneUpdateInterval = SCENE_TIME_SAMPLING_RATE;
  const initialHour = randomSceneHour();
  timerateInput.value = String(timerate);
  sceneUpdateIntervalInput.value = String(sceneUpdateInterval);
  timeOfDayInput.value = String(initialHour);
  timeOfDayClock.value = formatClock(initialHour);
  renderer.setTimeOfDay(initialHour);
  await renderer.setMapPreset(currentMap());
  let loadedMap: MapPresetId | null = currentMap();
  await renderer.loadCombatAircraft();
  await renderer.prewarmCrashEffects();
  sim.setAircraft(
    initialAircraft.physics,
    currentStartMode(),
    renderer.startPosition,
    getStoresMassKg(initialAircraft, initialLoadout)
  );
  const initialExternalCount = (initialLoadout.externalMissileCount ?? 0) +
    (initialLoadout.externalSidewinderCount ?? 0) + (initialLoadout.lrasmCount ?? 0);
  sim.setPayloadDragAreaM2(getExternalStoresDragAreaM2(initialExternalCount, initialExternalCount));
  sim.configureCarrierCatapult(currentMap() === "carrier" && currentStartMode() === "ground");
  const hud = new FighterHud(hudCanvas);
  const audioManager = new AudioManager();
  const stallAudio = new StallAudio(showError, audioManager);
  const combatAudio = new CombatAudio(showError, audioManager);
  const explosionAudio = new ExplosionAudio(showError, audioManager);
  const missionAudio = new MissionAudio(showError, audioManager);
  const radioChatterAudio = new RadioChatterAudio(showError, audioManager);
  missionAudio.onComplete = () => radioChatterAudio.startAfterStartup();
  const aircraftAudio = new AircraftAudio((error) => {
    showError(error);
  }, audioManager);
  const soundtrackAudio = new SoundtrackAudio((error) => {
    showError(error);
  }, __SOUNDTRACK_FILES__, new URL(`${import.meta.env.BASE_URL}soundtracks/`, document.baseURI), Math.random, audioManager);
  function updateMusicPlayer(): void {
    const active = soundtrackAudio.isEnabled && soundtrackAudio.isPlaying;
    musicTrackNameEl.textContent =
      `${active ? "NOW PLAYING" : "SELECTED"}: ${soundtrackAudio.currentTrackName}`;
    musicPlayBtn.textContent = soundtrackAudio.isPlaying ? "Stop" : "Play";
    musicPlayBtn.setAttribute(
      "aria-label",
      soundtrackAudio.isPlaying ? "Stop current song" : "Play current song"
    );
  }
  soundtrackAudio.onChange = updateMusicPlayer;
  let audioEnabled = true;
  let radioEnabled = true;
  let flightState: FlightState = { kind: "flying" };
  const isFlightEnded = () => flightState.kind === "crashed" || flightState.kind === "completed" || flightState.kind === "failed";
  let missionMessage: MissionHudMessage | undefined;
  let missionMessageExpiresAt = 0;
  let landingFailureTimer: ReturnType<typeof setTimeout> | undefined;

  function showMissionMessage(message: MissionHudMessage, durationMs = 0): void {
    if (missionMessage?.type === "complete" && message.type === "update") return;
    missionMessage = message;
    missionMessageExpiresAt = durationMs > 0
      ? (flightState.kind === "paused" ? flightState.since : performance.now()) + durationMs : 0;
  }

  function startMissionBriefing(): void {
    if (carrierBattle || carrierLanding) radioChatterAudio.startAfterStartup();
    else missionAudio.playBriefing();
    showMissionMessage({
      text: carrierLanding
        ? "mission briefing: land on the friendly carrier"
        : carrierBattle
        ? "mission briefing: destroy the enemy carrier, then return and land"
        : "mission briefing: seek and destroy inbound enemy aircraft",
      type: "briefing",
    }, 8_000);
  }

  combat.reset(
    sim.snapshot,
    initialLoadout.missileCount > 0 || initialLoadout.flareCount > 0,
    initialLoadout
  );
  combat.setCarrierBattle(carrierBattle, renderer.carrierPosition);
  combat.setEnemiesEnabled(enemiesEnabled, sim.snapshot);
  let previousCombatAudioFrame = combat.getFrame(sim.snapshot);
  let combatFrameBuffer = createCombatFrameBuffer();
  let spareCombatFrameBuffer = createCombatFrameBuffer();
  startMissionBriefing();
  const crashDetector = new CrashDetector();
  const resupplyDetector = new ResupplyPassDetector(mission.resupply);
  const flightWorld: FlightWorld = {
    groundHeight: (x, z) => world.groundHeight(x, z),
    hitsBuilding: (start, end, radius) => world.hitsBuilding(start, end, radius),
    isWater: (x, z) => world.isWater(x, z),
    getStartPosition: (out) => renderer.getStartPosition(out),
    isOnCarrierDeck: (x, z) => renderer.isOnCarrierDeck(x, z),
    isOnCarrierLandingArea: (x, z) => renderer.isOnCarrierLandingArea(x, z),
    advanceCarrier: (dt) => renderer.advanceCarrier(dt),
    getCarrierPosition: () => renderer.carrierPosition,
  };
  const flight = new FlightSession(sim, combat, crashDetector, resupplyDetector, flightWorld);
  const previous = flight.previous;
  const pendingInput = new PendingStepInput();
  let lanState: LanState = { kind: "disconnected" };
  let remoteState: NetAircraftState | null = null;
  let remoteReceivedAt = 0;
  let remoteAircraft: AircraftPresetId | null = null;
  let lastLanSend = 0;
  let lanGeneration = 0;
  const isLanConnected = () => lanState.kind === "connected";

  function updateLanButtons(): void {
    lanHostBtn.disabled = lanState.kind !== "disconnected";
    lanJoinBtn.disabled = lanState.kind !== "disconnected";
    lanAcceptBtn.disabled = lanState.kind !== "waiting-answer";
    lanDisconnectBtn.disabled = lanState.kind === "disconnected";
  }

  function disconnectLan(message = "Not connected."): void {
    lanGeneration++;
    if (lanState.kind !== "disconnected") lanState.link.close();
    lanState = { kind: "disconnected" };
    remoteState = null;
    remoteAircraft = null;
    renderer.hideRemoteAircraft();
    lanStatus.textContent = message;
    updateLanButtons();
  }

  function makeLanLink(generation: number): LanFlightLink {
    return new LanFlightLink({
      onState: (state) => {
        if (generation !== lanGeneration) return;
        remoteState = state;
        remoteReceivedAt = performance.now();
        if (remoteAircraft !== state.aircraft) {
          remoteAircraft = state.aircraft;
          void renderer.setRemoteAircraftPreset(state.aircraft).catch((error: unknown) => {
            if (generation !== lanGeneration || remoteAircraft !== state.aircraft) return;
            showError(error);
            lanStatus.textContent = `Remote aircraft could not be loaded: ${String(error)}`;
          });
        }
      },
      onOpen: () => {
        if (generation !== lanGeneration || lanState.kind === "disconnected") return;
        lanState = { kind: "connected", link: lanState.link };
        lanStatus.textContent = "Connected. Waiting for the other aircraft.";
        updateLanButtons();
      },
      onClose: (reason) => { if (generation === lanGeneration) disconnectLan(reason); },
    });
  }

  async function beginLan(role: "host" | "joiner"): Promise<void> {
    const generation = ++lanGeneration;
    lanOutput.value = "";
    try {
      const link = makeLanLink(generation);
      lanState = { kind: "signaling", link, role };
      updateLanButtons();
      lanStatus.textContent = "Gathering local network candidates...";
      const output = role === "host"
        ? await link.createOfferJson()
        : await link.acceptOfferAndCreateAnswerJson(lanInput.value);
      if (generation !== lanGeneration) return;
      lanOutput.value = output;
      if (!isLanConnected()) {
        lanState = role === "host" ? { kind: "waiting-answer", link } : { kind: "waiting-connection", link };
        lanStatus.textContent = role === "host"
          ? "Send the offer to the joiner, then paste and accept their answer."
          : "Send the answer to the host. Waiting for connection...";
      }
      updateLanButtons();
    } catch (error) {
      if (generation !== lanGeneration) return;
      console.error(error);
      disconnectLan(`Could not create ${role === "host" ? "offer" : "answer"}: ${String(error)}`);
    }
  }

  lanHostBtn.addEventListener("click", () => { void beginLan("host"); });
  lanJoinBtn.addEventListener("click", () => { void beginLan("joiner"); });
  lanAcceptBtn.addEventListener("click", () => {
    if (lanState.kind !== "waiting-answer") return;
    const link = lanState.link;
    const generation = lanGeneration;
    lanState = { kind: "accepting-answer", link };
    updateLanButtons();
    void link.acceptAnswerJson(lanInput.value).then(() => {
      if (generation !== lanGeneration) return;
      if (lanState.kind !== "connected") {
        lanState = { kind: "waiting-connection", link };
        lanStatus.textContent = "Answer accepted. Waiting for connection...";
      }
      updateLanButtons();
    }).catch((error: unknown) => {
      if (generation !== lanGeneration) return;
      console.error(error);
      if (lanState.kind !== "connected") {
        lanState = { kind: "waiting-answer", link };
        lanStatus.textContent = `Could not accept answer: ${String(error)}`;
      }
      updateLanButtons();
    });
  });
  lanDisconnectBtn.addEventListener("click", () => disconnectLan());
  updateLanButtons();

  function updateLan(now: number, deltaSeconds: number): void {
    if (lanState.kind !== "disconnected" && loadedMap && now - lastLanSend >= 1000 / 30) {
      lastLanSend = now;
      const s = sim.snapshot;
      lanState.link.sendState({
        x: s[0], y: s[1], z: s[2], vx: s[3], vy: s[4], vz: s[5],
        qx: s[7], qy: s[8], qz: s[9], qw: s[6], throttle: s[15],
        map: loadedMap, aircraft: currentPreset(),
      });
    }
    if (lanState.kind !== "connected" || !remoteState) return;
    let message: string;
    if (now - remoteReceivedAt > 3000) {
      renderer.hideRemoteAircraft();
      message = "Connected, but no recent flight updates from the other player.";
    } else if (!loadedMap || remoteState.map !== loadedMap) {
      renderer.hideRemoteAircraft();
      message = `Connected. Other player is on ${remoteState.map}; select the same map.`;
    } else {
      renderer.updateRemoteAircraft(remoteState, deltaSeconds);
      message = `Connected. Other player: ${configs[remoteState.aircraft].displayName} on ${remoteState.map}.`;
    }
    if (lanStatus.textContent !== message) lanStatus.textContent = message;
  }

  let syncTouchThrottle = (_value: number): void => { };
  let touchGunPointerId: number | undefined;

  function cancelTouchGun(): void {
    const pointerId = touchGunPointerId;
    touchGunPointerId = undefined;
    stick.cancelTouchGun();
    pendingInput.cancelTouchGun();
    if (pointerId !== undefined && mobileGunBtn.hasPointerCapture(pointerId)) {
      mobileGunBtn.releasePointerCapture(pointerId);
    }
  }

  function resetFlight(): void {
    recoveryCheckpoint = undefined;
    recoveryRetries = 0;
    cancelTouchGun();
    pendingInput.clear();
    explosionAudio.stop();
    const aircraft = configs[currentPreset()];
    const loadout = currentLoadout();
    mobileGunBtn.hidden = (loadout.gunRounds ?? 0) <= 0;
    sim.setAircraft(
      aircraft.physics,
      currentStartMode(),
      renderer.startPosition,
      getStoresMassKg(aircraft, loadout)
    );
    const externalCount = (loadout.externalMissileCount ?? 0) + (loadout.externalSidewinderCount ?? 0) +
      (loadout.lrasmCount ?? 0);
    sim.setPayloadDragAreaM2(getExternalStoresDragAreaM2(externalCount, externalCount));
    if (carrierLanding) {
      const pose = renderer.getCarrierPose();
      const deck = renderer.carrierPosition;
      if (!pose || !deck) throw new Error("Carrier landing requires a loaded carrier");
      sim.startCarrierApproach(pose, deck);
    }
    aircraftAudio.resetEngine(sim.snapshot[14]);
    sim.configureCarrierCatapult(!carrierLanding && currentMap() === "carrier" && currentStartMode() === "ground");
    combat.reset(
      sim.snapshot,
      loadout.missileCount > 0 || loadout.flareCount > 0,
      loadout
    );
    combat.setCarrierBattle(carrierBattle || carrierLanding, renderer.carrierPosition, carrierLanding, carrierChallenge);
    stick.resetTargetCycles();
    combat.setEnemiesEnabled(enemiesEnabled, sim.snapshot);
    previousCombatAudioFrame = combat.getFrame(sim.snapshot);
    startMissionBriefing();
    combatAudio.setIncoming(false);
    combatAudio.setGunFiring(false);
    flight.reset();
    if (isFlightEnded()) flightState = { kind: "flying" };
    setFlightUnloadGuard(true);
    renderer.resetCrash();
    crashOverlay.classList.remove("active");
    crashOverlay.classList.remove("completed");
    crashOverlay.setAttribute("aria-hidden", "true");
    clearTimeout(landingFailureTimer);
    landingFailureBanner.hidden = true;
    landingFailureBanner.textContent = "";
    sortieDebrief.hidden = true;
    retryRecoveryBtn.hidden = true;
    crashRestartBtn.tabIndex = -1;
    hudCanvas.style.visibility = "";
    if (isTouchDevice) {
      touchThrottleEl.value = String(Math.round(sim.snapshot[14] * 100));
      syncTouchThrottle(sim.snapshot[14]);
    }
    if (audioEnabled) void aircraftAudio.setEnabled(true).catch(showError);
  }

  function showFlightEnd(kind: "crashed" | "completed" | "failed"): void {
    if (isFlightEnded()) return;
    flightState = { kind };
    cancelTouchGun();
    setFlightUnloadGuard(false);
    if (kind === "crashed") {
      renderer.startCrash(sim.snapshot, configs[currentPreset()].targetMaxDimensionMeters);
      explosionAudio.play();
    }
    crashOverlayTitle.textContent = kind === "crashed" ? "WASTED" : kind === "failed" ? "MISSION FAILED" : "MISSION COMPLETE";
    if (carrierBattle) {
      const result = combat.getFrame(sim.snapshot);
      const battle = result.carrierBattle;
      const touchdown = flight.carrierTouchdown;
      const landing = kind === "completed" && touchdown
        ? `${touchdown.descent <= 2.5 && Math.abs(touchdown.pitch) <= 10 && Math.abs(touchdown.bank) <= 7.5 ? "EXCELLENT" : "SAFE"} | ${touchdown.descent.toFixed(2)} M/S | PITCH ${touchdown.pitch.toFixed(1)}° | BANK ${touchdown.bank.toFixed(1)}°`
        : kind === "crashed" && recoveryCheckpoint ? "FAILED" : "NOT COMPLETED";
      sortieDebrief.textContent = [
        `STRIKE: ${battle?.enemy.health === 0 ? "COMPLETE" : "INCOMPLETE"} | FRIENDLY CARRIER: ${battle?.friendly.health ?? 0}/2`,
        `FIGHTERS DESTROYED: ${result.score} | ATTACKERS STOPPED: ${battle?.attackersDestroyed ?? 0} | MISSILES FIRED: ${battle?.playerMissilesFired ?? 0}`,
        `RECOVERY: ${landing}${recoveryRetries ? ` | RETRIES: ${recoveryRetries}` : ""}`,
      ].join("\n");
      sortieDebrief.hidden = false;
    }
    retryRecoveryBtn.hidden = kind !== "crashed" || !recoveryCheckpoint;
    if (kind === "crashed" && flight.carrierLandingFailure) {
      landingFailureBanner.textContent = `LANDING FAILED: ${flight.carrierLandingFailure}`;
      landingFailureBanner.hidden = false;
      clearTimeout(landingFailureTimer);
      landingFailureTimer = setTimeout(() => { landingFailureBanner.hidden = true; }, 5_000);
    }
    crashOverlay.classList.toggle("completed", kind === "completed");
    crashOverlay.classList.add("active");
    crashOverlay.setAttribute("aria-hidden", "false");
    crashRestartBtn.tabIndex = 0;
    hudCanvas.style.visibility = "hidden";
    stallAudio.setStalled(false);
    combatAudio.setIncoming(false);
    combatAudio.setGunFiring(false);
    void aircraftAudio.setEnabled(false).catch(showError);
  }
  const stick = new KeyboardStick(
    sceneCanvas,
    updateMouseControl,
    {
      stick: touchStickEl,
      throttle: touchThrottleEl,
    },
    () => !isFlightEnded(),
    () => (currentLoadout().gunRounds ?? 0) > 0,
    showError
  );
  onPointerLockLost = () => stick.toggleMouseControl();
  if (mouseControlEnabled) stick.toggleMouseControl();
  enableDefaultMouse = () => stick.toggleMouseControl();
  mouseControlReady = true;
  if (defaultDisplayPending) {
    // Let the M shortcut request pointer lock before fullscreen consumes activation.
    window.removeEventListener("keydown", requestDefaultDisplay);
    window.addEventListener("keydown", requestDefaultDisplay);
  }
  syncTouchThrottle = (value) => stick.setTouchThrottle(value);
  mobileGunBtn.hidden = (initialLoadout.gunRounds ?? 0) <= 0;
  mobileGunBtn.addEventListener("pointerdown", (event) => {
    if (touchGunPointerId !== undefined || flightState.kind !== "flying" || mobileGunBtn.hidden) return;
    event.preventDefault();
    mobileGunBtn.setPointerCapture(event.pointerId);
    touchGunPointerId = event.pointerId;
    stick.setTouchGunFiring(true);
    if (combat.getFrame(sim.snapshot).gunAmmo > 0) combatAudio.setGunFiring(true);
  });
  mobileGunBtn.addEventListener("pointerup", (event) => {
    if (event.pointerId !== touchGunPointerId) return;
    touchGunPointerId = undefined;
    stick.setTouchGunFiring(false);
  });
  for (const type of ["pointercancel", "lostpointercapture"] as const) {
    mobileGunBtn.addEventListener(type, (event) => {
      if (event.pointerId === touchGunPointerId) cancelTouchGun();
    });
  }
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

  missionMenuBtn.addEventListener("click", () => {
    const open = missionPanel.hasAttribute("hidden");
    setMissionOpen(open);
    if (open) {
      setGraphicsOpen(false);
      setAudioOpen(false);
      setMultiplayerOpen(false);
    }
  });
  graphicsMenuBtn.addEventListener("click", () => {
    const open = graphicsPanel.hasAttribute("hidden");
    setGraphicsOpen(open);
    if (open) {
      setMissionOpen(false);
      setAudioOpen(false);
      setMultiplayerOpen(false);
    }
  });
  renderResolutionEl.addEventListener("change", () => {
    try {
      renderer.setResolutionScale(parseBoundedNumber(renderResolutionEl.value, "Resolution", 0.5, 1));
    } catch (error) {
      showError(error);
    }
  });
  let antialias = true;
  antialiasBtn.addEventListener("click", async () => {
    antialiasBtn.disabled = true;
    try {
      renderer.setAntialias(!antialias);
      antialias = !antialias;
      antialiasBtn.textContent = `Antialiasing: ${antialias ? "On" : "Off"}`;
      antialiasBtn.setAttribute("aria-pressed", String(antialias));
      await renderer.prewarmCrashEffects();
    } catch (error) {
      showError(error);
    } finally {
      antialiasBtn.disabled = false;
    }
  });
  let waterReflections = true;
  waterReflectionsBtn.addEventListener("click", () => {
    waterReflections = !waterReflections;
    renderer.setWaterReflectionsEnabled(waterReflections);
    waterReflectionsBtn.textContent = `Water reflections: ${waterReflections ? "On" : "Off"}`;
    waterReflectionsBtn.setAttribute("aria-pressed", String(waterReflections));
  });
  cameraModeEl.addEventListener("change", () => {
    const mode = cameraModeEl.value;
    if (mode === "aircraft" || mode === "horizon" || mode === "flight-path" || mode === "flight-path-aircraft") {
      renderer.setCameraMode(mode);
    } else {
      showError(new RangeError(`Unknown camera alignment: ${mode}`));
    }
  });
  explosionStyleToggle.addEventListener("change", () => {
    renderer.setExplosionStyle(explosionStyleToggle.checked ? "realistic" : "arcade");
  });
  let enemyExplosionLighting = false;
  enemyExplosionLightingBtn.addEventListener("click", () => {
    enemyExplosionLighting = !enemyExplosionLighting;
    renderer.setEnemyExplosionLightingEnabled(enemyExplosionLighting);
    enemyExplosionLightingBtn.textContent = `Enemy explosion lighting: ${enemyExplosionLighting ? "On" : "Off"}`;
    enemyExplosionLightingBtn.setAttribute("aria-pressed", String(enemyExplosionLighting));
  });
  fpsBtn.addEventListener("click", () => {
    showFps = !showFps;
    fpsCounter.reset();
    fpsIndicator.value = "FPS --";
    fpsIndicator.hidden = !showFps;
    fpsBtn.textContent = `FPS: ${showFps ? "On" : "Off"}`;
    fpsBtn.setAttribute("aria-pressed", String(showFps));
  });
  document.addEventListener("visibilitychange", () => {
    fpsCounter.reset();
    if (showFps) fpsIndicator.value = "FPS --";
  });
  audioMenuBtn.addEventListener("click", () => {
    const open = audioPanel.hasAttribute("hidden");
    setAudioOpen(open);
    if (open) {
      setMissionOpen(false);
      setGraphicsOpen(false);
      setMultiplayerOpen(false);
    }
  });
  multiplayerMenuBtn.addEventListener("click", () => {
    const open = multiplayerPanel.hasAttribute("hidden");
    setMultiplayerOpen(open);
    if (open) {
      setMissionOpen(false);
      setGraphicsOpen(false);
      setAudioOpen(false);
    }
  });
  musicPreviousBtn.addEventListener("click", () => {
    void soundtrackAudio.playPrevious().catch(showError);
  });
  musicPlayBtn.addEventListener("click", () => {
    void soundtrackAudio.togglePlayback().catch(showError);
  });
  musicNextBtn.addEventListener("click", () => {
    void soundtrackAudio.playNext().catch(showError);
  });

  function updateEnemiesButton(): void {
    enemiesBtn.disabled = carrierLanding;
    enemiesBtn.textContent = carrierLanding ? "Enemies: Off (practice)" : `Enemies: ${enemiesEnabled ? "On" : "Off"}`;
    enemiesBtn.setAttribute("aria-pressed", String(enemiesEnabled && !carrierLanding));
  }
  updateEnemiesButton();
  enemiesBtn.addEventListener("click", () => {
    enemiesEnabled = !enemiesEnabled;
    combat.setEnemiesEnabled(enemiesEnabled, sim.snapshot);
    updateEnemiesButton();
    previousCombatAudioFrame = combat.getFrame(sim.snapshot);
    combatAudio.setIncoming(false);
  });

  let crazyMode = false;
  crazyModeBtn.addEventListener("click", () => {
    crazyMode = !crazyMode;
    combat.setCrazyMode(crazyMode, sim.snapshot);
    sim.setUnlimitedFuel(crazyMode);
    crazyModeBtn.textContent = `Crazy Mode: ${crazyMode ? "On" : "Off"}`;
    crazyModeBtn.setAttribute("aria-pressed", String(crazyMode));
    previousCombatAudioFrame = combat.getFrame(sim.snapshot);
    combatAudio.setIncoming(false);
    missionMessage = undefined;
  });

  gunHitRadiusEl.addEventListener("change", () => {
    try {
      const radius = parseBoundedNumber(gunHitRadiusEl.value, "Gun hit radius", 7, 250);
      combat.setGunHitRadius(radius);
      gunRadiusByAircraft.set(currentPreset(), radius);
    } catch (error) {
      showError(error);
    }
  });

  function updateMissileAssistButton(): void {
    missileAssistBtn.textContent =
      `Always Hit Cheat: ${guaranteedMissileHits ? "On" : "Off"}`;
    missileAssistBtn.setAttribute("aria-pressed", String(guaranteedMissileHits));
  }
  updateMissileAssistButton();
  missileAssistBtn.addEventListener("click", () => {
    guaranteedMissileHits = !guaranteedMissileHits;
    combat.setGuaranteedPlayerMissileHits(guaranteedMissileHits);
    updateMissileAssistButton();
  });

  mouseControlButton.addEventListener("click", () => stick.toggleMouseControl());

  helpToggle.addEventListener("click", () => {
    if (helpPanel.classList.contains("collapsed")) showHelpTemporarily();
    else {
      setHelpOpen(false);
      if (helpTimeout !== undefined) window.clearTimeout(helpTimeout);
      helpTimeout = undefined;
    }
  });

  installFlightShortcuts({
    isFlightEnded,
    restart: resetFlight,
    pause: () => {
        if (flightState.kind !== "paused") {
          flightState = { kind: "paused", since: performance.now() };
          pauseIndicator.hidden = false;
          fpsCounter.reset();
          if (showFps) fpsIndicator.value = "FPS --";
        } else {
          const now = performance.now();
          if (missionMessageExpiresAt > 0) missionMessageExpiresAt += now - flightState.since;
          flightState = { kind: "flying" };
          pauseIndicator.hidden = true;
          lastTime = now;
        }
        stick.sample(0.001);
        cancelTouchGun();
        stick.resetTargetCycles();
        pendingInput.clear();
        combatAudio.setGunFiring(false);
    },
    help: () => {
        if (helpPanel.classList.contains("collapsed")) showHelpTemporarily();
        else {
          setHelpOpen(false);
          if (helpTimeout !== undefined) window.clearTimeout(helpTimeout);
          helpTimeout = undefined;
        }
    },
    blur: cancelTouchGun,
  });

  showHelpTemporarily();

  const initialMix = parseBoundedNumber(audioMixEl.value, "Audio mix", 0, 10);
  audioManager.setMix(initialMix);
  audioManager.setBusEnabled("effects", audioEnabled);
  audioManager.setBusEnabled("radio", audioEnabled && radioEnabled);
  audioManager.setBusEnabled("music", audioEnabled);
  audioMixValueEl.value = String(initialMix);
  updateAudioButton(audioEnabled);
  updateRadioButton(radioEnabled);
  updateMusicPlayer();
  missionAudio.setEnabled(audioEnabled && radioEnabled);
  radioChatterAudio.setEnabled(audioEnabled && radioEnabled);

  const initialPreset = currentPreset();
  let aircraftGeneration = 0;
  let mapGeneration = 0;
  void aircraftAudio
    .setAircraft(initialPreset)
    .catch(showError);
  void soundtrackAudio.setEnabled(audioEnabled).catch(showError);
  void renderer
    .setAircraftPreset(initialPreset)
    .then(() => {
      if (aircraftGeneration === 0) setStatus("");
    })
    .catch((error: unknown) => { if (aircraftGeneration === 0) showError(error); });

  selectEl.addEventListener("change", () => {
    if (!validateSelection()) return;
    const preset = currentPreset();
    const generation = ++aircraftGeneration;
    updateAircraftOptions();
    resetFlight();
    void aircraftAudio
      .setAircraft(preset)
      .catch(showError);
    setStatus(`Loading ${configs[preset].displayName} model...`);
    void renderer
      .setAircraftPreset(preset)
      .then(() => {
        if (generation === aircraftGeneration) setStatus("");
      })
      .catch((error: unknown) => { if (generation === aircraftGeneration) showError(error); });
  });

  loadoutEl.addEventListener("change", () => {
    try {
      loadoutMode = parseLoadoutMode(loadoutEl.value);
      loadoutByAircraft.set(currentPreset(), loadoutMode);
      resetFlight();
    } catch (error) {
      loadoutEl.value = loadoutMode;
      showError(error);
    }
  });

  missionSelectEl.addEventListener("change", () => {
    const selected = missionSelectEl.value;
    if (selected !== "carrier-defense" && selected !== "carrier-vs-carrier" &&
        selected !== "carrier-vs-carrier-challenge" && selected !== "carrier-landing") {
      missionSelectEl.value = carrierChallenge ? "carrier-vs-carrier-challenge" :
        carrierBattle ? "carrier-vs-carrier" : carrierLanding ? "carrier-landing" : "carrier-defense";
      showError(new RangeError(`Unknown mission: ${selected}`));
      return;
    }
    carrierChallenge = selected === "carrier-vs-carrier-challenge";
    carrierBattle = selected === "carrier-vs-carrier" || carrierChallenge;
    carrierLanding = selected === "carrier-landing";
    if (!carrierBattle && !carrierLanding) {
      updateAircraftOptions();
      resetFlight();
      return;
    }
    selection = { ...selection, aircraft: "f35c", map: "carrier" };
    selectEl.value = "f35c";
    mapSelectEl.value = "carrier";
    updateAircraftOptions();
    const mapRequest = ++mapGeneration;
    const aircraftRequest = ++aircraftGeneration;
    loadedMap = null;
    renderer.hideRemoteAircraft();
    missionSelectEl.disabled = true;
    setStatus(carrierLanding ? "Loading carrier landing..." : "Loading carrier battle...");
    void Promise.all([
      renderer.setMapPreset("carrier"),
      renderer.setAircraftPreset("f35c"),
      aircraftAudio.setAircraft("f35c"),
    ]).then(() => {
      if (mapRequest !== mapGeneration || aircraftRequest !== aircraftGeneration || (!carrierBattle && !carrierLanding)) return;
      loadedMap = "carrier";
      resetFlight();
      setStatus("");
    }).catch(showError).finally(() => { missionSelectEl.disabled = false; });
  });

  startModeEl.addEventListener("change", () => {
    if (!validateSelection()) return;
    setStatus("");
  });

  timeOfDayInput.addEventListener("change", () => {
    try {
      const hour = currentTimeOfDay();
      renderer.setTimeOfDay(hour);
      sceneRefreshAccumulator = 0;
      timeOfDayClock.value = formatClock(hour);
      setStatus("");
    } catch (error) {
      showError(error);
    }
  });
  timerateInput.addEventListener("change", () => {
    try {
      timerate = currentTimerate();
      setStatus("");
    } catch (error) {
      showError(error);
    }
  });
  sceneUpdateIntervalInput.addEventListener("change", () => {
    try {
      sceneUpdateInterval = parseBoundedNumber(
        sceneUpdateIntervalInput.value, "Scene update interval", 0.01, Number.MAX_SAFE_INTEGER
      );
      setStatus("");
    } catch (error) {
      showError(error);
    }
  });
  let vaporEffectsEnabled = true;
  vaporEffectsBtn.addEventListener("click", () => {
    vaporEffectsEnabled = !vaporEffectsEnabled;
    renderer.setVaporEnabled(vaporEffectsEnabled);
    vaporEffectsBtn.textContent = `Vapor effects: ${vaporEffectsEnabled ? "On" : "Off"}`;
    vaporEffectsBtn.setAttribute("aria-pressed", String(vaporEffectsEnabled));
  });
  mapSelectEl.addEventListener("change", () => {
    if (!validateSelection()) return;
    const preset = currentMap();
    const generation = ++mapGeneration;
    loadedMap = null;
    renderer.hideRemoteAircraft();
    if (preset === "carrier") setStatus("Loading aircraft carrier...");
    void renderer
      .setMapPreset(preset)
      .then(() => {
        if (generation !== mapGeneration) return;
        loadedMap = preset;
        resetFlight();
        setStatus("");
      })
      .catch((error: unknown) => { if (generation === mapGeneration) showError(error); });
  });

  resetBtn.addEventListener("click", resetFlight);
  retryRecoveryBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    if (!recoveryCheckpoint || !isFlightEnded()) return;
    const pose = renderer.getCarrierPose();
    const deck = renderer.carrierPosition;
    if (!pose || !deck) {
      showError(new Error("Carrier recovery requires a loaded carrier"));
      return;
    }
    cancelTouchGun();
    pendingInput.clear();
    explosionAudio.stop();
    combat.restoreCarrierRecovery(recoveryCheckpoint.combat);
    sim.setRemainingFuelKg(recoveryCheckpoint.fuelKg);
    sim.startCarrierApproach(pose, deck);
    sim.setPayloadMassKg(combat.getPayloadMassKg(configs[currentPreset()]));
    sim.setPayloadDragAreaM2(combat.getPayloadDragAreaM2());
    aircraftAudio.resetEngine(sim.snapshot[14]);
    stick.resetTargetCycles();
    flight.reset();
    recoveryRetries++;
    previousCombatAudioFrame = combat.getFrame(sim.snapshot);
    flightState = { kind: "flying" };
    setFlightUnloadGuard(true);
    renderer.resetCrash();
    crashOverlay.classList.remove("active", "completed");
    crashOverlay.setAttribute("aria-hidden", "true");
    clearTimeout(landingFailureTimer);
    landingFailureBanner.hidden = true;
    sortieDebrief.hidden = true;
    retryRecoveryBtn.hidden = true;
    crashRestartBtn.tabIndex = -1;
    hudCanvas.style.visibility = "";
    if (isTouchDevice) {
      touchThrottleEl.value = String(Math.round(sim.snapshot[14] * 100));
      syncTouchThrottle(sim.snapshot[14]);
    }
    showMissionMessage({ text: "recovery checkpoint restored", type: "update" }, 5_000);
    if (audioEnabled) void aircraftAudio.setEnabled(true).catch(showError);
  });
  crashOverlay.addEventListener("click", (event) => {
    if (event.target instanceof HTMLAnchorElement) return;
    if (isFlightEnded()) resetFlight();
  });

  viewBtn.addEventListener("click", () => {
    const view = renderer.toggleView();
    viewBtn.textContent = view === "rear" ? "View: Rear" : "View: Front";
    viewBtn.setAttribute("aria-pressed", String(view === "front"));
  });

  function toggleAudio(): void {
    audioEnabled = !audioEnabled;
    updateAudioButton(audioEnabled);
    audioManager.setBusEnabled("effects", audioEnabled);
    audioManager.setBusEnabled("radio", audioEnabled && radioEnabled);
    audioManager.setBusEnabled("music", audioEnabled);
    stallAudio.setEnabled(audioEnabled);
    combatAudio.setEnabled(audioEnabled);
    explosionAudio.setEnabled(audioEnabled);
    missionAudio.setEnabled(audioEnabled && radioEnabled);
    radioChatterAudio.setEnabled(audioEnabled && radioEnabled);
    void aircraftAudio
      .setEnabled(audioEnabled && !isFlightEnded())
      .catch(showError);
    void soundtrackAudio.setEnabled(audioEnabled).catch(showError);
  }

  audioBtn.addEventListener("click", toggleAudio);
  mobileAudioBtn.addEventListener("click", toggleAudio);
  radioBtn.addEventListener("click", () => {
    radioEnabled = !radioEnabled;
    updateRadioButton(radioEnabled);
    audioManager.setBusEnabled("radio", audioEnabled && radioEnabled);
    missionAudio.setEnabled(audioEnabled && radioEnabled);
    radioChatterAudio.setEnabled(audioEnabled && radioEnabled);
  });
  mobileFireBtn.addEventListener("click", () => stick.requestMissileFire());
  mobileFlareBtn.addEventListener("click", () => stick.requestFlareDrop());
  mobileTargetBtn.addEventListener("click", () => {
    if (!isFlightEnded()) stick.requestTargetCycle();
  });

  audioMixEl.addEventListener("input", () => {
    try {
      const mix = parseBoundedNumber(audioMixEl.value, "Audio mix", 0, 10);
      audioManager.setMix(mix);
      audioMixValueEl.value = String(mix);
    } catch (error) {
      showError(error);
    }
  });

  const fixedDt = 1 / 120;
  let accumulator = 0;
  let lastTime = performance.now();
  function frame(now: number): void {
    const rawDt = Math.min(Math.max((now - lastTime) / 1000, 0), 0.1);
    lastTime = now;
    updateLan(now, rawDt);
    if (flightState.kind === "paused") {
      stick.sample(rawDt);
      stick.resetTargetCycles();
      pendingInput.clear();
      combatAudio.setGunFiring(false);
      requestAnimationFrame(frame);
      return;
    }
    accumulator += rawDt;

    const ctrl = stick.sample(rawDt);
    pendingInput.add(ctrl);
    while (accumulator >= fixedDt) {
      if (!isFlightEnded()) {
        const combatButtons = stick.consumeTargetCycle(pendingInput.consume(ctrl));
        const aircraft = configs[currentPreset()];
        flight.step(fixedDt, ctrl, ctrl.buttons, combatButtons, ctrl.throttle, aircraft);
        if (carrierBattle && !flight.crashed && !recoveryCheckpoint && combat.carrierRecoveryPending) {
          recoveryCheckpoint = { combat: combat.captureCarrierRecovery(), fuelKg: sim.remainingFuelKg };
        }
        if (flight.carrierLandingFailure && !flight.crashed) {
          showMissionMessage({ text: `LANDING FAILED: ${flight.carrierLandingFailure}`, type: "update" }, 5_000);
        }
        aircraftAudio.updateThrottle(flight.previousThrottle, sim.snapshot[14]);
        if (flight.resupplied) {
          showMissionMessage({
            text: "reloaded",
            type: "update",
          }, mission.waves.reloadedMessageDurationSec * 1_000);
        }
        if (flight.crashed) showFlightEnd("crashed");
      }
      accumulator -= fixedDt;
    }
    if (isFlightEnded()) {
      pendingInput.clear();
      stick.resetTargetCycles();
    }

    const combatFrame = combat.getFrame(sim.snapshot, combatFrameBuffer);
    combatAudio.setGunFiring(
      !isFlightEnded() && combatFrame.gunCapacity > 0 &&
      (((ctrl.mouseGunHeld || ctrl.touchGunHeld) && combatFrame.gunAmmo > 0) ||
        combatFrame.gunShotCount > previousCombatAudioFrame.gunShotCount)
    );
    if (combatFrame.wave > previousCombatAudioFrame.wave) {
      showMissionMessage({
        text: `wave ${combatFrame.wave} inbound`,
        type: "update",
      }, 3_000);
    }
    if (combatFrame.carrierBattle?.enemy.health === 0 &&
        previousCombatAudioFrame.carrierBattle?.enemy.health &&
        !combatFrame.missionComplete && !combatFrame.carrierBattle.failed) {
      showMissionMessage({ text: "enemy carrier sunk: return to friendly carrier", type: "update" }, 8_000);
    }
    if (!previousCombatAudioFrame.missionComplete && combatFrame.missionComplete && !isFlightEnded()) {
      showFlightEnd("completed");
    }
    if (!previousCombatAudioFrame.carrierBattle?.failed && combatFrame.carrierBattle?.failed) {
      showMissionMessage({ text: "mission failed: carrier lost", type: "complete" });
      if (carrierChallenge && !isFlightEnded()) showFlightEnd("failed");
    }
    if (!isFlightEnded()) {
      combatAudio.updateEnemyFlybys(combatFrame.enemies, sim.snapshot);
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
      if (combatFrame.carrierBattle && previousCombatAudioFrame.carrierBattle &&
          (combatFrame.carrierBattle.enemy.health < previousCombatAudioFrame.carrierBattle.enemy.health ||
           combatFrame.carrierBattle.friendly.health < previousCombatAudioFrame.carrierBattle.friendly.health)) {
        explosionAudio.playEnemyHit();
      }
    }
    previousCombatAudioFrame = combatFrame;
    combatFrameBuffer = spareCombatFrameBuffer;
    spareCombatFrameBuffer = combatFrame;
    combatAudio.setIncoming(!isFlightEnded() && combatFrame.nearestThreatDistM !== null);
    if (!isFlightEnded()) renderer.advanceSceneClock(rawDt, timerate);
    sceneRefreshAccumulator += rawDt;
    if (sceneRefreshAccumulator >= sceneUpdateInterval) {
      sceneRefreshAccumulator %= sceneUpdateInterval;
      timeOfDayClock.value = formatClock(renderer.applyCurrentTimeOfDay());
    }
    renderer.render(
      sim.snapshot,
      ctrl.pitch,
      ctrl.roll,
      ctrl.yaw,
      rawDt,
      ctrl.freeView,
      isFlightEnded() ? sim.snapshot : previous,
      isFlightEnded() ? 1 : accumulator / fixedDt,
      combatFrame,
      ctrl.rearView
    );
    if (showFps && !document.hidden) {
      const fps = fpsCounter.recordFrame(now);
      if (fps !== undefined) fpsIndicator.value = `FPS ${fps}`;
    }
    if (!isFlightEnded()) {
      stallAudio.setStalled(sim.stalled);
      const aircraft = configs[currentPreset()];
      const fuelPercent = (sim.remainingFuelKg / sim.fuelCapacityKg) * 100;
      const resupplyHud: ResupplyHudData = {
        fuelPercent,
        hasLowConsumable: combat.hasLowConsumable(sim.remainingFuelKg / sim.fuelCapacityKg),
        siteName: currentMap() === "carrier" ? "carrier" : "runway",
        maxSpeedKt: sim.currentStallSpeedMps * mission.resupply.maxStallSpeedRatio * 1.94384,
        minHeightAglM: mission.resupply.minHeightAglM,
        maxHeightAglM: mission.resupply.maxHeightAglM,
        radiusM: mission.resupply.radiusM,
      };
      if (
        missionMessage &&
        missionMessage.type !== "complete" &&
        now >= missionMessageExpiresAt
      ) {
        missionMessage = undefined;
      }
      hud.draw(
        sim.snapshot,
        sim.stalled,
        now,
        combatFrame,
        resupplyHud,
        aircraft.physics.abThrustN > 0,
        missionMessage,
        sim.isCarrierCatapultReady,
        combatFrame.gunCapacity > 0 ? renderer.getGunAimPoint() : undefined,
        renderer.getGunLeadPoint(sim.snapshot, combatFrame),
        renderer.carrierPosition,
        renderer.getCarrierPose(),
        flight.carrierLandingStatus
      );
    }
    requestAnimationFrame(frame);
  }

  setFlightUnloadGuard(true);
  requestAnimationFrame(frame);
}

void start().catch(showError);
