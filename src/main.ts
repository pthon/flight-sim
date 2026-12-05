import {
  AIRCRAFT_PRESET_IDS, F22_EXTERNAL_MISSILES, F35C_EXTERNAL_MISSILES,
  F35C_EXTERNAL_SIDEWINDERS, loadAircraftConfigs,
} from "./aircraftConfig";
import type { AircraftConfig, AircraftPresetId } from "./aircraftConfig";
import { getStartCompatibilityError } from "./aircraftCompatibility";
import { AircraftAudio } from "./aircraftAudio";
import { AudioManager } from "./audio/AudioManager";
import { CrashDetector } from "./crash";
import { CombatAudio } from "./combatAudio";
import { CombatSystem, getExternalStoresDragAreaM2, getStoresMassKg } from "./combat";
import { ExplosionAudio } from "./explosionAudio";
import { FighterHud } from "./hud";
import { FrameRateCounter } from "./frameRate";
import type { MissionHudMessage, ResupplyHudData } from "./hud";
import { setFlightUnloadGuard } from "./flightUnloadGuard";
import { createMousePointerLock, isFlightControlShortcut, KeyboardStick } from "./input";
import type { MapPresetId } from "./maps";
import { FlightRenderer } from "./renderer";
import {
  DEFAULT_TIMERATE,
  randomSceneHour,
  SCENE_TIME_SAMPLING_RATE,
} from "./scenes";
import type { CombatLoadout } from "./combat";
import { BTN_FLARE_DROP, BTN_GUN_FIRE, BTN_MISSILE_FIRE, FlightSim, type StartMode } from "./sim";
import { ResupplyPassDetector } from "./resupply";
import { DEFAULT_MISSION } from "./mission";
import { SIMULATION_FEATURES, type SimulationFeatures } from "./features";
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

const DEFAULT_AIRCRAFT_PRESET: AircraftPresetId = "f35c";

const selectEl = document.getElementById("aircraft-select") as HTMLSelectElement;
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
const cameraOrientationBtn = document.getElementById("camera-orientation-btn") as HTMLButtonElement;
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
const playerGuidanceEl = document.getElementById("player-guidance") as HTMLSelectElement;
const enemyGuidanceEl = document.getElementById("enemy-guidance") as HTMLSelectElement;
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
let timerate = DEFAULT_TIMERATE;

if (!window.matchMedia("(pointer: coarse)").matches) {
  document.addEventListener("contextmenu", (event) => {
    if (!(event.target instanceof HTMLTextAreaElement)) event.preventDefault();
  });
  document.addEventListener("dragstart", (event) => event.preventDefault());
  document.addEventListener("selectstart", (event) => {
    if (!(event.target instanceof HTMLTextAreaElement)) event.preventDefault();
  });
  document.addEventListener("wheel", (event) => {
    if (!(event.target instanceof Node &&
      (multiplayerPanel.contains(event.target) || graphicsPanel.contains(event.target) ||
        helpPanel.contains(event.target)))) event.preventDefault();
  }, { passive: false });
}

function currentPreset(): AircraftPresetId {
  return AIRCRAFT_PRESET_IDS.find((id) => id === selectEl.value) ?? DEFAULT_AIRCRAFT_PRESET;
}

function currentStartMode(): StartMode {
  if (startModeEl.value === "fl350" || startModeEl.value === "fl100") {
    return startModeEl.value;
  }
  return "ground";
}

function currentTimeOfDay(): number {
  const rawValue = timeOfDayInput.value.trim();
  const hour = Number(rawValue);
  if (rawValue.length === 0 || !Number.isFinite(hour) || hour < 0 || hour > 23) {
    throw new RangeError("Time of day must be between 0 and 23");
  }
  return hour;
}

function currentTimerate(): number {
  const rawValue = timerateInput.value.trim();
  const value = Number(rawValue);
  if (rawValue.length === 0 || !Number.isFinite(value) || value < 0) {
    throw new RangeError("Timerate must be a non-negative number of hours per minute");
  }
  return value;
}

