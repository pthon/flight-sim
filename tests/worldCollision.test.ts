import { expect, test } from "bun:test";
import { intersectsBuilding, terrainHeight } from "../src/worldCollision";

test("terrain interpolation matches each triangle and handles map edges", () => {
  const terrain = { size: 2, segments: 1, heights: new Float32Array([0, 2, 4, 8]) };
  expect(terrainHeight(terrain, -0.5, -0.5)).toBeCloseTo(1.5);
  expect(terrainHeight(terrain, 0.5, 0.5)).toBeCloseTo(5.5);
  expect(terrainHeight(terrain, 1, 1)).toBe(8);
  expect(terrainHeight(terrain, 2, 0)).toBeUndefined();
});

test("building collision checks swept, stationary and expanded paths", () => {
  const buildings = [{ min: { x: 0, y: 0, z: 0 }, max: { x: 2, y: 2, z: 2 } }];
  const point = (x: number, y: number, z: number) => ({ x, y, z });
  expect(intersectsBuilding(buildings, point(-1, 1, 1), point(3, 1, 1), 0)).toBe(true);
  expect(intersectsBuilding(buildings, point(1, 1, 1), point(1, 1, 1), 0)).toBe(true);
  expect(intersectsBuilding(buildings, point(-1, 3, 1), point(3, 3, 1), 0)).toBe(false);
  expect(intersectsBuilding(buildings, point(-1, 3, 1), point(3, 3, 1), 1)).toBe(true);
});
