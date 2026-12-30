import { COLOR_META, DEFAULT_FACE_COLORS, FACE_NORMALS, normalToFace, rotateVec90 } from './CubeModel.ts';
import type { Axis, CubeColor, CubieType, FaceName } from './CubeModel.ts';

export type CubeOrder = 2 | 3 | 4;

export type MultiMoveToken =
  // Standard outer moves (2x2, 3x3, 4x4)
  | 'R' | "R'" | 'R2'
  | 'L' | "L'" | 'L2'
  | 'U' | "U'" | 'U2'
  | 'D' | "D'" | 'D2'
  | 'F' | "F'" | 'F2'
  | 'B' | "B'" | 'B2'
  // 4x4 Wide 2-layer moves
  | 'Rw' | "Rw'" | 'Rw2'
  | 'Lw' | "Lw'" | 'Lw2'
  | 'Uw' | "Uw'" | 'Uw2'
  | 'Dw' | "Dw'" | 'Dw2'
  | 'Fw' | "Fw'" | 'Fw2'
  | 'Bw' | "Bw'" | 'Bw2'
  // 4x4 Single inner-slice moves
  | 'r' | "r'" | 'r2'
  | 'l' | "l'" | 'l2'
  | 'u' | "u'" | 'u2'
  | 'd' | "d'" | 'd2'
  | 'f' | "f'" | 'f2'
  | 'b' | "b'" | 'b2'
  // Whole-cube rotations
  | 'x' | "x'" | 'x2'
  | 'y' | "y'" | 'y2'
  | 'z' | "z'" | 'z2';

export type SliceKind = 'outer_pos' | 'outer_neg' | 'inner_pos' | 'inner_neg' | 'wide_pos' | 'wide_neg' | 'all';

export interface MultiMoveSpec {
  token: MultiMoveToken;
  axis: Axis;
  sliceKind: SliceKind;
  dir: -1 | 1;
  quarters: 1 | 2;
  cnLabel: string;
}

function makeMoveVariants(
  base: string,
  axis: Axis,
  sliceKind: SliceKind,
  cwDir: -1 | 1,
  cwCn: string,
  ccwCn: string,
  halfCn: string
): Record<string, MultiMoveSpec> {
  const t1 = base as MultiMoveToken;
  const tPrime = `${base}'` as MultiMoveToken;
  const t2 = `${base}2` as MultiMoveToken;
  return {
    [t1]:     { token: t1,     axis, sliceKind, dir: cwDir,                    quarters: 1, cnLabel: `${cwCn} (${t1})` },
    [tPrime]: { token: tPrime, axis, sliceKind, dir: (cwDir === -1 ? 1 : -1),  quarters: 1, cnLabel: `${ccwCn} (${tPrime})` },
    [t2]:     { token: t2,     axis, sliceKind, dir: cwDir,                    quarters: 2, cnLabel: `${halfCn} (${t2})` },
  };
}