function formatClock(hour: number): string {
  const minuteOfDay = Math.floor((((hour % 24) + 24) % 24) * 60);
  const hours = Math.floor(minuteOfDay / 60);
  const minutes = minuteOfDay % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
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

function getCombatLoadout(config: AircraftConfig): CombatLoadout {
  const beast = loadoutEl.value === "beast";
  const externalMissileCount = beast
    ? config.id === "f22" ? F22_EXTERNAL_MISSILES : config.id === "f35c" ? F35C_EXTERNAL_MISSILES : 0
    : 0;
  const externalSidewinderCount = beast && config.id === "f35c" ? F35C_EXTERNAL_SIDEWINDERS : 0;
  return {
    missileCount: (config.missiles?.count ?? 0) + externalMissileCount,
    externalMissileCount,
    externalSidewinderCount,
    externalMountAircraft: config.id === "f35c" ? "f35c" : "f22",
    sidewinderCount: config.id === "f35c" ? externalSidewinderCount : config.sidewinders?.count ?? 0,
    flareCount: config.flares?.count ?? 0,
    gunRounds: config.gun?.rounds ?? (config.id === "f35c" ? 181 : 0),
    gunRoundsPerMinute: config.gun?.roundsPerMinute,
    internalMissileBay: config.id === "f22" || config.id === "f35c",
    enemyRadarProfile: config.id === "f22" || config.id === "f35c"
      ? beast ? "beast" : "stealth"
      : undefined,
  };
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
  setStatus("Loading aircraft configuration...");
  const configs = await loadAircraftConfigs();
  const features: SimulationFeatures = { ...SIMULATION_FEATURES };

  selectEl.replaceChildren(
    ...AIRCRAFT_PRESET_IDS.map((id) => {
      const option = document.createElement("option");
      option.value = id;
      option.textContent = configs[id].displayName;
      return option;
    })
  );
  selectEl.value = DEFAULT_AIRCRAFT_PRESET;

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

  const initialAircraft = configs[currentPreset()];
  const initialLoadout = getCombatLoadout(initialAircraft);
  const sim = new FlightSim(initialAircraft.physics, currentStartMode());
  const mission = DEFAULT_MISSION;
  const combat = new CombatSystem(Math.random, mission);
  const gunRadiusByAircraft = new Map<AircraftPresetId, number>();
  const loadoutByAircraft = new Map<AircraftPresetId, string>();
  function updateAircraftOptions(): void {
    const aircraft = configs[currentPreset()];
    loadoutLabel.hidden = aircraft.id !== "f22" && aircraft.id !== "f35c";
    loadoutEl.value = loadoutByAircraft.get(aircraft.id) ?? "stealth";
    const radius = gunRadiusByAircraft.get(aircraft.id) ?? aircraft.gun?.hitRadiusM ?? mission.gun.hitRadiusM;
    gunHitRadiusEl.value = String(radius);
    combat.setGunHitRadius(radius);
  }
  combat.setGuaranteedPlayerMissileHits(features.guaranteePlayerMissileHits);
  playerGuidanceEl.value = String(mission.missiles.playerGuidance);
  enemyGuidanceEl.value = String(mission.missiles.enemyGuidance);
  updateAircraftOptions();
  const renderer = new FlightRenderer(renderCanvas, configs);
  const fpsCounter = new FrameRateCounter();
  let showFps = false;
  const world = renderer.collisionWorld;
  const groundHeightAt = (x: number, z: number): number => world.groundHeight(x, z);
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
    (initialLoadout.externalSidewinderCount ?? 0);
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
  let crashed = false;
  let pausedAt: number | undefined;
  let missionMessage: MissionHudMessage | undefined;
  let missionMessageExpiresAt = 0;

  function showMissionMessage(message: MissionHudMessage, durationMs = 0): void {
    missionMessage = message;
    missionMessageExpiresAt = durationMs > 0 ? (pausedAt ?? performance.now()) + durationMs : 0;
  }

  function startMissionBriefing(): void {
    missionAudio.playBriefing();
    showMissionMessage({
      text: "mission briefing: seek and destroy inbound enemy aircraft",
      type: "briefing",
    }, 8_000);
  }

  combat.reset(
    sim.snapshot,
    initialLoadout.missileCount > 0 || initialLoadout.flareCount > 0,
    initialLoadout
  );
  combat.setEnemiesEnabled(features.enableEnemies, sim.snapshot);
  let previousCombatAudioFrame = combat.getFrame(sim.snapshot);
  startMissionBriefing();
  const crashDetector = new CrashDetector();
  const resupplyDetector = new ResupplyPassDetector(mission.resupply);
  const previous = new Float64Array(sim.snapshot.length);
  let lanLink: LanFlightLink | null = null;
  let remoteState: NetAircraftState | null = null;
  let remoteReceivedAt = 0;
  let remoteAircraft: AircraftPresetId | null = null;
  let lastLanSend = 0;
  let lanGeneration = 0;
  let lanRole: "host" | "joiner" | null = null;
  let lanBusy = false;
  let lanConnected = false;

  function updateLanButtons(): void {
    lanHostBtn.disabled = lanBusy || lanLink !== null;
    lanJoinBtn.disabled = lanBusy || lanLink !== null;
    lanAcceptBtn.disabled = lanBusy || lanRole !== "host" || lanConnected;
    lanDisconnectBtn.disabled = lanLink === null;
  }

  function disconnectLan(message = "Not connected."): void {
    lanGeneration++;
    lanLink?.close();
    lanLink = null;
    lanRole = null;
    lanBusy = false;
    lanConnected = false;
    remoteState = null;
    remoteAircraft = null;
    renderer.hideRemoteAircraft();
    lanStatus.textContent = message;
    updateLanButtons();
  }

  function makeLanLink(): LanFlightLink {
    return new LanFlightLink({
      onState: (state) => {
        remoteState = state;
        remoteReceivedAt = performance.now();
        if (remoteAircraft !== state.aircraft) {
          remoteAircraft = state.aircraft;
          void renderer.setRemoteAircraftPreset(state.aircraft).catch((error: unknown) => {
            showError(error);
            lanStatus.textContent = `Remote aircraft could not be loaded: ${String(error)}`;
          });
        }
      },
      onOpen: () => {
        lanConnected = true;
        lanStatus.textContent = "Connected. Waiting for the other aircraft.";
        updateLanButtons();
      },
      onClose: (reason) => disconnectLan(reason),
    });
  }

  async function beginLan(role: "host" | "joiner"): Promise<void> {
    const generation = ++lanGeneration;
    lanRole = role;
    lanBusy = true;
    lanOutput.value = "";
    try {
      lanLink = makeLanLink();
      updateLanButtons();
      lanStatus.textContent = "Gathering local network candidates...";
      const output = role === "host"
        ? await lanLink.createOfferJson()
        : await lanLink.acceptOfferAndCreateAnswerJson(lanInput.value);
      if (generation !== lanGeneration) return;
      lanOutput.value = output;
      lanStatus.textContent = role === "host"
        ? "Send the offer to the joiner, then paste and accept their answer."
        : "Send the answer to the host. Waiting for connection...";
      lanBusy = false;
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
    if (!lanLink || lanBusy) return;
    const generation = lanGeneration;
    lanBusy = true;
    updateLanButtons();
    void lanLink.acceptAnswerJson(lanInput.value).then(() => {
      if (generation !== lanGeneration) return;
      lanBusy = false;
      lanRole = null;
      if (!lanConnected) lanStatus.textContent = "Answer accepted. Waiting for connection...";
      updateLanButtons();
    }).catch((error: unknown) => {
      if (generation !== lanGeneration) return;
      console.error(error);
      lanBusy = false;
      lanStatus.textContent = `Could not accept answer: ${String(error)}`;
      updateLanButtons();
    });
  });
  lanDisconnectBtn.addEventListener("click", () => disconnectLan());
  updateLanButtons();

  function updateLan(now: number, deltaSeconds: number): void {
    if (lanLink && loadedMap && now - lastLanSend >= 1000 / 30) {
      lastLanSend = now;
      const s = sim.snapshot;
      lanLink.sendState({
        x: s[0], y: s[1], z: s[2], vx: s[3], vy: s[4], vz: s[5],
        qx: s[7], qy: s[8], qz: s[9], qw: s[6], throttle: s[15],
        map: loadedMap, aircraft: currentPreset(),
      });
    }
    if (!lanConnected || !remoteState) return;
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

  crashDetector.reset(sim.snapshot);
  previous.set(sim.snapshot);
  const isTouchDevice = window.matchMedia("(pointer: coarse)").matches;
  let syncTouchThrottle = (_value: number): void => { };
  let touchGunPointerId: number | undefined;

  function cancelTouchGun(): void {
    const pointerId = touchGunPointerId;
    touchGunPointerId = undefined;
    stick.cancelTouchGun();
    pendingTouchGunFire = false;
    if (pointerId !== undefined && mobileGunBtn.hasPointerCapture(pointerId)) {
      mobileGunBtn.releasePointerCapture(pointerId);
    }
  }

  function resetFlight(): void {
    if (!validateSelection()) return;
    cancelTouchGun();
    pendingGunFire = false;
    explosionAudio.stop();
    const aircraft = configs[currentPreset()];
    const loadout = getCombatLoadout(aircraft);
    mobileGunBtn.hidden = (loadout.gunRounds ?? 0) <= 0;
    sim.setAircraft(
      aircraft.physics,
      currentStartMode(),
      renderer.startPosition,
      getStoresMassKg(aircraft, loadout)
    );
    const externalCount = (loadout.externalMissileCount ?? 0) + (loadout.externalSidewinderCount ?? 0);
    sim.setPayloadDragAreaM2(getExternalStoresDragAreaM2(externalCount, externalCount));
    aircraftAudio.resetEngine(sim.snapshot[14]);
    sim.configureCarrierCatapult(currentMap() === "carrier" && currentStartMode() === "ground");
    combat.reset(
      sim.snapshot,
      loadout.missileCount > 0 || loadout.flareCount > 0,
      loadout
    );
    stick.resetTargetCycles();
    combat.setEnemiesEnabled(features.enableEnemies, sim.snapshot);
    previousCombatAudioFrame = combat.getFrame(sim.snapshot);
    startMissionBriefing();
    resupplyDetector.reset();
    combatAudio.setIncoming(false);
    combatAudio.setGunFiring(false);
    previous.set(sim.snapshot);
    crashDetector.reset(sim.snapshot);
    crashed = false;
    setFlightUnloadGuard(true);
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
    cancelTouchGun();
    setFlightUnloadGuard(false);
    renderer.startCrash(sim.snapshot, configs[currentPreset()].targetMaxDimensionMeters);
    explosionAudio.play();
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
    (enabled) => {
      mouseControlStatus.hidden = !enabled;
      mouseControlButton.textContent = `Mouse control: ${enabled ? "On" : "Off"} (M)`;
      setMousePointerLock(enabled);
    },
    {
      stick: touchStickEl,
      throttle: touchThrottleEl,
    },
    () => !crashed,
    () => (getCombatLoadout(configs[currentPreset()]).gunRounds ?? 0) > 0
  );
  const setMousePointerLock = createMousePointerLock(
    sceneCanvas,
    () => stick.toggleMouseControl(),
    showError
  );
  syncTouchThrottle = (value) => stick.setTouchThrottle(value);
  mobileGunBtn.hidden = (initialLoadout.gunRounds ?? 0) <= 0;
  mobileGunBtn.addEventListener("pointerdown", (event) => {
    if (touchGunPointerId !== undefined || crashed || pausedAt !== undefined || mobileGunBtn.hidden) return;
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
  window.addEventListener("blur", cancelTouchGun);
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
    renderer.setResolutionScale(Number(renderResolutionEl.value));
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
  let followAircraftOrientation = true;
  cameraOrientationBtn.addEventListener("click", () => {
    followAircraftOrientation = !followAircraftOrientation;
    renderer.setFollowAircraftOrientation(followAircraftOrientation);
    cameraOrientationBtn.textContent = `Follow aircraft orientation: ${followAircraftOrientation ? "On" : "Off"}`;
    cameraOrientationBtn.setAttribute("aria-pressed", String(followAircraftOrientation));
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
    enemiesBtn.textContent = `Enemies: ${features.enableEnemies ? "On" : "Off"}`;
    enemiesBtn.setAttribute("aria-pressed", String(features.enableEnemies));
  }
  updateEnemiesButton();
  enemiesBtn.addEventListener("click", () => {
    features.enableEnemies = !features.enableEnemies;
    combat.setEnemiesEnabled(features.enableEnemies, sim.snapshot);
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

  playerGuidanceEl.addEventListener("change", () => {
    combat.setGuidanceChance("player", Number(playerGuidanceEl.value));
  });
  enemyGuidanceEl.addEventListener("change", () => {
    combat.setGuidanceChance("enemy", Number(enemyGuidanceEl.value));
  });
  gunHitRadiusEl.addEventListener("change", () => {
    const radius = Number(gunHitRadiusEl.value);
    combat.setGunHitRadius(radius);
    gunRadiusByAircraft.set(currentPreset(), radius);
  });

  function updateMissileAssistButton(): void {
    missileAssistBtn.textContent =
      `Always Hit Cheat: ${features.guaranteePlayerMissileHits ? "On" : "Off"}`;
    missileAssistBtn.setAttribute("aria-pressed", String(features.guaranteePlayerMissileHits));
  }
  updateMissileAssistButton();
  missileAssistBtn.addEventListener("click", () => {
    features.guaranteePlayerMissileHits = !features.guaranteePlayerMissileHits;
    combat.setGuaranteedPlayerMissileHits(features.guaranteePlayerMissileHits);
    updateMissileAssistButton();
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
      !event.repeat &&
      (!event.ctrlKey || (!crashed && isFlightControlShortcut(event))) &&
      !event.altKey &&
      !event.metaKey &&
      !(target instanceof HTMLInputElement) &&
      !(target instanceof HTMLSelectElement) &&
      !(target instanceof HTMLTextAreaElement) &&
      !(target instanceof HTMLElement && target.isContentEditable)
    ) {
      if (
        event.key === "Enter" && crashed && !event.shiftKey &&
        !(target instanceof HTMLButtonElement) && !(target instanceof HTMLAnchorElement)
      ) {
        event.preventDefault();
        resetFlight();
      } else if (event.code === "KeyP" && !crashed) {
        if (pausedAt === undefined) {
          pausedAt = performance.now();
          pauseIndicator.hidden = false;
          fpsCounter.reset();
          if (showFps) fpsIndicator.value = "FPS --";
        } else {
          const now = performance.now();
          if (missionMessageExpiresAt > 0) missionMessageExpiresAt += now - pausedAt;
          pausedAt = undefined;
          pauseIndicator.hidden = true;
          lastTime = now;
        }
        stick.sample(0.001);
        cancelTouchGun();
        stick.resetTargetCycles();
        pendingMissileFire = false;
        pendingGunFire = false;
        pendingMouseFlare = false;
        combatAudio.setGunFiring(false);
      } else if (event.code === "KeyH") {
        if (helpPanel.classList.contains("collapsed")) showHelpTemporarily();
        else {
          setHelpOpen(false);
          if (helpTimeout !== undefined) window.clearTimeout(helpTimeout);
          helpTimeout = undefined;
        }
      }
    }
  });

  showHelpTemporarily();

  const initialMix = Number(audioMixEl.value);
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
    updateAircraftOptions();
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

  loadoutEl.addEventListener("change", () => {
    loadoutByAircraft.set(currentPreset(), loadoutEl.value);
    resetFlight();
  });

  startModeEl.addEventListener("change", () => {
    if (!validateSelection()) return;
    rememberSelection();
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
    const rawValue = sceneUpdateIntervalInput.value.trim();
    const value = Number(rawValue);
    if (rawValue.length === 0 || !Number.isFinite(value) || value < 0.01) {
      showError(new RangeError("Scene update interval must be at least 0.01 seconds"));
      return;
    }
    sceneUpdateInterval = value;
    setStatus("");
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
    rememberSelection();
    const preset = currentMap();
    loadedMap = null;
    renderer.hideRemoteAircraft();
    if (preset === "carrier") setStatus("Loading aircraft carrier...");
    void renderer
      .setMapPreset(preset)
      .then(() => {
        if (currentMap() !== preset) return;
        loadedMap = preset;
        resetFlight();
        setStatus("");
      })
      .catch(showError);
  });

  resetBtn.addEventListener("click", resetFlight);
  crashOverlay.addEventListener("click", (event) => {
    if (event.target instanceof HTMLAnchorElement) return;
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
    audioManager.setBusEnabled("effects", audioEnabled);
    audioManager.setBusEnabled("radio", audioEnabled && radioEnabled);
    audioManager.setBusEnabled("music", audioEnabled);
    stallAudio.setEnabled(audioEnabled);
    combatAudio.setEnabled(audioEnabled);
    explosionAudio.setEnabled(audioEnabled);
    missionAudio.setEnabled(audioEnabled && radioEnabled);
    radioChatterAudio.setEnabled(audioEnabled && radioEnabled);
    void aircraftAudio
      .setEnabled(audioEnabled && !crashed)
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
    if (!crashed) stick.requestTargetCycle();
  });

  audioMixEl.addEventListener("input", () => {
    const mix = Number(audioMixEl.value);
    audioManager.setMix(mix);
    audioMixValueEl.value = String(mix);
  });

  const fixedDt = 1 / 120;
  let accumulator = 0;
  let lastTime = performance.now();
  let pendingMissileFire = false;
  let pendingGunFire = false;
  let pendingTouchGunFire = false;
  let pendingMouseFlare = false;

  function frame(now: number): void {
    const rawDt = Math.min(Math.max((now - lastTime) / 1000, 0), 0.1);
    lastTime = now;
    updateLan(now, rawDt);
    if (pausedAt !== undefined) {
      stick.sample(rawDt);
      stick.resetTargetCycles();
      pendingMissileFire = false;
      pendingGunFire = false;
      pendingTouchGunFire = false;
      pendingMouseFlare = false;
      combatAudio.setGunFiring(false);
      requestAnimationFrame(frame);
      return;
    }
    accumulator += rawDt;

    const ctrl = stick.sample(rawDt);
    pendingMissileFire ||= ctrl.mouseFireRequested || ctrl.touchFireRequested;
    pendingGunFire ||= ctrl.mouseGunRequested;
    pendingTouchGunFire ||= ctrl.touchGunRequested;
    pendingMouseFlare ||= ctrl.mouseFlareRequested;
    while (accumulator >= fixedDt) {
      if (!crashed) {
        previous.set(sim.snapshot);
        const groundHeight = world.groundHeight(previous[0], previous[2]);
        const onCarrier = renderer.isOnCarrierDeck(previous[0], previous[2]) &&
          previous[1] <= groundHeight + 2.05;
        const carrierMotion = renderer.advanceCarrier(fixedDt);
        const previousThrottle = sim.snapshot[14];
        sim.step(fixedDt, ctrl.buttons, ctrl, groundHeight, ctrl.throttle,
          onCarrier ? carrierMotion : undefined);
        aircraftAudio.updateThrottle(previousThrottle, sim.snapshot[14]);
        const combatButtons = stick.consumeTargetCycle(
          ctrl.buttons | (pendingMissileFire ? BTN_MISSILE_FIRE : 0) |
          (pendingMouseFlare ? BTN_FLARE_DROP : 0) |
          ((ctrl.mouseGunHeld || ctrl.touchGunHeld || pendingGunFire || pendingTouchGunFire) ? BTN_GUN_FIRE : 0)
        );
        combat.step(
          fixedDt, sim.snapshot, combatButtons, groundHeightAt,
          sim.remainingFuelKg / sim.fuelCapacityKg
        );
        const aircraft = configs[currentPreset()];
        sim.setPayloadMassKg(combat.getPayloadMassKg(aircraft));
        sim.setPayloadDragAreaM2(combat.getPayloadDragAreaM2());
        if (resupplyDetector.check(
          sim.snapshot,
          renderer.startPosition,
          groundHeightAt,
          sim.currentStallSpeedMps
        )) {
          sim.refuel();
          combat.resupply();
          showMissionMessage({
            text: "reloaded",
            type: "update",
          }, mission.waves.reloadedMessageDurationSec * 1_000);
          sim.setPayloadMassKg(combat.getPayloadMassKg(aircraft));
          sim.setPayloadDragAreaM2(combat.getPayloadDragAreaM2());
        }
        pendingMissileFire = false;
        pendingGunFire = false;
        pendingTouchGunFire = false;
        pendingMouseFlare = false;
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
    if (crashed) {
      pendingMissileFire = false;
      pendingGunFire = false;
      pendingTouchGunFire = false;
      pendingMouseFlare = false;
      stick.resetTargetCycles();
    }

    const combatFrame = combat.getFrame(sim.snapshot);
    combatAudio.setGunFiring(
      !crashed && combatFrame.gunCapacity > 0 &&
      (((ctrl.mouseGunHeld || ctrl.touchGunHeld) && combatFrame.gunAmmo > 0) ||
        combatFrame.gunShotCount > previousCombatAudioFrame.gunShotCount)
    );
    if (combatFrame.wave > previousCombatAudioFrame.wave) {
      showMissionMessage({
        text: `wave ${combatFrame.wave} inbound`,
        type: "update",
      }, 3_000);
    }
    if (!previousCombatAudioFrame.missionComplete && combatFrame.missionComplete) {
      showMissionMessage({ text: "mission accomplished", type: "complete" });
    }
    if (!crashed) {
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
    }
    previousCombatAudioFrame = combatFrame;
    combatAudio.setIncoming(!crashed && combatFrame.nearestThreatDistM !== null);
    if (!crashed) renderer.advanceSceneClock(rawDt, timerate);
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
      crashed ? sim.snapshot : previous,
      crashed ? 1 : accumulator / fixedDt,
      combatFrame,
      ctrl.rearView
    );
    if (showFps && !document.hidden) {
      const fps = fpsCounter.recordFrame(now);
      if (fps !== undefined) fpsIndicator.value = `FPS ${fps}`;
    }
    if (!crashed) {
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
        renderer.carrierPosition
      );
    }
    requestAnimationFrame(frame);
  }

  setFlightUnloadGuard(true);
  requestAnimationFrame(frame);
}

void start().catch(showError);
