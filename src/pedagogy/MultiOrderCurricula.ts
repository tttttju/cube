import { invertMultiMove, MultiCubeModel, parseMultiMoves } from '../core/MultiCubeModel.ts';
import type { CubeOrder, MultiMoveToken } from '../core/MultiCubeModel.ts';
import { evaluate2x2Stages } from '../core/Cube2x2Solver.ts';
import type { FocusVisualLevel } from '../render/CubeRig.ts';

export interface MultiOrderLesson {
  id: string;
  order: CubeOrder;
  stageIndex: number;
  stageShortLabel: string;
  stageName: string;
  stepLabel: string;
  title: string;
  instruction: string;
  mnemonic: string;
  kind: 'fixed_sequence' | 'solver_2x2' | 'blind_2x2' | 'free_4x4_check';
  focusLevel: FocusVisualLevel;
  /** Custom piece filter for X-Ray Spotlight on 2x2 and 4x4! */
  getFocusIds?: (cube: MultiCubeModel) => Set<string>;
  enableShield: boolean;
  setupCube: (cube: MultiCubeModel) => void;
  fixedMoves?: MultiMoveToken[];
  goal2x2?: 'first_layer_2x2' | 'full_solve_2x2';
  isCompleted?: (cube: MultiCubeModel) => boolean;
}

function invertFormula(formula: string): MultiMoveToken[] {
  return parseMultiMoves(formula)
    .slice()
    .reverse()
    .map((m) => invertMultiMove(m));
}

// ============================================================================
// 2x2x2 POCKET CUBE CURRICULUM (二阶极速破冰 · 3 大章节)
// ============================================================================

export const LESSONS_2X2: MultiOrderLesson[] = [
  {
    id: 'c2_s0_anchor',
    order: 2,
    stageIndex: 0,
    stageShortLabel: 'Stage 0\n无心定锚',
    stageName: '2阶 Stage 0 · 无心定锚',
    stepLabel: 'X-Ray 定锚跟拍',
    title: '二阶最大秘密：没有中心块，第一颗白角就是“队长”！',
    instruction:
      '二阶魔方本质就是“只剩 8 颗角块的三阶魔方”。没有中心块定方向怎么办？先把任意一颗白角的白色朝下定为队长，再对照它的两个侧面颜色找邻居，用右手「上·勾·下·回」入槽！',
    mnemonic: '口诀：先定一颗白底队长 → 看侧面颜色找同色邻居 → 楼顶打「上·勾·下·回」入舱',
    kind: 'solver_2x2',
    focusLevel: 'spotlight',
    getFocusIds: (cube) =>
      new Set(
        cube.pieces
          .filter((p) => Object.values(p.stickers).includes('W'))
          .map((p) => p.id)
      ),
    enableShield: false,
    setupCube: (cube) => {
      cube.reset();
      cube.applyFormula("R U R' U2 F' U R'");
    },
    goal2x2: 'first_layer_2x2',
    isCompleted: (cube) => evaluate2x2Stages(cube).isFirstLayerSolved,
  },
  {
    id: 'c2_s0_boss',
    order: 2,
    stageIndex: 0,
    stageShortLabel: 'Stage 0\n无心定锚',
    stageName: '2阶 Stage 0 · 无心定锚',
    stepLabel: '⚔️ 底层盲打验收',
    title: '无箭头实战：独立拼完侧面同色相连的二阶白色底层',
    instruction:
      '小心新手常见陷阱：光把 4 个白色拼到底面还不够，四个侧面的颜色也必须两两成对相连！请独立完成二阶第一层。',
    mnemonic: '检验标准：底面 4 格全白，且前/右/后/左四个底边各自都是成对同色！',
    kind: 'blind_2x2',
    focusLevel: 'subtle',
    getFocusIds: (cube) => new Set(cube.pieces.map((p) => p.id)),
    enableShield: false,
    setupCube: (cube) => {
      cube.reset();
      cube.applyFormula(MultiCubeModel.generateScramble(2, 9));
    },
    goal2x2: 'first_layer_2x2',
    isCompleted: (cube) => evaluate2x2Stages(cube).isFirstLayerSolved,
  },
  {
    id: 'c2_s1_top_seat',
    order: 2,
    stageIndex: 1,
    stageShortLabel: 'Stage 1\n顶角对位',
    stageName: '2阶 Stage 1 · 顶角找座位',
    stepLabel: '全息跟拍',
    title: '零新公式通杀二阶顶层：对位角放右前 → 左右交替轮换',
    instruction:
      '二阶连十字都不用拼！先转顶层调出“恰好 1 颗对位黄角”（若发现 2 颗对位，转一下顶层就会变成 1 颗对位！），放右前上方，用三阶同款换角连招排好四座！',
    mnemonic: '二阶奇偶秘籍：2 角对位转一下 U 秒变 1 角对位 → 勾·右上·回·左上 · 勾·右下·回·左下',
    kind: 'solver_2x2',
    focusLevel: 'full',
    enableShield: true,
    setupCube: (cube) => {
      cube.reset();
      // White bottom intact, top corners scrambled
      cube.applyFormula("L' U R U' L U R' U'");
    },
    goal2x2: 'full_solve_2x2',
    isCompleted: (cube) => cube.isSolved(),
  },
  {
    id: 'c2_s2_graduation',
    order: 2,
    stageIndex: 2,
    stageShortLabel: 'Stage 2\n五分钟毕业',
    stageName: '2阶 Stage 2 · 倒置绝杀毕业考',
    stepLabel: '🏆 二阶毕业大考',
    title: '全彩无提示实战：从完全打乱独立还原整颗二阶魔方！',
    instruction:
      '见证「一招鲜」体系的威力：底角归位 + 顶角找座 + z2 倒置只拨底盘打「上·勾·下·回」翻黄，独立拿下二阶大满贯！',
    mnemonic: '终局铁律不变：倒置翻黄时顶层白色暂时散开别慌，锁死正面只拨 D 换角，最后一拍自动闭合！',
    kind: 'blind_2x2',
    focusLevel: 'full',
    enableShield: true,
    setupCube: (cube) => {
      cube.reset();
      cube.applyFormula(MultiCubeModel.generateScramble(2, 11));
    },
    goal2x2: 'full_solve_2x2',
    isCompleted: (cube) => cube.isSolved(),
  },
];

