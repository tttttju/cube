import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { COLOR_META, CubeModel, DEFAULT_FACE_COLORS, FACE_NORMALS } from '../core/CubeModel.ts';
import type { Axis, CubeColor, CubieType, FaceName } from '../core/CubeModel.ts';
import { MULTI_MOVE_SPECS, MultiCubeModel, resolveSliceLayers } from '../core/MultiCubeModel.ts';
import type { CubeOrder, MultiMoveToken } from '../core/MultiCubeModel.ts';

export type FocusVisualLevel = 'spotlight' | 'subtle' | 'full';

interface TileVisual {
  face: FaceName;
  mesh: THREE.Mesh;
  mat: THREE.MeshPhysicalMaterial;
  baseColor: THREE.Color;
  subtleColor: THREE.Color;
}

export interface CubieVisual {
  id: string;
  type: CubieType;
  group: THREE.Group;
  bodyMesh: THREE.Mesh;
  bodyMat: THREE.MeshPhysicalMaterial;
  tiles: TileVisual[];
  highlightWire: THREE.LineSegments;
  highlightMat: THREE.LineBasicMaterial;
  /** Doubled symmetric integer coords: N=2 -> {-1,1}, N=3 -> {-2,0,2}, N=4 -> {-3,-1,1,3} */
  gx: number;
  gy: number;
  gz: number;
}

interface QueuedTurn {
  token: MultiMoveToken;
  axis: Axis;
  layers: number[];
  targetAngle: number;
  durationMs: number;
  onSnap?: () => void;
  onComplete?: () => void;
}

interface SparkParticle {
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
}

const TOTAL_CUBE_SPAN = 3.12;
const MAX_SPARKS = 72;

export class CubeRig {
  public readonly root = new THREE.Group();
  public cubies: CubieVisual[] = [];
  public order: CubeOrder = 3;
  private halfPitch = 0.52;

  private pivot = new THREE.Group();
  private coreGroup = new THREE.Group();
  private coreSphere!: THREE.Mesh;
  private coreRingA!: THREE.Mesh;
  private coreRingB!: THREE.Mesh;
  private coreLight!: THREE.PointLight;

  // Shared procedural textures (created once, reused across rebuilds)
  private chassisRoughnessTex: THREE.CanvasTexture;
  private tileRoughnessTex: THREE.CanvasTexture;
  private centerRoughnessTex: THREE.CanvasTexture;
  private sparkTex: THREE.CanvasTexture;

  // Track current rebuild geometries for clean GPU disposal
  private activeGeos: THREE.BufferGeometry[] = [];

  // Pooled snap/celebration spark particles (zero per-frame allocations)
  private sparkPool: SparkParticle[] = [];
  private sparkPositions = new Float32Array(MAX_SPARKS * 3);
  private sparkColors = new Float32Array(MAX_SPARKS * 3);
  private sparkGeo!: THREE.BufferGeometry;
  private sparkCursor = 0;

  private queue: QueuedTurn[] = [];
  private activeTurn: (QueuedTurn & {
    cubies: CubieVisual[];
    elapsed: number;
    snappedAudio: boolean;
  }) | null = null;

  private focusLevel: FocusVisualLevel = 'full';
  private focusedIds = new Set<string>();
  private targetHighlightIds = new Set<string>();

  private targetExplode = 0;
  private currentExplode = 0;
  private victoryPulseTimer = 0;

  // Subtle magnetic snap recoil spring
  private recoilAngle = new THREE.Vector3();
  private recoilVel = new THREE.Vector3();

  // Reusable scratch colors
  private readonly ghostTileColor = new THREE.Color(0x16243a);
  private readonly targetWireColor = new THREE.Color(0.55, 2.2, 3.0);
  private readonly ghostWireColor = new THREE.Color(0.22, 0.72, 1.05);

  constructor() {
    this.chassisRoughnessTex = this.createBrushedChassisTexture();
    this.tileRoughnessTex = this.createTileRoughnessTexture(false);
    this.centerRoughnessTex = this.createTileRoughnessTexture(true);
    this.sparkTex = this.createSparkTexture();

    this.root.add(this.pivot);
    this.buildMagneticCore();
    this.buildSparkSystem();
    this.rebuildFromModel(new CubeModel());
  }

