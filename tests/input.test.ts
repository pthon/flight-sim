import { expect, test } from "bun:test";
import { getPitchInput, getYawInput } from "../src/input";

test("pitch keys use inverted-Y directions", () => {
  const pitchUpKeys = new Set(["KeyW", "ArrowUp"]);
  const pitchDownKeys = new Set(["KeyS", "ArrowDown"]);

  expect(getPitchInput(pitchUpKeys)).toBe(-1);
  expect(getPitchInput(pitchDownKeys)).toBe(1);
  expect(getPitchInput(new Set())).toBe(0);
});

test("Page Up and Page Down control yaw like Q and E", () => {
  expect(getYawInput(new Set(["KeyQ"]))).toBe(1);
  expect(getYawInput(new Set(["PageUp"]))).toBe(1);
  expect(getYawInput(new Set(["KeyE"]))).toBe(-1);
  expect(getYawInput(new Set(["PageDown"]))).toBe(-1);
});
