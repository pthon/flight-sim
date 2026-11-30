import { expect, test } from "bun:test";
import { DEFAULT_MISSION } from "../src/mission";
import { ResupplyPassDetector } from "../src/resupply";

const { maxHeightAglM, maxStallSpeedRatio, radiusM } = DEFAULT_MISSION.resupply;

function snapshotAt(x: number, altitude: number, speed: number): Float64Array {
  const snapshot = new Float64Array(18);
  snapshot[0] = x;
  snapshot[1] = altitude;
  snapshot[10] = speed;
  return snapshot;
}

test("resupply requires a departure followed by an airborne slow pass over the start point", () => {
  const detector = new ResupplyPassDetector();
  const start = { x: 0, z: 0, groundHeight: 0 };

  expect(detector.check(snapshotAt(0, 100, 90), start, () => 0, 100)).toBe(false);
  expect(detector.check(snapshotAt(radiusM + 1, 100, 90), start, () => 0, 100))
    .toBe(false);
  expect(detector.check(
    snapshotAt(radiusM - 1, 100, 100 * maxStallSpeedRatio),
    start,
    () => 0,
    100
  ))
    .toBe(true);
  expect(detector.check(snapshotAt(0, 100, 90), start, () => 0, 100)).toBe(false);
});

test("resupply pass rejects excessive speed and altitude", () => {
  const detector = new ResupplyPassDetector();
  const start = { x: 0, z: 0, groundHeight: 0 };

  detector.check(snapshotAt(radiusM + 1, 0, 0), start, () => 0, 100);
  expect(detector.check(
    snapshotAt(0, 100, 100 * maxStallSpeedRatio + 0.1),
    start,
    () => 0,
    100
  )).toBe(false);
  expect(detector.check(snapshotAt(0, maxHeightAglM + 1, 90), start, () => 0, 100))
    .toBe(false);
  expect(detector.check(snapshotAt(0, 100, 90), start, () => 0, 100)).toBe(true);
});
