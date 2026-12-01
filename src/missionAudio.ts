import { AudioManager } from "./audio/AudioManager";

export class MissionAudio {
  private readonly briefing: HTMLAudioElement;
  private readonly response: HTMLAudioElement;
  private enabled = true;
  private pendingTrack: HTMLAudioElement | undefined;
  private delayTimer: number | undefined;
  private generation = 0;
  public onComplete: () => void = () => {};

  constructor(
    private readonly onError: (error: unknown) => void,
    private readonly audio: AudioManager = new AudioManager()
  ) {
    this.briefing = this.audio.createTrack("mission_briefing");
    this.response = this.audio.createTrack("mission_response");
    this.setMix(8);
    this.briefing.addEventListener("ended", this.onBriefingEnded);
    this.response.addEventListener("ended", this.onResponseEnded);
    this.audio.onUnlock(this.unlockPlayback);
  }

  public setMix(mix: number): void {
    this.audio.setMix(mix);
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.stop();
  }

  public playBriefing(): void {
    this.stop();
    if (!this.enabled) return;
    this.briefing.currentTime = 0;
    this.startPlayback(this.briefing, this.generation);
  }

  public stop(): void {
    this.generation++;
    this.pendingTrack = undefined;
    if (this.delayTimer !== undefined) {
      window.clearTimeout(this.delayTimer);
      this.delayTimer = undefined;
    }
    for (const track of [this.briefing, this.response]) {
      this.audio.stop(track);
    }
  }

  private readonly onBriefingEnded = (): void => {
    if (!this.enabled) return;
    const generation = this.generation;
    this.delayTimer = window.setTimeout(() => {
      this.delayTimer = undefined;
      if (generation === this.generation && this.enabled) {
        this.response.currentTime = 0;
        this.startPlayback(this.response, generation);
      }
    }, 1_000);
  };

  private readonly onResponseEnded = (): void => {
    if (this.enabled) this.onComplete();
  };

  private readonly unlockPlayback = (): void => {
    const pendingTrack = this.pendingTrack;
    this.pendingTrack = undefined;
    if (pendingTrack && this.enabled) {
      this.startPlayback(pendingTrack, this.generation);
    }
  };

  private startPlayback(track: HTMLAudioElement, generation: number): void {
    void this.audio.play(track).catch((error: unknown) => {
      if (generation !== this.generation) return;
      if (!this.audio.isUnlocked && this.isAutoplayBlocked(error)) {
        this.pendingTrack = track;
        return;
      }
      this.onError(new Error("Mission briefing audio playback failed", { cause: error }));
    });
  }

  private isAutoplayBlocked(error: unknown): boolean {
    return typeof error === "object" && error !== null &&
      "name" in error && error.name === "NotAllowedError";
  }
}
