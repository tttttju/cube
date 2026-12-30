import { COLOR_META, CubeModel } from './CubeModel.ts';
import type { CubeColor, FaceName, MoveToken } from './CubeModel.ts';
import { evaluateStages } from './StageEvaluator.ts';

export type TeachingGoal =
  | 'daisy'
  | 'white_cross'
  | 'first_layer'
  | 'second_layer'
  | 'yellow_cross'
  | 'full_solve';

export interface PedagogicalHint {
  /** Short stage tag */
  stageTag: string;
  /** Human-readable concise instruction */
  title: string;
  /** Oral mnemonic / spatial explanation */
  detail: string;
  /** Exact sequence of human moves to achieve this micro-goal */
  moves: MoveToken[];
  /** Piece IDs to spotlight for this micro-goal */
  targetPieceIds: string[];
  /** Whether these moves represent a core 4-beat trigger combo */
  isTriggerCombo?: boolean;
}

const BASIC_FACE_MOVES: MoveToken[] = [
  'U', "U'", 'U2',
  'R', "R'", 'R2',
  'L', "L'", 'L2',
  'F', "F'", 'F2',
  'B', "B'", 'B2',
];

/**
 * Generates the next human-understandable teaching step from ANY legal Rubik's Cube state!
 * Uses the exact same Unified Trigger ("上·勾·下·回") curriculum taught in Stages 1-7.
 */
export function getNextPedagogicalHint(
  cube: CubeModel,
  goal: TeachingGoal = 'full_solve'
): PedagogicalHint | null {
  // Check if goal is already satisfied!
  const report = evaluateStages(cube);
  if (goal === 'daisy' && cube.getCenterColor('U') === 'Y' && report.isDaisyReady) return null;
  if (goal === 'white_cross' && cube.getCenterColor('D') === 'W' && report.isWhiteCrossSolved) return null;
  if (goal === 'first_layer' && cube.getCenterColor('D') === 'W' && report.isFirstLayerSolved) return null;
  if (goal === 'second_layer' && cube.getCenterColor('D') === 'W' && report.isSecondLayerSolved) return null;
  if (goal === 'yellow_cross' && cube.getCenterColor('D') === 'W' && report.isYellowCrossReady) return null;
  if (goal === 'full_solve' && cube.isSolved()) return null;

  // Special check: are we already in Stage 7b (White on U, Yellow on D, first two layers + yellow cross edges aligned, corners in seats)?
  if (goal === 'full_solve' && cube.getCenterColor('U') === 'W' && isReadyForInvertedFinalTwist(cube)) {
    return nextInvertedFinalTwistStep(cube);
  }

  // Ensure standard teaching orientation: Yellow on U (+Y), White on D (-Y)
  const orientFix = orientYellowTopMoves(cube);
  if (orientFix.length > 0) {
    return {
      stageTag: '基准姿态校准',
      title: '先把【黄心朝上 · 白心朝下】摆正',
      detail: '中心块决定每一面的归属，保持黄色中心朝天、白色中心朝地，视线才不会迷路。',
      moves: orientFix,
      targetPieceIds: ['C_Y', 'C_W'],
    };
  }

  // --- Goal: Pure Daisy ---
  if (goal === 'daisy') {
    return nextDaisyPetalStep(cube);
  }

  // --- Stage 1: Daisy -> White Cross ---
  if (!report.isWhiteCrossSolved) {
    // If no white cross edges are solved yet and daisy isn't complete, build daisy petals first!
    // Or if any white edge is already sitting on U with U==='W', align & drop it!
    const topWhiteEdge = findTopWhitePetal(cube);
    if (topWhiteEdge && (report.daisyCount === 4 || report.whiteCrossCount > 0)) {
      return alignAndDropPetalStep(cube, topWhiteEdge.x, topWhiteEdge.z);
    }
    if (report.whiteCrossCount === 0 && report.daisyCount < 4) {
      return nextDaisyPetalStep(cube);
    }
    if (topWhiteEdge) {
      return alignAndDropPetalStep(cube, topWhiteEdge.x, topWhiteEdge.z);
    }
    // Otherwise bring one remaining unsolved white edge up to U with U==='W' WITHOUT breaking already-solved D cross edges!
    return liftRemainingWhiteEdgePreservingCross(cube);
  }

  // --- Stage 3: First Layer White Corners (Right-Hand "上·勾·下·回") ---
  if (!report.isFirstLayerSolved) {
    return nextFirstLayerCornerStep(cube);
  }

  // --- Stage 4: Second Layer Edges ("远离 -> 上勾下回 -> 转身 -> 换手上勾下回") ---
  if (!report.isSecondLayerSolved) {
    return nextSecondLayerEdgeStep(cube);
  }

  // --- Stage 5: Top Yellow Cross ("关门 F -> 上勾下回 -> 开门 F'") ---
  if (!report.isYellowCrossReady) {
    return nextYellowCrossStep(cube);
  }

  // --- Stage 6: Align Top Yellow Cross Side Colors (Sune 小鱼公式) ---
  if (!report.isYellowEdgesAligned) {
    return nextAlignYellowEdgesStep(cube);
  }

  // --- Stage 7a: Position Top 4 Corners into their Seats ---
  if (!areAllTopCornersSeated(cube)) {
    return nextSeatTopCornersStep(cube);
  }

  // --- Stage 7b: Flip Cube z2 (White Top, Yellow Bottom) & Finish Final Twist! ---
  if (!cube.isSolved()) {
    return {
      stageTag: 'Stage 7 · 倒置终局决战',
      title: '翻转魔方：白顶黄底，准备最后绝杀！',
      detail: '四角都已找对座位！整颗魔方上下倒置（z2），接下来锁死正面绝不转体，只用右手「上·勾·下·回」翻正黄角！',
      moves: ['z2'],
      targetPieceIds: getUnsolvedYellowCornerIds(cube),
    };
  }

  return null;
}

