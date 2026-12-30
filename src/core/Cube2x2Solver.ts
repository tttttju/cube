import { COLOR_META } from './CubeModel.ts';
import type { CubeColor, FaceName } from './CubeModel.ts';
import { MultiCubeModel } from './MultiCubeModel.ts';
import type { MultiMoveToken } from './MultiCubeModel.ts';

export type Goal2x2 = 'first_layer_2x2' | 'full_solve_2x2';

export interface Hint2x2 {
  stageTag: string;
  title: string;
  detail: string;
  moves: MultiMoveToken[];
  targetPieceIds: string[];
}

/**
 * Deduce the canonical 6-face reference color scheme implied by an anchored DFL (-1, -1, +1) corner
 * whose D sticker is 'W'!
 * On standard WCA cube with D = 'W' and U = 'Y':
 * Looking from above (+Y), clockwise order around sides F -> L -> B -> R is:
 * Default: F='G', R='O', B='B', L='R' -> ring [F, R, B, L] = ['G', 'O', 'B', 'R']!
 */
const W_BOTTOM_F_R_B_L_RING: CubeColor[] = ['G', 'O', 'B', 'R'];

export function deduce2x2ReferenceFromDFL(cube: MultiCubeModel): Record<FaceName, CubeColor> | null {
  const dfl = cube.getPieceAt(-1, -1, 1);
  if (dfl.stickers.D !== 'W') return null;
  const fCol = dfl.stickers.F!;
  const idx = W_BOTTOM_F_R_B_L_RING.indexOf(fCol);
  if (idx === -1) return null;
  return {
    U: 'Y',
    D: 'W',
    F: W_BOTTOM_F_R_B_L_RING[idx],
    R: W_BOTTOM_F_R_B_L_RING[(idx + 1) % 4],
    B: W_BOTTOM_F_R_B_L_RING[(idx + 2) % 4],
    L: W_BOTTOM_F_R_B_L_RING[(idx + 3) % 4],
  };
}

export function evaluate2x2Stages(cube: MultiCubeModel): {
  anchorReady: boolean;
  bottomWhiteSolvedCount: number;
  isFirstLayerSolved: boolean;
  isFullSolved: boolean;
} {
  if (cube.isSolved()) {
    return {
      anchorReady: true,
      bottomWhiteSolvedCount: 4,
      isFirstLayerSolved: true,
      isFullSolved: true,
    };
  }

  // Deduce best consistent bottom reference from ANY bottom corner with D==='W' (not just DFL!)
  const ref = deduceBestBottomReference(cube);
  if (!ref) {
    return {
      anchorReady: false,
      bottomWhiteSolvedCount: 0,
      isFirstLayerSolved: isBottomLayerUniformAndSideMatched(cube, 'W'),
      isFullSolved: false,
    };
  }

  let count = 0;
  const slots: Array<[number, number, FaceName, FaceName]> = [
    [-1, 1, 'F', 'L'],
    [1, 1, 'F', 'R'],
    [1, -1, 'B', 'R'],
    [-1, -1, 'B', 'L'],
  ];
  for (const [x, z, f1, f2] of slots) {
    const p = cube.getPieceAt(x, -1, z);
    if (p.stickers.D === 'W' && p.stickers[f1] === ref[f1] && p.stickers[f2] === ref[f2]) {
      count++;
    }
  }

  return {
    anchorReady: true,
    bottomWhiteSolvedCount: count,
    isFirstLayerSolved: count === 4,
    isFullSolved: cube.isSolved(),
  };
}

function isBottomLayerUniformAndSideMatched(cube: MultiCubeModel, targetCol: CubeColor): boolean {
  const fl = cube.toFacelets();
  // Check D face
  if (fl.D.every((c) => c === targetCol)) {
    return (
      fl.F[2] === fl.F[3] &&
      fl.R[2] === fl.R[3] &&
      fl.B[2] === fl.B[3] &&
      fl.L[2] === fl.L[3]
    );
  }
  return false;
}

/**
 * 100% Human-Pedagogy Step Solver for 2x2x2 Pocket Cube!
 * Uses ZERO new formulas beyond our 3x3 curriculum:
 * 1. Anchor Captain White Corner at DFL (-1, -1, +1)
 * 2. Solve 3 Neighbor White Corners using Right-Hand "上·勾·下·回" (R U R' U')
 * 3. Seat Top 4 Yellow Corners with Niklas (U R U' L' U R' U' L)
 * 4. Invert z2 & twist yellow corners with (R U R' U')^2 + D!
 */
