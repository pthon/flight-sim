import { expect, test } from "bun:test";
import { SnapshotInterpolator } from "../src/snapshotInterpolation";
import { SNAPSHOT_LEN } from "../src/sim";

test("snapshot interpolation smooths position and orientation between fixed steps", () => {
  const previous = new Float64Array(SNAPSHOT_LEN);
  const current = new Float64Array(SNAPSHOT_LEN);
  previous[0] = 10;
  current[0] = 20;
  previous[6] = 1;
  current[8] = 1;

  const result = new SnapshotInterpolator().interpolate(previous, current, 0.5);

  expect(result[0]).toBe(15);
  expect(result[6]).toBeCloseTo(Math.SQRT1_2);
  expect(result[8]).toBeCloseTo(Math.SQRT1_2);
  expect(Math.hypot(result[6], result[7], result[8], result[9])).toBeCloseTo(1);
});

test("snapshot interpolation clamps its blend and selects discrete state cleanly", () => {
  const previous = new Float64Array(SNAPSHOT_LEN);
  const current = new Float64Array(SNAPSHOT_LEN);
  previous[0] = 2;
  current[0] = 8;
  previous[6] = 1;
  current[6] = 1;
  current[16] = 2.25;

  const interpolator = new SnapshotInterpolator();
  expect(interpolator.interpolate(previous, current, 0.25)[16]).toBe(0);
  const result = interpolator.interpolate(previous, current, 2);

  expect(result[0]).toBe(8);
  expect(result[16]).toBe(2.25);
});