/**
 * Full-solve utility: iteratively applies `getNextPedagogicalHint` to return the complete human solution
 * (used for unit testing 100% convergence and estimating remaining human steps).
 */
export function solveWithPedagogy(
  initial: CubeModel,
  goal: TeachingGoal = 'full_solve',
  maxHints = 140
): { solved: boolean; hints: PedagogicalHint[]; totalMoves: number } {
  const sim = initial.clone();
  const hints: PedagogicalHint[] = [];
  let totalMoves = 0;

  for (let i = 0; i < maxHints; i++) {
    const h = getNextPedagogicalHint(sim, goal);
    if (!h) {
      return { solved: true, hints, totalMoves };
    }
    if (h.moves.length === 0) break;
    sim.applyFormula(h.moves);
    hints.push(h);
    totalMoves += h.moves.length;
  }

  const finalCheck = getNextPedagogicalHint(sim, goal) === null;
  return { solved: finalCheck, hints, totalMoves };
}

// ============================================================================
// Stage Step Builders
// ============================================================================

function orientYellowTopMoves(cube: CubeModel): MoveToken[] {
  const wFace = cube.findCenterFace('W');
  switch (wFace) {
    case 'D':
      return [];
    case 'U':
      return ['z2'];
    case 'F':
      return ["x'"];
    case 'B':
      return ['x'];
    case 'R':
      return ['z'];
    case 'L':
      return ["z'"];
  }
}

function countTopWhitePetals(c: CubeModel): number {
  let n = 0;
  for (const [x, z] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    if (c.getPieceAt(x, 1, z).stickers.U === 'W') n++;
  }
  return n;
}

function nextDaisyPetalStep(cube: CubeModel): PedagogicalHint {
  const baseCount = countTopWhitePetals(cube);
  // BFS depth 1..3 over basic moves to strictly increase top white petal count
  const seq = bfsFindMoves(
    cube,
    3,
    BASIC_FACE_MOVES,
    (cand) => countTopWhitePetals(cand) > baseCount
  );

  // Identify which white edge got lifted
  const after = cube.clone();
  after.applyFormula(seq);
  let liftedId = 'C_Y';
  let sideColName = '';
  for (const [x, z] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    const beforeP = cube.getPieceAt(x, 1, z);
    const afterP = after.getPieceAt(x, 1, z);
    if (afterP.stickers.U === 'W' && (beforeP.id !== afterP.id || beforeP.stickers.U !== 'W')) {
      liftedId = afterP.id;
      const otherCol = Object.values(afterP.stickers).find((c) => c !== 'W') as CubeColor;
      sideColName = COLOR_META[otherCol].name;
      break;
    }
  }

  return {
    stageTag: 'Stage 1a · 小雏菊',
    title: `收集【白${sideColName}棱】上顶层花瓣位（${baseCount + 1}/4）`,
    detail: seq[0]?.startsWith('U')
      ? '先拨顶层腾出空花瓣位，防止撞掉已拼好的白花瓣，再把白色棱块翻上黄色中心周围。'
      : '把白色棱块直接向上拨到黄色中心旁，拼出黄心白瓣小雏菊。',
    moves: seq,
    targetPieceIds: [liftedId, 'C_Y'],
  };
}

function findTopWhitePetal(cube: CubeModel): { x: number; z: number } | null {
  for (const [x, z] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    if (cube.getPieceAt(x, 1, z).stickers.U === 'W') {
      return { x, z };
    }
  }
  return null;
}

function alignAndDropPetalStep(cube: CubeModel, x: number, z: number): PedagogicalHint {
  const edge = cube.getPieceAt(x, 1, z);
  const curSide: FaceName = z === 1 ? 'F' : x === 1 ? 'R' : z === -1 ? 'B' : 'L';
  const sideColor = edge.stickers[curSide]!;
  const targetFace = cube.findCenterFace(sideColor);

  const ring: FaceName[] = ['F', 'L', 'B', 'R']; // U clockwise moves F -> L -> B -> R!
  const fromIdx = ring.indexOf(curSide);
  const toIdx = ring.indexOf(targetFace);
  const diff = (toIdx - fromIdx + 4) % 4;

  const moves: MoveToken[] = [];
  if (diff === 1) moves.push('U');
  else if (diff === 2) moves.push('U2');
  else if (diff === 3) moves.push("U'");

  const dropMove = `${targetFace}2` as MoveToken;
  moves.push(dropMove);

  const colName = COLOR_META[sideColor].name;
  return {
    stageTag: 'Stage 1b · 白色十字',
    title: `【白${colName}棱】侧面认亲 → 180° 翻落白底`,
    detail:
      diff === 0
        ? `侧面${colName}色已对准${colName}色中心，直接转半圈（${dropMove}）翻到底面！`
        : `先转顶层让${colName}色贴纸对准${colName}色中心块，再转半圈（${dropMove}）翻落白底！`,
    moves,
    targetPieceIds: [edge.id, `C_${sideColor}`, 'C_W'],
  };
}

