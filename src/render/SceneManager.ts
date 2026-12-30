import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export class SceneManager {
  public readonly scene = new THREE.Scene();
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private starField!: THREE.Points;

  // Golden Isometric Teaching Spherical Coordinates (U-F-R 35 deg)
  private readonly defaultSph = { theta: 0.64, phi: 1.06, radius: 11.8 };
  private targetSph = { ...this.defaultSph };
  private currentSph = { ...this.defaultSph };
  public autoMagneticSnap = false;

  constructor(private container: HTMLElement) {
    const w = Math.max(320, container.clientWidth);
    const h = Math.max(240, container.clientHeight);

    this.camera = new THREE.PerspectiveCamera(37, w / h, 0.1, 120);
    this.applyOpticalOffset(w, h);
    this.updateCameraNow();

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    this.setupLighting();
    this.setupStarDust();

    // Selective Bloom Post-Processing Pipeline (Threshold > 1.0 keeps cube colors crisp!)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.58, 0.42, 1.02);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    const ro = new ResizeObserver(() => this.onResize());
    ro.observe(container);
  }

  private setupLighting(): void {
    this.scene.background = new THREE.Color(0x060a13);

    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x0f172a, 0.85);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffffff, 1.35);
    key.position.set(7, 11, 9);
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0xbae6fd, 0.55);
    fill.position.set(-8, 4, 6);
    this.scene.add(fill);

    const backRim = new THREE.DirectionalLight(0x38bdf8, 0.65);
    backRim.position.set(-5, -7, -9);
    this.scene.add(backRim);
  }

  private setupStarDust(): void {
    const count = 240;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = 8 + Math.random() * 18;
      const u = Math.random() * Math.PI * 2;
      const v = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(v) * Math.cos(u);
      positions[i * 3 + 1] = r * Math.cos(v);
      positions[i * 3 + 2] = r * Math.sin(v) * Math.sin(u);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0x38bdf8,
      size: 0.08,
      transparent: true,
      opacity: 0.35,
    });
    this.starField = new THREE.Points(geo, mat);
    this.scene.add(this.starField);
  }

  public orbitBy(deltaX: number, deltaY: number): void {
    this.targetSph.theta -= deltaX * 0.0075;
    this.targetSph.phi = Math.max(
      0.24,
      Math.min(Math.PI - 0.24, this.targetSph.phi - deltaY * 0.0075)
    );
  }

  public zoomBy(delta: number): void {
    this.targetSph.radius = Math.max(6.8, Math.min(14.5, this.targetSph.radius + delta * 0.006));
  }

  public resetView(): void {
    this.targetSph.theta = this.defaultSph.theta;
    this.targetSph.phi = this.defaultSph.phi;
    this.targetSph.radius = this.defaultSph.radius;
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
    this.camera.lookAt(0, -0.12, 0);
  }

  private applyOpticalOffset(w: number, h: number): void {
    if (w > 900) {
      // Shift 3D center right of the 345px left panel and slightly above the bottom dock
      this.camera.setViewOffset(w, h, -172, 26, w, h);
    } else {
      this.camera.clearViewOffset();
    }
  }

  private onResize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.applyOpticalOffset(w, h);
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

    this.starField.rotation.y = elapsedTime * 0.015;
    this.composer.render();
  }
}
