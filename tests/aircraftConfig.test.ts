import { expect, test } from "bun:test";
import { AIRCRAFT_PRESET_IDS, getAircraftConfig, getAircraftConfigs } from "../src/aircraftConfig";

test("aircraft and weapon assets resolve under the deployment base", () => {
  const configs = getAircraftConfigs(new URL("https://example.test/flight-sim/"));
  expect(configs.f35c.modelUrl).toBe(
    "https://example.test/flight-sim/models/F35A%20Lightning%20II%20CAS/f-35a_lightning_ii_cas_2__usaf_warno_mod.glb"
  );
  expect(configs.f22.missiles?.modelUrl).toBe(
    "https://example.test/flight-sim/models/Missile_AIM_120_AMRAAM/aim-120_amraam_missile.glb"
  );
  expect(configs.f22.sidewinders?.modelUrl).toBe(
    "https://example.test/flight-sim/sidewinder/aim-9b_sidewinder.glb"
  );
});

test("all typed specifications reference existing assets and produce independent configurations", async () => {
  const base = new URL("../public/", import.meta.url);
  for (const id of AIRCRAFT_PRESET_IDS) {
    const config = getAircraftConfig(id, base);
    expect(await Bun.file(new URL(config.modelUrl)).exists()).toBe(true);
    if (config.missiles) expect(await Bun.file(new URL(config.missiles.modelUrl)).exists()).toBe(true);
    if (config.sidewinders) expect(await Bun.file(new URL(config.sidewinders.modelUrl)).exists()).toBe(true);
    config.physics.fuelFlowKgPerHour.idle = -1;
    config.gameplay.launchSites.length = 0;
    const fresh = getAircraftConfig(id, base);
    expect(fresh.physics.fuelFlowKgPerHour.idle).toBeGreaterThanOrEqual(0);
    expect(fresh.gameplay.launchSites.length).toBeGreaterThan(0);
  }
});
