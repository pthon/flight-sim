import { expect, test } from "bun:test";
import {
  RESUPPLY_MAX_HEIGHT_AGL_M,
  RESUPPLY_MAX_STALL_SPEED_RATIO,
  RESUPPLY_RADIUS_M,
  ResupplyPassDetector,
} from "../src/resupply";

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
  expect(detector.check(snapshotAt(RESUPPLY_RADIUS_M + 1, 100, 90), start, () => 0, 100))
    .toBe(false);
  expect(detector.check(
    snapshotAt(RESUPPLY_RADIUS_M - 1, 100, 100 * RESUPPLY_MAX_STALL_SPEED_RATIO),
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

  detector.check(snapshotAt(RESUPPLY_RADIUS_M + 1, 0, 0), start, () => 0, 100);
  expect(detector.check(
    snapshotAt(0, 100, 100 * RESUPPLY_MAX_STALL_SPEED_RATIO + 0.1),
    start,
    () => 0,
    100
  )).toBe(false);
  expect(detector.check(snapshotAt(0, RESUPPLY_MAX_HEIGHT_AGL_M + 1, 90), start, () => 0, 100))
    .toBe(false);
  expect(detector.check(snapshotAt(0, 100, 90), start, () => 0, 100)).toBe(true);
});