function countSolvedBottomCross(c: CubeModel): number {
  let count = 0;
  for (const side of ['F', 'R', 'B', 'L'] as FaceName[]) {
    const center = c.getCenterColor(side);
    const [sx, , sz] = side === 'F' ? [0, -1, 1] : side === 'R' ? [1, -1, 0] : side === 'B' ? [0, -1, -1] : [-1, -1, 0];
    const e = c.getPieceAt(sx, -1, sz);
    if (e.stickers.D === 'W' && e.stickers[side] === center) count++;
  }
  return count;
}

function liftRemainingWhiteEdgePreservingCross(cube: CubeModel): PedagogicalHint {
  const baseSolved = countSolvedBottomCross(cube);
  // Find shortest 1..3 moves that keeps already-solved bottom cross edges intact (or increases solved count!)
  // and puts at least one white edge on U with U==='W' (or directly solves another bottom cross edge)
  const seq = bfsFindMoves(
    cube,
    3,
    BASIC_FACE_MOVES,
    (cand) => {
      const nextSolved = countSolvedBottomCross(cand);
      if (nextSolved > baseSolved) return true;
      if (nextSolved < baseSolved) return false;
      return findTopWhitePetal(cand) !== null;
    }
  );

  return {
    stageTag: 'Stage 1b · 白色十字',
    title: '救出卡住的白棱上顶层（不破坏已拼好的底十字）',
    detail: '把未归位的白色棱块先调到顶面黄心旁，记得若拆动了侧门要顺手关回，保护好底面已归位的十字！',
    moves: seq,
    targetPieceIds: ['C_W'],
  };
}

function isFrontRightBottomCornerSolved(c: CubeModel): boolean {
  const p = c.getPieceAt(1, -1, 1);
  return (
    p.stickers.D === 'W' &&
    p.stickers.F === c.getCenterColor('F') &&
    p.stickers.R === c.getCenterColor('R')
  );
}

function nextFirstLayerCornerStep(cube: CubeModel): PedagogicalHint {
  const fCol = cube.getCenterColor('F');
  const rCol = cube.getCenterColor('R');

  // 1. Check if the corner belonging to current Front-Right-Bottom ('W', fCol, rCol) is already at (+1, +1, +1) OR (+1, -1, +1) unsolved!
  const currentTarget = cube.findPieceByColors(['W', fCol, rCol]);
  if (currentTarget.x === 1 && currentTarget.z === 1 && !isFrontRightBottomCornerSolved(cube)) {
    const names = `白${COLOR_META[fCol].name}${COLOR_META[rCol].name}`;
    return {
      stageTag: 'Stage 3 · 底层四角',
      title: `打一套右手「上·勾·下·回」送【${names}角】入舱`,
      detail:
        currentTarget.y === 1
          ? currentTarget.stickers.R === 'W'
            ? '白色朝右：只需打 1 套「上·勾·下·回」（R U R\' U\'）即可一次咔哒入位！'
            : currentTarget.stickers.U === 'W'
              ? '白色朝天：连续打 3 套「上·勾·下·回」，第 1 套先把白色翻到侧面，再接回家！'
              : '白色朝前：连续打 5 套「上·勾·下·回」（或左手镜像），稳稳落入右下底槽！'
          : '白角已在自家底槽但颜色翻歪了，继续打右手「上·勾·下·回」把它翻正！',
      moves: ['R', 'U', "R'", "U'"],
      targetPieceIds: [currentTarget.id],
      isTriggerCombo: true,
    };
  }

  // 2. Look for ANY unsolved white corner currently in the top layer (y === +1)!
  const topWhiteCorner = cube.pieces.find(
    (p) => p.type === 'corner' && p.y === 1 && Object.values(p.stickers).includes('W')
  );

  if (topWhiteCorner) {
    const otherCols: CubeColor[] = (Object.values(topWhiteCorner.stickers) as CubeColor[]).filter(
      (c) => c !== 'W'
    );
    // Check if current Front & Right centers match otherCols!
    const matchesCurrentFR =
      otherCols.includes(fCol) && otherCols.includes(rCol);

    if (!matchesCurrentFR) {
      // Rotate whole cube y / y' / y2 so this corner's home slot is at Front-Right-Bottom!
      const yMove = findYRotationForPair(cube, otherCols[0], otherCols[1]);
      const names = `白${COLOR_META[otherCols[0]].name}${COLOR_META[otherCols[1]].name}`;
      return {
        stageTag: 'Stage 3 · 底层四角',
        title: `转动整颗魔方，把【${names}角】的家转到右前工位`,
        detail: `找到两面中心分别是${COLOR_META[otherCols[0]].name}色和${COLOR_META[otherCols[1]].name}色的夹角，放到你的右前方。`,
        moves: [yMove],
        targetPieceIds: [topWhiteCorner.id],
      };
    }

    // Home slot IS at Front-Right-Bottom; turn U to bring topWhiteCorner to (+1, +1, +1)!
    const uMove = bringTopCornerToUFR(topWhiteCorner.x, topWhiteCorner.z);
    const names = `白${COLOR_META[fCol].name}${COLOR_META[rCol].name}`;
    return {
      stageTag: 'Stage 3 · 底层四角',
      title: `拨动顶层，把【${names}角】移到自家楼顶（右前上方）`,
      detail: '出招前必做动作：先把目标白角转到它家底槽的正上方楼顶，再准备打「上·勾·下·回」。',
      moves: [uMove],
      targetPieceIds: [topWhiteCorner.id],
    };
  }

  // 3. No white corners in top layer => remaining unsolved white corners are trapped in bottom slots (y === -1)
  if (!isFrontRightBottomCornerSolved(cube)) {
    const trapped = cube.getPieceAt(1, -1, 1);
    return {
      stageTag: 'Stage 3 · 底层四角',
      title: '打一套「上·勾·下·回」把卡在底槽的错位白角顶上二楼',
      detail: '这颗白角占错了别人的底槽（或原地翻歪），打一套右手「上·勾·下·回」就能安全把它救到顶层！',
      moves: ['R', 'U', "R'", "U'"],
      targetPieceIds: [trapped.id],
      isTriggerCombo: true,
    };
  }

  // Rotate cube y to bring an unsolved bottom corner to Front-Right-Bottom
  for (const ym of ['y', "y'", 'y2'] as MoveToken[]) {
    const test = cube.clone();
    test.applyMove(ym);
    if (!isFrontRightBottomCornerSolved(test)) {
      return {
        stageTag: 'Stage 3 · 底层四角',
        title: '转动魔方，把未归位的底角转到右前工位处理',
        detail: '始终把要修理的槽位放在右前方黄金工位，这样永远只用最顺手的右手连招。',
        moves: [ym],
        targetPieceIds: [],
      };
    }
  }

  return {
    stageTag: 'Stage 3 · 底层四角',
    title: '完成底层收尾',
    detail: '用右手上勾下回完成底角归位。',
    moves: ['R', 'U', "R'", "U'"],
    targetPieceIds: [],
    isTriggerCombo: true,
  };
}

