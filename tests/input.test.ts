import { expect, test } from "bun:test";
import {
  createMousePointerLock, getPitchInput, getYawInput, installFlightShortcuts, isBrowserShortcut, KeyboardStick,
  PendingStepInput, type ControlFrame,
} from "../src/input";
import {
  BTN_FLARE_DROP,
  BTN_GUN_FIRE,
  BTN_LOCK_CYCLE,
  BTN_MISSILE_FIRE,
  BTN_THROTTLE_UP,
} from "../src/sim";
import { normalizeFlightControls } from "../src/flightControls";

test("pending fixed-step input preserves simultaneous taps and cancels touch gun separately", () => {
  const input = new PendingStepInput();
  const frame: ControlFrame = {
    pitch: 0, roll: 0, yaw: 0, buttons: 0, throttle: undefined, mouseControlEnabled: false,
    mouseFireRequested: true, mouseGunHeld: false, mouseGunRequested: true,
    mouseFlareRequested: true, touchFireRequested: false, touchFlareRequested: false, touchGunHeld: false,
    touchGunRequested: true, rearView: false, freeView: { active: false, yaw: 0, pitch: 0 },
  };
  input.add(frame);
  input.cancelTouchGun();
  expect(input.consume(frame)).toBe(BTN_MISSILE_FIRE | BTN_GUN_FIRE | BTN_FLARE_DROP);
  expect(input.consume(frame)).toBe(0);
  input.add({ ...frame, mouseFireRequested: false, mouseGunRequested: false, mouseFlareRequested: false });
  input.cancelTouchGun();
  expect(input.consume(frame)).toBe(0);
  input.add({ ...frame, mouseFireRequested: false, mouseGunRequested: false,
    mouseFlareRequested: false, touchGunRequested: false, touchFlareRequested: true });
  expect(input.consume(frame)).toBe(BTN_FLARE_DROP);
});

test("pitch keys use inverted-Y directions", () => {
  const pitchUpKeys = new Set(["KeyW", "ArrowUp"]);
  const pitchDownKeys = new Set(["KeyS", "ArrowDown"]);

  expect(getPitchInput(pitchUpKeys)).toBe(-1);
  expect(getPitchInput(pitchDownKeys)).toBe(1);
  expect(getPitchInput(new Set())).toBe(0);
});

test("Enter restarts an ended flight without interfering with buttons or links", () => {
  const names = ["window", "HTMLElement", "HTMLInputElement", "HTMLSelectElement",
    "HTMLTextAreaElement", "HTMLButtonElement", "HTMLAnchorElement"] as const;
  const saved = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
  class ElementStub { isContentEditable = false; }
  class ButtonStub extends ElementStub {}
  class AnchorStub extends ElementStub {}
  const handlers = new Map<string, (event: KeyboardEvent) => void>();
  const globals = {
    window: { addEventListener: (name: string, handler: (event: KeyboardEvent) => void) => handlers.set(name, handler) },
    HTMLElement: ElementStub, HTMLInputElement: class extends ElementStub {},
    HTMLSelectElement: class extends ElementStub {}, HTMLTextAreaElement: class extends ElementStub {},
    HTMLButtonElement: ButtonStub, HTMLAnchorElement: AnchorStub,
  };
  for (const name of names) Object.defineProperty(globalThis, name, { configurable: true, value: globals[name] });
  let ended = false;
  let restarts = 0;
  let pauses = 0;
  try {
    installFlightShortcuts({
      isFlightEnded: () => ended,
      restart: () => { restarts++; },
      pause: () => { pauses++; },
      help: () => {},
      blur: () => {},
    });
    const key = (key: string, target: EventTarget | null = null) => {
      let prevented = false;
      handlers.get("keydown")?.({
        key, code: key === "p" ? "KeyP" : key, target, repeat: false,
        ctrlKey: false, altKey: false, shiftKey: false, metaKey: false,
        preventDefault() { prevented = true; },
      } as KeyboardEvent);
      return prevented;
    };
    expect(key("Enter")).toBe(false);
    key("p");
    expect(pauses).toBe(1);
    ended = true;
    expect(key("Enter")).toBe(true);
    expect(restarts).toBe(1);
    key("p");
    expect(pauses).toBe(1);
    key("Enter", new ButtonStub() as unknown as EventTarget);
    key("Enter", new AnchorStub() as unknown as EventTarget);
    expect(restarts).toBe(1);
  } finally {
    names.forEach((name, i) => {
      if (saved[i]) Object.defineProperty(globalThis, name, saved[i]!);
      else Reflect.deleteProperty(globalThis, name);
    });
  }
});

