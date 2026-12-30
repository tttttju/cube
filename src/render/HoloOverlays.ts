import * as THREE from 'three';
import { COLOR_META, CubeModel } from '../core/CubeModel.ts';
import type { CubeColor, FaceName } from '../core/CubeModel.ts';
import { MULTI_MOVE_SPECS, MultiCubeModel, resolveSliceLayers } from '../core/MultiCubeModel.ts';
import type { CubeOrder, MultiMoveToken } from '../core/MultiCubeModel.ts';

interface MirrorShardBundle {
  face: 'L' | 'B' | 'D';
  group: THREE.Group;
  baseY: number;
  phase: number;
  fadeOpacity: number;
  frameMat: THREE.MeshBasicMaterial;
  borderMat: THREE.LineBasicMaterial;
  labelMat: THREE.MeshBasicMaterial;
  cellMats: THREE.MeshBasicMaterial[];
}

export class HoloOverlays {
  public readonly root = new THREE.Group();

  // 1. 3D GLSL Flowing-Chevron Holographic Guide Ribbon
  private guideGroup = new THREE.Group();
  private guideFlipGroup = new THREE.Group();
  private guideFlowMat!: THREE.ShaderMaterial;
  private guideTipMat!: THREE.MeshBasicMaterial;
  private secondRingMesh!: THREE.Mesh;

  // 2. Fresnel Honeycomb Hex-Grid Safe-Zone Forcefield
  private shieldGroup = new THREE.Group();
  private shieldShaderMat!: THREE.ShaderMaterial;
  private shockRingMesh!: THREE.Mesh;
  private shieldRingMat!: THREE.MeshBasicMaterial;
  private shieldEnabled = false;
  private shieldIntact = true;
  private lockFlashTimer = 0;

  // 3. Holographic Stage Pedestal, Contact Shadow & Front-Anchor Beacon
  private compassGroup = new THREE.Group();
  private stageGridMat!: THREE.ShaderMaterial;
  private contactShadowMesh!: THREE.Mesh;
  private frontBeaconMat!: THREE.MeshBasicMaterial;
  private frontAuraMat!: THREE.MeshBasicMaterial;

  // 4. Labelled Floating Rear-View Glass Shards (Dynamic 2x2 / 3x3 / 4x4 + Smart Camera Auto-Fade)
  private mirrorsGroup = new THREE.Group();
  private mirrorOrder: CubeOrder = 3;
  private mirrorShards: MirrorShardBundle[] = [];
  private mirrorDisposables: Array<{ dispose(): void }> = [];

  constructor() {
    this.buildGuideRibbon();
    this.buildSafeZoneShield();
    this.buildFloorCompass();
    this.rebuildRearViewMirrors(3);
    this.root.add(this.mirrorsGroup);
  }

