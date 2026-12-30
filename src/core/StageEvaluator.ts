import { CubeModel } from './CubeModel.ts';
import type { CubeColor, FaceName } from './CubeModel.ts';

export interface CubeStageReport {
  /** Number of white edges on Yellow top face with White facing +Y (0..4) */
  daisyCount: number;
  isDaisyReady: boolean;
  /** Number of white cross edges solved & side-aligned around White center (0..4) */
  whiteCrossCount: number;
  isWhiteCrossSolved: boolean;
  /** Number of first-layer white corners solved in place around White center (0..4) */
  firstLayerCornerCount: number;
  isFirstLayerSolved: boolean;
  /** Number of middle-layer edges solved (0..4, valid when White is D or U) */
  secondLayerEdgeCount: number;
  isSecondLayerSolved: boolean;
  /** Number of yellow edges oriented on Yellow center face (0..4) */
  yellowCrossCount: number;
  isYellowCrossReady: boolean;
  isYellowEdgesAligned: boolean;
  isFullSolved: boolean;
}

const SIDE_FACES_AROUND_Y: FaceName[] = ['F', 'R', 'B', 'L'];

/**
 * Evaluates pedagogical milestones independent of temporary y-rotations
 * (assumes White center is on D (-Y) or U (+Y); normalizes via clone if needed).
 */
export function evaluateStages(source: CubeModel): CubeStageReport {
  const cube = normalizeWhiteBottom(source);

  // 1. Daisy: Yellow center is on U (+Y); count edges at y = +1 whose U sticker === 'W'
  let daisyCount = 0;
  for (const [x, z] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    const p = cube.getPieceAt(x, 1, z);
    if (p.stickers.U === 'W') daisyCount++;
  }

  // 2. White Cross on D (-Y): 4 edges at y = -1 must have D === 'W' and side === side center
  let whiteCrossCount = 0;
  for (const side of SIDE_FACES_AROUND_Y) {
    const sideCenter = cube.getCenterColor(side);
    const [sx, , sz] = side === 'F' ? [0, -1, 1] : side === 'R' ? [1, -1, 0] : side === 'B' ? [0, -1, -1] : [-1, -1, 0];
    const edge = cube.getPieceAt(sx, -1, sz);
    if (edge.stickers.D === 'W' && edge.stickers[side] === sideCenter) {
      whiteCrossCount++;
    }
  }
  const isWhiteCrossSolved = whiteCrossCount === 4;

  // 3. First Layer Corners: 4 corners at y = -1 matching D='W' and both adjacent side centers
  let firstLayerCornerCount = 0;
  const cornerPairs: Array<[number, number, FaceName, FaceName]> = [
    [1, 1, 'F', 'R'],
    [-1, 1, 'F', 'L'],
    [-1, -1, 'B', 'L'],
    [1, -1, 'B', 'R'],
  ];
  for (const [cx, cz, f1, f2] of cornerPairs) {
    const c = cube.getPieceAt(cx, -1, cz);
    if (
      c.stickers.D === 'W' &&
      c.stickers[f1] === cube.getCenterColor(f1) &&
      c.stickers[f2] === cube.getCenterColor(f2)
    ) {
      firstLayerCornerCount++;
    }
  }
  const isFirstLayerSolved = isWhiteCrossSolved && firstLayerCornerCount === 4;

  // 4. Second Layer Edges (y = 0)
  let secondLayerEdgeCount = 0;
  for (const [cx, cz, f1, f2] of cornerPairs) {
    const e = cube.getPieceAt(cx, 0, cz);
    if (
      e.stickers[f1] === cube.getCenterColor(f1) &&
      e.stickers[f2] === cube.getCenterColor(f2)
    ) {
      secondLayerEdgeCount++;
    }
  }
  const isSecondLayerSolved = isFirstLayerSolved && secondLayerEdgeCount === 4;

  // 5. Yellow Cross on U (+Y)
  let yellowCrossCount = 0;
  for (const [x, z] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    if (cube.getPieceAt(x, 1, z).stickers.U === 'Y') {
      yellowCrossCount++;
    }
  }
  const isYellowCrossReady = isSecondLayerSolved && yellowCrossCount === 4;

  // 6. Yellow Cross side alignment (allowing U adjustment check or exact current alignment)
  let alignedSides = 0;
  for (const side of SIDE_FACES_AROUND_Y) {
    const [sx, , sz] = side === 'F' ? [0, 1, 1] : side === 'R' ? [1, 1, 0] : side === 'B' ? [0, 1, -1] : [-1, 1, 0];
    const e = cube.getPieceAt(sx, 1, sz);
    if (e.stickers.U === 'Y' && e.stickers[side] === cube.getCenterColor(side)) {
      alignedSides++;
    }
  }
  const isYellowEdgesAligned = isYellowCrossReady && alignedSides === 4;

  return {
    daisyCount,
    isDaisyReady: daisyCount === 4,
    whiteCrossCount,
    isWhiteCrossSolved,
    firstLayerCornerCount,
    isFirstLayerSolved,
    secondLayerEdgeCount,
    isSecondLayerSolved,
    yellowCrossCount,
    isYellowCrossReady,
    isYellowEdgesAligned,
    isFullSolved: source.isSolved(),
  };
}

/** Return a clone oriented so White center is on D (-Y) and Yellow center is on U (+Y) */
export function normalizeWhiteBottom(source: CubeModel): CubeModel {
  const c = source.clone();
  const wFace = c.findCenterFace('W');
  if (wFace === 'U') c.applyMove('z2');
  else if (wFace === 'F') c.applyMove("x'");
  else if (wFace === 'B') c.applyMove('x');
  else if (wFace === 'R') c.applyMove('z');
  else if (wFace === 'L') c.applyMove("z'");
  return c;
}

/** Collect piece IDs that should stay illuminated in X-Ray Focus Dimming for a given stage */
export function getFocusPieceIds(
  cube: CubeModel,
  stage: 'daisy' | 'cross' | 'first_layer' | 'second_layer' | 'full',
  extraTargetIds: string[] = []
): Set<string> {
  const set = new Set<string>(extraTargetIds);
  if (stage === 'full') {
    cube.pieces.forEach((p) => set.add(p.id));
    return set;
  }

  // Centers always remain visible as spatial coordinate anchors
  cube.pieces.filter((p) => p.type === 'center').forEach((p) => set.add(p.id));

  // White edges are visible from daisy onward
  cube.pieces
    .filter((p) => p.type === 'edge' && Object.values(p.stickers).includes('W' as CubeColor))
    .forEach((p) => set.add(p.id));

  if (stage === 'first_layer' || stage === 'second_layer') {
    cube.pieces
      .filter((p) => p.type === 'corner' && Object.values(p.stickers).includes('W' as CubeColor))
      .forEach((p) => set.add(p.id));
  }

  if (stage === 'second_layer') {
    cube.pieces
      .filter(
        (p) =>
          p.type === 'edge' &&
          !Object.values(p.stickers).includes('Y' as CubeColor) &&
          !Object.values(p.stickers).includes('W' as CubeColor)
      )
      .forEach((p) => set.add(p.id));
  }

  return set;
}
