import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { COLOR_META, CubeModel, DEFAULT_FACE_COLORS, FACE_NORMALS, MOVE_DEFS } from '../core/CubeModel.ts';
import type { Axis, CubeColor, CubieType, FaceName, MoveToken } from '../core/CubeModel.ts';

export type FocusVisualLevel = 'spotlight' | 'subtle' | 'full';

interface TileVisual {
  face: FaceName;
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
}

export interface CubieVisual {
  id: string;
  type: CubieType;
  group: THREE.Group;
  bodyMesh: THREE.Mesh;
  bodyMat: THREE.MeshStandardMaterial;
  tiles: TileVisual[];
  highlightWire: THREE.LineSegments;
  highlightMat: THREE.LineBasicMaterial;
  gx: number;
  gy: number;
  gz: number;
}

interface QueuedTurn {
  token: MoveToken;
  axis: Axis;
  layers: number[];
  targetAngle: number;
  durationMs: number;
  onSnap?: () => void;
  onComplete?: () => void;
}

const STEP = 1.04;

export class CubeRig {
  public readonly root = new THREE.Group();
  public cubies: CubieVisual[] = [];

  private pivot = new THREE.Group();
  private coreGroup = new THREE.Group();
  private coreSphere!: THREE.Mesh;
  private coreLight!: THREE.PointLight;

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

  constructor() {
    this.root.add(this.pivot);
    this.buildMagneticCore();
    this.rebuildFromModel(new CubeModel());
  }

