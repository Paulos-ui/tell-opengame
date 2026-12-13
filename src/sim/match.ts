import { Fighter } from './fighter';
import { BODY_GAP, PARRY, ROUND_SECONDS, WALL } from './moves';
import { BASE_STATS, type FighterStats } from './stats';
import { NO_INTENT, type Intent, type SimEvent } from './types';

export type Phase = 'intro' | 'fight' | 'roundOver' | 'matchOver';

export const ROUNDS_TO_WIN = 2;
const INTRO_FRAMES = 110;
const KO_SETTLE_FRAMES = 70;
const START_X = 1.6;

/**
 * Deterministic match simulation: two fighters, rounds, hit resolution.
 * Rendering and AI only read from it and feed intents in.
 */
export class Match {
  readonly fighters: [Fighter, Fighter];
  /** Simulation frames advanced (excludes hitstop). */
  tick = 0;
  hitstop = 0;
  /** Frames of half-speed slow motion remaining (counted in real frames). */
  slowmo = 0;
  phase: Phase = 'intro';
  phaseFrame = 0;
  round = 1;
  wins: [number, number] = [0, 0];
  timer = ROUND_SECONDS * 60;
  roundWinner: 0 | 1 | -1 = -1;
  events: SimEvent[] = [];
  private realFrame = 0;

  constructor(stats: [FighterStats, FighterStats] = [BASE_STATS, BASE_STATS]) {
    this.fighters = [new Fighter(0, -START_X, stats[0]), new Fighter(1, START_X, stats[1])];
    this.events.push({ type: 'roundStart', round: 1 });
  }

  get frozen(): boolean {
    return this.hitstop > 0;
  }

  /** Whether the next call to step() will advance the simulation. */
  willAdvance(): boolean {
    if (this.hitstop > 0) return false;
    if (this.slowmo > 0) return (this.realFrame + 1) % 2 !== 0;
    return true;
  }

  /** Advance one real (display) frame. Returns true if the sim moved. */
  step(intents: [Intent, Intent]): boolean {
    this.realFrame++;
    this.phaseFrame++;
    if (this.hitstop > 0) {
      this.hitstop--;
      return false;
    }
    if (this.slowmo > 0) {
      this.slowmo--;
      if (this.realFrame % 2 === 0) return false;
    }

    const live = this.phase === 'fight';
    const i0 = live ? intents[0] : NO_INTENT;
    const i1 = live ? intents[1] : NO_INTENT;
    const [a, b] = this.fighters;

    if (this.phase === 'intro' && this.phaseFrame >= INTRO_FRAMES) {
      this.phase = 'fight';
      this.phaseFrame = 0;
      a.readySince = b.readySince = this.tick;
    }

    const order = Math.sign(b.x - a.x) || 1;
    a.update(i0, b, this.tick, this.events);
    b.update(i1, a, this.tick, this.events);
    this.separate(order);
    if (live) this.resolveHits();

    if (live) {
      this.timer--;
      if (a.hp <= 0 || b.hp <= 0 || this.timer <= 0) this.endRound(this.timer <= 0 && a.hp > 0 && b.hp > 0);
    } else if (this.phase === 'roundOver' && this.phaseFrame === KO_SETTLE_FRAMES) {
      const w = this.roundWinner;
      if (w !== -1) this.fighters[w].enter('win');
    }

    this.tick++;
    return true;
  }

  /** `dir` is which side B was on before this frame's movement: fighters cannot pass through each other. */
  private separate(dir: number): void {
    const [a, b] = this.fighters;
    for (const f of this.fighters) f.x = Math.max(-WALL, Math.min(WALL, f.x));
    const overlap = BODY_GAP - (b.x - a.x) * dir;
    if (overlap > 0) {
      // Push apart, but never through a wall: whoever is cornered stays put.
      let pa = overlap / 2;
      let pb = overlap / 2;
      if (Math.abs(a.x - dir * pa) > WALL) { pb += pa; pa = 0; }
      if (Math.abs(b.x + dir * pb) > WALL) { pa += pb; pb = 0; }
      a.x -= dir * pa;
      b.x += dir * pb;
      a.x = Math.max(-WALL, Math.min(WALL, a.x));
      b.x = Math.max(-WALL, Math.min(WALL, b.x));
    }
  }

