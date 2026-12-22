import * as THREE from 'three';

export class Player {
  public readonly camera: THREE.PerspectiveCamera;
  public readonly position = new THREE.Vector3(0, 0, 14);
  public readonly velocity = new THREE.Vector3();

  public readonly radius = 0.45;
  public readonly height = 1.75;
  public readonly eyeHeight = 1.6;

  public hp = 100;
  public readonly maxHp = 100;
  public isGrounded = false;

  private yaw = 0;
  private pitch = 0;
  private readonly sensitivity = 0.0022;

  private readonly walkSpeed = 6.5;
  private readonly sprintSpeed = 10.5;
  private readonly jumpSpeed = 7.8;
  private readonly gravity = 21;

  private readonly keys = new Set<string>();
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchSprint = false;
  private damageCooldown = 0;
  private readonly mapHalfSize: number;

  private readonly forwardVec = new THREE.Vector3();
  private readonly rightVec = new THREE.Vector3();
  private readonly moveDir = new THREE.Vector3();
  private readonly playerBox = new THREE.Box3();
  private readonly boxMin = new THREE.Vector3();
  private readonly boxMax = new THREE.Vector3();

  constructor(camera: THREE.PerspectiveCamera, mapHalfSize: number) {
    this.camera = camera;
    this.mapHalfSize = mapHalfSize;
    this.camera.rotation.order = 'YXZ';
    this.syncCamera();
    this.bindEvents();
  }

  private bindEvents(): void {
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
    });
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === null) return;
      this.applyLookDelta(e.movementX, e.movementY, 1);
    });
  }

  public applyLookDelta(dx: number, dy: number, scale = 1.6): void {
    this.yaw -= dx * this.sensitivity * scale;
    this.pitch -= dy * this.sensitivity * scale;
    const maxPitch = Math.PI / 2 - 0.05;
    this.pitch = Math.max(-maxPitch, Math.min(maxPitch, this.pitch));
  }

  public setTouchMove(x: number, y: number, sprint: boolean): void {
    this.touchMoveX = x;
    this.touchMoveY = y;
    this.touchSprint = sprint;
  }

  public triggerJump(): void {
    if (this.isGrounded) {
      this.velocity.y = this.jumpSpeed;
      this.isGrounded = false;
    }
  }

  public clearInputs(): void {
    this.keys.clear();
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchSprint = false;
  }

  public reset(): void {
    this.position.set(0, 0, 14);
    this.velocity.set(0, 0, 0);
    this.yaw = 0;
    this.pitch = 0;
    this.hp = this.maxHp;
    this.damageCooldown = 0;
    this.isGrounded = true;
    this.clearInputs();
    this.syncCamera();
  }

  public takeDamage(amount: number): boolean {
    if (this.damageCooldown > 0 || this.hp <= 0) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.damageCooldown = 0.75;
    return true;
  }

  public update(dt: number, colliders: THREE.Box3[]): void {
    if (this.damageCooldown > 0) {
      this.damageCooldown = Math.max(0, this.damageCooldown - dt);
    }

    // Horizontal input in camera yaw space (keyboard + touch joystick)
    let inputForward = this.touchMoveY;
    let inputRight = this.touchMoveX;
    if (this.keys.has('KeyW')) inputForward += 1;
    if (this.keys.has('KeyS')) inputForward -= 1;
    if (this.keys.has('KeyD')) inputRight += 1;
    if (this.keys.has('KeyA')) inputRight -= 1;

    this.forwardVec.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.rightVec.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    this.moveDir.set(0, 0, 0);
    this.moveDir.addScaledVector(this.forwardVec, inputForward);
    this.moveDir.addScaledVector(this.rightVec, inputRight);
    if (this.moveDir.lengthSq() > 1) {
      this.moveDir.normalize();
    }

    const isSprinting =
      this.touchSprint || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const speed = isSprinting ? this.sprintSpeed : this.walkSpeed;

    this.velocity.x = this.moveDir.x * speed;
    this.velocity.z = this.moveDir.z * speed;

    // Jump
    if (this.keys.has('Space') && this.isGrounded) {
      this.triggerJump();
    }

    // Gravity
    this.velocity.y -= this.gravity * dt;

    // Move & resolve X
    this.position.x += this.velocity.x * dt;
    this.resolveHorizontal(colliders, 'x');

    // Move & resolve Z
    this.position.z += this.velocity.z * dt;
    this.resolveHorizontal(colliders, 'z');

    // Move & resolve Y
    this.position.y += this.velocity.y * dt;
    this.resolveVertical(colliders);

    // Safety clamp inside arena bounds
    const limit = this.mapHalfSize - this.radius;
    this.position.x = Math.max(-limit, Math.min(limit, this.position.x));
    this.position.z = Math.max(-limit, Math.min(limit, this.position.z));

    this.syncCamera();
  }

  private updatePlayerBox(): void {
    this.boxMin.set(
      this.position.x - this.radius,
      this.position.y,
      this.position.z - this.radius
    );
    this.boxMax.set(
      this.position.x + this.radius,
      this.position.y + this.height,
      this.position.z + this.radius
    );
    this.playerBox.set(this.boxMin, this.boxMax);
  }

  private resolveHorizontal(colliders: THREE.Box3[], axis: 'x' | 'z'): void {
    this.updatePlayerBox();
    for (const box of colliders) {
      if (!this.playerBox.intersectsBox(box)) continue;

      if (axis === 'x') {
        if (this.velocity.x > 0) {
          this.position.x = box.min.x - this.radius - 0.001;
        } else if (this.velocity.x < 0) {
          this.position.x = box.max.x + this.radius + 0.001;
        }
        this.velocity.x = 0;
      } else {
        if (this.velocity.z > 0) {
          this.position.z = box.min.z - this.radius - 0.001;
        } else if (this.velocity.z < 0) {
          this.position.z = box.max.z + this.radius + 0.001;
        }
        this.velocity.z = 0;
      }
      this.updatePlayerBox();
    }
  }

  private resolveVertical(colliders: THREE.Box3[]): void {
    this.isGrounded = false;

    if (this.position.y <= 0) {
      this.position.y = 0;
      this.velocity.y = 0;
      this.isGrounded = true;
      return;
    }

    this.updatePlayerBox();
    for (const box of colliders) {
      if (!this.playerBox.intersectsBox(box)) continue;

      if (this.velocity.y <= 0) {
        this.position.y = box.max.y;
        this.velocity.y = 0;
        this.isGrounded = true;
      } else if (this.velocity.y > 0) {
        this.position.y = box.min.y - this.height - 0.001;
        this.velocity.y = 0;
      }
      this.updatePlayerBox();
    }
  }

  private syncCamera(): void {
    this.camera.position.set(
      this.position.x,
      this.position.y + this.eyeHeight,
      this.position.z
    );
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;
  }
}
