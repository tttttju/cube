import * as THREE from 'three';
import type { Axis } from '../core/CubeModel.ts';
import { MULTI_MOVE_SPECS } from '../core/MultiCubeModel.ts';
import type { MultiMoveToken, SliceKind } from '../core/MultiCubeModel.ts';
import { CubeRig } from '../render/CubeRig.ts';
import { SceneManager } from '../render/SceneManager.ts';

export interface GestureCallbacks {
  onMove: (token: MultiMoveToken) => void;
  onCubieClick?: (cubieId: string) => void;
}

/**
 * Multi-Order (2x2 / 3x3 / 4x4) 3D Surface Swipe-to-Turn + Orbit Camera Controller:
 * - Drag starting on any cubie face -> projects perpendicular rotation tangent vectors
 *   onto 2D screen space and matches exact outer slice, inner 4x4 slice (`r/u/f/l/d/b`),
 *   wide 2-layer turn (`Rw/Uw/...` when holding Shift!), or 3x3 middle-band whole-cube rotation!
 */
export class GestureController {
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();

  private mode: 'none' | 'orbit' | 'cube_pending' | 'cube_swiped' = 'none';
  private startX = 0;
  private startY = 0;
  private prevX = 0;
  private prevY = 0;
  private shiftHeld = false;

  private hitPointWorld = new THREE.Vector3();
  private hitNormalWorld = new THREE.Vector3();
  private hitCubieId = '';
  private hitGrid: [number, number, number] = [0, 0, 0];

  constructor(
    private domElement: HTMLElement,
    private sceneMgr: SceneManager,
    private rig: CubeRig,
    private callbacks: GestureCallbacks
  ) {
    this.bindEvents();
  }

