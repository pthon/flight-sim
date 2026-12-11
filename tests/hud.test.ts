import { expect, test } from "bun:test";
import type { CombatFrame } from "../src/combat";
import { FighterHud } from "../src/hud";
import { FrameRateCounter } from "../src/frameRate";
import * as THREE from "three";

test("FPS counter averages rendered frames over elapsed time and resets its sample", () => {
  const counter = new FrameRateCounter();
  expect(counter.recordFrame(0)).toBeUndefined();
  expect(counter.recordFrame(100)).toBeUndefined();
  expect(counter.recordFrame(500)).toBeUndefined();
  expect(counter.recordFrame(1000)).toBe(3);
  expect(counter.recordFrame(3000)).toBe(1);
  counter.reset();
  expect(counter.recordFrame(10_000)).toBeUndefined();
  expect(counter.recordFrame(11_000)).toBe(1);
});

test("stall warning blinks red only while stalled", () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  let innerWidth = 800;
  let innerHeight = 600;
  let coarsePointer = false;
  const rectangles: { x: number; y: number; width: number; height: number }[] = [];
  const fills: { x: number; y: number; width: number; height: number; color: string }[] = [];
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      get innerWidth() { return innerWidth; },
      get innerHeight() { return innerHeight; },
      devicePixelRatio: 1,
      matchMedia: () => ({ matches: coarsePointer }),
      addEventListener() {},
    },
  });
  const labels: { text: string; color: string; x: number; y: number; align: string }[] = [];
  const moves: { x: number; y: number }[] = [];
  const lines: { x: number; y: number }[] = [];
  const arcs: { x: number; y: number; radius: number; color: string }[] = [];
  const fillArcs: { x: number; y: number; radius: number; color: string }[] = [];
  const missileStatusHeaders: { x: number; y: number }[] = [];
  const ctx = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 0,
    font: "",
    textAlign: "start",
    setTransform() {},
    clearRect() {},
    beginPath() {},
    arc(x: number, y: number, radius: number) {
      arcs.push({ x, y, radius, color: this.strokeStyle });
      fillArcs.push({ x, y, radius, color: this.fillStyle });
    },
    moveTo(x: number, y: number) { moves.push({ x, y }); },
    lineTo(x: number, y: number) { lines.push({ x, y }); },
    closePath() {},
    fill() {},
    fillRect(x: number, y: number, width: number, height: number) {
      fills.push({ x, y, width, height, color: this.fillStyle });
    },
    stroke() {},
    strokeRect(x: number, y: number, width: number, height: number) {
      rectangles.push({ x, y, width, height });
    },
    fillText(text: string, x: number, y: number) {
      labels.push({ text, color: this.fillStyle, x, y, align: this.textAlign });
      if (text === "MISSILE STATUS") missileStatusHeaders.push({ x, y });
    },
  };
  try {
    const canvas = { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement;
    const hud = new FighterHud(canvas);
    const snapshot = new Float64Array(17);
    hud.draw(snapshot, true, 0);
    expect(labels.filter((label) => label.text === "STALL")).toEqual([
      { text: "STALL", color: "#ff3030", x: 400, y: 220, align: "center" },
    ]);
    labels.length = 0;
    hud.draw(snapshot, true, 500);
    expect(labels.some((label) => label.text === "STALL")).toBe(false);
    labels.length = 0;
    hud.draw(snapshot, false, 1000);
    expect(labels.some((label) => label.text === "STALL")).toBe(false);

    innerWidth = 800;
    innerHeight = 400;
    coarsePointer = true;
    rectangles.length = 0;
    hud.draw(snapshot, false, 1500);
    expect(rectangles[0].y).toBe(73);
    expect(rectangles[1].y).toBe(35);
    expect(rectangles[1].x).toBe(520);

    labels.length = 0;
    const combatFrame: CombatFrame = {
      enemies: [{
        id: "enemy-1", x: 0, y: 0, z: -5000, vx: 0, vy: 0, vz: 0, heading: 0, state: "ENGAGE", health: 1,
      }],
      missiles: [{
        id: "missile-1", team: "enemy", targetId: "player",
        x: 0, y: 0, z: -1000, vx: 0, vy: 0, vz: 700,
      }],
      flareEffects: [],
      enemyExplosions: [],
      gunProjectiles: [],
      gunAmmo: 100,
      gunShotCount: 0,
      gunCapacity: 181,
      lockedTargetId: "enemy-1",
      lockProgress: 1,
      lockTrackQuality: 0.8,
      enemyTrackingPlayer: false,
      ammo: 3,
      flares: 4,
      playerHealth: 3,
      score: 0,
      hitConfirmedRemainingSec: 1.8,
      missileLaunchCount: 0,
      flareDropCount: 0,
      nearMissCount: 0,
      nearestThreatDistM: 1000,
      incomingBearingRad: 0,
      incomingMissileType: "infrared",
      missionComplete: false,
    };
    hud.draw(snapshot, false, 2000, combatFrame);
    expect(labels.some((label) => label.text === "MISSILE INCOMING IR 1000m")).toBe(true);
    expect(labels.some((label) => label.text === "RADAR 15 KM")).toBe(true);
    expect(labels.some((label) => label.text === "ENEMY TRACKING")).toBe(false);
    expect(labels.some((label) => label.text.includes("LOCK 100%"))).toBe(true);
    expect(labels.some((label) => label.text === "LOCKED | TRACK 80% | PRESS F")).toBe(true);
    expect(lines.some((point) =>
      Math.abs(point.x - (716 + 60 * Math.sin(55 * Math.PI / 180))) < 1e-6 &&
      Math.abs(point.y - (84 - 60 * Math.cos(55 * Math.PI / 180))) < 1e-6
    )).toBe(true);
    expect(labels.some((label) => label.text === "HIT CONFIRMED")).toBe(true);
    expect(labels.find((label) => label.text === "HIT CONFIRMED")?.y).toBe(320);
    expect(fills.some((rect) =>
      rect.y === 291 && rect.height === 46 && rect.color === "rgba(35, 28, 4, 0.9)"
    )).toBe(true);
    expect(labels.some((label) => label.text.includes("KILLS 0"))).toBe(true);
    expect(labels.some((label) =>
      label.text.includes("GUN 100  MSL 3") && label.x === 400 &&
      label.y === 380 && label.align === "center"
    )).toBe(true);
    expect(labels.filter((label) => label.x === 86).map((label) => label.y)).toEqual([110, 130, 150]);
    const firstHitBanner = rectangles.find((rect) => rect.y === 291 && rect.height === 46);
    expect(firstHitBanner).toBeDefined();
    rectangles.length = 0;
    hud.draw(snapshot, false, 2100, combatFrame);
    expect(rectangles.find((rect) => rect.y === 291 && rect.height === 46)).toEqual(firstHitBanner);
    labels.length = 0;
    hud.draw(snapshot, false, 2000, { ...combatFrame, gunAmmo: 0 });
    expect(labels.some((label) => label.text.includes("GUN 0  MSL 3"))).toBe(true);
    labels.length = 0;
    hud.draw(snapshot, false, 2000, { ...combatFrame, gunCapacity: 0 });
    expect(labels.some((label) => label.text.includes("GUN "))).toBe(false);
    expect(labels.some((label) => label.text.includes("LOCK 100%  MSL 3"))).toBe(true);
    labels.length = 0;
    hud.draw(snapshot, false, 2000, { ...combatFrame, enemyTrackingPlayer: true });
    expect(labels).toContainEqual({
      text: "ENEMY TRACKING", color: "#fbbf24", x: 716, y: 172, align: "center",
    });
    expect(labels.find((label) => label.text === "RADAR 15 KM")?.y).toBe(157);
    expect(labels.find((label) => label.text.includes("MISSILE INCOMING"))?.y).toBeLessThan(172);

    snapshot[6] = 1;
    fillArcs.length = 0;
    hud.draw(snapshot, false, 2000, combatFrame, undefined, false, undefined, false, null, null,
      { x: 0, y: 0, z: -7500 });
    expect(fillArcs).toContainEqual({ x: 716, y: 54, radius: 4, color: "#60a5fa" });
    snapshot[6] = 0;
    snapshot[8] = 1;
    fillArcs.length = 0;
    hud.draw(snapshot, false, 2000, combatFrame, undefined, false, undefined, false, null, null,
      { x: 0, y: 0, z: -7500 });
    expect(fillArcs).toContainEqual({ x: 716, y: 114, radius: 4, color: "#60a5fa" });
    fillArcs.length = 0;
    hud.draw(snapshot, false, 2000, combatFrame, undefined, false, undefined, false, null, null,
      { x: 0, y: 0, z: -16000 });
    expect(fillArcs).toContainEqual({ x: 716, y: 140, radius: 4, color: "#60a5fa" });
    fillArcs.length = 0;
    hud.draw(snapshot, false, 2000, combatFrame, undefined, false, undefined, false, null, null,
      { x: 16000, y: 0, z: 0 });
    expect(fillArcs).toContainEqual({ x: 660, y: 84, radius: 4, color: "#60a5fa" });
    fillArcs.length = 0;
    hud.draw(snapshot, false, 2000, combatFrame);
    expect(fillArcs.some((arc) => arc.color === "#60a5fa")).toBe(false);
    snapshot[8] = 0;

    snapshot[6] = 1;
    snapshot[5] = -75;
    snapshot[4] = -3.2;
    labels.length = 0;
    const carrierBattle = {
      enemy: { id: "enemy-carrier", x: 0, y: 0, z: -35_000, vx: 0, vy: 0, vz: 0,
        heading: 0, state: "PATROL" as const, health: 0 },
      friendly: { x: 1000, y: 20, z: 0, health: 2 },
      lrasmAmmo: 0,
      failed: false,
    };
    const pose = { x: 1000, z: 0, heading: 0, velocityX: 0, velocityZ: -15, angularVelocity: 0 };
    hud.draw(snapshot, false, 2000, { ...combatFrame, carrierBattle }, undefined, false,
      undefined, false, null, null, carrierBattle.friendly, pose);
    expect(labels.some((label) => label.text === "RETURN 1.0KM | BRG 090° | HDG 000° | DECK 000°")).toBe(true);
    expect(labels.some((label) => label.text === "LAND ON AFT DECK | ALIGN WITH SHIP | REL 117 KT (49-175)")).toBe(true);
    expect(labels.some((label) => label.text === "DESC 3.20/5 M/S | PITCH 0.0/±20° | BANK 0.0/±15°")).toBe(true);
    expect(labels.some((label) => label.text.includes("DECK HEIGHT -22M") && label.text.includes("4° PATH"))).toBe(true);
    const attitude = new THREE.Quaternion().setFromEuler(new THREE.Euler(
      10 * Math.PI / 180, 0, -7 * Math.PI / 180, "YXZ"
    ));
    snapshot.set([attitude.w, attitude.x, attitude.y, attitude.z], 6);
    labels.length = 0;
    hud.draw(snapshot, false, 2000, { ...combatFrame, carrierBattle }, undefined, false,
      undefined, false, null, null, carrierBattle.friendly, pose);
    expect(labels.some((label) => label.text === "DESC 3.20/5 M/S | PITCH 10.0/±20° | BANK -7.0/±15°")).toBe(true);
    snapshot.set([1, 0, 0, 0], 6);
    labels.length = 0;
    hud.draw(snapshot, false, 2000, { ...combatFrame, carrierBattle }, undefined, false,
      undefined, false, null, null, carrierBattle.friendly, pose, "missed");
    expect(labels.some((label) => label.text === "MISSED WIRE | GO AROUND")).toBe(true);
    labels.length = 0;
    hud.draw(snapshot, false, 2000, { ...combatFrame, carrierBattle, missionComplete: true }, undefined, false,
      undefined, false, null, null, carrierBattle.friendly, pose);
    expect(labels.some((label) => label.text.startsWith("RETURN "))).toBe(false);
    labels.length = 0;
    hud.draw(snapshot, false, 2000, {
      ...combatFrame, carrierBattle: { ...carrierBattle, landingPractice: true }, missionComplete: true,
    }, undefined, false, undefined, false, null, null, carrierBattle.friendly, pose);
    expect(labels.some((label) => label.text.startsWith("ENEMY CARRIER"))).toBe(false);
    snapshot[5] = 0;
    snapshot[4] = 0;
    snapshot[6] = 0;

    moves.length = 0;
    hud.draw(snapshot, false, 2000, combatFrame, undefined, false, undefined, false, { x: 0.25, y: 0.5 });
    expect(moves[0]).toEqual({ x: 484, y: 100 });
    moves.length = 0;
    hud.draw(snapshot, false, 2000, undefined, undefined, false, undefined, false, null);
    expect(moves.some((point) => point.x === 384 && point.y === 200)).toBe(false);

    labels.length = 0;
    arcs.length = 0;
    hud.draw(snapshot, false, 2000, combatFrame, undefined, false, undefined, false, null, { x: 0.25, y: 0.5 });
    expect(arcs).toContainEqual({ x: 500, y: 100, radius: 12, color: "#fde047" });
    expect(labels).toContainEqual({ text: "GUN LEAD", color: "#fde047", x: 500, y: 125, align: "center" });
    labels.length = 0;
    hud.draw(snapshot, false, 2000, combatFrame, undefined, false, undefined, false, null, null);
    expect(labels.some((label) => label.text === "GUN LEAD")).toBe(false);

    labels.length = 0;
    const missilesInFlightFrame: CombatFrame = {
      ...combatFrame,
      nearestThreatDistM: null,
      incomingBearingRad: null,
      missiles: [
        ...combatFrame.missiles,
        {
          id: "missile-2", team: "player", targetId: "enemy-1",
          x: 0, y: 0, z: -1000, vx: 0, vy: 0, vz: -700, guidancePhase: "supported",
        },
        {
          id: "missile-3", team: "player", targetId: "enemy-1", type: "sidewinder",
          x: 0, y: 0, z: -2000, vx: 0, vy: 0, vz: -700, guidancePhase: "infrared",
        },
      ],
    };
    hud.draw(snapshot, false, 2025, missilesInFlightFrame);
    expect(labels.some((label) => label.text === "MISSILE STATUS")).toBe(true);
    expect(missileStatusHeaders.at(-1)).toEqual({ x: 400, y: 20 });
    expect(labels.find((label) => label.text.startsWith("LOCKED | TRACK 80%"))?.y).toBe(75);
    expect(labels.some((label) => label.text === "M2 LINK 4.0KM TGO~5.7S")).toBe(true);
    expect(labels.some((label) => label.text === "M3 IR 3.0KM TGO~4.3S")).toBe(true);
    for (const [phase, label] of [["coast", "COAST"], ["search", "PITBULL SEARCH"], ["active", "PITBULL"]] as const) {
      labels.length = 0;
      hud.draw(snapshot, false, 2025, {
        ...missilesInFlightFrame,
        missiles: [{ ...missilesInFlightFrame.missiles[1], guidancePhase: phase }],
      });
      expect(labels.some((entry) => entry.text.startsWith(`M2 ${label} `))).toBe(true);
    }

    labels.length = 0;
    const carrier = {
      id: "enemy-carrier", x: 0, y: 0, z: -5000, vx: 0, vy: 0, vz: 0,
      heading: 0, state: "PATROL" as const, health: 2,
    };
    hud.draw(snapshot, false, 2025, {
      ...combatFrame, lockedTargetId: carrier.id,
      carrierBattle: { enemy: carrier, friendly: { x: 0, y: 0, z: 0, health: 2 }, lrasmAmmo: 0, failed: false },
      missiles: [
        { id: "missile-2", team: "player", targetId: carrier.id, type: "lrasm",
          x: 0, y: 0, z: -1000, vx: 0, vy: 0, vz: -310, hitChance: 0.62 },
        { id: "missile-3", team: "player", targetId: carrier.id, type: "lrasm",
          x: 0, y: 0, z: -2000, vx: 0, vy: 0, vz: -310, hitChance: 0.999 },
      ],
    });
    expect(labels.some((label) => label.text.includes("M2 MIDCOURSE") && label.text.endsWith("HIT 62%"))).toBe(true);
    expect(labels.some((label) => label.text.includes("M3 ACT") && label.text.endsWith("HIT 99%"))).toBe(true);
    expect(labels.some((label) => label.text === "ENEMY CARRIER LOCKED | MAINTAIN LOCK")).toBe(true);
    labels.length = 0;
    hud.draw(snapshot, false, 2025, {
      ...combatFrame,
      incomingMissileType: "radar",
      carrierBattle: {
        enemy: carrier, friendly: { x: 0, y: 0, z: 0, health: 2 }, lrasmAmmo: 2, failed: false,
        challenge: true, defenseRangeM: 8500, defenseLockProgress: 0.5,
        attackerBearingDeg: 35, attackerEtaSec: 42.2,
        carrierSam: { phase: "supported", distanceM: 6200, remainingSec: 11.2 },
      },
    });
    expect(labels.some((label) => label.text === "SHIP RADAR 8.5KM | SAM ZONE 9KM | LOCK 50%")).toBe(true);
    expect(labels.some((label) => label.text === "LRASM IN RANGE | SAM INSIDE 0.5KM")).toBe(true);
    expect(labels.some((label) => label.text === "CARRIER ATTACKERS BRG 035° | ETA ~43S")).toBe(true);
    expect(labels.some((label) => label.text === "SAM SHIP-SUPPORTED | 6.2KM | MAX LIFE 12S")).toBe(true);
    labels.length = 0;
    hud.draw(snapshot, false, 2025, {
      ...combatFrame, incomingMissileType: "infrared",
      carrierBattle: {
        enemy: carrier, friendly: { x: 0, y: 0, z: 0, health: 2 }, lrasmAmmo: 2, failed: false,
        challenge: true, defenseRangeM: 10500, nextAttackerLaunchSec: 7.1,
        carrierSam: { phase: "active", distanceM: 4200, remainingSec: 6.1 },
      },
    });
    expect(labels.some((label) => label.text === "LRASM 0.5KM TO RANGE | SAM 1.5KM AWAY")).toBe(true);
    expect(labels.some((label) => label.text === "CARRIER ATTACKERS LAUNCH IN 8S")).toBe(true);
    expect(labels.some((label) => label.text === "SAM ACTIVE HOMING | 4.2KM | MAX LIFE 7S")).toBe(true);

    coarsePointer = false;
    labels.length = 0;
    hud.draw(snapshot, false, 2026, missilesInFlightFrame);
    expect(missileStatusHeaders.at(-1)).toEqual({ x: 400, y: 64 });
    expect(labels.find((label) => label.text.startsWith("LOCKED | TRACK 80%"))?.y).toBe(119);
    coarsePointer = true;

    labels.length = 0;
    hud.draw(snapshot, false, 2030, {
      ...combatFrame,
      missiles: [{
        id: "missile-2", team: "player", targetId: "enemy-1",
        x: 0, y: 0, z: -3000, vx: 0, vy: 0, vz: -700,
      }],
    });
    expect(labels.some((label) => label.text === "M2 ACT 2.0KM TGO~2.9S")).toBe(true);

    labels.length = 0;
    hud.draw(snapshot, false, 2050, combatFrame, {
      fuelPercent: 25,
      hasLowConsumable: true,
      siteName: "carrier",
      maxSpeedKt: 120,
      minHeightAglM: 5,
      maxHeightAglM: 250,
      radiusM: 250,
    });
    expect(labels.some((label) => label.text.includes("FUEL 25%"))).toBe(true);
    expect(labels.some((label) =>
      label.text === "RETURN TO RELOAD: CARRIER | SLOW-AND-LOW PASS-BY | SPD<=120KT | AGL 5-250M | RANGE<=250M FROM START"
    )).toBe(true);
    const leftHudLabels = labels.filter(({ text }) =>
      ["SPD ", "MCH ", "G   ", "FUEL "].some((prefix) => text.startsWith(prefix)) &&
      !text.startsWith("SPD <=")
    );
    expect(leftHudLabels.every((label) => label.align === "center" && label.x === 86)).toBe(true);
    expect(leftHudLabels.map((label) => label.y)).toEqual([100, 120, 140, 160]);
    expect(labels.some((label) => label.text.startsWith("THR "))).toBe(false);

    labels.length = 0;
    hud.draw(snapshot, false, 2100, {
      ...combatFrame,
      lockProgress: 0.5,
      nearestThreatDistM: null,
      incomingBearingRad: null,
    });
    expect(labels.some((label) => label.text === "ACQUIRING LOCK 50%")).toBe(true);

    labels.length = 0;
    snapshot[14] = -0.4;
    hud.draw(snapshot, false, 2200, undefined, undefined, true);
    expect(labels.some((label) => label.text === "SPD BRK 40%")).toBe(true);

    for (const [command, hasAfterburner, expected] of [
      [0, true, "IDLE"],
      [0.4, true, "MIL 50%"],
      [0.8, true, "MIL 100%"],
      [0.9, true, "A/B 90%"],
      [1, true, "A/B 100%"],
      [1, false, "THROTTLE 100%"],
    ] as const) {
      labels.length = 0;
      snapshot[14] = command;
      hud.draw(snapshot, false, 2200, undefined, undefined, hasAfterburner);
      expect(labels.some((label) => label.text === expected)).toBe(true);
    }

    innerHeight = 600;
    labels.length = 0;
    fills.length = 0;
    rectangles.length = 0;
    hud.draw(snapshot, false, 2200, combatFrame, undefined, true, undefined, true);
    const catapult = labels.find((label) => label.text.startsWith("CATAPULT READY"));
    expect(catapult?.y).toBeCloseTo(168);
    expect(fills).toContainEqual({
      x: 235, y: 600 * 0.28 - 17, width: 330, height: 26, color: "rgba(35, 28, 4, 0.9)",
    });
    expect(rectangles).toContainEqual({ x: 235, y: 600 * 0.28 - 17, width: 330, height: 26 });
    expect(labels.find((label) => label.text === "HIT CONFIRMED")?.y).toBe(520);
    expect(fills.some((rect) => rect.y === 491 && rect.height === 46)).toBe(true);
    expect(labels.find((label) => label.text === "A/B 100%")?.y).toBe(551);
    innerHeight = 400;

    labels.length = 0;
    hud.draw(snapshot, false, 2300, undefined, undefined, false, {
      text: "mission briefing: seek and destroy inbound enemy aircraft",
      type: "briefing",
    });
    expect(labels.some((label) =>
      label.text === "mission briefing: seek and destroy inbound enemy aircraft"
    )).toBe(true);

    labels.length = 0;
    hud.draw(snapshot, false, 2400, undefined, undefined, false, {
      text: "mission update: further enemies inbound",
      type: "update",
    });
    expect(labels.some((label) => label.text === "mission update: further enemies inbound")).toBe(true);

    labels.length = 0;
    hud.draw(snapshot, false, 2450, undefined, undefined, false, {
      text: "reloaded",
      type: "update",
    });
    expect(labels.some((label) => label.text === "reloaded")).toBe(true);

    labels.length = 0;
    hud.draw(snapshot, false, 2475, undefined, undefined, false, {
      text: "wave 4 inbound",
      type: "update",
    });
    expect(labels.some((label) => label.text === "wave 4 inbound")).toBe(true);

    labels.length = 0;
    hud.draw(snapshot, false, 2500, undefined, undefined, false, {
      text: "mission accomplished",
      type: "complete",
    });
    expect(labels.some((label) =>
      label.text === "mission accomplished" && label.color === "#fde047"
    )).toBe(true);
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
