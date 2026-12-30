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
 * Multi-Order (2x2 / 3x3 / 4x4) Desktop + iPad/Touch 3D Surface Swipe & Multi-Touch Controller:
 * - Single-finger drag on any cubie face -> resolves outer slice, inner 4x4 slice, wide 2-layer turn
 *   (via Shift key OR touch `wideSwipeEnabled` toggle), or 3x3 middle-band whole-cube rotation.
 * - Single-finger drag on background -> smooth spherical camera orbit.
 * - Two-finger pinch on iPad / touchscreens -> smooth zoom + gentle two-finger orbit, safely
 *   cancelling accidental single-finger cube swipes so palm/pinch touches never misfire turns!
 */
export class GestureController {
  public wideSwipeEnabled = false;

  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();

  private mode: 'none' | 'orbit' | 'cube_pending' | 'cube_swiped' | 'pinch' = 'none';
  private activePointers = new Map<number, { x: number; y: number }>();
  private primaryPointerId: number | null = null;
  private primaryPointerType = 'mouse';

  private startX = 0;
  private startY = 0;
  private prevX = 0;
  private prevY = 0;
  private shiftHeld = false;

  // Two-finger pinch state
  private prevPinchDist = 0;
  private prevPinchMidX = 0;
  private prevPinchMidY = 0;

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

  private getPinchMetrics(): { dist: number; midX: number; midY: number } | null {
    if (this.activePointers.size < 2) return null;
    const pts = Array.from(this.activePointers.values());
    const a = pts[0];
    const b = pts[1];
    return {
      dist: Math.hypot(b.x - a.x, b.y - a.y),
      midX: (a.x + b.x) * 0.5,
      midY: (a.y + b.y) * 0.5,
    };
  }

  private bindEvents(): void {
    this.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

    // Prevent iPadOS Safari native page pinch-zoom inside the 3D viewport
    const blockSafariGesture = (e: Event) => e.preventDefault();
    this.domElement.addEventListener('gesturestart', blockSafariGesture, { passive: false });
    this.domElement.addEventListener('gesturechange', blockSafariGesture, { passive: false });
    this.domElement.addEventListener('gestureend', blockSafariGesture, { passive: false });

    this.domElement.addEventListener('pointerdown', (e) => {
      try {
        this.domElement.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure on synthetic/cancelled pointers
      }

      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      // Transition cleanly into two-finger pinch-to-zoom without triggering a misfired cube turn!
      if (this.activePointers.size >= 2) {
        const metrics = this.getPinchMetrics();
        if (metrics) {
          this.mode = 'pinch';
          this.primaryPointerId = null;
          this.prevPinchDist = metrics.dist;
          this.prevPinchMidX = metrics.midX;
          this.prevPinchMidY = metrics.midY;
        }
        return;
      }

      this.primaryPointerId = e.pointerId;
      this.primaryPointerType = e.pointerType || 'mouse';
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
      if (this.activePointers.has(e.pointerId)) {
        this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      if (this.mode === 'pinch') {
        const metrics = this.getPinchMetrics();
        if (!metrics) return;
        const distDelta = metrics.dist - this.prevPinchDist;
        const midDx = metrics.midX - this.prevPinchMidX;
        const midDy = metrics.midY - this.prevPinchMidY;

        this.prevPinchDist = metrics.dist;
        this.prevPinchMidX = metrics.midX;
        this.prevPinchMidY = metrics.midY;

        if (Math.abs(distDelta) > 0.5) {
          this.sceneMgr.zoomBy(-distDelta * 3.4);
        }
        if (Math.hypot(midDx, midDy) > 0.5) {
          this.sceneMgr.orbitBy(midDx * 0.72, midDy * 0.72);
        }
        return;
      }

      if (this.mode === 'none' || e.pointerId !== this.primaryPointerId) return;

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
        const swipeThreshold = this.primaryPointerType === 'touch' ? 18 : 15;
        if (dist >= swipeThreshold) {
          this.mode = 'cube_swiped';
          const useWide = e.shiftKey || this.shiftHeld || this.wideSwipeEnabled;
          const move = this.resolveSliceMoveFromSwipe(totalDx, totalDy, useWide);
          if (move) {
            this.callbacks.onMove(move);
          }
        }
      }
    });

    const endGesture = (e: PointerEvent) => {
      this.activePointers.delete(e.pointerId);

      if (this.mode === 'pinch') {
        if (this.activePointers.size < 2) {
          this.mode = 'none';
          this.primaryPointerId = null;
          this.sceneMgr.onOrbitRelease();
        }
        return;
      }

      if (e.pointerId !== this.primaryPointerId) return;

      if (this.mode === 'cube_pending') {
        const dist = Math.hypot(e.clientX - this.startX, e.clientY - this.startY);
        const tapTolerance = this.primaryPointerType === 'touch' ? 14 : 10;
        if (dist < tapTolerance && this.hitCubieId) {
          this.callbacks.onCubieClick?.(this.hitCubieId);
        }
      } else if (this.mode === 'orbit') {
        this.sceneMgr.onOrbitRelease();
      }
      this.mode = 'none';
      this.primaryPointerId = null;
    };

    this.domElement.addEventListener('pointerup', endGesture);
    this.domElement.addEventListener('pointercancel', endGesture);
    this.domElement.addEventListener('lostpointercapture', (e) => {
      this.activePointers.delete(e.pointerId);
      if (e.pointerId === this.primaryPointerId) {
        this.mode = 'none';
        this.primaryPointerId = null;
      }
    });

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