// ============================================================================
// 4x4x4 MASTER CUBE CURRICULUM (四阶降阶法全息学院 · 4 大章节)
// ============================================================================

const OLL_PARITY_FORMULA = "Rw U2 x Rw U2 Rw U2 Rw' U2 Lw U2 Rw' U2 Rw U2 Rw' U2 Rw'";
const PLL_PARITY_FORMULA = 'r2 U2 r2 Uw2 r2 Uw2';

export const LESSONS_4X4: MultiOrderLesson[] = [
  // Stage 0: 聚心筑基 (2x2 Centers)
  {
    id: 'c4_s0_wy_centers',
    order: 4,
    stageIndex: 0,
    stageShortLabel: 'Stage 0\n聚心筑基',
    stageName: '4阶 Stage 0 · 聚心筑基',
    stepLabel: 'X-Ray 聚心跟拍',
    title: '降阶第一步：躲避恢复术拼合【白底 + 黄顶】2×2 中心',
    instruction:
      'X-Ray 已屏蔽外圈全部 32 颗棱角噪音，只留 24 颗中心块！在白底中心已拼好时，如何拼顶面黄心却不弄散白底？跟随双层光轨体验「右双层推上 Rw → 顶转半圈 U2 换人 → 右双层拉回 Rw\'」！',
    mnemonic: '四阶核心铁律：推进去合体 → 在顶面转半圈把成果躲开 → 原路拉回来恢复底心！',
    kind: 'fixed_sequence',
    focusLevel: 'spotlight',
    getFocusIds: (cube) =>
      new Set(
        cube.pieces
          .filter(
            (p) =>
              p.type === 'center' &&
              (Object.values(p.stickers).includes('W') || Object.values(p.stickers).includes('Y'))
          )
          .map((p) => p.id)
      ),
    enableShield: false,
    setupCube: (cube) => {
      cube.reset();
      cube.applyFormula("R U F' L D");
      cube.applyFormula(invertFormula("U Rw U2 Rw'"));
    },
    fixedMoves: parseMultiMoves("U Rw U2 Rw'"),
  },
  {
    id: 'c4_s0_last2_centers',
    order: 4,
    stageIndex: 0,
    stageShortLabel: 'Stage 0\n聚心筑基',
    stageName: '4阶 Stage 0 · 聚心筑基',
    stepLabel: '六心定序收官',
    title: '四侧中心配色铁律：白底黄顶 · 绿前橙右蓝后红左',
    instruction:
      '四阶没有固定中心，侧面顺序绝对不能拼反！当只剩最后两面（绿面与黄/蓝面）各有半条中心互换时，先转顶层对齐同列轨道，再用「Rw → U → Rw\'」一举合拢全部六面中心！',
    mnemonic: '方位口诀：白底黄顶拿稳时，绿面朝自己、右面必拼橙色、左面必拼红色（绿前橙右）！',
    kind: 'fixed_sequence',
    focusLevel: 'spotlight',
    getFocusIds: (cube) =>
      new Set(cube.pieces.filter((p) => p.type === 'center').map((p) => p.id)),
    enableShield: true,
    setupCube: (cube) => {
      cube.reset();
      cube.applyFormula("R' F U2 L");
      cube.applyFormula(invertFormula("U Rw U Rw'"));
    },
    fixedMoves: parseMultiMoves("U Rw U Rw'"),
  },

  // Stage 1: 双生合璧 (12 Edge Pairs)
  {
    id: 'c4_s1_slice_pair',
    order: 4,
    stageIndex: 1,
    stageShortLabel: 'Stage 1\n双生配棱',
    stageName: '4阶 Stage 1 · 双生合璧',
    stepLabel: '切入替死合棱',
    title: '12 组棱块配对神技：切过去合体 → 换废棱替死 → 切回护心',
    instruction:
      '看前侧左右两柱高低错开的同色半棱！第 1 步顶双层右切(Uw\')让它们合体；第 2~4 步用「上·勾·下(R U R\')」把合好的双生棱藏到顶层并换一条未配对废棱下来；第 5 步顶双层左切退回(Uw)，六面中心瞬间完好无损！',
    mnemonic: '合棱五字诀：切过去合体(Uw\') → 上勾下换废棱顶替(R U R\') → 切回来护心(Uw)',
    kind: 'fixed_sequence',
    focusLevel: 'spotlight',
    getFocusIds: (cube) =>
      new Set(cube.pieces.filter((p) => p.type === 'edge' || p.type === 'center').map((p) => p.id)),
    enableShield: true,
    setupCube: (cube) => {
      cube.reset();
      cube.applyFormula(invertFormula("Uw' R U R' Uw"));
    },
    fixedMoves: parseMultiMoves("Uw' R U R' Uw"),
  },
  {
    id: 'c4_s1_flip_pair',
    order: 4,
    stageIndex: 1,
    stageShortLabel: 'Stage 1\n双生配棱',
    stageName: '4阶 Stage 1 · 双生合璧',
    stepLabel: '同高翻棱收官',
    title: '最后两组双生棱平齐撞色？「翻棱调头术」一招破局！',
    instruction:
      '当最后两对半棱在同一水平高度面对面（直接横切会撞同色），无需废棱替死！先切过去(Uw\')，做一次翻棱调头连招「R U R\' F R\' F\' R」让右柱棱原地上下调头，再切回来(Uw)两对同时合体！',
    mnemonic: '翻棱调头连招：上·勾·下(R U R\') + 关门·右下·开门·右上(F R\' F\' R)，记住它四阶配棱无死角！',
    kind: 'fixed_sequence',
    focusLevel: 'spotlight',
    getFocusIds: (cube) =>
      new Set(cube.pieces.filter((p) => p.type === 'edge').map((p) => p.id)),
    enableShield: true,
    setupCube: (cube) => {
      cube.reset();
      cube.applyFormula(invertFormula("Uw' R U R' F R' F' R Uw"));
    },
    fixedMoves: parseMultiMoves("Uw' R U R' F R' F' R Uw"),
  },

  // Stage 2: 降维三阶 (3x3 Reduction Bridge)
  {
    id: 'c4_s2_3x3_bridge',
    order: 4,
    stageIndex: 2,
    stageShortLabel: 'Stage 2\n降维三阶',
    stageName: '4阶 Stage 2 · 降维打击',
    stepLabel: '外层三阶合体',
    title: '降阶完成！只转最外层，四阶直接变回熟悉的「上·勾·下·回」',
    instruction:
      '6 个 2×2 中心与 12 条双拼棱现已全部锁死！从现在起绝不再碰内层(Rw/Uw)，只转最外层(R/U/F/L)，它就 100% 是一颗大号三阶魔方！用双翼「上·勾·下·回」把右前中棱送回家！',
    mnemonic: '降阶哲学：高阶魔方不是背几百条新公式，而是先把它“打包降维”成你早已精通的三阶魔方！',
    kind: 'fixed_sequence',
    focusLevel: 'full',
    enableShield: true,
    setupCube: (cube) => {
      cube.reset();
      cube.applyFormula(invertFormula("U R U R' U' y L' U' L U"));
    },
    fixedMoves: parseMultiMoves("U R U R' U' y L' U' L U"),
  },

  // Stage 3: 破除偶阶魔咒 (OLL & PLL Parity)
  {
    id: 'c4_s3_oll_parity',
    order: 4,
    stageIndex: 3,
    stageShortLabel: 'Stage 3\n偶阶破咒',
    stageName: '4阶 Stage 3 · 偶阶特殊情况',
    stepLabel: '⚡ 单棱翻转破咒',
    title: '偶阶灵异事件 ①：顶面出现「3 正 1 反」单条黄棱翻转！',
    instruction:
      '三阶顶面永远只会出现 0/2/4 条黄棱，而四阶有 50% 概率只剩前顶这一条双生棱单独翻反（OLL Parity）！把它放正前方，跟随双层流光打出 18 步经典 Lucas 翻棱破咒连招（注：该顺手公式会在翻棱同时对调前上两角，实操时放在拼顶十字阶段最省力）！',
    mnemonic: '韵律分组记忆：[双上·顶半·翻身·双上·顶半] → [双上·顶半·双下·顶半] → [左双下·顶半·双下·顶半] → [双上·顶半·双下·顶半·双下]',
    kind: 'fixed_sequence',
    focusLevel: 'full',
    enableShield: true,
    setupCube: (cube) => {
      cube.reset();
      cube.applyFormula(invertFormula(OLL_PARITY_FORMULA));
    },
    fixedMoves: parseMultiMoves(OLL_PARITY_FORMULA),
  },
  {
    id: 'c4_s3_pll_parity',
    order: 4,
    stageIndex: 3,
    stageShortLabel: 'Stage 3\n偶阶破咒',
    stageName: '4阶 Stage 3 · 偶阶特殊情况',
    stepLabel: '🏆 6步双棱绝杀',
    title: '偶阶灵异事件 ②：最后只剩前后两条顶棱互换（6 步神招绝杀）！',
    instruction:
      '眼看就要还原，却发现只有前顶(绿黄)和后顶(蓝黄)两条棱互换了位置（PLL Parity）！只需超爽快的 6 步半圈节奏：「内右半 · 顶半 · 内右半 · 双顶半 · 内右半 · 双顶半」，一击通关四阶！',
    mnemonic: '六步神招终生难忘：r2 · U2 · r2 · Uw2 · r2 · Uw2（全部都是 180° 半圈！）',
    kind: 'fixed_sequence',
    focusLevel: 'full',
    enableShield: true,
    setupCube: (cube) => {
      cube.reset();
      cube.applyFormula(PLL_PARITY_FORMULA);
    },
    fixedMoves: parseMultiMoves(PLL_PARITY_FORMULA),
  },
];

