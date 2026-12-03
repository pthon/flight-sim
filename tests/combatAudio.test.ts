import { expect, test } from "bun:test";
import { CombatAudio } from "../src/combatAudio";
import { AudioManager } from "../src/audio/AudioManager";

test("incoming missiles use the warning while locks, launches, near misses, and flares use their cues", () => {
  const saved = ["window", "document", "Audio"].map(
    (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const
  );
  const listeners = new Map<string, () => void>();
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
    addEventListener(): void {}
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
    const sound = new CombatAudio(
      (error) => errors.push(error),
      new AudioManager(() => now)
    );
    const [incoming, lock, launch, nearMiss, flare, gun, midFlyby, closeFlyby] = FakeAudio.tracks;
    expect(incoming.url).toEndWith("audio/warning-beeping-sound.mp3");
    expect(incoming.loop).toBe(true);
    expect(lock.url).toEndWith("audio/alert.mp3");
    expect(launch.url).toEndWith("audio/missile-launch-blast.mp3");
    expect(nearMiss.url).toEndWith("audio/missile-near-miss-sound.mp3");
    expect(flare.url).toEndWith("audio/road-flare.mp3");
    expect(gun.url).toEndWith("audio/GAU22A_fire_1p.wav");
    expect(gun.loop).toBe(true);
    expect(midFlyby.url).toEndWith("audio/fighter-jet-overhead.mp3");
    expect(closeFlyby.url).toEndWith("audio/f-106-fly-by-loud.mp3");

    sound.setIncoming(true);
    sound.playLockAcquired();
    sound.playMissileLaunch();
    sound.playMissileNearMiss();
    sound.playFlare();
    sound.setGunFiring(true);
    sound.setGunFiring(true);
    expect(gun.plays).toBe(1);
    sound.setGunFiring(false);
    expect(gun.pauses).toBe(1);
    expect([incoming.plays, lock.plays, launch.plays, nearMiss.plays, flare.plays]).toEqual([1, 1, 1, 1, 1]);
    const snapshot = new Float64Array(16);
    const enemy = (x: number) => ({
      id: "enemy-1",
      x,
      y: 0,
      z: 0,
      heading: 0,
      state: "PATROL" as const,
      health: 1,
    });
    sound.updateEnemyFlybys([enemy(7_000)], snapshot);
    sound.updateEnemyFlybys([enemy(5_000)], snapshot);
    sound.updateEnemyFlybys([enemy(4_000)], snapshot);
    expect(midFlyby.plays).toBe(1);
    sound.updateEnemyFlybys([enemy(1_500)], snapshot);
    sound.updateEnemyFlybys([enemy(1_000)], snapshot);
    expect(closeFlyby.plays).toBe(1);
    sound.updateEnemyFlybys([], snapshot);
    now = 401;
    sound.updateEnemyFlybys([enemy(4_000)], snapshot);
    expect(midFlyby.plays).toBe(2);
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
