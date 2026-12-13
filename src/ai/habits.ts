import { ACTIONS, type ActionId, type DecisionContext, type Trigger } from '../sim/types';

/**
 * A backoff n-gram model of the player's decisions.
 *
 * Every time the player commits to something, we record it under several
 * context keys, from most specific (what just happened + distance + previous
 * action) to least specific (anything). Predictions blend those levels by how
 * much evidence each has, so the model reads you after a handful of examples
 * but still has an opinion in situations it has rarely seen.
 *
 * Counts decay on every update so the model follows a player who changes.
 */

const DECAY = 0.9;
/** Evidence needed before a level is trusted roughly half. */
const TRUST = 2.5;

interface Bucket {
  counts: Partial<Record<ActionId, number>>;
  total: number;
  /** Raw (undecayed) number of observations, for captions like "4 of 5". */
  seen: number;
  seenBy: Partial<Record<ActionId, number>>;
}

export interface Prediction {
  probs: Record<ActionId, number>;
  top: ActionId;
  p: number;
  /** Decayed evidence behind the most specific level that had any. */
  support: number;
}

export interface Habit {
  key: string;
  trigger: Trigger;
  dist?: string;
  action: ActionId;
  p: number;
  seen: number;
  hits: number;
}

export interface HabitSnapshot {
  v: 1;
  buckets: Record<string, Bucket>;
  delays: Record<string, { mean: number; n: number }>;
  observations: number;
}

function keysFor(ctx: DecisionContext): string[] {
  return [
    `t:${ctx.trigger}|d:${ctx.dist}|p:${ctx.prev}`,
    `t:${ctx.trigger}|d:${ctx.dist}`,
    `t:${ctx.trigger}`,
    `d:${ctx.dist}`,
    '*',
  ];
}

function emptyProbs(): Record<ActionId, number> {
  const r = {} as Record<ActionId, number>;
  for (const a of ACTIONS) r[a] = 0;
  return r;
}

export class HabitModel {
  private buckets = new Map<string, Bucket>();
  private delays = new Map<string, { mean: number; n: number }>();
  observations = 0;

  record(ctx: DecisionContext, action: ActionId, delay: number): void {
    this.observations++;
    for (const key of keysFor(ctx)) {
      let b = this.buckets.get(key);
      if (!b) {
        b = { counts: {}, total: 0, seen: 0, seenBy: {} };
        this.buckets.set(key, b);
      }
      for (const a of Object.keys(b.counts) as ActionId[]) b.counts[a]! *= DECAY;
      b.total = b.total * DECAY + 1;
      b.counts[action] = (b.counts[action] ?? 0) + 1;
      b.seen++;
      b.seenBy[action] = (b.seenBy[action] ?? 0) + 1;
    }
    const dk = `t:${ctx.trigger}|a:${action}`;
    const d = this.delays.get(dk) ?? { mean: delay, n: 0 };
    // Moving average that leans on recent timing.
    d.mean = d.n === 0 ? delay : d.mean * 0.7 + delay * 0.3;
    d.n++;
    this.delays.set(dk, d);
  }

  predict(ctx: DecisionContext): Prediction {
    const probs = emptyProbs();
    let remaining = 1;
    let support = 0;
    for (const key of keysFor(ctx)) {
      const b = this.buckets.get(key);
      if (!b || b.total <= 0) continue;
      if (support === 0) support = b.total;
      const w = remaining * (b.total / (b.total + TRUST));
      for (const a of Object.keys(b.counts) as ActionId[]) probs[a] += w * (b.counts[a]! / b.total);
      remaining -= w;
    }
    // Anything left is spread evenly: total ignorance.
    for (const a of ACTIONS) probs[a] += remaining / ACTIONS.length;
    let top: ActionId = 'wait';
    let p = -1;
    for (const a of ACTIONS) if (probs[a] > p) { p = probs[a]; top = a; }
    return { probs, top, p, support };
  }

  /** Mean frames between regaining control and doing `action` after `trigger`. */
  expectedDelay(trigger: Trigger, action: ActionId): number | null {
    const d = this.delays.get(`t:${trigger}|a:${action}`);
    return d && d.n > 0 ? d.mean : null;
  }

  /** The strongest current habits, for the Examiner's notes. */
  habits(minSeen = 4, minP = 0.55): Habit[] {
    const out: Habit[] = [];
    for (const [key, b] of this.buckets) {
      // Only the readable levels: trigger alone, or trigger+distance in neutral.
      const m = /^t:(\w+)(?:\|d:(\w+))?$/.exec(key);
      if (!m) continue;
      const trigger = m[1] as Trigger;
      const dist = m[2];
      if (trigger === 'neutral' && !dist) continue;
      if (trigger !== 'neutral' && dist) continue;
      if (b.seen < minSeen) continue;
      let best: ActionId | null = null;
      let bp = 0;
      for (const a of Object.keys(b.counts) as ActionId[]) {
        const p = b.counts[a]! / b.total;
        if (p > bp) { bp = p; best = a; }
      }
      if (!best || bp < minP) continue;
      out.push({ key, trigger, dist, action: best, p: bp, seen: b.seen, hits: b.seenBy[best] ?? 0 });
    }
    return out.sort((x, y) => y.p * Math.log(1 + y.seen) - x.p * Math.log(1 + x.seen));
  }

  snapshot(): HabitSnapshot {
    return {
      v: 1,
      buckets: Object.fromEntries(this.buckets),
      delays: Object.fromEntries(this.delays),
      observations: this.observations,
    };
  }

  static restore(s: unknown): HabitModel {
    const m = new HabitModel();
    if (!s || typeof s !== 'object' || (s as HabitSnapshot).v !== 1) return m;
    const snap = s as HabitSnapshot;
    for (const [k, b] of Object.entries(snap.buckets ?? {})) {
      if (b && typeof b.total === 'number') m.buckets.set(k, b);
    }
    for (const [k, d] of Object.entries(snap.delays ?? {})) {
      if (d && typeof d.mean === 'number') m.delays.set(k, d);
    }
    m.observations = Number(snap.observations) || 0;
    return m;
  }
}

/** Running record of how often the top prediction was right. */
export class ReadMeter {
  rate = 0;
  calls = 0;
  correct = 0;

  score(predicted: ActionId, actual: ActionId): boolean {
    const hit = predicted === actual;
    this.calls++;
    if (hit) this.correct++;
    // Smooth so a single decision does not swing the gauge wildly.
    this.rate = this.rate * 0.85 + (hit ? 1 : 0) * 0.15;
    return hit;
  }
}