function findYRotationForPair(cube: CubeModel, colA: CubeColor, colB: CubeColor): MoveToken {
  for (const ym of ['y', "y'", 'y2'] as MoveToken[]) {
    const test = cube.clone();
    test.applyMove(ym);
    const f = test.getCenterColor('F');
    const r = test.getCenterColor('R');
    if ((f === colA && r === colB) || (f === colB && r === colA)) {
      return ym;
    }
  }
  return 'y';
}

function bringTopCornerToUFR(x: number, z: number): MoveToken {
  // U moves (+1,1,-1)[UBR] -> (+1,1,+1)[UFR]? Wait:
  // rotateVec90(x, y, z, 'y', -1) [U]: (x, y, z) -> (-z, y, x)!
  // Check (-1, 1, 1) [UFL]: U -> (-1, 1, -1) [UBL]; U' -> (1, 1, 1) [UFR]!
  // Check (1, 1, -1) [UBR]: U -> (1, 1, 1) [UFR]!
  // Check (-1, 1, -1) [UBL]: U2 -> (1, 1, 1) [UFR]!
  if (x === 1 && z === -1) return 'U';
  if (x === -1 && z === 1) return "U'";
  return 'U2';
}

function nextSecondLayerEdgeStep(cube: CubeModel): PedagogicalHint {
  // Look for a non-yellow edge in top layer (y === +1)
  const topMidEdge = cube.pieces.find(
    (p) =>
      p.type === 'edge' &&
      p.y === 1 &&
      !Object.values(p.stickers).includes('Y') &&
      !Object.values(p.stickers).includes('W')
  );

  if (topMidEdge) {
    const topColor = topMidEdge.stickers.U!;
    const sideFace: FaceName =
      topMidEdge.z === 1 ? 'F' : topMidEdge.x === 1 ? 'R' : topMidEdge.z === -1 ? 'B' : 'L';
    const sideColor = topMidEdge.stickers[sideFace]!;

    // 1. Rotate cube y so `sideColor` center is at Front (+Z)!
    if (cube.getCenterColor('F') !== sideColor) {
      const ym = findYRotationForFront(cube, sideColor);
      return {
        stageTag: 'Stage 4 · 中层四棱',
        title: `转向【${COLOR_META[sideColor].name}色】正面，准备接应中层棱块`,
        detail: `这颗棱块侧面是${COLOR_META[sideColor].name}色，先把${COLOR_META[sideColor].name}色中心转到正前方。`,
        moves: [ym],
        targetPieceIds: [topMidEdge.id],
      };
    }

    // 2. If not yet at UF (0, +1, +1), turn U to align sideColor with Front center (forming T-shape)
    if (!(topMidEdge.x === 0 && topMidEdge.z === 1)) {
      const um = bringTopEdgeToUF(topMidEdge.x, topMidEdge.z);
      return {
        stageTag: 'Stage 4 · 中层四棱',
        title: `拨顶层对准正面${COLOR_META[sideColor].name}色中心（拼出倒 T 字）`,
        detail: '先让棱块侧面颜色与正面中心连成同色柱子，再看顶面颜色决定往左还是往右入槽。',
        moves: [um],
        targetPieceIds: [topMidEdge.id, `C_${sideColor}`],
      };
    }

    // 3. Edge is aligned at UF! Check if topColor goes Right or Left:
    const goesRight = topColor === cube.getCenterColor('R');
    const colDesc = `${COLOR_META[sideColor].name}${COLOR_META[topColor].name}`;
    if (goesRight) {
      return {
        stageTag: 'Stage 4 · 中层四棱',
        title: `【${colDesc}棱】入右槽：先往左躲 → 右手上勾下回 → 转身左手上勾下回`,
        detail: '口诀：先往目标反方向躲一步(U) → 右手打一套上勾下回派白角接应 → 转向右面(y) → 左手打一套上勾下回把两人一起接回家！',
        moves: ['U', 'R', 'U', "R'", "U'", 'y', "L'", "U'", 'L', 'U'],
        targetPieceIds: [topMidEdge.id],
        isTriggerCombo: true,
      };
    } else {
      return {
        stageTag: 'Stage 4 · 中层四棱',
        title: `【${colDesc}棱】入左槽：先往右躲 → 左手上勾下回 → 转身右手上勾下回`,
        detail: '口诀：先往目标反方向躲一步(U\') → 左手打一套上勾下回派白角接应 → 转向左面(y\') → 右手打一套上勾下回把两人一起接回家！',
        moves: ["U'", "L'", "U'", 'L', 'U', "y'", 'R', 'U', "R'", "U'"],
        targetPieceIds: [topMidEdge.id],
        isTriggerCombo: true,
      };
    }
  }

  // Otherwise an unsolved middle edge is trapped in y === 0! Bring an unsolved FR slot to front-right and eject it
  const frEdge = cube.getPieceAt(1, 0, 1);
  const frSolved =
    frEdge.stickers.F === cube.getCenterColor('F') &&
    frEdge.stickers.R === cube.getCenterColor('R');
  if (!frSolved) {
    return {
      stageTag: 'Stage 4 · 中层四棱',
      title: '用双翼连招把卡在右前中槽的错位棱块置换上楼',
      detail: '顶层已没有非黄棱块，说明目标块卡在中层了。对右前槽做一次入槽连招，就能把它顶回顶层！',
      moves: ['R', 'U', "R'", "U'", 'y', "L'", "U'", 'L', 'U'],
      targetPieceIds: [frEdge.id],
      isTriggerCombo: true,
    };
  }

  for (const ym of ['y', "y'", 'y2'] as MoveToken[]) {
    const test = cube.clone();
    test.applyMove(ym);
    const e = test.getPieceAt(1, 0, 1);
    if (e.stickers.F !== test.getCenterColor('F') || e.stickers.R !== test.getCenterColor('R')) {
      return {
        stageTag: 'Stage 4 · 中层四棱',
        title: '转动魔方，把卡住的中层棱块转到右前槽处理',
        detail: '把未对齐的中层槽位放到右前方，准备将它置换到顶层。',
        moves: [ym],
        targetPieceIds: [],
      };
    }
  }

  return {
    stageTag: 'Stage 4 · 中层四棱',
    title: '置换中层棱块',
    detail: '置换右前棱块。',
    moves: ['R', 'U', "R'", "U'", 'y', "L'", "U'", 'L', 'U'],
    targetPieceIds: [],
  };
}

