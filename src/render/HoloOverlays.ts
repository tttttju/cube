import * as THREE from 'three';
import { COLOR_META, CubeModel } from '../core/CubeModel.ts';
import type { CubeColor, FaceName } from '../core/CubeModel.ts';
import { MULTI_MOVE_SPECS, MultiCubeModel, resolveSliceLayers } from '../core/MultiCubeModel.ts';
import type { CubeOrder, MultiMoveToken } from '../core/MultiCubeModel.ts';

export class HoloOverlays {
  public readonly root = new THREE.Group();

  // 1. 3D Holographic Guide Ribbon around active slice
  private guideGroup = new THREE.Group();
  private guideFlipGroup = new THREE.Group();
  private guideArcMat!: THREE.MeshBasicMaterial;
  private secondRingMesh!: THREE.Mesh;

  // 2. Safe-Zone Hexagonal Forcefield around Protected Layer
  private shieldGroup = new THREE.Group();
  private shieldMat!: THREE.MeshBasicMaterial;
  private shieldRingMat!: THREE.MeshBasicMaterial;
  private shieldEnabled = false;
  private shieldIntact = true;
  private lockFlashTimer = 0;

  // 3. Floor Front-Anchor Magnetic Compass
  private compassGroup = new THREE.Group();
  private frontBeaconMat!: THREE.MeshBasicMaterial;
  private compassRingMat!: THREE.MeshBasicMaterial;

  // 4. Floating Holographic Rear-View Shards (Dynamic 2x2 / 3x3 / 4x4 grids!)
  private mirrorsGroup = new THREE.Group();
  private mirrorOrder: CubeOrder = 3;
  private mirrorCells: Record<'L' | 'B' | 'D', THREE.MeshBasicMaterial[]> = {
    L: [],
    B: [],
    D: [],
  };

  constructor() {
    this.buildGuideRibbon();
    this.buildSafeZoneShield();
    this.buildFloorCompass();
    this.rebuildRearViewMirrors(3);
    this.root.add(this.mirrorsGroup);
  }

