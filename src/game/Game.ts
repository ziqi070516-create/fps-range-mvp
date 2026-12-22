import * as THREE from 'three';
import { World } from './World';
import { Player } from './Player';
import { Weapon } from './Weapon';
import { TargetManager } from './TargetManager';
import { UI } from './UI';
import { TouchControls } from './TouchControls';

type GameState = 'menu' | 'playing' | 'paused' | 'gameover';

export class Game {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;

  private readonly world: World;
  private readonly player: Player;
  private readonly weapon: Weapon;
  private readonly targets: TargetManager;
  private readonly ui: UI;
  private readonly touchControls: TouchControls;
  private readonly isTouchDevice: boolean;

  private state: GameState = 'menu';
  private kills = 0;
  private score = 0;
  private lastTime = performance.now();
  private isFiring = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.isTouchDevice =
      'ontouchstart' in window || navigator.maxTouchPoints > 0;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      75,
      window.innerWidth / window.innerHeight,
      0.08,
      120
    );
    this.scene.add(this.camera);

    this.world = new World(this.scene);
    this.player = new Player(this.camera, this.world.halfSize);
    this.weapon = new Weapon(this.camera, this.scene);
    this.targets = new TargetManager(this.scene, this.world.halfSize);
    this.ui = new UI();
    this.touchControls = new TouchControls({
      onLook: (dx, dy) => {
        if (this.state === 'playing') {
          this.player.applyLookDelta(dx, dy, 1.8);
        }
      },
      onFireStart: () => {
        if (this.state !== 'playing') return;
        this.isFiring = true;
        this.tryShoot();
      },
      onFireEnd: () => {
        this.isFiring = false;
      },
      onJump: () => {
        if (this.state === 'playing') {
          this.player.triggerJump();
        }
      },
      onReload: () => {
        if (this.state === 'playing' && this.weapon.startReload()) {
          this.syncUI();
        }
      },
      onPause: () => {
        if (this.state === 'playing') {
          this.pauseGame();
        }
      },
    });

    this.targets.init(this.world.colliders, this.player.position);
    this.syncUI();
    this.ui.showMenu('start');

    this.bindEvents();
    this.loop();
  }

  private bindEvents(): void {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    this.ui.onStartClick(() => {
      if (this.state === 'gameover') {
        this.resetGame();
      }

      if (this.isTouchDevice || typeof this.canvas.requestPointerLock !== 'function') {
        this.enterPlayingState(true);
      } else {
        try {
          const maybePromise = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
          if (maybePromise && typeof maybePromise.catch === 'function') {
            maybePromise.catch(() => this.enterPlayingState(true));
          }
        } catch {
          this.enterPlayingState(true);
        }
      }
    });

    document.addEventListener('pointerlockchange', () => {
      if (this.isTouchDevice) return;
      const locked = document.pointerLockElement === this.canvas;
      if (locked) {
        this.enterPlayingState(false);
      } else {
        this.pauseGame();
      }
    });

    window.addEventListener('mousedown', (e) => {
      if (this.isTouchDevice) return;
      if (e.button !== 0 || this.state !== 'playing') return;
      this.isFiring = true;
      this.tryShoot();
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        this.isFiring = false;
      }
    });

    window.addEventListener('keydown', (e) => {
      if (this.state !== 'playing') return;
      if (e.code === 'KeyR') {
        if (this.weapon.startReload()) {
          this.syncUI();
        }
      }
    });
  }

  private enterPlayingState(showTouch: boolean): void {
    this.state = 'playing';
    this.ui.hideMenu();
    if (showTouch) {
      this.touchControls.show();
    } else {
      this.touchControls.hide();
    }
  }

  private pauseGame(): void {
    this.isFiring = false;
    this.player.clearInputs();
    this.touchControls.hide();
    if (this.state === 'playing') {
      this.state = 'paused';
      this.ui.showMenu('paused');
    }
  }

  private resetGame(): void {
    this.kills = 0;
    this.score = 0;
    this.player.reset();
    this.weapon.reset();
    this.targets.init(this.world.colliders, this.player.position);
    this.syncUI();
  }

  private tryShoot(): void {
    const result = this.weapon.fire(
      this.camera,
      this.targets.getMeshes(),
      this.world.obstacles
    );

    if (!result.fired) {
      this.syncUI();
      return;
    }

    if (result.hitTargetMesh) {
      this.ui.flashCrosshair();
      const outcome = this.targets.handleHit(
        result.hitTargetMesh,
        this.world.colliders,
        this.player.position
      );
      if (outcome.hit) {
        this.score += 25;
      }
      if (outcome.destroyed) {
        this.kills += 1;
        this.score += 100;
      }
    }

    this.syncUI();
  }

  private syncUI(): void {
    this.ui.updateStats(this.player.hp, this.player.maxHp, this.kills, this.score);
    this.ui.updateAmmo(this.weapon.ammo, this.weapon.maxAmmo, this.weapon.isReloading);
  }

  private loop = (): void => {
    requestAnimationFrame(this.loop);

    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (this.state === 'playing') {
      if (this.isTouchDevice) {
        this.player.setTouchMove(
          this.touchControls.moveX,
          this.touchControls.moveY,
          this.touchControls.isSprinting
        );
      }

      this.player.update(dt, this.world.colliders);

      if (this.isFiring) {
        this.tryShoot();
      }

      const isMoving =
        Math.abs(this.player.velocity.x) > 0.2 || Math.abs(this.player.velocity.z) > 0.2;
      const reloadDone = this.weapon.update(dt, isMoving && this.player.isGrounded);
      if (reloadDone) {
        this.syncUI();
      }

      const contactDamage = this.targets.update(dt, this.world.colliders, this.player.position);
      if (contactDamage > 0 && this.player.takeDamage(contactDamage)) {
        this.ui.flashDamage();
        this.syncUI();
        if (this.player.hp <= 0) {
          this.state = 'gameover';
          this.isFiring = false;
          this.touchControls.hide();
          if (document.pointerLockElement) {
            document.exitPointerLock();
          }
          this.ui.showMenu('gameover', this.kills, this.score);
        }
      }
    }

    this.renderer.render(this.scene, this.camera);
  };
}
