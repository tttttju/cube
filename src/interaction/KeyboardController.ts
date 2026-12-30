import type { MoveToken } from '../core/CubeModel.ts';

export type KeyLayoutMode = 'intuitive' | 'speedcube';

/**
 * Dual Keyboard Input Controller:
 * 1. 'intuitive' (default): R, U, F, L, D, B, X, Y, Z (+ Shift for counter-clockwise '), ArrowLeft/Right for y/y'
 * 2. 'speedcube' (csTimer standard): I=R, K=R', J=U, F=U', D=L, E=L', H=F, G=F', S=D, L=D', A=y', ;=y
 */
export class KeyboardController {
  public mode: KeyLayoutMode = 'intuitive';
  public enabled = true;

  private readonly speedMap: Record<string, MoveToken> = {
    KeyI: 'R',
    KeyK: "R'",
    KeyJ: 'U',
    KeyF: "U'",
    KeyD: 'L',
    KeyE: "L'",
    KeyH: 'F',
    KeyG: "F'",
    KeyS: 'D',
    KeyL: "D'",
    KeyW: 'B',
    KeyO: "B'",
    KeyA: "y'",
    Semicolon: 'y',
    KeyY: 'x',
    KeyN: "x'",
  };

  private readonly intuitiveMap: Record<string, [MoveToken, MoveToken]> = {
    KeyR: ['R', "R'"],
    KeyU: ['U', "U'"],
    KeyF: ['F', "F'"],
    KeyL: ['L', "L'"],
    KeyD: ['D', "D'"],
    KeyB: ['B', "B'"],
    KeyX: ['x', "x'"],
    KeyY: ['y', "y'"],
    KeyZ: ['z', "z'"],
  };

  constructor(private onMove: (token: MoveToken) => void) {
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      // Arrow keys always rotate whole cube horizontally/vertically for convenience
      if (e.code === 'ArrowRight') {
        e.preventDefault();
        this.onMove("y'");
        return;
      }
      if (e.code === 'ArrowLeft') {
        e.preventDefault();
        this.onMove('y');
        return;
      }
      if (e.code === 'ArrowUp') {
        e.preventDefault();
        this.onMove('x');
        return;
      }
      if (e.code === 'ArrowDown') {
        e.preventDefault();
        this.onMove("x'");
        return;
      }

      if (this.mode === 'speedcube') {
        const mapped = this.speedMap[e.code];
        if (mapped) {
          e.preventDefault();
          this.onMove(mapped);
        }
        return;
      }

      const pair = this.intuitiveMap[e.code];
      if (pair) {
        e.preventDefault();
        this.onMove(e.shiftKey ? pair[1] : pair[0]);
      }
    });
  }
}
