import type { Intent } from '../sim/types';

/** Intent as one small integer: 2 bits of direction, 7 button bits. */
export function packIntent(i: Intent): number {
  const dir = i.dir === -1 ? 1 : i.dir === 1 ? 2 : 0;
  return dir | (+i.block << 2) | (+i.strike << 3) | (+i.heavy << 4) | (+i.sweep << 5) | (+i.parry << 6) | (+i.dash << 7) | (+i.special << 8);
}

export function unpackIntent(n: number): Intent {
  const d = n & 3;
  return {
    dir: d === 1 ? -1 : d === 2 ? 1 : 0,
    block: !!(n & 4), strike: !!(n & 8), heavy: !!(n & 16), sweep: !!(n & 32), parry: !!(n & 64), dash: !!(n & 128), special: !!(n & 256),
  };
}

/**
 * Delay-based lockstep. The fight simulation is deterministic, so two
 * browsers that feed it the same inputs in the same order stay identical;
 * only button presses cross the network. Local input is scheduled `delay`
 * frames ahead so it usually arrives before the other side needs it; when it
 * has not, the simulation waits rather than guessing.
 */
export class Lockstep {
  private local = new Map<number, number>();
  private remote = new Map<number, number>();
  /** Next frame to schedule local input for. */
  private sent: number;
  /** Next frame to simulate. */
  frame = 0;

  constructor(readonly delay = 4) {
    for (let f = 0; f < delay; f++) {
      this.local.set(f, 0);
      this.remote.set(f, 0);
    }
    this.sent = delay;
  }

  /** Whether local input may be scheduled now (never more than `delay` frames ahead). */
  canSample(): boolean {
    return this.sent < this.frame + this.delay;
  }

  /** Schedule local input; returns the frame it is for, to send to the peer. */
  push(v: number): number {
    const f = this.sent++;
    this.local.set(f, v);
    return f;
  }

  receive(f: number, v: number): void {
    if (f >= this.frame) this.remote.set(f, v);
  }

  ready(): boolean {
    return this.local.has(this.frame) && this.remote.has(this.frame);
  }

  /** Both inputs for the current frame: [local, remote]. */
  take(): [Intent, Intent] {
    const f = this.frame++;
    const l = this.local.get(f) ?? 0;
    const r = this.remote.get(f) ?? 0;
    this.local.delete(f);
    this.remote.delete(f);
    return [unpackIntent(l), unpackIntent(r)];
  }
}