  private resolveHits(): void {
    const [a, b] = this.fighters;
    // Resolve both directions against the same pre-hit state so trades work.
    const ra = this.check(a, b);
    const rb = this.check(b, a);
    ra?.();
    rb?.();
  }

  private check(att: Fighter, def: Fighter): (() => void) | null {
    if (!att.attackActive || att.attackResult !== 'none') return null;
    const m = att.move!;
    if (Math.abs(att.x - def.x) > m.reach) return null;
    const x = (att.x + def.x) / 2;

    if (def.parryActive) {
      return () => {
        att.attackResult = 'parried';
        att.getParried();
        def.startMove(def.moves.riposte, this.events);
        def.facing = att.x > def.x ? 1 : -1;
        this.hitstop = Math.max(this.hitstop, PARRY.hitstop);
        this.slowmo = 36;
        this.events.push({ type: 'parry', who: def.id, x });
      };
    }
    if (m.height === 'high' && def.lowProfile) return null;
    if ((def.state === 'block' || def.state === 'blockstun') && m.height !== 'low') {
      return () => {
        att.attackResult = 'blocked';
        def.takeBlock(m);
        att.pushBack(m.knockback * 0.4, 8);
        this.hitstop = Math.max(this.hitstop, Math.ceil(m.hitstop * 0.6));
        this.events.push({ type: 'block', who: def.id, move: m.id, x });
      };
    }
    if (m.height === 'low' && def.lowArmor) {
      return () => {
        att.attackResult = 'armored';
        def.hp = Math.max(0, def.hp - def.hurt(m.damage / 2));
        this.hitstop = Math.max(this.hitstop, 4);
        this.events.push({ type: 'armor', who: def.id, x });
      };
    }
    return () => {
      att.attackResult = 'hit';
      const damage = def.takeHit(m);
      this.hitstop = Math.max(this.hitstop, m.hitstop);
      this.events.push({ type: 'hit', who: def.id, move: m.id, damage, x });
      if (m.knockdown) this.events.push({ type: 'knockdown', who: def.id });
    };
  }

  private endRound(timeout: boolean): void {
    const [a, b] = this.fighters;
    let winner: 0 | 1 | -1;
    if (a.hp === b.hp) winner = -1;
    else winner = a.hp > b.hp ? 0 : 1;
    this.roundWinner = winner;
    if (winner !== -1) {
      this.wins[winner]++;
      const loser = this.fighters[1 - winner];
      if (loser.hp <= 0) {
        loser.enter('ko');
        this.events.push({ type: 'ko', who: loser.id });
      }
    }
    this.phase = 'roundOver';
    this.phaseFrame = 0;
    this.slowmo = 50;
    this.events.push({ type: 'roundEnd', winner, timeout });
    if (winner !== -1 && this.wins[winner] >= ROUNDS_TO_WIN) {
      this.events.push({ type: 'matchEnd', winner });
    }
  }

  get matchWinner(): 0 | 1 | -1 {
    if (this.wins[0] >= ROUNDS_TO_WIN) return 0;
    if (this.wins[1] >= ROUNDS_TO_WIN) return 1;
    return -1;
  }

  /** Called by the game once the round-end presentation has finished. */
  nextRound(): void {
    if (this.matchWinner !== -1) {
      this.phase = 'matchOver';
      return;
    }
    if (this.roundWinner !== -1) this.round++;
    this.fighters[0].reset(-START_X);
    this.fighters[1].reset(START_X);
    this.timer = ROUND_SECONDS * 60;
    this.phase = 'intro';
    this.phaseFrame = 0;
    this.hitstop = 0;
    this.slowmo = 0;
    this.roundWinner = -1;
    this.events.push({ type: 'roundStart', round: this.round });
  }

  drainEvents(): SimEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }
}
