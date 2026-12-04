import type { AircraftPresetId } from "./aircraftConfig";
import { AudioManager } from "./audio/AudioManager";

export class AircraftAudio {
  private readonly startup: HTMLAudioElement;
  private readonly idle: HTMLAudioElement;
  private readonly powerDown: HTMLAudioElement;
  private enabled = true;
  private pendingStart = false;
  private engineStartRequested = false;
  private throttleDownActive = false;
  private throttleDownMinimum = 0;
  private engineRestartReady = false;
  private activePreset: AircraftPresetId = "f22";
  private mix = 8;

  constructor(
    private readonly onError: (error: unknown) => void,
    private readonly audio: AudioManager = new AudioManager()
  ) {
    this.startup = this.audio.createTrack("engine_startup");
    this.idle = this.audio.createTrack("engine_idle");
    this.powerDown = this.audio.createTrack("engine_power_down");
    this.setMix(this.mix);

    this.startup.addEventListener("ended", () => {
      if (!this.enabled || !this.engineStartRequested || this.activePreset !== "f22") return;
      void this.audio
        .play(this.idle)
        .catch((error: unknown) => {
          if (this.audio.isAutoplayBlocked(error)) {
            this.pendingStart = true;
            return;
          }
          this.onError(this.createPlaybackError(error));
        });
    });

    this.audio.onUnlock(this.unlockPlayback);
  }

  public get isEnabled(): boolean {
    return this.enabled;
  }

  public setMix(mix: number): void {
    this.mix = Math.max(0, Math.min(10, mix));
    this.audio.setMix(this.mix);
  }

  public async setAircraft(preset: AircraftPresetId): Promise<void> {
    if (this.activePreset !== preset) this.resetEngine();
    this.activePreset = preset;
    if (!this.hasEngineLoop() || !this.enabled) {
      this.stopTracks();
      return;
    }

    if (this.engineStartRequested) await this.startOrDefer();
  }

  public async startEngine(): Promise<void> {
    if (!this.hasEngineLoop() || this.engineStartRequested) return;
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
    this.audio.stop(this.startup);
    this.audio.stop(this.idle);
  }

  public playThrottleDown(): void {
    if (!this.enabled) return;
    if (this.audio.isPlaying(this.startup)) this.rearmEngineStart();
    this.audio.stop(this.powerDown);
    void this.audio.play(this.powerDown).catch((error: unknown) => {
      if (this.audio.isAutoplayBlocked(error)) return;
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
    if (this.hasEngineLoop() && this.engineStartRequested) {
      await this.startOrDefer();
    }
    return this.enabled;
  }

  private unlockPlayback = (): void => {
    const shouldStart =
      this.pendingStart &&
      this.engineStartRequested &&
      this.enabled &&
      this.hasEngineLoop();
    this.pendingStart = false;
    if (shouldStart) {
      void this.startOrDefer().catch(this.onError);
    }
  };

  private async startOrDefer(): Promise<void> {
    if (!this.engineStartRequested || !this.enabled || !this.hasEngineLoop()) return;
    try {
      if (this.activePreset === "f22") {
        await this.playStartup();
      } else {
        await this.audio.play(this.idle);
      }
      this.pendingStart = false;
    } catch (error) {
      if (this.audio.isAutoplayBlocked(error)) {
        this.pendingStart = true;
        return;
      }
      throw this.createPlaybackError(error);
    }
  }

  private async playStartup(): Promise<void> {
    this.audio.stop(this.idle);
    this.startup.currentTime = 0;
    await this.audio.play(this.startup);
  }

  private stopTracks(): void {
    this.audio.stop(this.startup);
    this.audio.stop(this.idle);
    this.audio.stop(this.powerDown);
  }

  private hasEngineLoop(): boolean {
    return this.activePreset === "f22" || this.activePreset === "f35c";
  }

  private createPlaybackError(error: unknown): Error {
    this.enabled = false;
    this.pendingStart = false;
    this.stopTracks();
    return new Error("Aircraft audio playback failed", { cause: error });
  }
}
