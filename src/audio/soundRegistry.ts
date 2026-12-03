export type AudioBus = "effects" | "radio" | "music";

export interface SoundConfig {
  file: string;
  baseVolume: number;
  bus: AudioBus;
  loop?: boolean;
  cooldownMs?: number;
  maxConcurrent?: number;
  pitchJitter?: number;
  exclusiveGroup?: string;
}

const soundRegistry = {
  engine_startup: {
    file: "models/F22-Raptor/f16-fighter-jet-start-up.mp3",
    baseVolume: 0.65,
    bus: "effects",
    exclusiveGroup: "engine-transition",
  },
  engine_idle: {
    file: "models/F22-Raptor/idle-f-22-jet-plane.mp3",
    baseVolume: 0.4,
    bus: "effects",
    loop: true,
  },
  engine_power_down: {
    file: "audio/jet-engine-powering-down.mp3",
    baseVolume: 0.455,
    bus: "effects",
    cooldownMs: 150,
    maxConcurrent: 1,
    exclusiveGroup: "engine-transition",
  },
  incoming_warning: {
    file: "audio/warning-beeping-sound.mp3",
    baseVolume: 0.65,
    bus: "effects",
    loop: true,
  },
  target_lock: {
    file: "audio/alert.mp3",
    baseVolume: 0.65,
    bus: "effects",
    cooldownMs: 200,
    maxConcurrent: 1,
  },
  missile_launch: {
    file: "audio/missile-launch-blast.mp3",
    baseVolume: 0.8,
    bus: "effects",
    cooldownMs: 120,
    maxConcurrent: 2,
    pitchJitter: 0.04,
  },
  missile_near_miss: {
    file: "audio/missile-near-miss-sound.mp3",
    baseVolume: 0.75,
    bus: "effects",
    cooldownMs: 200,
    maxConcurrent: 1,
  },
  flare: {
    file: "audio/road-flare.mp3",
    baseVolume: 0.65,
    bus: "effects",
    cooldownMs: 100,
    maxConcurrent: 1,
  },
  gun_fire: {
    file: "audio/GAU22A_fire_1p.wav",
    baseVolume: 0.8,
    bus: "effects",
    loop: true,
  },
  enemy_flyby_mid: {
    file: "audio/fighter-jet-overhead.mp3",
    baseVolume: 0.5,
    bus: "effects",
    cooldownMs: 400,
    maxConcurrent: 1,
    pitchJitter: 0.06,
  },
  enemy_flyby_close: {
    file: "audio/f-106-fly-by-loud.mp3",
    baseVolume: 0.7,
    bus: "effects",
    cooldownMs: 400,
    maxConcurrent: 1,
    pitchJitter: 0.06,
  },
  explosion: {
    file: "audio/explosion.mp3",
    baseVolume: 0.8,
    bus: "effects",
    maxConcurrent: 2,
    pitchJitter: 0.08,
  },
  explosion_alternate: {
    file: "audio/explosion_1.mp3",
    baseVolume: 0.8,
    bus: "effects",
    maxConcurrent: 2,
    pitchJitter: 0.08,
  },
  enemy_hit: {
    file: "audio/explosion-bad.mp3",
    baseVolume: 0.4,
    bus: "effects",
    maxConcurrent: 1,
  },
  mission_briefing: {
    file: "audio/commander-we-are-ready-to-go.mp3",
    baseVolume: 0.65,
    bus: "radio",
    maxConcurrent: 1,
  },
  mission_response: {
    file: "audio/roger-charlie-we-are-ready-to-rock-military-radio-voice.mp3",
    baseVolume: 0.65,
    bus: "radio",
    maxConcurrent: 1,
  },
  radio_chatter: {
    file: "audio/military-radio-communication-chatter.mp3",
    baseVolume: 0.65,
    bus: "radio",
    maxConcurrent: 1,
  },
  stall_warning: {
    file: "audio/warning-beeping-sound.mp3",
    baseVolume: 0.65,
    bus: "effects",
    loop: true,
  },
} as const satisfies Record<string, SoundConfig>;

export const SOUND_REGISTRY: Record<keyof typeof soundRegistry, SoundConfig> =
  soundRegistry;

export type SoundId = keyof typeof soundRegistry;
