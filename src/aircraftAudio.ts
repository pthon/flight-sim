import type { AircraftPresetId } from "./aircraftConfig";

export class AircraftAudio {
  private readonly startup: HTMLAudioElement;
  private readonly idle: HTMLAudioElement;
  private enabled = false;
  private activePreset: AircraftPresetId = "f22";

  constructor(private readonly onError: (error: unknown) => void) {
    const audioBase = new URL(
      `${import.meta.env.BASE_URL}models/F22-Raptor/`,
      document.baseURI
    );
    this.startup = new Audio(
      new URL("f16-fighter-jet-start-up.mp3", audioBase).href
    );
    this.idle = new Audio(new URL("idle-f-22-jet-plane.mp3", audioBase).href);
    this.startup.preload = "auto";
    this.startup.volume = 0.65;
    this.idle.preload = "auto";
    this.idle.loop = true;
    this.idle.volume = 0.4;

    this.startup.addEventListener("ended", () => {
      if (!this.enabled || this.activePreset !== "f22") return;
      void this.idle
        .play()
        .catch((error: unknown) => this.onError(this.createPlaybackError(error)));
    });
  }

  public get isEnabled(): boolean {
    return this.enabled;
  }

  public async setAircraft(preset: AircraftPresetId): Promise<void> {
    this.activePreset = preset;
    if (preset !== "f22" || !this.enabled) {
      this.enabled = false;
      this.stopTracks();
      return;
    }

    try {
      await this.playStartup();
    } catch (error) {
      throw this.createPlaybackError(error);
    }
  }

  public async toggle(): Promise<boolean> {
    if (this.enabled) {
      this.enabled = false;
      this.stopTracks();
      return false;
    }

    this.enabled = true;
    if (this.activePreset === "f22") {
      try {
        await this.playStartup();
      } catch (error) {
        throw this.createPlaybackError(error);
      }
    }
    return this.enabled;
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
  }

  private createPlaybackError(error: unknown): Error {
    this.enabled = false;
    this.stopTracks();
    return new Error("F-22 audio playback failed", { cause: error });
  }
}
