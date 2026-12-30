import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export type QualityTier = 'high' | 'balanced';

export class SceneManager {
  public readonly scene = new THREE.Scene();
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private starFieldCyan!: THREE.Points;
  private starFieldGold!: THREE.Points;
  private backdropMat!: THREE.ShaderMaterial;

  // Golden Isometric Teaching Spherical Coordinates (U-F-R 35 deg)
  private readonly defaultSph = { theta: 0.64, phi: 1.06, radius: 12.8 };
  private targetSph = { ...this.defaultSph };
  private currentSph = { ...this.defaultSph };
  public autoMagneticSnap = false;

  // Dynamic HUD stage insets for exact optical centering on Desktop, iPad Landscape & Portrait
  private viewportW = 1280;
  private viewportH = 720;
  private stageLeftInset = 360;
  private stageTopInset = 76;
  private stageBottomInset = 132;
  private currentOffsetX = -180;
  private targetOffsetX = -180;
  private currentOffsetY = 28;
  private targetOffsetY = 28;
  private wasPortrait = false;
  private qualityTier: QualityTier = 'high';

  constructor(private container: HTMLElement) {
    const w = Math.max(320, container.clientWidth);
    const h = Math.max(240, container.clientHeight);
    this.viewportW = w;
    this.viewportH = h;
    this.wasPortrait = w / h < 0.9;
    this.stageLeftInset = w <= 900 ? 0 : 350;
    this.stageTopInset = w <= 900 ? Math.round(h * 0.34) : 76;

    const initRadius = this.getDefaultRadius(w, h);
    this.targetSph.radius = initRadius;
    this.currentSph.radius = initRadius;

    this.camera = new THREE.PerspectiveCamera(36, w / h, 0.1, 140);
    this.recomputeOpticalOffset();
    this.currentOffsetX = this.targetOffsetX;
    this.currentOffsetY = this.targetOffsetY;
    this.applyOpticalOffsetNow();
    this.updateCameraNow();

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    const dpr = this.computePixelRatio();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    container.appendChild(this.renderer.domElement);

    this.scene.fog = new THREE.FogExp2(0x050a16, 0.016);
    this.setupStudioEnvironment();
    this.setupBackdropDome();
    this.setupLighting();
    this.setupStarDust();

    // WebGL2 4x MSAA HalfFloat RenderTarget keeps edges razor-sharp AND enables HDR Selective Bloom!
    const samples = this.renderer.capabilities.isWebGL2
      ? Math.min(4, this.renderer.capabilities.maxSamples || 0)
      : 0;
    const msaaTarget = new THREE.WebGLRenderTarget(
      Math.max(1, Math.round(w * dpr)),
      Math.max(1, Math.round(h * dpr)),
      {
        type: THREE.HalfFloatType,
        samples,
      }
    );

    this.composer = new EffectComposer(this.renderer, msaaTarget);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.44, 0.42, 1.05);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    const ro = new ResizeObserver(() => this.onResize());
    ro.observe(container);
  }

  /**
   * Procedural Cyber-Studio IBL Lightbox generated via PMREMGenerator (zero external HDRI assets):
   * Activates crisp CNC titanium speculars on cubie bodies and liquid-glass clearcoat on UV tiles!
   */
  private setupStudioEnvironment(): void {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    const disposables: Array<{ dispose(): void }> = [];

    const addPanel = (
      w: number,
      h: number,
      color: THREE.Color,
      pos: [number, number, number],
      lookTarget: [number, number, number] = [0, 0, 0]
    ) => {
      const geo = new THREE.PlaneGeometry(w, h);
      const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(...pos);
      mesh.lookAt(...lookTarget);
      envScene.add(mesh);
      disposables.push(geo, mat);
    };

    // Dark studio enclosure
    const roomGeo = new THREE.BoxGeometry(28, 22, 28);
    const roomMat = new THREE.MeshBasicMaterial({ color: 0x091326, side: THREE.BackSide });
    envScene.add(new THREE.Mesh(roomGeo, roomMat));
    disposables.push(roomGeo, roomMat);

    // Overhead flagship neutral softbox (creates crisp clearcoat highlights without shifting sticker hue)
    addPanel(12, 8, new THREE.Color(2.4, 2.5, 2.7), [3.5, 10.2, 4.5]);
    // Front-left cool cyan strip rim
    addPanel(4.5, 11, new THREE.Color(0.65, 1.85, 2.65), [-10.5, 3.0, 6.5]);
    // Rear-right warm gold accent strip (subtle luxury contrast on anodized bevels)
    addPanel(4.0, 9.5, new THREE.Color(2.1, 1.55, 0.85), [10.0, 2.5, -7.0]);
    // Front fill strip for even tile readability
    addPanel(8, 4, new THREE.Color(1.25, 1.35, 1.55), [0, -1.5, 11.0]);
    // Subtle lower bounce strip so bottom edges stay sculpted
    addPanel(14, 14, new THREE.Color(0.22, 0.45, 0.82), [0, -10.0, 0]);

    const envRT = pmrem.fromScene(envScene, 0.035);
    this.scene.environment = envRT.texture;
    this.scene.environmentIntensity = 0.92;

    for (const d of disposables) d.dispose();
    pmrem.dispose();
  }

  /** Deep-space volumetric cyber-stage sky dome replacing flat solid background */
  private setupBackdropDome(): void {
    const geo = new THREE.SphereGeometry(68, 32, 24);
    this.backdropMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vWorldDir;
        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = dir.y * 0.5 + 0.5;

          vec3 abyss = vec3(0.008, 0.014, 0.036);
          vec3 horizon = vec3(0.018, 0.044, 0.105);
          vec3 zenith = vec3(0.009, 0.020, 0.052);

          float d1 = (h - 0.44) * 3.4;
          float horizonBand = exp(-d1 * d1);
          vec3 col = mix(abyss, zenith, smoothstep(0.0, 1.0, h));
          col = mix(col, horizon, horizonBand * 0.68);

          // Subtle drifting aurora aura behind the center stage
          float wave = 0.5 + 0.5 * sin(dir.x * 2.8 + uTime * 0.16) * cos(dir.z * 2.2 - uTime * 0.12);
          float d2 = (h - 0.52) * 3.1;
          float auraMask = exp(-d2 * d2);
          vec3 cyanNebula = vec3(0.02, 0.12, 0.22);
          vec3 violetNebula = vec3(0.055, 0.028, 0.15);
          col += mix(cyanNebula, violetNebula, wave) * auraMask * 0.24;

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const dome = new THREE.Mesh(geo, this.backdropMat);
    this.scene.add(dome);
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x0f172a, 0.65);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffffff, 1.15);
    key.position.set(7, 11, 9);
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0xbae6fd, 0.48);
    fill.position.set(-8, 4, 6);
    this.scene.add(fill);

    const backRim = new THREE.DirectionalLight(0x38bdf8, 0.78);
    backRim.position.set(-5, -6, -9);
    this.scene.add(backRim);

    const warmRim = new THREE.DirectionalLight(0xfde68a, 0.32);
    warmRim.position.set(9, -3, -7);
    this.scene.add(warmRim);
  }

  private createSoftParticleTexture(): THREE.CanvasTexture {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.32, 'rgba(255, 255, 255, 0.65)');
    grad.addColorStop(0.7, 'rgba(255, 255, 255, 0.14)');
    grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  private setupStarDust(): void {
    const spriteTex = this.createSoftParticleTexture();

    const makeDustLayer = (count: number, color: number, size: number, opacity: number, minR: number, maxR: number) => {
      const positions = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const r = minR + Math.random() * (maxR - minR);
        const u = Math.random() * Math.PI * 2;
        const v = Math.acos(2 * Math.random() - 1);
        positions[i * 3] = r * Math.sin(v) * Math.cos(u);
        positions[i * 3 + 1] = r * Math.cos(v);
        positions[i * 3 + 2] = r * Math.sin(v) * Math.sin(u);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.PointsMaterial({
        color,
        map: spriteTex,
        size,
        transparent: true,
        opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      return new THREE.Points(geo, mat);
    };

    this.starFieldCyan = makeDustLayer(220, 0x38bdf8, 0.22, 0.45, 7.5, 26);
    this.starFieldGold = makeDustLayer(75, 0xfbbf24, 0.19, 0.34, 9.5, 28);
    this.scene.add(this.starFieldCyan, this.starFieldGold);
  }

  private computePixelRatio(): number {
    const raw = window.devicePixelRatio || 1;
    return this.qualityTier === 'balanced' ? Math.min(raw, 1.35) : Math.min(raw, 2);
  }

  public getQualityTier(): QualityTier {
    return this.qualityTier;
  }

  /** Switch between 'high' (full 2x DPR + HDR Bloom) and 'balanced' (1.35x DPR cap, Bloom off for steady 60fps on 3K Android tablets) */
  public setQualityTier(tier: QualityTier): void {
    this.qualityTier = tier;
    const dpr = this.computePixelRatio();
    this.renderer.setPixelRatio(dpr);
    this.composer.setPixelRatio(dpr);
    this.bloomPass.enabled = tier === 'high';
    this.onResize();
  }

  private getDefaultRadius(w: number, h: number): number {
    const aspect = w / Math.max(1, h);
    if (aspect < 0.9) {
      // Portrait iPad / mobile: pull camera back so horizontal cube + mirrors fit cleanly
      return Math.min(17.2, Math.max(14.4, 11.4 / Math.max(0.62, aspect)));
    }
    if (h < 840) {
      // Compact landscape (e.g. iPad 1024x768 / 1180x820): slightly wider framing for HUD breathing room
      return 13.6;
    }
    return this.defaultSph.radius;
  }

  /** Update exact pixel areas occupied by HUD panels so the 3D cube centers in the remaining open stage */
  public setStageInsets(
    leftInset: number,
    topInset: number,
    bottomInset: number,
    immediate = false
  ): void {
    this.stageLeftInset = Math.max(0, leftInset);
    this.stageTopInset = Math.max(0, topInset);
    this.stageBottomInset = Math.max(0, bottomInset);
    this.recomputeOpticalOffset();
    if (immediate) {
      this.currentOffsetX = this.targetOffsetX;
      this.currentOffsetY = this.targetOffsetY;
      this.applyOpticalOffsetNow();
    }
  }

  public orbitBy(deltaX: number, deltaY: number): void {
    this.targetSph.theta -= deltaX * 0.0075;
    this.targetSph.phi = Math.max(
      0.24,
      Math.min(Math.PI - 0.24, this.targetSph.phi - deltaY * 0.0075)
    );
  }

  public zoomBy(delta: number): void {
    this.targetSph.radius = Math.max(6.8, Math.min(21.5, this.targetSph.radius + delta * 0.006));
  }

  public resetView(): void {
    this.targetSph.theta = this.defaultSph.theta;
    this.targetSph.phi = this.defaultSph.phi;
    this.targetSph.radius = this.getDefaultRadius(this.viewportW, this.viewportH);
  }

  public onOrbitRelease(): void {
    if (this.autoMagneticSnap) {
      this.resetView();
    }
  }

  private updateCameraNow(): void {
    const { theta, phi, radius } = this.currentSph;
    this.camera.position.set(
      radius * Math.sin(phi) * Math.sin(theta),
      radius * Math.cos(phi),
      radius * Math.sin(phi) * Math.cos(theta)
    );
    this.camera.lookAt(0, -0.14, 0);
  }

  private recomputeOpticalOffset(): void {
    const w = this.viewportW;
    const h = this.viewportH;
    const openRight = w;
    const openBottom = Math.max(this.stageTopInset + 140, h - this.stageBottomInset);

    const stageCenterX = (this.stageLeftInset + openRight) * 0.5;
    const stageCenterY = (this.stageTopInset + openBottom) * 0.5;

    this.targetOffsetX = w * 0.5 - stageCenterX;
    this.targetOffsetY = h * 0.5 - stageCenterY;
  }

  private applyOpticalOffsetNow(): void {
    if (Math.abs(this.currentOffsetX) < 0.25 && Math.abs(this.currentOffsetY) < 0.25) {
      this.camera.clearViewOffset();
    } else {
      this.camera.setViewOffset(
        this.viewportW,
        this.viewportH,
        this.currentOffsetX,
        this.currentOffsetY,
        this.viewportW,
        this.viewportH
      );
    }
  }

  private onResize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w <= 0 || h <= 0) return;
    const nowPortrait = w / h < 0.9;
    this.viewportW = w;
    this.viewportH = h;
    if (nowPortrait !== this.wasPortrait) {
      this.wasPortrait = nowPortrait;
      this.targetSph.radius = this.getDefaultRadius(w, h);
    }
    this.camera.aspect = w / h;
    this.recomputeOpticalOffset();
    this.applyOpticalOffsetNow();
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  }

  public render(dtSeconds: number, elapsedTime: number): void {
    const damp = Math.min(1, dtSeconds * 14);
    this.currentSph.theta += (this.targetSph.theta - this.currentSph.theta) * damp;
    this.currentSph.phi += (this.targetSph.phi - this.currentSph.phi) * damp;
    this.currentSph.radius += (this.targetSph.radius - this.currentSph.radius) * damp;
    this.updateCameraNow();

    // Smooth optical offset glide when toggling Zen Showcase Mode
    if (
      Math.abs(this.currentOffsetX - this.targetOffsetX) > 0.2 ||
      Math.abs(this.currentOffsetY - this.targetOffsetY) > 0.2
    ) {
      const offDamp = Math.min(1, dtSeconds * 11);
      this.currentOffsetX += (this.targetOffsetX - this.currentOffsetX) * offDamp;
      this.currentOffsetY += (this.targetOffsetY - this.currentOffsetY) * offDamp;
      if (Math.abs(this.currentOffsetX - this.targetOffsetX) <= 0.25) {
        this.currentOffsetX = this.targetOffsetX;
      }
      if (Math.abs(this.currentOffsetY - this.targetOffsetY) <= 0.25) {
        this.currentOffsetY = this.targetOffsetY;
      }
      this.applyOpticalOffsetNow();
    }

    this.backdropMat.uniforms.uTime.value = elapsedTime;
    this.starFieldCyan.rotation.y = elapsedTime * 0.014;
    this.starFieldCyan.rotation.x = Math.sin(elapsedTime * 0.06) * 0.04;
    this.starFieldGold.rotation.y = -elapsedTime * 0.01;
    this.starFieldGold.rotation.z = Math.cos(elapsedTime * 0.05) * 0.03;

    this.composer.render();
  }
}