test("Page Up and Page Down control yaw like Q and E", () => {
  expect(getYawInput(new Set(["KeyQ"]))).toBe(1);
  expect(getYawInput(new Set(["PageUp"]))).toBe(1);
  expect(getYawInput(new Set(["KeyE"]))).toBe(-1);
  expect(getYawInput(new Set(["PageDown"]))).toBe(-1);
});

test("modified browser shortcuts are distinguished from flight controls", () => {
  const shortcut = (
    code: string,
    modifiers: { ctrlKey?: boolean; altKey?: boolean; shiftKey?: boolean; metaKey?: boolean } = {}
  ) => isBrowserShortcut({
    code,
    ctrlKey: modifiers.ctrlKey ?? false,
    altKey: modifiers.altKey ?? false,
    shiftKey: modifiers.shiftKey ?? false,
    metaKey: modifiers.metaKey ?? false,
  });

  expect(shortcut("F11")).toBe(false);
  expect(shortcut("KeyR", { ctrlKey: true })).toBe(false);
  expect(shortcut("KeyL", { ctrlKey: true })).toBe(true);
  expect(shortcut("ArrowLeft", { altKey: true })).toBe(true);
  expect(shortcut("KeyR", { metaKey: true })).toBe(true);
  expect(shortcut("KeyW", { ctrlKey: true })).toBe(false);
  expect(shortcut("KeyW", { ctrlKey: true, shiftKey: true })).toBe(true);
  expect(shortcut("ShiftLeft")).toBe(false);
});

