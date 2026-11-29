import { expect, test } from "bun:test";
import { FighterHud } from "../src/hud";

test("stall warning blinks red only while stalled", () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { innerWidth: 800, innerHeight: 600, devicePixelRatio: 1, addEventListener() {} },
  });
  const labels: { text: string; color: string }[] = [];
  const ctx = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 0,
    font: "",
    textAlign: "start",
    setTransform() {},
    clearRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    strokeRect() {},
    fillText(text: string) { labels.push({ text, color: this.fillStyle }); },
  };
  try {
    const canvas = { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement;
    const hud = new FighterHud(canvas);
    const snapshot = new Float64Array(18);
    hud.draw(snapshot, true, 0);
    expect(labels.filter((label) => label.text === "STALL")).toEqual([{ text: "STALL", color: "#ff3030" }]);
    labels.length = 0;
    hud.draw(snapshot, true, 500);
    expect(labels.some((label) => label.text === "STALL")).toBe(false);
    labels.length = 0;
    hud.draw(snapshot, false, 1000);
    expect(labels.some((label) => label.text === "STALL")).toBe(false);
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
