import { expect, test } from "bun:test";
import { MissionAudio } from "../src/missionAudio";

test("mission briefing cues play in order with a one-second pause", async () => {
  const saved = ["window", "document", "Audio"].map(
    (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const
  );
  const windowListeners = new Map<string, () => void>();
  const errors: unknown[] = [];
  let delayedCallback: (() => void) | undefined;
  let delayMs = 0;
  class FakeAudio {
    static tracks: FakeAudio[] = [];
    preload = "";
    volume = 0;
    currentTime = 0;
    plays = 0;
    pauses = 0;
    listeners = new Map<string, () => void>();

    constructor(public url: string) {
      FakeAudio.tracks.push(this);
    }

    play(): Promise<void> {
      this.plays++;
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
      setTimeout: (callback: () => void, delay: number) => {
        delayedCallback = callback;
        delayMs = delay;
        return 1;
      },
      clearTimeout: () => { delayedCallback = undefined; },
    },
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { baseURI: "http://localhost/" },
  });
  Object.defineProperty(globalThis, "Audio", { configurable: true, value: FakeAudio });
  try {
    const sound = new MissionAudio((error) => errors.push(error));
    let completed = 0;
    sound.onComplete = () => { completed++; };
    sound.setMix(5);
    sound.playBriefing();
    expect(FakeAudio.tracks.map(({ url }) => url.split("/").pop())).toEqual([
      "commander-we-are-ready-to-go.mp3",
      "roger-charlie-we-are-ready-to-rock-military-radio-voice.mp3",
    ]);
    expect(FakeAudio.tracks[0].plays).toBe(1);
    expect(FakeAudio.tracks[1].plays).toBe(0);
    expect(FakeAudio.tracks.every((track) => track.volume === 0.325)).toBe(true);

    FakeAudio.tracks[0].listeners.get("ended")?.();
    expect(delayMs).toBe(1_000);
    expect(completed).toBe(0);
    expect(FakeAudio.tracks[1].plays).toBe(0);
    delayedCallback?.();
    await Promise.resolve();
    expect(FakeAudio.tracks[1].plays).toBe(1);
    expect(completed).toBe(0);
    FakeAudio.tracks[1].listeners.get("ended")?.();
    expect(completed).toBe(1);
    expect(errors).toHaveLength(0);
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

test("retries autoplay-blocked mission audio on subsequent user gestures", async () => {
  const saved = ["window", "document", "Audio"].map(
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
    blockedPlays = 2;
    listeners = new Map<string, () => void>();
    constructor(public url: string) { FakeAudio.tracks.push(this); }
    play(): Promise<void> {
      this.plays++;
      if (this.blockedPlays > 0) {
        this.blockedPlays--;
        return Promise.reject(new DOMException("Autoplay blocked", "NotAllowedError"));
      }
      return Promise.resolve();
    }
    pause(): void {}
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
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { baseURI: "http://localhost/" },
  });
  Object.defineProperty(globalThis, "Audio", { configurable: true, value: FakeAudio });
  try {
    const sound = new MissionAudio((error) => errors.push(error));
    sound.playBriefing();
    await Promise.resolve();
    await Promise.resolve();
    expect(errors).toHaveLength(0);

    windowListeners.get("keydown")?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(FakeAudio.tracks[0].plays).toBe(2);
    expect(errors).toHaveLength(0);

    windowListeners.get("click")?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(FakeAudio.tracks[0].plays).toBe(3);
    expect(errors).toHaveLength(0);
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
