import { AudioManager } from "./audio/AudioManager";

export class SoundtrackAudio {
  private readonly filenames: string[];
  private readonly tracks: HTMLAudioElement[];
  private enabled = false;
  private playing = true;
  private currentTrack: number;
  private pendingStart = false;
  private mix = 8;
  private readonly mediaSession = typeof navigator !== "undefined" && "mediaSession" in navigator
    ? navigator.mediaSession
    : undefined;
  public onChange: () => void = () => {};

  constructor(
    private readonly onError: (error: unknown) => void,
    filenames: readonly string[],
    soundtrackBase: URL,
    random: () => number = Math.random,
    private readonly audio: AudioManager = new AudioManager()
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
    this.tracks = this.filenames.map((filename) =>
      this.audio.createExternalTrack(
        new URL(filename, soundtrackBase).href,
        "music",
        0.35
      )
    );

    this.setMix(this.mix);
    this.tracks.forEach((track, index) => {
      track.addEventListener("ended", () => this.onTrackEnded(index));
    });

    this.audio.onUnlock(this.unlockPlayback);
    this.configureMediaSession();
    this.notifyChange();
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
    this.audio.setMix(this.mix);
  }

  public async setEnabled(enabled: boolean): Promise<boolean> {
    if (this.enabled === enabled) return this.enabled;

    this.enabled = enabled;
    this.pendingStart = false;
    if (!enabled) {
      this.pauseTracks();
      this.notifyChange();
      return false;
    }

    try {
      if (this.playing) await this.startOrDefer();
      this.notifyChange();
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
      this.notifyChange();
      return false;
    }

    this.playing = true;
    this.pendingStart = false;
    try {
      if (this.enabled) await this.startOrDefer();
      this.notifyChange();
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

  private async playPlayback(): Promise<void> {
    if (this.playing && (this.isPlaying || this.pendingStart)) return;
    this.playing = true;
    try {
      if (this.enabled) await this.startOrDefer();
      this.notifyChange();
    } catch (error) {
      throw this.createPlaybackError(error);
    }
  }

  private pausePlayback(): void {
    if (!this.playing) return;
    this.playing = false;
    this.pendingStart = false;
    this.pauseTracks();
    this.notifyChange();
  }

  private configureMediaSession(): void {
    if (!this.mediaSession) return;
    const actions: [MediaSessionAction, () => void][] = [
      ["play", () => { void this.playPlayback().catch(this.onError); }],
      ["pause", () => this.pausePlayback()],
      ["previoustrack", () => { void this.playPrevious().catch(this.onError); }],
      ["nexttrack", () => { void this.playNext().catch(this.onError); }],
    ];
    for (const [action, handler] of actions) {
      try {
        this.mediaSession.setActionHandler(action, handler);
      } catch (error) {
        if (!(error instanceof DOMException) || error.name !== "NotSupportedError") throw error;
      }
    }
  }

  private notifyChange(): void {
    if (this.mediaSession) {
      this.mediaSession.playbackState = !this.enabled ? "none" : this.isPlaying ? "playing" : "paused";
      if (typeof MediaMetadata !== "undefined") {
        this.mediaSession.metadata = new MediaMetadata({ title: this.currentTrackName });
      }
    }
    this.onChange();
  }

  private unlockPlayback = (): void => {
    if (!this.pendingStart || !this.enabled || !this.playing) return;
    this.pendingStart = false;
    const track = this.tracks[this.currentTrack];
    void this.audio.play(track).then(
      () => this.notifyChange(),
      (error: unknown) => this.handlePlaybackRejection(error, track)
    );
  };

  private async startOrDefer(): Promise<void> {
    const track = this.tracks[this.currentTrack];
    try {
      await this.audio.play(track);
      this.pendingStart = false;
    } catch (error) {
      if (!this.enabled || !this.playing || track !== this.tracks[this.currentTrack]) return;
      if (this.audio.isAutoplayBlocked(error)) {
        this.pendingStart = true;
        this.notifyChange();
        return;
      }
      throw error;
    }
  }

  private async selectTrack(index: number): Promise<void> {
    this.currentTrack = index;
    this.pendingStart = false;
    this.stopTracks();
    this.notifyChange();
    if (!this.enabled || !this.playing) return;

    try {
      await this.startOrDefer();
      this.notifyChange();
    } catch (error) {
      throw this.createPlaybackError(error);
    }
  }

  private onTrackEnded(endedTrack: number): void {
    if (!this.enabled || !this.playing || endedTrack !== this.currentTrack) return;

    this.currentTrack = (this.currentTrack + 1) % this.tracks.length;
    const nextTrack = this.tracks[this.currentTrack];
    nextTrack.currentTime = 0;
    void this.audio.play(nextTrack).then(
      () => this.notifyChange(),
      (error: unknown) => this.handlePlaybackRejection(error, nextTrack)
    );
    this.notifyChange();
  }

  private handlePlaybackRejection(error: unknown, track: HTMLAudioElement): void {
    if (!this.enabled || !this.playing || track !== this.tracks[this.currentTrack]) return;
    if (this.audio.isAutoplayBlocked(error)) {
      this.pendingStart = true;
      this.notifyChange();
      return;
    }
    this.onError(this.createPlaybackError(error));
  }

  private pauseTracks(): void {
    for (const track of this.tracks) this.audio.pause(track);
  }

  private stopTracks(): void {
    for (const track of this.tracks) {
      this.audio.stop(track);
    }
  }

  private createPlaybackError(error: unknown): Error {
    this.enabled = false;
    this.playing = false;
    this.pendingStart = false;
    this.stopTracks();
    this.notifyChange();
    return new Error("Soundtrack playback failed", { cause: error });
  }
}
