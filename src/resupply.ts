import type { MapStartPosition } from "./world";
import { DEFAULT_MISSION } from "./mission";
import type { MissionConfig } from "./mission";

export type ResupplyMissionConfig = MissionConfig["resupply"];

export class ResupplyPassDetector {
  private hasDepartedStartPoint = false;

  constructor(private readonly config: ResupplyMissionConfig = DEFAULT_MISSION.resupply) {}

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
    if (distance > this.config.radiusM) {
      this.hasDepartedStartPoint = true;
      return false;
    }
    if (!this.hasDepartedStartPoint) return false;

    const heightAgl = snapshot[1] - groundHeightAt(snapshot[0], snapshot[2]);
    const isSlowLowPass =
      heightAgl >= this.config.minHeightAglM &&
      heightAgl <= this.config.maxHeightAglM &&
      snapshot[10] <= stallSpeedMps * this.config.maxStallSpeedRatio;
    if (!isSlowLowPass) return false;

    this.hasDepartedStartPoint = false;
    return true;
  }
}
