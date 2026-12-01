import type { CombatContact } from "./combat";

const MID_RANGE_FLYBY_DISTANCE_M = 6_000;
const CLOSE_FLYBY_DISTANCE_M = 2_000;

export class CombatAudio {
  private readonly incomingWarning: HTMLAudioElement;
  private readonly lockAlert: HTMLAudioElement;
  private readonly missileLaunch: HTMLAudioElement;
  private readonly missileNearMiss: HTMLAudioElement;
  private readonly flare: HTMLAudioElement;
  private readonly midRangeFlyby: HTMLAudioElement;
  private readonly closeFlyby: HTMLAudioElement;
  private readonly enemyFlybyBands = new Map<string, "far" | "mid" | "close">();
  private enabled = true;
  private incoming = false;
  private playbackUnlocked = false;
  private pendingStart = false;
  private generation = 0;

  constructor(private readonly onError: (error: unknown) => void) {
    const audioBase = new URL(`${import.meta.env.BASE_URL}audio/`, document.baseURI);
    const createAudio = (filename: string): HTMLAudioElement => {
      const audio = new Audio(new URL(filename, audioBase).href);
      audio.preload = "auto";
      return audio;
    };
    this.incomingWarning = createAudio("warning-beeping-sound.mp3");
    this.incomingWarning.loop = true;
    this.lockAlert = createAudio("alert.mp3");
    this.missileLaunch = createAudio("missile-launch-blast.mp3");
    this.missileNearMiss = createAudio("missile-near-miss-sound.mp3");
    this.flare = createAudio("flare.mp3");
    this.midRangeFlyby = createAudio("fighter-jet-overhead.mp3");
    this.closeFlyby = createAudio("f-106-fly-by-loud.mp3");
    this.setMix(8);
    window.addEventListener("click", this.unlockPlayback);
    window.addEventListener("keydown", this.unlockPlayback);
  }

  public setMix(mix: number): void {
    const soundShare = (10 - Math.max(0, Math.min(10, mix))) / 10;
    this.incomingWarning.volume = 0.65 * soundShare;
    this.lockAlert.volume = 0.65 * soundShare;
    this.missileLaunch.volume = 0.8 * soundShare;
    this.missileNearMiss.volume = 0.75 * soundShare;
    this.flare.volume = 0.65 * soundShare;
    this.midRangeFlyby.volume = 0.5 * soundShare;
    this.closeFlyby.volume = 0.7 * soundShare;
  }

  public setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    if (enabled) {
      this.updateIncomingPlayback();
    } else {
      for (const audio of this.audioElements) {
        audio.pause();
        audio.currentTime = 0;
      }
    }
  }

  public setIncoming(incoming: boolean): void {
    if (this.incoming === incoming) return;
    this.incoming = incoming;
    this.updateIncomingPlayback();
  }

  public playLockAcquired(): void {
    this.playCue(this.lockAlert, "Target lock audio playback failed");
  }

  public playMissileLaunch(): void {
    this.playCue(this.missileLaunch, "Missile launch audio playback failed");
  }

  public playMissileNearMiss(): void {
    this.playCue(this.missileNearMiss, "Missile near-miss audio playback failed");
  }

  public playFlare(): void {
    this.playCue(this.flare, "Flare audio playback failed");
  }

  public updateEnemyFlybys(enemies: readonly CombatContact[], snapshot: Float64Array): void {
    const activeIds = new Set<string>();
    for (const enemy of enemies) {
      activeIds.add(enemy.id);
      const distance = Math.hypot(
        enemy.x - snapshot[0],
        enemy.y - snapshot[1],
        enemy.z - snapshot[2]
      );
      const band = distance <= CLOSE_FLYBY_DISTANCE_M
        ? "close"
        : distance <= MID_RANGE_FLYBY_DISTANCE_M
          ? "mid"
          : "far";
      const previousBand = this.enemyFlybyBands.get(enemy.id) ?? "far";
      if (band === "close" && previousBand !== "close") {
        this.playCue(this.closeFlyby, "Close enemy flyby audio playback failed");
      } else if (band === "mid" && previousBand === "far") {
        this.playCue(this.midRangeFlyby, "Mid-range enemy flyby audio playback failed");
      }
      this.enemyFlybyBands.set(enemy.id, band);
    }

    for (const enemyId of this.enemyFlybyBands.keys()) {
      if (!activeIds.has(enemyId)) this.enemyFlybyBands.delete(enemyId);
    }
  }

  private get audioElements(): HTMLAudioElement[] {
    return [
      this.incomingWarning,
      this.lockAlert,
      this.missileLaunch,
      this.missileNearMiss,
      this.flare,
      this.midRangeFlyby,
      this.closeFlyby,
    ];
  }

  private unlockPlayback = (): void => {
    this.playbackUnlocked = true;
    window.removeEventListener("click", this.unlockPlayback);
    window.removeEventListener("keydown", this.unlockPlayback);
    if (this.pendingStart) this.updateIncomingPlayback();
  };

  private playCue(audio: HTMLAudioElement, message: string): void {
    if (!this.enabled) return;
    audio.pause();
    audio.currentTime = 0;
    void audio.play().catch((error: unknown) => {
      if (!this.playbackUnlocked && error instanceof DOMException && error.name === "NotAllowedError") {
        return;
      }
      this.onError(new Error(message, { cause: error }));
    });
  }

  private updateIncomingPlayback(): void {
    const generation = ++this.generation;
    this.pendingStart = false;
    if (!this.enabled || !this.incoming) {
      this.incomingWarning.pause();
      this.incomingWarning.currentTime = 0;
      return;
    }

    void this.incomingWarning.play().catch((error: unknown) => {
      if (generation !== this.generation) return;
      if (!this.playbackUnlocked && error instanceof DOMException && error.name === "NotAllowedError") {
        this.pendingStart = true;
        return;
      }
      this.onError(new Error("Incoming missile warning audio playback failed", { cause: error }));
    });
  }
}