// ============================================================================
// ORDER-SPECIFIC RHYTHM DOJO DRILLS (2x2 & 4x4)
// ============================================================================

export interface MultiOrderDrill {
  id: string;
  order: CubeOrder;
  name: string;
  subtitle: string;
  beatLabels: string[];
  cycleMoves: MultiMoveToken[];
  totalCycles: number;
  targetTps: number;
}

export const DOJO_DRILLS_BY_ORDER: Record<CubeOrder, MultiOrderDrill[]> = {
  2: [
    {
      id: 'd2_right_sexy',
      order: 2,
      name: '二阶右手「上·勾·下·回」6连冲刺',
      subtitle: '二阶大块磁吸手感 · 24 拍极速周期归零',
      beatLabels: ['上 (R)', '勾 (U)', "下 (R')", "回 (U')"],
      cycleMoves: parseMultiMoves("R U R' U'"),
      totalCycles: 6,
      targetTps: 3.2,
    },
    {
      id: 'd2_sune',
      order: 2,
      name: '二阶顶面翻黄「小鱼公式」连击',
      subtitle: '二阶竞速 Ortega 必备：上·勾·下·勾·上·双勾·下',
      beatLabels: ['上 R', '勾 U', "下 R'", '勾 U', '上 R', '双勾 U2', "下 R'"],
      cycleMoves: parseMultiMoves("R U R' U R U2 R'"),
      totalCycles: 6,
      targetTps: 3.0,
    },
    {
      id: 'd2_niklas',
      order: 2,
      name: '二阶顶角轮换连击（3连归位）',
      subtitle: '勾·右上·回·左上 · 勾·右下·回·左下',
      beatLabels: ['勾 U', '右上 R', "回 U'", "左上 L'", '勾 U', "右下 R'", "回 U'", '左下 L'],
      cycleMoves: parseMultiMoves("U R U' L' U R' U' L"),
      totalCycles: 3,
      targetTps: 2.6,
    },
  ],
  3: [
    {
      id: 'd3_right_sexy',
      order: 3,
      name: '右手「上·勾·下·回」6连冲刺',
      subtitle: '最核心肌肉记忆 · 24 拍打满魔方自动归零复原',
      beatLabels: ['上 (R)', '勾 (U)', "下 (R')", "回 (U')"],
      cycleMoves: parseMultiMoves("R U R' U'"),
      totalCycles: 6,
      targetTps: 3.0,
    },
    {
      id: 'd3_left_sexy',
      order: 3,
      name: '左手「上·勾·下·回」6连冲刺',
      subtitle: '左手镜像平衡特训 · 中层入棱必备基本功',
      beatLabels: ["左上 (L')", "右勾 (U')", '左下 (L)', '左回 (U)'],
      cycleMoves: parseMultiMoves("L' U' L U"),
      totalCycles: 6,
      targetTps: 2.6,
    },
    {
      id: 'd3_dual_wing',
      order: 3,
      name: '左右双翼交替连击（24拍）',
      subtitle: '右手一套接左手一套 · 锻炼双手无缝切换',
      beatLabels: ['右上 R', '勾 U', "右下 R'", "回 U'", "左上 L'", "右勾 U'", '左下 L', '左回 U'],
      cycleMoves: parseMultiMoves("R U R' U' L' U' L U"),
      totalCycles: 3,
      targetTps: 2.8,
    },
    {
      id: 'd3_sune',
      order: 3,
      name: '经典「小鱼公式」6连预热',
      subtitle: 'Stage 6 & CFOP 必杀技：上·勾·下·勾·上·勾勾·下',
      beatLabels: ['上 R', '勾 U', "下 R'", '勾 U', '上 R', '双勾 U2', "下 R'"],
      cycleMoves: parseMultiMoves("R U R' U R U2 R'"),
      totalCycles: 6,
      targetTps: 3.2,
    },
  ],
  4: [
    {
      id: 'd4_pll_parity',
      order: 4,
      name: '四阶 PLL 双棱互换「6步神招」往返冲刺',
      subtitle: 'r2 · U2 · r2 · Uw2 · r2 · Uw2（连打 2 轮自动完美复原！）',
      beatLabels: ['内右半 r2', '顶半 U2', '内右半 r2', '双顶半 Uw2', '内右半 r2', '双顶半 Uw2'],
      cycleMoves: parseMultiMoves('r2 U2 r2 Uw2 r2 Uw2'),
      totalCycles: 2,
      targetTps: 2.4,
    },
    {
      id: 'd4_edge_flip',
      order: 4,
      name: '四阶配棱核心「翻棱调头术」连击特训',
      subtitle: 'R U R\' F R\' F\' R（四阶合棱 7 步翻棱调头核心连招 · 连打 2 轮强化肌肉记忆）',
      beatLabels: ['上 R', '勾 U', "下 R'", '关门 F', "右下 R'", "开门 F'", '右上 R'],
      cycleMoves: parseMultiMoves("R U R' F R' F' R"),
      totalCycles: 2,
      targetTps: 2.5,
    },
    {
      id: 'd4_center_dodge',
      order: 4,
      name: '四阶护心三拍「推上·换人·拉回」6连特训',
      subtitle: 'Rw · U2 · Rw\' 双层宽转肌肉记忆',
      beatLabels: ['双层上 Rw', '顶半 U2', "双层下 Rw'"],
      cycleMoves: parseMultiMoves("Rw U2 Rw'"),
      totalCycles: 6,
      targetTps: 2.6,
    },
    {
      id: 'd4_oll_parity',
      order: 4,
      name: '四阶 OLL 单棱翻转破咒全套特训（18拍）',
      subtitle: '攻克四阶最难一招，练成 18 步对称手指韵律永不再忘！',
      beatLabels: [
        'Rw', 'U2', '翻x', 'Rw', 'U2', 'Rw', 'U2', "Rw'", 'U2', 'Lw', 'U2', "Rw'", 'U2', 'Rw', 'U2', "Rw'", 'U2', "Rw'",
      ],
      cycleMoves: parseMultiMoves(OLL_PARITY_FORMULA),
      totalCycles: 1,
      targetTps: 1.8,
    },
  ],
};

