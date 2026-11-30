export class ExplosionAudio {
  private readonly tracks: HTMLAudioElement[];
  private readonly enemyHit: HTMLAudioElement;
  private enabled = true;
  private playbackUnlocked = false;
  private pendingStart = false;
  private active?: HTMLAudioElement;
  private generation = 0;

  constructor(private readonly onError: (error: unknown) => void) {
    const audioBase = new URL(`${import.meta.env.BASE_URL}audio/`, document.baseURI);
    this.tracks = ["explosion.mp3", "explosion_1.mp3"].map((filename) => {
      const track = new Audio(new URL(filename, audioBase).href);
      track.preload = "auto";
      return track;
    });
    this.enemyHit = new Audio(new URL("explosion-bad.mp3", audioBase).href);
    this.enemyHit.preload = "auto";
    this.setMix(8);
    window.addEventListener("click", this.unlockPlayback);
    window.addEventListener("keydown", this.unlockPlayback);
  }

  public setMix(mix: number): void {
    const soundShare = (10 - Math.max(0, Math.min(10, mix))) / 10;
    for (const track of this.tracks) track.volume = 0.8 * soundShare;
    this.enemyHit.volume = 0.4 * soundShare;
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
    this.enemyHit.pause();
    this.enemyHit.currentTime = 0;
    this.startPlayback(this.enemyHit);
  }

  public stop(): void {
    this.generation++;
    this.pendingStart = false;
    if (this.active) {
      this.active.pause();
      this.active.currentTime = 0;
      this.active = undefined;
    }
    this.enemyHit.pause();
    this.enemyHit.currentTime = 0;
  }

  private unlockPlayback = (): void => {
    this.playbackUnlocked = true;
    window.removeEventListener("click", this.unlockPlayback);
    window.removeEventListener("keydown", this.unlockPlayback);
    if (this.pendingStart && this.enabled && this.active) {
      this.pendingStart = false;
      this.startPlayback(this.active);
    }
  };

  private startPlayback(track: HTMLAudioElement): void {
    const generation = this.generation;
    void track.play().catch((error: unknown) => {
      if (generation !== this.generation) return;
      if (!this.playbackUnlocked && error instanceof DOMException && error.name === "NotAllowedError") {
        this.pendingStart = true;
        return;
      }
      this.onError(new Error("Explosion audio playback failed", { cause: error }));
    });
  }
}
