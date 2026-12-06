import { getAircraftConfig } from "../src/aircraftConfig";
import { expect, test } from "bun:test";
import {
  getCombatLoadout, parseAircraftPreset, parseBoundedNumber, parseLoadoutMode,
  parseMapPreset, parseStartMode,
} from "../src/flightSettings";
import type { AircraftConfig } from "../src/aircraftConfig";

test("selection parsers reject unknown values instead of choosing a default", () => {
  expect(parseAircraftPreset("f22")).toBe("f22");
  expect(parseMapPreset("carrier")).toBe("carrier");
  expect(parseStartMode("fl100")).toBe("fl100");
  expect(parseLoadoutMode("beast")).toBe("beast");
  expect(() => parseAircraftPreset("unknown")).toThrow();
  expect(() => parseMapPreset("unknown")).toThrow();
  expect(() => parseStartMode("unknown")).toThrow();
  expect(() => parseLoadoutMode("unknown")).toThrow();
});

test("numeric boundary parsing rejects empty, non-finite and out-of-range values", () => {
  expect(parseBoundedNumber(" 0.5 ", "value", 0, 1)).toBe(0.5);
  for (const raw of ["", " ", "NaN", "Infinity", "-1", "1.1"]) {
    expect(() => parseBoundedNumber(raw, "value", 0, 1)).toThrow();
  }
});

test("loadout calculation depends on the parsed mode rather than the DOM", async () => {
  const config: AircraftConfig = {
    ...getAircraftConfig("f35c", new URL("http://localhost/")),
    modelUrl: "model.glb",
  };
  const stealth = getCombatLoadout(config, "stealth");
  const beast = getCombatLoadout(config, "beast");
  expect(stealth.externalMissileCount).toBe(0);
  expect(beast.missileCount - stealth.missileCount).toBe(4);
  expect(beast.sidewinderCount - stealth.sidewinderCount).toBe(2);
  const antiShip = getCombatLoadout(config, "anti-ship");
  expect(antiShip.missileCount).toBe(6);
  expect(antiShip.sidewinderCount).toBe(2);
  expect(antiShip.externalMissileCount).toBe(0);
  expect(antiShip.externalSidewinderCount).toBe(2);
  expect(antiShip.lrasmCount).toBe(2);
  expect(() => getCombatLoadout(getAircraftConfig("f22", new URL("http://localhost/")), "anti-ship")).toThrow();
});
