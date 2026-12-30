import './style.css';
import {
  COLOR_META,
  CubeModel,
  DEFAULT_FACE_COLORS,
} from './core/CubeModel.ts';
import type { CubeColor, FaceName, FaceletMap, MoveToken } from './core/CubeModel.ts';
import { getNextPedagogicalHint, solveWithPedagogy } from './core/HumanStepSolver.ts';
import type { PedagogicalHint, TeachingGoal } from './core/HumanStepSolver.ts';
import { evaluateStages, getFocusPieceIds } from './core/StageEvaluator.ts';
import {
  MULTI_MOVE_SPECS,
  MultiCubeModel,
  invertMultiMove,
  resolveSliceLayers,
} from './core/MultiCubeModel.ts';
import type { CubeOrder, MultiMoveToken } from './core/MultiCubeModel.ts';
import {
  evaluate2x2Stages,
  getNext2x2PedagogicalHint,
  solve2x2WithPedagogy,
} from './core/Cube2x2Solver.ts';
import type { Goal2x2 } from './core/Cube2x2Solver.ts';
import { CubeRig } from './render/CubeRig.ts';
import type { FocusVisualLevel } from './render/CubeRig.ts';
import { HoloOverlays } from './render/HoloOverlays.ts';
import { SceneManager } from './render/SceneManager.ts';
import type { QualityTier } from './render/SceneManager.ts';
import { GestureController } from './interaction/GestureController.ts';
import { KeyboardController } from './interaction/KeyboardController.ts';
import { SynthAudio } from './interaction/SynthAudio.ts';
import { BluetoothCubeAdapter } from './companion/BluetoothCubeAdapter.ts';
import type { BluetoothStatus } from './companion/BluetoothCubeAdapter.ts';
import {
  exitNativeApp,
  initNativeBridge,
  isNativeAndroidApp,
  isNativeApp,
} from './app/NativeBridge.ts';
import { loadPersistedState, savePersistedState } from './app/ProgressStore.ts';
import { PHASE1_LESSONS } from './pedagogy/CampaignCurriculum.ts';
import { REAL_CUBE_RESCUE_PRESETS } from './pedagogy/RhythmDojo.ts';
import {
  DOJO_DRILLS_BY_ORDER,
  LESSONS_2X2,
  LESSONS_4X4,
  RESCUE_CARDS_2X2,
  RESCUE_CARDS_4X4,
} from './pedagogy/MultiOrderCurricula.ts';
import type { MultiOrderLesson } from './pedagogy/MultiOrderCurricula.ts';

type AppMode = 'academy' | 'dojo' | 'companion';
type CompanionTab = 'presets' | 'net54' | 'bluetooth';

interface UnifiedHint {
  stageTag: string;
  title: string;
  detail: string;
  moves: MultiMoveToken[];
  targetPieceIds: string[];
}

class PrismCubeApp {
  private order: CubeOrder = 3;
  private cube3 = new CubeModel();
  private multiCube = new MultiCubeModel(3);

  private sceneMgr: SceneManager;
  private rig: CubeRig;
  private holo: HoloOverlays;
  private gesture: GestureController;
  private audio = new SynthAudio();
  private keyboard: KeyboardController;
  private btAdapter: BluetoothCubeAdapter;
  private syncLayoutMetrics: (immediate?: boolean) => void = () => {};

  private appMode: AppMode = 'academy';
  private focusOverride: FocusVisualLevel | null = null;
  private zenPanelCollapsed = false;
  private qualityTier: QualityTier = 'high';
  private paused = false;
  private lastBackPressAt = 0;
  private hintToastTimer: number | null = null;

  // Per-order Academy Campaign Progress (persisted across sessions!)
  private lessonIdxByOrder: Record<CubeOrder, number> = { 2: 0, 3: 0, 4: 0 };
  private completedLessonIds = new Set<string>();
  private bestTpsByDrill: Record<string, number> = {};
  private bestComboByDrill: Record<string, number> = {};
  private anatomySubIdx = 0;
  private anatomyLastFeedback = '';
  private fixedSeqCursor = 0;
  private activeHint: UnifiedHint | null = null;
  private hintSubCursor = 0;
  private blindPeekActive = false;
  private deviationUndoStack: MultiMoveToken[] = [];
  private shieldWasIntact = true;

  // Rhythm Dojo State
  private drillIdxByOrder: Record<CubeOrder, number> = { 2: 0, 3: 0, 4: 0 };
  private dojoCursor = 0;
  private dojoCombo = 0;
  private dojoMaxCombo = 0;
  private dojoMistakes = 0;
  private dojoStartTime = 0;
  private dojoLastTps = 0;
  private dojoFinishedGrade = '';

  // Companion Rescue & Bluetooth State
  private companionTab: CompanionTab = 'presets';
  private companionGoal3x3: TeachingGoal = 'full_solve';
  private companionGoal2x2: Goal2x2 = 'full_solve_2x2';
  private fixedRescueMoves4x4: MultiMoveToken[] | null = null;
  private activeRescueTitle = '真魔方分步跟拧导航';
  private btStatus: BluetoothStatus = {
    supported: !isNativeAndroidApp() && typeof navigator !== 'undefined' && 'bluetooth' in navigator,
    connected: false,
    message: isNativeAndroidApp()
      ? '当前为离线 Android Pad 应用，暂未启用原生 BLE 蓝牙插件；2/3/4 阶课程、律动道场与 54 格克隆均可 100% 离线使用'
      : '未连接蓝牙智能魔方（已完整支持三阶 Giiker 计客 / 小米智能魔方体感直连；GAN / 魔域 GATT 扫描已预留）',
  };
  private btRecentMoves: MultiMoveToken[] = [];

  // 3x3 54-Sticker Paint State
  private netDraft: FaceletMap = new CubeModel().toFacelets();
  private selectedPaintColor: CubeColor = 'W';

  private hoverPreviewToken: MultiMoveToken | null = null;

  constructor() {
    const viewport = document.getElementById('viewport')!;
    this.sceneMgr = new SceneManager(viewport);
    this.rig = new CubeRig();
    this.holo = new HoloOverlays();

    this.sceneMgr.scene.add(this.rig.root);
    this.sceneMgr.scene.add(this.holo.root);

    this.gesture = new GestureController(viewport, this.sceneMgr, this.rig, {
      onMove: (tok) => this.handleUserMove(tok),
      onCubieClick: (cubieId) => this.handleCubieClick(cubieId),
    });

    this.keyboard = new KeyboardController((tok) => this.handleUserMove(tok));
    this.btAdapter = new BluetoothCubeAdapter(
      (tok) => {
        if (this.order !== 3) this.switchCubeOrder(3);
        this.btRecentMoves = [tok as MultiMoveToken, ...this.btRecentMoves].slice(0, 10);
        this.handleUserMove(tok);
        if (this.appMode === 'companion' && this.companionTab === 'bluetooth') {
          this.renderLeftPanel();
        }
      },
      (status) => {
        this.btStatus = status;
        if (this.appMode === 'companion' && this.companionTab === 'bluetooth') {
          this.renderLeftPanel();
        }
      }
    );

    // Restore persisted user progress & tablet preferences
    const saved = loadPersistedState(isNativeApp());
    this.completedLessonIds = new Set(saved.completedLessonIds);
    this.bestTpsByDrill = { ...saved.bestTpsByDrill };
    this.bestComboByDrill = { ...saved.bestComboByDrill };
    this.lessonIdxByOrder = {
      2: Math.min(saved.lessonIdxByOrder[2], LESSONS_2X2.length - 1),
      3: Math.min(saved.lessonIdxByOrder[3], PHASE1_LESSONS.length - 1),
      4: Math.min(saved.lessonIdxByOrder[4], LESSONS_4X4.length - 1),
    };
    this.audio.enabled = saved.audioEnabled;
    this.holo.setMirrorsVisible(saved.mirrorsVisible);
    this.qualityTier = saved.qualityTier;
    this.sceneMgr.setQualityTier(this.qualityTier);
    this.order = saved.lastOrder;
    if (this.order !== 3) {
      this.multiCube = new MultiCubeModel(this.order);
    }

    this.bindGlobalUI();
    this.syncToolbarPreferenceButtons();
    this.bindLayoutMetricsObserver();
    document.querySelectorAll('#orderSwitcher .order-btn').forEach((b) => {
      b.classList.toggle('active', Number((b as HTMLElement).dataset.cubeOrder) === this.order);
    });
    document.getElementById('pad4x4Group')!.classList.toggle('hidden', this.order !== 4);
    document.getElementById('app')!.classList.toggle('order-4', this.order === 4);
    this.loadCurrentOrderLesson(this.lessonIdxByOrder[this.order]);

    let prevNow = performance.now();
    let rafId = 0;
    const tick = (now: number) => {
      if (this.paused) {
        rafId = 0;
        return;
      }
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.06, (now - prevNow) / 1000);
      prevNow = now;
      const elapsed = now / 1000;

      this.rig.update(dt, elapsed);
      this.holo.update(
        dt,
        elapsed,
        this.sceneMgr.camera.position,
        this.rig.getFloatOffsetY()
      );
      this.sceneMgr.render(dt, elapsed);
    };
    rafId = requestAnimationFrame(tick);

