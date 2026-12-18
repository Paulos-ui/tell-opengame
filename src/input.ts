import { NO_INTENT, type Intent } from './sim/types';

/** Two taps of the same direction inside this window dash that way. */
const DOUBLE_TAP_MS = 240;
const TAP_KEYS = new Set(['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight']);

const GAME_KEYS = new Set([
  'KeyA', 'KeyD', 'KeyS', 'KeyW', 'KeyJ', 'KeyK', 'KeyL', 'KeyF', 'KeyG', 'KeyH', 'KeyQ',
  'Space', 'ShiftLeft', 'ShiftRight', 'ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp',
  'Comma', 'Period', 'Slash', 'Numpad0', 'Numpad1', 'Numpad2', 'Numpad3', 'Enter',
]);

/**
 * solo: one player, every key and the mouse.
 * p1 / p2: two players sharing one keyboard (left hand / right hand).
 */
export type Scheme = 'solo' | 'p1' | 'p2';

/**
 * Keyboard, mouse and touch. Presses are latched until the simulation consumes them,
 * so a tap that lands during hit-stop is never lost.
 */
export class Input {
  private held = new Set<string>();
  private pressed = new Set<string>();
  /** Codes pressed since the last `takeMenu()` — for menus, not gameplay. */
  private menu = new Set<string>();
  enabled = false;
  private stick: -1 | 0 | 1 = 0;
  private stickGuard = false;
  private lastTap: { code: string; t: number } | null = null;

  constructor(target: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (this.enabled && GAME_KEYS.has(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.held.add(e.code);
      this.pressed.add(e.code);
      this.menu.add(e.code);
      if (TAP_KEYS.has(e.code)) {
        const t = this.lastTap;
        if (t && t.code === e.code && e.timeStamp - t.t < DOUBLE_TAP_MS) {
          this.pressed.add(`Twice:${e.code}`);
          this.lastTap = null;
        } else this.lastTap = { code: e.code, t: e.timeStamp };
      } else this.lastTap = null;
    });
    window.addEventListener('keyup', (e) => this.held.delete(e.code));
    window.addEventListener('blur', () => this.held.clear());
    target.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      const code = e.button === 0 ? 'Mouse0' : e.button === 1 ? 'Mouse1' : e.button === 2 ? 'Mouse2' : '';
      if (code) {
        this.pressed.add(code);
        e.preventDefault();
      }
    });
    target.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** The touch pad's left thumb: held direction and guard. */
  steer(dir: -1 | 0 | 1, guard: boolean): void {
    this.stick = dir;
    this.stickGuard = guard;
  }

  /** A touch button: the same latched press as the key it stands for. */
  tap(code: string): void {
    this.pressed.add(code);
  }

  private down(...codes: string[]): boolean {
    return codes.some((c) => this.held.has(c));
  }

  private hit(...codes: string[]): boolean {
    return codes.some((c) => this.pressed.has(c));
  }

  intent(scheme: Scheme = 'solo'): Intent {
    if (!this.enabled) return NO_INTENT;
    if (scheme === 'p1') return this.pad('KeyA', 'KeyD', 'KeyS', ['KeyF'], ['KeyG'], ['KeyH'], ['KeyW'], ['KeyQ', 'ShiftLeft', 'Twice:KeyA', 'Twice:KeyD'], ['KeyR', 'KeyE']);
    if (scheme === 'p2') {
      return this.pad('ArrowLeft', 'ArrowRight', 'ArrowDown', ['Comma', 'Numpad1'], ['Period', 'Numpad2'], ['Slash', 'Numpad3'], ['ArrowUp'], ['ShiftRight', 'Numpad0', 'Twice:ArrowLeft', 'Twice:ArrowRight'], ['Semicolon', 'Quote', 'Numpad4']);
    }
    const left = this.down('KeyA', 'ArrowLeft');
    const right = this.down('KeyD', 'ArrowRight');
    const shift = this.down('ShiftLeft', 'ShiftRight');
    return {
      dir: left === right ? this.stick : left ? -1 : 1,
      block: this.down('KeyS', 'ArrowDown') || this.stickGuard,
      strike: this.hit('KeyJ', 'Mouse0'),
      heavy: this.hit('KeyK', 'Mouse2'),
      sweep: this.hit('KeyL', 'Mouse1'),
      parry: this.hit('Space'),
      dash: this.hit('ShiftLeft', 'ShiftRight', 'Twice:KeyA', 'Twice:KeyD', 'Twice:ArrowLeft', 'Twice:ArrowRight') || (shift && this.hit('KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight')),
      special: this.hit('KeyI', 'KeyE'),
    };
  }

  private pad(l: string, r: string, g: string, st: string[], hv: string[], sw: string[], pa: string[], da: string[], sp: string[]): Intent {
    const left = this.down(l);
    const right = this.down(r);
    return {
      dir: left === right ? 0 : left ? -1 : 1,
      block: this.down(g),
      strike: this.hit(...st),
      heavy: this.hit(...hv),
      sweep: this.hit(...sw),
      parry: this.hit(...pa),
      dash: this.hit(...da),
      special: this.hit(...sp),
    };
  }

  /** Clear edge presses once the simulation has used them. */
  consume(): void {
    this.pressed.clear();
  }

  takeMenu(code: string): boolean {
    const had = this.menu.has(code);
    this.menu.delete(code);
    return had;
  }

  clearMenu(): void {
    this.menu.clear();
  }
}
