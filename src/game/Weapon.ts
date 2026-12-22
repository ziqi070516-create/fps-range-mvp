import * as THREE from 'three';

export interface FireResult {
  fired: boolean;
  hitTargetMesh: THREE.Object3D | null;
  hitPoint: THREE.Vector3 | null;
}

export class Weapon {
  public ammo = 30;
  public readonly maxAmmo = 30;
  public isReloading = false;

  private readonly gunGroup = new THREE.Group();
  private readonly basePos = new THREE.Vector3(0.28, -0.25, -0.48);
  private readonly muzzleMesh: THREE.Mesh;
  private readonly muzzleLight: THREE.PointLight;
  private readonly raycaster = new THREE.Raycaster();
  private readonly centerNDC = new THREE.Vector2(0, 0);

  private recoilZ = 0;
  private recoilPitch = 0;
  private muzzleTimer = 0;
  private fireCooldown = 0;
  private reloadTimer = 0;
  private readonly reloadDuration = 1.25;
  private readonly fireInterval = 0.11;

  private readonly scene: THREE.Scene;
  private readonly impacts: Array<{ mesh: THREE.Mesh; life: number }> = [];
  private readonly impactGeo = new THREE.SphereGeometry(0.055, 8, 8);

  constructor(camera: THREE.PerspectiveCamera, scene: THREE.Scene) {
    this.scene = scene;
    this.gunGroup.position.copy(this.basePos);

    const { muzzleMesh, muzzleLight } = this.buildGunModel();
    this.muzzleMesh = muzzleMesh;
    this.muzzleLight = muzzleLight;

    camera.add(this.gunGroup);
  }

