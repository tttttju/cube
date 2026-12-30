import './style.css';
import {
  COLOR_META,
  CubeModel,
  DEFAULT_FACE_COLORS,
  MOVE_DEFS,
  invertMove,
} from './core/CubeModel.ts';
import type { CubeColor, FaceName, FaceletMap, MoveToken } from './core/CubeModel.ts';
import { getNextPedagogicalHint, solveWithPedagogy } from './core/HumanStepSolver.ts';
import type { PedagogicalHint, TeachingGoal } from './core/HumanStepSolver.ts';
import { evaluateStages, getFocusPieceIds } from './core/StageEvaluator.ts';
import { CubeRig } from './render/CubeRig.ts';
import type { FocusVisualLevel } from './render/CubeRig.ts';
import { HoloOverlays } from './render/HoloOverlays.ts';
import { SceneManager } from './render/SceneManager.ts';
import { GestureController } from './interaction/GestureController.ts';
import { KeyboardController } from './interaction/KeyboardController.ts';
import { SynthAudio } from './interaction/SynthAudio.ts';
import { BluetoothCubeAdapter } from './companion/BluetoothCubeAdapter.ts';
import type { BluetoothStatus } from './companion/BluetoothCubeAdapter.ts';
import { PHASE1_LESSONS } from './pedagogy/CampaignCurriculum.ts';
import type { LessonStep } from './pedagogy/CampaignCurriculum.ts';
import { DOJO_DRILLS, REAL_CUBE_RESCUE_PRESETS } from './pedagogy/RhythmDojo.ts';

type AppMode = 'academy' | 'dojo' | 'companion';
type CompanionTab = 'presets' | 'net54' | 'bluetooth';

class PrismCubeApp {
  private cube = new CubeModel();
  private sceneMgr: SceneManager;
  private rig: CubeRig;
  private holo: HoloOverlays;
  private audio = new SynthAudio();
  private keyboard: KeyboardController;
  private btAdapter: BluetoothCubeAdapter;

  // App state
  private appMode: AppMode = 'academy';
  private focusOverride: FocusVisualLevel | null = null;

  // Academy Campaign State
  private currentLessonIdx = 0;
  private completedLessonIds = new Set<string>();
  private anatomySubIdx = 0;
  private anatomyLastFeedback = '';
  private fixedSeqCursor = 0;
  private activeSolverHint: PedagogicalHint | null = null;
  private solverSubCursor = 0;
  private blindPeekActive = false;
  private deviationUndoStack: MoveToken[] = [];
  private shieldWasIntact = true;

  // Rhythm Dojo State
  private currentDrillIdx = 0;
  private dojoCursor = 0;
  private dojoCombo = 0;
  private dojoMaxCombo = 0;
  private dojoMistakes = 0;
  private dojoStartTime = 0;
  private dojoLastTps = 0;
  private dojoFinishedGrade = '';

  // Companion Rescue & Bluetooth State
  private companionTab: CompanionTab = 'presets';
  private companionGoal: TeachingGoal = 'full_solve';
  private activeRescueTitle = '真魔方分步跟拧导航';
  private btStatus: BluetoothStatus = {
    supported: typeof navigator !== 'undefined' && 'bluetooth' in navigator,
    connected: false,
    message: '未连接蓝牙智能魔方（点击下方按钮可扫描 Giiker / 小米 / GAN / 魔域智能魔方）',
  };
  private btRecentMoves: MoveToken[] = [];

  // 54-Sticker Paint State
  private netDraft: FaceletMap = new CubeModel().toFacelets();
  private selectedPaintColor: CubeColor = 'W';

  // Hover preview state
  private hoverPreviewToken: MoveToken | null = null;

