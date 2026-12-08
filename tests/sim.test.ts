import { getAircraftConfig } from "../src/aircraftConfig";
import { expect, test } from "bun:test";
import {
  BTN_THROTTLE_UP,
  CARRIER_CATAPULT_THROTTLE,
  FlightSim,
  THROTTLE_MIL_DETENT,
} from "../src/sim";
import { SIMULATION_FEATURES } from "../src/features";
import { getExternalStoresDragAreaM2, getStoresMassKg } from "../src/combat";
import { getCombatLoadout } from "../src/flightSettings";

async function simulateLoop(afterburner: boolean, durationSeconds: number) {
  const config = getAircraftConfig("f22", new URL("http://localhost/"));
  const sim = new FlightSim(config.physics, "fl100");
  let previousAngle = 0;
  let pitchTravel = 0;
  let maxAoA = 0;

  for (let i = 0; i < durationSeconds * 120; i++) {
    const buttons = afterburner && i < 240 ? BTN_THROTTLE_UP : 0;
    sim.step(1 / 120, buttons, { pitch: 1, roll: 0, yaw: 0 });

    const snapshot = sim.snapshot;
    const angle = (2 * Math.atan2(snapshot[7], snapshot[6]) * 180) / Math.PI;
    const delta = angle - previousAngle;
    pitchTravel += ((delta + 180) % 360 + 360) % 360 - 180;
    previousAngle = angle;
    maxAoA = Math.max(maxAoA, Math.abs(snapshot[12]));
  }

  return { pitchTravel, maxAoA };
}

test("F-22 can complete a loop at full dry thrust", async () => {
  const result = await simulateLoop(false, 65);

  expect(Math.abs(result.pitchTravel)).toBeGreaterThanOrEqual(360);
  expect(result.maxAoA).toBeLessThan(35);
});

test("F-22 can complete a loop with afterburner", async () => {
  const result = await simulateLoop(true, 48);

  expect(Math.abs(result.pitchTravel)).toBeGreaterThanOrEqual(360);
  expect(result.maxAoA).toBeLessThanOrEqual(35);
});

test("start modes initialize altitude, speed, and throttle", async () => {
  const config = getAircraftConfig("f22", new URL("http://localhost/"));
  const { physics } = config;

  const fl350 = new FlightSim(physics, "fl350").snapshot;
  expect(fl350[1]).toBeCloseTo(30_000 * 0.3048);
  expect(fl350[11]).toBeCloseTo(physics.maxMach * 0.95);
  expect(fl350[14]).toBe(1);

  const fl100 = new FlightSim(physics, "fl100").snapshot;
  expect(fl100[1]).toBeCloseTo(10_000 * 0.3048);
  expect(fl100[11]).toBeCloseTo(physics.maxMach * 0.5);
  expect(fl100[14]).toBe(0.8);

  const ground = new FlightSim(physics, "ground").snapshot;
  expect(ground[1]).toBe(2);
  expect(ground[10]).toBe(0);
  expect(ground[14]).toBe(0);
  expect(ground[15]).toBe(0);
  expect(ground[16]).toBe(physics.maxMach);
});

test("setAircraft applies the selected start mode on reset", async () => {
  const config = getAircraftConfig("f22", new URL("http://localhost/"));
  const sim = new FlightSim(config.physics, "fl350");

  sim.setAircraft(config.physics, "ground");

  expect(sim.snapshot[1]).toBe(2);
  expect(sim.snapshot[10]).toBe(0);
  expect(sim.snapshot[14]).toBe(0);
});

test("ground start uses the selected map position and deck height", async () => {
  const config = getAircraftConfig("f22", new URL("http://localhost/"));
  const sim = new FlightSim(config.physics);

  sim.setAircraft(config.physics, "ground", { x: 12, z: 85, groundHeight: 27 });

  expect(sim.snapshot[0]).toBe(12);
  expect(sim.snapshot[1]).toBe(29);
  expect(sim.snapshot[2]).toBe(85);
  expect(sim.snapshot[10]).toBe(0);
});

