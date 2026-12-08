import type { AircraftPhysics } from "./aircraftConfig";
import { normalizeFlightControls } from "./flightControls";
import type { NormalizedFlightControls } from "./flightControls";
import { SIMULATION_FEATURES } from "./features";
import type { CarrierMotion, CarrierPose } from "./world";

export const SNAPSHOT_LEN = 17;

export const BTN_THROTTLE_UP = 1 << 6;
export const BTN_THROTTLE_DN = 1 << 7;
export const BTN_LOCK_CYCLE = 1 << 9;
export const BTN_MISSILE_FIRE = 1 << 10;
export const BTN_FLARE_DROP = 1 << 11;
export const BTN_GUN_FIRE = 1 << 12;
export const THROTTLE_MIL_DETENT = 0.8;
export const CARRIER_CATAPULT_THROTTLE = 0.9;

const CARRIER_CATAPULT_ACCELERATION_MPS2 = 30;
const CARRIER_CATAPULT_DURATION_SEC = 2.2;
const CARRIER_DECK_PARKED_SPEED_MPS = 1;
const CARRIER_CATAPULT_PITCH_RAD =
  (SIMULATION_FEATURES.carrierCatapultPitchDegrees * Math.PI) / 180;

export type StartMode = "fl350" | "fl100" | "ground";

export interface StartPosition {
  x: number;
  z: number;
  groundHeight: number;
  headingRad?: number;
}

const GRAVITY = 9.80665;
const DEG2RAD = Math.PI / 180;

function quatNormalize(q: Float64Array, offset: number): void {
  const len = Math.hypot(q[offset], q[offset + 1], q[offset + 2], q[offset + 3]);
  if (len < 1e-12) {
    q[offset] = 1;
    q[offset + 1] = 0;
    q[offset + 2] = 0;
    q[offset + 3] = 0;
    return;
  }
  const inv = 1 / len;
  q[offset] *= inv;
  q[offset + 1] *= inv;
  q[offset + 2] *= inv;
  q[offset + 3] *= inv;
}

function quatMul(
  aw: number,
  ax: number,
  ay: number,
  az: number,
  bw: number,
  bx: number,
  by: number,
  bz: number,
  out: Float64Array
): void {
  out[0] = aw * bw - ax * bx - ay * by - az * bz;
  out[1] = aw * bx + ax * bw + ay * bz - az * by;
  out[2] = aw * by - ax * bz + ay * bw + az * bx;
  out[3] = aw * bz + ax * by - ay * bx + az * bw;
}

function rotateToWorld(
  q: Float64Array,
  qOffset: number,
  vx: number,
  vy: number,
  vz: number,
  tmpQ: Float64Array,
  out: Float64Array
): void {
  const w = q[qOffset];
  const x = q[qOffset + 1];
  const y = q[qOffset + 2];
  const z = q[qOffset + 3];
  quatMul(w, x, y, z, 0, vx, vy, vz, tmpQ);
  quatMul(tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], w, -x, -y, -z, out);
  out[0] = out[1];
  out[1] = out[2];
  out[2] = out[3];
}

function rotateToBody(
  q: Float64Array,
  qOffset: number,
  vx: number,
  vy: number,
  vz: number,
  tmpQ: Float64Array,
  out: Float64Array
): void {
  const w = q[qOffset];
  const x = q[qOffset + 1];
  const y = q[qOffset + 2];
  const z = q[qOffset + 3];
  quatMul(w, -x, -y, -z, 0, vx, vy, vz, tmpQ);
  quatMul(tmpQ[0], tmpQ[1], tmpQ[2], tmpQ[3], w, x, y, z, out);
  out[0] = out[1];
  out[1] = out[2];
  out[2] = out[3];
}

export class FlightSim {
  private spec: AircraftPhysics;
  private fuelKg = 0;
  private unlimitedFuel = false;
  private payloadMassKg = 0;
  private payloadDragAreaM2 = 0;

