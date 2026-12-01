import { AudioManager } from "./audio/AudioManager";

const RADIO_PAUSE_MS = 20_000;
const INITIAL_CHATTER_DELAY_MS = 5_000;

export class RadioChatterAudio {
  private readonly chatter: HTMLAudioElement;
  private enabled = false;
  private pendingStart = false;
  private delayTimer: number | undefined;
  private generation = 0;
  private startRequested = false;
  private firstPlaybackStarted = false;

  constructor(
    private readonly onError: (error: unknown) => void,
    private readonly audio: AudioManager = new AudioManager()
  ) {
    this.chatter = this.audio.createTrack("radio_chatter");
    this.chatter.addEventListener("ended", this.onTrackEnded);
    this.audio.onUnlock(this.unlockPlayback);
  }

  public setMix(mix: number): void {
    this.audio.setMix(mix);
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
    this.audio.stop(this.chatter);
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
    if (this.pendingStart && this.enabled) {
      this.pendingStart = false;
      this.startPlayback(this.generation);
    }
  };

  private startPlayback(generation: number): void {
    this.chatter.currentTime = 0;
    void this.audio.play(this.chatter).then(
      () => {
        if (generation !== this.generation) return;
        this.pendingStart = false;
        this.firstPlaybackStarted = true;
      },
      (error: unknown) => {
        if (generation !== this.generation) return;
        if (!this.audio.isUnlocked && this.isAutoplayBlocked(error)) {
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
