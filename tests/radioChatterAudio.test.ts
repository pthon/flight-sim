import { expect, test } from "bun:test";
import { RadioChatterAudio } from "../src/radioChatterAudio";

test("radio chatter repeats with a twenty-second pause and stops when radio is disabled", async () => {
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
    const sound = new RadioChatterAudio((error) => errors.push(error));
    const [chatter] = FakeAudio.tracks;
    expect(chatter.url).toEndWith("audio/military-radio-communication-chatter.mp3");
    sound.setEnabled(true);
    expect(delayedCallback).toBeUndefined();
    sound.startAfterStartup();
    expect(delayMs).toBe(5_000);
    delayedCallback?.();
    await Promise.resolve();
    expect(chatter.plays).toBe(1);

    chatter.listeners.get("ended")?.();
    expect(delayMs).toBe(20_000);
    delayedCallback?.();
    await Promise.resolve();
    expect(chatter.plays).toBe(2);

    chatter.listeners.get("ended")?.();
    sound.setEnabled(false);
    expect(chatter.pauses).toBeGreaterThan(0);
    expect(delayedCallback).toBeUndefined();
    expect(errors).toHaveLength(0);
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
