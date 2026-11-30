export class SoundtrackAudio {
  private readonly filenames: string[];
  private readonly tracks: HTMLAudioElement[];
  private enabled = false;
  private playing = true;
  private currentTrack: number;
  private playbackUnlocked = false;
  private pendingStart = false;
  private mix = 8;
  public onChange: () => void = () => {};

  constructor(
    private readonly onError: (error: unknown) => void,
    filenames: readonly string[],
    soundtrackBase: URL,
    random: () => number = Math.random
  ) {
    this.filenames = filenames
      .filter((filename) => /\.mp3$/i.test(filename))
      .slice()
      .sort((left, right) => left.localeCompare(right));
    if (this.filenames.length === 0) {
      throw new Error("No MP3 soundtracks were found");
    }

    this.currentTrack = Math.min(
      this.filenames.length - 1,
      Math.floor(random() * this.filenames.length)
    );
    this.tracks = this.filenames.map((filename) => {
      const track = new Audio(new URL(filename, soundtrackBase).href);
      track.preload = "auto";
      return track;
    });

    this.setMix(this.mix);
    this.tracks.forEach((track, index) => {
      track.addEventListener("ended", () => this.onTrackEnded(index));
    });

    window.addEventListener("click", this.unlockPlayback);
    window.addEventListener("keydown", this.unlockPlayback);
  }

  public get isEnabled(): boolean {
    return this.enabled;
  }

  public get isPlaying(): boolean {
    return this.playing;
  }

  public get currentTrackName(): string {
    return this.filenames[this.currentTrack]
      .replace(/\.mp3$/i, "")
      .replace(/_/g, " ");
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

    this.enabled = enabled;
    this.pendingStart = false;
    if (!enabled) {
      this.pauseTracks();
      this.onChange();
      return false;
    }

    try {
      if (this.playing) await this.startOrDefer();
      this.onChange();
      return this.enabled;
    } catch (error) {
      throw this.createPlaybackError(error);
    }
  }

  public async togglePlayback(): Promise<boolean> {
    this.playing = !this.playing;
    this.pendingStart = false;
    if (!this.playing) {
      this.stopTracks();
      this.onChange();
      return false;
    }

    try {
      if (this.enabled) await this.startOrDefer();
      this.onChange();
      return true;
    } catch (error) {
      throw this.createPlaybackError(error);
    }
  }

  public async playPrevious(): Promise<void> {
    await this.selectTrack((this.currentTrack + this.tracks.length - 1) % this.tracks.length);
  }

  public async playNext(): Promise<void> {
    await this.selectTrack((this.currentTrack + 1) % this.tracks.length);
  }

  private unlockPlayback = (): void => {
    this.playbackUnlocked = true;
    window.removeEventListener("click", this.unlockPlayback);
    window.removeEventListener("keydown", this.unlockPlayback);

    if (!this.pendingStart || !this.enabled || !this.playing) return;
    this.pendingStart = false;
    void this.tracks[this.currentTrack].play().then(
      () => this.onChange(),
      (error: unknown) => {
        this.onError(this.createPlaybackError(error));
      }
    );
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

  private async selectTrack(index: number): Promise<void> {
    this.currentTrack = index;
    this.pendingStart = false;
    this.stopTracks();
    this.onChange();
    if (!this.enabled || !this.playing) return;

    try {
      await this.startOrDefer();
      this.onChange();
    } catch (error) {
      throw this.createPlaybackError(error);
    }
  }

  private onTrackEnded(endedTrack: number): void {
    if (!this.enabled || !this.playing || endedTrack !== this.currentTrack) return;

    this.currentTrack = (this.currentTrack + 1) % this.tracks.length;
    const nextTrack = this.tracks[this.currentTrack];
    nextTrack.currentTime = 0;
    void nextTrack.play().then(
      () => this.onChange(),
      (error: unknown) => {
        this.onError(this.createPlaybackError(error));
      }
    );
    this.onChange();
  }

  private pauseTracks(): void {
    for (const track of this.tracks) track.pause();
  }

  private stopTracks(): void {
    for (const track of this.tracks) {
      track.pause();
      track.currentTime = 0;
    }
  }

  private createPlaybackError(error: unknown): Error {
    this.enabled = false;
    this.playing = false;
    this.pendingStart = false;
    this.stopTracks();
    this.onChange();
    return new Error("Soundtrack playback failed", { cause: error });
  }
}
