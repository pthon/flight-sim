export class SoundtrackAudio {
  private readonly filenames: string[];
  private readonly tracks: HTMLAudioElement[];
  private enabled = false;
  private playing = true;
  private currentTrack: number;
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
    return this.enabled && this.playing && !this.pendingStart;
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
    if (this.isPlaying) {
      this.playing = false;
      this.pendingStart = false;
      this.stopTracks();
      this.onChange();
      return false;
    }

    this.playing = true;
    this.pendingStart = false;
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
    window.removeEventListener("click", this.unlockPlayback);
    window.removeEventListener("keydown", this.unlockPlayback);

    if (!this.pendingStart || !this.enabled || !this.playing) return;
    this.pendingStart = false;
    const track = this.tracks[this.currentTrack];
    void track.play().then(
      () => this.onChange(),
      (error: unknown) => this.handlePlaybackRejection(error, track)
    );
  };

  private async startOrDefer(): Promise<void> {
    const track = this.tracks[this.currentTrack];
    try {
      await track.play();
      this.pendingStart = false;
    } catch (error) {
      if (!this.enabled || !this.playing || track !== this.tracks[this.currentTrack]) return;
      if (this.isAutoplayBlocked(error)) {
        this.pendingStart = true;
        this.onChange();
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
      (error: unknown) => this.handlePlaybackRejection(error, nextTrack)
    );
    this.onChange();
  }

  private handlePlaybackRejection(error: unknown, track: HTMLAudioElement): void {
    if (!this.enabled || !this.playing || track !== this.tracks[this.currentTrack]) return;
    if (this.isAutoplayBlocked(error)) {
      this.pendingStart = true;
      this.onChange();
      return;
    }
    this.onError(this.createPlaybackError(error));
  }

  private isAutoplayBlocked(error: unknown): boolean {
    return typeof error === "object" && error !== null &&
      "name" in error && error.name === "NotAllowedError";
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