export function getNext2x2PedagogicalHint(
  cube: MultiCubeModel,
  goal: Goal2x2 = 'full_solve_2x2'
): Hint2x2 | null {
  if (goal === 'full_solve_2x2' && cube.isSolved()) return null;
  if (goal === 'first_layer_2x2' && isBottomLayerUniformAndSideMatched(cube, 'W')) return null;

  // Check if we are currently in inverted final twist stage (White top layer intact, Yellow corners on D!)
  if (goal === 'full_solve_2x2' && isReadyFor2x2InvertedTwist(cube)) {
    return next2x2InvertedTwistStep(cube);
  }

  // Step 1: Ensure at least ONE white corner has D === 'W' on the bottom layer to act as Captain Anchor!
  const ref = deduceBestBottomReference(cube);

  if (!ref) {
    // Check if whole-cube x / x' / z / z' / z2 puts a white sticker onto D immediately!
    for (const rot of ['x', "x'", 'x2', 'z', "z'", 'z2'] as MultiMoveToken[]) {
      const t = cube.clone();
      t.applyMove(rot);
      const nextRef = deduceBestBottomReference(t);
      if (nextRef) {
        return {
          stageTag: '2阶 Stage 1 · 定锚队长',
          title: '翻转整颗魔方，让第一颗白角白色朝下当“定锚队长”',
          detail: '二阶没有中心块！先翻转魔方让任意一颗白角的白色面朝底，其余三颗白角都按它的侧面颜色认亲！',
          moves: [rot],
          targetPieceIds: [],
        };
      }
    }

    const seq = find2MoveAnchor(cube);
    return {
      stageTag: '2阶 Stage 1 · 定锚队长',
      title: '摆正第一颗白角白色朝下作为底层基准锚点',
      detail: '把第一颗白色角块转到底面（白色朝下），作为整层配色的坐标队长。',
      moves: seq,
      targetPieceIds: [],
    };
  }

  // Step 2: At least one bottom corner is anchored! Solve remaining 3 bottom white corners!
  if (!isBottomLayerUniformAndSideMatched(cube, 'W')) {
    return next2x2FirstLayerCornerStep(cube);
  }

  if (goal === 'first_layer_2x2') return null;

  // Step 3: White bottom layer is 100% solved! Align & seat top 4 Yellow corners!
  if (!areAll2x2TopCornersSeated(cube, ref)) {
    return next2x2SeatTopCornersStep(cube, ref);
  }

  // Step 4: Top 4 corners are seated! Flip z2 to White-Top Yellow-Bottom for final twist!
  return {
    stageTag: '2阶 Stage 2 · 倒置绝杀',
    title: '四角全部坐对座位！上下倒置（z2）准备翻黄绝杀',
    detail: '和三阶终局一模一样：白顶黄底倒置后，锁死正面只拨底盘 D + 连打右手「上·勾·下·回」！',
    moves: ['z2'],
    targetPieceIds: [],
  };
}

export function solve2x2WithPedagogy(
  initial: MultiCubeModel,
  goal: Goal2x2 = 'full_solve_2x2',
  maxHints = 80
): { solved: boolean; hints: Hint2x2[]; totalMoves: number } {
  const sim = initial.clone();
  const hints: Hint2x2[] = [];
  let totalMoves = 0;

  for (let i = 0; i < maxHints; i++) {
    const h = getNext2x2PedagogicalHint(sim, goal);
    if (!h || h.moves.length === 0) break;
    sim.applyFormula(h.moves);
    hints.push(h);
    totalMoves += h.moves.length;
  }

  const ok = getNext2x2PedagogicalHint(sim, goal) === null;
  return { solved: ok, hints, totalMoves };
}

function find2MoveAnchor(cube: MultiCubeModel): MultiMoveToken[] {
  const rots: MultiMoveToken[] = ['x', "x'", 'x2', 'y', "y'", 'y2', 'z', "z'", 'z2'];
  for (const r1 of rots) {
    for (const r2 of rots) {
      const t = cube.clone();
      t.applyMove(r1);
      t.applyMove(r2);
      if (t.getPieceAt(-1, -1, 1).stickers.D === 'W') return [r1, r2];
    }
  }
  return ['x'];
}

function findSolvedWhiteBottomCorner(cube: MultiCubeModel): { x: number; z: number } | null {
  for (const [x, z] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) {
    if (cube.getPieceAt(x, -1, z).stickers.D === 'W') return { x, z };
  }
  return null;
}