  private s0 = new Float64Array(13);
  private sTmp = new Float64Array(13);
  private k1 = new Float64Array(13);
  private k2 = new Float64Array(13);
  private k3 = new Float64Array(13);
  private k4 = new Float64Array(13);

  private vBody = new Float64Array(4);
  private fWorld = new Float64Array(4);
  private tmpQ1 = new Float64Array(4);
  private tmpQ2 = new Float64Array(4);
  private atmosphere = new Float64Array(2);
  private readonly normalizedControls: NormalizedFlightControls = { pitch: 0, roll: 0, yaw: 0 };

  private throttleCmd = 0.72;
  private throttleEff = 0.72;
  private airbrakeEff = 0;
  private carrierCatapultEnabled = false;
  private carrierCatapultLaunched = false;
  private carrierCatapultElapsedSec = 0;
  private aoaDeg = 0;
  private mach = 0.7;
  private gLoad = 1;
  public stalled = false;
  public verticalSpeedBeforeContact = 0;

  public readonly snapshot = new Float64Array(SNAPSHOT_LEN);

  public get fuelCapacityKg(): number {
    return this.spec.fuelCapacityKg;
  }

  public get currentMassKg(): number {
    return this.spec.emptyMassKg + this.fuelKg + this.payloadMassKg;
  }

  public get currentStallSpeedMps(): number {
    return Math.sqrt(
      (2 * this.currentMassKg * GRAVITY) /
        (this.atmosphere[0] * this.spec.wingAreaM2 * this.clMax)
    );
  }

  public get remainingFuelKg(): number {
    return this.fuelKg;
  }

  public get isCarrierCatapultReady(): boolean {
    return this.carrierCatapultEnabled && !this.carrierCatapultLaunched;
  }

  constructor(spec: AircraftPhysics, startMode: StartMode = "ground") {
    this.spec = spec;
    this.setAircraft(spec, startMode);
  }

  public setAircraft(
    spec: AircraftPhysics,
    startMode: StartMode = "ground",
    position: StartPosition = { x: 0, z: 0, groundHeight: 0 },
    payloadMassKg = 0
  ): void {
    if (!Number.isFinite(payloadMassKg) || payloadMassKg < 0) {
      throw new RangeError("Payload mass must be a finite non-negative number");
    }
    this.spec = spec;
    this.fuelKg = spec.fuelCapacityKg;
    this.payloadMassKg = payloadMassKg;
    this.payloadDragAreaM2 = 0;
    this.s0.fill(0);
    const start = {
      fl350: { altitudeM: 30_000 * 0.3048, maxSpeedFraction: 0.95, throttle: 1 },
      fl100: { altitudeM: 10_000 * 0.3048, maxSpeedFraction: 0.5, throttle: 0.8 },
      ground: { altitudeM: position.groundHeight + 2, maxSpeedFraction: 0, throttle: 0 },
    }[startMode];
    this.s0[0] = position.x;
    this.s0[1] = start.altitudeM;
    this.s0[2] = position.z;
    const headingRad = position.headingRad ?? 0;
    this.s0[6] = Math.cos(headingRad / 2);
    this.s0[8] = Math.sin(headingRad / 2);
    this.carrierCatapultLaunched = false;
    this.carrierCatapultElapsedSec = 0;
    this.isaAtmosphere(this.s0[1]);
    const stallSpeed = this.currentStallSpeedMps;
    const requestedSpeed = this.spec.maxMach * this.atmosphere[1] * start.maxSpeedFraction;
    const speed = startMode === "ground" ? 0 : Math.max(requestedSpeed, stallSpeed * 1.25);
    this.s0[5] = -speed;

    this.throttleCmd = start.throttle;
    this.throttleEff = start.throttle;
    this.airbrakeEff = 0;
    this.aoaDeg = 0;
    this.mach = speed / this.atmosphere[1];
    this.gLoad = 1;
    this.stalled = false;
    this.verticalSpeedBeforeContact = 0;
    this.writeSnapshot();
  }

