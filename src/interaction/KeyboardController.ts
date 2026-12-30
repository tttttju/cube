import type { MultiMoveToken } from '../core/MultiCubeModel.ts';

export type KeyLayoutMode = 'intuitive' | 'speedcube';

/**
 * Multi-Order Dual Keyboard Input Controller:
 * - 'intuitive': R, U, F, L, D, B, X, Y, Z (+ Shift for counter-clockwise ')
 *   On 4x4: hold Alt + R/U/F/L/D/B for wide 2-layer moves (Rw, Uw, Fw, Lw, Dw, Bw)!
 * - 'speedcube' (csTimer standard): I=R, K=R', J=U, F=U', D=L, E=L', H=F, G=F', S=D, L=D', A=y', ;=y, M=r', U=Rw, etc.
 */
export class KeyboardController {
  public mode: KeyLayoutMode = 'intuitive';
  public enabled = true;

  private readonly speedMap: Record<string, MultiMoveToken> = {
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
    KeyU: 'Rw',
    KeyM: "Rw'",
    KeyR: "Lw'",
    KeyV: 'Lw',
    KeyA: "y'",
    Semicolon: 'y',
    KeyY: 'x',
    KeyN: "x'",
  };

  private readonly intuitiveMap: Record<
    string,
    { outer: [MultiMoveToken, MultiMoveToken]; wide?: [MultiMoveToken, MultiMoveToken] }
  > = {
    KeyR: { outer: ['R', "R'"], wide: ['Rw', "Rw'"] },
    KeyU: { outer: ['U', "U'"], wide: ['Uw', "Uw'"] },
    KeyF: { outer: ['F', "F'"], wide: ['Fw', "Fw'"] },
    KeyL: { outer: ['L', "L'"], wide: ['Lw', "Lw'"] },
    KeyD: { outer: ['D', "D'"], wide: ['Dw', "Dw'"] },
    KeyB: { outer: ['B', "B'"], wide: ['Bw', "Bw'"] },
    KeyX: { outer: ['x', "x'"] },
    KeyY: { outer: ['y', "y'"] },
    KeyZ: { outer: ['z', "z'"] },
  };

  constructor(private onMove: (token: MultiMoveToken) => void) {
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey) return;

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

      if (this.mode === 'speedcube' && !e.altKey) {
        const mapped = this.speedMap[e.code];
        if (mapped) {
          e.preventDefault();
          this.onMove(mapped);
        }
        return;
      }

      const spec = this.intuitiveMap[e.code];
      if (spec) {
        e.preventDefault();
        const pair = e.altKey && spec.wide ? spec.wide : spec.outer;
        this.onMove(e.shiftKey ? pair[1] : pair[0]);
      }
    });
  }
}