  constructor() {
    const viewport = document.getElementById('viewport')!;
    this.sceneMgr = new SceneManager(viewport);
    this.rig = new CubeRig();
    this.holo = new HoloOverlays();

    this.sceneMgr.scene.add(this.rig.root);
    this.sceneMgr.scene.add(this.holo.root);

    new GestureController(viewport, this.sceneMgr, this.rig, {
      onMove: (tok) => this.handleUserMove(tok),
      onCubieClick: (cubieId) => this.handleCubieClick(cubieId),
    });

    this.keyboard = new KeyboardController((tok) => this.handleUserMove(tok));
    this.btAdapter = new BluetoothCubeAdapter(
      (tok) => {
        this.btRecentMoves = [tok, ...this.btRecentMoves].slice(0, 10);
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

    this.bindGlobalUI();
    this.loadLesson(0);

    let prevNow = performance.now();
    const tick = (now: number) => {
      requestAnimationFrame(tick);
      const dt = Math.min(0.06, (now - prevNow) / 1000);
      prevNow = now;
      const elapsed = now / 1000;

      this.rig.update(dt, elapsed);
      this.holo.update(dt, elapsed);
      this.sceneMgr.render(dt, elapsed);
    };
    requestAnimationFrame(tick);
  }

  // ==========================================================================
  // UI Event Bindings
  // ==========================================================================

  private bindGlobalUI(): void {
    // Mode Navigation
    document.getElementById('modeNav')!.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('[data-app-mode]') as HTMLElement | null;
      if (!btn) return;
      const mode = btn.dataset.appMode as AppMode;
      this.switchAppMode(mode);
    });

    // Top Tools
    const btnFocus = document.getElementById('btnFocusCycle')!;
    btnFocus.addEventListener('click', () => {
      const order: Array<FocusVisualLevel | null> = [null, 'spotlight', 'subtle', 'full'];
      const curIdx = order.indexOf(this.focusOverride);
      this.focusOverride = order[(curIdx + 1) % order.length];
      const labels: Record<string, string> = {
        auto: '🔦 聚光：随关卡自动',
        spotlight: '🔦 聚光：强降噪',
        subtle: '✨ 聚光：微光描边',
        full: '🌟 聚光：100%全彩',
      };
      btnFocus.textContent = labels[this.focusOverride ?? 'auto'];
      this.refreshVisualGuides();
    });

    const btnMirror = document.getElementById('btnMirrorToggle')!;
    btnMirror.addEventListener('click', () => {
      const next = !this.holo.areMirrorsVisible();
      this.holo.setMirrorsVisible(next);
      btnMirror.classList.toggle('active', next);
    });

    const btnKeyMode = document.getElementById('btnKeyMode')!;
    btnKeyMode.addEventListener('click', () => {
      this.keyboard.mode = this.keyboard.mode === 'intuitive' ? 'speedcube' : 'intuitive';
      btnKeyMode.textContent =
        this.keyboard.mode === 'intuitive'
          ? '⌨️ 键位：直觉(R/U/F)'
          : '⌨️ 键位：竞速(I/K/J/F)';
    });

    const btnAudio = document.getElementById('btnAudioToggle')!;
    btnAudio.addEventListener('click', () => {
      this.audio.enabled = !this.audio.enabled;
      btnAudio.classList.toggle('active', this.audio.enabled);
      btnAudio.textContent = this.audio.enabled ? '🔊 磁吸和弦' : '🔇 静音';
    });

    document.getElementById('btnResetCamera')!.addEventListener('click', () => {
      this.sceneMgr.resetView();
    });

    // Deviation Quick Undo
    document.getElementById('btnQuickUndo')!.addEventListener('click', () => {
      if (this.deviationUndoStack.length > 0) {
        const undoMove = this.deviationUndoStack[this.deviationUndoStack.length - 1];
        this.handleUserMove(undoMove);
      }
    });

    // Dock Auto-Demo & Peek Hint
    document.getElementById('btnAutoStep')!.addEventListener('click', () => {
      this.autoDemonstrateNextMove();
    });

    document.getElementById('btnPeekHint')!.addEventListener('click', () => {
      this.blindPeekActive = true;
      this.recomputeSolverHint();
      this.refreshVisualGuides();
      this.renderLeftPanel();
    });

    // Bottom Tactile Move Pad (Click + Hover 3D Holo Ribbon Preview!)
    document.querySelectorAll('[data-trigger-move]').forEach((el) => {
      const btn = el as HTMLButtonElement;
      const tok = btn.dataset.triggerMove as MoveToken;
      btn.addEventListener('click', () => this.handleUserMove(tok));
      btn.addEventListener('pointerenter', () => {
        this.hoverPreviewToken = tok;
        this.refreshHoloArrowOnly();
      });
      btn.addEventListener('pointerleave', () => {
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
        const nextIdx = Math.min(PHASE1_LESSONS.length - 1, this.currentLessonIdx + 1);
        this.loadLesson(nextIdx);
      }
    });

    // 54-Sticker Net Modal bindings
    document.getElementById('btnCloseNetModal')!.addEventListener('click', () => {
      document.getElementById('netModal')!.classList.add('hidden');
    });
    document.getElementById('btnNetFromCurrent')!.addEventListener('click', () => {
      this.netDraft = this.cube.toFacelets();
      this.renderNetModalContents();
    });
    document.getElementById('btnNetResetSolved')!.addEventListener('click', () => {
      const clean = new CubeModel();
      this.netDraft = clean.toFacelets();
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

      this.cube = res.cube;
      this.rig.rebuildFromModel(this.cube);
      this.deviationUndoStack = [];
      this.companionGoal = 'full_solve';
      this.activeRescueTitle = '真魔方 1:1 克隆 · 全程手把手复原导航';
      this.recomputeSolverHint();
      this.refreshVisualGuides();
      this.renderLeftPanel();
    });
  }

  private switchAppMode(mode: AppMode): void {
    this.appMode = mode;
    document.querySelectorAll('#modeNav .nav-tab').forEach((b) => {
      b.classList.toggle('active', (b as HTMLElement).dataset.appMode === mode);
    });
    document.getElementById('victoryToast')!.classList.add('hidden');
    this.deviationUndoStack = [];

    if (mode === 'academy') {
      this.loadLesson(this.currentLessonIdx);
    } else if (mode === 'dojo') {
      this.startDojoDrill(this.currentDrillIdx);
    } else {
      // Companion rescue default
      this.loadRescuePreset(0);
    }
  }

  // ==========================================================================
  // Academy Lesson Lifecycle
  // ==========================================================================

  private get currentLesson(): LessonStep {
    return PHASE1_LESSONS[this.currentLessonIdx];
  }

  private loadLesson(index: number): void {
    this.currentLessonIdx = index;
    const lesson = this.currentLesson;

    this.anatomySubIdx = 0;
    this.anatomyLastFeedback = '';
    this.fixedSeqCursor = 0;
    this.solverSubCursor = 0;
    this.blindPeekActive = false;
    this.deviationUndoStack = [];
    document.getElementById('victoryToast')!.classList.add('hidden');

    lesson.setupCube(this.cube);
    this.rig.rebuildFromModel(this.cube);
    this.rig.setExplodeAmount(lesson.initialExplode ?? 0);
    this.shieldWasIntact = evaluateStages(this.cube).isWhiteCrossSolved;

    this.recomputeSolverHint();
    this.refreshVisualGuides();
    this.updateDockRhythmBar();
    this.renderLeftPanel();
  }

  private recomputeSolverHint(): void {
    this.activeSolverHint = null;
    this.solverSubCursor = 0;

    if (this.appMode === 'academy') {
      const lesson = this.currentLesson;
      if (lesson.kind === 'solver_guided' || (lesson.kind === 'blind_boss' && this.blindPeekActive)) {
        this.activeSolverHint = getNextPedagogicalHint(this.cube, lesson.solverGoal ?? 'first_layer');
      }
    } else if (this.appMode === 'companion') {
      this.activeSolverHint = getNextPedagogicalHint(this.cube, this.companionGoal);
    }
  }

  // ==========================================================================
  // Rhythm Dojo Lifecycle
  // ==========================================================================

  private startDojoDrill(drillIdx: number): void {
    this.currentDrillIdx = drillIdx;
    this.dojoCursor = 0;
    this.dojoCombo = 0;
    this.dojoMaxCombo = 0;
    this.dojoMistakes = 0;
    this.dojoStartTime = 0;
    this.dojoLastTps = 0;
    this.dojoFinishedGrade = '';
    this.deviationUndoStack = [];

    this.cube.reset();
    this.rig.rebuildFromModel(this.cube);
    this.rig.setExplodeAmount(0);
    this.shieldWasIntact = true;

    this.refreshVisualGuides();
    this.updateDockRhythmBar();
    this.renderLeftPanel();
  }

  // ==========================================================================
  // Companion Rescue Lifecycle
  // ==========================================================================

  private loadRescuePreset(presetIdx: number): void {
    const preset = REAL_CUBE_RESCUE_PRESETS[presetIdx];
    this.cube.reset();
    this.cube.applyFormula(preset.setupFormula);
    this.rig.rebuildFromModel(this.cube);
    this.rig.setExplodeAmount(0);

    this.deviationUndoStack = [];
    this.companionGoal = preset.goal;
    this.activeRescueTitle = preset.title;
    this.recomputeSolverHint();
    this.refreshVisualGuides();
    this.updateDockRhythmBar();
    this.renderLeftPanel();
  }

  // ==========================================================================
  // Move Execution, Bullet-Time Deviation Guard & Completion Check
  // ==========================================================================

  private getExpectedNextMove(): MoveToken | null {
    if (this.deviationUndoStack.length > 0) {
      return this.deviationUndoStack[this.deviationUndoStack.length - 1];
    }

    if (this.appMode === 'academy') {
      const lesson = this.currentLesson;
      if (lesson.kind === 'fixed_sequence' && lesson.fixedMoves) {
        return lesson.fixedMoves[this.fixedSeqCursor] ?? null;
      }
      if (lesson.kind === 'solver_guided' && this.activeSolverHint) {
        return this.activeSolverHint.moves[this.solverSubCursor] ?? null;
      }
      if (lesson.kind === 'blind_boss' && this.blindPeekActive && this.activeSolverHint) {
        return this.activeSolverHint.moves[this.solverSubCursor] ?? null;
      }
      return null;
    }

    if (this.appMode === 'dojo') {
      const drill = DOJO_DRILLS[this.currentDrillIdx];
      const totalBeats = drill.cycleMoves.length * drill.totalCycles;
      if (this.dojoCursor >= totalBeats) return null;
      return drill.cycleMoves[this.dojoCursor % drill.cycleMoves.length];
    }

    if (this.appMode === 'companion' && this.activeSolverHint) {
      return this.activeSolverHint.moves[this.solverSubCursor] ?? null;
    }

    return null;
  }

  private handleUserMove(token: MoveToken): void {
    // Determine beat index for harmonic synth chord (0..3 for 上勾下回!)
    let beatIndex = -1;
    const triggerBeatLookup: Partial<Record<MoveToken, number>> = {
      R: 0,
      U: 1,
      "R'": 2,
      "U'": 3,
      "L'": 0,
      L: 2,
    };
    if (token in triggerBeatLookup) {
      beatIndex = triggerBeatLookup[token]!;
    }

    const expected = this.getExpectedNextMove();

    // Apply move to logical CubeModel immediately (State !== Mesh golden rule)
    this.cube.applyMove(token);

    // Check deviation / progress BEFORE rendering UI
    let isDeviation = false;

    if (this.deviationUndoStack.length > 0) {
      const wantUndo = this.deviationUndoStack[this.deviationUndoStack.length - 1];
      if (token === wantUndo) {
        this.deviationUndoStack.pop();
      } else {
        // User deviated deeper; push inverse onto undo stack (cap at 4; beyond that recalculate dynamically!)
        this.deviationUndoStack.push(invertMove(token));
        isDeviation = true;
        if (this.deviationUndoStack.length > 3 && this.appMode !== 'dojo') {
          // Smart Self-Healing: recalculate human pedagogy route directly from new cube state!
          this.deviationUndoStack = [];
          this.recomputeSolverHint();
        }
      }
    } else if (expected) {
      if (token === expected) {
        this.advanceGuidedProgress();
      } else if (this.appMode === 'academy' && this.currentLesson.kind === 'blind_boss') {
        // In blind boss, player is free to solve their own way! Clear temporary peek
        this.blindPeekActive = false;
        this.activeSolverHint = null;
      } else if (this.appMode === 'companion') {
        // In real-cube companion, if user turned a different move, either offer 1-step undo OR recalculate!
        this.deviationUndoStack.push(invertMove(token));
        isDeviation = true;
      } else {
        // Guided lesson or Rhythm Dojo mistake -> push Bullet-Time Amber Undo!
        this.deviationUndoStack.push(invertMove(token));
        isDeviation = true;
        if (this.appMode === 'dojo') {
          this.dojoCombo = 0;
          this.dojoMistakes++;
        }
      }
    } else if (this.appMode === 'academy' && this.currentLesson.kind === 'blind_boss') {
      // Free blind solve move
    }

    // Enqueue 3D spring animation
    this.rig.enqueueMove(token, {
      onSnap: () => {
        if (isDeviation) {
          this.audio.playDeviationCue();
        } else {
          this.audio.playMoveSnap(beatIndex);
        }
      },
    });

    // Check Safe-Zone Shield lock chime
    const crossNowIntact = evaluateStages(this.cube).isWhiteCrossSolved;
    if (!this.shieldWasIntact && crossNowIntact && this.isShieldActive()) {
      this.audio.playShieldLock();
    }
    this.shieldWasIntact = crossNowIntact;

    // Check mission / rescue completion
    this.checkCompletionAfterMove();
    this.refreshVisualGuides();
    this.updateDockRhythmBar();
    this.renderLeftPanel();
  }

  private advanceGuidedProgress(): void {
    if (this.appMode === 'academy') {
      const lesson = this.currentLesson;
      if (lesson.kind === 'fixed_sequence' && lesson.fixedMoves) {
        this.fixedSeqCursor++;
      } else if (
        (lesson.kind === 'solver_guided' || lesson.kind === 'blind_boss') &&
        this.activeSolverHint
      ) {
        this.solverSubCursor++;
        if (this.solverSubCursor >= this.activeSolverHint.moves.length) {
          this.blindPeekActive = false;
          this.recomputeSolverHint();
        }
      }
      return;
    }

    if (this.appMode === 'dojo') {
      const drill = DOJO_DRILLS[this.currentDrillIdx];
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
        this.rig.triggerVictoryPulse();
        this.audio.playVictoryFanfare();
      }
      return;
    }

    if (this.appMode === 'companion' && this.activeSolverHint) {
      this.solverSubCursor++;
      if (this.solverSubCursor >= this.activeSolverHint.moves.length) {
        this.recomputeSolverHint();
      }
    }
  }

