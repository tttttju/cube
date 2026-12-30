import { CubeModel, parseMoves } from '../core/CubeModel.ts';
import type { MoveToken } from '../core/CubeModel.ts';
import type { TeachingGoal } from '../core/HumanStepSolver.ts';
import { evaluateStages } from '../core/StageEvaluator.ts';
import type { FocusVisualLevel } from '../render/CubeRig.ts';

export type LessonKind =
  | 'anatomy_click'      // Stage 0: explode & click center / edge / corner / specific piece
  | 'solver_guided'      // Dynamic HumanStepSolver guided with holo arrow
  | 'fixed_sequence'     // Exact move sequence drill (e.g. R U R' U' rhythm & 6x cycle)
  | 'blind_boss';        // Pure blind test without arrow crutches (hint available on demand)

export interface LessonStep {
  id: string;
  stageIndex: number;
  stageName: string;
  stepLabel: string; // e.g. '看懂原理' | '全息跟拍' | '盲打Boss战'
  title: string;
  instruction: string;
  mnemonic: string;
  kind: LessonKind;
  focusLevel: FocusVisualLevel;
  focusStage: 'daisy' | 'cross' | 'first_layer' | 'second_layer' | 'full';
  enableShield: boolean;
  initialExplode?: number;
  /** Setup cube state for this lesson */
  setupCube: (cube: CubeModel) => void;
  /** For 'anatomy_click' lessons */
  clickTargets?: Array<{
    prompt: string;
    match: (pieceId: string, cube: CubeModel) => boolean;
  }>;
  /** For 'fixed_sequence' lessons */
  fixedMoves?: MoveToken[];
  /** For 'solver_guided' and 'blind_boss' lessons */
  solverGoal?: TeachingGoal;
  isSolvedCheck?: (cube: CubeModel) => boolean;
}

