import { expect, test } from "bun:test";
import { AircraftAudio } from "../src/aircraftAudio";

test("engine startup audio waits for a throttle-up request", async () => {
  const saved = ["window", "document", "Audio"].map(
    (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const
  );
  const windowListeners = new Map<string, () => void>();
  const errors: unknown[] = [];
  class FakeAudio {
    static tracks: FakeAudio[] = [];
    loop = false;
    preload = "";
    volume = 0;
    currentTime = 0;
    plays = 0;
    pauses = 0;
    listeners = new Map<string, () => void>();
    constructor(public url: string) { FakeAudio.tracks.push(this); }
    play(): Promise<void> { this.plays++; return Promise.resolve(); }
    pause(): void { this.pauses++; }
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
    const sound = new AircraftAudio((error) => errors.push(error));
    const [startup, idle] = FakeAudio.tracks;
    await sound.setAircraft("f22");
    windowListeners.get("click")?.();
    await sound.setEnabled(false);
    await sound.setEnabled(true);
    expect(startup.plays).toBe(0);
    expect(idle.plays).toBe(0);

    await sound.startEngine();
    expect(startup.plays).toBe(1);
    startup.listeners.get("ended")?.();
    expect(idle.plays).toBe(1);
    expect(errors).toHaveLength(0);
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