test("carrier approach starts behind and aligned with the moving deck", () => {
  const config = getAircraftConfig("f35c", new URL("http://localhost/"));
  const sim = new FlightSim(config.physics);
  sim.setAircraft(config.physics, "ground", undefined, getStoresMassKg(config, getCombatLoadout(config, "stealth")));
  const pose = { x: 100, z: 200, heading: -Math.PI / 2,
    velocityX: 15, velocityZ: 0, angularVelocity: -0.003 };
  sim.startCarrierApproach(pose, { x: 100, y: 20, z: 200 });
  expect(sim.snapshot[0]).toBeCloseTo(-1900);
  expect(sim.snapshot[1]).toBe(170);
  expect(sim.snapshot[2]).toBeCloseTo(200);
  expect(sim.snapshot[3]).toBeCloseTo(85);
  expect(sim.snapshot[4]).toBe(-3);
  expect(sim.snapshot[5]).toBeCloseTo(0);
  expect(sim.isCarrierCatapultReady).toBe(false);
  for (let i = 0; i < 8 * 120; i++) sim.step(1 / 120, 0, { pitch: 0, roll: 0, yaw: 0 });
  expect(sim.snapshot[1]).toBeGreaterThan(100);
  expect(sim.stalled).toBe(false);
});

test("recovery approach preserves the restored fuel amount", () => {
  const config = getAircraftConfig("f35c", new URL("http://localhost/"));
  const sim = new FlightSim(config.physics);
  sim.setRemainingFuelKg(500);
  sim.startCarrierApproach(
    { x: 0, z: 0, heading: 0, velocityX: 0, velocityZ: -15, angularVelocity: 0 },
    { x: 0, y: 20, z: 0 }
  );
  expect(sim.remainingFuelKg).toBe(500);
  expect(() => sim.setRemainingFuelKg(-1)).toThrow(RangeError);
  expect(() => sim.setRemainingFuelKg(sim.fuelCapacityKg + 1)).toThrow(RangeError);
});

test("carrier catapult holds the aircraft until throttle exceeds 90 percent", async () => {
  const config = getAircraftConfig("f22", new URL("http://localhost/"));
  const sim = new FlightSim(config.physics, "ground");
  const start = { x: 5, z: 20, groundHeight: 12, headingRad: 0 };
  sim.setAircraft(config.physics, "ground", start);
  sim.configureCarrierCatapult(true);

  for (let i = 0; i < 120; i++) {
    sim.step(1 / 120, 0, { pitch: 0, roll: 0, yaw: 0 }, start.groundHeight, CARRIER_CATAPULT_THROTTLE);
  }
  expect(sim.isCarrierCatapultReady).toBe(true);
  expect(sim.snapshot[0]).toBe(start.x);
  expect(sim.snapshot[1]).toBe(start.groundHeight + 2);
  expect(sim.snapshot[2]).toBe(start.z);
  expect(sim.snapshot[10]).toBe(0);

  sim.step(
    1 / 120,
    0,
    { pitch: 0, roll: 0, yaw: 0 },
    start.groundHeight,
    CARRIER_CATAPULT_THROTTLE + 0.01
  );
  const launchPitchRad = 2 * Math.atan2(sim.snapshot[7], sim.snapshot[6]);
  expect(launchPitchRad).toBeCloseTo(
    (SIMULATION_FEATURES.carrierCatapultPitchDegrees * Math.PI) / 180,
    2
  );

  for (let i = 1; i < 120; i++) {
    sim.step(
      1 / 120,
      0,
      { pitch: 0, roll: 0, yaw: 0 },
      start.groundHeight,
      CARRIER_CATAPULT_THROTTLE + 0.01
    );
  }
  expect(sim.isCarrierCatapultReady).toBe(false);
  expect(sim.snapshot[10]).toBeGreaterThan(30);
  expect(sim.snapshot[0]).toBeCloseTo(start.x);
  expect(sim.snapshot[2]).toBeLessThan(start.z);
});

