import { AudioManager } from "./audio/AudioManager";

export class ExplosionAudio {
  private readonly tracks: HTMLAudioElement[];
  private readonly enemyHit: HTMLAudioElement;
  private enabled = true;
  private pendingStart = false;
  private active?: HTMLAudioElement;
  private generation = 0;

  constructor(
    private readonly onError: (error: unknown) => void,
    private readonly audio: AudioManager = new AudioManager()
  ) {
    this.tracks = [
      this.audio.createTrack("explosion"),
      this.audio.createTrack("explosion_alternate"),
    ];
    this.enemyHit = this.audio.createTrack("enemy_hit");
    this.setMix(8);
    this.audio.onUnlock(this.unlockPlayback);
  }

  public setMix(mix: number): void {
    this.audio.setMix(mix);
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.stop();
  }

  public play(): void {
    this.stop();
    if (!this.enabled) return;
    this.active = this.tracks[Math.floor(Math.random() * this.tracks.length)];
    this.startPlayback(this.active);
  }

  public playEnemyHit(): void {
    if (!this.enabled) return;
    this.audio.stop(this.enemyHit);
    this.startPlayback(this.enemyHit);
  }

  public stop(): void {
    this.generation++;
    this.pendingStart = false;
    if (this.active) {
      this.audio.stop(this.active);
      this.active = undefined;
    }
    this.audio.stop(this.enemyHit);
  }

  private unlockPlayback = (): void => {
    if (this.pendingStart && this.enabled && this.active) {
      this.pendingStart = false;
      this.startPlayback(this.active);
    }
  };

  private startPlayback(track: HTMLAudioElement): void {
    const generation = this.generation;
    void this.audio.play(track).catch((error: unknown) => {
      if (generation !== this.generation) return;
      if (!this.audio.isUnlocked && error instanceof DOMException && error.name === "NotAllowedError") {
        this.pendingStart = true;
        return;
      }
      this.onError(new Error("Explosion audio playback failed", { cause: error }));
    });
  }
}