  public configureCarrierCatapult(enabled: boolean): void {
    this.carrierCatapultEnabled = enabled;
    this.carrierCatapultLaunched = false;
    this.carrierCatapultElapsedSec = 0;
  }

  public startCarrierApproach(pose: CarrierPose, deck: { x: number; y: number; z: number }): void {
    const sin = Math.sin(pose.heading);
    const cos = Math.cos(pose.heading);
    const pitchHalf = 12 * DEG2RAD / 2;
    const headingHalf = pose.heading / 2;
    const pitchCos = Math.cos(pitchHalf);
    const pitchSin = Math.sin(pitchHalf);
    const headingCos = Math.cos(headingHalf);
    const headingSin = Math.sin(headingHalf);
    this.s0.fill(0);
    this.s0[0] = deck.x + sin * 2000;
    this.s0[1] = deck.y + 150;
    this.s0[2] = deck.z + cos * 2000;
    this.s0[3] = pose.velocityX - sin * 70;
    this.s0[4] = -3;
    this.s0[5] = pose.velocityZ - cos * 70;
    this.s0[6] = headingCos * pitchCos;
    this.s0[7] = headingCos * pitchSin;
    this.s0[8] = headingSin * pitchCos;
    this.s0[9] = -headingSin * pitchSin;
    this.configureCarrierCatapult(false);
    this.throttleCmd = 0.3;
    this.throttleEff = 0.3;
    this.airbrakeEff = 0;
    this.isaAtmosphere(this.s0[1]);
    this.mach = Math.hypot(this.s0[3], this.s0[4], this.s0[5]) / this.atmosphere[1];
    rotateToBody(this.s0, 6, this.s0[3], this.s0[4], this.s0[5], this.tmpQ1, this.vBody);
    this.aoaDeg = Math.atan2(-this.vBody[1], -this.vBody[2]) / DEG2RAD;
    this.gLoad = 1;
    this.stalled = false;
    this.verticalSpeedBeforeContact = this.s0[4];
    this.writeSnapshot();
  }