  private bindEvents(): void {
    this.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

    this.domElement.addEventListener('pointerdown', (e) => {
      this.domElement.setPointerCapture(e.pointerId);
      this.startX = e.clientX;
      this.startY = e.clientY;
      this.prevX = e.clientX;
      this.prevY = e.clientY;
      this.shiftHeld = e.shiftKey;

      if (e.button === 2) {
        this.mode = 'orbit';
        return;
      }

      const hit = this.pickCubie(e.clientX, e.clientY);
      if (hit) {
        this.mode = 'cube_pending';
        this.hitPointWorld.copy(hit.point);
        this.hitNormalWorld.copy(hit.normal);
        this.hitCubieId = hit.cubieId;
        this.hitGrid = hit.grid;
      } else {
        this.mode = 'orbit';
      }
    });

    this.domElement.addEventListener('pointermove', (e) => {
      if (this.mode === 'none') return;

      if (this.mode === 'orbit') {
        const dx = e.clientX - this.prevX;
        const dy = e.clientY - this.prevY;
        this.prevX = e.clientX;
        this.prevY = e.clientY;
        this.sceneMgr.orbitBy(dx, dy);
        return;
      }

      if (this.mode === 'cube_pending') {
        const totalDx = e.clientX - this.startX;
        const totalDy = e.clientY - this.startY;
        const dist = Math.hypot(totalDx, totalDy);
        if (dist >= 15) {
          this.mode = 'cube_swiped';
          const move = this.resolveSliceMoveFromSwipe(totalDx, totalDy, e.shiftKey || this.shiftHeld);
          if (move) {
            this.callbacks.onMove(move);
          }
        }
      }
    });

    const endGesture = (e: PointerEvent) => {
      if (this.mode === 'cube_pending') {
        const dist = Math.hypot(e.clientX - this.startX, e.clientY - this.startY);
        if (dist < 10 && this.hitCubieId) {
          this.callbacks.onCubieClick?.(this.hitCubieId);
        }
      } else if (this.mode === 'orbit') {
        this.sceneMgr.onOrbitRelease();
      }
      this.mode = 'none';
    };

    this.domElement.addEventListener('pointerup', endGesture);
    this.domElement.addEventListener('pointercancel', endGesture);

    this.domElement.addEventListener('dblclick', (e) => {
      if (!this.pickCubie(e.clientX, e.clientY)) {
        this.sceneMgr.resetView();
      }
    });

    this.domElement.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.sceneMgr.zoomBy(e.deltaY);
      },
      { passive: false }
    );
  }

  private pickCubie(
    clientX: number,
    clientY: number
  ): {
    cubieId: string;
    point: THREE.Vector3;
    normal: THREE.Vector3;
    grid: [number, number, number];
  } | null {
    const rect = this.domElement.getBoundingClientRect();
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.ndc, this.sceneMgr.camera);
    // If an animation is mid-flight and the pointer ray aims at the cube volume,
    // settle pending turns first so raycast normals and cubie grid coords stay 100% consistent!
    if (this.rig.isBusy()) {
      const cubeBound = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 2.85);
      if (this.raycaster.ray.intersectsSphere(cubeBound)) {
        this.rig.flushPendingTurns();
      } else {
        return null;
      }
    }

    const hits = this.raycaster.intersectObjects(this.rig.getInteractableMeshes(), false);
    if (hits.length === 0) return null;

    const first = hits[0];
    const cubieId = first.object.userData.cubieId as string | undefined;
    if (!cubieId) return null;
    const cv = this.rig.findCubieById(cubieId);
    if (!cv) return null;

    const worldNormal = first.face
      ? first.face.normal.clone().transformDirection(first.object.matrixWorld)
      : first.point.clone().normalize();

    const ax = Math.abs(worldNormal.x);
    const ay = Math.abs(worldNormal.y);
    const az = Math.abs(worldNormal.z);
    const snapped = new THREE.Vector3();
    if (ax >= ay && ax >= az) snapped.set(Math.sign(worldNormal.x), 0, 0);
    else if (ay >= ax && ay >= az) snapped.set(0, Math.sign(worldNormal.y), 0);
    else snapped.set(0, 0, Math.sign(worldNormal.z));

    return {
      cubieId,
      point: first.point.clone(),
      normal: snapped,
      grid: [cv.gx, cv.gy, cv.gz],
    };
  }

  private resolveSliceMoveFromSwipe(dx: number, dy: number, wideModifier: boolean): MultiMoveToken | null {
    const swipe2D = new THREE.Vector2(dx, dy).normalize();
    const rect = this.domElement.getBoundingClientRect();

    const worldToScreen = (p: THREE.Vector3): THREE.Vector2 => {
      const proj = p.clone().project(this.sceneMgr.camera);
      return new THREE.Vector2(
        ((proj.x + 1) * 0.5) * rect.width,
        ((-proj.y + 1) * 0.5) * rect.height
      );
    };

    const p0Screen = worldToScreen(this.hitPointWorld);
    const [gx, gy, gz] = this.hitGrid;

    const candidateAxes: Axis[] = [];
    if (Math.abs(this.hitNormalWorld.x) < 0.5) candidateAxes.push('x');
    if (Math.abs(this.hitNormalWorld.y) < 0.5) candidateAxes.push('y');
    if (Math.abs(this.hitNormalWorld.z) < 0.5) candidateAxes.push('z');

    let bestScore = -1;
    let bestAxis: Axis = 'y';
    let bestDir: -1 | 1 = -1;

    for (const axis of candidateAxes) {
      const omegaAxis =
        axis === 'x'
          ? new THREE.Vector3(1, 0, 0)
          : axis === 'y'
            ? new THREE.Vector3(0, 1, 0)
            : new THREE.Vector3(0, 0, 1);

      for (const dir of [-1, 1] as Array<-1 | 1>) {
        const tangent = omegaAxis.clone().multiplyScalar(dir).cross(this.hitPointWorld);
        if (tangent.lengthSq() < 1e-5) continue;
        const p1World = this.hitPointWorld.clone().addScaledVector(tangent.normalize(), 0.4);
        const p1Screen = worldToScreen(p1World);
        const screenDir = p1Screen.sub(p0Screen);
        if (screenDir.lengthSq() < 1) continue;
        screenDir.normalize();

        const dot = screenDir.dot(swipe2D);
        if (dot > bestScore) {
          bestScore = dot;
          bestAxis = axis;
          bestDir = dir;
        }
      }
    }

    if (bestScore < 0.35) return null;

    const layerCoord = bestAxis === 'x' ? gx : bestAxis === 'y' ? gy : gz;
    const maxC = this.rig.order - 1;

    let targetKind: SliceKind;
    if (layerCoord === 0) {
      targetKind = 'all';
    } else if (this.rig.order === 4 && wideModifier) {
      targetKind = layerCoord > 0 ? 'wide_pos' : 'wide_neg';
    } else if (Math.abs(layerCoord) === maxC) {
      targetKind = layerCoord > 0 ? 'outer_pos' : 'outer_neg';
    } else {
      // 4x4 inner slice (+1 or -1)
      targetKind = layerCoord > 0 ? 'inner_pos' : 'inner_neg';
    }

    for (const [tok, spec] of Object.entries(MULTI_MOVE_SPECS)) {
      if (
        spec.sliceKind === targetKind &&
        spec.axis === bestAxis &&
        spec.dir === bestDir &&
        spec.quarters === 1
      ) {
        return tok as MultiMoveToken;
      }
    }

    return null;
  }
}
