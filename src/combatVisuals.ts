import * as THREE from "three";
import type { CombatFrame } from "./combat";
import { Explosion } from "./explosion";

interface MissileVisual {
  group: THREE.Group;
  exhaustCore: THREE.Mesh;
  exhaustGlow: THREE.Mesh;
  exhaustPlume: THREE.Mesh;
  trail: THREE.Line;
  positions: THREE.Vector3[];
  buffer: Float32Array;
}

interface FlareVisual {
  core: THREE.Mesh;
  glow: THREE.Sprite;
  trail: THREE.Line;
  positions: THREE.Vector3[];
  buffer: Float32Array;
}

interface EnemyExplosionVisual {
  effect: Explosion;
}

function createFallbackEnemyJet(): THREE.Group {
  const jet = new THREE.Group();
  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: 0xc0392b,
    metalness: 0.35,
    roughness: 0.5,
    emissive: 0x3a0804,
  });
  const wingMaterial = new THREE.MeshStandardMaterial({
    color: 0x8f241d,
    metalness: 0.25,
    roughness: 0.55,
    emissive: 0x270504,
  });
  const fuselage = new THREE.Mesh(new THREE.ConeGeometry(0.8, 10, 8), bodyMaterial);
  fuselage.rotation.x = -Math.PI / 2;
  fuselage.position.z = -1;
  const spine = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.8, 8), bodyMaterial);
  spine.position.z = 1;
  const wings = new THREE.Mesh(new THREE.BoxGeometry(13, 0.24, 4), wingMaterial);
  wings.position.z = 1.6;
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.2, 2), wingMaterial);
  tail.position.set(0, 0.9, 4.2);
  jet.add(fuselage, spine, wings, tail);
  return jet;
}

export class CombatVisuals {
  public readonly group = new THREE.Group();