  public step(
    dt: number,
    buttons: number,
    controls: NormalizedFlightControls,
    groundHeight = 0,
    throttleOverride?: number,
    carrierMotion?: CarrierMotion
  ): void {
    const h = Math.min(Math.max(dt, 0), 0.05);
    if (h <= 0) return;

    let deckVelocityX = 0;
    let deckVelocityZ = 0;
    let deckRelativeSpeed = 0;
    let deckX = 0;
    let deckZ = 0;
    if (carrierMotion) {
      const { previous, current } = carrierMotion;
      const dx = this.s0[0] - previous.x;
      const dz = this.s0[2] - previous.z;
      const angle = current.heading - previous.heading;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const nextDx = cos * dx + sin * dz;
      const nextDz = -sin * dx + cos * dz;
      const oldVelocityX = previous.velocityX + previous.angularVelocity * dz;
      const oldVelocityZ = previous.velocityZ - previous.angularVelocity * dx;
      deckVelocityX = current.velocityX + current.angularVelocity * nextDz;
      deckVelocityZ = current.velocityZ - current.angularVelocity * nextDx;
      const relativeX = this.isCarrierCatapultReady ? 0 : this.s0[3] - oldVelocityX;
      const relativeZ = this.isCarrierCatapultReady ? 0 : this.s0[5] - oldVelocityZ;
      deckRelativeSpeed = Math.hypot(relativeX, relativeZ);
      deckX = current.x + nextDx;
      deckZ = current.z + nextDz;
      this.s0[0] = deckX;
      this.s0[2] = deckZ;
      this.s0[3] = deckVelocityX + cos * relativeX + sin * relativeZ;
      this.s0[5] = deckVelocityZ - sin * relativeX + cos * relativeZ;
      const halfCos = Math.cos(angle / 2);
      const halfSin = Math.sin(angle / 2);
      const w = this.s0[6];
      const x = this.s0[7];
      const y = this.s0[8];
      const z = this.s0[9];
      this.s0[6] = halfCos * w - halfSin * y;
      this.s0[7] = halfCos * x + halfSin * z;
      this.s0[8] = halfCos * y + halfSin * w;
      this.s0[9] = halfCos * z - halfSin * x;
    }

    if (throttleOverride !== undefined && Number.isFinite(throttleOverride)) {
      this.throttleCmd = Math.max(-1, Math.min(1, throttleOverride));
    } else {
      if ((buttons & BTN_THROTTLE_UP) !== 0) {
        this.throttleCmd = Math.min(1, this.throttleCmd + 0.45 * h);
      }
      if ((buttons & BTN_THROTTLE_DN) !== 0) {
        this.throttleCmd = Math.max(-1, this.throttleCmd - 0.45 * h);
      }
    }

    const spoolRate = this.spec.hasFbw ? 1.8 : 0.35;
    this.throttleEff +=
      (Math.max(0, this.throttleCmd) - this.throttleEff) * (1 - Math.exp(-spoolRate * h));
    this.airbrakeEff +=
      (Math.max(0, -this.throttleCmd) - this.airbrakeEff) * (1 - Math.exp(-4 * h));
    this.consumeFuel(h);

    if (this.carrierCatapultEnabled && !this.carrierCatapultLaunched) {
      if (this.throttleCmd <= CARRIER_CATAPULT_THROTTLE) {
        this.s0[3] = deckVelocityX;
        this.s0[4] = 0;
        this.s0[5] = deckVelocityZ;
        this.s0[10] = 0;
        this.s0[11] = 0;
        this.s0[12] = 0;
        this.verticalSpeedBeforeContact = 0;
        this.mach = Math.hypot(deckVelocityX, deckVelocityZ) / this.atmosphere[1];
        this.aoaDeg = 0;
        this.stalled = false;
        this.gLoad = 1;
        this.writeSnapshot();
        return;
      }
      this.carrierCatapultLaunched = true;
      this.carrierCatapultElapsedSec = 0;
      const pitchHalf = CARRIER_CATAPULT_PITCH_RAD / 2;
      const pitchCos = Math.cos(pitchHalf);
      const pitchSin = Math.sin(pitchHalf);
      const yawW = this.s0[6];
      const yawY = this.s0[8];
      this.s0[6] = yawW * pitchCos;
      this.s0[7] = yawW * pitchSin;
      this.s0[8] = yawY * pitchCos;
      this.s0[9] = -yawY * pitchSin;
      quatNormalize(this.s0, 6);
    }

    const normalized = normalizeFlightControls(controls, this.normalizedControls);
    const pIn = normalized.pitch;
    const rIn = normalized.roll;
    const yIn = normalized.yaw;

    let pitchCtrl = 0;
    let rollCtrl = 0;
    let yawCtrl = 0;

    if (this.spec.hasFbw) {
      const softLimit = Math.min(this.spec.maxAoADeg, this.stallAoA / DEG2RAD) * 0.92;
      const aoaGuard = this.aoaDeg > softLimit && pIn > 0
        ? Math.max(0.1, 1 - (this.aoaDeg - softLimit) / 8)
        : 1;
      const pitchRate =
        this.spec.abThrustN > 0 && this.throttleEff > THROTTLE_MIL_DETENT ? 0.55 : 0.35;
      const targetQ = pIn * pitchRate * aoaGuard;
      const targetP = rIn * ((this.spec.rollRateDps * Math.PI) / 180);
      pitchCtrl = Math.min(Math.max((targetQ - this.s0[10]) * 0.9, -1), 1);
      rollCtrl = Math.min(Math.max((targetP - this.s0[12]) * 0.75, -1), 1);
      yawCtrl = Math.min(Math.max(-this.s0[11] * 1.2 + yIn * 0.65, -1), 1);
    } else {
      pitchCtrl = pIn * 0.55 - this.s0[10] * 0.25;
      rollCtrl = rIn * 0.45 - this.s0[12] * 0.25;
      yawCtrl = yIn * 0.4 - this.s0[11] * 0.35;
    }

    this.evalDeriv(this.s0, pitchCtrl, rollCtrl, yawCtrl, this.k1);
    this.advanceState(this.s0, this.k1, 0.5 * h, this.sTmp);
    this.evalDeriv(this.sTmp, pitchCtrl, rollCtrl, yawCtrl, this.k2);
    this.advanceState(this.s0, this.k2, 0.5 * h, this.sTmp);
    this.evalDeriv(this.sTmp, pitchCtrl, rollCtrl, yawCtrl, this.k3);
    this.advanceState(this.s0, this.k3, h, this.sTmp);
    this.evalDeriv(this.sTmp, pitchCtrl, rollCtrl, yawCtrl, this.k4);

    const sixth = h / 6;
    for (let i = 0; i < 13; i++) {
      this.s0[i] += sixth * (this.k1[i] + 2 * this.k2[i] + 2 * this.k3[i] + this.k4[i]);
    }
    if (carrierMotion) {
      // The deck transform already advanced the aircraft by the surface motion.
      this.s0[0] -= deckVelocityX * h;
      this.s0[2] -= deckVelocityZ * h;
      if (deckRelativeSpeed < CARRIER_DECK_PARKED_SPEED_MPS && this.throttleCmd <= 0) {
        this.s0[0] = deckX;
        this.s0[2] = deckZ;
        this.s0[3] = deckVelocityX;
        this.s0[5] = deckVelocityZ;
      }
    }
    quatNormalize(this.s0, 6);

    this.verticalSpeedBeforeContact = this.s0[4];
    if (this.s0[1] < groundHeight + 2) {
      this.s0[1] = groundHeight + 2;
      if (this.s0[4] < 0) this.s0[4] = 0;
    }

    this.isaAtmosphere(this.s0[1]);
    rotateToBody(
      this.s0,
      6,
      this.s0[3],
      this.s0[4],
      this.s0[5],
      this.tmpQ1,
      this.vBody
    );
    const speed = Math.hypot(this.vBody[0], this.vBody[1], this.vBody[2]);
    this.mach = speed / this.atmosphere[1];
    this.aoaDeg = speed > 2 ? Math.atan2(-this.vBody[1], -this.vBody[2]) / DEG2RAD : 0;
    this.stalled = speed > 2 && Math.abs(this.aoaDeg) > this.stallAoA / DEG2RAD;

    const alpha = this.aoaDeg * DEG2RAD;
    const { cl, cd } = this.aeroCoefficients(alpha, this.mach);
    const qArea = 0.5 * this.atmosphere[0] * speed * speed * this.spec.wingAreaM2;
    const bodyUpForce = qArea * (
      cl * Math.cos(alpha) -
      (cd + this.airbrakeDragCoefficient + this.payloadDragAreaM2 / this.spec.wingAreaM2) *
        this.vBody[1] / Math.max(speed, 1)
    );
    this.gLoad = bodyUpForce / (this.currentMassKg * GRAVITY);
    if (this.s0[1] <= groundHeight + 2 && this.s0[4] <= 0) {
      this.evalDeriv(this.s0, pitchCtrl, rollCtrl, yawCtrl, this.k1);
      const bodyUpWorldY = 1 - 2 * (this.s0[7] ** 2 + this.s0[9] ** 2);
      this.gLoad += Math.max(0, -this.k1[4]) * bodyUpWorldY / GRAVITY;
    }

    this.writeSnapshot();
    if (this.carrierCatapultLaunched) {
      this.carrierCatapultElapsedSec = Math.min(
        CARRIER_CATAPULT_DURATION_SEC,
        this.carrierCatapultElapsedSec + h
      );
    }
  }

