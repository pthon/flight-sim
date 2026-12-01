export class MissionAudio {
  private readonly briefing: HTMLAudioElement;
  private readonly response: HTMLAudioElement;
  private enabled = true;
  private playbackUnlocked = false;
  private pendingTrack: HTMLAudioElement | undefined;
  private delayTimer: number | undefined;
  private generation = 0;
  public onComplete: () => void = () => {};

  constructor(private readonly onError: (error: unknown) => void) {
    const audioBase = new URL(`${import.meta.env.BASE_URL}audio/`, document.baseURI);
    this.briefing = this.createAudio(
      "commander-we-are-ready-to-go.mp3",
      audioBase
    );
    this.response = this.createAudio(
      "roger-charlie-we-are-ready-to-rock-military-radio-voice.mp3",
      audioBase
    );
    this.setMix(8);
    this.briefing.addEventListener("ended", this.onBriefingEnded);
    this.response.addEventListener("ended", this.onResponseEnded);
    window.addEventListener("click", this.unlockPlayback);
    window.addEventListener("keydown", this.unlockPlayback);
  }

  public setMix(mix: number): void {
    const soundShare = (10 - Math.max(0, Math.min(10, mix))) / 10;
    this.briefing.volume = 0.65 * soundShare;
    this.response.volume = 0.65 * soundShare;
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
      track.pause();
      track.currentTime = 0;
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
    this.playbackUnlocked = true;
    window.removeEventListener("click", this.unlockPlayback);
    window.removeEventListener("keydown", this.unlockPlayback);
    const pendingTrack = this.pendingTrack;
    this.pendingTrack = undefined;
    if (pendingTrack && this.enabled) {
      this.startPlayback(pendingTrack, this.generation);
    }
  };

  private startPlayback(track: HTMLAudioElement, generation: number): void {
    void track.play().catch((error: unknown) => {
      if (generation !== this.generation) return;
      if (!this.playbackUnlocked && this.isAutoplayBlocked(error)) {
        this.pendingTrack = track;
        return;
      }
      this.onError(new Error("Mission briefing audio playback failed", { cause: error }));
    });
  }

  private createAudio(filename: string, audioBase: URL): HTMLAudioElement {
    const audio = new Audio(new URL(filename, audioBase).href);
    audio.preload = "auto";
    return audio;
  }

  private isAutoplayBlocked(error: unknown): boolean {
    return typeof error === "object" && error !== null &&
      "name" in error && error.name === "NotAllowedError";
  }
}
