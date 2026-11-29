export interface NormalizedFlightControls {
  pitch: number;
  roll: number;
  yaw: number;
}

export function normalizeFlightControls(controls: NormalizedFlightControls): NormalizedFlightControls {
  const normalize = (value: number): number =>
    Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
  return {
    pitch: normalize(controls.pitch),
    roll: normalize(controls.roll),
    yaw: normalize(controls.yaw),
  };
}