  private readonly enemyVisuals = new Map<string, THREE.Group>();
  private readonly enemyMarkers = new Map<string, THREE.LineSegments>();
  private readonly missileVisuals = new Map<string, MissileVisual>();
  private readonly flareVisuals = new Map<string, FlareVisual>();
  private readonly enemyExplosionVisuals = new Map<string, EnemyExplosionVisual>();
  private readonly enemyExplosionPool: Explosion[] = [];
  private readonly gunTracerGroup = new THREE.Group();
  private readonly gunTracerPositions = new Float32Array(181 * 6);
  private readonly gunTracers = new THREE.LineSegments(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: 0xffc45a, toneMapped: false })
  );
  private enemyModelTemplate: THREE.Group | null = null;
  private readonly lockMarkerMaterial = new THREE.LineBasicMaterial({
    color: 0x34d399,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  private readonly enemyMarkerMaterial = new THREE.LineBasicMaterial({
    color: 0x34d399,
    transparent: true,
    opacity: 0.8,
    depthTest: false,
    depthWrite: false,
  });
  private readonly markerGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-1, -1, 0), new THREE.Vector3(-0.45, -1, 0),
    new THREE.Vector3(-1, -1, 0), new THREE.Vector3(-1, -0.45, 0),
    new THREE.Vector3(1, -1, 0), new THREE.Vector3(0.45, -1, 0),
    new THREE.Vector3(1, -1, 0), new THREE.Vector3(1, -0.45, 0),
    new THREE.Vector3(-1, 1, 0), new THREE.Vector3(-0.45, 1, 0),
    new THREE.Vector3(-1, 1, 0), new THREE.Vector3(-1, 0.45, 0),
    new THREE.Vector3(1, 1, 0), new THREE.Vector3(0.45, 1, 0),
    new THREE.Vector3(1, 1, 0), new THREE.Vector3(1, 0.45, 0),
  ]);
  private readonly missileBodyGeometry = new THREE.CylinderGeometry(0.13, 0.18, 2.4, 8);
  private readonly missileNoseGeometry = new THREE.ConeGeometry(0.18, 0.65, 8);
  private readonly missileExhaustCoreGeometry = new THREE.SphereGeometry(0.48, 8, 6);
  private readonly missileExhaustGlowGeometry = new THREE.SphereGeometry(0.95, 8, 6);
  private readonly missileExhaustPlumeGeometry = new THREE.ConeGeometry(0.42, 1.8, 8);
  private readonly missileMaterial = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.7,
    roughness: 0.3,
    emissive: 0x1e293b,
  });
  private readonly exhaustMaterial = new THREE.MeshBasicMaterial({
    color: 0xffc857,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private readonly exhaustGlowMaterial = new THREE.MeshBasicMaterial({
    color: 0xff6726,
    transparent: true,
    opacity: 0.7,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private readonly exhaustPlumeMaterial = new THREE.MeshBasicMaterial({
    color: 0xff9b32,
    transparent: true,
    opacity: 0.85,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private readonly flareCoreGeometry = new THREE.SphereGeometry(0.55, 8, 8);
  private readonly flareCoreMaterial = new THREE.MeshBasicMaterial({
    color: 0xffc64a,
    toneMapped: false,
  });

  public setEnemyModel(model: THREE.Group): void {
    this.enemyModelTemplate = model;
  }

  constructor() {
    this.enemyExplosionPool.push(new Explosion());
    this.gunTracers.geometry.setAttribute(
      "position", new THREE.BufferAttribute(this.gunTracerPositions, 3)
    );
    this.gunTracers.frustumCulled = false;
    this.gunTracerGroup.add(this.gunTracers);
    this.group.add(this.gunTracerGroup);
  }

  private createEnemyJet(): THREE.Group {
    const jet = this.enemyModelTemplate?.clone(true) ?? createFallbackEnemyJet();
    const red = new THREE.Color(0x9f2525);
    jet.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const sourceMaterials = Array.isArray(object.material) ? object.material : [object.material];
      const materials = sourceMaterials.map((source) => {
        const material = source.clone();
        if (material instanceof THREE.MeshStandardMaterial || material instanceof THREE.MeshBasicMaterial) {
          material.color.lerp(red, 0.28);
        }
        if (material instanceof THREE.MeshStandardMaterial) {
          material.emissive.setHex(0x2a0505);
          material.emissiveIntensity = 0.35;
        }
        return material;
      });
      object.material = Array.isArray(object.material) ? materials : materials[0];
    });
    return jet;
  }

  public update(combat: CombatFrame, camera: THREE.Camera, deltaSeconds: number): void {
    const tracerCount = Math.min(combat.gunProjectiles.length, this.gunTracerPositions.length / 6);
    for (let i = 0; i < tracerCount; i++) {
      const projectile = combat.gunProjectiles[i];
      const offset = i * 6;
      this.gunTracerPositions[offset] = projectile.x;
      this.gunTracerPositions[offset + 1] = projectile.y;
      this.gunTracerPositions[offset + 2] = projectile.z;
      this.gunTracerPositions[offset + 3] = projectile.x - projectile.vx * 0.015;
      this.gunTracerPositions[offset + 4] = projectile.y - projectile.vy * 0.015;
      this.gunTracerPositions[offset + 5] = projectile.z - projectile.vz * 0.015;
    }
    this.gunTracers.geometry.getAttribute("position").needsUpdate = true;
    this.gunTracers.geometry.setDrawRange(0, tracerCount * 2);
    const activeEnemies = new Set(combat.enemies.map((enemy) => enemy.id));
    for (const [id, visual] of this.enemyVisuals) {
      if (activeEnemies.has(id)) continue;
      this.group.remove(visual);
      visual.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        if (!this.enemyModelTemplate) object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) material.dispose();
      });
      this.enemyVisuals.delete(id);
      const marker = this.enemyMarkers.get(id);
      if (marker) {
        this.group.remove(marker);
        this.enemyMarkers.delete(id);
      }
    }
    this.lockMarkerMaterial.color.setHex(combat.lockProgress >= 1 ? 0xfde047 : 0x34d399);
    this.lockMarkerMaterial.opacity = combat.lockProgress >= 1 ? 1 : 0.65 + Math.sin(performance.now() / 120) * 0.25;
    for (const enemy of combat.enemies) {
      let visual = this.enemyVisuals.get(enemy.id);
      if (!visual) {
        visual = this.createEnemyJet();
        this.enemyVisuals.set(enemy.id, visual);
        this.group.add(visual);
      }
      visual.position.set(enemy.x, enemy.y, enemy.z);
      visual.rotation.y = enemy.heading;
      visual.visible = true;

      let marker = this.enemyMarkers.get(enemy.id);
      if (!marker) {
        marker = new THREE.LineSegments(this.markerGeometry, this.enemyMarkerMaterial);
        marker.renderOrder = 10;
        this.enemyMarkers.set(enemy.id, marker);
        this.group.add(marker);
      }
      marker.material = enemy.id === combat.lockedTargetId ? this.lockMarkerMaterial : this.enemyMarkerMaterial;
      marker.position.set(enemy.x, enemy.y, enemy.z);
      marker.quaternion.copy(camera.quaternion);
      const markerSize = THREE.MathUtils.clamp(camera.position.distanceTo(marker.position) * 0.02, 16, 300);
      marker.scale.set(markerSize, markerSize, 1);
    }

    const activeMissiles = new Set(combat.missiles.map((missile) => missile.id));
    for (const [id, visual] of this.missileVisuals) {
      if (activeMissiles.has(id)) continue;
      this.group.remove(visual.group, visual.trail);
      visual.trail.geometry.dispose();
      const trailMaterials = Array.isArray(visual.trail.material)
        ? visual.trail.material
        : [visual.trail.material];
      for (const material of trailMaterials) material.dispose();
      this.missileVisuals.delete(id);
    }
    for (const missile of combat.missiles) {
      let visual = this.missileVisuals.get(missile.id);
      if (!visual) {
        const group = new THREE.Group();
        const body = new THREE.Mesh(this.missileBodyGeometry, this.missileMaterial);
        const nose = new THREE.Mesh(this.missileNoseGeometry, this.missileMaterial);
        body.rotation.x = -Math.PI / 2;
        nose.rotation.x = -Math.PI / 2;
        nose.position.z = -1.5;
        const exhaustCore = new THREE.Mesh(this.missileExhaustCoreGeometry, this.exhaustMaterial);
        exhaustCore.position.z = 1.3;
        const exhaustGlow = new THREE.Mesh(this.missileExhaustGlowGeometry, this.exhaustGlowMaterial);
        exhaustGlow.position.z = 1.4;
        const exhaustPlume = new THREE.Mesh(this.missileExhaustPlumeGeometry, this.exhaustPlumeMaterial);
        exhaustPlume.rotation.x = -Math.PI / 2;
        exhaustPlume.position.z = 2.15;
        group.add(body, nose, exhaustPlume, exhaustGlow, exhaustCore);
        const buffer = new Float32Array(20 * 3);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(buffer, 3));
        const material = new THREE.LineBasicMaterial({
          color: missile.team === "enemy" ? 0xff5238 : 0x9fe8ff,
          transparent: true,
          opacity: 0.5,
        });
        const trail = new THREE.Line(geometry, material);
        visual = { group, exhaustCore, exhaustGlow, exhaustPlume, trail, positions: [], buffer };
        this.missileVisuals.set(missile.id, visual);
        this.group.add(group, trail);
      }
      visual.group.position.set(missile.x, missile.y, missile.z);
      const direction = new THREE.Vector3(missile.vx, missile.vy, missile.vz).normalize();
      visual.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), direction);
      const exhaustPulse = 0.9 + Math.sin(performance.now() * 0.035) * 0.18;
      visual.exhaustCore.scale.setScalar(exhaustPulse);
      visual.exhaustGlow.scale.setScalar(0.95 + exhaustPulse * 0.2);
      visual.exhaustPlume.scale.set(1, exhaustPulse, 1);
      visual.positions.push(new THREE.Vector3(missile.x, missile.y, missile.z));
      if (visual.positions.length > visual.buffer.length / 3) visual.positions.shift();
      const offset = (visual.buffer.length / 3 - visual.positions.length) * 3;
      for (let i = 0; i < visual.positions.length; i++) {
        const position = visual.positions[i];
        visual.buffer[offset + i * 3] = position.x;
        visual.buffer[offset + i * 3 + 1] = position.y;
        visual.buffer[offset + i * 3 + 2] = position.z;
      }
      const positionAttribute = visual.trail.geometry.getAttribute("position") as THREE.BufferAttribute;
      positionAttribute.needsUpdate = true;
      visual.trail.geometry.setDrawRange(offset / 3, visual.positions.length);
    }

    const activeFlares = new Set(combat.flareEffects.map((flare) => flare.id));
    for (const [id, visual] of this.flareVisuals) {
      if (activeFlares.has(id)) continue;
      this.group.remove(visual.core, visual.glow, visual.trail);
      visual.glow.material.dispose();
      visual.trail.geometry.dispose();
      const trailMaterials = Array.isArray(visual.trail.material)
        ? visual.trail.material
        : [visual.trail.material];
      for (const material of trailMaterials) material.dispose();
      this.flareVisuals.delete(id);
    }
    for (const flare of combat.flareEffects) {
      let visual = this.flareVisuals.get(flare.id);
      if (!visual) {
        const core = new THREE.Mesh(this.flareCoreGeometry, this.flareCoreMaterial);
        const glowMaterial = new THREE.SpriteMaterial({
          color: 0xff7b22,
          transparent: true,
          opacity: 0.8,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        });
        const glow = new THREE.Sprite(glowMaterial);
        const buffer = new Float32Array(20 * 3);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(buffer, 3));
        const trail = new THREE.Line(
          geometry,
          new THREE.LineBasicMaterial({
            color: 0xffa52f,
            transparent: true,
            opacity: 0.72,
            depthWrite: false,
          })
        );
        visual = { core, glow, trail, positions: [], buffer };
        this.flareVisuals.set(flare.id, visual);
        this.group.add(core, glow, trail);
      }

      const position = new THREE.Vector3(flare.x, flare.y, flare.z);
      visual.core.position.copy(position);
      visual.glow.position.copy(position);
      const fade = Math.max(0.15, 1 - flare.age / 6);
      visual.glow.material.opacity = 0.8 * fade;
      visual.glow.scale.setScalar(4 + Math.sin(flare.age * 20) * 0.5);
      visual.core.scale.setScalar(0.8 + fade * 0.4);
      visual.positions.push(position.clone());
      if (visual.positions.length > visual.buffer.length / 3) visual.positions.shift();
      const offset = (visual.buffer.length / 3 - visual.positions.length) * 3;
      for (let i = 0; i < visual.positions.length; i++) {
        const point = visual.positions[i];
        visual.buffer[offset + i * 3] = point.x;
        visual.buffer[offset + i * 3 + 1] = point.y;
        visual.buffer[offset + i * 3 + 2] = point.z;
      }
      const positionAttribute = visual.trail.geometry.getAttribute("position") as THREE.BufferAttribute;
      positionAttribute.needsUpdate = true;
      visual.trail.geometry.setDrawRange(offset / 3, visual.positions.length);
    }

    const activeExplosions = new Set(combat.enemyExplosions.map((explosion) => explosion.id));
    for (const [id, visual] of this.enemyExplosionVisuals) {
      if (activeExplosions.has(id)) continue;
      this.group.remove(visual.effect.group);
      visual.effect.reset();
      this.enemyExplosionPool.push(visual.effect);
      this.enemyExplosionVisuals.delete(id);
    }
    for (const explosion of combat.enemyExplosions) {
      let visual = this.enemyExplosionVisuals.get(explosion.id);
      if (!visual) {
        const effect = this.enemyExplosionPool.pop() ?? new Explosion();
        effect.start(explosion.x, explosion.y, explosion.z, 18.9);
        visual = { effect };
        this.enemyExplosionVisuals.set(explosion.id, visual);
        this.group.add(effect.group);
      }
      visual.effect.update(deltaSeconds);
    }
  }
}