export const MULTI_MOVE_SPECS: Record<MultiMoveToken, MultiMoveSpec> = {
  ...makeMoveVariants('R',  'x', 'outer_pos', -1, '右手上',     '右手下',       '右层半圈'),
  ...makeMoveVariants('L',  'x', 'outer_neg',  1, '左手下',     '左手上',       '左层半圈'),
  ...makeMoveVariants('U',  'y', 'outer_pos', -1, '右手勾',     '右手回/左勾',  '顶层半圈'),
  ...makeMoveVariants('D',  'y', 'outer_neg',  1, '底层右拨',   '底层左拨',     '底层半圈'),
  ...makeMoveVariants('F',  'z', 'outer_pos', -1, '关前门顺转', '开前门逆转',   '前层半圈'),
  ...makeMoveVariants('B',  'z', 'outer_neg',  1, '后层顺转',   '后层逆转',     '后层半圈'),

  // 4x4 Wide 2-Layer Moves
  ...makeMoveVariants('Rw', 'x', 'wide_pos',  -1, '右双层同上', '右双层同下',   '右双层半圈'),
  ...makeMoveVariants('Lw', 'x', 'wide_neg',   1, '左双层同下', '左双层同上',   '左双层半圈'),
  ...makeMoveVariants('Uw', 'y', 'wide_pos',  -1, '顶双层左切', '顶双层右切',   '顶双层半圈'),
  ...makeMoveVariants('Dw', 'y', 'wide_neg',   1, '底双层右切', '底双层左切',   '底双层半圈'),
  ...makeMoveVariants('Fw', 'z', 'wide_pos',  -1, '前双层顺转', '前双层逆转',   '前双层半圈'),
  ...makeMoveVariants('Bw', 'z', 'wide_neg',   1, '后双层顺转', '后双层逆转',   '后双层半圈'),

  // 4x4 Single Inner Slice Moves
  ...makeMoveVariants('r',  'x', 'inner_pos', -1, '内右层上推', '内右层下拉',   '内右层半圈'),
  ...makeMoveVariants('l',  'x', 'inner_neg',  1, '内左层下拉', '内左层上推',   '内左层半圈'),
  ...makeMoveVariants('u',  'y', 'inner_pos', -1, '内顶层左切', '内顶层右切',   '内顶层半圈'),
  ...makeMoveVariants('d',  'y', 'inner_neg',  1, '内底层右切', '内底层左切',   '内底层半圈'),
  ...makeMoveVariants('f',  'z', 'inner_pos', -1, '内前层顺转', '内前层逆转',   '内前层半圈'),
  ...makeMoveVariants('b',  'z', 'inner_neg',  1, '内后层顺转', '内后层逆转',   '内后层半圈'),

  // Whole-cube rotations
  ...makeMoveVariants('x',  'x', 'all',       -1, '整颗向上翻',   '整颗向下翻',   '整颗前后倒置'),
  ...makeMoveVariants('y',  'y', 'all',       -1, '整颗左转换右面', '整颗右转换左面', '整颗转半圈'),
  ...makeMoveVariants('z',  'z', 'all',       -1, '整颗顺倾',     '整颗逆倾',     '整颗上下倒置'),
} as Record<MultiMoveToken, MultiMoveSpec>;

/** Doubled symmetric integer coordinates for order N: e.g. N=2 -> [-1,1], N=3 -> [-2,0,2], N=4 -> [-3,-1,1,3] */
export function getDoubledCoords(order: CubeOrder): number[] {
  const arr: number[] = [];
  for (let i = 0; i < order; i++) {
    arr.push(2 * i - (order - 1));
  }
  return arr;
}

export function resolveSliceLayers(order: CubeOrder, kind: SliceKind): number[] {
  const maxC = order - 1;
  const all = getDoubledCoords(order);
  switch (kind) {
    case 'outer_pos':
      return [maxC];
    case 'outer_neg':
      return [-maxC];
    case 'inner_pos':
      return order === 4 ? [1] : order === 3 ? [0] : [1];
    case 'inner_neg':
      return order === 4 ? [-1] : order === 3 ? [0] : [-1];
    case 'wide_pos':
      return order === 4 ? [1, 3] : order === 3 ? [0, 2] : [1];
    case 'wide_neg':
      return order === 4 ? [-3, -1] : order === 3 ? [-2, 0] : [-1];
    case 'all':
      return all;
  }
}

export function invertMultiMove(token: MultiMoveToken): MultiMoveToken {
  if (token.endsWith('2')) return token;
  if (token.endsWith("'")) return token.slice(0, -1) as MultiMoveToken;
  return `${token}'` as MultiMoveToken;
}

export function parseMultiMoves(formula: string): MultiMoveToken[] {
  return formula
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => {
      if (!(t in MULTI_MOVE_SPECS)) {
        throw new Error(`Unknown multi-cube move token: ${t}`);
      }
      return t as MultiMoveToken;
    });
}

export interface MultiCubiePiece {
  /** Unique piece ID within this NxNxN cube */
  id: string;
  type: CubieType;
  /** Doubled integer coordinates in {-(N-1), ..., +(N-1)} */
  x: number;
  y: number;
  z: number;
  initX: number;
  initY: number;
  initZ: number;
  stickers: Partial<Record<FaceName, CubeColor>>;
}

export class MultiCubeModel {
  public readonly order: CubeOrder;
  public pieces: MultiCubiePiece[] = [];

  constructor(order: CubeOrder = 3) {
    this.order = order;
    this.reset();
  }

