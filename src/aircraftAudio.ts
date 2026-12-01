import type { AircraftPresetId } from "./aircraftConfig";

export class AircraftAudio {
  private readonly startup: HTMLAudioElement;
  private readonly idle: HTMLAudioElement;
  private readonly powerDown: HTMLAudioElement;
  private enabled = true;
  private playbackUnlocked = false;
  private pendingStart = false;
  private engineStartRequested = false;
  private throttleDownActive = false;
  private throttleDownMinimum = 0;
  private engineRestartReady = false;
  private activePreset: AircraftPresetId = "f22";
  private mix = 8;

  constructor(private readonly onError: (error: unknown) => void) {
    const audioBase = new URL(
      `${import.meta.env.BASE_URL}models/F22-Raptor/`,
      document.baseURI
    );
    const effectsBase = new URL(`${import.meta.env.BASE_URL}audio/`, document.baseURI);
    this.startup = new Audio(
      new URL("f16-fighter-jet-start-up.mp3", audioBase).href
    );
    this.idle = new Audio(new URL("idle-f-22-jet-plane.mp3", audioBase).href);
    this.powerDown = new Audio(new URL("jet-engine-powering-down.mp3", effectsBase).href);
    this.startup.preload = "auto";
    this.idle.preload = "auto";
    this.powerDown.preload = "auto";
    this.idle.loop = true;
    this.setMix(this.mix);

    this.startup.addEventListener("ended", () => {
      if (!this.enabled || !this.engineStartRequested || this.activePreset !== "f22") return;
      void this.idle
        .play()
        .catch((error: unknown) => this.onError(this.createPlaybackError(error)));
    });

    window.addEventListener("click", this.unlockPlayback);
    window.addEventListener("keydown", this.unlockPlayback);
  }

  public get isEnabled(): boolean {
    return this.enabled;
  }

  public setMix(mix: number): void {
    this.mix = Math.max(0, Math.min(10, mix));
    const soundShare = (10 - this.mix) / 10;
    this.startup.volume = 0.65 * soundShare;
    this.idle.volume = 0.4 * soundShare;
    this.powerDown.volume = 0.65 * soundShare;
  }

  public async setAircraft(preset: AircraftPresetId): Promise<void> {
    if (this.activePreset !== preset) this.resetEngine();
    this.activePreset = preset;
    if (preset !== "f22" || !this.enabled) {
      this.stopTracks();
      return;
    }

    if (this.engineStartRequested) await this.startOrDefer();
  }

  public async startEngine(): Promise<void> {
    if (this.activePreset !== "f22" || this.engineStartRequested) return;
    this.engineStartRequested = true;
    if (this.enabled) await this.startOrDefer();
  }

  public resetEngine(throttle = 0): void {
    this.engineStartRequested = false;
    this.pendingStart = false;
    this.throttleDownActive = false;
    this.throttleDownMinimum = throttle;
    this.engineRestartReady = false;
    this.stopTracks();
  }

  public updateThrottle(previousThrottle: number, throttle: number): void {
    if (throttle < previousThrottle) {
      if (!this.throttleDownActive) {
        this.throttleDownMinimum = previousThrottle;
        this.playThrottleDown();
      }
      this.throttleDownActive = true;
      this.throttleDownMinimum = Math.min(this.throttleDownMinimum, throttle);
      if (!this.engineRestartReady && this.throttleDownMinimum <= 0.1) {
        this.rearmEngineStart();
        this.engineRestartReady = true;
      }
      return;
    }

    if (throttle <= previousThrottle) return;
    if (this.throttleDownActive && throttle - this.throttleDownMinimum >= 0.1) {
      this.throttleDownActive = false;
    }
    if (this.engineRestartReady) this.engineRestartReady = false;
    void this.startEngine().catch(this.onError);
  }

  public rearmEngineStart(): void {
    this.engineStartRequested = false;
    this.pendingStart = false;
    this.startup.pause();
    this.startup.currentTime = 0;
    this.idle.pause();
    this.idle.currentTime = 0;
  }

  public playThrottleDown(): void {
    if (!this.enabled) return;
    this.powerDown.pause();
    this.powerDown.currentTime = 0;
    void this.powerDown.play().catch((error: unknown) => {
      if (!this.playbackUnlocked && error instanceof DOMException && error.name === "NotAllowedError") {
        return;
      }
      this.onError(this.createPlaybackError(error));
    });
  }

  public async setEnabled(enabled: boolean): Promise<boolean> {
    if (this.enabled === enabled) return this.enabled;

    if (!enabled) {
      this.enabled = false;
      this.pendingStart = false;
      this.stopTracks();
      return false;
    }

    this.enabled = true;
    if (this.activePreset === "f22" && this.engineStartRequested) {
      await this.startOrDefer();
    }
    return this.enabled;
  }

  private unlockPlayback = (): void => {
    this.playbackUnlocked = true;
    window.removeEventListener("click", this.unlockPlayback);
    window.removeEventListener("keydown", this.unlockPlayback);

    const shouldStart =
      this.pendingStart &&
      this.engineStartRequested &&
      this.enabled &&
      this.activePreset === "f22";
    this.pendingStart = false;
    if (shouldStart) {
      void this.playStartup().catch((error: unknown) => {
        this.onError(this.createPlaybackError(error));
      });
    }
  };

  private async startOrDefer(): Promise<void> {
    if (!this.engineStartRequested || !this.enabled || this.activePreset !== "f22") return;
    try {
      await this.playStartup();
      this.pendingStart = false;
    } catch (error) {
      if (
        !this.playbackUnlocked &&
        error instanceof DOMException &&
        error.name === "NotAllowedError"
      ) {
        this.pendingStart = true;
        return;
      }
      throw this.createPlaybackError(error);
    }
  }

  private async playStartup(): Promise<void> {
    this.idle.pause();
    this.idle.currentTime = 0;
    this.startup.currentTime = 0;
    await this.startup.play();
  }

  private stopTracks(): void {
    this.startup.pause();
    this.startup.currentTime = 0;
    this.idle.pause();
    this.idle.currentTime = 0;
    this.powerDown.pause();
    this.powerDown.currentTime = 0;
  }

  private createPlaybackError(error: unknown): Error {
    this.enabled = false;
    this.pendingStart = false;
    this.stopTracks();
    return new Error("F-22 audio playback failed", { cause: error });
  }
}
