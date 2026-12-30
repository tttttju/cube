export type Axis = 'x' | 'y' | 'z';
export type FaceName = 'U' | 'D' | 'F' | 'B' | 'R' | 'L';
export type CubeColor = 'Y' | 'W' | 'G' | 'B' | 'O' | 'R';

export type MoveToken =
  | 'R' | "R'" | 'R2'
  | 'L' | "L'" | 'L2'
  | 'U' | "U'" | 'U2'
  | 'D' | "D'" | 'D2'
  | 'F' | "F'" | 'F2'
  | 'B' | "B'" | 'B2'
  | 'x' | "x'" | 'x2'
  | 'y' | "y'" | 'y2'
  | 'z' | "z'" | 'z2';

export interface MoveDefinition {
  token: MoveToken;
  axis: Axis;
  layers: number[];
  /** Sign of quarter-turn rotation around +axis using right-hand rule */
  dir: -1 | 1;
  /** Number of 90-degree quarter turns (1 or 2) */
  quarters: 1 | 2;
  /** Human-friendly short Chinese action label */
  cnLabel: string;
}

export const COLOR_META: Record<CubeColor, { name: string; hex: number; css: string }> = {
  Y: { name: '黄', hex: 0xfacc15, css: '#facc15' },
  W: { name: '白', hex: 0xf8fafc, css: '#f8fafc' },
  G: { name: '绿', hex: 0x22c55e, css: '#22c55e' },
  B: { name: '蓝', hex: 0x3b82f6, css: '#3b82f6' },
  O: { name: '橙', hex: 0xf97316, css: '#f97316' },
  R: { name: '红', hex: 0xef4444, css: '#ef4444' },
};

/**
 * Standard WCA chirality cube held with:
 * U (+Y) = Yellow, D (-Y) = White, F (+Z) = Green, B (-Z) = Blue, R (+X) = Orange, L (-X) = Red.
 * (Equivalent to z2 from White-Top Green-Front Red-Right!)
 */
export const DEFAULT_FACE_COLORS: Record<FaceName, CubeColor> = {
  U: 'Y',
  D: 'W',
  F: 'G',
  B: 'B',
  R: 'O',
  L: 'R',
};

export const FACE_NORMALS: Record<FaceName, [number, number, number]> = {
  R: [1, 0, 0],
  L: [-1, 0, 0],
  U: [0, 1, 0],
  D: [0, -1, 0],
  F: [0, 0, 1],
  B: [0, 0, -1],
};

export function normalToFace(nx: number, ny: number, nz: number): FaceName {
  if (nx === 1) return 'R';
  if (nx === -1) return 'L';
  if (ny === 1) return 'U';
  if (ny === -1) return 'D';
  if (nz === 1) return 'F';
  return 'B';
}

