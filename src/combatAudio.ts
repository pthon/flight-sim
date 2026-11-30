export class CombatAudio {
  private readonly warning: HTMLAudioElement;
  private enabled = true;
  private incoming = false;
  private playbackUnlocked = false;
  private pendingStart = false;
  private generation = 0;

  constructor(private readonly onError: (error: unknown) => void) {
    const audioBase = new URL(`${import.meta.env.BASE_URL}audio/`, document.baseURI);
    this.warning = new Audio(new URL("warning-beeping-sound.mp3", audioBase).href);
    this.warning.preload = "auto";
    this.warning.loop = true;
    this.setMix(8);
    window.addEventListener("click", this.unlockPlayback);
    window.addEventListener("keydown", this.unlockPlayback);
  }

  public setMix(mix: number): void {
    this.warning.volume = 0.65 * (10 - Math.max(0, Math.min(10, mix))) / 10;
  }

  public setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    this.updatePlayback();
  }

  public setIncoming(incoming: boolean): void {
    if (this.incoming === incoming) return;
    this.incoming = incoming;
    this.updatePlayback();
  }

  private unlockPlayback = (): void => {
    this.playbackUnlocked = true;
    window.removeEventListener("click", this.unlockPlayback);
    window.removeEventListener("keydown", this.unlockPlayback);
    if (this.pendingStart) this.updatePlayback();
  };

  private updatePlayback(): void {
    const generation = ++this.generation;
    this.pendingStart = false;
    if (!this.enabled || !this.incoming) {
      this.warning.pause();
      this.warning.currentTime = 0;
      return;
    }

    void this.warning.play().catch((error: unknown) => {
      if (generation !== this.generation) return;
      if (!this.playbackUnlocked && error instanceof DOMException && error.name === "NotAllowedError") {
        this.pendingStart = true;
        return;
      }
      this.onError(new Error("Incoming missile warning audio playback failed", { cause: error }));
    });
  }
}
