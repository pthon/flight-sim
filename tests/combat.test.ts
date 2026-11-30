import { expect, test } from "bun:test";
import { CombatSystem } from "../src/combat";
import {
  BTN_FLARE_DROP,
  BTN_LOCK_CYCLE,
  BTN_MISSILE_FIRE,
} from "../src/sim";

function playerSnapshot(): Float64Array {
  const snapshot = new Float64Array(18);
  snapshot[1] = 2_000;
  snapshot[5] = -250;
  snapshot[6] = 1;
  return snapshot;
}

function step(
  combat: CombatSystem,
  snapshot: Float64Array,
  buttons = 0,
  count = 1
): void {
  for (let i = 0; i < count; i++) {
    combat.step(1 / 120, snapshot, buttons, () => 0);
  }
}

test("target lock acquires enemies in the forward cone and cycles on a press edge", () => {
  const combat = new CombatSystem();
  const snapshot = playerSnapshot();
  combat.reset(snapshot);
  step(combat, snapshot, 0, 132);
  const firstTarget = combat.getFrame(snapshot).lockedTargetId;
  expect(firstTarget).not.toBeNull();
  expect(combat.getFrame(snapshot).lockProgress).toBe(1);

  step(combat, snapshot, BTN_LOCK_CYCLE);
  const nextTarget = combat.getFrame(snapshot).lockedTargetId;
  expect(nextTarget).not.toBe(firstTarget);
  step(combat, snapshot, BTN_LOCK_CYCLE, 10);
  expect(combat.getFrame(snapshot).lockedTargetId).toBe(nextTarget);

  snapshot[6] = 0;
  snapshot[8] = 1;
  step(combat, snapshot, 0, 120);
  expect(combat.getFrame(snapshot).lockedTargetId).toBeNull();
  expect(combat.getFrame(snapshot).lockProgress).toBe(0);
});

test("missile fire is edge-triggered and a guided missile can destroy its locked target", () => {
  const combat = new CombatSystem();
  const snapshot = playerSnapshot();
  combat.reset(snapshot);
  step(combat, snapshot, 0, 132);
  step(combat, snapshot, BTN_MISSILE_FIRE);
  expect(combat.getFrame(snapshot).ammo).toBe(3);
  expect(combat.getFrame(snapshot).missiles.filter((missile) => missile.team === "player")).toHaveLength(1);
  step(combat, snapshot, BTN_MISSILE_FIRE, 240);
  expect(combat.getFrame(snapshot).ammo).toBe(3);
  step(combat, snapshot, 0, 1_740);
  expect(combat.getFrame(snapshot).score).toBe(1);
});

test("enemy fighters fire guided missiles that trigger the incoming threat state", () => {
  const combat = new CombatSystem();
  const snapshot = playerSnapshot();
  combat.reset(snapshot);
  step(combat, snapshot, 0, 240);
  const frame = combat.getFrame(snapshot);
  expect(frame.missiles.some((missile) => missile.team === "enemy" && missile.targetId === "player")).toBe(true);
  expect(frame.nearestThreatDistM).not.toBeNull();
  expect(frame.incomingBearingRad).not.toBeNull();
});

test("a flare diverts an approaching enemy missile", () => {
  const combat = new CombatSystem();
  const snapshot = playerSnapshot();
  combat.reset(snapshot);
  step(combat, snapshot, 0, 240);
  step(combat, snapshot, BTN_FLARE_DROP);
  expect(combat.getFrame(snapshot).flares).toBe(4);

  let diverted = false;
  for (let i = 0; i < 1_500 && !diverted; i++) {
    step(combat, snapshot);
    diverted = combat.getFrame(snapshot).missiles.some(
      (missile) => missile.team === "enemy" && missile.targetId.startsWith("flare-")
    );
  }
  expect(diverted).toBe(true);
});

test("unarmed aircraft cannot lock or fire and flares consume one countermeasure", () => {
  const combat = new CombatSystem();
  const snapshot = playerSnapshot();
  combat.reset(snapshot, false);
  step(combat, snapshot, 0, 180);
  expect(combat.getFrame(snapshot).lockedTargetId).toBeNull();
  step(combat, snapshot, BTN_MISSILE_FIRE | BTN_FLARE_DROP);
  expect(combat.getFrame(snapshot).ammo).toBe(0);
  expect(combat.getFrame(snapshot).flares).toBe(0);
});