  private buildGuideRibbon(): void {
    this.guideFlowMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(0.35, 1.9, 2.75) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColor;
        varying vec2 vUv;

        void main() {
          // vUv.x runs 0.0 (tail) -> 1.0 (arrowhead) along TorusGeometry arc
          float tailFade = smoothstep(0.0, 0.22, vUv.x);
          float tipBoost = smoothstep(0.76, 1.0, vUv.x) * 0.65;

          // Flowing directional plasma pulses traveling tail -> tip
          float flow = fract(vUv.x * 4.2 - uTime * 2.8);
          float pulse = smoothstep(0.0, 0.28, flow) * (1.0 - smoothstep(0.36, 0.95, flow));
          float secondaryPulse = 0.5 + 0.5 * sin(vUv.x * 16.0 - uTime * 9.0);

          float intensity = 0.42 + pulse * 1.15 + secondaryPulse * 0.14 + tipBoost;
          float alpha = tailFade * (0.45 + pulse * 0.55);

          gl_FragColor = vec4(uColor * intensity, clamp(alpha, 0.0, 1.0));
        }
      `,
    });

    this.guideTipMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.45, 2.15, 2.95),
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const span = Math.PI * 0.6;
    const radius = 2.24;
    const arcGeo = new THREE.TorusGeometry(radius, 0.06, 14, 48, span);
    const arcMesh = new THREE.Mesh(arcGeo, this.guideFlowMat);
    arcMesh.rotation.z = -span / 2;
    this.guideFlipGroup.add(arcMesh);

    const arc2Geo = new THREE.TorusGeometry(radius - 0.18, 0.036, 12, 42, span);
    this.secondRingMesh = new THREE.Mesh(arc2Geo, this.guideFlowMat);
    this.secondRingMesh.rotation.z = -span / 2;
    this.secondRingMesh.visible = false;
    this.guideFlipGroup.add(this.secondRingMesh);

    // Sleek holographic arrowhead cone
    const coneGeo = new THREE.ConeGeometry(0.175, 0.44, 16);
    const coneMesh = new THREE.Mesh(coneGeo, this.guideTipMat);
    coneMesh.position.set(radius * Math.cos(span / 2), radius * Math.sin(span / 2), 0);
    coneMesh.rotation.z = span / 2;
    this.guideFlipGroup.add(coneMesh);

    this.guideGroup.add(this.guideFlipGroup);
    this.guideGroup.visible = false;
    this.root.add(this.guideGroup);
  }

  /** Fresnel + Procedural Hexagonal Honeycomb Forcefield Shader */
  private buildSafeZoneShield(): void {
    this.shieldShaderMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(1.9, 1.4, 0.28) },
        uBorrowed: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vViewNormal;
        varying vec3 vViewDir;

        void main() {
          vUv = uv;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uBorrowed;
        varying vec2 vUv;
        varying vec3 vViewNormal;
        varying vec3 vViewDir;

        // Distance to nearest hexagonal honeycomb cell edge
        float hexEdgeDist(vec2 p) {
          p.x *= 1.1547005;
          p.y += mod(floor(p.x), 2.0) * 0.5;
          p = abs(fract(p) - 0.5);
          return abs(max(p.x * 1.5 + p.y, p.y * 2.0) - 1.0);
        }

        void main() {
          // Fresnel rim: keep center crystal-clear so cube stickers remain 100% readable!
          float ndotv = abs(dot(normalize(vViewNormal), normalize(vViewDir)));
          float fresnel = pow(max(0.0001, 1.0 - clamp(ndotv, 0.0, 1.0)), 1.9);

          // Hexagonal lattice
          vec2 hexUv = vec2(vUv.x * 18.0, vUv.y * 3.8);
          float d = hexEdgeDist(hexUv);
          float hexLine = 1.0 - smoothstep(0.03, 0.12, d);

          // Soft top & bottom rim caps
          float vFade = smoothstep(0.0, 0.18, vUv.y) * (1.0 - smoothstep(0.82, 1.0, vUv.y));
          float rimBand = (1.0 - smoothstep(0.0, 0.1, vUv.y)) + smoothstep(0.9, 1.0, vUv.y);

          // Subtle animated scanline sweep
          float speed = mix(1.4, 3.6, uBorrowed);
          float scan = 0.5 + 0.5 * sin(vUv.y * 12.0 - uTime * speed);

          float energy = (fresnel * 0.72 + hexLine * (0.28 + fresnel * 0.75) + rimBand * 0.35) * vFade;
          energy *= (0.78 + 0.22 * scan);

          gl_FragColor = vec4(uColor * (0.85 + hexLine * 0.65), clamp(energy * 0.72, 0.0, 0.92));
        }
      `,
    });

    const hexCyl = new THREE.Mesh(
      new THREE.CylinderGeometry(2.38, 2.38, 1.08, 48, 1, true),
      this.shieldShaderMat
    );
    hexCyl.position.y = -1.04;
    this.shieldGroup.add(hexCyl);

    this.shieldRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.3, 1.75, 0.35),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.shockRingMesh = new THREE.Mesh(new THREE.RingGeometry(2.15, 2.52, 6), this.shieldRingMat);
    this.shockRingMesh.rotation.x = -Math.PI / 2;
    this.shockRingMesh.position.y = -1.56;
    this.shieldGroup.add(this.shockRingMesh);

    this.shieldGroup.visible = false;
    this.root.add(this.shieldGroup);
  }

  private createContactShadowTexture(): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
    grad.addColorStop(0.0, 'rgba(2, 6, 18, 0.72)');
    grad.addColorStop(0.55, 'rgba(4, 10, 26, 0.36)');
    grad.addColorStop(1.0, 'rgba(4, 10, 26, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  /** Futuristic Holographic Stage Pedestal + Contact Shadow + Front-Color Beacon */
  private buildFloorCompass(): void {
    this.compassGroup.position.y = -2.42;

    // 1. Radial Holographic Stage Grid Disc (fades smoothly into deep-space backdrop)
    this.stageGridMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vLocalPos;
        void main() {
          vLocalPos = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vLocalPos;

        void main() {
          float r = length(vLocalPos);
          float outerFade = 1.0 - smoothstep(2.6, 7.2, r);
          if (outerFade <= 0.001) discard;

          // Concentric precision compass rings
          float ring1 = 1.0 - smoothstep(0.0, 0.055, abs(r - 2.22));
          float ring2 = (1.0 - smoothstep(0.0, 0.035, abs(r - 3.05))) * 0.55;
          float ring3 = (1.0 - smoothstep(0.0, 0.03, abs(r - 4.35))) * 0.3;

          // Polar degree ticks between r=1.82 and r=2.04
          float angle = atan(vLocalPos.y, vLocalPos.x);
          float tickMask = smoothstep(1.78, 1.83, r) * (1.0 - smoothstep(2.0, 2.05, r));
          float ticks = smoothstep(0.86, 0.96, cos(angle * 24.0)) * tickMask * 0.45;

          // Subtle cyber-grid lines fading with distance
          vec2 grid = abs(fract(vLocalPos * 0.85 - 0.5) - 0.5) / 0.04;
          float gridLine = (1.0 - min(min(grid.x, grid.y), 1.0)) * 0.14 * outerFade;

          // Slow radar pulse wave radiating outward
          float waveR = mod(uTime * 1.1, 6.2);
          float radar = (1.0 - smoothstep(0.0, 0.28, abs(r - waveR))) * (1.0 - waveR / 6.2) * 0.24;

          vec3 cyan = vec3(0.22, 0.78, 1.15);
          vec3 glow = cyan * (ring1 * 0.75 + ring2 + ring3 + ticks + gridLine + radar);
          float alpha = clamp((ring1 * 0.65 + ring2 + ring3 + ticks + gridLine + radar) * outerFade, 0.0, 0.85);

          gl_FragColor = vec4(glow, alpha);
        }
      `,
    });
    const stageDisc = new THREE.Mesh(new THREE.CircleGeometry(7.3, 64), this.stageGridMat);
    stageDisc.rotation.x = -Math.PI / 2;
    this.compassGroup.add(stageDisc);

    // 2. Soft Dynamic Contact Shadow beneath the hovering cube
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.createContactShadowTexture(),
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    this.contactShadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 4.5), shadowMat);
    this.contactShadowMesh.rotation.x = -Math.PI / 2;
    this.contactShadowMesh.position.y = 0.01;
    this.compassGroup.add(this.contactShadowMesh);

    // 3. Front-Anchor Luminous Energy Chevron Beacon
    this.frontBeaconMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.2, 1.8, 0.7),
    });
    const beacon = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.46, 4), this.frontBeaconMat);
    beacon.rotation.x = Math.PI / 2;
    beacon.position.set(0, 0.03, 2.58);
    this.compassGroup.add(beacon);

    this.frontAuraMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.2, 1.4, 0.6),
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const aura = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.36, 20), this.frontAuraMat);
    aura.rotation.x = -Math.PI / 2;
    aura.position.set(0, 0.02, 2.48);
    this.compassGroup.add(aura);

    this.root.add(this.compassGroup);
  }

  private createMirrorHeaderTexture(label: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 56;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = 'rgba(10, 22, 44, 0.88)';
    ctx.fillRect(0, 0, 256, 56);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(0, 0, 256, 4);

    ctx.font = '700 24px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#e0f2fe';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 128, 31);

    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  private rebuildRearViewMirrors(order: CubeOrder): void {
    this.mirrorOrder = order;
    while (this.mirrorsGroup.children.length > 0) {
      this.mirrorsGroup.remove(this.mirrorsGroup.children[0]);
    }
    for (const d of this.mirrorDisposables) d.dispose();
    this.mirrorDisposables = [];
    this.mirrorShards = [];

    const gridSpan = 1.24;
    const step = gridSpan / order;
    const cellSize = step * 0.84;
    const cellGeo = new THREE.PlaneGeometry(cellSize, cellSize);
    const backingGeo = new THREE.PlaneGeometry(1.42, 1.42);
    const borderGeo = new THREE.EdgesGeometry(new THREE.PlaneGeometry(1.44, 1.44));
    const headerGeo = new THREE.PlaneGeometry(1.42, 0.31);
    this.mirrorDisposables.push(cellGeo, backingGeo, borderGeo, headerGeo);

    const labelMeta: Record<'L' | 'B' | 'D', { text: string; phase: number }> = {
      L: { text: 'L · 左面窥镜', phase: 0.0 },
      B: { text: 'B · 背面窥镜', phase: 2.1 },
      D: { text: 'D · 底面窥镜', phase: 4.2 },
    };

    const makeMirrorShard = (
      face: 'L' | 'B' | 'D',
      pos: [number, number, number],
      rot: [number, number, number]
    ) => {
      const shard = new THREE.Group();
      shard.position.set(...pos);
      shard.rotation.set(...rot);

      const frameMat = new THREE.MeshBasicMaterial({
        color: 0x071122,
        transparent: true,
        opacity: 0.68,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const backing = new THREE.Mesh(backingGeo, frameMat);
      backing.position.z = -0.02;
      shard.add(backing);

      const borderMat = new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.52,
      });
      const border = new THREE.LineSegments(borderGeo, borderMat);
      shard.add(border);

      const headerTex = this.createMirrorHeaderTexture(labelMeta[face].text);
      const labelMat = new THREE.MeshBasicMaterial({
        map: headerTex,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const headerMesh = new THREE.Mesh(headerGeo, labelMat);
      headerMesh.position.set(0, 0.89, -0.01);
      shard.add(headerMesh);

      this.mirrorDisposables.push(frameMat, borderMat, headerTex, labelMat);

      const cellMats: THREE.MeshBasicMaterial[] = [];
      const half = (order - 1) / 2;

      for (let idx = 0; idx < order * order; idx++) {
        const r = Math.floor(idx / order);
        const c = idx % order;
        const m = new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.92,
          side: THREE.DoubleSide,
        });
        const cell = new THREE.Mesh(cellGeo, m);
        const px = face === 'D' ? (c - half) * step : (half - c) * step;
        const py = (half - r) * step;
        cell.position.set(px, py, 0);
        shard.add(cell);
        cellMats.push(m);
        this.mirrorDisposables.push(m);
      }

      this.mirrorsGroup.add(shard);
      this.mirrorShards.push({
        face,
        group: shard,
        baseY: pos[1],
        phase: labelMeta[face].phase,
        fadeOpacity: 1.0,
        frameMat,
        borderMat,
        labelMat,
        cellMats,
      });
    };

    makeMirrorShard('L', [-3.6, 0.92, -1.5], [0.08, 0.56, 0]);
    makeMirrorShard('B', [2.45, 1.72, -2.85], [0.18, -0.34, 0]);
    makeMirrorShard('D', [-3.35, -1.38, -0.55], [-0.42, 0.52, 0]);
    this.mirrorsGroup.scale.setScalar(0.8);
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
    this.frontBeaconMat.color.setRGB(base.r * 1.55, base.g * 1.55, base.b * 1.55);
    this.frontAuraMat.color.setRGB(base.r * 1.3, base.g * 1.3, base.b * 1.3);

    const facelets = cube.toFacelets();
    for (const shard of this.mirrorShards) {
      const arr = facelets[shard.face as FaceName];
      for (let i = 0; i < shard.cellMats.length && i < arr.length; i++) {
        shard.cellMats[i].color.setHex(COLOR_META[arr[i]].hex);
      }
    }
  }

  /** Display 3D holographic flowing directional arc for any 2x2 / 3x3 / 4x4 move */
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

    const col = this.guideFlowMat.uniforms.uColor.value as THREE.Color;
    if (isCorrection) {
      col.setRGB(2.45, 1.35, 0.18); // Amber Undo
    } else if (isWhole) {
      col.setRGB(0.35, 2.25, 1.45); // Emerald Whole-Cube
    } else if (isWide) {
      col.setRGB(1.9, 0.85, 2.85); // Violet-Cyan Wide 2-Layer
    } else {
      col.setRGB(0.32, 1.95, 2.85); // Neon Cyan Slice
    }
    this.guideTipMat.color.copy(col).multiplyScalar(1.1);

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
      this.lockFlashTimer = 0.72;
    }
    this.shieldIntact = intact;

    const uCol = this.shieldShaderMat.uniforms.uColor.value as THREE.Color;
    if (intact) {
      uCol.setRGB(2.0, 1.48, 0.28);
      this.shieldShaderMat.uniforms.uBorrowed.value = 0.0;
    } else {
      uCol.setRGB(0.32, 1.9, 2.75);
      this.shieldShaderMat.uniforms.uBorrowed.value = 1.0;
    }
  }

  public update(
    dtSeconds: number,
    elapsedTime: number,
    cameraPos?: THREE.Vector3,
    cubeFloatY = 0
  ): void {
    this.stageGridMat.uniforms.uTime.value = elapsedTime;

    // Subtle contact shadow breathing tied to floating cube height
    const shadowScale = 1.0 - cubeFloatY * 0.22;
    this.contactShadowMesh.scale.setScalar(shadowScale);
    this.frontAuraMat.opacity = 0.24 + 0.14 * Math.sin(elapsedTime * 3.6);

    if (this.guideGroup.visible) {
      this.guideFlowMat.uniforms.uTime.value = elapsedTime;
      this.guideTipMat.opacity = 0.84 + 0.16 * Math.sin(elapsedTime * 7.2);
    }

    if (this.shieldGroup.visible) {
      this.shieldShaderMat.uniforms.uTime.value = elapsedTime;

      if (this.lockFlashTimer > 0) {
        this.lockFlashTimer = Math.max(0, this.lockFlashTimer - dtSeconds);
        const progress = 1.0 - this.lockFlashTimer / 0.72;
        this.shockRingMesh.scale.setScalar(0.95 + progress * 0.42);
        this.shieldRingMat.opacity = (1.0 - progress) * 0.95;
      } else {
        this.shieldRingMat.opacity = 0;
        this.shockRingMesh.scale.setScalar(1.0);
      }
    }

    // Gentle floating bob + smart camera-angle auto-fade on Rear-View Glass Shards
    if (this.mirrorsGroup.visible) {
      const fadeRate = Math.min(1, dtSeconds * 8);
      for (const s of this.mirrorShards) {
        s.group.position.y = s.baseY + Math.sin(elapsedTime * 1.45 + s.phase) * 0.045;

        let targetVis = 1.0;
        if (cameraPos) {
          if (s.face === 'L' && cameraPos.x < -2.4) targetVis = 0.16;
          else if (s.face === 'B' && cameraPos.z < -2.4) targetVis = 0.16;
          else if (s.face === 'D' && cameraPos.y < -2.4) targetVis = 0.16;
        }
        s.fadeOpacity += (targetVis - s.fadeOpacity) * fadeRate;

        s.frameMat.opacity = 0.68 * s.fadeOpacity;
        s.borderMat.opacity = 0.52 * s.fadeOpacity;
        s.labelMat.opacity = 0.92 * s.fadeOpacity;
        for (const cm of s.cellMats) {
          cm.opacity = 0.92 * s.fadeOpacity;
        }
      }
    }
  }
}