  private buildGunModel(): { muzzleMesh: THREE.Mesh; muzzleLight: THREE.PointLight } {
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.45,
      metalness: 0.65,
    });
    const slideMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.35,
      metalness: 0.75,
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.6,
      metalness: 0.5,
    });
    const sightMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

    // Main receiver
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.1, 0.36), bodyMat);
    receiver.position.set(0, 0, 0);
    this.gunGroup.add(receiver);

    // Upper rail / slide
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.04, 0.38), slideMat);
    slide.position.set(0, 0.065, -0.01);
    this.gunGroup.add(slide);

    // Glowing rear sight dot
    const sight = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.016, 0.012), sightMat);
    sight.position.set(0, 0.095, 0.14);
    this.gunGroup.add(sight);

    // Barrel
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.28, 12), darkMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.04, -0.3);
    this.gunGroup.add(barrel);

    // Handguard
    const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.065, 0.18), darkMat);
    handguard.position.set(0, 0.025, -0.24);
    this.gunGroup.add(handguard);

    // Grip
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.14, 0.08), darkMat);
    grip.position.set(0, -0.09, 0.09);
    grip.rotation.x = 0.22;
    this.gunGroup.add(grip);

    // Magazine
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.15, 0.075), slideMat);
    mag.position.set(0, -0.1, -0.05);
    mag.rotation.x = -0.12;
    this.gunGroup.add(mag);

    // Muzzle flash
    const flashGeo = new THREE.OctahedronGeometry(0.065, 0);
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xffb703,
      transparent: true,
      opacity: 0.92,
    });
    const muzzleMesh = new THREE.Mesh(flashGeo, flashMat);
    muzzleMesh.position.set(0, 0.04, -0.47);
    muzzleMesh.scale.set(1, 1, 1.8);
    muzzleMesh.visible = false;
    this.gunGroup.add(muzzleMesh);

    const muzzleLight = new THREE.PointLight(0xffaa33, 0, 5);
    muzzleLight.position.set(0, 0.05, -0.5);
    this.gunGroup.add(muzzleLight);

    return { muzzleMesh, muzzleLight };
  }

  public startReload(): boolean {
    if (this.isReloading || this.ammo >= this.maxAmmo) return false;
    this.isReloading = true;
    this.reloadTimer = this.reloadDuration;
    return true;
  }

  public reset(): void {
    this.ammo = this.maxAmmo;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.fireCooldown = 0;
    this.recoilZ = 0;
    this.recoilPitch = 0;
    this.muzzleTimer = 0;
    this.muzzleMesh.visible = false;
    this.muzzleLight.intensity = 0;
    this.gunGroup.position.copy(this.basePos);
    this.gunGroup.rotation.set(0, 0, 0);

    for (const impact of this.impacts) {
      this.scene.remove(impact.mesh);
    }
    this.impacts.length = 0;
  }

  public fire(
    camera: THREE.PerspectiveCamera,
    targetMeshes: THREE.Object3D[],
    obstacleMeshes: THREE.Object3D[]
  ): FireResult {
    if (this.isReloading || this.fireCooldown > 0) {
      return { fired: false, hitTargetMesh: null, hitPoint: null };
    }

    if (this.ammo <= 0) {
      this.startReload();
      return { fired: false, hitTargetMesh: null, hitPoint: null };
    }

    this.ammo -= 1;
    this.fireCooldown = this.fireInterval;

    // Trigger recoil & muzzle flash
    this.recoilZ = 0.075;
    this.recoilPitch = 0.09;
    this.muzzleTimer = 0.055;
    this.muzzleMesh.visible = true;
    this.muzzleMesh.rotation.z = Math.random() * Math.PI * 2;
    this.muzzleLight.intensity = 3.0;

    // Raycast from screen center
    this.raycaster.setFromCamera(this.centerNDC, camera);
    const allObjects = [...targetMeshes, ...obstacleMeshes];
    const intersects = this.raycaster.intersectObjects(allObjects, true);

    let hitTargetMesh: THREE.Object3D | null = null;
    let hitPoint: THREE.Vector3 | null = null;

    if (intersects.length > 0) {
      const firstHit = intersects[0];
      hitPoint = firstHit.point.clone();

      // Check if closest hit belongs to one of the target meshes
      const targetSet = new Set(targetMeshes);
      let curr: THREE.Object3D | null = firstHit.object;
      while (curr) {
        if (targetSet.has(curr)) {
          hitTargetMesh = curr;
          break;
        }
        curr = curr.parent;
      }

      this.spawnImpact(hitPoint, hitTargetMesh !== null);
    }

    return { fired: true, hitTargetMesh, hitPoint };
  }

  private spawnImpact(point: THREE.Vector3, isTargetHit: boolean): void {
    const mat = new THREE.MeshBasicMaterial({
      color: isTargetHit ? 0xff4d6d : 0xfacc15,
      transparent: true,
      opacity: 0.95,
    });
    const mesh = new THREE.Mesh(this.impactGeo, mat);
    mesh.position.copy(point);
    this.scene.add(mesh);
    this.impacts.push({ mesh, life: 0.14 });
  }

  public update(dt: number, isMoving: boolean): boolean {
    let reloadCompleted = false;

    if (this.fireCooldown > 0) {
      this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    }

    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0) {
        this.muzzleMesh.visible = false;
        this.muzzleLight.intensity = 0;
      }
    }

    if (this.isReloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.isReloading = false;
        this.ammo = this.maxAmmo;
        reloadCompleted = true;
      }
    }

    // Spring back recoil
    const recover = Math.min(1, dt * 16);
    this.recoilZ += (0 - this.recoilZ) * recover;
    this.recoilPitch += (0 - this.recoilPitch) * recover;

    // Subtle walk bob
    const time = performance.now() * 0.008;
    const bobX = isMoving ? Math.cos(time) * 0.008 : 0;
    const bobY = isMoving ? Math.abs(Math.sin(time)) * 0.008 : 0;

    // Reload tilt
    const reloadTilt = this.isReloading ? -0.45 : 0;
    const reloadDrop = this.isReloading ? -0.07 : 0;

    this.gunGroup.position.set(
      this.basePos.x + bobX,
      this.basePos.y - bobY + reloadDrop,
      this.basePos.z + this.recoilZ
    );
    this.gunGroup.rotation.set(this.recoilPitch + reloadTilt, 0, this.isReloading ? 0.25 : 0);

    // Update impact sparks
    for (let i = this.impacts.length - 1; i >= 0; i--) {
      const impact = this.impacts[i];
      impact.life -= dt;
      if (impact.life <= 0) {
        this.scene.remove(impact.mesh);
        (impact.mesh.material as THREE.Material).dispose();
        this.impacts.splice(i, 1);
      } else {
        const mat = impact.mesh.material as THREE.MeshBasicMaterial;
        mat.opacity = impact.life / 0.14;
      }
    }

    return reloadCompleted;
  }
}