  public reset(faceColors: Record<FaceName, CubeColor> = DEFAULT_FACE_COLORS): void {
    this.pieces = [];
    const coords = getDoubledCoords(this.order);
    const maxC = this.order - 1;
    let serial = 0;

    for (const x of coords) {
      for (const y of coords) {
        for (const z of coords) {
          const isOuter = Math.abs(x) === maxC || Math.abs(y) === maxC || Math.abs(z) === maxC;
          if (!isOuter) continue; // Only create visible surface cubies!

          const stickers: Partial<Record<FaceName, CubeColor>> = {};
          const cols: CubeColor[] = [];
          if (y === maxC)  { stickers.U = faceColors.U; cols.push(faceColors.U); }
          if (y === -maxC) { stickers.D = faceColors.D; cols.push(faceColors.D); }
          if (z === maxC)  { stickers.F = faceColors.F; cols.push(faceColors.F); }
          if (z === -maxC) { stickers.B = faceColors.B; cols.push(faceColors.B); }
          if (x === maxC)  { stickers.R = faceColors.R; cols.push(faceColors.R); }
          if (x === -maxC) { stickers.L = faceColors.L; cols.push(faceColors.L); }

          const stickerCount = cols.length;
          const type: CubieType =
            stickerCount === 3 ? 'corner' : stickerCount === 2 ? 'edge' : 'center';
          const prefix = type === 'center' ? 'C' : type === 'edge' ? 'E' : 'K';

          // On 3x3 & 2x2 color tuple uniquely names each piece; on 4x4 centers/edges come in twins/quads so append index when needed
          const colorKey = cols.slice().sort().join('');
          const id =
            this.order <= 3
              ? `${prefix}_${colorKey}`
              : type === 'corner'
                ? `${prefix}_${colorKey}`
                : `${prefix}_${colorKey}_${serial++}`;

          this.pieces.push({
            id,
            type,
            x,
            y,
            z,
            initX: x,
            initY: y,
            initZ: z,
            stickers,
          });
        }
      }
    }
  }

  public clone(): MultiCubeModel {
    const copy = new MultiCubeModel(this.order);
    copy.pieces = this.pieces.map((p) => ({
      ...p,
      stickers: { ...p.stickers },
    }));
    return copy;
  }

  public applyMove(token: MultiMoveToken): void {
    const spec = MULTI_MOVE_SPECS[token];
    const layers = resolveSliceLayers(this.order, spec.sliceKind);

    for (let q = 0; q < spec.quarters; q++) {
      for (const p of this.pieces) {
        const c = spec.axis === 'x' ? p.x : spec.axis === 'y' ? p.y : p.z;
        if (!layers.includes(c)) continue;

        const [nx, ny, nz] = rotateVec90(p.x, p.y, p.z, spec.axis, spec.dir);
        p.x = nx;
        p.y = ny;
        p.z = nz;

        const nextStickers: Partial<Record<FaceName, CubeColor>> = {};
        for (const [face, col] of Object.entries(p.stickers) as [FaceName, CubeColor][]) {
          const [fx, fy, fz] = FACE_NORMALS[face];
          const [rfx, rfy, rfz] = rotateVec90(fx, fy, fz, spec.axis, spec.dir);
          nextStickers[normalToFace(rfx, rfy, rfz)] = col;
        }
        p.stickers = nextStickers;
      }
    }
  }

  public applyFormula(formula: string | MultiMoveToken[]): void {
    const list = typeof formula === 'string' ? parseMultiMoves(formula) : formula;
    for (const m of list) this.applyMove(m);
  }

  public getPieceAt(x: number, y: number, z: number): MultiCubiePiece {
    const found = this.pieces.find((p) => p.x === x && p.y === y && p.z === z);
    if (!found) throw new Error(`No piece at (${x},${y},${z}) on ${this.order}x${this.order}`);
    return found;
  }

