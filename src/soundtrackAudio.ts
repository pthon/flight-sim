export class SoundtrackAudio {
  private readonly tracks: HTMLAudioElement[];
  private enabled = false;
  private currentTrack = 0;
  private playbackUnlocked = false;
  private pendingStart = false;
  private mix = 8;

  constructor(private readonly onError: (error: unknown) => void) {
    const soundtrackBase = new URL(
      `${import.meta.env.BASE_URL}soundtracks/`,
      document.baseURI
    );
    this.tracks = ["Intercept_Track.mp3", "Throttle_Down_Easy.mp3", "Vertical_Pursuit.mp3"].map(
      (filename) => {
        const track = new Audio(new URL(filename, soundtrackBase).href);
        track.preload = "auto";
        return track;
      }
    );

    this.setMix(this.mix);
    this.tracks.forEach((track, index) => {
      track.addEventListener("ended", () => this.playNext(index));
    });

    window.addEventListener("click", this.unlockPlayback);
    window.addEventListener("keydown", this.unlockPlayback);
  }

  public get isEnabled(): boolean {
    return this.enabled;
  }

  public setMix(mix: number): void {
    this.mix = Math.max(0, Math.min(10, mix));
    const musicShare = this.mix / 10;
    for (const track of this.tracks) {
      track.volume = 0.35 * musicShare;
    }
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
    this.currentTrack = 0;
    try {
      await this.startOrDefer();
      return this.enabled;
    } catch (error) {
      throw this.createPlaybackError(error);
    }
  }

  private unlockPlayback = (): void => {
    this.playbackUnlocked = true;
    window.removeEventListener("click", this.unlockPlayback);
    window.removeEventListener("keydown", this.unlockPlayback);

    if (!this.pendingStart || !this.enabled) return;
    this.pendingStart = false;
    void this.tracks[this.currentTrack].play().catch((error: unknown) => {
      this.onError(this.createPlaybackError(error));
    });
  };

  private async startOrDefer(): Promise<void> {
    try {
      await this.tracks[this.currentTrack].play();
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
      throw error;
    }
  }

  private playNext(endedTrack: number): void {
    if (!this.enabled || endedTrack !== this.currentTrack) return;

    this.currentTrack = (this.currentTrack + 1) % this.tracks.length;
    const nextTrack = this.tracks[this.currentTrack];
    nextTrack.currentTime = 0;
    void nextTrack.play().catch((error: unknown) => {
      this.onError(this.createPlaybackError(error));
    });
  }

  private stopTracks(): void {
    for (const track of this.tracks) {
      track.pause();
      track.currentTime = 0;
    }
    this.currentTrack = 0;
  }

  private createPlaybackError(error: unknown): Error {
    this.enabled = false;
    this.stopTracks();
    return new Error("Soundtrack playback failed", { cause: error });
  }
}
