export type MapPresetId = "ocean" | "island" | "manhattan" | "moon" | "carrier";

export interface MapStartPosition {
  x: number;
  z: number;
  groundHeight: number;
  headingRad?: number;
}

export interface CarrierPose {
  x: number;
  z: number;
  heading: number;
  velocityX: number;
  velocityZ: number;
  angularVelocity: number;
}

export interface CarrierMotion {
  previous: CarrierPose;
  current: CarrierPose;
}
