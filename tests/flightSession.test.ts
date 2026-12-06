import { getAircraftConfig } from "../src/aircraftConfig";
import { expect, test } from "bun:test";
import type { AircraftConfig } from "../src/aircraftConfig";
import { CombatSystem } from "../src/combat";
import { CrashDetector } from "../src/crash";
import { FlightSession, type FlightWorld } from "../src/flightSession";
import { ResupplyPassDetector } from "../src/resupply";
import { FlightSim } from "../src/sim";

test("fixed steps report contact and reset the detector for the next flight", async () => {
  const aircraft: AircraftConfig = {
    ...getAircraftConfig("f22", new URL("http://localhost/")),
    modelUrl: "model.glb",
  };
  const sim = new FlightSim(aircraft.physics, "ground");
  const combat = new CombatSystem(() => 0.5);
  combat.reset(sim.snapshot, false);
  combat.setEnemiesEnabled(false, sim.snapshot);
  let water = true;
  const world: FlightWorld = {
    groundHeight: () => 0,
    hitsBuilding: () => false,
    isWater: () => water,
    getStartPosition: (out) => { out.x = 0; out.z = 0; out.groundHeight = 0; return out; },
    isOnCarrierDeck: () => false,
    advanceCarrier: () => undefined,
  };
  const session = new FlightSession(sim, combat, new CrashDetector(), new ResupplyPassDetector(), world);
  session.step(1 / 120, { pitch: 0, roll: 0, yaw: 0 }, 0, 0, undefined, aircraft);
  expect(session.crashed).toBe(true);
  expect(session.previous[1]).toBe(2);
  water = false;
  session.reset();
  session.step(1 / 120, { pitch: 0, roll: 0, yaw: 0 }, 0, 0, undefined, aircraft);
  expect(session.crashed).toBe(false);
  expect(session.resupplied).toBe(false);
});