  private checkCompletionAfterMove(): void {
    if (this.appMode === 'academy') {
      const lesson = this.currentLesson;
      let cleared = false;

      if (lesson.kind === 'fixed_sequence' && lesson.fixedMoves) {
        cleared = this.fixedSeqCursor >= lesson.fixedMoves.length && this.deviationUndoStack.length === 0;
      } else if (lesson.isSolvedCheck) {
        cleared = lesson.isSolvedCheck(this.cube);
      }

      if (cleared) {
        this.markLessonCleared(lesson);
      }
    } else if (this.appMode === 'companion') {
      const done = getNextPedagogicalHint(this.cube, this.companionGoal) === null;
      if (done) {
        this.activeSolverHint = null;
        this.deviationUndoStack = [];
        this.rig.triggerVictoryPulse();
        this.audio.playVictoryFanfare();
      }
    }
  }

  private handleCubieClick(cubieId: string): void {
    if (this.appMode !== 'academy') return;
    const lesson = this.currentLesson;
    if (lesson.kind !== 'anatomy_click' || !lesson.clickTargets) return;

    const targetSpec = lesson.clickTargets[this.anatomySubIdx];
    if (!targetSpec) return;

    if (targetSpec.match(cubieId, this.cube)) {
      this.audio.playMoveSnap(this.anatomySubIdx);
      this.anatomySubIdx++;
      this.anatomyLastFeedback = '✅ 识别精准！';

      if (this.anatomySubIdx >= lesson.clickTargets.length) {
        this.markLessonCleared(lesson);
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

  private markLessonCleared(lesson: LessonStep): void {
    const firstTime = !this.completedLessonIds.has(lesson.id);
    this.completedLessonIds.add(lesson.id);
    this.deviationUndoStack = [];
    this.rig.triggerVictoryPulse();
    if (firstTime) {
      this.audio.playVictoryFanfare();
    }

    const toast = document.getElementById('victoryToast')!;
    const titleEl = document.getElementById('victoryTitle')!;
    const descEl = document.getElementById('victoryDesc')!;
    const nextBtn = document.getElementById('btnToastNext')!;

    titleEl.textContent = `🎉 已通关：${lesson.title}`;
    const isLast = this.currentLessonIdx >= PHASE1_LESSONS.length - 1;
    descEl.textContent = isLast
      ? '恭喜完成 Phase 1 全部主线考核！可前往律动道场刷连击或用真魔方联动挑战六面全还原！'
      : '空间直觉与肌肉记忆已同步，准备好迎接下一阶段了吗？';
    nextBtn.style.display = isLast ? 'none' : 'inline-block';
    toast.classList.remove('hidden');
  }

  public autoDemonstrateNextMove(): void {
    const next = this.getExpectedNextMove();
    if (next) {
      this.handleUserMove(next);
      return;
    }
    // If in blind boss without peek, turn on peek & execute 1 step
    if (this.appMode === 'academy' && this.currentLesson.kind === 'blind_boss') {
      this.blindPeekActive = true;
      this.recomputeSolverHint();
      const peekMove = this.getExpectedNextMove();
      if (peekMove) {
        this.handleUserMove(peekMove);
      }
    }
  }

  // ==========================================================================
  // 3D Holographic Visual Synchronization
  // ==========================================================================

  private isShieldActive(): boolean {
    if (this.appMode === 'academy') return this.currentLesson.enableShield;
    if (this.appMode === 'dojo') return true;
    return evaluateStages(this.cube).isWhiteCrossSolved;
  }

  private refreshHoloArrowOnly(): void {
    if (this.hoverPreviewToken) {
      this.holo.showMoveGuide(this.hoverPreviewToken, false);
      return;
    }
    const isUndo = this.deviationUndoStack.length > 0;
    const nextMove = this.getExpectedNextMove();
    this.holo.showMoveGuide(nextMove, isUndo);
  }

  private refreshVisualGuides(): void {
    this.holo.syncWithCube(this.cube);
    this.refreshHoloArrowOnly();

    // Front Anchor Pill
    const frontCol = this.cube.getCenterColor('F');
    const topCol = this.cube.getCenterColor('U');
    const dot = document.getElementById('frontAnchorDot')!;
    dot.style.background = COLOR_META[frontCol].css;
    dot.style.color = COLOR_META[frontCol].css;
    document.getElementById('frontAnchorText')!.textContent =
      `正面锚点：${COLOR_META[frontCol].name}心朝前 · ${COLOR_META[topCol].name}心朝上`;

    // Safe-Zone Shield
    const shieldOn = this.isShieldActive();
    const stages = evaluateStages(this.cube);
    this.holo.setSafeZoneShield(shieldOn, stages.isWhiteCrossSolved);

    const shieldBanner = document.getElementById('shieldBanner')!;
    if (shieldOn) {
      shieldBanner.classList.remove('hidden');
      shieldBanner.classList.toggle('borrowed', !stages.isWhiteCrossSolved);
      shieldBanner.textContent = stages.isWhiteCrossSolved
        ? '🛡️ 底层白十字保护盾：完好锁定'
        : '⚡ 保护区临时借道中 · 打完第 4 拍自动闭合复原';
    } else {
      shieldBanner.classList.add('hidden');
    }

    // Bullet-Time Deviation Alert Banner
    const devAlert = document.getElementById('deviationAlert')!;
    if (this.deviationUndoStack.length > 0) {
      const undoTok = this.deviationUndoStack[this.deviationUndoStack.length - 1];
      document.getElementById('deviationText')!.textContent =
        `⚠️ 动作偏离！请沿琥珀色光环做【${MOVE_DEFS[undoTok].cnLabel}】退回正轨`;
      devAlert.classList.remove('hidden');
    } else {
      devAlert.classList.add('hidden');
    }

    // X-Ray Focus Dimming
    let level: FocusVisualLevel = 'full';
    let focusSet = getFocusPieceIds(this.cube, 'full');
    let highlightTargets: string[] = [];

    if (this.appMode === 'academy') {
      const lesson = this.currentLesson;
      level = this.focusOverride ?? lesson.focusLevel;
      highlightTargets = this.activeSolverHint?.targetPieceIds ?? [];
      focusSet = getFocusPieceIds(this.cube, lesson.focusStage, highlightTargets);
    } else if (this.appMode === 'companion') {
      level = this.focusOverride ?? 'subtle';
      highlightTargets = this.activeSolverHint?.targetPieceIds ?? [];
      focusSet = getFocusPieceIds(this.cube, 'full', highlightTargets);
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
      this.appMode === 'academy' && this.currentLesson.kind === 'blind_boss'
        ? 'inline-block'
        : 'none';

    let labels = ['1. 上 (R)', '2. 勾 (U)', "3. 下 (R')", "4. 回 (U')"];
    let activeIdx = -1;

    if (this.appMode === 'dojo') {
      const drill = DOJO_DRILLS[this.currentDrillIdx];
      titleEl.textContent = `🎵 律动节拍器 · ${drill.name}`;
      labels = drill.beatLabels;
      const total = drill.cycleMoves.length * drill.totalCycles;
      if (this.dojoCursor < total) {
        activeIdx = this.dojoCursor % drill.cycleMoves.length;
      }
    } else if (
      this.appMode === 'academy' &&
      this.currentLesson.kind === 'fixed_sequence' &&
      this.currentLesson.fixedMoves
    ) {
      const isLeft = this.currentLesson.id.includes('left');
      titleEl.textContent = isLeft
        ? '核心四拍触发器 · 左手镜像「上·勾·下·回」'
        : '核心四拍触发器 · 右手「上·勾·下·回」';
      labels = isLeft
        ? ["1. 左上 (L')", "2. 右勾 (U')", '3. 左下 (L)', '4. 左回 (U)']
        : ['1. 上 (R)', '2. 勾 (U)', "3. 下 (R')", "4. 回 (U')"];
      if (this.fixedSeqCursor < this.currentLesson.fixedMoves.length) {
        activeIdx = this.fixedSeqCursor % 4;
      }
    } else if (this.activeSolverHint) {
      titleEl.textContent = `当前引导连招（${this.solverSubCursor + 1}/${this.activeSolverHint.moves.length}）`;
      labels = this.activeSolverHint.moves.map((m, i) => `${i + 1}. ${MOVE_DEFS[m].cnLabel}`);
      activeIdx = this.solverSubCursor;
    } else {
      titleEl.textContent = '自由操控态 · 直接在魔方色块上按住滑动，或使用键盘/下方按钮';
    }

    pillsEl.innerHTML = labels
      .map(
        (lbl, idx) =>
          `<span class="beat-pill ${idx === activeIdx ? 'active' : ''}">${lbl}</span>`
      )
      .join('');
  }

  // ==========================================================================
  // Left Panel Dynamic Rendering (Academy / Dojo / Real-Cube Companion)
  // ==========================================================================

  private renderLeftPanel(): void {
    const panel = document.getElementById('leftPanel')!;
    if (this.appMode === 'academy') {
      panel.innerHTML = this.buildAcademyPanelHTML();
      this.bindAcademyPanelEvents(panel);
    } else if (this.appMode === 'dojo') {
      panel.innerHTML = this.buildDojoPanelHTML();
      this.bindDojoPanelEvents(panel);
    } else {
      panel.innerHTML = this.buildCompanionPanelHTML();
      this.bindCompanionPanelEvents(panel);
    }
  }

  private buildAcademyPanelHTML(): string {
    const lesson = this.currentLesson;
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

    const stageLessons = PHASE1_LESSONS.map((l, idx) => ({ l, idx })).filter(
      (item) => item.l.stageIndex === lesson.stageIndex
    );

    const subStepsHTML = stageLessons
      .map(
        ({ l, idx }) =>
          `<button class="substep-btn ${idx === this.currentLessonIdx ? 'active' : ''} ${
            this.completedLessonIds.has(l.id) ? 'done' : ''
          }" data-jump-lesson="${idx}">
            ${this.completedLessonIds.has(l.id) ? '✓ ' : ''}${l.stepLabel}
          </button>`
      )
      .join('');

    // Specific interactive status card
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
    } else if (this.activeSolverHint) {
      dynamicCardHTML = `
        <div class="live-hint-card">
          <div class="live-hint-header">
            <span>🧭 全息空间引导 · ${this.activeSolverHint.stageTag}</span>
          </div>
          <div class="live-hint-title">${this.activeSolverHint.title}</div>
          <div class="live-hint-detail">${this.activeSolverHint.detail}</div>
          <div class="live-moves-strip">
            ${this.activeSolverHint.moves
              .map(
                (m, i) =>
                  `<span class="move-chip ${i < this.solverSubCursor ? 'done' : i === this.solverSubCursor ? 'active' : ''}">${MOVE_DEFS[m].cnLabel}</span>`
              )
              .join('')}
          </div>
        </div>
      `;
    } else if (lesson.kind === 'blind_boss') {
      const rep = evaluateStages(this.cube);
      dynamicCardHTML = `
        <div class="live-hint-card">
          <div class="live-hint-header">
            <span>⚔️ 纯净无提示实战进度</span>
          </div>
          <div class="live-hint-title">
            底十字：${rep.whiteCrossCount}/4 · 第一层白角：${rep.firstLayerCornerCount}/4
          </div>
          <div class="live-hint-detail">
            独立思考并动手拨层！如果中途忘记怎么救某颗块，点击下方【💡 瞄一眼提示】即可临时召唤一步全息光轨。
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
          this.currentLessonIdx < PHASE1_LESSONS.length - 1
            ? `<button class="primary-action-btn" id="btnNextLesson">下一课 ▶</button>`
            : `<button class="primary-action-btn" id="btnJumpFullRescue">🚀 继续挑战二三层全还原</button>`
        }
      </div>
    `;
  }

  private bindAcademyPanelEvents(panel: HTMLElement): void {
    panel.querySelectorAll('[data-jump-stage]').forEach((el) => {
      el.addEventListener('click', () => {
        const sIdx = Number((el as HTMLElement).dataset.jumpStage);
        const firstIdx = PHASE1_LESSONS.findIndex((l) => l.stageIndex === sIdx);
        if (firstIdx >= 0) this.loadLesson(firstIdx);
      });
    });

    panel.querySelectorAll('[data-jump-lesson]').forEach((el) => {
      el.addEventListener('click', () => {
        const idx = Number((el as HTMLElement).dataset.jumpLesson);
        this.loadLesson(idx);
      });
    });

    const slider = panel.querySelector('#explodeSlider') as HTMLInputElement | null;
    if (slider) {
      slider.addEventListener('input', () => {
        this.rig.setExplodeAmount(Number(slider.value) / 100);
      });
    }

    panel.querySelector('#btnResetLesson')?.addEventListener('click', () => {
      this.loadLesson(this.currentLessonIdx);
    });

    panel.querySelector('#btnNextLesson')?.addEventListener('click', () => {
      this.loadLesson(Math.min(PHASE1_LESSONS.length - 1, this.currentLessonIdx + 1));
    });

    panel.querySelector('#btnJumpFullRescue')?.addEventListener('click', () => {
      // Seamlessly carry current cube into Companion Full-Solve Guided Mode!
      this.appMode = 'companion';
      this.companionTab = 'presets';
      this.companionGoal = 'full_solve';
      this.activeRescueTitle = '进阶实战：从第一层一路拼至六面彻底还原';
      document.querySelectorAll('#modeNav .nav-tab').forEach((b) => {
        b.classList.toggle('active', (b as HTMLElement).dataset.appMode === 'companion');
      });
      this.recomputeSolverHint();
      this.refreshVisualGuides();
      this.updateDockRhythmBar();
      this.renderLeftPanel();
    });
  }

  private buildDojoPanelHTML(): string {
    const drill = DOJO_DRILLS[this.currentDrillIdx];
    const totalBeats = drill.cycleMoves.length * drill.totalCycles;
    const acc =
      this.dojoCursor + this.dojoMistakes === 0
        ? 100
        : Math.round((this.dojoCursor / (this.dojoCursor + this.dojoMistakes)) * 100);

    return `
      <div class="mission-box">
        <span class="mission-badge" style="width:fit-content;">🎵 肌肉记忆打桩机 · Trigger Dojo</span>
        <h3 class="mission-title">把「上·勾·下·回」练成不经大脑的条件反射</h3>
        <p class="mission-desc">支持鼠标滑屏、下方按钮连点、键盘（R/U 或竞速键 I/J/K/F）以及蓝牙智能魔方体感竞速！</p>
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
              <div class="live-hint-detail">手速 ${this.dojoLastTps} TPS · 魔方已随群论周期完美复原！</div>
            </div>`
          : ''
      }

      <div>
        ${DOJO_DRILLS.map(
          (d, idx) => `
          <div class="drill-card ${idx === this.currentDrillIdx ? 'active' : ''}" data-drill-idx="${idx}">
            <h4>${d.name}</h4>
            <p>${d.subtitle}</p>
          </div>
        `
        ).join('')}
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
      this.startDojoDrill(this.currentDrillIdx);
    });
  }

  private buildCompanionPanelHTML(): string {
    const tabBtns = `
      <div class="companion-subtabs">
        <button class="stage-pill-btn ${this.companionTab === 'presets' ? 'active' : ''}" data-comp-tab="presets">⚡ 卡壳快选</button>
        <button class="stage-pill-btn ${this.companionTab === 'net54' ? 'active' : ''}" data-comp-tab="net54">🎨 54格克隆</button>
        <button class="stage-pill-btn ${this.companionTab === 'bluetooth' ? 'active' : ''}" data-comp-tab="bluetooth">📡 蓝牙体感</button>
      </div>
    `;

    // Active Live Rescue Guide Box
    const remainingCheck = solveWithPedagogy(this.cube, this.companionGoal, 120);
    const guideCard = this.activeSolverHint
      ? `
        <div class="live-hint-card">
          <div class="live-hint-header">
            <span>🧭 ${this.activeSolverHint.stageTag}</span>
            <span>预计还需 ${remainingCheck.hints.length} 组动作</span>
          </div>
          <div class="live-hint-title">${this.activeSolverHint.title}</div>
          <div class="live-hint-detail">${this.activeSolverHint.detail}</div>
          <div class="live-moves-strip">
            ${this.activeSolverHint.moves
              .map(
                (m, i) =>
                  `<span class="move-chip ${i < this.solverSubCursor ? 'done' : i === this.solverSubCursor ? 'active' : ''}">${MOVE_DEFS[m].cnLabel}</span>`
              )
              .join('')}
          </div>
        </div>
      `
      : `
        <div class="live-hint-card" style="border-color:#34d399;">
          <div class="live-hint-title">🎉 目标阶段已完美救回！</div>
          <div class="live-hint-detail">手里的真魔方已经脱困！你可以选择下方其他卡壳情景，或直接打乱测试全流程教学复原。</div>
        </div>
      `;

    if (this.companionTab === 'presets') {
      return `
        ${tabBtns}
        ${guideCard}
        <div style="font-size:12px;color:#94a3b8;font-weight:700;">点选你手里真魔方遇到的卡壳死胡同（3秒同步）：</div>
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
          <span class="mission-badge" style="width:fit-content;">真魔方 1:1 完整状态克隆</span>
          <h3 class="mission-title">${this.activeRescueTitle}</h3>
          <p class="mission-desc">
            手里有一颗完全拧乱的普通真魔方？打开 54 格十字展开涂色板（内置群论奇偶与扭转角物理校验防填错），一键克隆到 3D 魔方，用「上·勾·下·回」一步步带你复原！
          </p>
          <button class="primary-action-btn" id="btnOpenNetModal">🎨 打开 54 格真魔方涂色克隆台</button>
          <button class="secondary-action-btn" id="btnRandomScrambleRescue">🎲 随机生成一颗全乱魔方体验全程跟拧</button>
        </div>
        ${guideCard}
      `;
    }

    // Bluetooth Smart Cube Tab
    return `
      ${tabBtns}
      <div class="mission-box">
        <span class="mission-badge" style="width:fit-content;">WebBluetooth 硬件实时体感</span>
        <h3 class="mission-title">蓝牙智能魔方直连舱</h3>
        <p class="mission-desc">${this.btStatus.message}</p>
        <div class="mnemonic-callout">
          支持协议：Giiker 计客魔方 / 小米智能魔方（含实时 XOR 解密）及 GAN / 魔域 GATT 广播接入。连接后拧动现实魔方即刻触发 3D 全息护盾与和弦判定！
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

    panel.querySelector('#btnOpenNetModal')?.addEventListener('click', () => {
      this.netDraft = this.cube.toFacelets();
      this.renderNetModalContents();
      document.getElementById('netModal')!.classList.remove('hidden');
    });

    panel.querySelector('#btnRandomScrambleRescue')?.addEventListener('click', () => {
      this.cube.reset();
      this.cube.applyFormula(CubeModel.generateScramble(20));
      this.rig.rebuildFromModel(this.cube);
      this.deviationUndoStack = [];
      this.companionGoal = 'full_solve';
      this.activeRescueTitle = '全乱魔方 7 阶全程教学跟拧';
      this.recomputeSolverHint();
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

  // ==========================================================================
  // 54-Sticker Interactive Net Cloner Modal
  // ==========================================================================

  private renderNetModalContents(): void {
    const gridEl = document.getElementById('cubeNetGrid')!;
    const paletteEl = document.getElementById('paletteList')!;
    const box = document.getElementById('netValidationBox')!;

    // Lock center stickers to canonical WCA Yellow-Top, White-Bottom, Green-Front, Orange-Right, Red-Left, Blue-Back
    for (const face of ['U', 'D', 'F', 'B', 'R', 'L'] as FaceName[]) {
      this.netDraft[face][4] = DEFAULT_FACE_COLORS[face];
    }

    // Count colors
    const counts: Record<CubeColor, number> = { Y: 0, W: 0, G: 0, B: 0, O: 0, R: 0 };
    for (const face of ['U', 'D', 'F', 'B', 'R', 'L'] as FaceName[]) {
      for (const c of this.netDraft[face]) counts[c]++;
    }

    // Render 4x3 Cross Unfolded Net:
    // [ . ] [ U ] [ . ] [ . ]
    // [ L ] [ F ] [ R ] [ B ]
    // [ . ] [ D ] [ . ] [ . ]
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
        if (idx === 4) return; // Center locked!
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