test("browser shortcuts are not prevented or interpreted as flight controls", () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  const handlers = new Map<string, (event: KeyboardEvent) => void>();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { addEventListener: (name: string, handler: (event: KeyboardEvent) => void) =>
      handlers.set(name, handler) },
  });
  const key = (code: string, modifiers: Partial<KeyboardEvent> = {}) => {
    let prevented = false;
    handlers.get("keydown")?.({
      code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, repeat: false,
      ...modifiers,
      preventDefault() { prevented = true; },
    } as KeyboardEvent);
    return prevented;
  };
  try {
    const stick = new KeyboardStick();
    expect(key("F11")).toBe(false);
    expect(key("F5")).toBe(false);
    expect(key("KeyL", { ctrlKey: true })).toBe(false);
    expect(key("ArrowLeft", { altKey: true })).toBe(false);
    expect(key("KeyM", { metaKey: true })).toBe(false);
    expect(stick.sample(1).roll).toBe(0);
    expect(stick.sample(0).mouseControlEnabled).toBe(false);
    expect(key("ArrowLeft")).toBe(true);
    expect(stick.sample(1).roll).toBeLessThan(0);
    expect(key("KeyR")).toBe(false);
    expect(stick.sample(0).rearView).toBe(true);
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("Ctrl flight shortcuts are suppressed while preserving flight controls", () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  const handlers = new Map<string, (event: KeyboardEvent) => void>();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { addEventListener: (name: string, handler: (event: KeyboardEvent) => void) =>
      handlers.set(name, handler) },
  });
  let active = true;
  const key = (type: string, code: string, modifiers: Partial<KeyboardEvent> = {}) => {
    let prevented = false;
    handlers.get(type)?.({
      code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, repeat: false,
      ...modifiers,
      preventDefault() { prevented = true; },
    } as KeyboardEvent);
    return prevented;
  };
  try {
    const stick = new KeyboardStick(undefined, undefined, undefined, () => active);
    key("keydown", "ControlLeft", { ctrlKey: true });
    for (const code of [
      "KeyA", "KeyD", "KeyE", "KeyF", "KeyG", "KeyH", "KeyM", "KeyP",
      "KeyQ", "KeyR", "KeyS", "KeyT", "KeyW",
    ]) {
      expect(key("keydown", code, { ctrlKey: true })).toBe(true);
      key("keyup", code, { ctrlKey: true });
    }
    expect(stick.sample(0).rearView).toBe(false);
    expect(stick.sample(0).mouseControlEnabled).toBe(true);
    key("keydown", "KeyS", { ctrlKey: true });
    expect(stick.sample(1).pitch).toBeGreaterThan(0);
    expect(key("keydown", "KeyL", { ctrlKey: true })).toBe(false);
    expect(key("keydown", "KeyS", { ctrlKey: true, shiftKey: true })).toBe(false);
    expect(key("keydown", "KeyS", { ctrlKey: true, altKey: true })).toBe(false);
    active = false;
    expect(key("keydown", "KeyS", { ctrlKey: true })).toBe(false);
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("Ctrl shortcuts remain available in editable fields", () => {
  const names = ["window", "HTMLElement", "HTMLInputElement", "HTMLSelectElement", "HTMLTextAreaElement"] as const;
  const saved = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
  class ElementStub { isContentEditable = false; }
  class InputStub extends ElementStub {}
  class SelectStub extends ElementStub {}
  class TextAreaStub extends ElementStub {}
  const handlers = new Map<string, (event: KeyboardEvent) => void>();
  const globals = {
    window: { addEventListener: (name: string, handler: (event: KeyboardEvent) => void) =>
      handlers.set(name, handler) },
    HTMLElement: ElementStub,
    HTMLInputElement: InputStub,
    HTMLSelectElement: SelectStub,
    HTMLTextAreaElement: TextAreaStub,
  };
  for (const name of names) Object.defineProperty(globalThis, name, { configurable: true, value: globals[name] });
  try {
    const stick = new KeyboardStick();
    const contentEditable = new ElementStub();
    contentEditable.isContentEditable = true;
    for (const target of [new InputStub(), new SelectStub(), new TextAreaStub(), contentEditable]) {
      let prevented = false;
      handlers.get("keydown")?.({
        code: "KeyS", ctrlKey: true, altKey: false, shiftKey: false, metaKey: false,
        target, preventDefault() { prevented = true; },
      } as unknown as KeyboardEvent);
      expect(prevented).toBe(false);
      expect(stick.sample(1).pitch).toBe(0);
    }
    for (const code of ["KeyR", "KeyM", "KeyW", "ArrowUp", "Space"]) {
      let prevented = false;
      handlers.get("keydown")?.({
        code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false,
        target: new TextAreaStub(), preventDefault() { prevented = true; },
      } as unknown as KeyboardEvent);
      expect(prevented).toBe(false);
    }
    expect(stick.sample(0).rearView).toBe(false);
    expect(stick.sample(1).pitch).toBe(0);
    expect(stick.sample(0).mouseControlEnabled).toBe(false);
    const checkbox = Object.assign(new InputStub(), { type: "checkbox" });
    for (const type of ["keydown", "keyup"]) {
      let prevented = false;
      handlers.get(type)?.({
        code: "Space", ctrlKey: false, altKey: false, shiftKey: false, metaKey: false,
        target: checkbox, preventDefault() { prevented = true; },
      } as unknown as KeyboardEvent);
      expect(prevented).toBe(false);
      expect(stick["freeViewActive"]).toBe(false);
    }
  } finally {
    names.forEach((name, index) => {
      const descriptor = saved[index];
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    });
  }
});

test("holding R looks behind until release or window blur", () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  const handlers = new Map<string, (event: KeyboardEvent) => void>();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { addEventListener: (name: string, handler: (event: KeyboardEvent) => void) =>
      handlers.set(name, handler) },
  });
  const key = (type: string, modifiers: Partial<KeyboardEvent> = {}) =>
    handlers.get(type)?.({
      code: "KeyR", ctrlKey: false, altKey: false, shiftKey: false, metaKey: false,
      preventDefault() {}, ...modifiers,
    } as KeyboardEvent);
  try {
    const stick = new KeyboardStick();
    expect(stick.sample(0).rearView).toBe(false);
    key("keydown", { metaKey: true });
    expect(stick.sample(0).rearView).toBe(false);
    key("keydown");
    key("keydown", { repeat: true });
    expect(stick.sample(0).rearView).toBe(true);
    key("keyup");
    expect(stick.sample(0).rearView).toBe(false);
    key("keydown", { ctrlKey: true });
    expect(stick.sample(0).rearView).toBe(true);
    key("blur");
    expect(stick.sample(0).rearView).toBe(false);
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("T, F, and G map to target cycle, missile fire, and flare buttons", () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  const handlers = new Map<string, (event: { code: string; preventDefault(): void }) => void>();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { addEventListener: (name: string, handler: (event: { code: string; preventDefault(): void }) => void) =>
      handlers.set(name, handler) },
  });
  try {
    const stick = new KeyboardStick();
    for (const [keyCode, expected] of [
      ["KeyT", BTN_LOCK_CYCLE],
      ["KeyF", BTN_MISSILE_FIRE],
      ["KeyG", BTN_FLARE_DROP],
    ] as const) {
      handlers.get("keydown")?.({ code: keyCode, preventDefault() {} });
      expect(stick.sample(0).buttons & expected).toBe(expected);
      handlers.get("keyup")?.({ code: keyCode, preventDefault() {} });
      expect(stick.sample(0).buttons & expected).toBe(0);
    }
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("touch flare requests drop one flare per tap", () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { addEventListener() {} },
  });
  try {
    const stick = new KeyboardStick();
    stick.requestFlareDrop();
    expect(stick.sample(0).buttons & BTN_FLARE_DROP).toBe(BTN_FLARE_DROP);
    expect(stick.sample(0).buttons & BTN_FLARE_DROP).toBe(0);
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("touch fire requests one missile shot", () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { addEventListener() {} },
  });
  try {
    const stick = new KeyboardStick();
    stick.requestMissileFire();
    expect(stick.sample(0).touchFireRequested).toBe(true);
    expect(stick.sample(0).touchFireRequested).toBe(false);
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("touch gun holds fire, preserves quick taps, and cancels safely", () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  const handlers = new Map<string, () => void>();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { addEventListener: (name: string, handler: () => void) => handlers.set(name, handler) },
  });
  try {
    const stick = new KeyboardStick();
    stick.setTouchGunFiring(true);
    expect(stick.sample(0)).toMatchObject({ touchGunHeld: true, touchGunRequested: true });
    expect(stick.sample(0)).toMatchObject({ touchGunHeld: true, touchGunRequested: false });
    stick.setTouchGunFiring(false);
    expect(stick.sample(0).touchGunHeld).toBe(false);
    stick.setTouchGunFiring(true);
    stick.setTouchGunFiring(false);
    expect(stick.sample(0)).toMatchObject({ touchGunHeld: false, touchGunRequested: true });
    stick.setTouchGunFiring(true);
    stick.cancelTouchGun();
    expect(stick.sample(0)).toMatchObject({ touchGunHeld: false, touchGunRequested: false });
    stick.setTouchGunFiring(true);
    handlers.get("blur")?.();
    expect(stick.sample(0)).toMatchObject({ touchGunHeld: false, touchGunRequested: false });
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("touch target cycles survive render frames and produce separate fixed-step presses", () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { addEventListener() {} },
  });
  try {
    const stick = new KeyboardStick();
    stick.requestTargetCycle();
    stick.requestTargetCycle();
    stick.sample(0);
    stick.sample(0);
    expect(stick.consumeTargetCycle(0) & BTN_LOCK_CYCLE).toBe(BTN_LOCK_CYCLE);
    expect(stick.consumeTargetCycle(0) & BTN_LOCK_CYCLE).toBe(0);
    expect(stick.consumeTargetCycle(0) & BTN_LOCK_CYCLE).toBe(BTN_LOCK_CYCLE);
    expect(stick.consumeTargetCycle(0) & BTN_LOCK_CYCLE).toBe(0);

    expect(stick.consumeTargetCycle(BTN_LOCK_CYCLE)).toBe(BTN_LOCK_CYCLE);
    stick.requestTargetCycle();
    expect(stick.consumeTargetCycle(0)).toBe(0);
    expect(stick.consumeTargetCycle(0)).toBe(BTN_LOCK_CYCLE);
    stick.requestTargetCycle();
    stick.resetTargetCycles();
    expect(stick.consumeTargetCycle(0)).toBe(0);
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("left-click missile fire is queued as a one-shot request", () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  type InputEvent = {
    code: string;
    movementX: number;
    movementY: number;
    button: number;
    preventDefault(): void;
  };
  const handlers = new Map<string, (event: InputEvent) => void>();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      addEventListener: (name: string, handler: (event: InputEvent) => void) => handlers.set(name, handler),
    },
  });
  const emitMouseDown = (button: number) =>
    handlers.get("mousedown")?.({
      code: "", movementX: 0, movementY: 0, button, preventDefault() {},
    });
  try {
    const stick = new KeyboardStick();
    emitMouseDown(0);
    const click = stick.sample(1);
    expect(click.mouseFireRequested).toBe(true);
    expect(click.buttons & BTN_MISSILE_FIRE).toBe(0);
    expect(stick.sample(1).mouseFireRequested).toBe(false);
    emitMouseDown(2);
    expect(stick.sample(1).mouseFireRequested).toBe(false);
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("F-35 mouse buttons map to a held gun, a missile, and a flare", () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  const windowHandlers = new Map<string, (event: MouseEvent) => void>();
  const canvasHandlers = new Map<string, (event: MouseEvent) => void>();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { addEventListener: (name: string, handler: (event: MouseEvent) => void) =>
      windowHandlers.set(name, handler) },
  });
  const canvas = {
    addEventListener: (name: string, handler: (event: MouseEvent) => void) =>
      canvasHandlers.set(name, handler),
  } as unknown as HTMLElement;
  let gunAircraft = true;
  let prevented = false;
  const mouse = (button: number) => ({
    button, preventDefault() { prevented = true; },
  } as MouseEvent);
  try {
    const stick = new KeyboardStick(canvas, undefined, undefined, undefined, () => gunAircraft);
    canvasHandlers.get("mousedown")?.(mouse(0));
    let frame = stick.sample(0);
    expect(frame.mouseGunHeld).toBe(true);
    expect(frame.mouseGunRequested).toBe(true);
    expect(frame.mouseFireRequested).toBe(false);
    expect(stick.sample(0).mouseGunRequested).toBe(false);
    windowHandlers.get("mouseup")?.(mouse(0));
    expect(stick.sample(0).mouseGunHeld).toBe(false);
    canvasHandlers.get("mousedown")?.(mouse(2));
    canvasHandlers.get("mousedown")?.(mouse(1));
    frame = stick.sample(0);
    expect(frame.mouseFireRequested).toBe(true);
    expect(frame.mouseFlareRequested).toBe(true);
    expect(prevented).toBe(true);
    expect(stick.sample(0).mouseFlareRequested).toBe(false);
    gunAircraft = false;
    canvasHandlers.get("mousedown")?.(mouse(0));
    expect(stick.sample(0).mouseFireRequested).toBe(true);
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else Reflect.deleteProperty(globalThis, "window");
  }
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
  type InputEvent = {
    code: string;
    movementX: number;
    movementY: number;
    repeat?: boolean;
    preventDefault(): void;
  };
  const handlers = new Map<string, (event: InputEvent) => void>();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { addEventListener: (name: string, handler: (event: InputEvent) => void) => handlers.set(name, handler) },
  });
  const emit = (type: string, code = "", movementX = 0, movementY = 0, repeat = false) =>
    handlers.get(type)?.({ code, movementX, movementY, repeat, preventDefault() {} });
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
    expect(stick.sample(0).freeView).toEqual({ active: true, yaw: -0.4, pitch: 0.4 });
    emit("mousemove", "", 0, -10000);
    expect(stick.sample(0).freeView.pitch).toBeCloseTo(40.4);
    emit("mousemove", "", 0, 20000);
    expect(stick.sample(0).freeView.pitch).toBeCloseTo(-39.6);
    emit("keyup", "Space");
    expect(stick.sample(0).freeView).toEqual({ active: false, yaw: 0, pitch: 0 });
    emit("keydown", "Space");
    emit("mousemove", "", -100, 100);
    emit("keydown", "Space", 0, 0, true);
    expect(stick.sample(0).freeView).toEqual({ active: true, yaw: 0.4, pitch: -0.4 });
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