  private buildMagneticCore(): void {
    // HDR emissive color (> 1.0) triggers selective UnrealBloomPass!
    const coreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.5, 1.9, 2.6),
    });
    this.coreSphere = new THREE.Mesh(new THREE.SphereGeometry(0.58, 24, 24), coreMat);
    this.coreGroup.add(this.coreSphere);

    const spokeGeo = new THREE.CylinderGeometry(0.11, 0.11, 2.08, 14);
    const spokeMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.25, 1.35, 2.1),
    });
    const sx = new THREE.Mesh(spokeGeo, spokeMat);
    sx.rotation.z = Math.PI / 2;
    const sy = new THREE.Mesh(spokeGeo, spokeMat);
    const sz = new THREE.Mesh(spokeGeo, spokeMat);
    sz.rotation.x = Math.PI / 2;
    this.coreGroup.add(sx, sy, sz);

    this.coreLight = new THREE.PointLight(0x38bdf8, 2.4, 5.5);
    this.coreGroup.add(this.coreLight);

    this.root.add(this.coreGroup);
  }

  /** Sync 3D cubies cleanly to match any logical CubeModel (e.g. reset, preset, or 54-sticker rescue) */
  public rebuildFromModel(model: CubeModel): void {
    this.queue = [];
    this.activeTurn = null;
    this.pivot.rotation.set(0, 0, 0);

    for (const cv of this.cubies) {
      this.root.remove(cv.group);
      this.pivot.remove(cv.group);
    }
    this.cubies = [];

    const bodyGeo = new RoundedBoxGeometry(0.97, 0.97, 0.97, 4, 0.11);
    const tileGeo = new RoundedBoxGeometry(0.79, 0.79, 0.045, 3, 0.06);
    const wireGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.03, 1.03, 1.03));

    for (const piece of model.pieces) {
      const group = new THREE.Group();
      group.userData.cubieId = piece.id;

      const bodyMat = new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.27,
        metalness: 0.68,
        transparent: true,
        opacity: 1.0,
      });
      const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
      bodyMesh.userData.cubieId = piece.id;
      group.add(bodyMesh);

      const tiles: TileVisual[] = [];
      for (const [face, col] of Object.entries(piece.stickers) as [FaceName, CubeColor][]) {
        const hex = COLOR_META[col ?? DEFAULT_FACE_COLORS[face]].hex;
        const baseColor = new THREE.Color(hex);
        const mat = new THREE.MeshStandardMaterial({
          color: baseColor.clone(),
          emissive: baseColor.clone(),
          emissiveIntensity: 0.07,
          roughness: 0.2,
          metalness: 0.08,
          transparent: true,
          opacity: 1.0,
        });
        const tileMesh = new THREE.Mesh(tileGeo, mat);
        tileMesh.userData.cubieId = piece.id;
        tileMesh.userData.faceName = face;

        const [nx, ny, nz] = FACE_NORMALS[face];
        const offset = 0.478;
        tileMesh.position.set(nx * offset, ny * offset, nz * offset);
        if (nx !== 0) {
          tileMesh.rotation.y = nx * (Math.PI / 2);
        } else if (ny !== 0) {
          tileMesh.rotation.x = -ny * (Math.PI / 2);
        } else if (nz === -1) {
          tileMesh.rotation.y = Math.PI;
        }

        group.add(tileMesh);
        tiles.push({ face, mesh: tileMesh, mat, baseColor });
      }

      // HDR glowing wireframe for active target piece
      const highlightMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(0.45, 2.0, 2.7),
        transparent: true,
        opacity: 0.0,
      });
      const highlightWire = new THREE.LineSegments(wireGeo, highlightMat);
      highlightWire.visible = false;
      group.add(highlightWire);

      group.position.set(piece.x * STEP, piece.y * STEP, piece.z * STEP);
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
        gx: piece.x,
        gy: piece.y,
        gz: piece.z,
      });
    }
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

  /** Set Stage 0 skeleton explode factor (0 = assembled, 1 = exploded) */
  public setExplodeAmount(amount: number): void {
    this.targetExplode = Math.max(0, Math.min(1, amount));
  }

  public getExplodeAmount(): number {
    return this.targetExplode;
  }

  public triggerVictoryPulse(): void {
    this.victoryPulseTimer = 1.35;
  }

  public isBusy(): boolean {
    return this.activeTurn !== null || this.queue.length > 0;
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
    token: MoveToken,
    opts: { durationMs?: number; onSnap?: () => void; onComplete?: () => void } = {}
  ): void {
    const def = MOVE_DEFS[token];
    const baseDur = opts.durationMs ?? (def.quarters === 2 ? 250 : 185);
    this.queue.push({
      token,
      axis: def.axis,
      layers: def.layers,
      targetAngle: def.dir * def.quarters * (Math.PI / 2),
      durationMs: baseDur,
      onSnap: opts.onSnap,
      onComplete: opts.onComplete,
    });
  }

  /** MagLev spring-overshoot easing curve */
  private easeMagLev(t: number): number {
    const c1 = 1.28;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }

  private startNextTurn(): void {
    if (this.activeTurn || this.queue.length === 0) return;

    // Collapse explode immediately if player rotates layers
    if (this.targetExplode > 0 || this.currentExplode > 0.001) {
      this.targetExplode = 0;
      this.currentExplode = 0;
      for (const c of this.cubies) {
        c.group.position.set(c.gx * STEP, c.gy * STEP, c.gz * STEP);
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

      c.gx = Math.round(c.group.position.x / STEP);
      c.gy = Math.round(c.group.position.y / STEP);
      c.gz = Math.round(c.group.position.z / STEP);
      c.group.position.set(c.gx * STEP, c.gy * STEP, c.gz * STEP);

      // Drift-free exact 90-degree orthogonal basis snap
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

  public update(dtSeconds: number, elapsedTime: number): void {
    // 1. Core pulse & gap light intensity boost during 45-degree corner cutting!
    const turnOpenFactor = this.activeTurn
      ? Math.sin(Math.min(1, (this.activeTurn.elapsed * 1000) / this.activeTurn.durationMs) * Math.PI)
      : 0;
    const pulse = 0.88 + 0.12 * Math.sin(elapsedTime * 3.8) + turnOpenFactor * 0.18;
    this.coreSphere.scale.setScalar(pulse);
    this.coreLight.intensity = 2.0 + turnOpenFactor * 3.2;

    // 2. Victory zero-gravity levitation pulse
    if (this.victoryPulseTimer > 0) {
      this.victoryPulseTimer = Math.max(0, this.victoryPulseTimer - dtSeconds);
      const wave = Math.sin(this.victoryPulseTimer * Math.PI * 1.5);
      this.root.position.y = wave * 0.22;
    } else {
      this.root.position.y += (0 - this.root.position.y) * 0.15;
    }

    // 3. Corner-cutting fast queue acceleration: if more moves are waiting in queue, speed up current move!
    this.startNextTurn();
    if (this.activeTurn) {
      const speedMult = this.queue.length > 0 ? 1.55 : 1.0;
      this.activeTurn.elapsed += dtSeconds * speedMult;
      const t = Math.min(1, (this.activeTurn.elapsed * 1000) / this.activeTurn.durationMs);
      const eased = this.easeMagLev(t);
      this.pivot.rotation[this.activeTurn.axis] = this.activeTurn.targetAngle * eased;

      if (!this.activeTurn.snappedAudio && t >= 0.68) {
        this.activeTurn.snappedAudio = true;
        this.activeTurn.onSnap?.();
      }

      // Corner-cutting: if next move is queued and we passed 84%, snap immediately & start next move!
      if (t >= 1 || (this.queue.length > 0 && t >= 0.84)) {
        if (!this.activeTurn.snappedAudio) {
          this.activeTurn.snappedAudio = true;
          this.activeTurn.onSnap?.();
        }
        this.commitActiveTurn();
        this.startNextTurn();
      }
    }

    // 4. Stage 0 Explode smooth interpolation
    if (!this.activeTurn && Math.abs(this.currentExplode - this.targetExplode) > 0.001) {
      this.currentExplode += (this.targetExplode - this.currentExplode) * Math.min(1, dtSeconds * 9);
      for (const c of this.cubies) {
        const tier = c.type === 'corner' ? 0.78 : c.type === 'edge' ? 0.62 : 0.44;
        const mult = 1 + this.currentExplode * tier;
        c.group.position.set(c.gx * STEP * mult, c.gy * STEP * mult, c.gz * STEP * mult);
      }
    }

    // 5. Smooth X-Ray Focus Dimming & Target Wireframe Glow
    const dimColor = new THREE.Color(0x1e293b);
    const lerpRate = Math.min(1, dtSeconds * 10);

    for (const c of this.cubies) {
      const isFocused = this.focusLevel === 'full' || this.focusedIds.has(c.id);
      const isTarget = this.targetHighlightIds.has(c.id);

      const targetBodyOpacity =
        this.focusLevel === 'spotlight' && !isFocused ? 0.18 : 1.0;
      c.bodyMat.opacity += (targetBodyOpacity - c.bodyMat.opacity) * lerpRate;

      for (const t of c.tiles) {
        const wantColor =
          this.focusLevel === 'spotlight' && !isFocused ? dimColor : t.baseColor;
        const wantOpacity =
          this.focusLevel === 'spotlight' && !isFocused ? 0.16 : 1.0;
        const wantEmissive = isTarget
          ? 0.24 + 0.12 * Math.sin(elapsedTime * 6)
          : isFocused
            ? 0.07
            : 0.0;

        t.mat.color.lerp(wantColor, lerpRate);
        t.mat.opacity += (wantOpacity - t.mat.opacity) * lerpRate;
        t.mat.emissiveIntensity += (wantEmissive - t.mat.emissiveIntensity) * lerpRate;
      }

      if (isTarget) {
        c.highlightWire.visible = true;
        const pulseOp = 0.68 + 0.32 * Math.sin(elapsedTime * 7);
        c.highlightMat.opacity = pulseOp;
      } else {
        c.highlightWire.visible = false;
      }
    }
  }
}