function findYRotationForFront(cube: CubeModel, targetFront: CubeColor): MoveToken {
  for (const ym of ['y', "y'", 'y2'] as MoveToken[]) {
    const test = cube.clone();
    test.applyMove(ym);
    if (test.getCenterColor('F') === targetFront) return ym;
  }
  return 'y';
}

function bringTopEdgeToUF(x: number, z: number): MoveToken {
  // U: (x, y, z) -> (-z, y, x)
  // (1, 1, 0)[UR] --U--> (0, 1, 1)[UF]
  // (-1, 1, 0)[UL] --U'--> (0, 1, 1)[UF]
  // (0, 1, -1)[UB] --U2--> (0, 1, 1)[UF]
  if (x === 1 && z === 0) return 'U';
  if (x === -1 && z === 0) return "U'";
  return 'U2';
}

function nextYellowCrossStep(cube: CubeModel): PedagogicalHint {
  const uf = cube.getPieceAt(0, 1, 1).stickers.U === 'Y';
  const ur = cube.getPieceAt(1, 1, 0).stickers.U === 'Y';
  const ub = cube.getPieceAt(0, 1, -1).stickers.U === 'Y';
  const ul = cube.getPieceAt(-1, 1, 0).stickers.U === 'Y';
  const cnt = [uf, ur, ub, ul].filter(Boolean).length;

  // Dot case (0 yellow edges)
  if (cnt === 0) {
    return {
      stageTag: 'Stage 5 · 顶层黄十字',
      title: '顶面孤点形态：关前门 F → 上勾下回 → 开前门 F\'',
      detail: '顶面只有中心一点黄：关上前门(F)，打一套最熟悉的「上·勾·下·回」，再打开前门(F\')，就能进化出小拐角！',
      moves: ['F', 'R', 'U', "R'", "U'", "F'"],
      targetPieceIds: ['C_Y'],
      isTriggerCombo: true,
    };
  }

  // Line case (opposite two)
  if ((uf && ub) || (ul && ur)) {
    if (uf && ub) {
      return {
        stageTag: 'Stage 5 · 顶层黄十字',
        title: '把黄色竖杠横过来（摆成一字横杠）',
        detail: '记住铁律：黄色一字必须横着摆（左右连线，不能竖着朝自己），再出招才不会退回孤点！',
        moves: ['U'],
        targetPieceIds: ['C_Y'],
      };
    }
    return {
      stageTag: 'Stage 5 · 顶层黄十字',
      title: '一字横杠形态：关前门 F → 上勾下回 → 开前门 F\' 直达黄十字！',
      detail: '横杠摆正后，关门(F) + 一套「上·勾·下·回」 + 开门(F\')，顶面黄色十字一次成型！',
      moves: ['F', 'R', 'U', "R'", "U'", "F'"],
      targetPieceIds: ['C_Y'],
      isTriggerCombo: true,
    };
  }

  // L-shape case (adjacent two): orient to Back + Left (ub && ul = 9 o'clock!)
  if (!(ub && ul)) {
    // Find which U move puts yellow on UB and UL
    for (const um of ['U', "U'", 'U2'] as MoveToken[]) {
      const t = cube.clone();
      t.applyMove(um);
      if (t.getPieceAt(0, 1, -1).stickers.U === 'Y' && t.getPieceAt(-1, 1, 0).stickers.U === 'Y') {
        return {
          stageTag: 'Stage 5 · 顶层黄十字',
          title: '把黄色小拐角拨到左上角（钟表 9 点钟指针方向）',
          detail: '小拐角一头朝后、一头朝左（就像手表 9 点整），接下来才能进化成一字横杠！',
          moves: [um],
          targetPieceIds: ['C_Y'],
        };
      }
    }
  }

  return {
    stageTag: 'Stage 5 · 顶层黄十字',
    title: '九点钟小拐角：关前门 F → 上勾下回 → 开前门 F\'',
    detail: '9 点钟摆好后，关门(F) + 一套「上·勾·下·回」 + 开门(F\')，进化为一字横杠！',
    moves: ['F', 'R', 'U', "R'", "U'", "F'"],
    targetPieceIds: ['C_Y'],
    isTriggerCombo: true,
  };
}