    initNativeBridge({
      onPause: () => {
        this.paused = true;
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        this.audio.suspend();
      },
      onResume: () => {
        if (!this.paused) return;
        this.paused = false;
        this.audio.resume();
        prevNow = performance.now();
        if (!rafId) rafId = requestAnimationFrame(tick);
      },
      onBackButton: () => this.handleAndroidBackButton(),
    });
  }

  private persistProgress(): void {
    savePersistedState({
      completedLessonIds: Array.from(this.completedLessonIds),
      lastOrder: this.order,
      lessonIdxByOrder: { ...this.lessonIdxByOrder },
      bestTpsByDrill: { ...this.bestTpsByDrill },
      bestComboByDrill: { ...this.bestComboByDrill },
      audioEnabled: this.audio.enabled,
      mirrorsVisible: this.holo.areMirrorsVisible(),
      qualityTier: this.qualityTier,
    });
  }

  private syncToolbarPreferenceButtons(): void {
    const btnMirror = document.getElementById('btnMirrorToggle');
    if (btnMirror) btnMirror.classList.toggle('active', this.holo.areMirrorsVisible());

    const btnAudio = document.getElementById('btnAudioToggle');
    if (btnAudio) {
      btnAudio.classList.toggle('active', this.audio.enabled);
      btnAudio.textContent = this.audio.enabled ? '🔊 和弦' : '🔇 静音';
    }

    const btnQuality = document.getElementById('btnQualityToggle');
    if (btnQuality) {
      btnQuality.classList.toggle('active', this.qualityTier === 'high');
      btnQuality.textContent = this.qualityTier === 'high' ? '✨ 极致' : '⚡ 流畅';
    }
  }

  private showHintToast(message: string, durationMs = 2000): void {
    const el = document.getElementById('appHintToast');
    if (!el) return;
    el.textContent = message;
    el.classList.remove('hidden');
    if (this.hintToastTimer !== null) {
      window.clearTimeout(this.hintToastTimer);
    }
    this.hintToastTimer = window.setTimeout(() => {
      el.classList.add('hidden');
      this.hintToastTimer = null;
    }, durationMs);
  }

  private handleAndroidBackButton(): void {
    const netModal = document.getElementById('netModal')!;
    if (!netModal.classList.contains('hidden')) {
      netModal.classList.add('hidden');
      return;
    }

    const victoryToast = document.getElementById('victoryToast')!;
    if (!victoryToast.classList.contains('hidden')) {
      victoryToast.classList.add('hidden');
      return;
    }

    if (this.zenPanelCollapsed) {
      document.getElementById('btnZenToggle')?.click();
      return;
    }

    const now = Date.now();
    if (now - this.lastBackPressAt < 2000) {
      exitNativeApp();
    } else {
      this.lastBackPressAt = now;
      this.showHintToast('再按一次返回键退出棱镜魔方', 2000);
    }
  }

  private get activeCubeModel(): CubeModel | MultiCubeModel {
    return this.order === 3 ? this.cube3 : this.multiCube;
  }

  /** Dynamically measure topbar, left-panel & bottom-dock so HUD never overlaps and 3D cube centers cleanly */
  private bindLayoutMetricsObserver(): void {
    const appEl = document.getElementById('app')!;
    const topbar = document.querySelector('.topbar') as HTMLElement | null;
    const dock = document.querySelector('.bottom-dock') as HTMLElement | null;
    const leftPanel = document.getElementById('leftPanel');
    if (!topbar || !dock) return;

    this.syncLayoutMetrics = (immediate = false) => {
      appEl.style.setProperty('--topbar-h', `${topbar.offsetHeight}px`);
      appEl.style.setProperty('--dock-h', `${dock.offsetHeight}px`);

      const topbarBottom = topbar.getBoundingClientRect().bottom;
      const dockTop = dock.getBoundingClientRect().top;
      const bottomInset = Math.max(0, window.innerHeight - dockTop);
      const isPortraitStacked = window.innerWidth <= 900;

      if (this.zenPanelCollapsed || !leftPanel) {
        this.sceneMgr.setStageInsets(0, topbarBottom, bottomInset, immediate);
      } else if (isPortraitStacked) {
        const panelBottom = leftPanel.getBoundingClientRect().bottom;
        this.sceneMgr.setStageInsets(0, Math.max(topbarBottom, panelBottom), bottomInset, immediate);
      } else {
        const panelRight = leftPanel.getBoundingClientRect().right;
        this.sceneMgr.setStageInsets(panelRight, topbarBottom, bottomInset, immediate);
      }
    };

    this.syncLayoutMetrics(true);
    const ro = new ResizeObserver(() => this.syncLayoutMetrics(false));
    ro.observe(topbar);
    ro.observe(dock);
    if (leftPanel) ro.observe(leftPanel);
    window.addEventListener('resize', () => this.syncLayoutMetrics(true));
  }

  // ==========================================================================
  // Order Switcher & Global UI Bindings
  // ==========================================================================

  private bindGlobalUI(): void {
    // Order Switcher (2x2 / 3x3 / 4x4)
    document.getElementById('orderSwitcher')!.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('[data-cube-order]') as HTMLElement | null;
      if (!btn) return;
      const nextOrder = Number(btn.dataset.cubeOrder) as CubeOrder;
      this.switchCubeOrder(nextOrder);
    });

    // Mode Navigation
    document.getElementById('modeNav')!.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('[data-app-mode]') as HTMLElement | null;
      if (!btn) return;
      this.switchAppMode(btn.dataset.appMode as AppMode);
    });

    // Top Tools
    const btnFocus = document.getElementById('btnFocusCycle')!;
    btnFocus.addEventListener('click', () => {
      const order: Array<FocusVisualLevel | null> = [null, 'spotlight', 'subtle', 'full'];
      const curIdx = order.indexOf(this.focusOverride);
      this.focusOverride = order[(curIdx + 1) % order.length];
      const labels: Record<string, string> = {
        auto: '🔦 聚光：随关卡',
        spotlight: '🔦 聚光：强降噪',
        subtle: '✨ 聚光：微描边',
        full: '🌟 聚光：全彩',
      };
      btnFocus.textContent = labels[this.focusOverride ?? 'auto'];
      this.refreshVisualGuides();
    });

    const btnMirror = document.getElementById('btnMirrorToggle')!;
    btnMirror.addEventListener('click', () => {
      const next = !this.holo.areMirrorsVisible();
      this.holo.setMirrorsVisible(next);
      btnMirror.classList.toggle('active', next);
      this.persistProgress();
    });

    const btnKeyMode = document.getElementById('btnKeyMode')!;
    btnKeyMode.addEventListener('click', () => {
      this.keyboard.mode = this.keyboard.mode === 'intuitive' ? 'speedcube' : 'intuitive';
      btnKeyMode.textContent =
        this.keyboard.mode === 'intuitive'
          ? '⌨️ 直觉键(R/U)'
          : '⌨️ 竞速键(I/K/J/F)';
    });

    const btnAudio = document.getElementById('btnAudioToggle')!;
    btnAudio.addEventListener('click', () => {
      this.audio.enabled = !this.audio.enabled;
      btnAudio.classList.toggle('active', this.audio.enabled);
      btnAudio.textContent = this.audio.enabled ? '🔊 和弦' : '🔇 静音';
      this.persistProgress();
    });

    const btnQuality = document.getElementById('btnQualityToggle')!;
    btnQuality.addEventListener('click', () => {
      this.qualityTier = this.qualityTier === 'high' ? 'balanced' : 'high';
      this.sceneMgr.setQualityTier(this.qualityTier);
      this.syncToolbarPreferenceButtons();
      this.persistProgress();
      this.showHintToast(
        this.qualityTier === 'high'
          ? '✨ 已切换：极致画质（开启全息辉光与高分辨率）'
          : '⚡ 已切换：流畅省电（平板高分屏稳 60 帧）',
        1800
      );
    });

    document.getElementById('btnResetCamera')!.addEventListener('click', () => {
      this.sceneMgr.resetView();
    });

    const btnZen = document.getElementById('btnZenToggle')!;
    btnZen.addEventListener('click', () => {
      this.zenPanelCollapsed = !this.zenPanelCollapsed;
      document.getElementById('app')!.classList.toggle('zen-mode', this.zenPanelCollapsed);
      btnZen.classList.toggle('active', this.zenPanelCollapsed);
      btnZen.textContent = this.zenPanelCollapsed ? '📋 展开面板' : '👁️ 专注舞台';
      this.syncLayoutMetrics();
    });

    const btnWideSwipe = document.getElementById('btnWideSwipeToggle');
    btnWideSwipe?.addEventListener('click', () => {
      this.gesture.wideSwipeEnabled = !this.gesture.wideSwipeEnabled;
      btnWideSwipe.classList.toggle('active', this.gesture.wideSwipeEnabled);
      btnWideSwipe.textContent = this.gesture.wideSwipeEnabled ? '滑双层:开' : '滑双层:关';
    });

    document.getElementById('btnQuickUndo')!.addEventListener('click', () => {
      if (this.deviationUndoStack.length > 0) {
        const undoMove = this.deviationUndoStack[this.deviationUndoStack.length - 1];
        this.handleUserMove(undoMove);
      }
    });

    document.getElementById('btnAutoStep')!.addEventListener('click', () => {
      this.autoDemonstrateNextMove();
    });

    document.getElementById('btnPeekHint')!.addEventListener('click', () => {
      this.blindPeekActive = true;
      this.recomputeActiveHint();
      this.refreshVisualGuides();
      this.renderLeftPanel();
    });

    // Bottom Tactile Move Pad (mouse-only hover preview prevents stuck arrows on iPad touch taps!)
    document.querySelectorAll('[data-trigger-move]').forEach((el) => {
      const btn = el as HTMLButtonElement;
      const tok = btn.dataset.triggerMove as MultiMoveToken;
      btn.addEventListener('click', () => this.handleUserMove(tok));
      btn.addEventListener('pointerenter', (e) => {
        if (e.pointerType !== 'mouse') return;
        this.hoverPreviewToken = tok;
        this.refreshHoloArrowOnly();
      });
      btn.addEventListener('pointerleave', (e) => {
        if (e.pointerType !== 'mouse') return;
        if (this.hoverPreviewToken === tok) {
          this.hoverPreviewToken = null;
          this.refreshHoloArrowOnly();
        }
      });
    });

    // Victory Toast Next Lesson
    document.getElementById('btnToastNext')!.addEventListener('click', () => {
      document.getElementById('victoryToast')!.classList.add('hidden');
      if (this.appMode === 'academy') {
        const total = this.getLessonsCountForOrder(this.order);
        const cur = this.lessonIdxByOrder[this.order];
        this.loadCurrentOrderLesson(Math.min(total - 1, cur + 1));
      }
    });

    // 3x3 54-Sticker Net Modal bindings
    document.getElementById('btnCloseNetModal')!.addEventListener('click', () => {
      document.getElementById('netModal')!.classList.add('hidden');
    });
    document.getElementById('btnNetFromCurrent')!.addEventListener('click', () => {
      this.netDraft = this.cube3.normalizeToDefaultOrientation().toFacelets();
      this.renderNetModalContents();
    });
    document.getElementById('btnNetResetSolved')!.addEventListener('click', () => {
      this.netDraft = new CubeModel().toFacelets();
      this.renderNetModalContents();
    });
    document.getElementById('btnNetApplyClone')!.addEventListener('click', () => {
      const res = CubeModel.fromFacelets(this.netDraft);
      const box = document.getElementById('netValidationBox')!;
      if (!res.validation.valid || !res.cube) {
        box.classList.add('error');
        box.textContent = `❌ 物理校验未通过：${res.validation.error}`;
        this.audio.playDeviationCue();
        return;
      }
      box.classList.remove('error');
      box.textContent = '✅ 校验通过！已克隆至 3D 全息魔方！';
      document.getElementById('netModal')!.classList.add('hidden');

      if (this.order !== 3) this.switchCubeOrder(3);
      this.cube3 = res.cube;
      this.rig.rebuildFromModel(this.cube3);
      this.deviationUndoStack = [];
      this.companionGoal3x3 = 'full_solve';
      this.activeRescueTitle = '三阶真魔方 1:1 克隆 · 全程手把手复原导航';
      this.recomputeActiveHint();
      this.refreshVisualGuides();
      this.renderLeftPanel();
    });
  }

  private switchCubeOrder(nextOrder: CubeOrder): void {
    this.order = nextOrder;
    document.querySelectorAll('#orderSwitcher .order-btn').forEach((b) => {
      b.classList.toggle('active', Number((b as HTMLElement).dataset.cubeOrder) === nextOrder);
    });
    document.getElementById('pad4x4Group')!.classList.toggle('hidden', nextOrder !== 4);
    document.getElementById('app')!.classList.toggle('order-4', nextOrder === 4);
    if (nextOrder !== 4 && this.gesture.wideSwipeEnabled) {
      this.gesture.wideSwipeEnabled = false;
      const btnWideSwipe = document.getElementById('btnWideSwipeToggle');
      if (btnWideSwipe) {
        btnWideSwipe.classList.remove('active');
        btnWideSwipe.textContent = '滑双层:关';
      }
    }
    requestAnimationFrame(() => this.syncLayoutMetrics());
    document.getElementById('victoryToast')!.classList.add('hidden');
    this.deviationUndoStack = [];

    if (nextOrder !== 3) {
      this.multiCube = new MultiCubeModel(nextOrder);
      if (this.companionTab !== 'presets') {
        this.companionTab = 'presets';
      }
    }

    if (this.appMode === 'academy') {
      this.loadCurrentOrderLesson(this.lessonIdxByOrder[nextOrder]);
    } else if (this.appMode === 'dojo') {
      this.startDojoDrill(this.drillIdxByOrder[nextOrder]);
    } else {
      this.loadRescuePreset(0);
    }
    this.persistProgress();
  }

  private switchAppMode(mode: AppMode): void {
    this.appMode = mode;
    document.querySelectorAll('#modeNav .nav-tab').forEach((b) => {
      b.classList.toggle('active', (b as HTMLElement).dataset.appMode === mode);
    });
    document.getElementById('victoryToast')!.classList.add('hidden');
    this.deviationUndoStack = [];

    if (mode === 'academy') {
      this.loadCurrentOrderLesson(this.lessonIdxByOrder[this.order]);
    } else if (mode === 'dojo') {
      this.startDojoDrill(this.drillIdxByOrder[this.order]);
    } else {
      this.loadRescuePreset(0);
    }
  }

  private getLessonsCountForOrder(order: CubeOrder): number {
    if (order === 2) return LESSONS_2X2.length;
    if (order === 4) return LESSONS_4X4.length;
    return PHASE1_LESSONS.length;
  }

  private get currentMultiLesson(): MultiOrderLesson | null {
    if (this.order === 2) return LESSONS_2X2[this.lessonIdxByOrder[2]];
    if (this.order === 4) return LESSONS_4X4[this.lessonIdxByOrder[4]];
    return null;
  }

  // ==========================================================================
  // Lesson / Dojo / Rescue Loaders
  // ==========================================================================

  private loadCurrentOrderLesson(index: number): void {
    this.lessonIdxByOrder[this.order] = index;
    this.anatomySubIdx = 0;
    this.anatomyLastFeedback = '';
    this.fixedSeqCursor = 0;
    this.hintSubCursor = 0;
    this.blindPeekActive = false;
    this.deviationUndoStack = [];
    this.fixedRescueMoves4x4 = null;
    document.getElementById('victoryToast')!.classList.add('hidden');

    if (this.order === 3) {
      const lesson = PHASE1_LESSONS[index];
      lesson.setupCube(this.cube3);
      this.rig.rebuildFromModel(this.cube3);
      this.rig.setExplodeAmount(lesson.initialExplode ?? 0);
      this.shieldWasIntact = evaluateStages(this.cube3).isWhiteCrossSolved;
    } else {
      this.multiCube = new MultiCubeModel(this.order);
      const mLesson = this.currentMultiLesson!;
      mLesson.setupCube(this.multiCube);
      this.rig.rebuildFromModel(this.multiCube);
      this.rig.setExplodeAmount(0);
      this.shieldWasIntact = this.checkCurrentProtectionIntact();
    }

    this.recomputeActiveHint();
    this.refreshVisualGuides();
    this.updateDockRhythmBar();
    this.renderLeftPanel();
    this.persistProgress();
  }

  private startDojoDrill(drillIdx: number): void {
    this.drillIdxByOrder[this.order] = drillIdx;
    this.dojoCursor = 0;
    this.dojoCombo = 0;
    this.dojoMaxCombo = 0;
    this.dojoMistakes = 0;
    this.dojoStartTime = 0;
    this.dojoLastTps = 0;
    this.dojoFinishedGrade = '';
    this.deviationUndoStack = [];

    if (this.order === 3) {
      this.cube3.reset();
      this.rig.rebuildFromModel(this.cube3);
    } else {
      this.multiCube = new MultiCubeModel(this.order);
      this.rig.rebuildFromModel(this.multiCube);
    }
    this.rig.setExplodeAmount(0);
    this.shieldWasIntact = true;

    this.refreshVisualGuides();
    this.updateDockRhythmBar();
    this.renderLeftPanel();
  }

  private loadRescuePreset(presetIdx: number): void {
    this.deviationUndoStack = [];
    this.fixedRescueMoves4x4 = null;
    this.hintSubCursor = 0;

    if (this.order === 3) {
      const preset = REAL_CUBE_RESCUE_PRESETS[presetIdx] ?? REAL_CUBE_RESCUE_PRESETS[0];
      this.cube3.reset();
      this.cube3.applyFormula(preset.setupFormula);
      this.rig.rebuildFromModel(this.cube3);
      this.companionGoal3x3 = preset.goal;
      this.activeRescueTitle = preset.title;
    } else if (this.order === 2) {
      const preset = RESCUE_CARDS_2X2[presetIdx] ?? RESCUE_CARDS_2X2[0];
      this.multiCube = new MultiCubeModel(2);
      this.multiCube.applyFormula(preset.setupFormula);
      this.rig.rebuildFromModel(this.multiCube);
      this.companionGoal2x2 = 'full_solve_2x2';
      this.activeRescueTitle = preset.title;
    } else {
      const preset = RESCUE_CARDS_4X4[presetIdx] ?? RESCUE_CARDS_4X4[0];
      this.multiCube = new MultiCubeModel(4);
      this.multiCube.applyFormula(preset.setupFormula);
      this.rig.rebuildFromModel(this.multiCube);
      this.fixedRescueMoves4x4 = preset.rescueMoves ? preset.rescueMoves.slice() : null;
      this.activeRescueTitle = preset.title;
    }

    this.rig.setExplodeAmount(0);
    this.recomputeActiveHint();
    this.refreshVisualGuides();
    this.updateDockRhythmBar();
    this.renderLeftPanel();
    this.persistProgress();
  }

  private recomputeActiveHint(): void {
    this.activeHint = null;
    this.hintSubCursor = 0;

    if (this.order === 3) {
      if (this.appMode === 'academy') {
        const lesson = PHASE1_LESSONS[this.lessonIdxByOrder[3]];
        if (lesson.kind === 'solver_guided' || (lesson.kind === 'blind_boss' && this.blindPeekActive)) {
          const h: PedagogicalHint | null = getNextPedagogicalHint(
            this.cube3,
            lesson.solverGoal ?? 'first_layer'
          );
          if (h) this.activeHint = { ...h, moves: h.moves as MultiMoveToken[] };
        }
      } else if (this.appMode === 'companion') {
        const h = getNextPedagogicalHint(this.cube3, this.companionGoal3x3);
        if (h) this.activeHint = { ...h, moves: h.moves as MultiMoveToken[] };
      }
      return;
    }

    if (this.order === 2) {
      if (this.appMode === 'academy') {
        const mLesson = this.currentMultiLesson!;
        if (mLesson.kind === 'solver_2x2' || (mLesson.kind === 'blind_2x2' && this.blindPeekActive)) {
          this.activeHint = getNext2x2PedagogicalHint(
            this.multiCube,
            mLesson.goal2x2 ?? 'full_solve_2x2'
          );
        }
      } else if (this.appMode === 'companion') {
        this.activeHint = getNext2x2PedagogicalHint(this.multiCube, this.companionGoal2x2);
      }
      return;
    }

    // Order 4 companion fixed rescue guidance
    if (this.order === 4 && this.appMode === 'companion' && this.fixedRescueMoves4x4) {
      this.activeHint = {
        stageTag: '4阶降阶/破咒专向急救',
        title: this.activeRescueTitle,
        detail: '跟随全息双层/内层流光轨道逐步执行即可解开当前四阶死胡同！',
        moves: this.fixedRescueMoves4x4,
        targetPieceIds: [],
      };
    }
  }

  // ==========================================================================
  // Move Execution, Deviation Guard & Completion
  // ==========================================================================

  private getExpectedNextMove(): MultiMoveToken | null {
    if (this.deviationUndoStack.length > 0) {
      return this.deviationUndoStack[this.deviationUndoStack.length - 1];
    }

    if (this.appMode === 'academy') {
      if (this.order === 3) {
        const lesson = PHASE1_LESSONS[this.lessonIdxByOrder[3]];
        if (lesson.kind === 'fixed_sequence' && lesson.fixedMoves) {
          return (lesson.fixedMoves[this.fixedSeqCursor] as MultiMoveToken) ?? null;
        }
        if (
          (lesson.kind === 'solver_guided' || (lesson.kind === 'blind_boss' && this.blindPeekActive)) &&
          this.activeHint
        ) {
          return this.activeHint.moves[this.hintSubCursor] ?? null;
        }
        return null;
      }

      const mLesson = this.currentMultiLesson!;
      if (mLesson.kind === 'fixed_sequence' && mLesson.fixedMoves) {
        return mLesson.fixedMoves[this.fixedSeqCursor] ?? null;
      }
      if (
        (mLesson.kind === 'solver_2x2' || (mLesson.kind === 'blind_2x2' && this.blindPeekActive)) &&
        this.activeHint
      ) {
        return this.activeHint.moves[this.hintSubCursor] ?? null;
      }
      return null;
    }

    if (this.appMode === 'dojo') {
      const drill = DOJO_DRILLS_BY_ORDER[this.order][this.drillIdxByOrder[this.order]];
      const totalBeats = drill.cycleMoves.length * drill.totalCycles;
      if (this.dojoCursor >= totalBeats) return null;
      return drill.cycleMoves[this.dojoCursor % drill.cycleMoves.length];
    }

    if (this.appMode === 'companion' && this.activeHint) {
      return this.activeHint.moves[this.hintSubCursor] ?? null;
    }

    return null;
  }

  private isBlindFreeMode(): boolean {
    if (this.appMode === 'academy') {
      if (this.order === 3) return PHASE1_LESSONS[this.lessonIdxByOrder[3]].kind === 'blind_boss';
      const ml = this.currentMultiLesson;
      return ml?.kind === 'blind_2x2' || ml?.kind === 'free_4x4_check';
    }
    if (this.appMode === 'companion' && this.order === 4 && !this.fixedRescueMoves4x4) {
      return true; // 4x4 free scramble sandbox!
    }
    return false;
  }

  private handleUserMove(token: MultiMoveToken): void {
    // Filter out 4x4-only inner/wide moves when on 2x2 or 3x3
    const spec = MULTI_MOVE_SPECS[token];
    if (!spec) return;
    if (
      this.order !== 4 &&
      (spec.sliceKind === 'inner_pos' ||
        spec.sliceKind === 'inner_neg' ||
        spec.sliceKind === 'wide_pos' ||
        spec.sliceKind === 'wide_neg')
    ) {
      return;
    }

    const triggerBeatLookup: Partial<Record<MultiMoveToken, number>> = {
      R: 0,
      Rw: 0,
      r2: 0,
      U: 1,
      U2: 1,
      Uw: 1,
      Uw2: 1,
      "R'": 2,
      "Rw'": 2,
      "U'": 3,
      "Uw'": 3,
      "L'": 0,
      L: 2,
    };
    const beatIndex = token in triggerBeatLookup ? triggerBeatLookup[token]! : -1;

    const expected = this.getExpectedNextMove();

    // Update Logical Model immediately
    if (this.order === 3) {
      this.cube3.applyMove(token as MoveToken);
    } else {
      this.multiCube.applyMove(token);
    }

    let isDeviation = false;

    if (this.deviationUndoStack.length > 0) {
      const wantUndo = this.deviationUndoStack[this.deviationUndoStack.length - 1];
      if (token === wantUndo) {
        this.deviationUndoStack.pop();
      } else {
        this.deviationUndoStack.push(invertMultiMove(token));
        isDeviation = true;
        if (this.deviationUndoStack.length > 3 && this.appMode !== 'dojo' && this.order !== 4) {
          this.deviationUndoStack = [];
          this.recomputeActiveHint();
        }
      }
    } else if (expected) {
      if (token === expected) {
        this.advanceGuidedProgress();
      } else if (this.isBlindFreeMode()) {
        this.blindPeekActive = false;
        this.activeHint = null;
      } else {
        this.deviationUndoStack.push(invertMultiMove(token));
        isDeviation = true;
        if (this.appMode === 'dojo') {
          this.dojoCombo = 0;
          this.dojoMistakes++;
        }
      }
    }

    const layers = resolveSliceLayers(this.order, spec.sliceKind);
    const avgLayerCoord = layers.reduce((acc, v) => acc + v, 0) / layers.length;
    const layerOffset = avgLayerCoord * this.rig.getHalfPitch();
    const isWide = spec.sliceKind === 'wide_pos' || spec.sliceKind === 'wide_neg';
    const comboBonus = this.appMode === 'dojo' ? Math.min(16, Math.floor(this.dojoCombo / 2)) : 0;

    this.rig.enqueueMove(token, {
      onSnap: () => {
        if (isDeviation) {
          this.audio.playDeviationCue();
          this.rig.emitSnapBurst(spec.axis, layerOffset, 0xf59e0b, 10);
        } else {
          this.audio.playMoveSnap(beatIndex);
          const sparkColor =
            beatIndex === 3
              ? 0xfbbf24
              : isWide
                ? 0xe879f9
                : 0x38bdf8;
          this.rig.emitSnapBurst(spec.axis, layerOffset, sparkColor, 10 + comboBonus);
        }
      },
    });

    const protNowIntact = this.checkCurrentProtectionIntact();
    if (!this.shieldWasIntact && protNowIntact && this.isShieldActive()) {
      this.audio.playShieldLock();
    }
    this.shieldWasIntact = protNowIntact;

    this.checkCompletionAfterMove();
    this.refreshVisualGuides();
    this.updateDockRhythmBar();
    this.renderLeftPanel();
  }

  private advanceGuidedProgress(): void {
    if (this.appMode === 'academy') {
      if (this.order === 3) {
        const lesson = PHASE1_LESSONS[this.lessonIdxByOrder[3]];
        if (lesson.kind === 'fixed_sequence' && lesson.fixedMoves) {
          this.fixedSeqCursor++;
        } else if (this.activeHint) {
          this.hintSubCursor++;
          if (this.hintSubCursor >= this.activeHint.moves.length) {
            this.blindPeekActive = false;
            this.recomputeActiveHint();
          }
        }
      } else {
        const ml = this.currentMultiLesson!;
        if (ml.kind === 'fixed_sequence' && ml.fixedMoves) {
          this.fixedSeqCursor++;
        } else if (this.activeHint) {
          this.hintSubCursor++;
          if (this.hintSubCursor >= this.activeHint.moves.length) {
            this.blindPeekActive = false;
            this.recomputeActiveHint();
          }
        }
      }
      return;
    }

    if (this.appMode === 'dojo') {
      const drill = DOJO_DRILLS_BY_ORDER[this.order][this.drillIdxByOrder[this.order]];
      if (this.dojoCursor === 0) {
        this.dojoStartTime = performance.now();
      }
      this.dojoCursor++;
      this.dojoCombo++;
      this.dojoMaxCombo = Math.max(this.dojoMaxCombo, this.dojoCombo);

      const elapsedSec = Math.max(0.15, (performance.now() - this.dojoStartTime) / 1000);
      if (this.dojoCursor > 1) {
        this.dojoLastTps = Number((this.dojoCursor / elapsedSec).toFixed(2));
      }

      const totalBeats = drill.cycleMoves.length * drill.totalCycles;
      if (this.dojoCursor >= totalBeats) {
        const acc = this.dojoCursor / (this.dojoCursor + this.dojoMistakes);
        this.dojoFinishedGrade =
          this.dojoLastTps >= drill.targetTps && acc >= 0.95
            ? 'SSS · 棱镜宗师'
            : acc >= 0.88
              ? 'S · 磁吸快手'
              : 'A · 律动达人';
        this.bestTpsByDrill[drill.id] = Math.max(
          this.bestTpsByDrill[drill.id] ?? 0,
          this.dojoLastTps
        );
        this.bestComboByDrill[drill.id] = Math.max(
          this.bestComboByDrill[drill.id] ?? 0,
          this.dojoMaxCombo
        );
        this.persistProgress();
        this.rig.triggerVictoryPulse();
        this.audio.playVictoryFanfare();
      }
      return;
    }

    if (this.appMode === 'companion' && this.activeHint) {
      this.hintSubCursor++;
      if (this.hintSubCursor >= this.activeHint.moves.length) {
        if (this.order === 4) {
          this.fixedRescueMoves4x4 = null;
          this.activeHint = null;
        } else {
          this.recomputeActiveHint();
        }
      }
    }
  }

  private checkCompletionAfterMove(): void {
    if (this.appMode === 'academy') {
      if (this.order === 3) {
        const lesson = PHASE1_LESSONS[this.lessonIdxByOrder[3]];
        const cleared =
          lesson.kind === 'fixed_sequence' && lesson.fixedMoves
            ? this.fixedSeqCursor >= lesson.fixedMoves.length && this.deviationUndoStack.length === 0
            : lesson.isSolvedCheck
              ? lesson.isSolvedCheck(this.cube3)
              : false;
        if (cleared) this.markLessonCleared(lesson.id, lesson.title);
      } else {
        const ml = this.currentMultiLesson!;
        const cleared =
          ml.kind === 'fixed_sequence' && ml.fixedMoves
            ? this.fixedSeqCursor >= ml.fixedMoves.length && this.deviationUndoStack.length === 0
            : ml.isCompleted
              ? ml.isCompleted(this.multiCube)
              : false;
        if (cleared) this.markLessonCleared(ml.id, ml.title);
      }
    } else if (this.appMode === 'companion') {
      const done =
        this.order === 3
          ? getNextPedagogicalHint(this.cube3, this.companionGoal3x3) === null
          : this.order === 2
            ? getNext2x2PedagogicalHint(this.multiCube, this.companionGoal2x2) === null
            : this.fixedRescueMoves4x4 === null && this.multiCube.isSolved();
      if (done && this.deviationUndoStack.length === 0) {
        this.activeHint = null;
        this.rig.triggerVictoryPulse();
        this.audio.playVictoryFanfare();
      }
    }
  }

  private handleCubieClick(cubieId: string): void {
    if (this.appMode !== 'academy' || this.order !== 3) return;
    const lesson = PHASE1_LESSONS[this.lessonIdxByOrder[3]];
    if (lesson.kind !== 'anatomy_click' || !lesson.clickTargets) return;

    const targetSpec = lesson.clickTargets[this.anatomySubIdx];
    if (!targetSpec) return;

    if (targetSpec.match(cubieId, this.cube3)) {
      this.audio.playMoveSnap(this.anatomySubIdx);
      this.anatomySubIdx++;
      this.anatomyLastFeedback = '✅ 识别精准！';
      if (this.anatomySubIdx >= lesson.clickTargets.length) {
        this.markLessonCleared(lesson.id, lesson.title);
      }
    } else {
      this.audio.playDeviationCue();
      const prefix = cubieId.slice(0, 2);
      const clickedKind =
        prefix === 'C_' ? '单色中心块' : prefix === 'E_' ? '二色棱块' : '三色角块';
      this.anatomyLastFeedback = `⚠️ 你刚点的是【${clickedKind} (${cubieId.slice(2)})】，再仔细看看目标特征！`;
    }

    this.refreshVisualGuides();
    this.renderLeftPanel();
  }

  private markLessonCleared(id: string, title: string): void {
    const firstTime = !this.completedLessonIds.has(id);
    this.completedLessonIds.add(id);
    this.persistProgress();
    this.deviationUndoStack = [];
    this.rig.triggerVictoryPulse();
    if (firstTime) {
      this.audio.playVictoryFanfare();
    }

    const toast = document.getElementById('victoryToast')!;
    document.getElementById('victoryTitle')!.textContent = `🎉 已通关：${title}`;
    const total = this.getLessonsCountForOrder(this.order);
    const isLast = this.lessonIdxByOrder[this.order] >= total - 1;
    document.getElementById('victoryDesc')!.textContent = isLast
      ? `恭喜打通 ${this.order}×${this.order} 学院全部章节！可顶栏切换其他阶数或进入律动道场！`
      : '空间直觉与肌肉记忆已同步，点击进入下一课！';
    document.getElementById('btnToastNext')!.style.display = isLast ? 'none' : 'inline-block';
    toast.classList.remove('hidden');
  }

  public autoDemonstrateNextMove(): void {
    const next = this.getExpectedNextMove();
    if (next) {
      this.handleUserMove(next);
      return;
    }
    if (this.isBlindFreeMode()) {
      this.blindPeekActive = true;
      this.recomputeActiveHint();
      const peekMove = this.getExpectedNextMove();
      if (peekMove) this.handleUserMove(peekMove);
    }
  }

  // ==========================================================================
  // 3D Holographic Visual Synchronization
  // ==========================================================================

  private checkCurrentProtectionIntact(): boolean {
    if (this.order === 3) return evaluateStages(this.cube3).isWhiteCrossSolved;
    if (this.order === 2) return evaluate2x2Stages(this.multiCube).isFirstLayerSolved;
    return this.multiCube.evaluate4x4Centers().uniformCenterFaces === 6;
  }

  private isShieldActive(): boolean {
    if (this.appMode === 'dojo') return true;
    if (this.appMode === 'academy') {
      if (this.order === 3) return PHASE1_LESSONS[this.lessonIdxByOrder[3]].enableShield;
      return this.currentMultiLesson?.enableShield ?? false;
    }
    return this.checkCurrentProtectionIntact();
  }

  private refreshHoloArrowOnly(): void {
    const isUndo = this.deviationUndoStack.length > 0;
    const nextMove = this.getExpectedNextMove();

    if (this.hoverPreviewToken) {
      this.holo.showMoveGuide(this.hoverPreviewToken, false, this.order);
    } else {
      this.holo.showMoveGuide(nextMove, isUndo, this.order);
    }

    // Pulse-highlight the expected next tactile pad button to bridge 3D arrow <-> controls
    document.querySelectorAll('[data-trigger-move]').forEach((el) => {
      const btn = el as HTMLElement;
      const matches = nextMove !== null && btn.dataset.triggerMove === nextMove;
      btn.classList.toggle('expected-next', matches && !isUndo);
      btn.classList.toggle('expected-undo', matches && isUndo);
    });
  }

  private refreshVisualGuides(): void {
    const activeModel = this.activeCubeModel;
    this.holo.syncWithCube(activeModel);
    this.refreshHoloArrowOnly();

    // Front Anchor Pill
    const frontCol =
      activeModel instanceof MultiCubeModel
        ? activeModel.getDominantFaceColor('F')
        : activeModel.getCenterColor('F');
    const topCol =
      activeModel instanceof MultiCubeModel
        ? activeModel.getDominantFaceColor('U')
        : activeModel.getCenterColor('U');
    const dot = document.getElementById('frontAnchorDot')!;
    dot.style.background = COLOR_META[frontCol].css;
    dot.style.color = COLOR_META[frontCol].css;
    const orderTag = this.order === 2 ? '二阶无心锚点' : this.order === 4 ? '四阶中心主色' : '三阶中心定锚';
    document.getElementById('frontAnchorText')!.textContent =
      `${orderTag}：${COLOR_META[frontCol].name}面朝前 · ${COLOR_META[topCol].name}面朝上`;

    // Safe-Zone Shield
    const shieldOn = this.isShieldActive();
    const intact = this.checkCurrentProtectionIntact();
    this.holo.setSafeZoneShield(shieldOn, intact);

    const shieldBanner = document.getElementById('shieldBanner')!;
    if (shieldOn) {
      shieldBanner.classList.remove('hidden');
      shieldBanner.classList.toggle('borrowed', !intact);
      const shieldSubject =
        this.order === 4 ? '六面 2×2 中心保护盾' : this.order === 2 ? '底层四白角保护盾' : '底层白十字保护盾';
      shieldBanner.textContent = intact
        ? `🛡️ ${shieldSubject}：完好锁定`
        : `⚡ ${shieldSubject}临时借道中 · 连招切回自动复原`;
    } else {
      shieldBanner.classList.add('hidden');
    }

    // Deviation Alert Banner
    const devAlert = document.getElementById('deviationAlert')!;
    if (this.deviationUndoStack.length > 0) {
      const undoTok = this.deviationUndoStack[this.deviationUndoStack.length - 1];
      document.getElementById('deviationText')!.textContent =
        `⚠️ 动作偏离！请沿琥珀色光环做【${MULTI_MOVE_SPECS[undoTok].cnLabel}】退回正轨`;
      devAlert.classList.remove('hidden');
    } else {
      devAlert.classList.add('hidden');
    }

    // X-Ray Focus Dimming
    let level: FocusVisualLevel = 'full';
    let focusSet = new Set<string>(activeModel.pieces.map((p) => p.id));
    let highlightTargets: string[] = this.activeHint?.targetPieceIds ?? [];

    if (this.appMode === 'academy') {
      if (this.order === 3) {
        const lesson = PHASE1_LESSONS[this.lessonIdxByOrder[3]];
        level = this.focusOverride ?? lesson.focusLevel;
        focusSet = getFocusPieceIds(this.cube3, lesson.focusStage, highlightTargets);
      } else {
        const ml = this.currentMultiLesson!;
        level = this.focusOverride ?? ml.focusLevel;
        if (ml.getFocusIds) {
          focusSet = ml.getFocusIds(this.multiCube);
          highlightTargets.forEach((id) => focusSet.add(id));
        }
      }
    } else if (this.appMode === 'companion') {
      level = this.focusOverride ?? 'subtle';
    } else {
      level = this.focusOverride ?? 'full';
    }

    this.rig.setFocusFilter(level, focusSet, highlightTargets);
  }

  private updateDockRhythmBar(): void {
    const titleEl = document.getElementById('rhythmTitle')!;
    const pillsEl = document.getElementById('beatPills')!;
    const peekBtn = document.getElementById('btnPeekHint')!;

    peekBtn.style.display =
      this.appMode === 'academy' && this.isBlindFreeMode() && this.order !== 4
        ? 'inline-block'
        : 'none';

    let labels = ['1. 上 (R)', '2. 勾 (U)', "3. 下 (R')", "4. 回 (U')"];
    let activeIdx = -1;

    if (this.appMode === 'dojo') {
      const drill = DOJO_DRILLS_BY_ORDER[this.order][this.drillIdxByOrder[this.order]];
      const total = drill.cycleMoves.length * drill.totalCycles;
      const stepInCycle = this.dojoCursor % drill.cycleMoves.length;
      const windowSize = 8;
      const windowStart = Math.floor(stepInCycle / windowSize) * windowSize;
      titleEl.textContent = `🎵 ${this.order}阶律动道场 · ${drill.name}`;
      labels = drill.beatLabels.slice(windowStart, windowStart + windowSize);
      if (this.dojoCursor < total) {
        activeIdx = stepInCycle - windowStart;
      }
    } else if (this.appMode === 'academy') {
      const fixedMoves: MultiMoveToken[] | undefined =
        this.order === 3
          ? (PHASE1_LESSONS[this.lessonIdxByOrder[3]].fixedMoves as MultiMoveToken[] | undefined)
          : this.currentMultiLesson?.fixedMoves;

      if (fixedMoves) {
        titleEl.textContent = `${this.order}阶核心连招跟拍 (${Math.min(this.fixedSeqCursor + 1, fixedMoves.length)}/${fixedMoves.length})`;
        const windowStart = Math.floor(this.fixedSeqCursor / 6) * 6;
        const slice = fixedMoves.slice(windowStart, windowStart + 6);
        labels = slice.map((m, idx) => `${windowStart + idx + 1}. ${MULTI_MOVE_SPECS[m].cnLabel}`);
        if (this.fixedSeqCursor < fixedMoves.length) {
          activeIdx = this.fixedSeqCursor - windowStart;
        }
      } else if (this.activeHint) {
        titleEl.textContent = `全息分步引导 (${this.hintSubCursor + 1}/${this.activeHint.moves.length})`;
        labels = this.activeHint.moves.map((m, i) => `${i + 1}. ${MULTI_MOVE_SPECS[m].cnLabel}`);
        activeIdx = this.hintSubCursor;
      } else {
        titleEl.textContent =
          this.order === 4
            ? '四阶操控：单指滑外/内层 · 打开「滑双层」或按 Shift 滑触发宽转(Rw/Uw) · 双指捏合缩放'
            : '自由操控：单指滑色块转层 · 拖空白处转视角 · 双指捏合缩放';
      }
    } else if (this.activeHint) {
      titleEl.textContent = `真魔方跟拧导航 (${this.hintSubCursor + 1}/${this.activeHint.moves.length})`;
      labels = this.activeHint.moves.slice(0, 8).map((m, i) => `${i + 1}. ${MULTI_MOVE_SPECS[m].cnLabel}`);
      activeIdx = Math.min(this.hintSubCursor, labels.length - 1);
    }

    pillsEl.innerHTML = labels
      .map((lbl, idx) => `<span class="beat-pill ${idx === activeIdx ? 'active' : ''}">${lbl}</span>`)
      .join('');
  }

  // ==========================================================================
  // Left Panel Rendering (2x2 / 3x3 / 4x4 Academy, Dojo, Companion)
  // ==========================================================================

  private renderLeftPanel(): void {
    const panel = document.getElementById('leftPanel')!;
    if (this.appMode === 'academy') {
      panel.innerHTML =
        this.order === 3 ? this.build3x3AcademyHTML() : this.buildMultiOrderAcademyHTML();
      this.bindAcademyPanelEvents(panel);
    } else if (this.appMode === 'dojo') {
      panel.innerHTML = this.buildDojoPanelHTML();
      this.bindDojoPanelEvents(panel);
    } else {
      panel.innerHTML = this.buildCompanionPanelHTML();
      this.bindCompanionPanelEvents(panel);
    }
  }

  private buildMultiOrderAcademyHTML(): string {
    const lessons = this.order === 2 ? LESSONS_2X2 : LESSONS_4X4;
    const curIdx = this.lessonIdxByOrder[this.order];
    const lesson = lessons[curIdx];

    // Unique stage tabs
    const seenStages = new Map<number, string>();
    for (const l of lessons) {
      if (!seenStages.has(l.stageIndex)) seenStages.set(l.stageIndex, l.stageShortLabel);
    }

    const stageCols = seenStages.size;
    const stageTabsHTML = Array.from(seenStages.entries())
      .map(([sIdx, label]) => {
        const group = lessons.filter((l) => l.stageIndex === sIdx);
        const allDone = group.every((l) => this.completedLessonIds.has(l.id));
        const isCur = lesson.stageIndex === sIdx;
        return `<button class="stage-pill-btn ${isCur ? 'active' : ''} ${allDone ? 'cleared' : ''}" data-jump-stage="${sIdx}">
          ${label.replace('\n', '<br/>')}
        </button>`;
      })
      .join('');

    const subStepsHTML = lessons
      .map((l, idx) => ({ l, idx }))
      .filter(({ l }) => l.stageIndex === lesson.stageIndex)
      .map(
        ({ l, idx }) => `
        <button class="substep-btn ${idx === curIdx ? 'active' : ''} ${this.completedLessonIds.has(l.id) ? 'done' : ''}" data-jump-lesson="${idx}">
          ${this.completedLessonIds.has(l.id) ? '✓ ' : ''}${l.stepLabel}
        </button>
      `
      )
      .join('');

    let dynamicCardHTML = '';
    if (lesson.kind === 'fixed_sequence' && lesson.fixedMoves) {
      const total = lesson.fixedMoves.length;
      dynamicCardHTML = `
        <div class="live-hint-card">
          <div class="live-hint-header">
            <span>⚡ ${this.order}阶全息跟拍进度</span>
            <span>${this.fixedSeqCursor} / ${total} 步</span>
          </div>
          <div class="live-hint-title">跟随 3D 光轨滑动或点下方动作键（或点「▶ 演示提示步」观摩）</div>
          <div class="live-moves-strip">
            ${lesson.fixedMoves
              .map(
                (m, i) =>
                  `<span class="move-chip ${i < this.fixedSeqCursor ? 'done' : i === this.fixedSeqCursor ? 'active' : ''}">${m}</span>`
              )
              .join('')}
          </div>
          ${
            this.order === 4
              ? `<div class="live-hint-detail">四阶进度：已合中心 ${this.multiCube.evaluate4x4Centers().uniformCenterFaces}/6 面 · 已配双生棱 ${this.multiCube.count4x4PairedEdges()}/12 组</div>`
              : ''
          }
        </div>
      `;
    } else if (this.activeHint) {
      dynamicCardHTML = `
        <div class="live-hint-card">
          <div class="live-hint-header"><span>🧭 ${this.activeHint.stageTag}</span></div>
          <div class="live-hint-title">${this.activeHint.title}</div>
          <div class="live-hint-detail">${this.activeHint.detail}</div>
          <div class="live-moves-strip">
            ${this.activeHint.moves
              .map(
                (m, i) =>
                  `<span class="move-chip ${i < this.hintSubCursor ? 'done' : i === this.hintSubCursor ? 'active' : ''}">${MULTI_MOVE_SPECS[m].cnLabel}</span>`
              )
              .join('')}
          </div>
        </div>
      `;
    } else if (lesson.kind === 'blind_2x2') {
      const rep2 = evaluate2x2Stages(this.multiCube);
      dynamicCardHTML = `
        <div class="live-hint-card">
          <div class="live-hint-header"><span>⚔️ 二阶无提示实战进度</span></div>
          <div class="live-hint-title">
            底层成对归位：${rep2.isFirstLayerSolved ? '4/4 已完成 ✅' : `${rep2.bottomWhiteSolvedCount}/4`}
          </div>
          <div class="live-hint-detail">卡壳时可点击右下角【💡 瞄一眼提示】召唤一步全息引导！</div>
        </div>
      `;
    }

    return `
      <div class="stage-pills" style="grid-template-columns: repeat(${stageCols}, 1fr);">${stageTabsHTML}</div>
      <div class="lesson-steps-row">${subStepsHTML}</div>

      <div class="mission-box">
        <div class="mission-tag-row">
          <span class="mission-badge">${lesson.stageName} · ${lesson.stepLabel}</span>
        </div>
        <h3 class="mission-title">${lesson.title}</h3>
        <p class="mission-desc">${lesson.instruction}</p>
        <div class="mnemonic-callout">💡 ${lesson.mnemonic}</div>
      </div>

      ${dynamicCardHTML}

      <div class="panel-btn-row">
        <button class="secondary-action-btn" id="btnResetLesson">🔄 重置本课</button>
        ${
          curIdx < lessons.length - 1
            ? `<button class="primary-action-btn" id="btnNextLesson">下一课 ▶</button>`
            : this.order === 2
              ? `<button class="primary-action-btn" id="btnPromoteNextOrder">🚀 晋升三阶 3×3 学院</button>`
              : `<button class="primary-action-btn" id="btnGo4x4Sandbox">🎲 进入四阶自由打乱沙盒</button>`
        }
      </div>
    `;
  }

  private build3x3AcademyHTML(): string {
    const curIdx = this.lessonIdxByOrder[3];
    const lesson = PHASE1_LESSONS[curIdx];
    const stages = [0, 1, 2, 3];
    const stageNames = ['Stage 0\n骨架', 'Stage 1\n白十字', 'Stage 2\n四拍律动', 'Stage 3\n第一层'];

    const stageTabsHTML = stages
      .map((sIdx) => {
        const lessonsOfStage = PHASE1_LESSONS.filter((l) => l.stageIndex === sIdx);
        const allCleared = lessonsOfStage.every((l) => this.completedLessonIds.has(l.id));
        const isCur = lesson.stageIndex === sIdx;
        return `<button class="stage-pill-btn ${isCur ? 'active' : ''} ${allCleared ? 'cleared' : ''}" data-jump-stage="${sIdx}">
          ${stageNames[sIdx].replace('\n', '<br/>')}
        </button>`;
      })
      .join('');

    const subStepsHTML = PHASE1_LESSONS.map((l, idx) => ({ l, idx }))
      .filter((item) => item.l.stageIndex === lesson.stageIndex)
      .map(
        ({ l, idx }) =>
          `<button class="substep-btn ${idx === curIdx ? 'active' : ''} ${
            this.completedLessonIds.has(l.id) ? 'done' : ''
          }" data-jump-lesson="${idx}">
            ${this.completedLessonIds.has(l.id) ? '✓ ' : ''}${l.stepLabel}
          </button>`
      )
      .join('');

    let dynamicCardHTML = '';
    if (lesson.kind === 'anatomy_click' && lesson.clickTargets) {
      const curTarget = lesson.clickTargets[this.anatomySubIdx];
      dynamicCardHTML = `
        <div class="live-hint-card">
          <div class="live-hint-header">
            <span>🎯 空间点选任务 (${Math.min(this.anatomySubIdx + 1, lesson.clickTargets.length)}/${lesson.clickTargets.length})</span>
          </div>
          <div class="live-hint-title">${curTarget ? curTarget.prompt : '🎉 全部找齐！'}</div>
          ${this.anatomyLastFeedback ? `<div class="live-hint-detail">${this.anatomyLastFeedback}</div>` : ''}
          <div class="explode-slider-row">
            <span>💥 骨架拆解度</span>
            <input type="range" id="explodeSlider" min="0" max="100" value="${Math.round(this.rig.getExplodeAmount() * 100)}" />
          </div>
        </div>
      `;
    } else if (lesson.kind === 'fixed_sequence' && lesson.fixedMoves) {
      const total = lesson.fixedMoves.length;
      const cycleIdx = Math.floor(this.fixedSeqCursor / 4) + 1;
      const totalCycles = Math.ceil(total / 4);
      dynamicCardHTML = `
        <div class="live-hint-card">
          <div class="live-hint-header">
            <span>⚡ 肌肉记忆进度</span>
            <span>第 ${Math.min(cycleIdx, totalCycles)} / ${totalCycles} 套 (${this.fixedSeqCursor}/${total} 拍)</span>
          </div>
          <div class="live-hint-title">跟随 3D 青色光轨在魔方上滑动（或按下方四拍键）</div>
          <div class="live-moves-strip">
            ${lesson.fixedMoves
              .slice(0, 12)
              .map(
                (m, i) =>
                  `<span class="move-chip ${i < this.fixedSeqCursor ? 'done' : i === this.fixedSeqCursor ? 'active' : ''}">${m}</span>`
              )
              .join('')}
            ${total > 12 ? `<span class="move-chip">...共${total}拍</span>` : ''}
          </div>
        </div>
      `;
    } else if (this.activeHint) {
      dynamicCardHTML = `
        <div class="live-hint-card">
          <div class="live-hint-header">
            <span>🧭 全息空间引导 · ${this.activeHint.stageTag}</span>
          </div>
          <div class="live-hint-title">${this.activeHint.title}</div>
          <div class="live-hint-detail">${this.activeHint.detail}</div>
          <div class="live-moves-strip">
            ${this.activeHint.moves
              .map(
                (m, i) =>
                  `<span class="move-chip ${i < this.hintSubCursor ? 'done' : i === this.hintSubCursor ? 'active' : ''}">${MULTI_MOVE_SPECS[m].cnLabel}</span>`
              )
              .join('')}
          </div>
        </div>
      `;
    } else if (lesson.kind === 'blind_boss') {
      const rep = evaluateStages(this.cube3);
      dynamicCardHTML = `
        <div class="live-hint-card">
          <div class="live-hint-header"><span>⚔️ 纯净无提示实战进度</span></div>
          <div class="live-hint-title">
            底十字：${rep.whiteCrossCount}/4 · 第一层白角：${rep.firstLayerCornerCount}/4
          </div>
          <div class="live-hint-detail">
            独立思考并动手拨层！中途忘记怎么救某颗块时，点右下角【💡 瞄一眼提示】临时召唤一步全息光轨。
          </div>
        </div>
      `;
    }

    return `
      <div class="stage-pills">${stageTabsHTML}</div>
      <div class="lesson-steps-row">${subStepsHTML}</div>

      <div class="mission-box">
        <div class="mission-tag-row">
          <span class="mission-badge">${lesson.stageName} · ${lesson.stepLabel}</span>
        </div>
        <h3 class="mission-title">${lesson.title}</h3>
        <p class="mission-desc">${lesson.instruction}</p>
        <div class="mnemonic-callout">💡 ${lesson.mnemonic}</div>
      </div>

      ${dynamicCardHTML}

      <div class="panel-btn-row">
        <button class="secondary-action-btn" id="btnResetLesson">🔄 重新生成本课</button>
        ${
          curIdx < PHASE1_LESSONS.length - 1
            ? `<button class="primary-action-btn" id="btnNextLesson">下一课 ▶</button>`
            : `<button class="primary-action-btn" id="btnPromote4x4">🚀 晋升四阶 4×4 降阶学院</button>`
        }
      </div>
    `;
  }

  private bindAcademyPanelEvents(panel: HTMLElement): void {
    const lessonsList =
      this.order === 2 ? LESSONS_2X2 : this.order === 4 ? LESSONS_4X4 : PHASE1_LESSONS;

    panel.querySelectorAll('[data-jump-stage]').forEach((el) => {
      el.addEventListener('click', () => {
        const sIdx = Number((el as HTMLElement).dataset.jumpStage);
        const firstIdx = lessonsList.findIndex((l) => l.stageIndex === sIdx);
        if (firstIdx >= 0) this.loadCurrentOrderLesson(firstIdx);
      });
    });

    panel.querySelectorAll('[data-jump-lesson]').forEach((el) => {
      el.addEventListener('click', () => {
        const idx = Number((el as HTMLElement).dataset.jumpLesson);
        this.loadCurrentOrderLesson(idx);
      });
    });

    const slider = panel.querySelector('#explodeSlider') as HTMLInputElement | null;
    if (slider) {
      slider.addEventListener('input', () => {
        this.rig.setExplodeAmount(Number(slider.value) / 100);
      });
    }

    panel.querySelector('#btnResetLesson')?.addEventListener('click', () => {
      this.loadCurrentOrderLesson(this.lessonIdxByOrder[this.order]);
    });

    panel.querySelector('#btnNextLesson')?.addEventListener('click', () => {
      const cur = this.lessonIdxByOrder[this.order];
      this.loadCurrentOrderLesson(Math.min(lessonsList.length - 1, cur + 1));
    });

    panel.querySelector('#btnPromoteNextOrder')?.addEventListener('click', () => {
      this.switchCubeOrder(3);
    });

    panel.querySelector('#btnPromote4x4')?.addEventListener('click', () => {
      this.switchCubeOrder(4);
    });

    panel.querySelector('#btnGo4x4Sandbox')?.addEventListener('click', () => {
      this.switchAppMode('companion');
    });
  }

  private buildDojoPanelHTML(): string {
    const drills = DOJO_DRILLS_BY_ORDER[this.order];
    const curDrillIdx = this.drillIdxByOrder[this.order];
    const drill = drills[curDrillIdx];
    const totalBeats = drill.cycleMoves.length * drill.totalCycles;
    const acc =
      this.dojoCursor + this.dojoMistakes === 0
        ? 100
        : Math.round((this.dojoCursor / (this.dojoCursor + this.dojoMistakes)) * 100);

    return `
      <div class="mission-box">
        <span class="mission-badge" style="width:fit-content;">🎵 ${this.order}阶肌肉记忆道场 · Trigger Dojo</span>
        <h3 class="mission-title">把 ${this.order}×${this.order} 核心连招练成指尖条件反射</h3>
        <p class="mission-desc">支持直接滑魔方、点下方按钮、键盘（${this.order === 4 ? 'Alt+R/U 触发双层宽转' : 'R/U 或竞速键 I/J/K/F'}）高速冲刺！</p>
      </div>

      <div class="dojo-stats-grid">
        <div class="stat-tile">
          <div class="stat-val">${this.dojoCombo}</div>
          <div class="stat-lbl">当前 Combo</div>
        </div>
        <div class="stat-tile">
          <div class="stat-val">${this.dojoLastTps.toFixed(1)}</div>
          <div class="stat-lbl">实时 TPS(步/秒)</div>
        </div>
        <div class="stat-tile">
          <div class="stat-val">${acc}%</div>
          <div class="stat-lbl">精准率 (${this.dojoCursor}/${totalBeats})</div>
        </div>
      </div>

      ${
        this.dojoFinishedGrade
          ? `<div class="live-hint-card" style="border-color:#34d399;">
              <div class="live-hint-header"><span>🏆 本轮特训结算</span><span>最高连击 ${this.dojoMaxCombo}</span></div>
              <div class="live-hint-title">评级：${this.dojoFinishedGrade}</div>
              <div class="live-hint-detail">手速 ${this.dojoLastTps} TPS！</div>
            </div>`
          : ''
      }

      <div>
        ${drills
          .map((d, idx) => {
            const bestTps = this.bestTpsByDrill[d.id];
            const bestCombo = this.bestComboByDrill[d.id];
            const recordTag = bestTps
              ? ` · 🏆 最高 ${bestTps.toFixed(1)} TPS / ${bestCombo} 连击`
              : '';
            return `
          <div class="drill-card ${idx === curDrillIdx ? 'active' : ''}" data-drill-idx="${idx}">
            <h4>${d.name}</h4>
            <p>${d.subtitle}${recordTag}</p>
          </div>
        `;
          })
          .join('')}
      </div>

      <div class="panel-btn-row">
        <button class="primary-action-btn" id="btnRestartDrill">⚡ 重新开始冲刺</button>
      </div>
    `;
  }

  private bindDojoPanelEvents(panel: HTMLElement): void {
    panel.querySelectorAll('[data-drill-idx]').forEach((el) => {
      el.addEventListener('click', () => {
        const idx = Number((el as HTMLElement).dataset.drillIdx);
        this.startDojoDrill(idx);
      });
    });
    panel.querySelector('#btnRestartDrill')?.addEventListener('click', () => {
      this.startDojoDrill(this.drillIdxByOrder[this.order]);
    });
  }

  private buildCompanionPanelHTML(): string {
    // 2x2 Companion Panel
    if (this.order === 2) {
      const rem2 = solve2x2WithPedagogy(this.multiCube, this.companionGoal2x2, 80);
      const guide2 = this.activeHint
        ? `
          <div class="live-hint-card">
            <div class="live-hint-header">
              <span>🧭 ${this.activeHint.stageTag}</span>
              <span>预计还需 ${rem2.hints.length} 组动作</span>
            </div>
            <div class="live-hint-title">${this.activeHint.title}</div>
            <div class="live-hint-detail">${this.activeHint.detail}</div>
            <div class="live-moves-strip">
              ${this.activeHint.moves
                .map(
                  (m, i) =>
                    `<span class="move-chip ${i < this.hintSubCursor ? 'done' : i === this.hintSubCursor ? 'active' : ''}">${MULTI_MOVE_SPECS[m].cnLabel}</span>`
                )
                .join('')}
            </div>
          </div>
        `
        : `
          <div class="live-hint-card" style="border-color:#34d399;">
            <div class="live-hint-title">🎉 二阶魔方已完美复原！</div>
            <div class="live-hint-detail">点击下方随机打乱或卡壳场景可继续体验二阶全程教学跟拧。</div>
          </div>
        `;

      return `
        <div class="panel-btn-row">
          <button class="primary-action-btn" id="btnScramble2x2Rescue">🎲 随机打乱二阶并开启全程跟拧</button>
        </div>
        ${guide2}
        <div style="font-size:12px;color:#94a3b8;font-weight:700;">二阶真魔方高频卡壳 3 秒同步：</div>
        <div>
          ${RESCUE_CARDS_2X2.map(
            (c, idx) => `
            <div class="rescue-card" data-rescue-idx="${idx}">
              <span class="r-tag">${c.tag}</span>
              <h4>${c.title}</h4>
              <p>${c.symptom}</p>
            </div>
          `
          ).join('')}
        </div>
      `;
    }

    // 4x4 Companion & Free Sandbox Panel
    if (this.order === 4) {
      const cRep = this.multiCube.evaluate4x4Centers();
      const eCnt = this.multiCube.count4x4PairedEdges();
      const guide4 = this.activeHint
        ? `
          <div class="live-hint-card">
            <div class="live-hint-header">
              <span>🧭 ${this.activeHint.stageTag}</span>
              <span>${this.hintSubCursor + 1} / ${this.activeHint.moves.length} 步</span>
            </div>
            <div class="live-hint-title">${this.activeHint.title}</div>
            <div class="live-hint-detail">${this.activeHint.detail}</div>
            <div class="live-moves-strip">
              ${this.activeHint.moves
                .map(
                  (m, i) =>
                    `<span class="move-chip ${i < this.hintSubCursor ? 'done' : i === this.hintSubCursor ? 'active' : ''}">${m}</span>`
                )
                .join('')}
            </div>
          </div>
        `
        : `
          <div class="live-hint-card">
            <div class="live-hint-header"><span>📊 四阶降阶实时诊断仪</span></div>
            <div class="live-hint-title">
              2×2 中心：${cRep.uniformCenterFaces}/6 面 ${cRep.all6CentersValidWCA ? '(配色正确✅)' : ''} · 双生棱：${eCnt}/12 组
            </div>
            <div class="live-hint-detail">
              ${
                this.multiCube.isSolved()
                  ? '🎉 四阶六面已完美还原！可点选下方偶阶特殊情况急救或自由打乱挑战！'
                  : '自由沙盒态：可在色块上直接滑动（按住 Shift 滑触发双层宽转 Rw/Uw），随时诊断你的中心配色与合棱进度！'
              }
            </div>
          </div>
        `;

      return `
        <div class="panel-btn-row">
          <button class="primary-action-btn" id="btnScramble4x4Sandbox">🎲 随机打乱四阶 (自由降阶沙盒)</button>
          <button class="secondary-action-btn" id="btnReset4x4Clean">✨ 复原</button>
        </div>
        ${guide4}
        <div style="font-size:12px;color:#94a3b8;font-weight:700;">四阶真魔方 4 大死胡同（含两大 Parity 魔咒）一键急救：</div>
        <div>
          ${RESCUE_CARDS_4X4.map(
            (c, idx) => `
            <div class="rescue-card" data-rescue-idx="${idx}">
              <span class="r-tag">${c.tag}</span>
              <h4>${c.title}</h4>
              <p>${c.symptom}</p>
            </div>
          `
          ).join('')}
        </div>
      `;
    }

    // 3x3 Full Dual-Layer Physical Cube Companion (Presets + 54-Sticker Net Cloner + WebBluetooth)
    const tabBtns = `
      <div class="companion-subtabs">
        <button class="stage-pill-btn ${this.companionTab === 'presets' ? 'active' : ''}" data-comp-tab="presets">⚡ 卡壳快选</button>
        <button class="stage-pill-btn ${this.companionTab === 'net54' ? 'active' : ''}" data-comp-tab="net54">🎨 54格克隆</button>
        <button class="stage-pill-btn ${this.companionTab === 'bluetooth' ? 'active' : ''}" data-comp-tab="bluetooth">📡 蓝牙体感</button>
      </div>
    `;

    const remainingCheck = solveWithPedagogy(this.cube3, this.companionGoal3x3, 120);
    const guideCard = this.activeHint
      ? `
        <div class="live-hint-card">
          <div class="live-hint-header">
            <span>🧭 ${this.activeHint.stageTag}</span>
            <span>预计还需 ${remainingCheck.hints.length} 组动作</span>
          </div>
          <div class="live-hint-title">${this.activeHint.title}</div>
          <div class="live-hint-detail">${this.activeHint.detail}</div>
          <div class="live-moves-strip">
            ${this.activeHint.moves
              .map(
                (m, i) =>
                  `<span class="move-chip ${i < this.hintSubCursor ? 'done' : i === this.hintSubCursor ? 'active' : ''}">${MULTI_MOVE_SPECS[m].cnLabel}</span>`
              )
              .join('')}
          </div>
        </div>
      `
      : `
        <div class="live-hint-card" style="border-color:#34d399;">
          <div class="live-hint-title">🎉 目标阶段已完美救回！</div>
          <div class="live-hint-detail">手里的真魔方已经脱困！你可以选择下方其他卡壳情景，或打开 54 格克隆任意真魔方。</div>
        </div>
      `;

    if (this.companionTab === 'presets') {
      return `
        ${tabBtns}
        ${guideCard}
        <div style="font-size:12px;color:#94a3b8;font-weight:700;">点选你手里三阶真魔方遇到的卡壳死胡同（3秒同步）：</div>
        <div>
          ${REAL_CUBE_RESCUE_PRESETS.map(
            (p, idx) => `
            <div class="rescue-card" data-rescue-idx="${idx}">
              <span class="r-tag">${p.tag}</span>
              <h4>${p.title}</h4>
              <p>${p.symptom}</p>
            </div>
          `
          ).join('')}
        </div>
      `;
    }

    if (this.companionTab === 'net54') {
      return `
        ${tabBtns}
        <div class="mission-box">
          <span class="mission-badge" style="width:fit-content;">三阶真魔方 1:1 完整状态克隆</span>
          <h3 class="mission-title">${this.activeRescueTitle}</h3>
          <p class="mission-desc">
            手里有一颗完全拧乱的普通真魔方？打开 54 格十字展开涂色板（内置群论奇偶与扭转角物理校验防填错），一键克隆到 3D 魔方，用「上·勾·下·回」一步步带你复原！
          </p>
          <button class="primary-action-btn" id="btnOpenNetModal">🎨 打开 54 格真魔方涂色克隆台</button>
          <button class="secondary-action-btn" id="btnRandomScrambleRescue">🎲 随机生成全乱三阶体验全程跟拧</button>
        </div>
        ${guideCard}
      `;
    }

    return `
      ${tabBtns}
      <div class="mission-box">
        <span class="mission-badge" style="width:fit-content;">WebBluetooth 硬件实时体感</span>
        <h3 class="mission-title">蓝牙智能魔方直连舱</h3>
        <p class="mission-desc">${this.btStatus.message}</p>
        <div class="mnemonic-callout">
          支持协议：已完整支持 Giiker 计客魔方 / 小米智能魔方（含实时查表解密与黄顶白底坐标系自动对齐），同时预留 GAN / 魔域 GATT 服务扫描。请按“黄顶白底绿前”握持真魔方即可实时同步！
        </div>
        <div class="panel-btn-row">
          ${
            this.btStatus.connected
              ? `<button class="secondary-action-btn" id="btnBtDisconnect">断开蓝牙魔方</button>`
              : `<button class="primary-action-btn" id="btnBtConnect">📡 扫描并连接蓝牙智能魔方</button>`
          }
        </div>
        ${
          this.btRecentMoves.length > 0
            ? `<div style="font-size:11.5px;color:#bae6fd;">最近体感同步流：${this.btRecentMoves.join(' → ')}</div>`
            : ''
        }
      </div>
      ${guideCard}
    `;
  }

  private bindCompanionPanelEvents(panel: HTMLElement): void {
    panel.querySelectorAll('[data-comp-tab]').forEach((el) => {
      el.addEventListener('click', () => {
        this.companionTab = (el as HTMLElement).dataset.compTab as CompanionTab;
        this.renderLeftPanel();
      });
    });

    panel.querySelectorAll('[data-rescue-idx]').forEach((el) => {
      el.addEventListener('click', () => {
        const idx = Number((el as HTMLElement).dataset.rescueIdx);
        this.loadRescuePreset(idx);
      });
    });

    panel.querySelector('#btnScramble2x2Rescue')?.addEventListener('click', () => {
      this.multiCube = new MultiCubeModel(2);
      this.multiCube.applyFormula(MultiCubeModel.generateScramble(2, 11));
      this.rig.rebuildFromModel(this.multiCube);
      this.deviationUndoStack = [];
      this.companionGoal2x2 = 'full_solve_2x2';
      this.recomputeActiveHint();
      this.refreshVisualGuides();
      this.updateDockRhythmBar();
      this.renderLeftPanel();
    });

    panel.querySelector('#btnScramble4x4Sandbox')?.addEventListener('click', () => {
      this.multiCube = new MultiCubeModel(4);
      this.multiCube.applyFormula(MultiCubeModel.generateScramble(4, 26));
      this.rig.rebuildFromModel(this.multiCube);
      this.deviationUndoStack = [];
      this.fixedRescueMoves4x4 = null;
      this.activeHint = null;
      this.refreshVisualGuides();
      this.updateDockRhythmBar();
      this.renderLeftPanel();
    });

    panel.querySelector('#btnReset4x4Clean')?.addEventListener('click', () => {
      this.multiCube = new MultiCubeModel(4);
      this.rig.rebuildFromModel(this.multiCube);
      this.deviationUndoStack = [];
      this.fixedRescueMoves4x4 = null;
      this.activeHint = null;
      this.refreshVisualGuides();
      this.updateDockRhythmBar();
      this.renderLeftPanel();
    });

    panel.querySelector('#btnOpenNetModal')?.addEventListener('click', () => {
      this.netDraft = this.cube3.normalizeToDefaultOrientation().toFacelets();
      this.renderNetModalContents();
      document.getElementById('netModal')!.classList.remove('hidden');
    });

    panel.querySelector('#btnRandomScrambleRescue')?.addEventListener('click', () => {
      this.cube3.reset();
      this.cube3.applyFormula(CubeModel.generateScramble(20));
      this.rig.rebuildFromModel(this.cube3);
      this.deviationUndoStack = [];
      this.companionGoal3x3 = 'full_solve';
      this.activeRescueTitle = '全乱三阶 7 阶全程教学跟拧';
      this.recomputeActiveHint();
      this.refreshVisualGuides();
      this.updateDockRhythmBar();
      this.renderLeftPanel();
    });

    panel.querySelector('#btnBtConnect')?.addEventListener('click', () => {
      this.btAdapter.connect();
    });
    panel.querySelector('#btnBtDisconnect')?.addEventListener('click', () => {
      this.btAdapter.disconnect();
    });
  }

  private renderNetModalContents(): void {
    const gridEl = document.getElementById('cubeNetGrid')!;
    const paletteEl = document.getElementById('paletteList')!;
    const box = document.getElementById('netValidationBox')!;

    for (const face of ['U', 'D', 'F', 'B', 'R', 'L'] as FaceName[]) {
      this.netDraft[face][4] = DEFAULT_FACE_COLORS[face];
    }

    const counts: Record<CubeColor, number> = { Y: 0, W: 0, G: 0, B: 0, O: 0, R: 0 };
    for (const face of ['U', 'D', 'F', 'B', 'R', 'L'] as FaceName[]) {
      for (const c of this.netDraft[face]) counts[c]++;
    }

    const layout: Array<FaceName | null> = [
      null, 'U', null, null,
      'L',  'F', 'R',  'B',
      null, 'D', null, null,
    ];
    const faceLabels: Record<FaceName, string> = {
      U: '顶(黄)',
      D: '底(白)',
      F: '前(绿)',
      R: '右(橙)',
      L: '左(红)',
      B: '后(蓝)',
    };

    gridEl.innerHTML = layout
      .map((face) => {
        if (!face) return `<div></div>`;
        const cells = this.netDraft[face]
          .map((col, idx) => {
            const isCenter = idx === 4;
            return `<div class="net-cell ${isCenter ? 'locked-center' : ''}"
              data-net-face="${face}" data-net-idx="${idx}"
              style="background:${COLOR_META[col].css}">
              ${isCenter ? faceLabels[face] : ''}
            </div>`;
          })
          .join('');
        return `<div class="net-face">${cells}</div>`;
      })
      .join('');

    gridEl.querySelectorAll('[data-net-face]').forEach((cell) => {
      cell.addEventListener('click', () => {
        const el = cell as HTMLElement;
        const f = el.dataset.netFace as FaceName;
        const idx = Number(el.dataset.netIdx);
        if (idx === 4) return;
        this.netDraft[f][idx] = this.selectedPaintColor;
        box.classList.remove('error');
        box.textContent = '已更新贴纸颜色，填完后点击下方【校验并克隆】';
        this.renderNetModalContents();
      });
    });

    paletteEl.innerHTML = (['W', 'Y', 'G', 'O', 'B', 'R'] as CubeColor[])
      .map(
        (col) => `
        <button class="palette-swatch ${this.selectedPaintColor === col ? 'selected' : ''}" data-pick-col="${col}">
          <span class="swatch-dot" style="background:${COLOR_META[col].css}"></span>
          <span>${COLOR_META[col].name} (${counts[col]}/9)</span>
        </button>
      `
      )
      .join('');

    paletteEl.querySelectorAll('[data-pick-col]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedPaintColor = (btn as HTMLElement).dataset.pickCol as CubeColor;
        this.renderNetModalContents();
      });
    });
  }
}

new PrismCubeApp();
