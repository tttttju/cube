import { parseMoves } from '../core/CubeModel.ts';
import type { MoveToken } from '../core/CubeModel.ts';

export interface DojoDrill {
  id: string;
  name: string;
  subtitle: string;
  beatLabels: string[];
  /** Single cycle moves */
  cycleMoves: MoveToken[];
  /** Number of cycles for a full round (e.g. 6 cycles returns cube to solved!) */
  totalCycles: number;
  targetTps: number;
}

export const DOJO_DRILLS: DojoDrill[] = [
  {
    id: 'right_sexy_6',
    name: '右手「上·勾·下·回」6连冲刺',
    subtitle: '最核心肌肉记忆 · 24 拍打满魔方自动归零复原',
    beatLabels: ['上 (R)', '勾 (U)', '下 (R\')', '回 (U\')'],
    cycleMoves: parseMoves("R U R' U'"),
    totalCycles: 6,
    targetTps: 3.0,
  },
  {
    id: 'left_sexy_6',
    name: '左手「上·勾·下·回」6连冲刺',
    subtitle: '左手镜像平衡特训 · 中层入棱必备基本功',
    beatLabels: ['左上 (L\')', '右勾 (U\')', '左下 (L)', '左回 (U)'],
    cycleMoves: parseMoves("L' U' L U"),
    totalCycles: 6,
    targetTps: 2.6,
  },
  {
    id: 'dual_wing_3',
    name: '左右双翼交替连击（24拍）',
    subtitle: '右手一套接左手一套 · 锻炼双手无缝切换',
    beatLabels: ['右上 R', '勾 U', '右下 R\'', '回 U\'', '左上 L\'', '右勾 U\'', '左下 L', '左回 U'],
    cycleMoves: parseMoves("R U R' U' L' U' L U"),
    totalCycles: 3,
    targetTps: 2.8,
  },
  {
    id: 'sune_6',
    name: '经典「小鱼公式」6连预热',
    subtitle: 'Stage 6 & CFOP 必杀技：上·勾·下·勾·上·勾勾·下',
    beatLabels: ['上 R', '勾 U', '下 R\'', '勾 U', '上 R', '双勾 U2', '下 R\''],
    cycleMoves: parseMoves("R U R' U R U2 R'"),
    totalCycles: 6,
    targetTps: 3.2,
  },
];

export interface RescuePreset {
  id: string;
  tag: string;
  title: string;
  symptom: string;
  setupFormula: string;
  goal: 'white_cross' | 'first_layer' | 'second_layer' | 'yellow_cross' | 'full_solve';
}

export const REAL_CUBE_RESCUE_PRESETS: RescuePreset[] = [
  {
    id: 'fake_cross',
    tag: '第一关高频卡壳',
    title: '底面拼出了白十字，但侧面颜色和中心对不上（假十字）',
    symptom: '手里的真魔方底下是白十字，可侧面红绿橙蓝乱了套。点击加载学习不毁十字快速调换！',
    setupFormula: "F2 U R2 U' F2",
    goal: 'white_cross',
  },
  {
    id: 'corner_trapped_bottom',
    tag: '第一层高频卡壳',
    title: '白色角块卡在底槽里，但白色朝侧面翻不过来',
    symptom: '角块已经在它家里了，但颜色歪着。加载看看如何用右手「上·勾·下·回」原地翻正它！',
    setupFormula: "R U R' U' R U R' U'",
    goal: 'first_layer',
  },
  {
    id: 'corner_white_up',
    tag: '第一层高频卡壳',
    title: '顶层白角的白色朝天，打 1 套「上勾下回」进不去',
    symptom: '白色朝上时第 1 套其实是把白色翻到侧面，连打 3 套就能稳稳入位！',
    setupFormula: "R U2 R' U' R U R' U'",
    goal: 'first_layer',
  },
  {
    id: 'mid_edge_flipped',
    tag: '第二层高频卡壳',
    title: '第二层棱块原地装反了（两个颜色颠倒卡在中槽）',
    symptom: '先用一次双翼连招把它置换到顶层，再重新对齐中心送回家！',
    setupFormula: "R U R' U' y L' U' L U U2 R U R' U' y L' U' L U y'",
    goal: 'second_layer',
  },
  {
    id: 'yellow_dot',
    tag: '顶层黄十字卡壳',
    title: '顶面只有孤零零一颗黄中心点，怎么进化出黄十字？',
    symptom: '演示「关前门 F → 上勾下回 → 开前门 F\'」如何从孤点 → 九点钟拐角 → 一字横杠 → 黄十字！',
    setupFormula: "F R U R' U' F' U2 F R U R' U' F' U F R U R' U' F'",
    goal: 'yellow_cross',
  },
  {
    id: 'final_corner_panic',
    tag: '终局 90% 翻车点',
    title: '最后一步翻黄色角块，上半截看似乱了不敢继续拧！',
    symptom: '亲眼见证倒置魔方后“锁死正面只拨底盘 D + 连打上勾下回”，最后一拍上半截奇迹自动复原！',
    setupFormula: "z2 R U R' U' R U R' U' D R U R' U' R U R' U' R U R' U' R U R' U' D' z2",
    goal: 'full_solve',
  },
];