function getAlignedYellowSides(c: CubeModel): FaceName[] {
  const matched: FaceName[] = [];
  for (const side of ['F', 'R', 'B', 'L'] as FaceName[]) {
    const [sx, , sz] = side === 'F' ? [0, 1, 1] : side === 'R' ? [1, 1, 0] : side === 'B' ? [0, 1, -1] : [-1, 1, 0];
    if (c.getPieceAt(sx, 1, sz).stickers[side] === c.getCenterColor(side)) {
      matched.push(side);
    }
  }
  return matched;
}

function nextAlignYellowEdgesStep(cube: CubeModel): PedagogicalHint {
  // 1. Check if a pure U / U' / U2 aligns all 4 sides right now!
  for (const um of ['U', "U'", 'U2'] as MoveToken[]) {
    const t = cube.clone();
    t.applyMove(um);
    if (getAlignedYellowSides(t).length === 4) {
      return {
        stageTag: 'Stage 6 · 顶十字对齐',
        title: '拨动顶层，四面顶棱全部认亲对齐！',
        detail: '四个侧面的颜色顺序已经排好，只需转一下顶层即可全部对准四面中心块。',
        moves: [um],
        targetPieceIds: [],
      };
    }
  }

  // 2. Check current matched count; if < 2, find a U rotation that produces >= 2 matches
  const curMatched = getAlignedYellowSides(cube);
  if (curMatched.length < 2) {
    for (const um of ['U', "U'", 'U2'] as MoveToken[]) {
      const t = cube.clone();
      t.applyMove(um);
      if (getAlignedYellowSides(t).length >= 2) {
        return {
          stageTag: 'Stage 6 · 顶十字对齐',
          title: '先转动顶层，总是能找到至少 2 个对齐的侧面棱块',
          detail: '数学定理保证：顶面黄十字总能通过转顶层让至少两面对准中心色！先转出来看看是相邻还是相对。',
          moves: [um],
          targetPieceIds: [],
        };
      }
    }
  }

  // 3. Now curMatched.length === 2: check if opposite (F&B or L&R) or adjacent!
  const isOpposite =
    (curMatched.includes('F') && curMatched.includes('B')) ||
    (curMatched.includes('L') && curMatched.includes('R'));

  if (isOpposite) {
    return {
      stageTag: 'Stage 6 · 顶十字对齐',
      title: '两面相对对齐：打一套「小鱼公式」转化为相邻对齐',
      detail: '相对两面对齐时，任意角度打一套小鱼公式（上·勾·下·勾·上·勾勾·下），就能变成相邻两面对齐！',
      moves: ['R', 'U', "R'", 'U', 'R', 'U2', "R'"],
      targetPieceIds: [],
    };
  }

  // Adjacent! Test which orientation lets (R U R' U R U2 R') + optional U solve all 4 top edges!
  for (const ym of [null, 'y', "y'", 'y2'] as Array<MoveToken | null>) {
    const t = cube.clone();
    if (ym) t.applyMove(ym);
    t.applyFormula(['R', 'U', "R'", 'U', 'R', 'U2', "R'"]);
    for (const postU of [null, 'U', "U'", 'U2'] as Array<MoveToken | null>) {
      const t2 = t.clone();
      if (postU) t2.applyMove(postU);
      if (getAlignedYellowSides(t2).length === 4) {
        if (ym) {
          return {
            stageTag: 'Stage 6 · 顶十字对齐',
            title: '转动魔方摆好「小鱼公式」起手方位（已对齐两面放后与右）',
            detail: '把已经对准中心色的相邻两面放到标准的右后保护位，准备施展小鱼公式换好剩余两棱！',
            moves: [ym],
            targetPieceIds: [],
          };
        }
        const suneMoves: MoveToken[] = ['R', 'U', "R'", 'U', 'R', 'U2', "R'"];
        if (postU) suneMoves.push(postU);
        return {
          stageTag: 'Stage 6 · 顶十字对齐',
          title: '施展「小鱼公式」四面顶棱全部认亲归位！',
          detail: '口诀：上(R) · 勾(U) · 下(R\') · 勾(U) · 上(R) · 勾两下(U2) · 下(R\')，一举对齐四面顶棱！',
          moves: suneMoves,
          targetPieceIds: [],
        };
      }
    }
  }

  return {
    stageTag: 'Stage 6 · 顶十字对齐',
    title: '施展「小鱼公式」调整顶棱顺序',
    detail: '用小鱼公式交换相邻顶棱。',
    moves: ['R', 'U', "R'", 'U', 'R', 'U2', "R'"],
    targetPieceIds: [],
  };
}