function next2x2FirstLayerCornerStep(cube: MultiCubeModel): Hint2x2 {
  // Always deduce the global reference scheme from ANY solved anchor corner, or track the captain corner!
  // Wait: if we rotate `y` to work on other slots, DFL changes!
  // How do we keep the SAME captain reference across `y` rotations?!
  // Look: find the bottom corner with `D === 'W'` that is part of the largest mutually-consistent bottom group!
  const ref = deduceBestBottomReference(cube)!;

  const isDFRSolved = (): boolean => {
    const p = cube.getPieceAt(1, -1, 1);
    return p.stickers.D === 'W' && p.stickers.F === ref.F && p.stickers.R === ref.R;
  };

  // 1. Check if target corner for current DFR ('W', ref.F, ref.R) is already at (+1, +1, +1) or (+1, -1, +1) unsolved!
  const targetId = `K_${['W', ref.F, ref.R].sort().join('')}`;
  const targetPiece = cube.pieces.find((p) => p.id === targetId)!;

  if (targetPiece.x === 1 && targetPiece.z === 1 && !isDFRSolved()) {
    const desc = `白${COLOR_META[ref.F].name}${COLOR_META[ref.R].name}`;
    return {
      stageTag: '2阶 Stage 1 · 邻居认亲',
      title: `打右手「上·勾·下·回」送邻居【${desc}角】入右前底槽`,
      detail: '对照左前邻居侧面的颜色，用最熟悉的右手「上·勾·下·回」（1/3/5 套）让它白色朝下、侧面同色相连！',
      moves: ['R', 'U', "R'", "U'"],
      targetPieceIds: [targetId],
    };
  }

  // 2. Look for ANY unsolved white corner in top layer (y === +1)!
  const topWhite = cube.pieces.find(
    (p) => p.y === 1 && Object.values(p.stickers).includes('W')
  );

  if (topWhite) {
    const sideCols: CubeColor[] = (Object.values(topWhite.stickers) as CubeColor[]).filter(
      (c) => c !== 'W'
    );
    if (!(sideCols.includes(ref.F) && sideCols.includes(ref.R))) {
      // Rotate whole cube y so this piece's home slot moves to DFR!
      for (const ym of ['y', "y'", 'y2'] as MultiMoveToken[]) {
        const t = cube.clone();
        t.applyMove(ym);
        const nextRef = deduceBestBottomReference(t)!;
        if (sideCols.includes(nextRef.F) && sideCols.includes(nextRef.R)) {
          const desc = `白${COLOR_META[sideCols[0]].name}${COLOR_META[sideCols[1]].name}`;
          return {
            stageTag: '2阶 Stage 1 · 邻居认亲',
            title: `转动整颗魔方，把【${desc}角】的空位转到右前工位`,
            detail: `看底层已拼好白角的侧面颜色，把需要【${COLOR_META[sideCols[0]].name}+${COLOR_META[sideCols[1]].name}】的空槽转到右前方。`,
            moves: [ym],
            targetPieceIds: [topWhite.id],
          };
        }
      }
    }

    // Home slot IS at DFR! Turn U to bring topWhite above DFR (+1, +1, +1)
    const um: MultiMoveToken =
      topWhite.x === 1 && topWhite.z === -1
        ? 'U'
        : topWhite.x === -1 && topWhite.z === 1
          ? "U'"
          : 'U2';
    return {
      stageTag: '2阶 Stage 1 · 邻居认亲',
      title: '拨顶层把目标白角移到右前工位正上方',
      detail: '先移到自家槽位楼顶，再出右手「上·勾·下·回」。',
      moves: [um],
      targetPieceIds: [topWhite.id],
    };
  }

  // 3. Remaining unsolved white corner is trapped in a wrong/twisted bottom slot!
  if (!isDFRSolved()) {
    const trapped = cube.getPieceAt(1, -1, 1);
    return {
      stageTag: '2阶 Stage 1 · 邻居认亲',
      title: '打一套「上·勾·下·回」把错位底角顶上二楼',
      detail: '这颗白角放错了邻居位置（或颜色翻反），打一套右手「上·勾·下·回」救它上顶层！',
      moves: ['R', 'U', "R'", "U'"],
      targetPieceIds: [trapped.id],
    };
  }

  for (const ym of ['y', "y'", 'y2'] as MultiMoveToken[]) {
    const t = cube.clone();
    t.applyMove(ym);
    const nextRef = deduceBestBottomReference(t)!;
    const p = t.getPieceAt(1, -1, 1);
    if (!(p.stickers.D === 'W' && p.stickers.F === nextRef.F && p.stickers.R === nextRef.R)) {
      return {
        stageTag: '2阶 Stage 1 · 邻居认亲',
        title: '转动魔方，把未对好的底角转到右前工位',
        detail: '把未归位的底角转到右前方处理。',
        moves: [ym],
        targetPieceIds: [],
      };
    }
  }

  const fallbackAnchor = findSolvedWhiteBottomCorner(cube);
  return {
    stageTag: '2阶 Stage 1 · 邻居认亲',
    title: '用上勾下回调整底角',
    detail: '调整右前底角。',
    moves: fallbackAnchor ? ['R', 'U', "R'", "U'"] : ['y'],
    targetPieceIds: [],
  };
}