  public settleOnGround(groundHeight: number): void {
    this.s0[1] = groundHeight + 2;
    this.s0[4] = 0;
    this.writeSnapshot();
  }

  public arrestOnCarrier(groundHeight: number, pose: CarrierPose, dt: number): boolean {
    const dx = this.s0[0] - pose.x;
    const dz = this.s0[2] - pose.z;
    const deckVx = pose.velocityX + pose.angularVelocity * dz;
    const deckVz = pose.velocityZ - pose.angularVelocity * dx;
    const vx = this.s0[3] - deckVx;
    const vz = this.s0[5] - deckVz;
    const speed = Math.hypot(vx, vz);
    const remaining = Math.max(0, speed - 25 * dt);
    const scale = speed > 0 ? remaining / speed : 0;
    this.s0[3] = deckVx + vx * scale;
    this.s0[5] = deckVz + vz * scale;
    this.settleOnGround(groundHeight);
    return remaining === 0;
  }

  public setPayloadMassKg(payloadMassKg: number): void {
    if (!Number.isFinite(payloadMassKg) || payloadMassKg < 0) {
      throw new RangeError("Payload mass must be a finite non-negative number");
    }
    this.payloadMassKg = payloadMassKg;
  }

  public setPayloadDragAreaM2(dragAreaM2: number): void {
    if (!Number.isFinite(dragAreaM2) || dragAreaM2 < 0) {
      throw new RangeError("Payload drag area must be a finite non-negative number");
    }
    this.payloadDragAreaM2 = dragAreaM2;
  }

