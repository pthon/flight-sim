import type { AircraftConfig } from "./aircraftConfig";
import { CombatSystem } from "./combat";
import { CrashDetector, type CollisionWorld } from "./crash";
import type { NormalizedFlightControls } from "./flightControls";
import type { CarrierMotion, MapStartPosition } from "./world";
import { ResupplyPassDetector } from "./resupply";
import { FlightSim } from "./sim";

export interface FlightWorld extends CollisionWorld {
  getStartPosition(out: MapStartPosition): MapStartPosition;
  isOnCarrierDeck(x: number, z: number): boolean;
  advanceCarrier(dt: number): CarrierMotion | undefined;
  getCarrierPosition?(): { x: number; y: number; z: number } | undefined;
}

export class FlightSession {
  readonly previous: Float64Array;
  previousThrottle = 0;
  resupplied = false;
  crashed = false;
  private readonly groundHeightAt: (x: number, z: number) => number;
  private readonly startPosition: MapStartPosition = { x: 0, z: 0, groundHeight: 0 };

  constructor(
    readonly sim: FlightSim,
    readonly combat: CombatSystem,
    readonly crashDetector: CrashDetector,
    readonly resupplyDetector: ResupplyPassDetector,
    private readonly world: FlightWorld
  ) {
    this.previous = new Float64Array(sim.snapshot.length);
    this.groundHeightAt = (x, z) => world.groundHeight(x, z);
    this.reset();
  }

  reset(): void {
    this.previous.set(this.sim.snapshot);
    this.crashDetector.reset(this.sim.snapshot);
    this.resupplyDetector.reset();
    this.crashed = false;
    this.resupplied = false;
  }

  step(
    dt: number, controls: NormalizedFlightControls, flightButtons: number,
    combatButtons: number, throttle: number | undefined, aircraft: AircraftConfig
  ): void {
    const sim = this.sim;
    const combat = this.combat;
    const world = this.world;
    this.resupplied = false;
    this.previous.set(sim.snapshot);
    const groundHeight = world.groundHeight(this.previous[0], this.previous[2]);
    const onCarrier = world.isOnCarrierDeck(this.previous[0], this.previous[2]) &&
      this.previous[1] <= groundHeight + 2.05;
    const carrierMotion = world.advanceCarrier(dt);
    const carrierPosition = world.getCarrierPosition?.();
    if (carrierPosition) combat.updateFriendlyCarrier(carrierPosition);
    this.previousThrottle = sim.snapshot[14];
    sim.step(dt, flightButtons, controls, groundHeight, throttle, onCarrier ? carrierMotion : undefined);
    combat.step(dt, sim.snapshot, combatButtons, this.groundHeightAt, sim.remainingFuelKg / sim.fuelCapacityKg);
    sim.setPayloadMassKg(combat.getPayloadMassKg(aircraft));
    sim.setPayloadDragAreaM2(combat.getPayloadDragAreaM2());
    if (this.resupplyDetector.check(
      sim.snapshot, world.getStartPosition(this.startPosition), this.groundHeightAt, sim.currentStallSpeedMps
    )) {
      sim.refuel();
      combat.resupply();
      this.resupplied = true;
      sim.setPayloadMassKg(combat.getPayloadMassKg(aircraft));
      sim.setPayloadDragAreaM2(combat.getPayloadDragAreaM2());
    }
    const contact = this.crashDetector.check(
      this.previous, sim.snapshot, world, aircraft.targetMaxDimensionMeters * 0.35,
      sim.verticalSpeedBeforeContact
    );
    if (contact === "landed") {
      sim.settleOnGround(world.groundHeight(sim.snapshot[0], sim.snapshot[2]));
    } else if (contact === "crash" || combat.isPlayerDestroyed) {
      this.crashed = true;
    }
  }
}
