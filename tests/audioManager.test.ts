import { expect, test } from "bun:test";
import { AudioManager } from "../src/audio/AudioManager";

test("audio manager applies mix, distance, exclusivity, cooldown, and concurrency limits", async () => {
  const saved = ["window", "document", "Audio"].map(
    (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const
  );
  const errors: unknown[] = [];
  const windowListeners = new Map<string, () => void>();
  let now = 0;
  class FakeAudio {
    static tracks: FakeAudio[] = [];
    preload = "";
    loop = false;
    volume = 0;
    currentTime = 0;
    playbackRate = 1;
    plays = 0;
    pauses = 0;
    constructor(public url: string) { FakeAudio.tracks.push(this); }
    play(): Promise<void> { this.plays++; return Promise.resolve(); }
    pause(): void { this.pauses++; }
    addEventListener(): void {}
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
    const audio = new AudioManager(() => now, () => 0.5);
    let unlockNotifications = 0;
    audio.onUnlock(() => { unlockNotifications++; });
    windowListeners.get("keydown")?.();
    windowListeners.get("click")?.();
    expect(unlockNotifications).toBe(2);
    expect(audio.isAutoplayBlocked(new DOMException("Denied", "NotAllowedError"))).toBe(true);
    audio.setMix(0);
    const powerDown = audio.createTrack("engine_power_down");
    const startup = audio.createTrack("engine_startup");
    expect(powerDown.volume).toBeCloseTo(0.455);
    await audio.play(powerDown);
    await audio.play(startup);
    expect(powerDown.pauses).toBe(1);
    expect(audio.isPlaying(startup)).toBe(true);

    now = 149;
    await audio.play(powerDown);
    expect(powerDown.plays).toBe(1);
    now = 150;
    await audio.play(powerDown);
    expect(powerDown.plays).toBe(2);

    const distanceSound = audio.createTrack("explosion");
    await audio.play(distanceSound, { distance: 750, maxDistance: 1_500, volumeScale: 0.5 });
    expect(distanceSound.volume).toBeCloseTo(0.2);
    audio.stop(distanceSound);

    const first = audio.createTrack("explosion");
    const second = audio.createTrack("explosion");
    const third = audio.createTrack("explosion");
    await audio.play(first);
    await audio.play(second);
    await audio.play(third);
    expect([first.plays, second.plays, third.plays]).toEqual([1, 1, 0]);
    audio.stop(first);
    await audio.play(third);
    expect(third.plays).toBe(1);

    audio.setBusEnabled("effects", false);
    expect(startup.volume).toBe(0);
    expect(errors).toHaveLength(0);
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