  public refuel(): void {
    this.fuelKg = this.spec.fuelCapacityKg;
  }

  public setRemainingFuelKg(fuelKg: number): void {
    if (!Number.isFinite(fuelKg) || fuelKg < 0 || fuelKg > this.spec.fuelCapacityKg) {
      throw new RangeError("Fuel must be between zero and fuel capacity");
    }
    this.fuelKg = fuelKg;
  }

  public setUnlimitedFuel(enabled: boolean): void {
    this.unlimitedFuel = enabled;
    if (enabled) this.refuel();
  }

  private consumeFuel(dt: number): void {
    if (this.unlimitedFuel || this.fuelKg <= 0) return;
    const flow = this.spec.fuelFlowKgPerHour;
    const idleFlow = flow.idle / 3600;
    const militaryFlow = flow.military / 3600;
    const positiveThrottle = Math.max(0, this.throttleEff);
    const hasAfterburner = this.spec.abThrustN > 0;
    const militaryFraction = hasAfterburner
      ? Math.min(positiveThrottle / THROTTLE_MIL_DETENT, 1)
      : positiveThrottle;
    const afterburnerFraction = hasAfterburner
      ? Math.max(
        0,
        Math.min(
          1,
          (positiveThrottle - THROTTLE_MIL_DETENT) / (1 - THROTTLE_MIL_DETENT)
        )
      )
      : 0;
    let flowKgPerSecond = idleFlow + (militaryFlow - idleFlow) * militaryFraction;
    flowKgPerSecond += (flow.afterburner / 3600 - militaryFlow) * afterburnerFraction;
    this.fuelKg = Math.max(0, this.fuelKg - flowKgPerSecond * dt);
  }

  private get airbrakeDragCoefficient(): number {
    return Math.max(0, Math.min(1, this.airbrakeEff)) * 0.35;
  }

  private get stallAoA(): number {
    return (this.spec.stallAoADeg ?? (this.spec.hasFbw ? 24 : 15)) * DEG2RAD;
  }

  private get clMax(): number {
    return this.spec.clMax ?? (this.spec.hasFbw ? 1.45 : 1.55);
  }

