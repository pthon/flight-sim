import type { AircraftConfig } from "./aircraftConfig";
import { CombatSystem } from "./combat";
import { CrashDetector, landingAttitude, type CollisionWorld } from "./crash";
import type { NormalizedFlightControls } from "./flightControls";
import type { CarrierMotion, CarrierPose, MapStartPosition } from "./world";
import { ResupplyPassDetector } from "./resupply";
import { FlightSim } from "./sim";

export interface FlightWorld extends CollisionWorld {
  getStartPosition(out: MapStartPosition): MapStartPosition;
  isOnCarrierDeck(x: number, z: number): boolean;
  isOnCarrierLandingArea?(x: number, z: number): boolean;
  advanceCarrier(dt: number): CarrierMotion | undefined;
  getCarrierPosition?(): { x: number; y: number; z: number } | undefined;
}

function carrierWireFailure(snapshot: Float64Array, pose: CarrierPose): string | undefined {
  const dx = snapshot[0] - pose.x;
  const dz = snapshot[2] - pose.z;
  const vx = snapshot[3] - (pose.velocityX + pose.angularVelocity * dz);
  const vz = snapshot[5] - (pose.velocityZ - pose.angularVelocity * dx);
  const speed = Math.hypot(vx, vz);
  const forwardX = -Math.sin(pose.heading);
  const forwardZ = -Math.cos(pose.heading);
  const forwardSpeed = vx * forwardX + vz * forwardZ;
  const aircraftForwardX = -2 * (snapshot[7] * snapshot[9] + snapshot[6] * snapshot[8]);
  const aircraftForwardZ = -(1 - 2 * (snapshot[7] ** 2 + snapshot[8] ** 2));
  const alignment = aircraftForwardX * forwardX + aircraftForwardZ * forwardZ;
  if (speed < 25 || speed > 90) return `RELATIVE SPEED ${speed.toFixed(2)} M/S (25-90 M/S)`;
  if (forwardSpeed < speed * Math.cos(Math.PI / 6)) {
    const angle = Math.acos(Math.max(-1, Math.min(1, forwardSpeed / speed))) * 180 / Math.PI;
    return `TRACK ${angle.toFixed(1)}° FROM DECK (MAX 30°)`;
  }
  if (alignment < Math.cos(Math.PI / 6)) {
    const angle = Math.acos(Math.max(-1, Math.min(1, alignment))) * 180 / Math.PI;
    return `ALIGNMENT ${angle.toFixed(1)}° FROM DECK (MAX 30°)`;
  }
  return undefined;
}

export class FlightSession {
  readonly previous: Float64Array;
  previousThrottle = 0;
  resupplied = false;
  crashed = false;
  carrierLandingStatus: "arresting" | "missed" | undefined;
  carrierLandingFailure: string | undefined;
  carrierTouchdown: { descent: number; pitch: number; bank: number } | undefined;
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
    this.carrierLandingStatus = undefined;
    this.carrierLandingFailure = undefined;
    this.carrierTouchdown = undefined;
  }

  step(
    dt: number, controls: NormalizedFlightControls, flightButtons: number,
    combatButtons: number, throttle: number | undefined, aircraft: AircraftConfig
  ): void {
    const sim = this.sim;
    const combat = this.combat;
    const world = this.world;
    this.resupplied = false;
    this.carrierLandingFailure = undefined;
    this.previous.set(sim.snapshot);
    const groundHeight = world.groundHeight(this.previous[0], this.previous[2]);
    const onCarrier = world.isOnCarrierDeck(this.previous[0], this.previous[2]) &&
      this.previous[1] >= groundHeight + 2 - 0.001 &&
      this.previous[1] <= groundHeight + 2.05;
    const carrierMotion = world.advanceCarrier(dt);
    const carrierPosition = world.getCarrierPosition?.();
    if (carrierPosition) combat.updateFriendlyCarrier(carrierPosition);
    this.previousThrottle = sim.snapshot[14];
    sim.step(dt, flightButtons, controls, groundHeight, this.carrierLandingStatus === "arresting" ? 0 : throttle,
      onCarrier ? carrierMotion : undefined);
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
    if (contact !== "none" && world.isOnCarrierDeck(sim.snapshot[0], sim.snapshot[2])) {
      this.carrierTouchdown = {
        descent: Math.max(0, -sim.verticalSpeedBeforeContact),
        ...landingAttitude(sim.snapshot),
      };
    }
    if (contact === "landed") {
      sim.settleOnGround(world.groundHeight(sim.snapshot[0], sim.snapshot[2]));
    } else if (contact === "crash" || combat.isPlayerDestroyed) {
      this.crashed = true;
      if (combat.carrierRecoveryPending) {
        this.carrierLandingFailure = contact === "crash" ? this.crashDetector.reason : "AIRCRAFT DESTROYED";
      }
    }
    if (this.carrierLandingStatus === "missed" && sim.snapshot[1] > groundHeight + 5) {
      this.carrierLandingStatus = undefined;
    }
    if (!this.crashed && contact === "landed" && combat.carrierRecoveryPending &&
        carrierMotion && world.isOnCarrierDeck(sim.snapshot[0], sim.snapshot[2])) {
      this.carrierLandingFailure = !world.isOnCarrierLandingArea?.(sim.snapshot[0], sim.snapshot[2])
        ? "TOUCHDOWN OUTSIDE AFT LANDING AREA"
        : carrierWireFailure(sim.snapshot, carrierMotion.current);
      this.carrierLandingStatus = this.carrierLandingFailure ? "missed" : "arresting";
    }
    if (this.carrierLandingStatus === "arresting" && !this.crashed) {
      if (!carrierMotion || !world.isOnCarrierDeck(sim.snapshot[0], sim.snapshot[2])) {
        this.carrierLandingStatus = "missed";
        this.carrierLandingFailure = "LEFT DECK BEFORE STOPPING";
      } else if (sim.arrestOnCarrier(world.groundHeight(sim.snapshot[0], sim.snapshot[2]), carrierMotion.current, dt)) {
        this.carrierLandingStatus = undefined;
        combat.completeCarrierRecovery();
      }
    }
  }
}
