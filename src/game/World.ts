import * as THREE from 'three';

export interface WorldConfig {
  halfSize: number;
  wallHeight: number;
}

export class World {
  public readonly halfSize = 20;
  public readonly wallHeight = 5.5;
  public readonly colliders: THREE.Box3[] = [];
  public readonly obstacles: THREE.Object3D[] = [];

  private readonly scene: THREE.Scene;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.setupEnvironment();
    this.setupLighting();
    this.buildFloor();
    this.buildWalls();
    this.buildCoverBoxes();
  }

  private setupEnvironment(): void {
    this.scene.background = new THREE.Color(0x111827);
    this.scene.fog = new THREE.Fog(0x111827, 22, 58);
  }

  private setupLighting(): void {
    const ambient = new THREE.AmbientLight(0xffffff, 0.3);
    this.scene.add(ambient);

    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.65);
    hemi.position.set(0, 20, 0);
    this.scene.add(hemi);

    const dirLight = new THREE.DirectionalLight(0xfff7ed, 1.35);
    dirLight.position.set(14, 24, 10);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    dirLight.shadow.camera.near = 1;
    dirLight.shadow.camera.far = 65;

    const d = 24;
    dirLight.shadow.camera.left = -d;
    dirLight.shadow.camera.right = d;
    dirLight.shadow.camera.top = d;
    dirLight.shadow.camera.bottom = -d;
    dirLight.shadow.bias = -0.0005;

    this.scene.add(dirLight);
  }

  private createGridTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#242c3a';
    ctx.fillRect(0, 0, 512, 512);

    // Subtle tile grid
    ctx.strokeStyle = '#313c4f';
    ctx.lineWidth = 2;
    const step = 64;
    for (let i = 0; i <= 512; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }

    // Outer border accent per tile
    ctx.strokeStyle = '#3e4c63';
    ctx.lineWidth = 4;
    ctx.strokeRect(0, 0, 512, 512);

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(10, 10);
    texture.anisotropy = 8;
    return texture;
  }

  private buildFloor(): void {
    const size = this.halfSize * 2;
    const floorGeo = new THREE.PlaneGeometry(size, size);
    const floorMat = new THREE.MeshStandardMaterial({
      map: this.createGridTexture(),
      roughness: 0.85,
      metalness: 0.08,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.obstacles.push(floor);
  }

  private buildWalls(): void {
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.82,
      metalness: 0.1,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      roughness: 0.4,
      metalness: 0.3,
      emissive: 0x0284c7,
      emissiveIntensity: 0.25,
    });

    const thickness = 1;
    const length = this.halfSize * 2 + thickness * 2;
    const h = this.wallHeight;
    const offset = this.halfSize + thickness / 2;

    const wallSpecs: Array<{ w: number; d: number; x: number; z: number; trimW: number; trimD: number }> = [
      { w: length, d: thickness, x: 0, z: -offset, trimW: length - 2, trimD: 0.08 },
      { w: length, d: thickness, x: 0, z: offset, trimW: length - 2, trimD: 0.08 },
      { w: thickness, d: length, x: -offset, z: 0, trimW: 0.08, trimD: length - 2 },
      { w: thickness, d: length, x: offset, z: 0, trimW: 0.08, trimD: length - 2 },
    ];

    for (const spec of wallSpecs) {
      const geo = new THREE.BoxGeometry(spec.w, h, spec.d);
      const wall = new THREE.Mesh(geo, wallMat);
      wall.position.set(spec.x, h / 2, spec.z);
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.scene.add(wall);
      this.obstacles.push(wall);
      this.colliders.push(new THREE.Box3().setFromObject(wall));

      // Minimalist glowing accent strip along inner wall
      const trimGeo = new THREE.BoxGeometry(spec.trimW, 0.12, spec.trimD);
      const trim = new THREE.Mesh(trimGeo, trimMat);
      const inwardX = spec.x === 0 ? 0 : -Math.sign(spec.x) * (thickness / 2 + 0.02);
      const inwardZ = spec.z === 0 ? 0 : -Math.sign(spec.z) * (thickness / 2 + 0.02);
      trim.position.set(spec.x + inwardX, 2.4, spec.z + inwardZ);
      this.scene.add(trim);
    }
  }

  private buildCoverBoxes(): void {
    const boxMatPrimary = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.75,
      metalness: 0.15,
    });
    const boxMatAccent = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.7,
      metalness: 0.18,
    });
    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.5,
      metalness: 0.2,
    });

    // Cover layout: [x, z, width, height, depth, useAccent]
    const boxes: Array<[number, number, number, number, number, boolean]> = [
      // Low jumpable cover near center
      [-4.5, -3.5, 2.4, 1.15, 1.4, false],
      [4.5, -3.5, 2.4, 1.15, 1.4, false],
      [0, 5.5, 3.2, 1.2, 1.4, true],

      // Medium tactical cover
      [-8.5, 2.5, 2.2, 2.1, 2.2, true],
      [8.5, 2.5, 2.2, 2.1, 2.2, true],
      [0, -9.5, 3.6, 2.0, 1.6, false],

      // Tall pillars in deeper range
      [-11.5, -10.5, 2.0, 3.4, 2.0, false],
      [11.5, -10.5, 2.0, 3.4, 2.0, false],
      [-12.0, 10.5, 2.2, 2.8, 1.8, true],
      [12.0, 10.5, 2.2, 2.8, 1.8, true],
    ];

    for (const [x, z, w, h, d, useAccent] of boxes) {
      const geo = new THREE.BoxGeometry(w, h, d);
      const mesh = new THREE.Mesh(geo, useAccent ? boxMatAccent : boxMatPrimary);
      mesh.position.set(x, h / 2, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.obstacles.push(mesh);
      this.colliders.push(new THREE.Box3().setFromObject(mesh));

      // Top rim stripe for visual clarity
      const rimGeo = new THREE.BoxGeometry(w + 0.04, 0.08, d + 0.04);
      const rim = new THREE.Mesh(rimGeo, stripeMat);
      rim.position.set(x, h - 0.12, z);
      this.scene.add(rim);
    }
  }
}
