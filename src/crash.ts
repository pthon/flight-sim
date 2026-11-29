import * as THREE from "three";

export interface CollisionWorld {
  groundHeight(x: number, z: number): number;
  hitsBuilding(start: THREE.Vector3, end: THREE.Vector3, radius: number): boolean;
  isWater(x: number, z: number): boolean;
}

export type ContactResult = "none" | "landed" | "crash";

export class CrashDetector {
  private airborne = false;
  private readonly start = new THREE.Vector3();
  private readonly end = new THREE.Vector3();
  private readonly orientation = new THREE.Quaternion();
  private readonly angles = new THREE.Euler(0, 0, 0, "YXZ");

  public reset(snapshot: Float64Array): void {
    this.airborne = snapshot[1] > 2.05;
  }

  public check(
    previous: Float64Array, current: Float64Array, world: CollisionWorld,
    radius: number, impactVerticalSpeed: number
  ): ContactResult {
    this.start.set(previous[0], previous[1], previous[2]);
    this.end.set(current[0], current[1], current[2]);
    if (world.hitsBuilding(this.start, this.end, radius)) return "crash";

    const steps = Math.max(1, Math.ceil(this.start.distanceTo(this.end) / 10));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = THREE.MathUtils.lerp(this.start.x, this.end.x, t);
      const y = THREE.MathUtils.lerp(this.start.y, this.end.y, t);
      const z = THREE.MathUtils.lerp(this.start.z, this.end.z, t);
      const height = world.groundHeight(x, z);
      if (y > height + 2.05) this.airborne = true;
      if (y <= height + 2) {
        if (world.isWater(x, z)) return "crash";
        if (this.airborne) {
          this.orientation.set(current[7], current[8], current[9], current[6]).normalize();
          this.angles.setFromQuaternion(this.orientation);
          if (impactVerticalSpeed < -5 || Math.abs(this.angles.x) > THREE.MathUtils.degToRad(20) ||
              Math.abs(this.angles.z) > THREE.MathUtils.degToRad(15)) return "crash";
          this.airborne = false;
          return "landed";
        }
      }
    }
    return "none";
  }
}
