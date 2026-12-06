export interface Point3 {
  x: number;
  y: number;
  z: number;
}
export interface CollisionWorld {
  groundHeight(x: number, z: number): number;
  hitsBuilding(start: Point3, end: Point3, radius: number): boolean;
  isWater(x: number, z: number): boolean;
}

export type ContactResult = "none" | "landed" | "crash";

export class CrashDetector {
  private airborne = false;
  private readonly start: Point3 = { x: 0, y: 0, z: 0 };
  private readonly end: Point3 = { x: 0, y: 0, z: 0 };

  public reset(snapshot: Float64Array): void {
    this.airborne = snapshot[1] > 2.05;
  }

  public check(
    previous: Float64Array, current: Float64Array, world: CollisionWorld,
    radius: number, impactVerticalSpeed: number
  ): ContactResult {
    this.start.x = previous[0]; this.start.y = previous[1]; this.start.z = previous[2];
    this.end.x = current[0]; this.end.y = current[1]; this.end.z = current[2];
    if (world.hitsBuilding(this.start, this.end, radius)) return "crash";

    const steps = Math.max(1, Math.ceil(Math.hypot(
      this.end.x - this.start.x, this.end.y - this.start.y, this.end.z - this.start.z
    ) / 10));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = this.start.x + (this.end.x - this.start.x) * t;
      const y = this.start.y + (this.end.y - this.start.y) * t;
      const z = this.start.z + (this.end.z - this.start.z) * t;
      const height = world.groundHeight(x, z);
      if (y > height + 2.05) this.airborne = true;
      if (y <= height + 2) {
        if (world.isWater(x, z)) return "crash";
        if (this.airborne) {
          const length = Math.hypot(current[6], current[7], current[8], current[9]);
          const w = length === 0 ? 1 : current[6] / length;
          const qx = length === 0 ? 0 : current[7] / length;
          const qy = length === 0 ? 0 : current[8] / length;
          const qz = length === 0 ? 0 : current[9] / length;
          const m23 = 2 * (qy * qz - qx * w);
          const pitch = Math.asin(-Math.max(-1, Math.min(1, m23)));
          const bank = Math.abs(m23) < 0.9999999
            ? Math.atan2(2 * (qx * qy + qz * w), 1 - 2 * (qx * qx + qz * qz))
            : 0;
          if (impactVerticalSpeed < -5 || Math.abs(pitch) > 20 * Math.PI / 180 ||
              Math.abs(bank) > 15 * Math.PI / 180) return "crash";
          this.airborne = false;
          return "landed";
        }
      }
    }
    return "none";
  }
}
