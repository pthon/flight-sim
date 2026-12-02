import { expect, test } from "bun:test";
import { setFlightUnloadGuard } from "../src/flightUnloadGuard";

test("the unload warning is installed during flight and removed after a crash", () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  const listeners = new Set<(event: BeforeUnloadEvent) => void>();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      addEventListener: (_name: string, listener: (event: BeforeUnloadEvent) => void) => listeners.add(listener),
      removeEventListener: (_name: string, listener: (event: BeforeUnloadEvent) => void) => listeners.delete(listener),
    },
  });
  try {
    setFlightUnloadGuard(true);
    setFlightUnloadGuard(true);
    expect(listeners.size).toBe(1);
    let prevented = false;
    const event = {
      returnValue: "unchanged",
      preventDefault() { prevented = true; },
    } as BeforeUnloadEvent;
    for (const listener of listeners) listener(event);
    expect(prevented).toBe(true);
    expect(event.returnValue).toBe("");
    setFlightUnloadGuard(false);
    expect(listeners.size).toBe(0);
    setFlightUnloadGuard(true);
    expect(listeners.size).toBe(1);
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