// ============================================================================
// ORDER-SPECIFIC REAL-CUBE RESCUE CARDS (2x2 & 4x4)
// ============================================================================

export interface MultiRescueCard {
  id: string;
  order: 2 | 4;
  tag: string;
  title: string;
  symptom: string;
  setupFormula: string;
  rescueMoves?: MultiMoveToken[]; // fixed rescue sequence for 4x4 cases; 2x2 uses live 2x2 solver!
}

export const RESCUE_CARDS_2X2: MultiRescueCard[] = [
  {
    id: 'r2_fake_bottom',
    order: 2,
    tag: '二阶第一层死胡同',
    title: '底面虽然拼齐了 4 个白色，但侧面颜色乱七八糟没成对！',
    symptom: '因为没按队长角侧面颜色找邻居。点击加载，手把手把错位底角顶上楼重新按邻居认亲归位！',
    setupFormula: "R2 U F2 U' R2",
  },
  {
    id: 'r2_two_swapped',
    order: 2,
    tag: '二阶顶层卡壳',
    title: '顶层只有 2 颗角块位置对了，另外 2 颗互换了位置！',
    symptom: '三阶不会只换两角，但二阶只要拨一下顶层 U，瞬间就变成标准的“1 角定锚 + 3 角轮换”！',
    setupFormula: "R U R' U' R' F R2 U' R' U' R U R' F'",
  },
  {
    id: 'r2_final_twist',
    order: 2,
    tag: '二阶终局翻黄',
    title: '四颗顶角都坐对位置了，怎么把黄色全部翻朝上？',
    symptom: '上下倒置(z2)后锁死正面只拨底盘 D + 连打右手「上·勾·下·回」，见证顶层白色自动复原！',
    setupFormula: "z2 R U R' U' R U R' U' D R U R' U' R U R' U' R U R' U' R U R' U' D' z2",
  },
];

