import { expect, test } from "bun:test";
import { getPitchInput, getYawInput, KeyboardStick } from "../src/input";
import { BTN_THROTTLE_UP } from "../src/sim";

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

test("WASD and arrows control the aircraft, not the camera, while Space is held", () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  const handlers = new Map<string, (event: { code: string; preventDefault(): void }) => void>();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      addEventListener: (name: string, handler: (event: { code: string; preventDefault(): void }) => void) =>
        handlers.set(name, handler),
    },
  });
  const key = (type: string, code: string) => handlers.get(type)?.({ code, preventDefault() {} });
  try {
    const stick = new KeyboardStick();
    for (const [pitchKey, rollKey] of [
      ["KeyW", "KeyA"], ["KeyS", "KeyD"],
      ["ArrowUp", "ArrowLeft"], ["ArrowDown", "ArrowRight"],
    ]) {
      key("keydown", pitchKey);
      key("keydown", rollKey);
      key("keydown", "KeyQ");
      key("keydown", "ShiftLeft");
      const normal = stick.sample(0.5);
      handlers.get("blur")?.({ code: "", preventDefault() {} });
      key("keydown", "Space");
      key("keydown", pitchKey);
      key("keydown", rollKey);
      key("keydown", "KeyQ");
      key("keydown", "ShiftLeft");
      const frame = stick.sample(0.5);
      expect(frame.pitch).toBeCloseTo(normal.pitch);
      expect(frame.roll).toBeCloseTo(normal.roll);
      expect(frame.yaw).toBeCloseTo(normal.yaw);
      expect(frame.buttons & BTN_THROTTLE_UP).toBe(BTN_THROTTLE_UP);
      expect(frame.freeView).toEqual({ active: true, yaw: 0, pitch: 0 });
      key("keyup", "Space");
      expect(stick.sample(0).freeView).toEqual({ active: false, yaw: 0, pitch: 0 });
      handlers.get("blur")?.({ code: "", preventDefault() {} });
    }
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("mouse moves free view only while Space is held and blur clears stuck controls", () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  type InputEvent = { code: string; movementX: number; movementY: number; preventDefault(): void };
  const handlers = new Map<string, (event: InputEvent) => void>();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { addEventListener: (name: string, handler: (event: InputEvent) => void) => handlers.set(name, handler) },
  });
  const emit = (type: string, code = "", movementX = 0, movementY = 0) =>
    handlers.get(type)?.({ code, movementX, movementY, preventDefault() {} });
  try {
    const stick = new KeyboardStick();
    emit("mousemove", "", 100, -100);
    expect(stick.sample(0).freeView.yaw).toBe(0);
    emit("keydown", "AltLeft");
    emit("mousemove", "", 100, -100);
    expect(stick.sample(0).freeView).toEqual({ active: false, yaw: 0, pitch: 0 });
    emit("keyup", "AltLeft");
    emit("keydown", "Space");
    emit("mousemove", "", 100, -100);
    expect(stick.sample(0).freeView).toEqual({ active: true, yaw: 0.4, pitch: 0.4 });
    emit("mousemove", "", 0, -10000);
    expect(stick.sample(0).freeView.pitch).toBeLessThan(Math.PI / 2);
    emit("keyup", "Space");
    expect(stick.sample(0).freeView).toEqual({ active: false, yaw: 0, pitch: 0 });
    emit("keydown", "Space");
    emit("mousemove", "", 100, 100);
    emit("keydown", "KeyW");
    emit("blur");
    const frame = stick.sample(1);
    expect(frame.freeView).toEqual({ active: false, yaw: 0, pitch: 0 });
    expect(frame.pitch).toBe(0);
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