export const MOVE_DEFS: Record<MoveToken, MoveDefinition> = {
  R:   { token: 'R',   axis: 'x', layers: [1],        dir: -1, quarters: 1, cnLabel: '右手上 (R)' },
  "R'": { token: "R'", axis: 'x', layers: [1],        dir:  1, quarters: 1, cnLabel: '右手下 (R\')' },
  R2:  { token: 'R2',  axis: 'x', layers: [1],        dir: -1, quarters: 2, cnLabel: '右层半圈 (R2)' },
  L:   { token: 'L',   axis: 'x', layers: [-1],       dir:  1, quarters: 1, cnLabel: '左手下 (L)' },
  "L'": { token: "L'", axis: 'x', layers: [-1],       dir: -1, quarters: 1, cnLabel: '左手上 (L\')' },
  L2:  { token: 'L2',  axis: 'x', layers: [-1],       dir:  1, quarters: 2, cnLabel: '左层半圈 (L2)' },
  U:   { token: 'U',   axis: 'y', layers: [1],        dir: -1, quarters: 1, cnLabel: '右手勾 (U)' },
  "U'": { token: "U'", axis: 'y', layers: [1],        dir:  1, quarters: 1, cnLabel: '左手勾/右手回 (U\')' },
  U2:  { token: 'U2',  axis: 'y', layers: [1],        dir: -1, quarters: 2, cnLabel: '顶层半圈 (U2)' },
  D:   { token: 'D',   axis: 'y', layers: [-1],       dir:  1, quarters: 1, cnLabel: '底层右拨 (D)' },
  "D'": { token: "D'", axis: 'y', layers: [-1],       dir: -1, quarters: 1, cnLabel: '底层左拨 (D\')' },
  D2:  { token: 'D2',  axis: 'y', layers: [-1],       dir:  1, quarters: 2, cnLabel: '底层半圈 (D2)' },
  F:   { token: 'F',   axis: 'z', layers: [1],        dir: -1, quarters: 1, cnLabel: '关前门顺转 (F)' },
  "F'": { token: "F'", axis: 'z', layers: [1],        dir:  1, quarters: 1, cnLabel: '开前门逆转 (F\')' },
  F2:  { token: 'F2',  axis: 'z', layers: [1],        dir: -1, quarters: 2, cnLabel: '前层半圈 (F2)' },
  B:   { token: 'B',   axis: 'z', layers: [-1],       dir:  1, quarters: 1, cnLabel: '后层顺转 (B)' },
  "B'": { token: "B'", axis: 'z', layers: [-1],       dir: -1, quarters: 1, cnLabel: '后层逆转 (B\')' },
  B2:  { token: 'B2',  axis: 'z', layers: [-1],       dir:  1, quarters: 2, cnLabel: '后层半圈 (B2)' },
  x:   { token: 'x',   axis: 'x', layers: [-1, 0, 1], dir: -1, quarters: 1, cnLabel: '整颗向上翻 (x)' },
  "x'": { token: "x'", axis: 'x', layers: [-1, 0, 1], dir:  1, quarters: 1, cnLabel: '整颗向下翻 (x\')' },
  x2:  { token: 'x2',  axis: 'x', layers: [-1, 0, 1], dir: -1, quarters: 2, cnLabel: '整颗前后倒置 (x2)' },
  y:   { token: 'y',   axis: 'y', layers: [-1, 0, 1], dir: -1, quarters: 1, cnLabel: '整颗左转换右面 (y)' },
  "y'": { token: "y'", axis: 'y', layers: [-1, 0, 1], dir:  1, quarters: 1, cnLabel: '整颗右转换左面 (y\')' },
  y2:  { token: 'y2',  axis: 'y', layers: [-1, 0, 1], dir: -1, quarters: 2, cnLabel: '整颗转半圈换背面 (y2)' },
  z:   { token: 'z',   axis: 'z', layers: [-1, 0, 1], dir: -1, quarters: 1, cnLabel: '整颗顺倾 (z)' },
  "z'": { token: "z'", axis: 'z', layers: [-1, 0, 1], dir:  1, quarters: 1, cnLabel: '整颗逆倾 (z\')' },
  z2:  { token: 'z2',  axis: 'z', layers: [-1, 0, 1], dir: -1, quarters: 2, cnLabel: '整颗上下倒置 (z2)' },
};

export function invertMove(token: MoveToken): MoveToken {
  if (token.endsWith('2')) return token;
  if (token.endsWith("'")) return token.slice(0, -1) as MoveToken;
  return `${token}'` as MoveToken;
}

export function parseMoves(formula: string): MoveToken[] {
  return formula
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => {
      if (!(t in MOVE_DEFS)) {
        throw new Error(`Unknown move token: ${t}`);
      }
      return t as MoveToken;
    });
}

/** Rotate integer 3D vector by 90 degrees around +axis with sign `dir` (-1 or +1) */
export function rotateVec90(
  x: number,
  y: number,
  z: number,
  axis: Axis,
  dir: -1 | 1
): [number, number, number] {
  if (axis === 'x') {
    // dir = -1 (R): (x, y, z) -> (x, z, -y)
    // dir = +1 (R'): (x, y, z) -> (x, -z, y)
    return dir === -1 ? [x, z, -y] : [x, -z, y];
  }
  if (axis === 'y') {
    // dir = -1 (U): (x, y, z) -> (-z, y, x)
    // dir = +1 (U'): (x, y, z) -> (z, y, -x)
    return dir === -1 ? [-z, y, x] : [z, y, -x];
  }
  // axis === 'z'
  // dir = -1 (F): (x, y, z) -> (y, -x, z)
  // dir = +1 (F'): (x, y, z) -> (-y, x, z)
  return dir === -1 ? [y, -x, z] : [-y, x, z];
}

