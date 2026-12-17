import type { Input } from '../input';

/**
 * Two-thumb controls. The left thumb rests anywhere on its half of the glass:
 * slide to walk, pull down to guard, push twice to dash. The right thumb has
 * the attacks, fanned around Strike so each is one short reach away.
 */

const BUTTONS = [
  { id: 'strike', code: 'KeyJ', label: 'Strike' },
  { id: 'heavy', code: 'KeyK', label: 'Heavy' },
  { id: 'sweep', code: 'KeyL', label: 'Sweep' },
  { id: 'parry', code: 'Space', label: 'Parry' },
  { id: 'dash', code: 'ShiftLeft', label: 'Dash' },
  { id: 'power', code: 'KeyI', label: 'Power' },
] as const;

/** Distances in CSS pixels on a 375 px tall screen; scaled for others. */
const REACH = 52;
const DEAD = 11;
const GUARD = 24;
const DOUBLE_PUSH_MS = 280;

export class TouchPad {
  private root = document.createElement('div');
  private stick = document.createElement('div');
  private knob = document.createElement('div');
  private buttons: { el: HTMLElement; code: string }[] = [];
  private power!: HTMLElement;
  private shown = false;

  private stickId = -1;
  private ox = 0;
  private oy = 0;
  private dir: -1 | 0 | 1 = 0;
  private lastPush: { dir: number; at: number } = { dir: 0, at: 0 };
  private pressing = new Map<number, HTMLElement>();

  constructor(private input: Input, onPause: () => void) {
    this.root.id = 'pad';
    this.root.className = 'hidden';
    this.stick.className = 'pad-stick';
    this.stick.innerHTML = '<span class="pad-l">‹</span><span class="pad-r">›</span><span class="pad-g">guard</span>';
    this.knob.className = 'pad-knob';
    this.stick.appendChild(this.knob);
    this.root.appendChild(this.stick);
    for (const b of BUTTONS) {
      const el = document.createElement('div');
      el.className = `pad-btn pad-${b.id}`;
      el.innerHTML = `<span>${b.label}</span>`;
      this.root.appendChild(el);
      this.buttons.push({ el, code: b.code });
      if (b.id === 'power') this.power = el;
    }
    const pause = document.createElement('button');
    pause.className = 'pad-pause';
    pause.type = 'button';
    pause.setAttribute('aria-label', 'Pause');
    pause.addEventListener('pointerdown', (e) => e.stopPropagation());
    pause.addEventListener('click', onPause);
    this.root.appendChild(pause);
    document.getElementById('stage')!.after(this.root);

    this.root.addEventListener('pointerdown', (e) => this.onDown(e));
    this.root.addEventListener('pointermove', (e) => { if (e.pointerId === this.stickId) this.steer(e.clientX, e.clientY); });
    for (const t of ['pointerup', 'pointercancel'] as const) this.root.addEventListener(t, (e) => this.onUp(e));
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  show(v: boolean): void {
    if (v === this.shown) return;
    this.shown = v;
    this.root.classList.toggle('hidden', !v);
    if (!v) this.release();
  }

  /** 0–100: the gold ring around Power closes as the meter fills. */
  setPower(meter: number): void {
    this.power.style.setProperty('--fill', `${Math.min(100, Math.floor(meter))}%`);
    this.power.classList.toggle('full', meter >= 100);
  }

  private get scale(): number {
    return Math.max(0.8, Math.min(1.35, Math.min(window.innerWidth, window.innerHeight) / 375));
  }

  private onDown(e: PointerEvent): void {
    e.preventDefault();
    // Throws if the finger has already left the glass.
    try { this.root.setPointerCapture(e.pointerId); } catch { return; }
    if (e.clientX < window.innerWidth * 0.46) {
      if (this.stickId !== -1) return;
      this.stickId = e.pointerId;
      this.ox = e.clientX;
      this.oy = e.clientY;
      this.stick.classList.add('held');
      this.stick.style.left = `${this.ox}px`;
      this.stick.style.top = `${this.oy}px`;
      this.steer(e.clientX, e.clientY);
      return;
    }
    // Take the nearest button, with some forgiveness around its edge.
    let best: { el: HTMLElement; code: string } | null = null;
    let bestD = 1.4;
    for (const b of this.buttons) {
      const r = b.el.getBoundingClientRect();
      const d = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)) / (r.width / 2);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    if (!best) return;
    this.input.tap(best.code);
    best.el.classList.add('down');
    this.pressing.set(e.pointerId, best.el);
    navigator.vibrate?.(9);
  }

  private onUp(e: PointerEvent): void {
    if (e.pointerId === this.stickId) this.dropStick();
    this.pressing.get(e.pointerId)?.classList.remove('down');
    this.pressing.delete(e.pointerId);
  }

  private steer(x: number, y: number): void {
    const k = this.scale;
    const reach = REACH * k;
    // The centre trails the thumb, so reversing never needs a long slide back.
    if (x - this.ox > reach) this.ox = x - reach;
    if (this.ox - x > reach) this.ox = x + reach;
    if (y < this.oy) this.oy = y;
    if (y - this.oy > reach) this.oy = y - reach;
    const dx = x - this.ox;
    const dy = y - this.oy;
    const guard = dy > GUARD * k && dy > Math.abs(dx) * 0.9;
    const dir: -1 | 0 | 1 = guard || Math.abs(dx) < DEAD * k ? 0 : dx < 0 ? -1 : 1;
    if (dir !== 0 && dir !== this.dir) {
      const now = performance.now();
      if (this.lastPush.dir === dir && now - this.lastPush.at < DOUBLE_PUSH_MS) {
        this.input.tap('ShiftLeft');
        this.lastPush = { dir: 0, at: 0 };
      } else this.lastPush = { dir, at: now };
    }
    this.dir = dir;
    this.input.steer(dir, guard);
    this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    this.stick.classList.toggle('guarding', guard);
  }

  private dropStick(): void {
    this.stickId = -1;
    this.dir = 0;
    this.input.steer(0, false);
    this.knob.style.transform = '';
    this.stick.classList.remove('held', 'guarding');
    this.stick.style.left = this.stick.style.top = '';
  }

  private release(): void {
    this.dropStick();
    for (const el of this.pressing.values()) el.classList.remove('down');
    this.pressing.clear();
  }
}