test("direct throttle input overrides incremental keyboard throttle", async () => {
  const config = getAircraftConfig("f22", new URL("http://localhost/"));
  const sim = new FlightSim(config.physics);

  sim.step(1 / 120, BTN_THROTTLE_UP, { pitch: 0, roll: 0, yaw: 0 }, 0, 0.63);

  expect(sim.snapshot[14]).toBe(0.63);
});

test("negative throttle deploys airbrakes without producing reverse thrust", async () => {
  const config = getAircraftConfig("f22", new URL("http://localhost/"));
  const sim = new FlightSim(config.physics);
  const derivative = new Float64Array(13);

  sim.step(1 / 120, 0, { pitch: 0, roll: 0, yaw: 0 }, 0, -1.5);
  expect(sim.snapshot[14]).toBe(-1);
  sim["throttleEff"] = -1;
  sim["evalDeriv"](sim["s0"], 0, 0, 0, derivative);
  expect(derivative[5]).toBeCloseTo(0);

  const idle = new FlightSim(config.physics, "fl100");
  const braking = new FlightSim(config.physics, "fl100");
  const idleDerivative = new Float64Array(13);
  const brakingDerivative = new Float64Array(13);
  idle["throttleEff"] = 0;
  braking["airbrakeEff"] = 1;
  idle["evalDeriv"](idle["s0"], 0, 0, 0, idleDerivative);
  braking["evalDeriv"](braking["s0"], 0, 0, 0, brakingDerivative);
  expect(brakingDerivative[5]).toBeGreaterThan(idleDerivative[5]);
});

test("afterburner thrust stages above military power and greatly increases fuel flow", async () => {
  const config = getAircraftConfig("f22", new URL("http://localhost/"));
  const sim = new FlightSim(config.physics, "fl100");
  const derivative = new Float64Array(13);
  const forwardAcceleration = (throttle: number) => {
    sim["throttleEff"] = throttle;
    sim["evalDeriv"](sim["s0"], 0, 0, 0, derivative);
    return derivative[5];
  };
  const military = forwardAcceleration(THROTTLE_MIL_DETENT);
  const staged = forwardAcceleration(0.9);
  const full = forwardAcceleration(1);
  expect(staged).toBeLessThan(military);
  expect(full).toBeLessThan(staged);

  const afterburnerSim = new FlightSim(config.physics, "fl100");
  const drySim = new FlightSim(config.physics, "fl100");
  const initialFuel = afterburnerSim.remainingFuelKg;
  for (let i = 0; i < 240; i++) {
    afterburnerSim.step(1 / 120, 0, { pitch: 0, roll: 0, yaw: 0 }, 0, 1);
    drySim.step(1 / 120, 0, { pitch: 0, roll: 0, yaw: 0 }, 0, THROTTLE_MIL_DETENT);
  }
  const afterburnerFuelUsed = initialFuel - afterburnerSim.remainingFuelKg;
  const dryFuelUsed = config.physics.fuelFlowKgPerHour.military * 2 / 3600;
  expect(afterburnerFuelUsed).toBeGreaterThan(dryFuelUsed * 3);
});

test("lift peaks continuously at the configured stall angle and post-stall drag rises", async () => {
  const config = getAircraftConfig("b52", new URL("http://localhost/"));
  const sim = new FlightSim({ ...config.physics, stallAoADeg: 15, clMax: 1.5 }, "fl100");
  const coefficients = (degrees: number) => sim["aeroCoefficients"](degrees * Math.PI / 180, 0.3);
  const peak = coefficients(15);
  const beyond = coefficients(25);

  expect(peak.cl).toBeCloseTo(1.5);
  expect(coefficients(15.001).cl).toBeCloseTo(peak.cl, 3);
  expect(beyond.cl).toBeLessThan(peak.cl);
  expect(beyond.cd).toBeGreaterThan(peak.cd);
  expect(coefficients(-25).cl).toBeCloseTo(-beyond.cl);
  expect(coefficients(-25).cd).toBeCloseTo(beyond.cd);
});