/**
 * Finds the reference color scheme among currently D==='W' bottom corners that agrees with the maximum number
 * of already-solved bottom corners (breaking ties consistently by preferring lowest piece ID so the captain never drifts!).
 */
function deduceBestBottomReference(cube: MultiCubeModel): Record<FaceName, CubeColor> | null {
  const slots: Array<[number, number, FaceName, number]> = [
    [-1, 1, 'F', 0],  // DFL: F sticker is ring[idx]
    [1, 1, 'R', 1],   // DFR: R sticker is ring[idx + 1]
    [1, -1, 'B', 2],  // DBR: B sticker is ring[idx + 2]
    [-1, -1, 'L', 3], // DBL: L sticker is ring[idx + 3]
  ];

  let bestScheme: Record<FaceName, CubeColor> | null = null;
  let bestScore = -1;
  let bestCaptainId = 'ZZZZ';

  for (const [x, z, face, offset] of slots) {
    const p = cube.getPieceAt(x, -1, z);
    if (p.stickers.D !== 'W') continue;
    const col = p.stickers[face]!;
    const ringPos = W_BOTTOM_F_R_B_L_RING.indexOf(col);
    if (ringPos === -1) continue;
    const baseIdx = (ringPos - offset + 4) % 4;
    const scheme: Record<FaceName, CubeColor> = {
      U: 'Y',
      D: 'W',
      F: W_BOTTOM_F_R_B_L_RING[baseIdx],
      R: W_BOTTOM_F_R_B_L_RING[(baseIdx + 1) % 4],
      B: W_BOTTOM_F_R_B_L_RING[(baseIdx + 2) % 4],
      L: W_BOTTOM_F_R_B_L_RING[(baseIdx + 3) % 4],
    };

    // Count how many bottom corners match `scheme`
    let score = 0;
    const checkPairs: Array<[number, number, FaceName, FaceName]> = [
      [-1, 1, 'F', 'L'],
      [1, 1, 'F', 'R'],
      [1, -1, 'B', 'R'],
      [-1, -1, 'B', 'L'],
    ];
    for (const [cx, cz, f1, f2] of checkPairs) {
      const cp = cube.getPieceAt(cx, -1, cz);
      if (cp.stickers.D === 'W' && cp.stickers[f1] === scheme[f1] && cp.stickers[f2] === scheme[f2]) {
        score++;
      }
    }

    if (score > bestScore || (score === bestScore && p.id < bestCaptainId)) {
      bestScore = score;
      bestScheme = scheme;
      bestCaptainId = p.id;
    }
  }

  return bestScheme;
}

function countSeatedTopCorners2x2(cube: MultiCubeModel, ref: Record<FaceName, CubeColor>): number {
  const slots: Array<[number, number, FaceName, FaceName]> = [
    [1, 1, 'F', 'R'],
    [-1, 1, 'F', 'L'],
    [-1, -1, 'B', 'L'],
    [1, -1, 'B', 'R'],
  ];
  let cnt = 0;
  for (const [x, z, f1, f2] of slots) {
    const cols = Object.values(cube.getPieceAt(x, 1, z).stickers) as CubeColor[];
    if (cols.includes('Y') && cols.includes(ref[f1]) && cols.includes(ref[f2])) cnt++;
  }
  return cnt;
}

function areAll2x2TopCornersSeated(cube: MultiCubeModel, ref: Record<FaceName, CubeColor>): boolean {
  return countSeatedTopCorners2x2(cube, ref) === 4;
}

