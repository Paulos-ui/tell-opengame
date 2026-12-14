import type { Match } from '../sim/match';
import { MOVES, PARRY } from '../sim/moves';
import { NO_INTENT, distBand, type ActionId, type Intent } from '../sim/types';
import type { HabitModel } from './habits';

/**
 * The Examiner: the AI opponent. It plays by the same rules as the player —
 * it only ever produces an Intent — and it sees the player's moves with a
 * human-like reaction delay. Its edge comes from the habit model: when the
 * model is confident about what the player will do next, it commits to the
 * counter before the player acts. That commitment is exposed as `read` so the
 * renderer can show the prediction on screen.
 */

export type CounterId = 'sweep' | 'parry' | 'strike' | 'heavy' | 'block' | 'dashIn' | 'bait' | 'press';

export interface Read {
  predicted: ActionId;
  counter: CounterId;
  p: number;
  /** Sim tick the counter was committed. */
  committedAt: number;
  /** Sim tick the player is expected to act. */
  expectedAt: number;
  outcome: 'pending' | 'confirmed' | 'broken';
}

export type ExaminerEvent =
  | { type: 'readCommitted'; read: Read }
  | { type: 'readResolved'; read: Read };

interface Step {
  at: number;
  until: number;
  intent: Partial<Intent>;
  /** Keep holding block/direction for this many frames after it fires. */
  holdFor: number;
}

interface Seen {
  state: string;
  frame: number;
  move: string | null;
  result: string;
  x: number;
}

const THRESHOLD = [0.62, 0.5, 0.43, 0.4, 0.38];
const REACTION = [16, 14, 13, 12, 12];
const REACT_BLOCK = [0.35, 0.5, 0.62, 0.7, 0.7];

export class Examiner {
  read: Read | null = null;
  events: ExaminerEvent[] = [];
  private plan: Step[] = [];
  private seen: Seen[] = [];
  private lastReadKey = '';
  private nextNeutral = 0;
  private held: Partial<Intent> | null = null;
  private heldUntil = 0;

  /** Frame data of the body the Examiner is currently driving. */
  private mv = MOVES;

  /**
   * `skill` 0–1 sets how sharp the Examiner is: reaction time, how sure it must
   * be before committing to a read, and how fast it acts in neutral. 0.6 is the
   * standard examination.
   */
  constructor(private model: HabitModel, private rng: () => number = Math.random, private skill = 0.6) {}

  reset(): void {
    this.plan = [];
    this.seen = [];
    this.read = null;
    this.lastReadKey = '';
    this.held = null;
  }

  private perceive(match: Match): Seen | null {
    const r = Math.min(match.round - 1, REACTION.length - 1);
    const delay = Math.max(8, REACTION[r] + Math.round((0.6 - this.skill) * 10));
    const idx = this.seen.length - 1 - delay;
    return idx >= 0 ? this.seen[idx] : null;
  }