test("stall status, lift-based G, and recovery follow the actual angle of attack", async () => {
  const config = getAircraftConfig("b52", new URL("http://localhost/"));
  const sim = new FlightSim({ ...config.physics, stallAoADeg: 15, clMax: 1.5 }, "fl100");
  const state = sim["s0"];
  const setAngle = (degrees: number) => {
    const alpha = degrees * Math.PI / 180;
    state[4] = -100 * Math.sin(alpha);
    state[5] = -100 * Math.cos(alpha);
    sim.step(0.000001, 0, { pitch: 0, roll: 0, yaw: 0 });
  };

  setAngle(15);
  const peakG = sim.snapshot[13];
  setAngle(30);
  expect(sim.stalled).toBe(true);
  expect(sim.snapshot[13]).toBeLessThan(peakG);
  setAngle(-30);
  expect(sim.stalled).toBe(true);
  expect(sim.snapshot[13]).toBeLessThan(0);
  setAngle(5);
  expect(sim.stalled).toBe(false);
  sim.setAircraft(config.physics, "ground");
  expect(sim.stalled).toBe(false);
  sim.step(1 / 120, 0, { pitch: 0, roll: 0, yaw: 0 });
  expect(sim.snapshot[11]).toBe(0);
  expect(sim.snapshot[13]).toBeCloseTo(1);
});

test("airborne spawn uses 1.25 times the physical stall speed when necessary", async () => {
  const config = getAircraftConfig("b52", new URL("http://localhost/"));
  const physics = { ...config.physics, maxMach: 0.01, clMax: 1.5 };
  const sim = new FlightSim(physics, "fl100");
  const altitude = 10_000 * 0.3048;
  const temperature = 288.15 - 0.0065 * altitude;
  const rho = 101_325 * Math.pow(temperature / 288.15, 5.25588) / (287.05287 * temperature);
  const stallSpeed = Math.sqrt(
    2 * (physics.emptyMassKg + physics.fuelCapacityKg) * 9.80665 /
      (rho * physics.wingAreaM2 * physics.clMax)
  );
  expect(sim.snapshot[10]).toBeCloseTo(1.25 * stallSpeed);
});

test("fuel burn reduces aircraft mass and empty tanks remove engine thrust", async () => {
  const config = getAircraftConfig("f22", new URL("http://localhost/"));
  const sim = new FlightSim(config.physics);
  const initialFuel = sim.remainingFuelKg;
  const initialMass = sim.currentMassKg;

  for (let i = 0; i < 120; i++) {
    sim.step(1 / 120, 0, { pitch: 0, roll: 0, yaw: 0 }, 0, 1);
  }

  expect(sim.remainingFuelKg).toBeLessThan(initialFuel);
  expect(sim.currentMassKg).toBeCloseTo(initialMass - (initialFuel - sim.remainingFuelKg));

  sim["fuelKg"] = 0;
  const velocityBefore = sim.snapshot[5];
  for (let i = 0; i < 120; i++) {
    sim.step(1 / 120, 0, { pitch: 0, roll: 0, yaw: 0 }, 0, 1);
  }
  expect(sim.snapshot[5]).toBeGreaterThan(velocityBefore);
});

test("unlimited fuel refills, survives aircraft reset, and resumes burning when disabled", async () => {
  const config = getAircraftConfig("f22", new URL("http://localhost/"));
  const sim = new FlightSim(config.physics);
  const advance = () => {
    for (let i = 0; i < 120; i++) {
      sim.step(1 / 120, 0, { pitch: 0, roll: 0, yaw: 0 }, 0, 1);
    }
  };
  advance();
  expect(sim.remainingFuelKg).toBeLessThan(sim.fuelCapacityKg);
  sim.setUnlimitedFuel(true);
  expect(sim.remainingFuelKg).toBe(sim.fuelCapacityKg);
  sim.setAircraft(config.physics, "fl100");
  advance();
  expect(sim.remainingFuelKg).toBe(sim.fuelCapacityKg);
  sim.setUnlimitedFuel(false);
  advance();
  expect(sim.remainingFuelKg).toBeLessThan(sim.fuelCapacityKg);
});

