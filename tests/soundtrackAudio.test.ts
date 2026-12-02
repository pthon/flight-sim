import { expect, test } from "bun:test";
import { SoundtrackAudio } from "../src/soundtrackAudio";

test("soundtracks sort alphabetically, start randomly, and navigate in order", async () => {
  const saved = ["window", "Audio"].map(
    (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const
  );
  const windowListeners = new Map<string, () => void>();
  const errors: unknown[] = [];
  class FakeAudio {
    static tracks: FakeAudio[] = [];
    preload = "";
    volume = 0;
    currentTime = 0;
    plays = 0;
    pauses = 0;
    blockedPlays = 0;
    listeners = new Map<string, () => void>();

    constructor(public url: string) {
      FakeAudio.tracks.push(this);
    }

    play(): Promise<void> {
      this.plays++;
      if (this.blockedPlays > 0) {
        this.blockedPlays--;
        return Promise.reject(Object.assign(new Error("Autoplay blocked"), {
          name: "NotAllowedError",
        }));
      }
      return Promise.resolve();
    }

    pause(): void {
      this.pauses++;
    }

    addEventListener(name: string, handler: () => void): void {
      this.listeners.set(name, handler);
    }
  }
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      addEventListener: (name: string, handler: () => void) => windowListeners.set(name, handler),
      removeEventListener: (name: string) => windowListeners.delete(name),
    },
  });

  Object.defineProperty(globalThis, "Audio", { configurable: true, value: FakeAudio });
  try {
    const sound = new SoundtrackAudio(
      (error) => errors.push(error),
      [
        "Vertical_Pursuit.mp3",
        "Razor_Thin_Line.mp3",
        "Throttle_Down_Easy.mp3",
        "Vertical_Climb.mp3",
        "Intercept_Track.mp3",
        "The_Iron_Reticle.mp3",
      ],
      new URL("http://localhost/soundtracks/"),
      () => 0.5
    );
    sound.onChange = () => {};

    expect(FakeAudio.tracks.map(({ url }) => url.split("/").pop())).toEqual([
      "Intercept_Track.mp3",
      "Razor_Thin_Line.mp3",
      "The_Iron_Reticle.mp3",
      "Throttle_Down_Easy.mp3",
      "Vertical_Climb.mp3",
      "Vertical_Pursuit.mp3",
    ]);
    expect(sound.currentTrackName).toBe("Throttle Down Easy");

    FakeAudio.tracks[3].blockedPlays = 2;
    await sound.setEnabled(true);
    expect(sound.isPlaying).toBe(false);
    windowListeners.get("click")?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(sound.isPlaying).toBe(false);
    expect(errors).toHaveLength(0);
    await sound.togglePlayback();
    expect(FakeAudio.tracks[3].plays).toBe(3);
    expect(sound.isPlaying).toBe(true);

    await sound.playNext();
    expect(sound.currentTrackName).toBe("Vertical Climb");
    await sound.playPrevious();
    expect(sound.currentTrackName).toBe("Throttle Down Easy");

    FakeAudio.tracks[3].listeners.get("ended")?.();
    expect(sound.currentTrackName).toBe("Vertical Climb");

    expect(await sound.togglePlayback()).toBe(false);
    expect(FakeAudio.tracks[4].currentTime).toBe(0);
    expect(await sound.togglePlayback()).toBe(true);
    sound.setMix(0);
    expect(FakeAudio.tracks.every((track) => track.volume === 0)).toBe(true);
    expect(errors).toHaveLength(0);
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

test("media controls pause, resume, navigate, and report playback failures", async () => {
  const saved = ["window", "Audio", "navigator", "MediaMetadata"].map(
    (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const
  );
  const handlers = new Map<string, () => void>();
  const errors: unknown[] = [];
  const mediaSession = {
    playbackState: "none",
    metadata: null as { title: string } | null,
    setActionHandler: (action: string, handler: () => void) => handlers.set(action, handler),
  };
  class FakeAudio {
    static tracks: FakeAudio[] = [];
    currentTime = 0;
    volume = 0;
    preload = "";
    plays = 0;
    fail = false;
    listeners = new Map<string, () => void>();
    constructor(_url: string) { FakeAudio.tracks.push(this); }
    play(): Promise<void> {
      this.plays++;
      return this.fail ? Promise.reject(new Error("Playback failed")) : Promise.resolve();
    }
    pause(): void {}
    addEventListener(name: string, handler: () => void): void {
      this.listeners.set(name, handler);
    }
  }
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { addEventListener() {}, removeEventListener() {} },
  });
  Object.defineProperty(globalThis, "Audio", { configurable: true, value: FakeAudio });
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { mediaSession } });
  Object.defineProperty(globalThis, "MediaMetadata", {
    configurable: true,
    value: class { constructor(public init: { title: string }) { return init; } },
  });
  const flush = async (): Promise<void> => {
    for (let i = 0; i < 10; i++) await Promise.resolve();
  };
  try {
    const sound = new SoundtrackAudio(
      (error) => errors.push(error),
      ["First.mp3", "Second.mp3"],
      new URL("http://localhost/soundtracks/"),
      () => 0
    );
    expect([...handlers.keys()]).toEqual(["play", "pause", "previoustrack", "nexttrack"]);
    expect(mediaSession.playbackState).toBe("none");
    await sound.setEnabled(true);
    expect(mediaSession.playbackState).toBe("playing");
    expect(mediaSession.metadata?.title).toBe("First");
    FakeAudio.tracks[0].currentTime = 12;

    handlers.get("pause")?.();
    handlers.get("pause")?.();
    expect(sound.isPlaying).toBe(false);
    expect(mediaSession.playbackState).toBe("paused");
    expect(FakeAudio.tracks[0].currentTime).toBe(12);
    handlers.get("play")?.();
    await flush();
    handlers.get("play")?.();
    await flush();
    expect(FakeAudio.tracks[0].plays).toBe(2);
    expect(FakeAudio.tracks[0].currentTime).toBe(12);
    expect(mediaSession.playbackState).toBe("playing");

    handlers.get("nexttrack")?.();
    await flush();
    expect(sound.currentTrackName).toBe("Second");
    expect(mediaSession.metadata?.title).toBe("Second");
    handlers.get("previoustrack")?.();
    await flush();
    expect(sound.currentTrackName).toBe("First");
    FakeAudio.tracks[0].listeners.get("ended")?.();
    await flush();
    expect(mediaSession.metadata?.title).toBe("Second");

    await sound.setEnabled(false);
    expect(mediaSession.playbackState).toBe("none");
    handlers.get("pause")?.();
    handlers.get("play")?.();
    await flush();
    expect(sound.isEnabled).toBe(false);
    expect(mediaSession.playbackState).toBe("none");
    await sound.setEnabled(true);
    handlers.get("pause")?.();
    FakeAudio.tracks[1].fail = true;
    handlers.get("play")?.();
    await flush();
    expect(errors).toHaveLength(1);
    expect(errors[0]).toBeInstanceOf(Error);
    expect(sound.isEnabled).toBe(false);
    expect(mediaSession.playbackState).toBe("none");
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