  private aeroCoefficients(alpha: number, mach: number): { cl: number; cd: number } {
    const absAlpha = Math.abs(alpha);
    const excess = Math.max(0, absAlpha - this.stallAoA);
    const cl = absAlpha <= this.stallAoA
      ? this.clMax * Math.sin((Math.PI / 2) * alpha / this.stallAoA)
      : Math.sign(alpha) * this.clMax * Math.exp(-2 * excess);
    const aspectRatio = this.spec.aspectRatio ?? (this.spec.hasFbw ? 2.6 : 7.8);
    const oswaldE = this.spec.hasFbw ? 0.75 : 0.82;
    const cd0 = this.spec.hasFbw ? 0.022 : 0.028;
    let waveDrag = 0;
    if (mach > 0.85 && mach < 1.25) {
      waveDrag = 0.045 * Math.pow((mach - 1.05) / 0.2, 2);
    } else if (mach >= 1.25) {
      waveDrag = 0.025;
    }
    const stallDrag = 0.14 * Math.min(excess / 0.35, 1.5);
    const inducedLift = excess > 0 ? this.clMax : Math.abs(cl);
    return {
      cl,
      cd: cd0 + inducedLift * inducedLift / (Math.PI * aspectRatio * oswaldE) + waveDrag + stallDrag,
    };
  }

  private isaAtmosphere(altM: number): void {
    const h = Math.min(Math.max(altM, 0), 25_000);
    const tempK = h < 11_000 ? 288.15 - 0.0065 * h : 216.65;
    const pressurePa =
      h < 11_000
        ? 101_325 * Math.pow(tempK / 288.15, 5.25588)
        : 22_632 * Math.exp(-0.00015769 * (h - 11_000));
    this.atmosphere[0] = pressurePa / (287.05287 * tempK);
    this.atmosphere[1] = Math.sqrt(1.4 * 287.05287 * tempK);
  }

  private advanceState(src: Float64Array, d: Float64Array, dt: number, dst: Float64Array): void {
    for (let i = 0; i < 13; i++) {
      dst[i] = src[i] + d[i] * dt;
    }
    quatNormalize(dst, 6);
  }

