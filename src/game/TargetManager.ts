import * as THREE from 'three';

interface TargetEntity {
  mesh: THREE.Mesh;
  hp: number;
  maxHp: number;
  velocity: THREE.Vector3;
  hitFlashTimer: number;
  bobPhase: number;
}

export interface HitOutcome {
  hit: boolean;
  destroyed: boolean;
}

export class TargetManager {
  private readonly targets: TargetEntity[] = [];
  private readonly scene: THREE.Scene;
  private readonly mapHalfSize: number;
  private readonly targetCount = 5;

  private readonly targetGeo = new THREE.BoxGeometry(1.0, 1.6, 1.0);
  private readonly targetRadius = 0.55;
  private readonly targetHeight = 1.6;
  private readonly baseColor = new THREE.Color(0xef4444);
  private readonly damagedColor = new THREE.Color(0xdc2626);
  private readonly flashColor = new THREE.Color(0xffffff);

  private readonly tempBox = new THREE.Box3();
  private readonly tempMin = new THREE.Vector3();
  private readonly tempMax = new THREE.Vector3();
  private readonly toPlayer = new THREE.Vector3();

  constructor(scene: THREE.Scene, mapHalfSize: number) {
    this.scene = scene;
    this.mapHalfSize = mapHalfSize;
  }

  public init(colliders: THREE.Box3[], playerPos: THREE.Vector3): void {
    this.clear();
    for (let i = 0; i < this.targetCount; i++) {
      this.spawnTarget(colliders, playerPos);
    }
  }

  public clear(): void {
    for (const t of this.targets) {
      this.scene.remove(t.mesh);
      (t.mesh.material as THREE.Material).dispose();
    }
    this.targets.length = 0;
  }

  public getMeshes(): THREE.Object3D[] {
    return this.targets.map((t) => t.mesh);
  }

  private createTargetMesh(): THREE.Mesh {
    const mat = new THREE.MeshStandardMaterial({
      color: this.baseColor.clone(),
      roughness: 0.45,
      metalness: 0.15,
    });
    const mesh = new THREE.Mesh(this.targetGeo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    // Bright bullseye band on front & back for visual readability
    const bandGeo = new THREE.BoxGeometry(1.03, 0.24, 1.03);
    const bandMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      roughness: 0.4,
      emissive: 0xfacc15,
      emissiveIntensity: 0.2,
    });
    const band = new THREE.Mesh(bandGeo, bandMat);
    band.position.y = 0.35;
    mesh.add(band);