export const PHASE1_LESSONS: LessonStep[] = [
  // ==========================================================================
  // STAGE 0: 棱镜觉醒 · 魔方骨架真相
  // ==========================================================================
  {
    id: 's0_explode',
    stageIndex: 0,
    stageName: 'Stage 0 · 棱镜觉醒',
    stepLabel: '30秒互动微实验',
    title: '拆开魔方看真相：中心定锚与 20 块活动积木',
    instruction:
      '魔方绝不是“一面一面拼贴纸”！内部六轴磁核死死锁住了 6 颗中心块。请直接在 3D 魔方上依次点击找齐三类积木：',
    mnemonic: '黄金铁律：中心块永远不动（决定每面归属色）· 棱块只有 2 色 · 角块只有 3 色',
    kind: 'anatomy_click',
    focusLevel: 'full',
    focusStage: 'full',
    enableShield: false,
    initialExplode: 0.68,
    setupCube: (cube) => {
      cube.reset();
    },
    clickTargets: [
      {
        prompt: '第 1 步：请点击任意一颗【单色中心块】（每面正中央的定海神针）',
        match: (id) => id.startsWith('C_'),
      },
      {
        prompt: '第 2 步：请点击任意一颗【二色棱块】（位于两面交界中点，永远去不了角落）',
        match: (id) => id.startsWith('E_'),
      },
      {
        prompt: '第 3 步：请点击任意一颗【三色角块】（位于八个尖角，自带三种颜色）',
        match: (id) => id.startsWith('K_'),
      },
    ],
  },
  {
    id: 's0_find_home',
    stageIndex: 0,
    stageName: 'Stage 0 · 棱镜觉醒',
    stepLabel: '空间索敌验收',
    title: '乱中寻块：在打乱魔方上揪出【白绿橙角块】',
    instruction:
      '魔方已打乱！拖拽背景旋转观察（或看后视棱镜），直接点击找出唯一那颗同时拥有【白 · 绿 · 橙】三色的角块！',
    mnemonic: '还原魔方的本质：每次只盯住 1 颗目标积木，把它送到对应中心块夹成的“家”',
    kind: 'anatomy_click',
    focusLevel: 'full',
    focusStage: 'full',
    enableShield: false,
    initialExplode: 0,
    setupCube: (cube) => {
      cube.reset();
      cube.applyFormula("R U F' L' U2 R'");
    },
    clickTargets: [
      {
        prompt: '请旋转观察并在 3D 魔方上点击【白绿橙角块】！',
        match: (id) => id === 'K_GOW',
      },
    ],
  },

  // ==========================================================================
  // STAGE 1: 双星引航 · 小雏菊与白色十字
  // ==========================================================================
  {
    id: 's1_daisy',
    stageIndex: 1,
    stageName: 'Stage 1 · 双星引航',
    stepLabel: 'X-Ray 全息跟拍',
    title: '第一步：在黄心顶面拼齐 4 瓣「小雏菊」',
    instruction:
      '已开启 X-Ray 聚光灯屏蔽全部 8 个干扰角块！跟随 3D 流光箭头（在色块上按住滑动，或点击下方招式键），把 4 颗白棱收集到黄色中心周围。',
    mnemonic: '防撞秘诀：翻白棱上楼前，如果目标位已有白花瓣，先转一下顶层(U)腾出空位！',
    kind: 'solver_guided',
    focusLevel: 'spotlight',
    focusStage: 'daisy',
    enableShield: false,
    setupCube: (cube) => {
      cube.reset();
      cube.applyFormula("F R' D' L F2 U' R");
    },
    solverGoal: 'daisy',
    isSolvedCheck: (cube) => cube.getCenterColor('U') === 'Y' && evaluateStages(cube).isDaisyReady,
  },
  {
    id: 's1_cross_drop',
    stageIndex: 1,
    stageName: 'Stage 1 · 双星引航',
    stepLabel: 'X-Ray 全息跟拍',
    title: '第二步：侧面认亲对齐中心 → 180° 翻落白十字',
    instruction:
      '小雏菊就绪！看每朵白花瓣侧面的另一种颜色，转顶层让它对准同色中心块，再转半圈（180°）翻落到底面！',
    mnemonic: '口诀：侧面认亲对中心 → 半圈翻落白底仓（杜绝侧面没对齐的“假十字”）',
    kind: 'solver_guided',
    focusLevel: 'spotlight',
    focusStage: 'cross',
    enableShield: false,
    setupCube: (cube) => {
      cube.reset();
      // Construct a clean 4-petal Daisy with scrambled U alignment!
      cube.applyFormula("F2 R2 B2 L2 U");
    },
    solverGoal: 'white_cross',
    isSolvedCheck: (cube) => cube.getCenterColor('D') === 'W' && evaluateStages(cube).isWhiteCrossSolved,
  },
  {
    id: 's1_boss',
    stageIndex: 1,
    stageName: 'Stage 1 · 双星引航',
    stepLabel: '⚔️ 去拐杖盲打 Boss 战',
    title: '无箭头实战考核：独立完成对齐侧心的白色十字',
    instruction:
      '已撤去自动流光箭头！面对随机打乱的魔方，请用「先拼顶面小雏菊 → 再认亲翻落白底」独立完成白色十字（卡壳可点提示）。',
    mnemonic: '验收标准：底面拼出白色十字，且前/右/后/左四颗白棱侧面与四个中心块颜色一一对应！',
    kind: 'blind_boss',
    focusLevel: 'subtle',
    focusStage: 'cross',
    enableShield: false,
    setupCube: (cube) => {
      cube.reset();
      cube.applyFormula(CubeModel.generateScramble(14));
    },
    solverGoal: 'white_cross',
    isSolvedCheck: (cube) => cube.getCenterColor('D') === 'W' && evaluateStages(cube).isWhiteCrossSolved,
  },

  // ==========================================================================
  // STAGE 2: 核心律动 · 四拍连招觉醒
  // ==========================================================================
  {
    id: 's2_right_trigger',
    stageIndex: 2,
    stageName: 'Stage 2 · 核心律动',
    stepLabel: '四拍和弦特训',
    title: '觉醒唯一核心神技：右手「上 · 勾 · 下 · 回」',
    instruction:
      '80% 的魔方还原步骤都靠这一套四拍动作！跟随流光箭头与 C-E-G-C 递进和弦，连续打出 2 套右手「上(R) · 勾(U) · 下(R\') · 回(U\')」。',
    mnemonic: '手指体感：右层往上推 → 顶层往左勾 → 右层往下拉 → 顶层往右推回（第4拍绝不漏！）',
    kind: 'fixed_sequence',
    focusLevel: 'spotlight',
    focusStage: 'first_layer',
    enableShield: true,
    setupCube: (cube) => {
      cube.reset();
    },
    fixedMoves: parseMoves("R U R' U' R U R' U'"),
  },
  {
    id: 's2_left_trigger',
    stageIndex: 2,
    stageName: 'Stage 2 · 核心律动',
    stepLabel: '镜像对称特训',
    title: '左右开弓：左手镜像「上 · 勾 · 下 · 回」',
    instruction:
      '左手动作与右手完全镜像对称：左层往上推(L\') → 顶层往右勾(U\') → 左层往下拉(L) → 顶层往左回(U)。跟随光轨连打 2 套！',
    mnemonic: '记忆诀窍：无论左右手，“上”都是把靠近你的前侧往上推，“勾”都是食指往怀里拨！',
    kind: 'fixed_sequence',
    focusLevel: 'spotlight',
    focusStage: 'first_layer',
    enableShield: true,
    setupCube: (cube) => {
      cube.reset();
    },
    fixedMoves: parseMoves("L' U' L U L' U' L U"),
  },
  {
    id: 's2_cycle6',
    stageIndex: 2,
    stageName: 'Stage 2 · 核心律动',
    stepLabel: '⚡ 群论周期奇迹',
    title: '连打 6 套「上·勾·下·回」见证保护盾自动闭合复原',
    instruction:
      '注意观察底层金色六边形护盾！从还原魔方出发连续打满 6 套（24 拍），亲眼见证魔方如何“借道散开 → 第 24 拍奇迹般 100% 自动复原”！',
    mnemonic: '顿悟时刻：公式并不是魔法，而是精密的“小范围循环交换”，做完第4拍底十字就毫发无损！',
    kind: 'fixed_sequence',
    focusLevel: 'full',
    focusStage: 'full',
    enableShield: true,
    setupCube: (cube) => {
      cube.reset();
    },
    fixedMoves: parseMoves(
      "R U R' U' R U R' U' R U R' U' R U R' U' R U R' U' R U R' U'"
    ),
  },

  // ==========================================================================
  // STAGE 3: 基石归位 · 底层四角入舱（第一层大满贯）
  // ==========================================================================
  {
    id: 's3_corner_insert',
    stageIndex: 3,
    stageName: 'Stage 3 · 基石归位',
    stepLabel: 'X-Ray 全息跟拍',
    title: '一招通吃底角：移到自家楼顶 → 打「上·勾·下·回」入舱',
    instruction:
      '底十字已被金色护盾保护！找到顶层带白色的角块，先把它家的底槽转到【右前工位】并把角块拨到正上方楼顶，循环打右手「上·勾·下·回」直到入位！',
    mnemonic: '不用背三种朝向公式：白朝右打 1 套、白朝天打 3 套、卡在错底槽打 1 套就能顶上二楼！',
    kind: 'solver_guided',
    focusLevel: 'spotlight',
    focusStage: 'first_layer',
    enableShield: true,
    setupCube: (cube) => {
      cube.reset();
      // White cross intact, 2 corners displaced & twisted
      cube.applyFormula("R U R' U' U L' U' L U U2 R U2 R' U' R U R'");
    },
    solverGoal: 'first_layer',
    isSolvedCheck: (cube) => cube.getCenterColor('D') === 'W' && evaluateStages(cube).isFirstLayerSolved,
  },
  {
    id: 's3_final_boss',
    stageIndex: 3,
    stageName: 'Stage 3 · 基石归位',
    stepLabel: '🏆 Phase 1 毕业大考',
    title: '100% 全彩纯净实战：从零独立还原完整第一层！',
    instruction:
      '终极检验时刻！恢复 100% 真实全彩魔方、撤去一切箭头提示。请独立完成：小雏菊 → 白色十字 → 四个底角全部归位（拼成完美底面全白 + 四侧小 T 字）！',
    mnemonic: '通关后你拿任何一颗真魔方都能稳稳拼好第一层！若途中卡壳，随时可点“瞄一眼提示”。',
    kind: 'blind_boss',
    focusLevel: 'full',
    focusStage: 'full',
    enableShield: true,
    setupCube: (cube) => {
      cube.reset();
      cube.applyFormula(CubeModel.generateScramble(18));
    },
    solverGoal: 'first_layer',
    isSolvedCheck: (cube) => cube.getCenterColor('D') === 'W' && evaluateStages(cube).isFirstLayerSolved,
  },
];