test("payload mass contributes to aircraft weight and decreases when stores are released", async () => {
  const config = getAircraftConfig("f22", new URL("http://localhost/"));
  const sim = new FlightSim(config.physics);
  const baseMass = sim.currentMassKg;

  sim.setPayloadMassKg(config.missiles.massKg * config.missiles.count);
  expect(sim.currentMassKg).toBeCloseTo(baseMass + config.missiles.massKg * config.missiles.count);
  sim.setPayloadMassKg(config.missiles.massKg * (config.missiles.count - 1));
  expect(sim.currentMassKg).toBeCloseTo(
    baseMass + config.missiles.massKg * (config.missiles.count - 1)
  );
});

test("external stores add speed-dependent drag, retaining pylon drag after release", async () => {
  const config = getAircraftConfig("f22", new URL("http://localhost/"));
  const sim = new FlightSim(config.physics, "fl100");
  const state = sim["s0"];
  const derivative = new Float64Array(13);
  sim["throttleEff"] = 0;
  const acceleration = (speed: number, missiles: number, pylons = 4) => {
    state[3] = 0;
    state[4] = 0;
    state[5] = -speed;
    sim.setPayloadDragAreaM2(getExternalStoresDragAreaM2(pylons, missiles));
    sim["evalDeriv"](state, 0, 0, 0, derivative);
    return derivative[5];
  };
  const clean = acceleration(200, 0, 0);
  const emptyPylons = acceleration(200, 0);
  const oneMissile = acceleration(200, 1);
  const full = acceleration(200, 4);
  expect(emptyPylons).toBeGreaterThan(clean);
  expect(oneMissile).toBeGreaterThan(emptyPylons);
  expect(full - emptyPylons).toBeCloseTo(4 * (oneMissile - emptyPylons), 8);
  expect(acceleration(400, 4) - acceleration(400, 0, 0)).toBeCloseTo(4 * (full - clean), 8);
  sim.setAircraft(config.physics, "fl100");
  expect(sim["payloadDragAreaM2"]).toBe(0);
  for (const invalid of [-1, NaN, Infinity]) {
    expect(() => sim.setPayloadDragAreaM2(invalid)).toThrow(RangeError);
  }
  expect(() => getExternalStoresDragAreaM2(2, 3)).toThrow(RangeError);
});

test("post-stall flight produces less upward force and more drag at the same speed", async () => {
  const config = getAircraftConfig("b52", new URL("http://localhost/"));
  const sim = new FlightSim({ ...config.physics, stallAoADeg: 15 }, "fl100");
  sim["throttleEff"] = 0;
  const state = sim["s0"];
  const derivative = new Float64Array(13);
  const forces = (degrees: number) => {
    const alpha = degrees * Math.PI / 180;
    state[4] = -100 * Math.sin(alpha);
    state[5] = -100 * Math.cos(alpha);
    sim["evalDeriv"](state, 0, 0, 0, derivative);
    const dragAcceleration = (derivative[4] + 9.80665) * Math.sin(alpha) +
      derivative[5] * Math.cos(alpha);
    return { up: derivative[4] + 9.80665, dragAcceleration };
  };
  const peak = forces(15);
  const stalled = forces(30);
  expect(stalled.up).toBeLessThan(peak.up);
  expect(stalled.dragAcceleration).toBeGreaterThan(peak.dragAcceleration);
});

test("body rates rotate about the pitch, yaw, and roll axes", async () => {
  const config = getAircraftConfig("f22", new URL("http://localhost/"));
  const sim = new FlightSim(config.physics, "fl100");
  const state = sim["s0"];
  const derivative = new Float64Array(13);
  state[10] = 0.2;
  state[11] = 0.4;
  state[12] = 0.6;
  sim["evalDeriv"](state, 0, 0, 0, derivative);
  expect(derivative[7]).toBeCloseTo(0.1);
  expect(derivative[8]).toBeCloseTo(0.2);
  expect(derivative[9]).toBeCloseTo(-0.3);
});