    return mesh;
  }

  private findSpawnPosition(colliders: THREE.Box3[], playerPos: THREE.Vector3): THREE.Vector3 {
    const margin = 2.2;
    const range = (this.mapHalfSize - margin) * 2;

    for (let attempt = 0; attempt < 40; attempt++) {
      const x = (Math.random() - 0.5) * range;
      const z = (Math.random() - 0.5) * range;

      // Keep fair distance from player
      const dx = x - playerPos.x;
      const dz = z - playerPos.z;
      if (dx * dx + dz * dz < 36) continue;

      this.tempMin.set(x - this.targetRadius, 0.1, z - this.targetRadius);
      this.tempMax.set(x + this.targetRadius, this.targetHeight, z + this.targetRadius);
      this.tempBox.set(this.tempMin, this.tempMax);

      let blocked = false;
      for (const box of colliders) {
        if (this.tempBox.intersectsBox(box)) {
          blocked = true;
          break;
        }
      }
      if (!blocked) {
        return new THREE.Vector3(x, this.targetHeight / 2, z);
      }
    }

    // Fallback safe spot
    return new THREE.Vector3(0, this.targetHeight / 2, -14);
  }

  private spawnTarget(colliders: THREE.Box3[], playerPos: THREE.Vector3): void {
    const mesh = this.createTargetMesh();
    const pos = this.findSpawnPosition(colliders, playerPos);
    mesh.position.copy(pos);

    const angle = Math.random() * Math.PI * 2;
    const speed = 1.8 + Math.random() * 1.1;
    const velocity = new THREE.Vector3(Math.cos(angle) * speed, 0, Math.sin(angle) * speed);

    this.scene.add(mesh);
    this.targets.push({
      mesh,
      hp: 3,
      maxHp: 3,
      velocity,
      hitFlashTimer: 0,
      bobPhase: Math.random() * Math.PI * 2,
    });
  }

  public handleHit(
    hitMesh: THREE.Object3D,
    colliders: THREE.Box3[],
    playerPos: THREE.Vector3
  ): HitOutcome {
    const index = this.targets.findIndex((t) => t.mesh === hitMesh);
    if (index === -1) return { hit: false, destroyed: false };

    const target = this.targets[index];
    target.hp -= 1;
    target.hitFlashTimer = 0.1;

    if (target.hp <= 0) {
      this.scene.remove(target.mesh);
      (target.mesh.material as THREE.Material).dispose();
      this.targets.splice(index, 1);

      // Respawn immediately at a new random location
      this.spawnTarget(colliders, playerPos);
      return { hit: true, destroyed: true };
    }

    return { hit: true, destroyed: false };
  }

  public update(
    dt: number,
    colliders: THREE.Box3[],
    playerPos: THREE.Vector3
  ): number {
    let contactDamage = 0;
    const limit = this.mapHalfSize - this.targetRadius - 0.3;

    for (const target of this.targets) {
      // Subtle steering toward player mixed with patrol velocity
      this.toPlayer.subVectors(playerPos, target.mesh.position);
      this.toPlayer.y = 0;
      const dist = this.toPlayer.length();

      if (dist > 0.001 && dist < 14) {
        this.toPlayer.normalize();
        target.velocity.lerp(this.toPlayer.multiplyScalar(2.3), dt * 0.65);
      }

      // Move X and bounce on walls/colliders
      const prevX = target.mesh.position.x;
      target.mesh.position.x += target.velocity.x * dt;
      if (Math.abs(target.mesh.position.x) > limit || this.collides(target.mesh.position, colliders)) {
        target.mesh.position.x = prevX;
        target.velocity.x *= -1;
      }

      // Move Z and bounce on walls/colliders
      const prevZ = target.mesh.position.z;
      target.mesh.position.z += target.velocity.z * dt;
      if (Math.abs(target.mesh.position.z) > limit || this.collides(target.mesh.position, colliders)) {
        target.mesh.position.z = prevZ;
        target.velocity.z *= -1;
      }

      // Gentle vertical hover bobbing
      target.bobPhase += dt * 3.5;
      target.mesh.position.y = this.targetHeight / 2 + Math.sin(target.bobPhase) * 0.06;

      // Hit flash visual
      const mat = target.mesh.material as THREE.MeshStandardMaterial;
      if (target.hitFlashTimer > 0) {
        target.hitFlashTimer -= dt;
        mat.color.copy(this.flashColor);
        target.mesh.scale.setScalar(1.08);
      } else {
        const hpRatio = target.hp / target.maxHp;
        mat.color.copy(this.damagedColor).lerp(this.baseColor, hpRatio);
        target.mesh.scale.setScalar(1.0);
      }

      // Player contact damage check
      const dx = target.mesh.position.x - playerPos.x;
      const dz = target.mesh.position.z - playerPos.z;
      if (dx * dx + dz * dz < 1.35 * 1.35 && playerPos.y < 1.5) {
        contactDamage = 15;
        // Knock target back slightly
        target.velocity.negate();
      }
    }

    return contactDamage;
  }

  private collides(pos: THREE.Vector3, colliders: THREE.Box3[]): boolean {
    this.tempMin.set(pos.x - this.targetRadius, 0.1, pos.z - this.targetRadius);
    this.tempMax.set(pos.x + this.targetRadius, this.targetHeight, pos.z + this.targetRadius);
    this.tempBox.set(this.tempMin, this.tempMax);

    for (const box of colliders) {
      if (this.tempBox.intersectsBox(box)) return true;
    }
    return false;
  }
}