test("relative mouse velocity normalizes consistently over elapsed time", () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  type InputEvent = {
    code: string; movementX: number; movementY: number; button: number;
    clientX: number; clientY: number; preventDefault(): void;
  };
  const handlers = new Map<string, (event: InputEvent) => void>();
  const mouseHandlers = new Map<string, (event: InputEvent) => void>();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { addEventListener: (name: string, handler: (event: InputEvent) => void) => handlers.set(name, handler) },
  });
  const emitMouse = (movementX: number, movementY: number) =>
    mouseHandlers.get("mousemove")?.({ code: "", movementX, movementY, preventDefault() {} });
  const mouseTarget = {
    addEventListener: (name: string, handler: (event: InputEvent) => void) => mouseHandlers.set(name, handler),
  } as unknown as HTMLElement;
  const reset = () => handlers.get("blur")?.({ code: "", movementX: 0, movementY: 0, preventDefault() {} });
  try {
    const stick = new KeyboardStick(mouseTarget);
    handlers.get("keydown")?.({ code: "KeyM", movementX: 0, movementY: 0, preventDefault() {} });
    let controls60Hz = stick.sample(0);
    for (let i = 0; i < 60; i++) {
      emitMouse(2.5, -1.25);
      controls60Hz = stick.sample(1 / 60);
    }
    reset();
    let controls30Hz = stick.sample(0);
    for (let i = 0; i < 30; i++) {
      emitMouse(5, -2.5);
      controls30Hz = stick.sample(1 / 30);
    }
    expect(controls30Hz.pitch).toBeCloseTo(controls60Hz.pitch);
    expect(controls30Hz.roll).toBeCloseTo(controls60Hz.roll);
    expect(controls30Hz.yaw).toBe(0);
    const released = stick.sample(1 / 60);
    expect(released.pitch).toBeGreaterThan(controls60Hz.pitch);
    expect(released.roll).toBeLessThan(controls60Hz.roll);
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("M toggles mouse controls and left clicks do not change their state", () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  type InputEvent = {
    code: string;
    movementX: number;
    movementY: number;
    repeat?: boolean;
    preventDefault(): void;
  };
  const windowHandlers = new Map<string, (event: InputEvent) => void>();
  const canvasHandlers = new Map<string, (event: InputEvent) => void>();
  const changes: boolean[] = [];
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { addEventListener: (name: string, handler: (event: InputEvent) => void) => windowHandlers.set(name, handler) },
  });
  const canvas = {
    addEventListener: (name: string, handler: (event: InputEvent) => void) => canvasHandlers.set(name, handler),
  } as unknown as HTMLElement;
  const key = (code: string, repeat = false) =>
    windowHandlers.get("keydown")?.({ code, movementX: 0, movementY: 0, repeat, preventDefault() {} });
  try {
    const stick = new KeyboardStick(canvas, (enabled) => changes.push(enabled));
    canvasHandlers.get("mousemove")?.({
      code: "", movementX: 300, movementY: -300, preventDefault() {},
    });
    expect(stick.sample(1).mouseControlEnabled).toBe(false);
    key("KeyM");
    expect(stick.sample(1).mouseControlEnabled).toBe(true);
    expect(changes).toEqual([true]);
    canvasHandlers.get("mousemove")?.({
      code: "", movementX: 25, movementY: -25, preventDefault() {},
    });
    const enabled = stick.sample(1 / 60);
    expect(enabled.pitch).toBeLessThan(0);
    expect(enabled.roll).toBeGreaterThan(0);
    key("KeyM", true);
    expect(stick.sample(1 / 60).mouseControlEnabled).toBe(true);
    key("KeyM");
    expect(stick.sample(1 / 60).mouseControlEnabled).toBe(false);
    expect(changes).toEqual([true, false]);
    canvasHandlers.get("mousemove")?.({
      code: "", movementX: -25, movementY: 25, preventDefault() {},
    });
    const disabled = stick.sample(1 / 60);
    expect(disabled.pitch).toBeGreaterThan(enabled.pitch);
    expect(disabled.roll).toBeLessThan(enabled.roll);
    expect(disabled.mouseControlEnabled).toBe(false);
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("mouse pointer lock follows the setting and Escape disables mouse control", () => {
  const document = new EventTarget() as Document;
  let requests = 0;
  let exits = 0;
  const target = {
    ownerDocument: document,
    requestPointerLock() { requests++; },
  } as unknown as HTMLElement;
  Object.defineProperty(document, "pointerLockElement", { configurable: true, writable: true, value: null });
  document.exitPointerLock = () => { exits++; };
  let enabled = false;
  const setLock = createMousePointerLock(target, () => { enabled = false; }, (error) => { throw error; });

  enabled = true;
  setLock(true);
  expect(requests).toBe(1);
  Object.defineProperty(document, "pointerLockElement", { value: target });
  document.dispatchEvent(new Event("pointerlockchange"));
  Object.defineProperty(document, "pointerLockElement", { value: null });
  document.dispatchEvent(new Event("pointerlockchange"));
  expect(enabled).toBe(false);

  setLock(true);
  Object.defineProperty(document, "pointerLockElement", { value: target });
  document.dispatchEvent(new Event("pointerlockchange"));
  setLock(false);
  expect(exits).toBe(1);
  Object.defineProperty(document, "pointerLockElement", { value: null });
  document.dispatchEvent(new Event("pointerlockchange"));
});

test("mouse pointer lock releases a late grant after the setting is disabled", () => {
  const document = new EventTarget() as Document;
  let exits = 0;
  const target = { ownerDocument: document, requestPointerLock() {} } as unknown as HTMLElement;
  Object.defineProperty(document, "pointerLockElement", { configurable: true, writable: true, value: null });
  document.exitPointerLock = () => { exits++; };
  const setLock = createMousePointerLock(target, () => { throw new Error("Unexpected lock loss"); }, (error) => { throw error; });
  setLock(true);
  setLock(false);
  Object.defineProperty(document, "pointerLockElement", { value: target });
  document.dispatchEvent(new Event("pointerlockchange"));
  expect(exits).toBe(1);
});

test("mouse pointer lock failures disable mouse control and report the error", async () => {
  const document = new EventTarget() as Document;
  const failure = new Error("Lock rejected");
  const target = {
    ownerDocument: document,
    requestPointerLock: () => Promise.reject(failure),
  } as unknown as HTMLElement;
  Object.defineProperty(document, "pointerLockElement", { value: null });
  let losses = 0;
  const errors: unknown[] = [];
  const setLock = createMousePointerLock(target, () => { losses++; }, (error) => errors.push(error));
  setLock(true);
  await Promise.resolve();
  document.dispatchEvent(new Event("pointerlockerror"));
  expect(losses).toBe(1);
  expect(errors).toEqual([failure]);
});

test("legacy pointer lock errors are reported and allow a retry", () => {
  const document = new EventTarget() as Document;
  let requests = 0;
  let losses = 0;
  const errors: unknown[] = [];
  const target = {
    ownerDocument: document,
    requestPointerLock() { requests++; },
  } as unknown as HTMLElement;
  Object.defineProperty(document, "pointerLockElement", { value: null });
  const setLock = createMousePointerLock(target, () => { losses++; }, (error) => errors.push(error));
  setLock(true);
  document.dispatchEvent(new Event("pointerlockerror"));
  expect(losses).toBe(1);
  expect(errors[0]).toBeInstanceOf(Error);
  setLock(true);
  expect(requests).toBe(2);
});

test("touch controls combine thumbstick axes and direct throttle input", () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  const windowHandlers = new Map<string, (event: { code: string; preventDefault(): void }) => void>();
  type PointerInput = {
    pointerId: number;
    clientX: number;
    clientY: number;
    preventDefault(): void;
  };
  const stickHandlers = new Map<string, (event: PointerInput) => void>();
  const throttleHandlers = new Map<string, () => void>();
  const handle = { style: { transform: "" } };
  const touchStick = {
    addEventListener: (name: string, handler: (event: PointerInput) => void) => stickHandlers.set(name, handler),
    setPointerCapture() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 120, height: 120 }),
    querySelector: () => handle,
  } as unknown as HTMLElement;
  const throttle = {
    value: "73",
    addEventListener: (name: string, handler: () => void) => throttleHandlers.set(name, handler),
  } as unknown as HTMLInputElement;
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      addEventListener: (name: string, handler: (event: { code: string; preventDefault(): void }) => void) =>
        windowHandlers.set(name, handler),
    },
  });
  try {
    const stick = new KeyboardStick(window, undefined, {
      stick: touchStick,
      throttle,
    });
    const pointer = (pointerId: number, clientX: number, clientY: number): PointerInput => ({
      pointerId,
      clientX,
      clientY,
      preventDefault() {},
    });
    stickHandlers.get("pointerdown")?.(pointer(1, 120, 30));
    throttleHandlers.get("input")?.();

    const frame = stick.sample(1);
    expect(frame.pitch).toBeLessThan(0);
    expect(frame.roll).toBeGreaterThan(0);
    expect(frame.buttons).toBe(0);
    expect(frame.throttle).toBeCloseTo(0.73);
    throttle.value = "-45";
    throttleHandlers.get("input")?.();
    expect(stick.sample(1).throttle).toBeCloseTo(-0.45);

    stickHandlers.get("pointerup")?.(pointer(1, 120, 30));
    expect(stick.sample(1).buttons).toBe(0);
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("normalized flight controls clamp axes and replace invalid device values with neutral input", () => {
  expect(normalizeFlightControls({ pitch: -4, roll: 0.4, yaw: 8 })).toEqual({
    pitch: -1, roll: 0.4, yaw: 1,
  });
  expect(normalizeFlightControls({ pitch: Number.NaN, roll: Number.POSITIVE_INFINITY, yaw: -0.5 })).toEqual({
    pitch: 0, roll: 0, yaw: -0.5,
  });
});
