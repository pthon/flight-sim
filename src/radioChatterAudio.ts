const RADIO_PAUSE_MS = 20_000;
const INITIAL_CHATTER_DELAY_MS = 5_000;

export class RadioChatterAudio {
  private readonly chatter: HTMLAudioElement;
  private enabled = false;
  private playbackUnlocked = false;
  private pendingStart = false;
  private delayTimer: number | undefined;
  private generation = 0;
  private startRequested = false;
  private firstPlaybackStarted = false;

  constructor(private readonly onError: (error: unknown) => void) {
    const audioBase = new URL(`${import.meta.env.BASE_URL}audio/`, document.baseURI);
    this.chatter = new Audio(
      new URL("military-radio-communication-chatter.mp3", audioBase).href
    );
    this.chatter.preload = "auto";
    this.chatter.addEventListener("ended", this.onTrackEnded);
    window.addEventListener("click", this.unlockPlayback);
    window.addEventListener("keydown", this.unlockPlayback);
  }

  public setMix(mix: number): void {
    const soundShare = (10 - Math.max(0, Math.min(10, mix))) / 10;
    this.chatter.volume = 0.65 * soundShare;
  }

  public setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    if (!enabled) {
      this.stop();
    } else if (this.startRequested) {
      this.schedulePlayback(
        this.firstPlaybackStarted ? RADIO_PAUSE_MS : INITIAL_CHATTER_DELAY_MS
      );
    }
  }

  public startAfterStartup(): void {
    this.startRequested = true;
    if (this.enabled && !this.firstPlaybackStarted) {
      this.schedulePlayback(INITIAL_CHATTER_DELAY_MS);
    }
  }

  private stop(): void {
    this.generation++;
    this.pendingStart = false;
    if (this.delayTimer !== undefined) {
      window.clearTimeout(this.delayTimer);
      this.delayTimer = undefined;
    }
    this.chatter.pause();
    this.chatter.currentTime = 0;
  }

  private readonly onTrackEnded = (): void => {
    if (this.enabled) this.schedulePlayback(RADIO_PAUSE_MS);
  };

  private schedulePlayback(delayMs: number): void {
    if (this.delayTimer !== undefined) window.clearTimeout(this.delayTimer);
    const generation = this.generation;
    this.delayTimer = window.setTimeout(() => {
      this.delayTimer = undefined;
      if (generation === this.generation && this.enabled) {
        this.startPlayback(generation);
      }
    }, delayMs);
  }

  private readonly unlockPlayback = (): void => {
    this.playbackUnlocked = true;
    window.removeEventListener("click", this.unlockPlayback);
    window.removeEventListener("keydown", this.unlockPlayback);
    if (this.pendingStart && this.enabled) {
      this.pendingStart = false;
      this.startPlayback(this.generation);
    }
  };

  private startPlayback(generation: number): void {
    this.chatter.currentTime = 0;
    void this.chatter.play().then(
      () => {
        if (generation !== this.generation) return;
        this.pendingStart = false;
        this.firstPlaybackStarted = true;
      },
      (error: unknown) => {
        if (generation !== this.generation) return;
        if (!this.playbackUnlocked && this.isAutoplayBlocked(error)) {
          this.pendingStart = true;
          return;
        }
        this.onError(new Error("Radio chatter playback failed", { cause: error }));
      }
    );
  }

  private isAutoplayBlocked(error: unknown): boolean {
    return typeof error === "object" && error !== null &&
      "name" in error && error.name === "NotAllowedError";
  }
}
