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

test("carrier victory requires an arrested landing after the enemy sinks", () => {
  const aircraft = getAircraftConfig("f35c", new URL("http://localhost/"));
  const sim = new FlightSim(aircraft.physics, "ground");
  const combat = new CombatSystem(() => 0.5);
  combat.reset(sim.snapshot, true);
  combat.setCarrierBattle(true, { x: 0, y: 20, z: 0 });
  const pose = { x: 0, z: 0, heading: 0, velocityX: 0, velocityZ: -15, angularVelocity: 0 };
  const previousPose = { ...pose };
  const world: FlightWorld = {
    groundHeight: (x, z) => Math.abs(x) <= 50 && Math.abs(z - pose.z) <= 150 ? 20 : 0,
    hitsBuilding: () => false,
    isWater: (x, z) => Math.abs(x) > 50 || Math.abs(z - pose.z) > 150,
    getStartPosition: (out) => { out.x = 0; out.z = pose.z; out.groundHeight = 20; return out; },
    isOnCarrierDeck: (x, z) => Math.abs(x) <= 50 && Math.abs(z - pose.z) <= 150,
    isOnCarrierLandingArea: (x, z) => Math.abs(x) <= 50 && z - pose.z >= 0 && z - pose.z <= 150,
    advanceCarrier: (dt) => {
      Object.assign(previousPose, pose);
      pose.z += pose.velocityZ * dt;
      return { previous: previousPose, current: pose };
    },
    getCarrierPosition: () => ({ x: 0, y: 20, z: pose.z }),
  };
  const session = new FlightSession(sim, combat, new CrashDetector(), new ResupplyPassDetector(), world);
  const controls = { pitch: 0, roll: 0, yaw: 0 };
  const placeForLanding = (z: number, vz: number, descent = -3) => {
    sim["s0"].fill(0);
    sim["s0"][1] = 22.01;
    sim["s0"][2] = pose.z + z;
    sim["s0"][4] = descent;
    sim["s0"][5] = vz;
    sim["s0"][6] = 1;
    sim["writeSnapshot"]();
    session.reset();
  };
  const step = () => session.step(1 / 120, controls, 0, 0, 0, aircraft);

  // Landing before the kill cannot be credited later.
  placeForLanding(100, -75);
  step();
  expect(combat.getFrame(sim.snapshot).missionComplete).toBe(false);
  combat["carrierBattle"]!.enemy.health = 0;
  for (let i = 0; i < 30; i++) step();
  expect(combat.getFrame(sim.snapshot).missionComplete).toBe(false);

  // Forward-deck, wrong-way, and out-of-range-speed touchdowns miss the wire.
  for (const [z, vz, reason] of [
    [-50, -75, "TOUCHDOWN OUTSIDE AFT LANDING AREA"],
    [80, 45, "TRACK"],
    [80, -35, "RELATIVE SPEED"],
    [80, -110, "RELATIVE SPEED"],
  ] as const) {
    placeForLanding(z, vz);
    step();
    expect(session.crashed).toBe(false);
    expect(session.carrierLandingStatus).toBe("missed");
    expect(session.carrierLandingFailure).toContain(reason);
    expect(combat.getFrame(sim.snapshot).missionComplete).toBe(false);
  }
  placeForLanding(100, -75, -10);
  step();
  expect(session.crashed).toBe(true);
  expect(session.carrierLandingFailure).toContain("DESCENT");
  expect(combat.getFrame(sim.snapshot).missionComplete).toBe(false);

  placeForLanding(151, -75, -1);
  sim["s0"][1] = 19;
  sim["writeSnapshot"]();
  session.reset();
  for (let i = 0; i < 10 && !session.crashed; i++) step();
  expect(session.crashed).toBe(true);
  expect(session.carrierLandingFailure).toBe("STRUCK CARRIER BELOW DECK");
  expect(combat.getFrame(sim.snapshot).missionComplete).toBe(false);

  placeForLanding(100, -75);
  step();
  expect(session.crashed).toBe(false);
  expect(session.carrierLandingStatus).toBe("arresting");
  expect(session.carrierTouchdown?.descent).toBeGreaterThan(0);
  expect(combat.getFrame(sim.snapshot).missionComplete).toBe(false);
  for (let i = 0; i < 600 && !combat.getFrame(sim.snapshot).missionComplete; i++) step();
  expect(session.crashed).toBe(false);
  expect(combat.getFrame(sim.snapshot).missionComplete).toBe(true);
  expect(sim.snapshot[5]).toBeCloseTo(pose.velocityZ, 1);
  expect(world.isOnCarrierDeck(sim.snapshot[0], sim.snapshot[2])).toBe(true);

  combat.setCarrierBattle(true, { x: 0, y: 20, z: pose.z }, true);
  placeForLanding(100, -75);
  step();
  expect(session.carrierLandingStatus).toBe("arresting");
  for (let i = 0; i < 600 && !combat.getFrame(sim.snapshot).missionComplete; i++) step();
  expect(session.crashed).toBe(false);
  expect(combat.getFrame(sim.snapshot).missionComplete).toBe(true);

  combat.setCarrierBattle(true, { x: 0, y: 20, z: pose.z });
  expect(combat.getFrame(sim.snapshot).missionComplete).toBe(false);
});
