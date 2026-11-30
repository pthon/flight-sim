import { expect, test } from "bun:test";
import { CombatAudio } from "../src/combatAudio";

test("incoming missiles use the warning while locks, launches, near misses, and flares use their cues", () => {
  const saved = ["window", "document", "Audio"].map(
    (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const
  );
  const listeners = new Map<string, () => void>();
  const errors: unknown[] = [];
  class FakeAudio {
    static tracks: FakeAudio[] = [];
    loop = false;
    preload = "";
    volume = 0;
    currentTime = 0;
    plays = 0;
    pauses = 0;
    constructor(public url: string) { FakeAudio.tracks.push(this); }
    play(): Promise<void> { this.plays++; return Promise.resolve(); }
    pause(): void { this.pauses++; }
  }
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      addEventListener: (name: string, handler: () => void) => listeners.set(name, handler),
      removeEventListener: (name: string) => listeners.delete(name),
    },
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { baseURI: "http://localhost/" },
  });
  Object.defineProperty(globalThis, "Audio", { configurable: true, value: FakeAudio });
  try {
    const sound = new CombatAudio((error) => errors.push(error));
    const [incoming, lock, launch, nearMiss, flare] = FakeAudio.tracks;
    expect(incoming.url).toEndWith("audio/warning-beeping-sound.mp3");
    expect(incoming.loop).toBe(true);
    expect(lock.url).toEndWith("audio/alert.mp3");
    expect(launch.url).toEndWith("audio/missile-launch-blast.mp3");
    expect(nearMiss.url).toEndWith("audio/missile-near-miss-sound.mp3");
    expect(flare.url).toEndWith("audio/flare.mp3");

    sound.setIncoming(true);
    sound.playLockAcquired();
    sound.playMissileLaunch();
    sound.playMissileNearMiss();
    sound.playFlare();
    expect([incoming.plays, lock.plays, launch.plays, nearMiss.plays, flare.plays]).toEqual([1, 1, 1, 1, 1]);
    expect(errors).toHaveLength(0);

    sound.setMix(0);
    expect(incoming.volume).toBeCloseTo(0.65);
    expect(launch.volume).toBeCloseTo(0.8);
    sound.setMix(10);
    expect(nearMiss.volume).toBe(0);
    sound.setEnabled(false);
    expect(incoming.pauses).toBeGreaterThan(0);
    expect(launch.pauses).toBeGreaterThan(0);
    sound.playFlare();
    expect(flare.plays).toBe(1);
    sound.setEnabled(true);
    expect(incoming.plays).toBe(2);
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
