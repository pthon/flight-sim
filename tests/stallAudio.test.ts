import { expect, test } from "bun:test";
import { StallAudio } from "../src/stallAudio";

test("stall audio loops while active and follows sound, mix, and recovery", async () => {
  const saved = ["window", "document", "Audio"].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  const listeners = new Map<string, () => void>();
  const errors: unknown[] = [];
  class FakeAudio {
    static instance: FakeAudio;
    loop = false;
    preload = "";
    volume = 0;
    currentTime = 0;
    plays = 0;
    pauses = 0;
    rejectNext = false;
    addEventListener(): void {}
    constructor(public url: string) { FakeAudio.instance = this; }
    play(): Promise<void> {
      this.plays++;
      if (this.rejectNext) {
        this.rejectNext = false;
        return Promise.reject(new DOMException("Autoplay blocked", "NotAllowedError"));
      }
      return Promise.resolve();
    }
    pause(): void { this.pauses++; }
  }
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      addEventListener: (name: string, handler: () => void) => listeners.set(name, handler),
      removeEventListener: (name: string) => listeners.delete(name),
    },
  });
  Object.defineProperty(globalThis, "document", { configurable: true, value: { baseURI: "http://localhost/" } });
  Object.defineProperty(globalThis, "Audio", { configurable: true, value: FakeAudio });
  try {
    const alarm = new StallAudio((error) => errors.push(error));
    const audio = FakeAudio.instance;
    expect(audio.url).toContain("warning-beeping-sound.mp3");
    expect(audio.loop).toBe(true);
    alarm.setMix(0);
    expect(audio.volume).toBeCloseTo(0.65);
    alarm.setMix(10);
    expect(audio.volume).toBe(0);
    audio.rejectNext = true;
    alarm.setStalled(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(audio.plays).toBe(1);
    expect(errors).toHaveLength(0);
    listeners.get("keydown")?.();
    expect(audio.plays).toBe(2);
    alarm.setStalled(true);
    expect(audio.plays).toBe(2);
    alarm.setEnabled(false);
    expect(audio.pauses).toBe(1);
    alarm.setEnabled(true);
    expect(audio.plays).toBe(3);
    audio.currentTime = 5;
    alarm.setStalled(false);
    expect(audio.pauses).toBe(2);
    expect(audio.currentTime).toBe(0);
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
