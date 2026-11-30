import type { MapStartPosition } from "./maps";

export const RESUPPLY_MIN_HEIGHT_AGL_M = 5;
export const RESUPPLY_MAX_HEIGHT_AGL_M = 250;
export const RESUPPLY_RADIUS_M = 250;
export const RESUPPLY_MAX_STALL_SPEED_RATIO = 1.75;

export class ResupplyPassDetector {
  private hasDepartedStartPoint = false;

  public reset(): void {
    this.hasDepartedStartPoint = false;
  }

  public check(
    snapshot: Float64Array,
    startPosition: MapStartPosition,
    groundHeightAt: (x: number, z: number) => number,
    stallSpeedMps: number
  ): boolean {
    const distance = Math.hypot(
      snapshot[0] - startPosition.x,
      snapshot[2] - startPosition.z
    );
    if (distance > RESUPPLY_RADIUS_M) {
      this.hasDepartedStartPoint = true;
      return false;
    }
    if (!this.hasDepartedStartPoint) return false;

    const heightAgl = snapshot[1] - groundHeightAt(snapshot[0], snapshot[2]);
    const isSlowLowPass =
      heightAgl >= RESUPPLY_MIN_HEIGHT_AGL_M &&
      heightAgl <= RESUPPLY_MAX_HEIGHT_AGL_M &&
      snapshot[10] <= stallSpeedMps * RESUPPLY_MAX_STALL_SPEED_RATIO;
    if (!isSlowLowPass) return false;

    this.hasDepartedStartPoint = false;
    return true;
  }
}
