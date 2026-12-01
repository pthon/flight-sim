import { expect, test } from "bun:test";
import { ExplosionAudio } from "../src/explosionAudio";

test("explosion sounds are selected per crash and follow mix, mute, and reset", async () => {
  const saved = ["window", "document", "Audio"].map(
    (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const
  );
  const random = Math.random;
  const listeners = new Map<string, () => void>();
  const errors: unknown[] = [];
  class FakeAudio {
    static tracks: FakeAudio[] = [];
    preload = "";
    volume = 0;
    currentTime = 0;
    plays = 0;
    pauses = 0;
    error?: Error;
    addEventListener(): void {}
    constructor(public url: string) { FakeAudio.tracks.push(this); }
    play(): Promise<void> {
      this.plays++;
      return this.error ? Promise.reject(this.error) : Promise.resolve();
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
    const sound = new ExplosionAudio((error) => errors.push(error));
    const [first, second, enemyHit] = FakeAudio.tracks;
    expect(first.url).toEndWith("audio/explosion.mp3");
    expect(second.url).toEndWith("audio/explosion_1.mp3");
    expect(enemyHit.url).toEndWith("audio/explosion-bad.mp3");
    sound.setMix(0);
    expect(first.volume).toBeCloseTo(0.8);
    expect(enemyHit.volume).toBeCloseTo(0.4);
    sound.setMix(10);
    expect(second.volume).toBe(0);
    sound.setMix(5);
    expect(first.volume).toBeCloseTo(0.4);
    expect(enemyHit.volume).toBeCloseTo(0.2);
    sound.playEnemyHit();
    expect(enemyHit.plays).toBe(1);

    Math.random = () => 0;
    sound.play();
    expect(first.plays).toBe(1);
    expect(second.plays).toBe(0);
    first.currentTime = 3;
    Math.random = () => 0.99;
    sound.play();
    expect(first.pauses).toBe(1);
    expect(first.currentTime).toBe(0);
    expect(second.plays).toBe(1);
    sound.setEnabled(false);
    expect(second.pauses).toBe(1);
    sound.play();
    expect(second.plays).toBe(1);
    sound.setEnabled(true);
    sound.play();
    expect(second.plays).toBe(2);
    sound.stop();
    expect(second.pauses).toBe(2);

    first.error = new DOMException("Autoplay blocked", "NotAllowedError");
    Math.random = () => 0;
    sound.play();
    await Promise.resolve();
    await Promise.resolve();
    expect(errors).toHaveLength(0);
    first.error = undefined;
    listeners.get("keydown")?.();
    expect(first.plays).toBe(3);
    first.error = new Error("Media failure");
    sound.play();
    await Promise.resolve();
    await Promise.resolve();
    expect(errors).toHaveLength(1);
    expect((errors[0] as Error).message).toBe("Explosion audio playback failed");
  } finally {
    Math.random = random;
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

test("reset cancels a pending autoplay retry", async () => {
  const saved = ["window", "document", "Audio"].map(
    (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const
  );
  const listeners = new Map<string, () => void>();
  class BlockedAudio {
    static plays = 0;
    preload = "";
    volume = 0;
    currentTime = 0;
    addEventListener(): void {}
    play(): Promise<void> {
      BlockedAudio.plays++;
      return Promise.reject(new DOMException("Autoplay blocked", "NotAllowedError"));
    }
    pause(): void {}
  }
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      addEventListener: (name: string, handler: () => void) => listeners.set(name, handler),
      removeEventListener: (name: string) => listeners.delete(name),
    },
  });
  Object.defineProperty(globalThis, "document", { configurable: true, value: { baseURI: "http://localhost/" } });
  Object.defineProperty(globalThis, "Audio", { configurable: true, value: BlockedAudio });
  try {
    const sound = new ExplosionAudio((error) => { throw error; });
    sound.play();
    await Promise.resolve();
    sound.stop();
    listeners.get("click")?.();
    expect(BlockedAudio.plays).toBe(1);
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
