import { SOUND_REGISTRY, type AudioBus, type SoundId } from "./soundRegistry";

export interface PlaybackOptions {
  volumeScale?: number;
  distance?: number;
  maxDistance?: number;
}

interface TrackRecord {
  id?: SoundId;
  bus: AudioBus;
  baseVolume: number;
  volumeScale: number;
  distanceGain: number;
  pitchJitter: number;
  exclusiveGroup?: string;
}

const SOUND_SHARE_BUSES: readonly AudioBus[] = ["effects", "radio"];

export class AudioManager {
  private readonly tracks = new WeakMap<HTMLAudioElement, TrackRecord>();
  private readonly managedTracks = new Set<HTMLAudioElement>();
  private readonly activeTracks = new Set<HTMLAudioElement>();
  private readonly unlockListeners = new Set<() => void>();
  private readonly lastPlayedAt = new Map<SoundId, number>();
  private readonly enabledBuses = new Map<AudioBus, boolean>([
    ["effects", true],
    ["radio", true],
    ["music", true],
  ]);
  private mix = 8;
  private unlocked = false;

  constructor(
    private readonly now: () => number = () => performance.now(),
    private readonly random: () => number = Math.random
  ) {
    window.addEventListener("click", this.unlockPlayback);
    window.addEventListener("keydown", this.unlockPlayback);
  }

  public get isUnlocked(): boolean {
    return this.unlocked;
  }

  public onUnlock(listener: () => void): void {
    if (this.unlocked) {
      listener();
      return;
    }
    this.unlockListeners.add(listener);
  }

  public createTrack(id: SoundId): HTMLAudioElement {
    const config = SOUND_REGISTRY[id];
    const baseUrl = new URL(import.meta.env.BASE_URL, document.baseURI);
    const track = new Audio(new URL(config.file, baseUrl).href);
    track.preload = "auto";
    track.loop = config.loop ?? false;
    this.registerTrack(track, {
      id,
      bus: config.bus,
      baseVolume: config.baseVolume,
      volumeScale: 1,
      distanceGain: 1,
      pitchJitter: config.pitchJitter ?? 0,
      exclusiveGroup: config.exclusiveGroup,
    });
    return track;
  }

  public createExternalTrack(
    url: string,
    bus: AudioBus,
    baseVolume: number
  ): HTMLAudioElement {
    const track = new Audio(url);
    track.preload = "auto";
    this.registerTrack(track, {
      bus,
      baseVolume,
      volumeScale: 1,
      distanceGain: 1,
      pitchJitter: 0,
    });
    return track;
  }

  public play(
    track: HTMLAudioElement,
    options: PlaybackOptions = {}
  ): Promise<void> {
    const record = this.tracks.get(track);
    if (!record) {
      return Promise.reject(new Error("Cannot play an unmanaged audio track"));
    }
    if (!this.enabledBuses.get(record.bus)) return Promise.resolve();

    const config = record.id ? SOUND_REGISTRY[record.id] : undefined;
    const now = this.now();
    const previousPlay = record.id ? this.lastPlayedAt.get(record.id) : undefined;
    if (
      config?.cooldownMs !== undefined &&
      previousPlay !== undefined &&
      now - previousPlay < config.cooldownMs &&
      !this.activeTracks.has(track)
    ) {
      return Promise.resolve();
    }

    const activeForSound = record.id
      ? [...this.activeTracks].filter(
        (active) => this.tracks.get(active)?.id === record.id
      )
      : [];
    if (
      config?.maxConcurrent !== undefined &&
      activeForSound.length >= config.maxConcurrent &&
      !this.activeTracks.has(track)
    ) {
      return Promise.resolve();
    }

    if (record.exclusiveGroup) {
      for (const active of this.activeTracks) {
        if (
          active !== track &&
          this.tracks.get(active)?.exclusiveGroup === record.exclusiveGroup
        ) {
          this.stop(active);
        }
      }
    }

    record.volumeScale = Math.max(0, Math.min(1, options.volumeScale ?? 1));
    record.distanceGain = this.distanceGain(options);
    this.updateTrackVolume(track, record);
    if (record.pitchJitter > 0) {
      track.playbackRate = 1 + (this.random() * 2 - 1) * record.pitchJitter;
    }
    this.activeTracks.add(track);
    if (record.id) this.lastPlayedAt.set(record.id, now);
    return track.play().catch((error: unknown) => {
      this.activeTracks.delete(track);
      throw error;
    });
  }

  public pause(track: HTMLAudioElement): void {
    this.activeTracks.delete(track);
    track.pause();
  }

  public isPlaying(track: HTMLAudioElement): boolean {
    return this.activeTracks.has(track);
  }

  public stop(track: HTMLAudioElement): void {
    this.pause(track);
    track.currentTime = 0;
  }

  public setMix(mix: number): void {
    this.mix = Math.max(0, Math.min(10, mix));
    this.updateAllVolumes();
  }

  public setBusEnabled(bus: AudioBus, enabled: boolean): void {
    this.enabledBuses.set(bus, enabled);
    this.updateAllVolumes();
  }

  private registerTrack(track: HTMLAudioElement, record: TrackRecord): void {
    this.tracks.set(track, record);
    this.managedTracks.add(track);
    track.addEventListener("ended", () => this.activeTracks.delete(track));
    this.updateTrackVolume(track, record);
  }

  private updateAllVolumes(): void {
    for (const track of this.managedTracks) {
      const record = this.tracks.get(track);
      if (record) this.updateTrackVolume(track, record);
    }
  }

  private updateTrackVolume(track: HTMLAudioElement, record: TrackRecord): void {
    const mixShare = SOUND_SHARE_BUSES.includes(record.bus)
      ? (10 - this.mix) / 10
      : this.mix / 10;
    const busShare = this.enabledBuses.get(record.bus) ? 1 : 0;
    track.volume = record.baseVolume * record.volumeScale * record.distanceGain *
      mixShare * busShare;
  }

  private distanceGain(options: PlaybackOptions): number {
    if (options.distance === undefined) return 1;
    const maxDistance = options.maxDistance ?? 1_500;
    if (maxDistance <= 0) throw new RangeError("maxDistance must be greater than zero");
    return Math.max(0, Math.min(1, 1 - options.distance / maxDistance));
  }

  private unlockPlayback = (): void => {
    if (this.unlocked) return;
    this.unlocked = true;
    window.removeEventListener("click", this.unlockPlayback);
    window.removeEventListener("keydown", this.unlockPlayback);
    for (const listener of this.unlockListeners) listener();
    this.unlockListeners.clear();
  };
}
