export const SNAPSHOT_LEN = 18;

export const BTN_THROTTLE_UP = 1 << 6;
export const BTN_THROTTLE_DN = 1 << 7;
export const BTN_AB_TOGGLE = 1 << 8;

export type AircraftPresetId = "f22" | "b52";

export interface AircraftSpec {
  id: AircraftPresetId;
  massKg: number;
  ixx: number;
  iyy: number;
  izz: number;
  wingAreaM2: number;
  dryThrustN: number;
  abThrustN: number;
  maxMach: number;
  maxAoADeg: number;
  rollRateDps: number;
  hasFbw: boolean;
}

const AIRCRAFT_SPECS: Record<AircraftPresetId, AircraftSpec> = {
  f22: {
    id: "f22",
    massKg: 29_000,
    ixx: 68_000,
    iyy: 260_000,
    izz: 300_000,
    wingAreaM2: 78,
    dryThrustN: 116_000 * 2,
    abThrustN: 156_000 * 2,
    maxMach: 2.25,
    maxAoADeg: 35,
    rollRateDps: 220,
    hasFbw: true,
  },
  b52: {
    id: "b52",
    massKg: 185_000,
    ixx: 4_800_000,
    iyy: 12_000_000,
    izz: 16_000_000,
    wingAreaM2: 371,
    dryThrustN: 76_000 * 8,
    abThrustN: 0,
    maxMach: 0.86,
    maxAoADeg: 15,
    rollRateDps: 42,
    hasFbw: false,
  },
};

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
  private spec: AircraftSpec = AIRCRAFT_SPECS.f22;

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

  private throttleCmd = 0.72;
  private throttleEff = 0.72;
  private afterburner = false;
  private prevAbBtn = false;
  private aoaDeg = 0;
  private mach = 0.7;
  private gLoad = 1;

  public readonly snapshot = new Float64Array(SNAPSHOT_LEN);

  constructor(preset: AircraftPresetId = "f22") {
    this.setAircraft(preset);
  }

  public setAircraft(preset: AircraftPresetId): void {
    this.spec = AIRCRAFT_SPECS[preset] ?? AIRCRAFT_SPECS.f22;
    this.s0.fill(0);
    this.s0[1] = 2_500;
    this.s0[5] = this.spec.hasFbw ? -240 : -190;
    this.s0[6] = 1;

    this.afterburner = false;
    this.prevAbBtn = false;
    this.throttleCmd = this.spec.hasFbw ? 0.72 : 0.85;
    this.throttleEff = this.throttleCmd;
    this.aoaDeg = 0;
    this.mach = 0.7;
    this.gLoad = 1;
    this.writeSnapshot();
  }

  public step(
    dt: number,
    buttons: number,
    stickPitch: number,
    stickRoll: number,
    stickYaw: number
  ): void {
    const h = Math.min(Math.max(dt, 0), 0.05);
    if (h <= 0) return;

    const abBtn = (buttons & BTN_AB_TOGGLE) !== 0;
    if (abBtn && !this.prevAbBtn && this.spec.abThrustN > 0) {
      this.afterburner = !this.afterburner;
    }
    this.prevAbBtn = abBtn;

    if ((buttons & BTN_THROTTLE_UP) !== 0) {
      this.throttleCmd = Math.min(1, this.throttleCmd + 0.45 * h);
    }
    if ((buttons & BTN_THROTTLE_DN) !== 0) {
      this.throttleCmd = Math.max(0, this.throttleCmd - 0.45 * h);
    }

    const spoolRate = this.spec.hasFbw ? 1.8 : 0.35;
    this.throttleEff +=
      (this.throttleCmd - this.throttleEff) * (1 - Math.exp(-spoolRate * h));

    const pIn = Math.min(Math.max(stickPitch, -1), 1);
    const rIn = Math.min(Math.max(stickRoll, -1), 1);
    const yIn = Math.min(Math.max(stickYaw, -1), 1);

    let pitchCtrl = 0;
    let rollCtrl = 0;
    let yawCtrl = 0;

    if (this.spec.hasFbw) {
      const aoaGuard = this.aoaDeg > this.spec.maxAoADeg && pIn > 0 ? 0.15 : 1;
      const targetQ = pIn * 1.4 * aoaGuard;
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
    quatNormalize(this.s0, 6);

    if (this.s0[1] < 2) {
      this.s0[1] = 2;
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
    const speed = Math.max(1, Math.hypot(this.vBody[0], this.vBody[1], this.vBody[2]));
    this.mach = speed / this.atmosphere[1];
    this.aoaDeg = (Math.atan2(-this.vBody[1], -this.vBody[2]) * 180) / Math.PI;

    const clApprox = ((this.aoaDeg * Math.PI) / 180) * (this.spec.hasFbw ? 3.2 : 4.4);
    const liftApprox =
      0.5 * this.atmosphere[0] * speed * speed * this.spec.wingAreaM2 * clApprox;
    this.gLoad = Math.min(Math.max(liftApprox / (this.spec.massKg * 9.80665), -3), 12);

    this.writeSnapshot();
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
    const speed = Math.max(1, Math.hypot(vxB, vyB, vzB));
    const mach = speed / this.atmosphere[1];
    const qDyn = 0.5 * this.atmosphere[0] * speed * speed;

    const alpha = Math.atan2(-vyB, -vzB);
    const beta = Math.asin(Math.min(Math.max(vxB / speed, -1), 1));
    const clAlpha = this.spec.hasFbw ? 3.2 : 4.4;
    const cl = Math.min(Math.max(clAlpha * alpha, -1.4), 1.8);

    let waveDrag = 0;
    if (mach > 0.85 && mach < 1.25) {
      waveDrag = 0.045 * Math.pow((mach - 1.05) / 0.2, 2);
    } else if (mach >= 1.25) {
      waveDrag = 0.025;
    }

    const cd0 = this.spec.hasFbw ? 0.022 : 0.028;
    const cd = cd0 + 0.08 * cl * cl + waveDrag;
    const liftMag = qDyn * this.spec.wingAreaM2 * cl;
    const dragMag = qDyn * this.spec.wingAreaM2 * cd;

    const fLiftY = liftMag * Math.cos(alpha);
    const fLiftZ = liftMag * Math.sin(alpha);
    const fDragX = -dragMag * (vxB / speed);
    const fDragY = -dragMag * (vyB / speed);
    const fDragZ = -dragMag * (vzB / speed);
    const thrustMag =
      this.afterburner && this.throttleEff > 0.85
        ? this.spec.abThrustN * this.throttleEff
        : this.spec.dryThrustN * this.throttleEff;

    rotateToWorld(
      s,
      6,
      fDragX,
      fLiftY + fDragY,
      fLiftZ + fDragZ - thrustMag,
      this.tmpQ2,
      this.fWorld
    );

    out[0] = s[3];
    out[1] = s[4];
    out[2] = s[5];
    out[3] = this.fWorld[0] / this.spec.massKg;
    out[4] = this.fWorld[1] / this.spec.massKg - 9.80665;
    out[5] = this.fWorld[2] / this.spec.massKg;

    const pitchRate = s[10];
    const yawRate = s[11];
    const rollRate = s[12];
    const pitchMoment =
      qDyn * this.spec.wingAreaM2 * (-0.35 * alpha + 0.55 * pitchCtrl) -
      pitchRate * this.spec.iyy * 1.4;
    const yawMoment =
      qDyn * this.spec.wingAreaM2 * (-0.25 * beta + 0.25 * yawCtrl) -
      yawRate * this.spec.izz * 1.2;
    const rollMoment =
      qDyn * this.spec.wingAreaM2 * (0.45 * rollCtrl) - rollRate * this.spec.ixx * 1.6;

    out[10] = pitchMoment / this.spec.iyy;
    out[11] = yawMoment / this.spec.izz;
    out[12] = rollMoment / this.spec.ixx;

    const qw = s[6];
    const qx = s[7];
    const qy = s[8];
    const qz = s[9];
    out[6] = 0.5 * (-qx * rollRate - qy * yawRate - qz * pitchRate);
    out[7] = 0.5 * (qw * rollRate + qy * pitchRate - qz * yawRate);
    out[8] = 0.5 * (qw * yawRate - qx * pitchRate + qz * rollRate);
    out[9] = 0.5 * (qw * pitchRate + qx * yawRate - qy * rollRate);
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
    this.snapshot[16] = this.afterburner ? 1 : 0;
    this.snapshot[17] = this.spec.maxMach;
  }
}