  /** Export NxN facelet array (row-major 0..N*N-1 looking directly at each face) */
  public toFacelets(): Record<FaceName, CubeColor[]> {
    const coords = getDoubledCoords(this.order);
    const maxC = this.order - 1;
    const n = this.order;
    const out: Record<FaceName, CubeColor[]> = { U: [], D: [], F: [], B: [], R: [], L: [] };

    for (const face of ['U', 'D', 'F', 'B', 'R', 'L'] as FaceName[]) {
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          let x = 0, y = 0, z = 0;
          if (face === 'U') {
            x = coords[c]; y = maxC; z = coords[r];
          } else if (face === 'D') {
            x = coords[c]; y = -maxC; z = coords[n - 1 - r];
          } else if (face === 'F') {
            x = coords[c]; y = coords[n - 1 - r]; z = maxC;
          } else if (face === 'B') {
            x = coords[n - 1 - c]; y = coords[n - 1 - r]; z = -maxC;
          } else if (face === 'R') {
            x = maxC; y = coords[n - 1 - r]; z = coords[n - 1 - c];
          } else {
            x = -maxC; y = coords[n - 1 - r]; z = coords[c];
          }
          out[face].push(this.getPieceAt(x, y, z).stickers[face]!);
        }
      }
    }
    return out;
  }

  /** Representative front/top anchor color (uses fixed center on 3x3, majority/top-left center on 4x4, or DFL anchor deduction on 2x2) */
  public getDominantFaceColor(face: FaceName): CubeColor {
    if (this.order === 3) {
      const [nx, ny, nz] = FACE_NORMALS[face];
      return this.getPieceAt(nx * 2, ny * 2, nz * 2).stickers[face]!;
    }
    const fl = this.toFacelets()[face];
    if (this.order === 4) {
      // Check inner 2x2 center slots (indices 5, 6, 9, 10)
      const counts: Partial<Record<CubeColor, number>> = {};
      for (const idx of [5, 6, 9, 10]) {
        const col = fl[idx];
        counts[col] = (counts[col] ?? 0) + 1;
      }
      let best: CubeColor = fl[5];
      let bestCnt = 0;
      for (const [col, cnt] of Object.entries(counts) as [CubeColor, number][]) {
        if (cnt > bestCnt) {
          best = col;
          bestCnt = cnt;
        }
      }
      return best;
    }
    // Order 2: bottom-left sticker or majority
    return fl[0];
  }

  public isSolved(): boolean {
    const fl = this.toFacelets();
    for (const face of ['U', 'D', 'F', 'B', 'R', 'L'] as FaceName[]) {
      const first = fl[face][0];
      if (!fl[face].every((c) => c === first)) return false;
    }
    return true;
  }

  // ==========================================================================
  // 4x4 Reduction Milestone Evaluators
  // ==========================================================================

  /** On 4x4: returns how many faces (0..6) have uniform 2x2 center blocks AND whether all 6 centers follow valid WCA color scheme */
  public evaluate4x4Centers(): {
    uniformCenterFaces: number;
    whiteYellowCentersDone: boolean;
    all6CentersValidWCA: boolean;
  } {
    if (this.order !== 4) {
      return { uniformCenterFaces: 6, whiteYellowCentersDone: true, all6CentersValidWCA: true };
    }
    const fl = this.toFacelets();
    const faceCenterColor: Partial<Record<FaceName, CubeColor>> = {};
    let uniformCenterFaces = 0;

    for (const face of ['U', 'D', 'F', 'B', 'R', 'L'] as FaceName[]) {
      const c0 = fl[face][5];
      if ([5, 6, 9, 10].every((idx) => fl[face][idx] === c0)) {
        uniformCenterFaces++;
        faceCenterColor[face] = c0;
      }
    }

    const cols = Object.values(faceCenterColor);
    const whiteYellowCentersDone = cols.includes('W') && cols.includes('Y') &&
      // verify W and Y are on opposite faces!
      ((faceCenterColor.U === 'W' && faceCenterColor.D === 'Y') ||
       (faceCenterColor.U === 'Y' && faceCenterColor.D === 'W') ||
       (faceCenterColor.F === 'W' && faceCenterColor.B === 'Y') ||
       (faceCenterColor.F === 'Y' && faceCenterColor.B === 'W') ||
       (faceCenterColor.R === 'W' && faceCenterColor.L === 'Y') ||
       (faceCenterColor.R === 'Y' && faceCenterColor.L === 'W'));

    let all6CentersValidWCA = false;
    if (uniformCenterFaces === 6) {
      // Test if rotating a standard WCA 3x3 cube can match `faceCenterColor`!
      all6CentersValidWCA = isStandardWcaCenterScheme(faceCenterColor as Record<FaceName, CubeColor>);
    }

    return { uniformCenterFaces, whiteYellowCentersDone, all6CentersValidWCA };
  }

  /** On 4x4: counts how many of the 12 physical edges have their 2 inner wing pieces paired with matching colors! */
  public count4x4PairedEdges(): number {
    if (this.order !== 4) return 12;
    const edgeLines: Array<{
      p1: [number, number, number];
      p2: [number, number, number];
      faces: [FaceName, FaceName];
    }> = [
      // Top 4 edges
      { p1: [-1, 3, 3],  p2: [1, 3, 3],   faces: ['U', 'F'] },
      { p1: [3, 3, 1],   p2: [3, 3, -1],  faces: ['U', 'R'] },
      { p1: [-1, 3, -3], p2: [1, 3, -3],  faces: ['U', 'B'] },
      { p1: [-3, 3, -1], p2: [-3, 3, 1],  faces: ['U', 'L'] },
      // Bottom 4 edges
      { p1: [-1, -3, 3],  p2: [1, -3, 3],  faces: ['D', 'F'] },
      { p1: [3, -3, 1],   p2: [3, -3, -1], faces: ['D', 'R'] },
      { p1: [-1, -3, -3], p2: [1, -3, -3], faces: ['D', 'B'] },
      { p1: [-3, -3, -1], p2: [-3, -3, 1], faces: ['D', 'L'] },
      // Middle 4 vertical edges
      { p1: [3, 1, 3],   p2: [3, -1, 3],   faces: ['F', 'R'] },
      { p1: [-3, 1, 3],  p2: [-3, -1, 3],  faces: ['F', 'L'] },
      { p1: [3, 1, -3],  p2: [3, -1, -3],  faces: ['B', 'R'] },
      { p1: [-3, 1, -3], p2: [-3, -1, -3], faces: ['B', 'L'] },
    ];

    let paired = 0;
    for (const line of edgeLines) {
      const a = this.getPieceAt(...line.p1);
      const b = this.getPieceAt(...line.p2);
      if (
        a.stickers[line.faces[0]] === b.stickers[line.faces[0]] &&
        a.stickers[line.faces[1]] === b.stickers[line.faces[1]]
      ) {
        paired++;
      }
    }
    return paired;
  }

  public static generateScramble(order: CubeOrder, length?: number): MultiMoveToken[] {
    const count = length ?? (order === 2 ? 10 : order === 3 ? 18 : 26);
    const pool2x2: Array<{ axis: Axis; tokens: MultiMoveToken[] }> = [
      { axis: 'x', tokens: ['R', "R'", 'R2'] },
      { axis: 'y', tokens: ['U', "U'", 'U2'] },
      { axis: 'z', tokens: ['F', "F'", 'F2'] },
    ];
    const pool3x3: Array<{ axis: Axis; tokens: MultiMoveToken[] }> = [
      ...pool2x2,
      { axis: 'x', tokens: ['L', "L'", 'L2'] },
      { axis: 'y', tokens: ['D', "D'", 'D2'] },
      { axis: 'z', tokens: ['B', "B'", 'B2'] },
    ];
    const pool4x4: Array<{ axis: Axis; tokens: MultiMoveToken[] }> = [
      ...pool3x3,
      { axis: 'x', tokens: ['Rw', "Rw'", 'Rw2'] },
      { axis: 'y', tokens: ['Uw', "Uw'", 'Uw2'] },
      { axis: 'z', tokens: ['Fw', "Fw'", 'Fw2'] },
    ];

    const groups = order === 2 ? pool2x2 : order === 3 ? pool3x3 : pool4x4;
    const out: MultiMoveToken[] = [];
    let prevGroup = -1;
    for (let i = 0; i < count; i++) {
      let g = Math.floor(Math.random() * groups.length);
      while (g === prevGroup) g = Math.floor(Math.random() * groups.length);
      prevGroup = g;
      const toks = groups[g].tokens;
      out.push(toks[Math.floor(Math.random() * toks.length)]);
    }
    return out;
  }

  public describeColor(col: CubeColor): string {
    return COLOR_META[col].name;
  }
}

/** Check whether a 6-face color assignment is reachable by rigid 3D rotation of standard WCA cube */
export function isStandardWcaCenterScheme(scheme: Record<FaceName, CubeColor>): boolean {
  const orientations: string[] = [
    '', 'x', "x'", 'x2', 'z', "z'",
  ];
  for (const pre of orientations) {
    for (const rotY of ['', 'y', "y'", 'y2']) {
      const ref = new MultiCubeModel(3);
      if (pre) ref.applyMove(pre as MultiMoveToken);
      if (rotY) ref.applyMove(rotY as MultiMoveToken);
      const match = (['U', 'D', 'F', 'B', 'R', 'L'] as FaceName[]).every(
        (f) => ref.getDominantFaceColor(f) === scheme[f]
      );
      if (match) return true;
    }
  }
  return false;
}
