/**
 * The pointer as a little chronophotograph: a stick figure that runs when the
 * mouse moves, leaves fading strobe exposures behind it, stands at guard when
 * still, and throws a strike on click. Drawn on its own small canvas layer;
 * the system cursor is hidden only while this layer is working.
 */


const TRAIL = 7;
const SIZE = 44;

interface Ghost {
  x: number;
  y: number;
  phase: number;
  dir: number;
  speed: number;
  punch: number;
}

export class MotionCursor {
  private cv = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private x = -100;
  private y = -100;
  private vx = 0;
  private phase = 0;
  private speed = 0;
  private dir = 1;
  private punch = 0;
  private ghosts: Ghost[] = [];
  private last = performance.now();
  private lastGhost = 0;
  private active = false;
  private reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private dpr = Math.min(2, window.devicePixelRatio || 1);
  /** Whether the figure is drawn over a light surface (menus are dark: paper ink). */
  ink = '#efe6cf';

  constructor() {
    const c = this.cv;
    c.className = 'motion-cursor';
    c.setAttribute('aria-hidden', 'true');
    this.ctx = c.getContext('2d')!;
    this.resize();
    document.body.appendChild(c);
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return this.enable(false);
      this.enable(true);
      const dt = Math.max(1, e.timeStamp - this.last);
      this.last = e.timeStamp;
      const dx = e.clientX - this.x;
      if (this.x > -50) this.vx = this.vx * 0.6 + (dx / dt) * 16 * 0.4;
      this.x = e.clientX;
      this.y = e.clientY;
    }, { passive: true });
    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') this.punch = 1;
    }, { passive: true });
    document.addEventListener('mouseleave', () => { this.x = -100; });
    const loop = (t: number) => {
      this.frame(t);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  private enable(on: boolean): void {
    if (on === this.active) return;
    this.active = on;
    document.documentElement.classList.toggle('motion-cursor-on', on);
    this.cv.style.display = on ? 'block' : 'none';
  }

  private resize(): void {
    this.cv.width = Math.round(innerWidth * this.dpr);
    this.cv.height = Math.round(innerHeight * this.dpr);
  }

  private frame(t: number): void {
    const dt = Math.min(0.05, (t - (this.lastT ?? t)) / 1000);
    this.lastT = t;
    if (!this.active) return;
    this.vx *= Math.pow(0.02, dt);
    const sp = Math.min(1, Math.abs(this.vx) / 9);
    this.speed += (sp - this.speed) * Math.min(1, dt * 10);
    if (Math.abs(this.vx) > 0.6) this.dir = Math.sign(this.vx);
    this.phase += dt * (4 + this.speed * 10);
    this.punch = Math.max(0, this.punch - dt * 4.5);

    if (!this.reduced && this.speed > 0.15 && t - this.lastGhost > 55) {
      this.lastGhost = t;
      this.ghosts.push({ x: this.x, y: this.y, phase: this.phase, dir: this.dir, speed: this.speed, punch: this.punch });
      if (this.ghosts.length > TRAIL) this.ghosts.shift();
    } else if (this.speed <= 0.15 && this.ghosts.length && t - this.lastGhost > 70) {
      this.lastGhost = t;
      this.ghosts.shift();
    }

    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.cv.width, this.cv.height);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ghosts.forEach((g, i) => this.figure(g, 0.08 + (i / this.ghosts.length) * 0.25));
    this.figure({ x: this.x, y: this.y, phase: this.phase, dir: this.dir, speed: this.speed, punch: this.punch }, 1);
  }

  private lastT: number | undefined;

  /** The hotspot is the leading fist: the figure stands just behind and below it. */
  private figure(g: Ghost, alpha: number): void {
    const ctx = this.ctx;
    const s = SIZE / 44;
    const run = g.speed;
    const ph = g.phase;
    const sw = Math.sin(ph) * run;
    const bob = Math.abs(Math.cos(ph)) * 2.2 * run;
    const lean = 0.12 + run * 0.28;
    const P = g.punch;
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.scale(-g.dir * s, s);
    // Local frame: fist at (0,0); body to the right (+x) after mirroring, facing -x.
    const hip = [14, 26 - bob];
    const neck = [hip[0] - Math.sin(lean) * 15, hip[1] - Math.cos(lean) * 15];
    const head = [neck[0] - 1.5, neck[1] - 5.5];
    const leg = (a: number) => {
      const knee = [hip[0] + Math.sin(a) * 9, hip[1] + Math.cos(a) * 9];
      const bend = Math.max(0, -Math.sin(a + 0.6)) * 1.1 + 0.15;
      const foot = [knee[0] + Math.sin(a - bend) * 9, knee[1] + Math.cos(a - bend) * 9];
      return [knee, foot];
    };
    const [k1, f1] = leg(-0.15 + sw * 0.9 - 0.05);
    const [k2, f2] = leg(0.25 - sw * 0.9);
    // Lead arm reaches toward the hotspot when punching; guard otherwise.
    const guardFist = [neck[0] - 6, neck[1] + 2];
    const fist = [guardFist[0] + (0 - guardFist[0]) * P, guardFist[1] + (0 - guardFist[1]) * P];
    const elbowL = [(neck[0] + fist[0]) / 2 + 1, (neck[1] + fist[1]) / 2 + 4 * (1 - P)];
    const rear = [neck[0] - 2 + Math.sin(ph + 1) * 5 * run, neck[1] + 8];
    const elbowR = [neck[0] + 3, neck[1] + 5];

    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const stroke = (w: number, col: string) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = w;
      ctx.beginPath();
      const seg = (pts: number[][]) => {
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      };
      seg([hip, k1, f1]);
      seg([hip, k2, f2]);
      seg([hip, neck]);
      seg([neck, elbowL, fist]);
      seg([neck, elbowR, rear]);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(head[0], head[1], 4.2, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
    };
    if (alpha === 1) stroke(5.2, 'rgba(10,8,6,0.85)');
    stroke(2.6, alpha === 1 ? this.ink : '#c9bda0');
    if (alpha === 1) {
      // The safelight-red hotspot, so aiming stays precise.
      ctx.beginPath();
      ctx.arc(0, 0, 2.1 + P * 2, 0, Math.PI * 2);
      ctx.fillStyle = '#d2382c';
      ctx.fill();
    }
    ctx.restore();
  }
}
