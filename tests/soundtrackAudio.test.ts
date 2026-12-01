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
