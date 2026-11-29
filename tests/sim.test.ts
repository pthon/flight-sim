import { expect, test } from "bun:test";
import { BTN_AB_TOGGLE, BTN_THROTTLE_UP, FlightSim } from "../src/sim";

async function simulateLoop(afterburner: boolean, durationSeconds: number) {
  const config = await Bun.file(new URL("../public/models/f22.json", import.meta.url)).json();
  const sim = new FlightSim(config.physics);
  let previousAngle = 0;
  let pitchTravel = 0;
  let maxAoA = 0;

  for (let i = 0; i < durationSeconds * 120; i++) {
    const buttons =
      (afterburner && i === 0 ? BTN_AB_TOGGLE : 0) | (i < 240 ? BTN_THROTTLE_UP : 0);
    sim.step(1 / 120, buttons, 1, 0, 0);

    const snapshot = sim.snapshot;
    const angle = (2 * Math.atan2(snapshot[7], snapshot[6]) * 180) / Math.PI;
    const delta = angle - previousAngle;
    pitchTravel += ((delta + 180) % 360 + 360) % 360 - 180;
    previousAngle = angle;
    maxAoA = Math.max(maxAoA, Math.abs(snapshot[12]));
  }

  return { pitchTravel, maxAoA };
}

test("F-22 can complete a loop at full dry thrust", async () => {
  const result = await simulateLoop(false, 65);

  expect(Math.abs(result.pitchTravel)).toBeGreaterThanOrEqual(360);
  expect(result.maxAoA).toBeLessThan(35);
});

test("F-22 can complete a loop with afterburner", async () => {
  const result = await simulateLoop(true, 48);

  expect(Math.abs(result.pitchTravel)).toBeGreaterThanOrEqual(360);
  expect(result.maxAoA).toBeLessThanOrEqual(35);
});
