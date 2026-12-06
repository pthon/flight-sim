export interface NormalizedFlightControls {
  pitch: number;
  roll: number;
  yaw: number;
}

export function normalizeFlightControl(value: number): number {
  return Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
}

export function normalizeFlightControls(
  controls: NormalizedFlightControls,
  out: NormalizedFlightControls = { pitch: 0, roll: 0, yaw: 0 }
): NormalizedFlightControls {
  out.pitch = normalizeFlightControl(controls.pitch);
  out.roll = normalizeFlightControl(controls.roll);
  out.yaw = normalizeFlightControl(controls.yaw);
  return out;
}