  private evalDeriv(
    s: Float64Array,
    pitchCtrl: number,
    rollCtrl: number,
    yawCtrl: number,
    out: Float64Array
  ): void {
    this.isaAtmosphere(s[1]);
    rotateToBody(s, 6, s[3], s[4], s[5], this.tmpQ1, this.vBody);

    const vxB = this.vBody[0];
    const vyB = this.vBody[1];
    const vzB = this.vBody[2];
    const speed = Math.hypot(vxB, vyB, vzB);
    const safeSpeed = Math.max(speed, 1);
    const mach = speed / this.atmosphere[1];
    const qDyn = 0.5 * this.atmosphere[0] * speed * speed;

    const alpha = speed > 2 ? Math.atan2(-vyB, -vzB) : 0;
    const beta = speed > 2 ? Math.asin(Math.min(Math.max(vxB / safeSpeed, -1), 1)) : 0;
    const { cl, cd } = this.aeroCoefficients(alpha, mach);
    const liftMag = qDyn * this.spec.wingAreaM2 * cl;
    const dragMag = qDyn * (
      this.spec.wingAreaM2 * (cd + this.airbrakeDragCoefficient) + this.payloadDragAreaM2
    );

    const fLiftY = liftMag * Math.cos(alpha);
    const fLiftZ = -liftMag * Math.sin(alpha);
    const fDragX = -dragMag * (vxB / safeSpeed);
    const fDragY = -dragMag * (vyB / safeSpeed);
    const fDragZ = -dragMag * (vzB / safeSpeed);
    const positiveThrottle = Math.max(0, this.throttleEff);
    const hasAfterburner = this.spec.abThrustN > 0;
    const militaryFraction = hasAfterburner
      ? Math.min(positiveThrottle / THROTTLE_MIL_DETENT, 1)
      : positiveThrottle;
    const afterburnerFraction = hasAfterburner
      ? Math.max(
        0,
        Math.min(
          1,
          (positiveThrottle - THROTTLE_MIL_DETENT) / (1 - THROTTLE_MIL_DETENT)
        )
      )
      : 0;
    const dryThrust = this.spec.dryThrustN * militaryFraction;
    const thrustMag = this.fuelKg <= 0
      ? 0
      : dryThrust + Math.max(0, this.spec.abThrustN - this.spec.dryThrustN) * afterburnerFraction;
    const catapultThrustMag =
      this.carrierCatapultLaunched &&
      this.carrierCatapultElapsedSec < CARRIER_CATAPULT_DURATION_SEC
        ? CARRIER_CATAPULT_ACCELERATION_MPS2 * this.currentMassKg
        : 0;

    rotateToWorld(
      s,
      6,
      fDragX,
      fLiftY + fDragY,
      fLiftZ + fDragZ - thrustMag - catapultThrustMag,
      this.tmpQ2,
      this.fWorld
    );

    out[0] = s[3];
    out[1] = s[4];
    out[2] = s[5];
    out[3] = this.fWorld[0] / this.currentMassKg;
    out[4] = this.fWorld[1] / this.currentMassKg - GRAVITY;
    out[5] = this.fWorld[2] / this.currentMassKg;

    const pitchRate = s[10];
    const yawRate = s[11];
    const rollRate = s[12];
    const inertiaScale = this.currentMassKg / this.spec.emptyMassKg;
    const ixx = this.spec.ixx * inertiaScale;
    const iyy = this.spec.iyy * inertiaScale;
    const izz = this.spec.izz * inertiaScale;
    const authority = Math.abs(alpha) > this.stallAoA ? 0.65 : 1;
    const pitchMoment =
      qDyn * this.spec.wingAreaM2 * (-0.35 * alpha * authority + 0.55 * pitchCtrl * authority) -
      pitchRate * iyy * 1.4 * authority;
    const yawMoment =
      qDyn * this.spec.wingAreaM2 * (-0.25 * beta + 0.25 * yawCtrl * authority) -
      yawRate * izz * 1.2 * authority;
    const rollMoment =
      qDyn * this.spec.wingAreaM2 * (0.45 * rollCtrl * authority) - rollRate * ixx * 1.6 * authority;

    out[10] = pitchMoment / iyy;
    out[11] = yawMoment / izz;
    out[12] = rollMoment / ixx;

    // Body angular velocity is (pitch, yaw, -roll), in right/up/aft axes.
    const qw = s[6];
    const qx = s[7];
    const qy = s[8];
    const qz = s[9];
    out[6] = 0.5 * (-qx * pitchRate - qy * yawRate + qz * rollRate);
    out[7] = 0.5 * (qw * pitchRate - qy * rollRate - qz * yawRate);
    out[8] = 0.5 * (qw * yawRate + qx * rollRate + qz * pitchRate);
    out[9] = 0.5 * (-qw * rollRate + qx * yawRate - qy * pitchRate);
  }

  private writeSnapshot(): void {
    const speed = Math.hypot(this.s0[3], this.s0[4], this.s0[5]);
    this.snapshot[0] = this.s0[0];
    this.snapshot[1] = this.s0[1];
    this.snapshot[2] = this.s0[2];
    this.snapshot[3] = this.s0[3];
    this.snapshot[4] = this.s0[4];
    this.snapshot[5] = this.s0[5];
    this.snapshot[6] = this.s0[6];
    this.snapshot[7] = this.s0[7];
    this.snapshot[8] = this.s0[8];
    this.snapshot[9] = this.s0[9];
    this.snapshot[10] = speed;
    this.snapshot[11] = this.mach;
    this.snapshot[12] = this.aoaDeg;
    this.snapshot[13] = this.gLoad;
    this.snapshot[14] = this.throttleCmd;
    this.snapshot[15] = this.throttleEff;
    this.snapshot[16] = this.spec.maxMach;
  }
}
