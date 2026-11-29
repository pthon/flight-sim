import { expect, test } from "bun:test";
import { FighterHud } from "../src/hud";

test("stall warning blinks red only while stalled", () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  let innerWidth = 800;
  let innerHeight = 600;
  let coarsePointer = false;
  const rectangles: { x: number; y: number; width: number; height: number }[] = [];
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      get innerWidth() { return innerWidth; },
      get innerHeight() { return innerHeight; },
      devicePixelRatio: 1,
      matchMedia: () => ({ matches: coarsePointer }),
      addEventListener() {},
    },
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
    strokeRect(x: number, y: number, width: number, height: number) {
      rectangles.push({ x, y, width, height });
    },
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

    innerWidth = 800;
    innerHeight = 400;
    coarsePointer = true;
    rectangles.length = 0;
    hud.draw(snapshot, false, 1500);
    expect(rectangles[0].y).toBe(83);
    expect(rectangles[1].y).toBe(35);
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
