import { expect, test } from "bun:test";
import { AircraftAudio } from "../src/aircraftAudio";
import { AudioManager } from "../src/audio/AudioManager";

test("engine startup audio waits for a throttle-up request", async () => {
  const saved = ["window", "document", "Audio"].map(
    (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const
  );
  const windowListeners = new Map<string, () => void>();
  const errors: unknown[] = [];
  let now = 0;
  class FakeAudio {
    static tracks: FakeAudio[] = [];
    loop = false;
    preload = "";
    volume = 0;
    currentTime = 0;
    plays = 0;
    pauses = 0;
    blockNextPlay = false;
    listeners = new Map<string, () => void>();
    constructor(public url: string) { FakeAudio.tracks.push(this); }
    play(): Promise<void> {
      this.plays++;
      if (this.blockNextPlay) {
        this.blockNextPlay = false;
        return Promise.reject(new DOMException("Playback blocked", "NotAllowedError"));
      }
      return Promise.resolve();
    }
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
    const sound = new AircraftAudio(
      (error) => errors.push(error),
      new AudioManager(() => now)
    );
    const [startup, idle, powerDown] = FakeAudio.tracks;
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
    expect(powerDown.url).toEndWith("audio/jet-engine-powering-down.mp3");
    sound.updateThrottle(0.5, 0.4);
    sound.updateThrottle(0.4, 0.3);
    sound.updateThrottle(0.3, 0.2);
    sound.setMix(0);
    expect(powerDown.volume).toBeCloseTo(0.455);
    sound.setMix(8);
    expect(powerDown.plays).toBe(1);
    sound.updateThrottle(0.2, 0.1);
    sound.updateThrottle(0.1, 0.2);
    sound.updateThrottle(0.2, 0.3);
    expect(startup.plays).toBe(2);
    now = 151;
    sound.updateThrottle(0.3, 0.2);
    expect(powerDown.plays).toBe(2);
    sound.updateThrottle(0.2, 0.1);
    sound.updateThrottle(0.1, 0.2);
    expect(startup.plays).toBe(3);
    expect(powerDown.pauses).toBeGreaterThan(0);
    await sound.setEnabled(false);
    sound.updateThrottle(0.2, 0.1);
    expect(powerDown.plays).toBe(2);

    await sound.setAircraft("f35c");
    sound.updateThrottle(0.1, 0.2);
    expect(idle.plays).toBe(1);
    await sound.setEnabled(true);
    expect(idle.url).toEndWith("models/F22-Raptor/idle-f-22-jet-plane.mp3");
    expect(idle.loop).toBe(true);
    expect(idle.plays).toBe(2);
    expect(startup.plays).toBe(3);
    await sound.setEnabled(false);
    await sound.setEnabled(true);
    expect(idle.plays).toBe(3);
    const pausesBeforeSwitch = idle.pauses;
    await sound.setAircraft("b52");
    expect(idle.pauses).toBeGreaterThan(pausesBeforeSwitch);
    await sound.startEngine();
    expect(idle.plays).toBe(3);
    await sound.setAircraft("f35c");
    idle.blockNextPlay = true;
    await sound.startEngine();
    expect(idle.plays).toBe(4);
    windowListeners.get("click")?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(idle.plays).toBe(5);
    expect(errors).toHaveLength(0);
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
