export interface Point3 {
  x: number;
  y: number;
  z: number;
}
export interface CollisionWorld {
  groundHeight(x: number, z: number): number;
  hitsBuilding(start: Point3, end: Point3, radius: number): boolean;
  isWater(x: number, z: number): boolean;
  isOnCarrierDeck?(x: number, z: number): boolean;
}

export type ContactResult = "none" | "landed" | "crash";

export const MAX_LANDING_DESCENT_MPS = 5;
export const MAX_LANDING_PITCH_DEG = 20;
export const MAX_LANDING_BANK_DEG = 15;

export function landingAttitude(snapshot: Float64Array): { pitch: number; bank: number } {
  const length = Math.hypot(snapshot[6], snapshot[7], snapshot[8], snapshot[9]);
  const w = length === 0 ? 1 : snapshot[6] / length;
  const qx = length === 0 ? 0 : snapshot[7] / length;
  const qy = length === 0 ? 0 : snapshot[8] / length;
  const qz = length === 0 ? 0 : snapshot[9] / length;
  const m23 = 2 * (qy * qz - qx * w);
  return {
    pitch: Math.asin(-Math.max(-1, Math.min(1, m23))) * 180 / Math.PI,
    bank: (Math.abs(m23) < 0.9999999
      ? Math.atan2(2 * (qx * qy + qz * w), 1 - 2 * (qx * qx + qz * qz))
      : 0) * 180 / Math.PI,
  };
}

export class CrashDetector {
  private airborne = false;
  public reason: string | undefined;
  private readonly start: Point3 = { x: 0, y: 0, z: 0 };
  private readonly end: Point3 = { x: 0, y: 0, z: 0 };

  public reset(snapshot: Float64Array): void {
    this.airborne = snapshot[1] > 2.05;
    this.reason = undefined;
  }

  public check(
    previous: Float64Array, current: Float64Array, world: CollisionWorld,
    radius: number, impactVerticalSpeed: number
  ): ContactResult {
    this.start.x = previous[0]; this.start.y = previous[1]; this.start.z = previous[2];
    this.end.x = current[0]; this.end.y = current[1]; this.end.z = current[2];
    this.reason = undefined;
    if (world.hitsBuilding(this.start, this.end, radius)) {
      this.reason = "BUILDING COLLISION";
      return "crash";
    }

    const steps = Math.max(1, Math.ceil(Math.hypot(
      this.end.x - this.start.x, this.end.y - this.start.y, this.end.z - this.start.z
    ) / 10));
    let previousOnDeck = false;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = this.start.x + (this.end.x - this.start.x) * t;
      const y = this.start.y + (this.end.y - this.start.y) * t;
      const z = this.start.z + (this.end.z - this.start.z) * t;
      const height = world.groundHeight(x, z);
      const onDeck = world.isOnCarrierDeck?.(x, z) ?? false;
      if (onDeck && !previousOnDeck) {
        let edgeT = t;
        if (i > 0) {
          let outsideT = (i - 1) / steps;
          let insideT = t;
          for (let j = 0; j < 20; j++) {
            const mid = (outsideT + insideT) / 2;
            const midX = this.start.x + (this.end.x - this.start.x) * mid;
            const midZ = this.start.z + (this.end.z - this.start.z) * mid;
            if (world.isOnCarrierDeck!(midX, midZ)) insideT = mid;
            else outsideT = mid;
          }
          edgeT = insideT;
        }
        const edgeY = this.start.y + (this.end.y - this.start.y) * edgeT;
        if (edgeY < height + 2 - 0.001) {
          this.reason = "STRUCK CARRIER BELOW DECK";
          return "crash";
        }
      }
      previousOnDeck = onDeck;
      if (y > height + 2.05) this.airborne = true;
      if (y <= height + 2) {
        if (world.isWater(x, z)) {
          this.reason = "WATER IMPACT";
          return "crash";
        }
        if (this.airborne) {
          const { pitch, bank } = landingAttitude(current);
          const failures: string[] = [];
          if (impactVerticalSpeed < -MAX_LANDING_DESCENT_MPS)
            failures.push(`DESCENT ${(-impactVerticalSpeed).toFixed(2)} M/S (MAX ${MAX_LANDING_DESCENT_MPS})`);
          if (Math.abs(pitch) > MAX_LANDING_PITCH_DEG)
            failures.push(`PITCH ${pitch.toFixed(2)}° (MAX ±${MAX_LANDING_PITCH_DEG}°)`);
          if (Math.abs(bank) > MAX_LANDING_BANK_DEG)
            failures.push(`BANK ${bank.toFixed(2)}° (MAX ±${MAX_LANDING_BANK_DEG}°)`);
          if (failures.length) {
            this.reason = failures.join(" | ");
            return "crash";
          }
          this.airborne = false;
          return "landed";
        }
      }
    }
    return "none";
  }
}