function isTopCornerSeatedAt(c: CubeModel, x: number, z: number, f1: FaceName, f2: FaceName): boolean {
  const p = c.getPieceAt(x, 1, z);
  const cols = Object.values(p.stickers) as CubeColor[];
  return (
    cols.includes('Y') &&
    cols.includes(c.getCenterColor(f1)) &&
    cols.includes(c.getCenterColor(f2))
  );
}

function areAllTopCornersSeated(c: CubeModel): boolean {
  return (
    isTopCornerSeatedAt(c, 1, 1, 'F', 'R') &&
    isTopCornerSeatedAt(c, -1, 1, 'F', 'L') &&
    isTopCornerSeatedAt(c, -1, -1, 'B', 'L') &&
    isTopCornerSeatedAt(c, 1, -1, 'B', 'R')
  );
}

function nextSeatTopCornersStep(cube: CubeModel): PedagogicalHint {
  // Niklas: U R U' L' U R' U' L keeps UFR (+1, +1, +1) seated and cycles the other 3 top corners!
  if (isTopCornerSeatedAt(cube, 1, 1, 'F', 'R')) {
    const anchor = cube.getPieceAt(1, 1, 1);
    return {
      stageTag: 'Stage 7a · 顶角找座位',
      title: '锁死右前对位角，左右交替连招轮换其余三角座位',
      detail: '右前角已经坐对位置了（颜色翻没翻正先不管）！打「勾·右上·回·左上 · 勾·右下·回·左下」让其余三个角轮换找座位。',
      moves: ['U', 'R', "U'", "L'", 'U', "R'", "U'", 'L'],
      targetPieceIds: [anchor.id],
    };
  }

  // Check if another corner is seated; if so rotate y to put it at UFR!
  for (const ym of ['y', "y'", 'y2'] as MoveToken[]) {
    const t = cube.clone();
    testApply(t, ym);
    if (isTopCornerSeatedAt(t, 1, 1, 'F', 'R')) {
      return {
        stageTag: 'Stage 7a · 顶角找座位',
        title: '把唯一坐对座位的顶角转到【右前上方】当定锚点',
        detail: '观察四个顶角的三色是否与周围三个中心色一致，把坐对的那颗放到右前上方保护起来。',
        moves: [ym],
        targetPieceIds: [],
      };
    }
  }

  // 0 corners seated: run Niklas once to seat at least 1 corner
  return {
    stageTag: 'Stage 7a · 顶角找座位',
    title: '四角全错位：先打一套左右换角连招造出一颗定锚角',
    detail: '当前四个角都没坐对座位，任意方向打一套「勾·右上·回·左上 · 勾·右下·回·左下」就会出现一颗坐对的角！',
    moves: ['U', 'R', "U'", "L'", 'U', "R'", "U'", 'L'],
    targetPieceIds: [],
  };
}

function testApply(c: CubeModel, m: MoveToken): void {
  c.applyMove(m);
}

function getUnsolvedYellowCornerIds(c: CubeModel): string[] {
  return c.pieces
    .filter((p) => p.type === 'corner' && Object.values(p.stickers).includes('Y'))
    .map((p) => p.id);
}

/**
 * When cube is inverted (White center on U, Yellow center on D) during Stage 7b:
 * verify that the 4 yellow corners are seated on D AND that executing the Stage 7b
 * inverted twist sequence actually resolves the entire cube (including upper two layers!).
 */