export type CubieType = 'center' | 'edge' | 'corner';

export interface CubiePiece {
  /** Unique immutable piece identifier, e.g. 'C_Y', 'E_WG', 'K_WGO' */
  id: string;
  type: CubieType;
  /** Initial solved grid coords */
  initX: number;
  initY: number;
  initZ: number;
  /** Current grid coords in {-1, 0, 1} */
  x: number;
  y: number;
  z: number;
  /** Current world-facing sticker map */
  stickers: Partial<Record<FaceName, CubeColor>>;
}

/**
 * 54-sticker layout: each face holds 9 colors in 3x3 reading order (row 0..2 top-to-bottom, col 0..2 left-to-right)
 * when looking directly at that face from outside:
 * - U: top row = Back (z=-1), bottom row = Front (z=+1), left = x=-1, right = x=+1
 * - D: top row = Front (z=+1), bottom row = Back (z=-1), left = x=-1, right = x=+1
 * - F: top row = y=+1, bottom row = y=-1, left = x=-1, right = x=+1
 * - B: top row = y=+1, bottom row = y=-1, left = x=+1, right = x=-1
 * - R: top row = y=+1, bottom row = y=-1, left = z=+1, right = z=-1
 * - L: top row = y=+1, bottom row = y=-1, left = z=-1, right = z=+1
 */
export type FaceletMap = Record<FaceName, CubeColor[]>;

export function faceletSlotToCoord(face: FaceName, index: number): [number, number, number] {
  const row = Math.floor(index / 3); // 0..2
  const col = index % 3; // 0..2
  switch (face) {
    case 'U':
      return [col - 1, 1, row - 1];
    case 'D':
      return [col - 1, -1, 1 - row];
    case 'F':
      return [col - 1, 1 - row, 1];
    case 'B':
      return [1 - col, 1 - row, -1];
    case 'R':
      return [1, 1 - row, 1 - col];
    case 'L':
      return [-1, 1 - row, col - 1];
  }
}

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

export class CubeModel {
  public pieces: CubiePiece[] = [];

  constructor() {
    this.reset();
  }

  public reset(faceColors: Record<FaceName, CubeColor> = DEFAULT_FACE_COLORS): void {
    this.pieces = [];
    for (let x = -1; x <= 1; x++) {
      for (let y = -1; y <= 1; y++) {
        for (let z = -1; z <= 1; z++) {
          if (x === 0 && y === 0 && z === 0) continue;
          const stickers: Partial<Record<FaceName, CubeColor>> = {};
          const colors: CubeColor[] = [];
          if (y === 1) { stickers.U = faceColors.U; colors.push(faceColors.U); }
          if (y === -1) { stickers.D = faceColors.D; colors.push(faceColors.D); }
          if (z === 1) { stickers.F = faceColors.F; colors.push(faceColors.F); }
          if (z === -1) { stickers.B = faceColors.B; colors.push(faceColors.B); }
          if (x === 1) { stickers.R = faceColors.R; colors.push(faceColors.R); }
          if (x === -1) { stickers.L = faceColors.L; colors.push(faceColors.L); }

          const deg = Math.abs(x) + Math.abs(y) + Math.abs(z);
          const type: CubieType = deg === 1 ? 'center' : deg === 2 ? 'edge' : 'corner';
          const prefix = type === 'center' ? 'C' : type === 'edge' ? 'E' : 'K';
          const id = `${prefix}_${colors.slice().sort().join('')}`;

          this.pieces.push({
            id,
            type,
            initX: x,
            initY: y,
            initZ: z,
            x,
            y,
            z,
            stickers,
          });
        }
      }
    }
  }

  public clone(): CubeModel {
    const copy = new CubeModel();
    copy.pieces = this.pieces.map((p) => ({
      ...p,
      stickers: { ...p.stickers },
    }));
    return copy;
  }