  private buildGuideRibbon(): void {
    this.guideArcMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.35, 1.85, 2.7),
      transparent: true,
      opacity: 0.94,
    });

    const span = Math.PI * 0.58;
    const radius = 2.22;
    const arcGeo = new THREE.TorusGeometry(radius, 0.055, 12, 40, span);
    const arcMesh = new THREE.Mesh(arcGeo, this.guideArcMat);
    arcMesh.rotation.z = -span / 2;
    this.guideFlipGroup.add(arcMesh);

    const arc2Geo = new THREE.TorusGeometry(radius - 0.17, 0.035, 10, 36, span);
    this.secondRingMesh = new THREE.Mesh(arc2Geo, this.guideArcMat);
    this.secondRingMesh.rotation.z = -span / 2;
    this.secondRingMesh.visible = false;
    this.guideFlipGroup.add(this.secondRingMesh);

    const coneGeo = new THREE.ConeGeometry(0.17, 0.42, 14);
    const coneMesh = new THREE.Mesh(coneGeo, this.guideArcMat);
    coneMesh.position.set(radius * Math.cos(span / 2), radius * Math.sin(span / 2), 0);
    coneMesh.rotation.z = span / 2;
    this.guideFlipGroup.add(coneMesh);

    this.guideGroup.add(this.guideFlipGroup);
    this.guideGroup.visible = false;
    this.root.add(this.guideGroup);
  }

  private buildSafeZoneShield(): void {
    this.shieldMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.85, 1.35, 0.25),
      wireframe: true,
      transparent: true,
      opacity: 0.36,
    });
    const hexCyl = new THREE.Mesh(new THREE.CylinderGeometry(2.34, 2.34, 1.05, 6, 1, false), this.shieldMat);
    hexCyl.position.y = -1.04;
    this.shieldGroup.add(hexCyl);

    this.shieldRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.1, 1.6, 0.3),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.0,
    });
    const shockRing = new THREE.Mesh(new THREE.RingGeometry(2.2, 2.55, 6), this.shieldRingMat);
    shockRing.rotation.x = -Math.PI / 2;
    shockRing.position.y = -1.55;
    this.shieldGroup.add(shockRing);

    this.shieldGroup.visible = false;
    this.root.add(this.shieldGroup);
  }

  private buildFloorCompass(): void {
    this.compassGroup.position.y = -2.42;

    this.compassRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.25, 1.1, 1.7),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.38,
    });
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(2.18, 2.26, 64), this.compassRingMat);
    outerRing.rotation.x = -Math.PI / 2;
    this.compassGroup.add(outerRing);

    const innerTicks = new THREE.Mesh(
      new THREE.RingGeometry(1.82, 1.85, 24),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.2,
      })
    );
    innerTicks.rotation.x = -Math.PI / 2;
    this.compassGroup.add(innerTicks);

    this.frontBeaconMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.2, 1.8, 0.7),
    });
    const beacon = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.44, 4), this.frontBeaconMat);
    beacon.rotation.x = Math.PI / 2;
    beacon.position.set(0, 0.02, 2.52);
    this.compassGroup.add(beacon);

    this.root.add(this.compassGroup);
  }

  private rebuildRearViewMirrors(order: CubeOrder): void {
    this.mirrorOrder = order;
    while (this.mirrorsGroup.children.length > 0) {
      this.mirrorsGroup.remove(this.mirrorsGroup.children[0]);
    }
    this.mirrorCells = { L: [], B: [], D: [] };

    const gridSpan = 1.24;
    const step = gridSpan / order;
    const cellSize = step * 0.86;
    const cellGeo = new THREE.PlaneGeometry(cellSize, cellSize);

    const makeMirrorShard = (
      face: 'L' | 'B' | 'D',
      pos: [number, number, number],
      rot: [number, number, number]
    ) => {
      const shard = new THREE.Group();
      shard.position.set(...pos);
      shard.rotation.set(...rot);

      const frameMat = new THREE.MeshBasicMaterial({
        color: 0x0b1220,
        transparent: true,
        opacity: 0.62,
        side: THREE.DoubleSide,
      });
      const backing = new THREE.Mesh(new THREE.PlaneGeometry(1.38, 1.38), frameMat);
      backing.position.z = -0.02;
      shard.add(backing);

      const borderGeo = new THREE.EdgesGeometry(new THREE.PlaneGeometry(1.4, 1.4));
      const border = new THREE.LineSegments(
        borderGeo,
        new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45 })
      );
      shard.add(border);

      const mats: THREE.MeshBasicMaterial[] = [];
      const half = (order - 1) / 2;

      for (let idx = 0; idx < order * order; idx++) {
        const r = Math.floor(idx / order);
        const c = idx % order;
        const m = new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.88,
          side: THREE.DoubleSide,
        });
        const cell = new THREE.Mesh(cellGeo, m);
        const px = face === 'D' ? (c - half) * step : (half - c) * step;
        const py = (half - r) * step;
        cell.position.set(px, py, 0);
        shard.add(cell);
        mats.push(m);
      }

      this.mirrorCells[face] = mats;
      this.mirrorsGroup.add(shard);
    };

    makeMirrorShard('L', [-3.4, 1.35, -1.6], [0.1, 0.55, 0]);
    makeMirrorShard('B', [1.55, 2.45, -3.1], [0.22, -0.32, 0]);
    makeMirrorShard('D', [-3.25, -1.25, -0.6], [-0.42, 0.52, 0]);
    this.mirrorsGroup.scale.setScalar(0.88);
  }

  public setMirrorsVisible(visible: boolean): void {
    this.mirrorsGroup.visible = visible;
  }

  public areMirrorsVisible(): boolean {
    return this.mirrorsGroup.visible;
  }

  public syncWithCube(cube: CubeModel | MultiCubeModel): void {
    const order: CubeOrder = cube instanceof MultiCubeModel ? cube.order : 3;
    if (order !== this.mirrorOrder) {
      this.rebuildRearViewMirrors(order);
    }

    const frontCol: CubeColor =
      cube instanceof MultiCubeModel ? cube.getDominantFaceColor('F') : cube.getCenterColor('F');
    const cHex = COLOR_META[frontCol].hex;
    const base = new THREE.Color(cHex);
    this.frontBeaconMat.color.setRGB(base.r * 1.45, base.g * 1.45, base.b * 1.45);

    const facelets = cube.toFacelets();
    for (const face of ['L', 'B', 'D'] as Array<'L' | 'B' | 'D'>) {
      const arr = facelets[face as FaceName];
      const mats = this.mirrorCells[face];
      for (let i = 0; i < mats.length && i < arr.length; i++) {
        mats[i].color.setHex(COLOR_META[arr[i]].hex);
      }
    }
  }

  /** Display 3D holographic directional arc for any 2x2 / 3x3 / 4x4 move */
  public showMoveGuide(token: MultiMoveToken | null, isCorrection = false, order: CubeOrder = 3): void {
    if (!token) {
      this.guideGroup.visible = false;
      return;
    }

    const spec = MULTI_MOVE_SPECS[token];
    const layers = resolveSliceLayers(order, spec.sliceKind);
    const halfPitch = 3.12 / (2 * order);
    const avgCoord = layers.reduce((acc, v) => acc + v, 0) / layers.length;
    const layerOffset = avgCoord * halfPitch;

    this.guideGroup.visible = true;
    this.guideGroup.position.set(0, 0, 0);

    const isWide = spec.sliceKind === 'wide_pos' || spec.sliceKind === 'wide_neg';
    const isWhole = spec.sliceKind === 'all';

    if (isCorrection) {
      this.guideArcMat.color.setRGB(2.4, 1.35, 0.2); // Amber Undo
    } else if (isWhole) {
      this.guideArcMat.color.setRGB(0.4, 2.2, 1.4); // Emerald Whole-Cube
    } else if (isWide) {
      this.guideArcMat.color.setRGB(1.85, 0.85, 2.75); // Violet-Cyan Wide 2-Layer!
    } else {
      this.guideArcMat.color.setRGB(0.35, 1.9, 2.75); // Neon Cyan Slice
    }

    this.secondRingMesh.visible = spec.quarters === 2 || isWide || isWhole;

    const basis = new THREE.Matrix4();
    if (spec.axis === 'x') {
      this.guideGroup.position.x = layerOffset;
      basis.makeBasis(
        new THREE.Vector3(0, 0, 1),
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(-1, 0, 0)
      );
      this.guideGroup.quaternion.setFromRotationMatrix(basis);
      this.guideFlipGroup.scale.set(1, spec.dir === -1 ? 1 : -1, 1);
    } else if (spec.axis === 'y') {
      this.guideGroup.position.y = layerOffset;
      basis.makeBasis(
        new THREE.Vector3(0, 0, 1),
        new THREE.Vector3(-1, 0, 0),
        new THREE.Vector3(0, -1, 0)
      );
      this.guideGroup.quaternion.setFromRotationMatrix(basis);
      this.guideFlipGroup.scale.set(1, spec.dir === -1 ? 1 : -1, 1);
    } else {
      this.guideGroup.position.z = layerOffset;
      basis.makeBasis(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(1, 0, 0),
        new THREE.Vector3(0, 0, -1)
      );
      this.guideGroup.quaternion.setFromRotationMatrix(basis);
      this.guideFlipGroup.scale.set(1, spec.dir === -1 ? 1 : -1, 1);
    }
  }

  public setSafeZoneShield(enabled: boolean, intact: boolean): void {
    const wasBorrowed = this.shieldEnabled && !this.shieldIntact;
    this.shieldEnabled = enabled;
    this.shieldGroup.visible = enabled;

    if (enabled && wasBorrowed && intact) {
      this.lockFlashTimer = 0.7;
    }
    this.shieldIntact = intact;

    if (intact) {
      this.shieldMat.color.setRGB(1.9, 1.4, 0.25);
    } else {
      this.shieldMat.color.setRGB(0.35, 1.85, 2.6);
    }
  }

  public update(dtSeconds: number, elapsedTime: number): void {
    if (this.guideGroup.visible) {
      this.guideArcMat.opacity = 0.78 + 0.22 * Math.sin(elapsedTime * 6.5);
    }

    if (this.shieldGroup.visible) {
      this.shieldMat.opacity = this.shieldIntact
        ? 0.34 + 0.08 * Math.sin(elapsedTime * 3.0)
        : 0.42 + 0.16 * Math.sin(elapsedTime * 8.0);

      if (this.lockFlashTimer > 0) {
        this.lockFlashTimer = Math.max(0, this.lockFlashTimer - dtSeconds);
        this.shieldRingMat.opacity = this.lockFlashTimer * 1.1;
      } else {
        this.shieldRingMat.opacity = 0;
      }
    }
  }
}
