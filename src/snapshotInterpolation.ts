import { Quaternion } from "three";
import { SNAPSHOT_LEN } from "./sim";

export class SnapshotInterpolator {
  private readonly snapshot = new Float64Array(SNAPSHOT_LEN);
  private readonly previousOrientation = new Quaternion();
  private readonly currentOrientation = new Quaternion();

  public interpolate(previous: Float64Array, current: Float64Array, alpha: number): Float64Array {
    const t = Math.max(0, Math.min(1, alpha));
    for (let i = 0; i < SNAPSHOT_LEN; i++) {
      if (i >= 6 && i <= 9) continue;
      if (i === 16 || i === 17) {
        this.snapshot[i] = t < 0.5 ? previous[i] : current[i];
      } else {
        this.snapshot[i] = previous[i] + (current[i] - previous[i]) * t;
      }
    }

    this.previousOrientation.set(previous[7], previous[8], previous[9], previous[6]).normalize();
    this.currentOrientation.set(current[7], current[8], current[9], current[6]).normalize();
    this.previousOrientation.slerp(this.currentOrientation, t);
    this.snapshot[6] = this.previousOrientation.w;
    this.snapshot[7] = this.previousOrientation.x;
    this.snapshot[8] = this.previousOrientation.y;
    this.snapshot[9] = this.previousOrientation.z;
    return this.snapshot;
  }
}