  /** Called once per simulation tick. */
  think(match: Match): Intent {
    const me = match.fighters[1];
    const pl = match.fighters[0];
    this.mv = me.moves;
    this.seen.push({
      state: pl.state, frame: pl.frame, move: pl.move?.id ?? null, result: pl.attackResult, x: pl.x,
    });
    if (this.seen.length > 40) this.seen.shift();
    if (match.phase !== 'fight') return NO_INTENT;

    const tick = match.tick;
    const roundIdx = Math.min(match.round - 1, THRESHOLD.length - 1);
    const dist = Math.abs(me.x - pl.x);
    const toward: 1 | -1 = pl.x > me.x ? 1 : -1;

    this.expireRead(tick);

    // 1. Execute any committed plan.
    const step = this.plan[0];
    if (step && tick >= step.at) {
      if (tick > step.until) {
        this.plan.shift();
      } else if (me.actionable) {
        this.plan.shift();
        if (step.holdFor > 0) this.hold({ block: step.intent.block, dir: step.intent.dir }, tick, step.holdFor);
        return this.resolveDir({ ...NO_INTENT, ...step.intent }, toward);
      }
    }
    if (this.held && tick <= this.heldUntil) return this.resolveDir({ ...NO_INTENT, ...this.held }, toward);
    this.held = null;
    if (this.plan.length > 0) return NO_INTENT;

    if (!me.actionable) return NO_INTENT;

    // Spend a full meter when the power can reach, sooner the sharper it is.
    if (me.meterFull) {
      const sp = me.moves.special;
      const inRange = me.special === 'mirror' || me.special === 'surge' ? dist < 2.6 : dist <= sp.reach + 0.1;
      if (inRange && this.rng() < 0.03 + this.skill * 0.05) return { ...NO_INTENT, special: true };
    }

    // 2. Punish what it has (belatedly) seen.
    const seen = this.perceive(match);
    if (seen) {
      const whiffing =
        seen.state === 'parryWhiff' ||
        (seen.state === 'attack' && seen.move && seen.result !== 'hit' &&
          seen.frame >= pl.moves[seen.move as keyof typeof MOVES].startup + pl.moves[seen.move as keyof typeof MOVES].active);
      if (whiffing && (pl.state === 'parryWhiff' || pl.state === 'attack') && dist <= this.mv.strike.reach + 0.1) {
        if (this.rng() < 0.75) return { ...NO_INTENT, strike: true };
      }
      // React to a slow wind-up the Examiner has had time to see.
      if (seen.state === 'attack' && seen.move === 'heavy' && seen.frame < pl.moves.heavy.startup - 2 &&
          dist <= pl.moves.heavy.reach + 0.6 && this.rng() < REACT_BLOCK[roundIdx] * (0.5 + this.skill * 0.85)) {
        this.hold({ block: true }, tick, 14);
        return { ...NO_INTENT, block: true };
      }
    }

    // 3. Read the player and commit to a counter.
    if (pl.actionable && this.model.observations >= 4) {
      const ctx = { trigger: pl.trigger, dist: distBand(dist), prev: pl.prevAction };
      const key = `${pl.readySince}|${ctx.trigger}|${ctx.dist}|${ctx.prev}`;
      if (key !== this.lastReadKey) {
        this.lastReadKey = key;
        const pred = this.model.predict(ctx);
        if (pred.p >= THRESHOLD[roundIdx] + (0.6 - this.skill) * 0.25 && pred.support >= 2) {
          const d = this.model.expectedDelay(ctx.trigger, pred.top) ?? 10;
          const expectedAt = Math.max(tick + 2, pl.readySince + Math.round(d));
          const counter = this.counterFor(pred.top, dist, expectedAt, tick);
          if (counter) {
            this.read = { predicted: pred.top, counter, p: pred.p, committedAt: tick, expectedAt, outcome: 'pending' };
            this.events.push({ type: 'readCommitted', read: this.read });
            return NO_INTENT;
          }
        }
      }
    }

    // 4. Neutral game.
    return this.neutral(tick, dist, toward, me.trigger);
  }

  private hold(intent: Partial<Intent>, tick: number, frames: number): void {
    this.held = intent;
    this.heldUntil = tick + frames;
  }

  /** Plans store `dir: 1` meaning "toward the player" and `-1` meaning away. */
  private resolveDir(i: Intent, toward: 1 | -1): Intent {
    return { ...i, dir: (i.dir === 0 ? 0 : i.dir === 1 ? toward : (-toward as 1 | -1)) };
  }

  private schedule(at: number, intent: Partial<Intent>, window = 6, holdFor = 0): void {
    this.plan.push({ at, until: at + window, intent, holdFor });
  }