  public applyMove(token: MoveToken): void {
    const def = MOVE_DEFS[token];
    for (let q = 0; q < def.quarters; q++) {
      for (const p of this.pieces) {
        const coord = def.axis === 'x' ? p.x : def.axis === 'y' ? p.y : p.z;
        if (!def.layers.includes(coord)) continue;

        const [nx, ny, nz] = rotateVec90(p.x, p.y, p.z, def.axis, def.dir);
        p.x = nx;
        p.y = ny;
        p.z = nz;

        const nextStickers: Partial<Record<FaceName, CubeColor>> = {};
        for (const [face, col] of Object.entries(p.stickers) as [FaceName, CubeColor][]) {
          const [fx, fy, fz] = FACE_NORMALS[face];
          const [rfx, rfy, rfz] = rotateVec90(fx, fy, fz, def.axis, def.dir);
          nextStickers[normalToFace(rfx, rfy, rfz)] = col;
        }
        p.stickers = nextStickers;
      }
    }
  }

  public applyFormula(formula: string | MoveToken[]): void {
    const list = typeof formula === 'string' ? parseMoves(formula) : formula;
    for (const mv of list) {
      this.applyMove(mv);
    }
  }

  public getPieceAt(x: number, y: number, z: number): CubiePiece {
    const found = this.pieces.find((p) => p.x === x && p.y === y && p.z === z);
    if (!found) throw new Error(`No piece at (${x},${y},${z})`);
    return found;
  }

  public getCenterColor(face: FaceName): CubeColor {
    const [nx, ny, nz] = FACE_NORMALS[face];
    const center = this.getPieceAt(nx, ny, nz);
    return center.stickers[face]!;
  }

  public findCenterFace(color: CubeColor): FaceName {
    for (const face of ['U', 'D', 'F', 'B', 'R', 'L'] as FaceName[]) {
      if (this.getCenterColor(face) === color) return face;
    }
    throw new Error(`Center color ${color} not found`);
  }

  /** Find the unique piece carrying this exact set of colors */
  public findPieceByColors(colors: CubeColor[]): CubiePiece {
    const key = colors.slice().sort().join('');
    const prefix = colors.length === 1 ? 'C' : colors.length === 2 ? 'E' : 'K';
    const targetId = `${prefix}_${key}`;
    const found = this.pieces.find((p) => p.id === targetId);
    if (!found) throw new Error(`Piece ${targetId} not found`);
    return found;
  }

  /** Export 54 stickers in standard 6x9 facelet grid */
  public toFacelets(): FaceletMap {
    const res: FaceletMap = { U: [], D: [], F: [], B: [], R: [], L: [] };
    for (const face of ['U', 'D', 'F', 'B', 'R', 'L'] as FaceName[]) {
      for (let i = 0; i < 9; i++) {
        const [x, y, z] = faceletSlotToCoord(face, i);
        res[face].push(this.getPieceAt(x, y, z).stickers[face]!);
      }
    }
    return res;
  }

  /** Check if every face has uniform color matching its center */
  public isSolved(): boolean {
    for (const face of ['U', 'D', 'F', 'B', 'R', 'L'] as FaceName[]) {
      const c = this.getCenterColor(face);
      for (let i = 0; i < 9; i++) {
        const [x, y, z] = faceletSlotToCoord(face, i);
        if (this.getPieceAt(x, y, z).stickers[face] !== c) return false;
      }
    }
    return true;
  }

  /**
   * Return a rigidly rotated clone oriented to DEFAULT_FACE_COLORS
   * (U='Y', D='W', F='G', B='B', R='O', L='R') using only whole-cube rotations.
   */
  public normalizeToDefaultOrientation(): CubeModel {
    const copy = this.clone();
    const wFace = copy.findCenterFace('W');
    if (wFace === 'U') copy.applyMove('z2');
    else if (wFace === 'F') copy.applyMove("x'");
    else if (wFace === 'B') copy.applyMove('x');
    else if (wFace === 'R') copy.applyMove('z');
    else if (wFace === 'L') copy.applyMove("z'");

    const gFace = copy.findCenterFace('G');
    if (gFace === 'R') copy.applyMove('y');
    else if (gFace === 'L') copy.applyMove("y'");
    else if (gFace === 'B') copy.applyMove('y2');
    return copy;
  }