function next2x2SeatTopCornersStep(cube: MultiCubeModel, ref: Record<FaceName, CubeColor>): Hint2x2 {
  // 1. Check if turning U / U' / U2 seats ALL 4 top corners immediately! (Very common on 2x2!)
  for (const um of ['U', "U'", 'U2'] as MultiMoveToken[]) {
    const t = cube.clone();
    t.applyMove(um);
    if (areAll2x2TopCornersSeated(t, ref)) {
      return {
        stageTag: '2阶 Stage 2 · 顶角对位',
        title: '拨一下顶层，四颗黄角全部坐回自家座位！',
        detail: '二阶没有顶棱束缚，很多时候转一下顶层就能让四颗黄角的颜色全部对上底层四面！',
        moves: [um],
        targetPieceIds: [],
      };
    }
  }

  // 2. On 2x2, since there are no centers/edges on U, turning U ALWAYS allows seating AT LEAST 1 corner,
  // and notice: on 2x2, if EXACTLY 2 adjacent corners are swapped (diagonal or adjacent swap on 2x2!),
  // turning U can turn "2 seated" into "1 seated", and Niklas (3-cycle) from "1 seated" solves all 4!!
  // Wait: verify that! On 2x2, a 2-corner swap has odd corner parity; adding a single 90-degree U turn
  // (which is a 4-cycle of corners = ODD permutation!) changes odd corner parity to EVEN corner parity (a 3-cycle, which has 1 fixed corner + 3 cycling corners)!!
  // THAT'S A HUGE GROUP THEORY INSIGHT FOR 2x2:
  // If `seatedCount === 2` (2 swapped, 2 fixed => odd permutation!), a single `U` turn converts it to an EVEN permutation (`1` seated or `4` seated) that Niklas solves in 1 or 2 cycles!!
  const curSeated = countSeatedTopCorners2x2(cube, ref);
  if (curSeated !== 1) {
    for (const um of ['U', "U'", 'U2'] as MultiMoveToken[]) {
      const t = cube.clone();
      t.applyMove(um);
      if (countSeatedTopCorners2x2(t, ref) === 1) {
        return {
          stageTag: '2阶 Stage 2 · 顶角对位',
          title: '先拨顶层调出「1 颗定锚对位角 + 3 颗待轮换角」',
          detail: '二阶秘籍：如果发现只有 2 颗角对上位置（两角互换），只需转一下顶层，就会变成标准的“1 对 3 轮换”形态！',
          moves: [um],
          targetPieceIds: [],
        };
      }
    }
  }

  // Now curSeated === 1 (or 0 -> run Niklas once!). Put the 1 seated corner at UFR (+1, +1, +1)!
  const ufrCols = Object.values(cube.getPieceAt(1, 1, 1).stickers) as CubeColor[];
  const ufrSeated = ufrCols.includes('Y') && ufrCols.includes(ref.F) && ufrCols.includes(ref.R);

  if (!ufrSeated && curSeated === 1) {
    for (const ym of ['y', "y'", 'y2'] as MultiMoveToken[]) {
      const t = cube.clone();
      t.applyMove(ym);
      const tRef = deduceBestBottomReference(t)!;
      const cols = Object.values(t.getPieceAt(1, 1, 1).stickers) as CubeColor[];
      if (cols.includes('Y') && cols.includes(tRef.F) && cols.includes(tRef.R)) {
        return {
          stageTag: '2阶 Stage 2 · 顶角对位',
          title: '把唯一坐对座位的黄角转到【右前上方】保护起来',
          detail: '和三阶完全相同：对位角放右前上方，准备轮换其余三角！',
          moves: [ym],
          targetPieceIds: [t.getPieceAt(1, 1, 1).id],
        };
      }
    }
  }

  return {
    stageTag: '2阶 Stage 2 · 顶角对位',
    title: '施展左右交替换角连招：勾·右上·回·左上 · 勾·右下·回·左下',
    detail: '保护右前对位角不动，让另外三颗顶角顺次轮换找回各自座位！',
    moves: ['U', 'R', "U'", "L'", 'U', "R'", "U'", 'L'],
    targetPieceIds: [],
  };
}