  private counterFor(a: ActionId, dist: number, T: number, now: number): CounterId | null {
    const r = this.rng();
    switch (a) {
      case 'strike':
        if (dist > this.mv.strike.reach + 0.9) return null;
        if (r < 0.55) { this.schedule(Math.max(now, T - 1), { sweep: true }); return 'sweep'; }
        this.schedule(Math.max(now, T), { parry: true });
        return 'parry';
      case 'heavy':
        if (dist <= this.mv.strike.reach) { this.schedule(Math.max(now, T + 2), { strike: true }); return 'strike'; }
        if (r < 0.5) { this.schedule(Math.max(now, T + this.mv.heavy.startup - PARRY.window[1] + 2), { parry: true }); return 'parry'; }
        this.schedule(Math.max(now, T), { block: true }, 6, 24);
        return 'block';
      case 'sweep':
        if (dist > this.mv.heavy.reach + 0.5) return null;
        this.schedule(Math.max(now, T - 5), { heavy: true });
        return 'heavy';
      case 'block':
        if (dist <= this.mv.sweep.reach + 0.2) { this.schedule(Math.max(now, T), { sweep: true }); return 'sweep'; }
        this.schedule(now, { dash: true, dir: 1 });
        this.schedule(now + 15, { sweep: true }, 8);
        return 'sweep';
      case 'parry':
        this.schedule(now, { dir: -1 }, 4, 10);
        this.schedule(Math.max(now + 12, T + PARRY.total), { heavy: true }, 10);
        return 'bait';
      case 'dashIn':
        if (dist < 1.2) return null;
        this.schedule(Math.max(now, T + 7), { strike: true }, 8);
        return 'strike';
      case 'dashOut':
      case 'retreat':
        this.schedule(Math.max(now, T + 1), { dash: true, dir: 1 });
        this.schedule(Math.max(now, T + 1) + 15, { strike: true }, 8);
        return 'dashIn';
      case 'advance':
        if (dist > this.mv.heavy.reach + 1.4) return null;
        this.schedule(Math.max(now, T + 3), dist > 2.1 ? { heavy: true } : { strike: true }, 10);
        return dist > 2.1 ? 'heavy' : 'strike';
      case 'wait':
        this.schedule(now, { dir: 1 }, 4, 16);
        this.schedule(now + 18, r < 0.5 ? { sweep: true } : { heavy: true }, 10);
        return 'press';
    }
  }

  /** Called by the game for every player decision, before the model learns it. */
  onPlayerDecision(action: ActionId): void {
    const r = this.read;
    if (!r || r.outcome !== 'pending') return;
    const same =
      action === r.predicted ||
      (r.predicted === 'retreat' && action === 'dashOut') ||
      (r.predicted === 'dashOut' && action === 'retreat');
    r.outcome = same ? 'confirmed' : 'broken';
    this.events.push({ type: 'readResolved', read: r });
    if (!same) {
      // A broken read leaves the Examiner exposed: drop the rest of the plan.
      this.plan = this.plan.slice(0, 1);
    }
  }

  private expireRead(tick: number): void {
    const r = this.read;
    if (r && r.outcome === 'pending' && tick > r.expectedAt + 50) {
      this.read = null;
    } else if (r && r.outcome !== 'pending' && tick > r.expectedAt + 40) {
      this.read = null;
    }
  }

  private neutral(tick: number, dist: number, toward: 1 | -1, trigger: string): Intent {
    if (tick < this.nextNeutral) return this.held ? this.resolveDir({ ...NO_INTENT, ...this.held }, toward) : NO_INTENT;
    const r = this.rng();
    this.nextNeutral = tick + 10 + Math.floor(this.rng() * 14) + Math.max(0, Math.round((0.6 - this.skill) * 14));

    if (trigger === 'afterHit' && r < 0.4) { this.hold({ block: true }, tick, 16); return { ...NO_INTENT, block: true }; }

    if (dist > 2.8) {
      if (r < 0.12) return { ...NO_INTENT, dash: true, dir: toward };
      this.hold({ dir: 1 }, tick, 18);
      return { ...NO_INTENT, dir: toward };
    }
    if (dist < 1.45) {
      if (r < 0.3) return { ...NO_INTENT, strike: true };
      if (r < 0.52) { this.hold({ block: true }, tick, 14); return { ...NO_INTENT, block: true }; }
      if (r < 0.66) return { ...NO_INTENT, sweep: true };
      if (r < 0.8) return { ...NO_INTENT, dash: true, dir: (-toward) as 1 | -1 };
      this.hold({ dir: -1 }, tick, 12);
      return { ...NO_INTENT, dir: (-toward) as 1 | -1 };
    }
    // Mid range: probe.
    if (r < 0.1) return { ...NO_INTENT, heavy: true };
    if (r < 0.18) return { ...NO_INTENT, sweep: true };
    if (r < 0.26) { this.schedule(tick, { dash: true, dir: 1 }); this.schedule(tick + 14, { strike: true }, 8); return NO_INTENT; }
    if (r < 0.55) { this.hold({ dir: 1 }, tick, 10); return { ...NO_INTENT, dir: toward }; }
    if (r < 0.7) { this.hold({ dir: -1 }, tick, 8); return { ...NO_INTENT, dir: (-toward) as 1 | -1 }; }
    return NO_INTENT;
  }
}