  /** Verify whether a 6-face center assignment is a rigid 3D rotation of the standard WCA color scheme */
  public static isValidWcaCenterScheme(centerMap: Record<FaceName, CubeColor>): boolean {
    const uniqueCenters = new Set(Object.values(centerMap));
    if (uniqueCenters.size !== 6) return false;
    const preRotations: Array<MoveToken | null> = [null, 'x', "x'", 'x2', 'z', "z'"];
    const yRotations: Array<MoveToken | null> = [null, 'y', "y'", 'y2'];
    for (const pre of preRotations) {
      for (const yr of yRotations) {
        const ref = new CubeModel();
        if (pre) ref.applyMove(pre);
        if (yr) ref.applyMove(yr);
        const matches = (['U', 'D', 'F', 'B', 'R', 'L'] as FaceName[]).every(
          (f) => ref.getCenterColor(f) === centerMap[f]
        );
        if (matches) return true;
      }
    }
    return false;
  }

  /** Generate a clean WCA-style random scramble sequence */
  public static generateScramble(length = 18): MoveToken[] {
    const faces: Array<{ axis: Axis; tokens: MoveToken[] }> = [
      { axis: 'x', tokens: ['R', "R'", 'R2'] },
      { axis: 'x', tokens: ['L', "L'", 'L2'] },
      { axis: 'y', tokens: ['U', "U'", 'U2'] },
      { axis: 'y', tokens: ['D', "D'", 'D2'] },
      { axis: 'z', tokens: ['F', "F'", 'F2'] },
      { axis: 'z', tokens: ['B', "B'", 'B2'] },
    ];
    const result: MoveToken[] = [];
    let prevGroup = -1;
    let prevAxis: Axis | '' = '';

    for (let i = 0; i < length; i++) {
      let g = Math.floor(Math.random() * faces.length);
      while (g === prevGroup || (faces[g].axis === prevAxis && Math.random() < 0.65)) {
        g = Math.floor(Math.random() * faces.length);
      }
      prevGroup = g;
      prevAxis = faces[g].axis;
      const opts = faces[g].tokens;
      result.push(opts[Math.floor(Math.random() * opts.length)]);
    }
    return result;
  }

