import * as THREE from 'three';

export type Burst = 'spark' | 'sweat' | 'dust';

const MAX = 600;
const GRAVITY = -9.0;

const COLOR: Record<Burst, [number, number, number]> = {
  spark: [1.0, 0.78, 0.45],
  sweat: [0.78, 0.86, 0.95],
  dust: [0.55, 0.47, 0.38],
};

function dotTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.7)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

/**
 * What a blow throws off the body: sparks of light at the contact point,
 * a spray of sweat, dust from the floor on a knockdown. Purely visual: it
 * lives outside the simulation, so online play stays in step.
 */
export class Impacts {
  readonly points: THREE.Points;
  private pos = new Float32Array(MAX * 3);
  private col = new Float32Array(MAX * 3);
  private vel = new Float32Array(MAX * 3);
  private life = new Float32Array(MAX);
  private span = new Float32Array(MAX);
  private base = new Float32Array(MAX * 3);
  private drag = new Float32Array(MAX);
  private next = 0;

  constructor(layer: number) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.PointsMaterial({
      size: 0.05, map: dotTexture(), vertexColors: true, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.layers.set(layer);
    for (let i = 0; i < MAX; i++) this.pos[i * 3 + 1] = -100;
  }

  /** Throw `n` particles from (x, y), mostly away from the attacker along `dir`. */
  emit(kind: Burst, x: number, y: number, dir: 1 | -1, n: number): void {
    const [r, g, b] = COLOR[kind];
    for (let k = 0; k < n; k++) {
      const i = this.next;
      this.next = (this.next + 1) % MAX;
      const a = Math.random() * Math.PI * 2;
      const speed = kind === 'spark' ? 2.5 + Math.random() * 4.5 : kind === 'sweat' ? 1.2 + Math.random() * 2.6 : 0.4 + Math.random() * 1.2;
      const along = kind === 'dust' ? (Math.random() - 0.5) * 2 : 0.6 + Math.random() * 0.8;
      this.pos[i * 3] = x + (Math.random() - 0.5) * 0.08;
      this.pos[i * 3 + 1] = y + (Math.random() - 0.5) * 0.12;
      this.pos[i * 3 + 2] = (Math.random() - 0.5) * 0.2;
      this.vel[i * 3] = dir * along * speed + Math.cos(a) * speed * 0.35;
      this.vel[i * 3 + 1] = kind === 'dust' ? 0.3 + Math.random() * 0.9 : Math.sin(a) * speed * 0.6 + 0.8;
      this.vel[i * 3 + 2] = (Math.random() - 0.5) * speed * 0.6;
      this.span[i] = this.life[i] = kind === 'spark' ? 0.18 + Math.random() * 0.25 : kind === 'sweat' ? 0.45 + Math.random() * 0.4 : 0.8 + Math.random() * 0.7;
      this.drag[i] = kind === 'dust' ? 2.2 : kind === 'spark' ? 3.5 : 0.8;
      const lift = kind === 'spark' ? 1.6 : 1;
      this.base[i * 3] = r * lift;
      this.base[i * 3 + 1] = g * lift;
      this.base[i * 3 + 2] = b * lift;
    }
  }

  update(dt: number): void {
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const j = i * 3;
      if (this.life[i] <= 0) {
        this.pos[j + 1] = -100;
        this.col[j] = this.col[j + 1] = this.col[j + 2] = 0;
        continue;
      }
      const d = Math.exp(-this.drag[i] * dt);
      this.vel[j] *= d;
      this.vel[j + 2] *= d;
      this.vel[j + 1] = this.vel[j + 1] * d + GRAVITY * dt * (this.drag[i] > 2 ? 0.15 : 1);
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] = Math.max(0.01, this.pos[j + 1] + this.vel[j + 1] * dt);
      this.pos[j + 2] += this.vel[j + 2] * dt;
      const f = this.life[i] / this.span[i];
      this.col[j] = this.base[j] * f;
      this.col[j + 1] = this.base[j + 1] * f;
      this.col[j + 2] = this.base[j + 2] * f;
    }
    const geo = this.points.geometry;
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  }

  clear(): void {
    this.life.fill(0);
    this.col.fill(0);
    for (let i = 0; i < MAX; i++) this.pos[i * 3 + 1] = -100;
  }
}
