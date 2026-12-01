import { AudioManager } from "./audio/AudioManager";

export class StallAudio {
  private readonly warning: HTMLAudioElement;
  private enabled = true;
  private stalled = false;
  private pendingStart = false;
  private generation = 0;

  constructor(
    private readonly onError: (error: unknown) => void,
    private readonly audio: AudioManager = new AudioManager()
  ) {
    this.warning = this.audio.createTrack("stall_warning");
    this.setMix(8);
    this.audio.onUnlock(this.unlockPlayback);
  }

  public setMix(mix: number): void {
    this.audio.setMix(mix);
  }

  public setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    this.updatePlayback();
  }

  public setStalled(stalled: boolean): void {
    if (this.stalled === stalled) return;
    this.stalled = stalled;
    this.updatePlayback();
  }

  private unlockPlayback = (): void => {
    if (this.pendingStart) this.updatePlayback();
  };

  private updatePlayback(): void {
    const generation = ++this.generation;
    this.pendingStart = false;
    if (!this.enabled || !this.stalled) {
      this.audio.stop(this.warning);
      return;
    }

    void this.audio.play(this.warning).catch((error: unknown) => {
      if (generation !== this.generation) return;
      if (!this.audio.isUnlocked && error instanceof DOMException && error.name === "NotAllowedError") {
        this.pendingStart = true;
        return;
      }
      this.onError(new Error("Stall warning audio playback failed", { cause: error }));
    });
  }
}
