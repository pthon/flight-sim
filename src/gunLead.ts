import {
  GUN_LIFETIME_SEC, GUN_MUZZLE_OFFSET_M, GUN_MUZZLE_SPEED_MPS, integrateGunProjectile,
} from "./combat";
import type { CombatContact, CombatProjectile } from "./combat";

export interface GunLead {
  x: number;
  y: number;
  z: number;
  time: number;
}

export function calculateGunLead(snapshot: Float64Array, target: CombatContact): GunLead | null {
  const rx = target.x - snapshot[0];
  const ry = target.y - snapshot[1];
  const rz = target.z - snapshot[2];
  const vx = target.vx - snapshot[3];
  const vy = target.vy - snapshot[4];
  const vz = target.vz - snapshot[5];
  const distance = Math.hypot(rx, ry, rz);
  if (distance < 1) return null;

  const a = vx * vx + vy * vy + vz * vz - GUN_MUZZLE_SPEED_MPS ** 2;
  const b = 2 * (rx * vx + ry * vy + rz * vz);
  const c = distance * distance;
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return null;
  const roots = Math.abs(a) < 1e-8
    ? (Math.abs(b) > 1e-8 ? [-c / b] : [])
    : [(-b - Math.sqrt(discriminant)) / (2 * a), (-b + Math.sqrt(discriminant)) / (2 * a)];
  let time = Math.min(...roots.filter((root) => root > 0));
  if (!Number.isFinite(time) || time > GUN_LIFETIME_SEC) return null;

  let dx = rx + vx * time;
  let dy = ry + vy * time;
  let dz = rz + vz * time;
  let length = Math.hypot(dx, dy, dz);
  dx /= length;
  dy /= length;
  dz /= length;

  for (let iteration = 0; iteration < 12; iteration++) {
    const projectile: CombatProjectile = {
      x: snapshot[0] + dx * GUN_MUZZLE_OFFSET_M,
      y: snapshot[1] + dy * GUN_MUZZLE_OFFSET_M,
      z: snapshot[2] + dz * GUN_MUZZLE_OFFSET_M,
      vx: snapshot[3] + dx * GUN_MUZZLE_SPEED_MPS,
      vy: snapshot[4] + dy * GUN_MUZZLE_SPEED_MPS,
      vz: snapshot[5] + dz * GUN_MUZZLE_SPEED_MPS,
      age: 0,
    };
    const step = 1 / 120;
    while (projectile.age < time - 1e-10) {
      integrateGunProjectile(projectile, Math.min(step, time - projectile.age));
    }

    const ex = target.x + target.vx * time - projectile.x;
    const ey = target.y + target.vy * time - projectile.y;
    const ez = target.z + target.vz * time - projectile.z;
    if (Math.hypot(ex, ey, ez) < 1) return { x: dx, y: dy, z: dz, time };
    const along = ex * dx + ey * dy + ez * dz;
    const closingSpeed =
      (projectile.vx - target.vx) * dx +
      (projectile.vy - target.vy) * dy +
      (projectile.vz - target.vz) * dz;
    if (closingSpeed <= 0) return null;
    const aimDistance = Math.max(1, GUN_MUZZLE_SPEED_MPS * time);
    dx += (ex - along * dx) / aimDistance;
    dy += (ey - along * dy) / aimDistance;
    dz += (ez - along * dz) / aimDistance;
    length = Math.hypot(dx, dy, dz);
    dx /= length;
    dy /= length;
    dz /= length;
    time += along / closingSpeed;
    if (time <= 0 || time > GUN_LIFETIME_SEC) return null;
  }
  return null;
}