export const RESCUE_CARDS_4X4: MultiRescueCard[] = [
  {
    id: 'r4_last2_centers',
    order: 4,
    tag: '四阶拼中心卡壳',
    title: '前 4 面中心都拼好了，最后相邻两面各有半条中心互换',
    symptom: '对齐到同一右侧轨道后，用「U → Rw → U → Rw\'」不伤其他四心一招合拢！',
    setupFormula: invertFormula("U Rw U Rw'").join(' '),
    rescueMoves: parseMultiMoves("U Rw U Rw'"),
  },
  {
    id: 'r4_last2_edges',
    order: 4,
    tag: '四阶配棱收官卡壳',
    title: '只剩最后两组半棱还没配对，而且没有废棱可用来替死了！',
    symptom: '把它们摆在前侧左右两柱同一水平高度，用「Uw\' → 翻棱调头(R U R\' F R\' F\' R) → Uw」同时合体！',
    setupFormula: invertFormula("Uw' R U R' F R' F' R Uw").join(' '),
    rescueMoves: parseMultiMoves("Uw' R U R' F R' F' R Uw"),
  },
  {
    id: 'r4_oll_parity',
    order: 4,
    tag: '四阶 50% 必遇魔咒 ①',
    title: '拼顶面黄十字时出现「3 条黄棱 + 1 条反色棱」单棱翻转！',
    symptom: '把反色双生棱朝向自己正前方，跟随全息双层光轨完成 18 步经典 Lucas OLL Parity 破咒（会同时对调前上两角，适合顶十字阶段执行）！',
    setupFormula: invertFormula(OLL_PARITY_FORMULA).join(' '),
    rescueMoves: parseMultiMoves(OLL_PARITY_FORMULA),
  },
  {
    id: 'r4_pll_parity',
    order: 4,
    tag: '四阶 50% 必遇魔咒 ②',
    title: '最后一步只剩前后两条顶棱单独互换（或相邻两棱互换）！',
    symptom: '用 6 步半圈神招「r2 → U2 → r2 → Uw2 → r2 → Uw2」瞬间解开偶阶置换奇偶锁！',
    setupFormula: PLL_PARITY_FORMULA,
    rescueMoves: parseMultiMoves(PLL_PARITY_FORMULA),
  },
];