  private createBrushedChassisTexture(): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#5a5a5a';
    ctx.fillRect(0, 0, size, size);

    // Fine carbon / CNC anodized micro-grain
    for (let y = 0; y < size; y += 2) {
      const shade = 78 + Math.floor(Math.sin(y * 0.7) * 10 + (y % 4 === 0 ? 12 : -6));
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(0, y, size, 1);
    }
    for (let x = 0; x < size; x += 4) {
      ctx.fillStyle = 'rgba(255,255,255,0.035)';
      ctx.fillRect(x, 0, 1, size);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    return tex;
  }

  private createTileRoughnessTexture(withCenterEmblem: boolean): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    // Glossy UV center (low roughness = dark), slightly satin micro-border rim
    ctx.fillStyle = '#242424';
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = '#525252';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, size - 10, size - 10);

    // Subtle concentric satin groove inside border
    ctx.strokeStyle = '#383838';
    ctx.lineWidth = 2;
    ctx.strokeRect(15, 15, size - 30, size - 30);

    if (withCenterEmblem) {
      // Laser-etched geometric prism emblem on center caps (visible via subtle specular contrast!)
      const c = size / 2;
      ctx.strokeStyle = '#7c7c7c';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(c, c - 20);
      ctx.lineTo(c + 18, c);
      ctx.lineTo(c, c + 20);
      ctx.lineTo(c - 18, c);
      ctx.closePath();
      ctx.stroke();

      ctx.strokeStyle = '#5e5e5e';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(c, c, 7, 0, Math.PI * 2);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  private createSparkTexture(): THREE.CanvasTexture {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    grad.addColorStop(0.28, 'rgba(255,255,255,0.85)');
    grad.addColorStop(0.65, 'rgba(255,255,255,0.2)');
    grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  private buildMagneticCore(): void {
    // Inner glowing plasma energy core
    const coreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.55, 2.0, 2.8),
    });
    this.coreSphere = new THREE.Mesh(new THREE.SphereGeometry(0.46, 24, 24), coreMat);
    this.coreGroup.add(this.coreSphere);

    // Dual counter-rotating gyroscopic MagLev rings
    const ringMatA = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.35, 1.75, 2.55),
    });
    const ringMatB = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.9, 1.45, 0.35),
    });
    this.coreRingA = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.032, 10, 40), ringMatA);
    this.coreRingB = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.025, 10, 36), ringMatB);
    this.coreRingB.rotation.x = Math.PI / 2;
    this.coreGroup.add(this.coreRingA, this.coreRingB);

    // Six anodized metallic spider arms + glowing magnetic collar rings + hex end caps
    const spokeGeo = new THREE.CylinderGeometry(0.085, 0.085, 2.02, 12);
    const spokeMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.88,
      roughness: 0.22,
      emissive: new THREE.Color(0x0ea5e9),
      emissiveIntensity: 0.35,
    });
    const sx = new THREE.Mesh(spokeGeo, spokeMat);
    sx.rotation.z = Math.PI / 2;
    const sy = new THREE.Mesh(spokeGeo, spokeMat);
    const sz = new THREE.Mesh(spokeGeo, spokeMat);
    sz.rotation.x = Math.PI / 2;
    this.coreGroup.add(sx, sy, sz);

    const collarGeo = new THREE.TorusGeometry(0.145, 0.024, 8, 20);
    const collarMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.3, 1.55, 2.35),
    });
    const capGeo = new THREE.CylinderGeometry(0.18, 0.14, 0.12, 6);
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.9,
      roughness: 0.25,
    });

    const dirs: Array<[number, number, number]> = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ];
    for (const [dx, dy, dz] of dirs) {
      const collar = new THREE.Mesh(collarGeo, collarMat);
      collar.position.set(dx * 0.82, dy * 0.82, dz * 0.82);
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.set(dx * 1.0, dy * 1.0, dz * 1.0);

      if (dx !== 0) {
        collar.rotation.y = Math.PI / 2;
        cap.rotation.z = -dx * (Math.PI / 2);
      } else if (dy !== 0) {
        collar.rotation.x = Math.PI / 2;
        if (dy < 0) cap.rotation.x = Math.PI;
      } else {
        cap.rotation.x = dz * (Math.PI / 2);
      }
      this.coreGroup.add(collar, cap);
    }

    this.coreLight = new THREE.PointLight(0x38bdf8, 2.5, 6.2);
    this.coreGroup.add(this.coreLight);

    this.root.add(this.coreGroup);
  }

  private buildSparkSystem(): void {
    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparkPool.push({ life: 0, maxLife: 0.35, vx: 0, vy: 0, vz: 0 });
      this.sparkPositions[i * 3 + 1] = 9999; // parked offscreen
    }
    this.sparkGeo = new THREE.BufferGeometry();
    this.sparkGeo.setAttribute('position', new THREE.BufferAttribute(this.sparkPositions, 3));
    this.sparkGeo.setAttribute('color', new THREE.BufferAttribute(this.sparkColors, 3));

    const sparkMat = new THREE.PointsMaterial({
      size: 0.28,
      map: this.sparkTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(this.sparkGeo, sparkMat);
    points.frustumCulled = false;
    this.root.add(points);
  }

  /** Emit magnetic snap sparks along the perimeter of the active turning slice */
  public emitSnapBurst(
    axis: Axis,
    layerOffset: number,
    colorHex = 0x38bdf8,
    count = 12
  ): void {
    const col = new THREE.Color(colorHex);
    const hdrScale = 1.85;
    const radius = TOTAL_CUBE_SPAN * 0.56;

    for (let i = 0; i < count; i++) {
      const idx = this.sparkCursor % MAX_SPARKS;
      this.sparkCursor++;

      const p = this.sparkPool[idx];
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.45;
      const radialSpeed = 1.6 + Math.random() * 2.1;
      const tangentSpeed = (Math.random() - 0.5) * 1.4;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);

      let px = 0;
      let py = 0;
      let pz = 0;
      let vx = 0;
      let vy = 0;
      let vz = 0;

      if (axis === 'x') {
        px = layerOffset;
        py = cos * radius;
        pz = sin * radius;
        vx = (Math.random() - 0.5) * 0.6;
        vy = cos * radialSpeed - sin * tangentSpeed;
        vz = sin * radialSpeed + cos * tangentSpeed;
      } else if (axis === 'y') {
        px = cos * radius;
        py = layerOffset;
        pz = sin * radius;
        vx = cos * radialSpeed - sin * tangentSpeed;
        vy = (Math.random() - 0.5) * 0.6;
        vz = sin * radialSpeed + cos * tangentSpeed;
      } else {
        px = cos * radius;
        py = sin * radius;
        pz = layerOffset;
        vx = cos * radialSpeed - sin * tangentSpeed;
        vy = sin * radialSpeed + cos * tangentSpeed;
        vz = (Math.random() - 0.5) * 0.6;
      }

      this.sparkPositions[idx * 3] = px;
      this.sparkPositions[idx * 3 + 1] = py;
      this.sparkPositions[idx * 3 + 2] = pz;

      this.sparkColors[idx * 3] = col.r * hdrScale;
      this.sparkColors[idx * 3 + 1] = col.g * hdrScale;
      this.sparkColors[idx * 3 + 2] = col.b * hdrScale;

      p.life = 0.28 + Math.random() * 0.18;
      p.maxLife = p.life;
      p.vx = vx;
      p.vy = vy;
      p.vz = vz;
    }

    (this.sparkGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.sparkGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  /** Sync 3D cubies cleanly to match either a 3x3 CubeModel or an NxN MultiCubeModel (2x2 / 3x3 / 4x4) */
  public rebuildFromModel(model: CubeModel | MultiCubeModel): void {
    this.queue = [];
    this.activeTurn = null;
    this.pivot.rotation.set(0, 0, 0);

    // Cleanly dispose previous cubie materials and geometries to avoid GPU memory leaks
    for (const cv of this.cubies) {
      this.root.remove(cv.group);
      this.pivot.remove(cv.group);
      cv.bodyMat.dispose();
      cv.highlightMat.dispose();
      for (const t of cv.tiles) t.mat.dispose();
    }
    for (const g of this.activeGeos) g.dispose();
    this.activeGeos = [];
    this.cubies = [];

    const isMulti = model instanceof MultiCubeModel;
    this.order = isMulti ? model.order : 3;

    const pitch = TOTAL_CUBE_SPAN / this.order;
    this.halfPitch = pitch / 2;

    const bodySize = pitch * 0.94;
    const bodyBevel = pitch * 0.115;
    const tileSize = pitch * 0.785;
    const tileDepth = pitch * 0.048;
    const tileBevel = pitch * 0.068;
    const tileOffset = bodySize * 0.494;
    const wireSize = bodySize * 1.055;

    const bodyGeo = new RoundedBoxGeometry(bodySize, bodySize, bodySize, 4, bodyBevel);
    const tileGeo = new RoundedBoxGeometry(tileSize, tileSize, tileDepth, 3, tileBevel);
    const wireGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(wireSize, wireSize, wireSize));
    this.activeGeos.push(bodyGeo, tileGeo, wireGeo);

    for (const piece of model.pieces) {
      const gx = isMulti ? piece.x : piece.x * 2;
      const gy = isMulti ? piece.y : piece.y * 2;
      const gz = isMulti ? piece.z : piece.z * 2;

      const group = new THREE.Group();
      group.userData.cubieId = piece.id;

      const bodyMat = new THREE.MeshPhysicalMaterial({
        color: 0x0b1222,
        roughness: 0.34,
        roughnessMap: this.chassisRoughnessTex,
        metalness: 0.78,
        clearcoat: 0.35,
        clearcoatRoughness: 0.28,
        envMapIntensity: 1.2,
        transparent: false,
        opacity: 1.0,
      });
      const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
      bodyMesh.userData.cubieId = piece.id;
      group.add(bodyMesh);

      const tiles: TileVisual[] = [];
      const isCenterTile = piece.type === 'center';
      for (const [face, col] of Object.entries(piece.stickers) as [FaceName, CubeColor][]) {
        const hex = COLOR_META[col ?? DEFAULT_FACE_COLORS[face]].hex;
        const baseColor = new THREE.Color(hex);
        const subtleColor = baseColor.clone().lerp(new THREE.Color(0x1e293b), 0.34);

        const mat = new THREE.MeshPhysicalMaterial({
          color: baseColor.clone(),
          emissive: baseColor.clone(),
          emissiveIntensity: 0.045,
          roughness: 0.16,
          roughnessMap: isCenterTile ? this.centerRoughnessTex : this.tileRoughnessTex,
          metalness: 0.04,
          clearcoat: 1.0,
          clearcoatRoughness: 0.07,
          reflectivity: 0.92,
          envMapIntensity: 0.95,
          transparent: false,
          opacity: 1.0,
        });
        const tileMesh = new THREE.Mesh(tileGeo, mat);
        tileMesh.userData.cubieId = piece.id;
        tileMesh.userData.faceName = face;

        const [nx, ny, nz] = FACE_NORMALS[face];
        tileMesh.position.set(nx * tileOffset, ny * tileOffset, nz * tileOffset);
        if (nx !== 0) {
          tileMesh.rotation.y = nx * (Math.PI / 2);
        } else if (ny !== 0) {
          tileMesh.rotation.x = -ny * (Math.PI / 2);
        } else if (nz === -1) {
          tileMesh.rotation.y = Math.PI;
        }

        group.add(tileMesh);
        tiles.push({ face, mesh: tileMesh, mat, baseColor, subtleColor });
      }

      const highlightMat = new THREE.LineBasicMaterial({
        color: this.targetWireColor.clone(),
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
      });
      const highlightWire = new THREE.LineSegments(wireGeo, highlightMat);
      highlightWire.visible = false;
      group.add(highlightWire);

      group.position.set(gx * this.halfPitch, gy * this.halfPitch, gz * this.halfPitch);
      this.root.add(group);

      this.cubies.push({
        id: piece.id,
        type: piece.type,
        group,
        bodyMesh,
        bodyMat,
        tiles,
        highlightWire,
        highlightMat,
        gx,
        gy,
        gz,
      });
    }
  }

  public getHalfPitch(): number {
    return this.halfPitch;
  }

  public getFloatOffsetY(): number {
    return this.root.position.y;
  }

  public setFocusFilter(
    level: FocusVisualLevel,
    focusedIds: Set<string>,
    targetHighlightIds: string[] = []
  ): void {
    this.focusLevel = level;
    this.focusedIds = focusedIds;
    this.targetHighlightIds = new Set(targetHighlightIds);
  }

  public setExplodeAmount(amount: number): void {
    this.targetExplode = Math.max(0, Math.min(1, amount));
  }

  public getExplodeAmount(): number {
    return this.targetExplode;
  }

  public triggerVictoryPulse(): void {
    this.victoryPulseTimer = 1.45;
    this.emitSnapBurst('y', 0.4, 0xfbbf24, 18);
    this.emitSnapBurst('y', -0.4, 0x34d399, 18);
    this.emitSnapBurst('z', 0, 0x38bdf8, 16);
  }

  public isBusy(): boolean {
    return this.activeTurn !== null || this.queue.length > 0;
  }

  /** Synchronously settle active and queued turns so cubie grid coords & world matrices match logical state */
  public flushPendingTurns(): void {
    if (this.activeTurn) {
      if (!this.activeTurn.snappedAudio) {
        this.activeTurn.snappedAudio = true;
        this.activeTurn.onSnap?.();
      }
      this.commitActiveTurn();
    }
    while (this.queue.length > 0) {
      this.startNextTurn();
      if (this.activeTurn) {
        this.activeTurn.snappedAudio = true;
        this.activeTurn.onSnap?.();
        this.commitActiveTurn();
      }
    }
    this.recoilAngle.set(0, 0, 0);
    this.recoilVel.set(0, 0, 0);
    this.root.rotation.set(0, 0, 0);
    this.root.updateMatrixWorld(true);
  }

  public getInteractableMeshes(): THREE.Object3D[] {
    const list: THREE.Object3D[] = [];
    for (const cv of this.cubies) {
      list.push(cv.bodyMesh);
      for (const t of cv.tiles) list.push(t.mesh);
    }
    return list;
  }

  public findCubieById(id: string): CubieVisual | undefined {
    return this.cubies.find((c) => c.id === id);
  }

  public enqueueMove(
    token: MultiMoveToken,
    opts: { durationMs?: number; onSnap?: () => void; onComplete?: () => void } = {}
  ): void {
    const spec = MULTI_MOVE_SPECS[token];
    const layers = resolveSliceLayers(this.order, spec.sliceKind);
    const baseDur = opts.durationMs ?? (spec.quarters === 2 ? 245 : 180);
    this.queue.push({
      token,
      axis: spec.axis,
      layers,
      targetAngle: spec.dir * spec.quarters * (Math.PI / 2),
      durationMs: baseDur,
      onSnap: opts.onSnap,
      onComplete: opts.onComplete,
    });
  }

  private easeMagLev(t: number): number {
    const c1 = 1.28;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }

  private startNextTurn(): void {
    if (this.activeTurn || this.queue.length === 0) return;

    if (this.targetExplode > 0 || this.currentExplode > 0.001) {
      this.targetExplode = 0;
      this.currentExplode = 0;
      for (const c of this.cubies) {
        c.group.position.set(
          c.gx * this.halfPitch,
          c.gy * this.halfPitch,
          c.gz * this.halfPitch
        );
      }
    }

    const job = this.queue.shift()!;
    this.pivot.rotation.set(0, 0, 0);
    this.pivot.position.set(0, 0, 0);

    const sliceCubies = this.cubies.filter((c) => {
      const coord = job.axis === 'x' ? c.gx : job.axis === 'y' ? c.gy : c.gz;
      return job.layers.includes(coord);
    });

    for (const c of sliceCubies) {
      this.pivot.add(c.group);
    }

    this.activeTurn = {
      ...job,
      cubies: sliceCubies,
      elapsed: 0,
      snappedAudio: false,
    };
  }

  private commitActiveTurn(): void {
    if (!this.activeTurn) return;
    const job = this.activeTurn;
    this.pivot.rotation[job.axis] = job.targetAngle;
    this.pivot.updateMatrix();

    const xAxis = new THREE.Vector3();
    const yAxis = new THREE.Vector3();
    const zAxis = new THREE.Vector3();
    const rotMat = new THREE.Matrix4();

    for (const c of job.cubies) {
      c.group.position.applyMatrix4(this.pivot.matrix);
      c.group.quaternion.premultiply(this.pivot.quaternion);
      this.root.add(c.group);

      c.gx = Math.round(c.group.position.x / this.halfPitch);
      c.gy = Math.round(c.group.position.y / this.halfPitch);
      c.gz = Math.round(c.group.position.z / this.halfPitch);
      c.group.position.set(
        c.gx * this.halfPitch,
        c.gy * this.halfPitch,
        c.gz * this.halfPitch
      );

      rotMat.makeRotationFromQuaternion(c.group.quaternion);
      rotMat.extractBasis(xAxis, yAxis, zAxis);
      xAxis.set(Math.round(xAxis.x), Math.round(xAxis.y), Math.round(xAxis.z));
      yAxis.set(Math.round(yAxis.x), Math.round(yAxis.y), Math.round(yAxis.z));
      zAxis.set(Math.round(zAxis.x), Math.round(zAxis.y), Math.round(zAxis.z));
      rotMat.makeBasis(xAxis, yAxis, zAxis);
      c.group.quaternion.setFromRotationMatrix(rotMat);
    }

    this.pivot.rotation.set(0, 0, 0);
    const doneCb = job.onComplete;
    this.activeTurn = null;
    if (doneCb) doneCb();
  }

  private setMaterialTransparency(mat: THREE.MeshPhysicalMaterial, opacity: number): void {
    mat.opacity = opacity;
    const needTrans = opacity < 0.985;
    if (mat.transparent !== needTrans) {
      mat.transparent = needTrans;
      mat.depthWrite = !needTrans;
      mat.needsUpdate = true;
    }
  }

  public update(dtSeconds: number, elapsedTime: number): void {
    const turnOpenFactor = this.activeTurn
      ? Math.sin(Math.min(1, (this.activeTurn.elapsed * 1000) / this.activeTurn.durationMs) * Math.PI)
      : 0;
    const pulse = 0.88 + 0.12 * Math.sin(elapsedTime * 3.8) + turnOpenFactor * 0.22;
    this.coreSphere.scale.setScalar(pulse);
    this.coreLight.intensity = 2.1 + turnOpenFactor * 3.8;

    // Spin counter-rotating gyroscopic core rings (accelerates cleanly during slice turns!)
    const ringBoost = 1 + turnOpenFactor * 4.5;
    this.coreRingA.rotation.y += dtSeconds * 1.15 * ringBoost;
    this.coreRingA.rotation.x += dtSeconds * 0.55 * ringBoost;
    this.coreRingB.rotation.z -= dtSeconds * 1.45 * ringBoost;
    this.coreRingB.rotation.y -= dtSeconds * 0.65 * ringBoost;

    // Subtle levitation breath + victory wave
    const idleFloat = Math.sin(elapsedTime * 1.85) * 0.045;
    if (this.victoryPulseTimer > 0) {
      this.victoryPulseTimer = Math.max(0, this.victoryPulseTimer - dtSeconds);
      const wave = Math.sin(this.victoryPulseTimer * Math.PI * 1.6);
      this.root.position.y = wave * 0.24;
    } else {
      this.root.position.y += (idleFloat - this.root.position.y) * Math.min(1, dtSeconds * 8);
    }

    // Damped spring kinetic recoil on cube root for tactile MagLev snap feel
    const stiffness = 175;
    const damping = 18;
    this.recoilVel.x += (-stiffness * this.recoilAngle.x - damping * this.recoilVel.x) * dtSeconds;
    this.recoilVel.y += (-stiffness * this.recoilAngle.y - damping * this.recoilVel.y) * dtSeconds;
    this.recoilVel.z += (-stiffness * this.recoilAngle.z - damping * this.recoilVel.z) * dtSeconds;
    this.recoilAngle.addScaledVector(this.recoilVel, dtSeconds);
    this.root.rotation.set(this.recoilAngle.x, this.recoilAngle.y, this.recoilAngle.z);

    this.startNextTurn();
    if (this.activeTurn) {
      const speedMult = this.queue.length > 0 ? 1.55 : 1.0;
      this.activeTurn.elapsed += dtSeconds * speedMult;
      const t = Math.min(1, (this.activeTurn.elapsed * 1000) / this.activeTurn.durationMs);
      const eased = this.easeMagLev(t);
      this.pivot.rotation[this.activeTurn.axis] = this.activeTurn.targetAngle * eased;

      if (!this.activeTurn.snappedAudio && t >= 0.68) {
        this.activeTurn.snappedAudio = true;
        // Tactile kinetic recoil kick along turn axis
        const impulse = Math.sign(this.activeTurn.targetAngle) * 0.22;
        this.recoilVel[this.activeTurn.axis] += impulse;
        this.activeTurn.onSnap?.();
      }

      if (t >= 1 || (this.queue.length > 0 && t >= 0.84)) {
        if (!this.activeTurn.snappedAudio) {
          this.activeTurn.snappedAudio = true;
          this.activeTurn.onSnap?.();
        }
        this.commitActiveTurn();
        this.startNextTurn();
      }
    }

    if (!this.activeTurn && Math.abs(this.currentExplode - this.targetExplode) > 0.001) {
      this.currentExplode += (this.targetExplode - this.currentExplode) * Math.min(1, dtSeconds * 9);
      for (const c of this.cubies) {
        const tier = c.type === 'corner' ? 0.78 : c.type === 'edge' ? 0.62 : 0.44;
        const mult = 1 + this.currentExplode * tier;
        c.group.position.set(
          c.gx * this.halfPitch * mult,
          c.gy * this.halfPitch * mult,
          c.gz * this.halfPitch * mult
        );
      }
    }

    // Update spark particles
    let sparksDirty = false;
    for (let i = 0; i < MAX_SPARKS; i++) {
      const p = this.sparkPool[i];
      if (p.life <= 0) continue;
      sparksDirty = true;
      p.life -= dtSeconds;
      if (p.life <= 0) {
        this.sparkPositions[i * 3 + 1] = 9999;
        continue;
      }
      const drag = Math.exp(-dtSeconds * 5.2);
      p.vx *= drag;
      p.vy *= drag;
      p.vz *= drag;
      this.sparkPositions[i * 3] += p.vx * dtSeconds;
      this.sparkPositions[i * 3 + 1] += p.vy * dtSeconds;
      this.sparkPositions[i * 3 + 2] += p.vz * dtSeconds;

      const fade = Math.max(0, p.life / p.maxLife);
      this.sparkColors[i * 3] *= 0.94 + 0.06 * fade;
      this.sparkColors[i * 3 + 1] *= 0.94 + 0.06 * fade;
      this.sparkColors[i * 3 + 2] *= 0.94 + 0.06 * fade;
    }
    if (sparksDirty) {
      (this.sparkGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.sparkGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    }

    // Update X-Ray Spotlight / Subtle / Full visual filters cleanly
    const lerpRate = Math.min(1, dtSeconds * 11);

    for (const c of this.cubies) {
      const isFocused = this.focusLevel === 'full' || this.focusedIds.has(c.id);
      const isTarget = this.targetHighlightIds.has(c.id);
      const isGhost = this.focusLevel === 'spotlight' && !isFocused;
      const isSubtleDim = this.focusLevel === 'subtle' && !isFocused;

      const targetBodyOpacity = isGhost ? 0.065 : 1.0;
      const nextBodyOpacity = c.bodyMat.opacity + (targetBodyOpacity - c.bodyMat.opacity) * lerpRate;
      this.setMaterialTransparency(c.bodyMat, nextBodyOpacity);

      for (const t of c.tiles) {
        const wantColor = isGhost
          ? this.ghostTileColor
          : isSubtleDim
            ? t.subtleColor
            : t.baseColor;
        const wantOpacity = isGhost ? 0.11 : 1.0;
        const wantEmissive = isTarget
          ? 0.22 + 0.11 * Math.sin(elapsedTime * 6.0)
          : isGhost
            ? 0.0
            : isSubtleDim
              ? 0.01
              : 0.045;

        t.mat.color.lerp(wantColor, lerpRate);
        const nextTileOpacity = t.mat.opacity + (wantOpacity - t.mat.opacity) * lerpRate;
        this.setMaterialTransparency(t.mat, nextTileOpacity);
        t.mat.emissiveIntensity += (wantEmissive - t.mat.emissiveIntensity) * lerpRate;
      }

      if (isTarget) {
        c.highlightWire.visible = true;
        c.highlightMat.color.copy(this.targetWireColor);
        c.highlightMat.opacity = 0.68 + 0.32 * Math.sin(elapsedTime * 7);
      } else if (isGhost) {
        // Sleek holographic blueprint wireframe on dimmed pieces in X-Ray Spotlight!
        c.highlightWire.visible = true;
        c.highlightMat.color.copy(this.ghostWireColor);
        c.highlightMat.opacity = 0.2;
      } else {
        c.highlightWire.visible = false;
      }
    }
  }
}