function isReadyFor2x2InvertedTwist(cube: MultiCubeModel): boolean {
  // Check if all 4 bottom corners (y === -1) contain 'Y' and match cyclic order around D='Y'!
  const bottomSlots: Array<[number, number]> = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  for (const [x, z] of bottomSlots) {
    if (!Object.values(cube.getPieceAt(x, -1, z).stickers).includes('Y')) return false;
  }
  // And top 4 corners must contain 'W'
  for (const [x, z] of bottomSlots) {
    if (!Object.values(cube.getPieceAt(x, 1, z).stickers).includes('W')) return false;
  }
  // Verify cyclic order of bottom 4 yellow corners matches WCA ring around D='Y' (when U='W', D='Y': ring F->R->B->L is G -> R -> B -> O!)
  const Y_BOTTOM_F_R_B_L: CubeColor[] = ['G', 'R', 'B', 'O'];
  const getSidePair = (x: number, z: number): CubeColor[] =>
    (Object.values(cube.getPieceAt(x, -1, z).stickers) as CubeColor[]).filter((c) => c !== 'Y');

  for (let shift = 0; shift < 4; shift++) {
    const f = Y_BOTTOM_F_R_B_L[shift];
    const r = Y_BOTTOM_F_R_B_L[(shift + 1) % 4];
    const b = Y_BOTTOM_F_R_B_L[(shift + 2) % 4];
    const l = Y_BOTTOM_F_R_B_L[(shift + 3) % 4];
    const ok =
      getSidePair(1, 1).includes(f) && getSidePair(1, 1).includes(r) &&
      getSidePair(1, -1).includes(b) && getSidePair(1, -1).includes(r) &&
      getSidePair(-1, -1).includes(b) && getSidePair(-1, -1).includes(l) &&
      getSidePair(-1, 1).includes(f) && getSidePair(-1, 1).includes(l);
    if (ok) {
      // Simulation proof: confirm the top White layer is genuinely solved (or in a valid mid-twist cycle)
      // so the inverted twist sequence will 100% converge to a solved 2x2 cube!
      const sim = cube.clone();
      for (let step = 0; step < 16; step++) {
        if (sim.isSolved()) return true;
        const hint = next2x2InvertedTwistStep(sim);
        if (hint.moves.length === 0) break;
        sim.applyFormula(hint.moves);
      }
      return sim.isSolved();
    }
  }
  return false;
}

function next2x2InvertedTwistStep(cube: MultiCubeModel): Hint2x2 {
  const unoriented = [[1, 1], [-1, 1], [-1, -1], [1, -1]].filter(
    ([x, z]) => cube.getPieceAt(x, -1, z).stickers.D !== 'Y'
  );

  if (unoriented.length > 0) {
    const dfr = cube.getPieceAt(1, -1, 1);
    if (dfr.stickers.D !== 'Y') {
      return {
        stageTag: '2阶 Stage 2 · 倒置绝杀',
        title: '锁死正面！连打 2 套右手「上·勾·下·回」翻正右下黄角',
        detail: '⚠️ 铁律：顶层白色暂时散开别慌！在右前工位打 2 套「上·勾·下·回」，直到右下角黄色朝底！',
        moves: ['R', 'U', "R'", "U'", 'R', 'U', "R'", "U'"],
        targetPieceIds: [dfr.id],
      };
    }

    for (const dm of ['D', "D'", 'D2'] as MultiMoveToken[]) {
      const t = cube.clone();
      t.applyMove(dm);
      if (t.getPieceAt(1, -1, 1).stickers.D !== 'Y') {
        return {
          stageTag: '2阶 Stage 2 · 倒置绝杀',
          title: '⚠️ 只拨底盘 D！把下一颗未翻黄的底角转到右下工位',
          detail: '绝不转动整颗魔方！只拨底层换下一颗歪角过来，翻完最后一颗顶层白色会自动奇迹闭合！',
          moves: [dm],
          targetPieceIds: [t.getPieceAt(1, -1, 1).id],
        };
      }
    }
  }

  for (const dm of ['D', "D'", 'D2'] as MultiMoveToken[]) {
    const t = cube.clone();
    t.applyMove(dm);
    if (t.isSolved()) {
      return {
        stageTag: '2阶 Stage 2 · 奇迹合拢',
        title: '拨正底盘最后一步 —— 二阶六面完美还原！',
        detail: '白色顶层已随周期自动复原，对齐上下两层颜色即可通关！',
        moves: [dm],
        targetPieceIds: [],
      };
    }
  }

  return {
    stageTag: '2阶通关',
    title: '还原完成',
    detail: '恭喜完成二阶还原！',
    moves: [],
    targetPieceIds: [],
  };
}