  /**
   * Validate and import a 54-sticker real-cube configuration!
   * Checks color counts, center configuration, valid edge/corner color combinations,
   * corner twist parity (sum co % 3 === 0), edge flip parity (sum eo % 2 === 0),
   * and permutation parity (sign(cp) === sign(ep)).
   */
  public static fromFacelets(facelets: FaceletMap): { cube?: CubeModel; validation: ValidationResult } {
    // 1. Check color counts (each of 6 colors must appear 9 times)
    const counts: Record<CubeColor, number> = { Y: 0, W: 0, G: 0, B: 0, O: 0, R: 0 };
    for (const face of ['U', 'D', 'F', 'B', 'R', 'L'] as FaceName[]) {
      if (!facelets[face] || facelets[face].length !== 9) {
        return { validation: { valid: false, error: `面 ${face} 的贴纸数量不足 9 格` } };
      }
      for (const col of facelets[face]) {
        counts[col] = (counts[col] || 0) + 1;
      }
    }
    for (const [col, cnt] of Object.entries(counts) as [CubeColor, number][]) {
      if (cnt !== 9) {
        return {
          validation: {
            valid: false,
            error: `【${COLOR_META[col].name}色】当前填了 ${cnt} 格（标准魔方每种颜色必须恰好 9 格）`,
          },
        };
      }
    }

    // 2. Build reference solved cube with current center colors & verify chirality matches WCA cube
    const centerMap: Record<FaceName, CubeColor> = {
      U: facelets.U[4],
      D: facelets.D[4],
      F: facelets.F[4],
      B: facelets.B[4],
      R: facelets.R[4],
      L: facelets.L[4],
    };
    const uniqueCenters = new Set(Object.values(centerMap));
    if (uniqueCenters.size !== 6) {
      return { validation: { valid: false, error: '6 个中心块颜色不能重复，请按真魔方核对中心色' } };
    }
    if (!CubeModel.isValidWcaCenterScheme(centerMap)) {
      return {
        validation: {
          valid: false,
          error: '6 个中心块的相对位置或左右手性与标准 WCA 魔方不一致（黄白/绿蓝/橙红必须相对，且黄顶绿前时右面必为橙色）',
        },
      };
    }

    const ref = new CubeModel();
    ref.reset(centerMap);

    // Build grid lookup of stickers from facelets
    const coordStickers = new Map<string, Partial<Record<FaceName, CubeColor>>>();
    for (let x = -1; x <= 1; x++) {
      for (let y = -1; y <= 1; y++) {
        for (let z = -1; z <= 1; z++) {
          if (x === 0 && y === 0 && z === 0) continue;
          coordStickers.set(`${x},${y},${z}`, {});
        }
      }
    }
    for (const face of ['U', 'D', 'F', 'B', 'R', 'L'] as FaceName[]) {
      for (let i = 0; i < 9; i++) {
        const [x, y, z] = faceletSlotToCoord(face, i);
        coordStickers.get(`${x},${y},${z}`)![face] = facelets[face][i];
      }
    }

    // 3. Match every edge and corner slot against reference pieces
    const candidate = ref.clone();
    const seenIds = new Set<string>();

    const cornerCoords: Array<[number, number, number, [FaceName, FaceName, FaceName]]> = [
      [1, 1, 1, ['U', 'R', 'F']],
      [-1, 1, 1, ['U', 'F', 'L']],
      [-1, 1, -1, ['U', 'L', 'B']],
      [1, 1, -1, ['U', 'B', 'R']],
      [1, -1, 1, ['D', 'F', 'R']],
      [-1, -1, 1, ['D', 'L', 'F']],
      [-1, -1, -1, ['D', 'B', 'L']],
      [1, -1, -1, ['D', 'R', 'B']],
    ];

    const edgeCoords: Array<[number, number, number, [FaceName, FaceName]]> = [
      [0, 1, 1, ['U', 'F']],
      [1, 1, 0, ['U', 'R']],
      [0, 1, -1, ['U', 'B']],
      [-1, 1, 0, ['U', 'L']],
      [0, -1, 1, ['D', 'F']],
      [1, -1, 0, ['D', 'R']],
      [0, -1, -1, ['D', 'B']],
      [-1, -1, 0, ['D', 'L']],
      [1, 0, 1, ['F', 'R']],
      [-1, 0, 1, ['F', 'L']],
      [1, 0, -1, ['B', 'R']],
      [-1, 0, -1, ['B', 'L']],
    ];

    const cp: number[] = [];
    let coSum = 0;

    for (let slotIdx = 0; slotIdx < cornerCoords.length; slotIdx++) {
      const [x, y, z, faces] = cornerCoords[slotIdx];
      const st = coordStickers.get(`${x},${y},${z}`)!;
      const cols = faces.map((f) => st[f]!);
      const id = `K_${cols.slice().sort().join('')}`;
      const homeIdx = cornerCoords.findIndex(([hx, hy, hz]) => ref.getPieceAt(hx, hy, hz).id === id);
      if (homeIdx === -1) {
        const names = cols.map((c) => COLOR_META[c].name).join('');
        return { validation: { valid: false, error: `存在物理不可能的角块组合：【${names}角块】（包含相对面的颜色）` } };
      }
      if (seenIds.has(id)) {
        const names = cols.map((c) => COLOR_META[c].name).join('');
        return { validation: { valid: false, error: `【${names}角块】重复出现了两次，请检查填色` } };
      }
      seenIds.add(id);
      cp.push(homeIdx);

      // Check corner chirality & twist relative to U/D primary color
      const udColU = centerMap.U;
      const udColD = centerMap.D;
      const twistAxisIdx = cols.findIndex((c) => c === udColU || c === udColD);
      if (twistAxisIdx === -1) {
        return { validation: { valid: false, error: '角块缺少顶/底主色' } };
      }
      // Verify corner cyclic handedness matches reference piece!
      const [hx, hy, hz, hFaces] = cornerCoords[homeIdx];
      const refPiece = ref.getPieceAt(hx, hy, hz);
      const refCycle = hFaces.map((f) => refPiece.stickers[f]!); // clockwise cycle around outward corner
      const curCycle = [
        cols[twistAxisIdx],
        cols[(twistAxisIdx + 1) % 3],
        cols[(twistAxisIdx + 2) % 3],
      ];
      if (curCycle[1] !== refCycle[1] || curCycle[2] !== refCycle[2]) {
        const names = cols.map((c) => COLOR_META[c].name).join('');
        return {
          validation: {
            valid: false,
            error: `【${names}角块】的左右颜色顺序与标准魔方相反（请核对该角块的侧面贴纸）`,
          },
        };
      }
      coSum += twistAxisIdx;

      // Update candidate piece position & stickers
      const candPiece = candidate.pieces.find((p) => p.id === id)!;
      candPiece.x = x;
      candPiece.y = y;
      candPiece.z = z;
      candPiece.stickers = { ...st };
    }

    if (coSum % 3 !== 0) {
      return {
        validation: {
          valid: false,
          error: '角块朝向总和异常（相当于真魔方有一颗角块被强行原地掰歪了，请检查各角块白/黄贴纸朝向）',
        },
      };
    }

    const ep: number[] = [];
    let eoSum = 0;

    for (let slotIdx = 0; slotIdx < edgeCoords.length; slotIdx++) {
      const [x, y, z, faces] = edgeCoords[slotIdx];
      const st = coordStickers.get(`${x},${y},${z}`)!;
      const cols = faces.map((f) => st[f]!);
      const id = `E_${cols.slice().sort().join('')}`;
      const homeIdx = edgeCoords.findIndex(([hx, hy, hz]) => ref.getPieceAt(hx, hy, hz).id === id);
      if (homeIdx === -1) {
        const names = cols.map((c) => COLOR_META[c].name).join('');
        return { validation: { valid: false, error: `存在物理不可能的棱块组合：【${names}棱块】` } };
      }
      if (seenIds.has(id)) {
        const names = cols.map((c) => COLOR_META[c].name).join('');
        return { validation: { valid: false, error: `【${names}棱块】重复出现了两次，请检查填色` } };
      }
      seenIds.add(id);
      ep.push(homeIdx);

      // Edge orientation: primary sticker is U/D color if present, otherwise F/B color
      const hasUD = cols.some((c) => c === centerMap.U || c === centerMap.D);
      const primaryColor = hasUD
        ? cols.find((c) => c === centerMap.U || c === centerMap.D)!
        : cols.find((c) => c === centerMap.F || c === centerMap.B)!;
      const flip = cols[0] === primaryColor ? 0 : 1;
      eoSum += flip;

      const candPiece = candidate.pieces.find((p) => p.id === id)!;
      candPiece.x = x;
      candPiece.y = y;
      candPiece.z = z;
      candPiece.stickers = { ...st };
    }

    if (eoSum % 2 !== 0) {
      return {
        validation: {
          valid: false,
          error: '棱块翻转奇偶异常（相当于真魔方有一颗二色棱块被拆下反装了，请核对棱块两个面的颜色是否填反）',
        },
      };
    }

    // 4. Permutation parity check
    const parityOf = (perm: number[]): number => {
      let inv = 0;
      for (let i = 0; i < perm.length; i++) {
        for (let j = i + 1; j < perm.length; j++) {
          if (perm[i] > perm[j]) inv++;
        }
      }
      return inv % 2;
    };

    if (parityOf(cp) !== parityOf(ep)) {
      return {
        validation: {
          valid: false,
          error: '块位置置换奇偶不匹配（相当于单独交换了两颗块，真魔方无法转出该状态，请复查是否有两块颜色填混）',
        },
      };
    }

    return { cube: candidate, validation: { valid: true } };
  }
}
