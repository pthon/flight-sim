import type { Point3 } from "./crash";

export interface TerrainGrid {
  size: number;
  segments: number;
  heights: Float32Array;
}

export interface BuildingBounds {
  min: Point3;
  max: Point3;
}

const AXES = ["x", "y", "z"] as const;

export function terrainHeight(terrain: TerrainGrid | undefined, x: number, z: number): number | undefined {
  if (!terrain || Math.abs(x) > terrain.size / 2 || Math.abs(z) > terrain.size / 2) return undefined;
  const step = terrain.size / terrain.segments;
  const gx = (x + terrain.size / 2) / step;
  const gz = (z + terrain.size / 2) / step;
  const col = Math.min(Math.floor(gx), terrain.segments - 1);
  const row = Math.min(Math.floor(gz), terrain.segments - 1);
  const fx = gx - col;
  const fz = gz - row;
  const stride = terrain.segments + 1;
  const a = terrain.heights[row * stride + col];
  const b = terrain.heights[(row + 1) * stride + col];
  const d = terrain.heights[row * stride + col + 1];
  const c = terrain.heights[(row + 1) * stride + col + 1];
  return fx + fz <= 1
    ? a + (d - a) * fx + (b - a) * fz
    : c + (b - c) * (1 - fx) + (d - c) * (1 - fz);
}

export function intersectsBuilding(
  buildings: readonly BuildingBounds[], start: Point3, end: Point3, radius: number
): boolean {
  for (const building of buildings) {
    let first = 0;
    let last = 1;
    for (const axis of AXES) {
      const origin = start[axis];
      const delta = end[axis] - origin;
      const min = building.min[axis] - radius;
      const max = building.max[axis] + radius;
      if (delta === 0) {
        if (origin < min || origin > max) { first = 1; last = 0; break; }
      } else {
        const a = (min - origin) / delta;
        const b = (max - origin) / delta;
        first = Math.max(first, Math.min(a, b));
        last = Math.min(last, Math.max(a, b));
        if (first > last) break;
      }
    }
    if (first <= last) return true;
  }
  return false;
}