function isReadyForInvertedFinalTwist(c: CubeModel): boolean {
  if (c.getCenterColor('U') !== 'W' || c.getCenterColor('D') !== 'Y') return false;
  // All 4 yellow edges must be on D with D === 'Y'
  for (const [x, z] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    if (c.getPieceAt(x, -1, z).stickers.D !== 'Y') return false;
  }
  // All 4 corners on D (y === -1) must contain 'Y' and match adjacent D-edge side colors!
  const cornerChecks: Array<[number, number, [number, number, FaceName], [number, number, FaceName]]> = [
    [1, 1, [0, 1, 'F'], [1, 0, 'R']],
    [-1, 1, [0, 1, 'F'], [-1, 0, 'L']],
    [-1, -1, [0, -1, 'B'], [-1, 0, 'L']],
    [1, -1, [0, -1, 'B'], [1, 0, 'R']],
  ];
  for (const [cx, cz, [e1x, e1z, f1], [e2x, e2z, f2]] of cornerChecks) {
    const cornerCols = Object.values(c.getPieceAt(cx, -1, cz).stickers) as CubeColor[];
    const col1 = c.getPieceAt(e1x, -1, e1z).stickers[f1]!;
    const col2 = c.getPieceAt(e2x, -1, e2z).stickers[f2]!;
    if (!cornerCols.includes('Y') || !cornerCols.includes(col1) || !cornerCols.includes(col2)) {
      return false;
    }
  }

  // Simulation proof: confirm the upper two layers are genuinely solved (or in a valid mid-twist cycle)
  // so that Stage 7b moves will 100% converge to a fully solved cube!
  const sim = c.clone();
  for (let step = 0; step < 16; step++) {
    if (sim.isSolved()) return true;
    const hint = nextInvertedFinalTwistStep(sim);
    if (hint.moves.length === 0) break;
    sim.applyFormula(hint.moves);
  }
  return sim.isSolved();
}

function nextInvertedFinalTwistStep(cube: CubeModel): PedagogicalHint {
  // Check if any bottom corner (y === -1) still doesn't have Yellow facing D (-Y)
  const unoriented = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ].filter(([x, z]) => cube.getPieceAt(x, -1, z).stickers.D !== 'Y');

  if (unoriented.length > 0) {
    // Is Front-Right-Bottom (+1, -1, +1) currently unoriented?
    const dfr = cube.getPieceAt(1, -1, 1);
    if (dfr.stickers.D !== 'Y') {
      return {
        stageTag: 'Stage 7b · 终局翻角绝杀',
        title: '锁死正面！连打 2 套右手「上·勾·下·回」翻动右下黄角',
        detail:
          '⚠️ 铁律：上半截白色暂时散开是完全正常的！千万别转整颗魔方，在右前工位每次打 2 套「上·勾·下·回」（第4拍『回』绝不能漏！），直到这颗角黄色朝下！',
        moves: ['R', 'U', "R'", "U'", 'R', 'U', "R'", "U'"],
        targetPieceIds: [dfr.id],
        isTriggerCombo: true,
      };
    }

    // Otherwise turn D / D' / D2 ONLY to bring the next unoriented corner into (+1, -1, +1)!
    for (const dm of ['D', "D'", 'D2'] as MoveToken[]) {
      const t = cube.clone();
      t.applyMove(dm);
      if (t.getPieceAt(1, -1, 1).stickers.D !== 'Y') {
        return {
          stageTag: 'Stage 7b · 终局翻角绝杀',
          title: '⚠️ 绝不转整颗魔方！只拨底盘把下一颗未翻正黄角转到右下工位',
          detail: '上半截现在处于群论借道态，只要正面不动、只拨底层换下一颗歪角过来，最后一拍上半截就会瞬间奇迹复原！',
          moves: [dm],
          targetPieceIds: [t.getPieceAt(1, -1, 1).id],
        };
      }
    }
  }

  // All 4 yellow corners have D === 'Y'! Upper two layers have automatically restored! Just align D!
  for (const dm of ['D', "D'", 'D2'] as MoveToken[]) {
    const t = cube.clone();
    t.applyMove(dm);
    if (t.isSolved()) {
      return {
        stageTag: 'Stage 7b · 奇迹合拢',
        title: '拨正底盘最后一步 —— 六面彻底还原！',
        detail: '上半截已随第 6 次周期完美自动闭合，对齐底面颜色即可通关！',
        moves: [dm],
        targetPieceIds: [],
      };
    }
  }

  return {
    stageTag: 'Stage 7b · 奇迹合拢',
    title: '还原完成',
    detail: '恭喜通关！',
    moves: [],
    targetPieceIds: [],
  };
}

// ============================================================================
// Lightweight Bounded BFS Helper (Depth <= 3)
// ============================================================================

function bfsFindMoves(
  start: CubeModel,
  maxDepth: number,
  pool: MoveToken[],
  predicate: (c: CubeModel) => boolean
): MoveToken[] {
  for (let depth = 1; depth <= maxDepth; depth++) {
    const found = dfs(start, depth, [], pool, predicate);
    if (found) return found;
  }
  return ['U'];
}

function dfs(
  cur: CubeModel,
  rem: number,
  path: MoveToken[],
  pool: MoveToken[],
  predicate: (c: CubeModel) => boolean
): MoveToken[] | null {
  if (rem === 0) {
    return predicate(cur) ? path : null;
  }
  const prevFace = path.length > 0 ? path[path.length - 1][0] : '';
  for (const mv of pool) {
    if (mv[0] === prevFace) continue;
    const next = cur.clone();
    next.applyMove(mv);
    path.push(mv);
    const res = dfs(next, rem - 1, path, pool, predicate);
    if (res) return res.slice();
    path.pop();
  }
  return null;
}
