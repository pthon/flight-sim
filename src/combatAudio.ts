import type { CombatContact } from "./combat";
import { AudioManager } from "./audio/AudioManager";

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
  private pendingStart = false;
  private generation = 0;

  constructor(
    private readonly onError: (error: unknown) => void,
    private readonly audio: AudioManager = new AudioManager()
  ) {
    this.incomingWarning = this.audio.createTrack("incoming_warning");
    this.lockAlert = this.audio.createTrack("target_lock");
    this.missileLaunch = this.audio.createTrack("missile_launch");
    this.missileNearMiss = this.audio.createTrack("missile_near_miss");
    this.flare = this.audio.createTrack("flare");
    this.midRangeFlyby = this.audio.createTrack("enemy_flyby_mid");
    this.closeFlyby = this.audio.createTrack("enemy_flyby_close");
    this.setMix(8);
    this.audio.onUnlock(this.unlockPlayback);
  }

  public setMix(mix: number): void {
    this.audio.setMix(mix);
  }

  public setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    if (enabled) {
      this.updateIncomingPlayback();
    } else {
      for (const audio of this.audioElements) {
        this.audio.stop(audio);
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
    if (this.pendingStart) this.updateIncomingPlayback();
  };

  private playCue(audio: HTMLAudioElement, message: string): void {
    if (!this.enabled) return;
    this.audio.stop(audio);
    void this.audio.play(audio).catch((error: unknown) => {
      if (!this.audio.isUnlocked && error instanceof DOMException && error.name === "NotAllowedError") {
        return;
      }
      this.onError(new Error(message, { cause: error }));
    });
  }

  private updateIncomingPlayback(): void {
    const generation = ++this.generation;
    this.pendingStart = false;
    if (!this.enabled || !this.incoming) {
      this.audio.stop(this.incomingWarning);
      return;
    }

    void this.audio.play(this.incomingWarning).catch((error: unknown) => {
      if (generation !== this.generation) return;
      if (!this.audio.isUnlocked && error instanceof DOMException && error.name === "NotAllowedError") {
        this.pendingStart = true;
        return;
      }
      this.onError(new Error("Incoming missile warning audio playback failed", { cause: error }));
    });
  }
}
