import { DASH, KNOCKDOWN_FRAMES, PARRY, WALK_SPEED, WALL, moveTotal, type MoveDef, type MoveId } from './moves';
import { BASE_STATS, buildMoves, parryWindow, type FighterStats } from './stats';
import { METER_MAX, MIRROR, SURGE, type SpecialKind } from './specials';
import { distBand, type ActionId, type Intent, type SimEvent, type StateKind, type Trigger } from './types';

type Buffered = 'strike' | 'heavy' | 'sweep' | 'parry' | 'dash' | 'special';

const BUFFER_FRAMES = 6;
const WALK_LOG_FRAMES = 6;
const WAIT_LOG_FRAMES = 45;
const WALL_LIMIT = WALL - 0.05;
/** Frames to reach full walking speed from a standstill, and to stop from it. */
const WALK_ACCEL_FRAMES = 5;
const WALK_STOP_FRAMES = 4;
/** From this dash frame on, a buffered attack or parry cuts the dash short. */
const DASH_CANCEL_FROM = 8;
/** Share of walking speed a finished dash carries into the next step. */
const DASH_CARRY = 0.6;

export type AttackResult = 'none' | 'hit' | 'blocked' | 'parried' | 'armored';

export class Fighter {
  x: number;
  facing: 1 | -1;
  hp: number;
  readonly maxHp: number;
  moves: Record<MoveId, MoveDef>;
  /** The power this fighter's meter buys (after `copy` is resolved). */
  special: SpecialKind;
  /** 0–100; full buys the special. Kept between rounds. */
  meter = 0;
  /** Frames of `surge` left. */
  surge = 0;
  /** True while the current parry stance is the `mirror` power. */
  mirror = false;
  /** Set on the frame a `blink` relocates the fighter. */
  teleported = false;
  /** Set when a power that needs no contact (surge) claims the ground. */
  claimGround = false;
  private readonly parryWin: [number, number];
  state: StateKind = 'idle';
  /** Frames spent in the current state. */
  frame = 0;
  move: MoveDef | null = null;
  attackResult: AttackResult = 'none';
  stun = 0;
  dashDir: 1 | -1 = 1;
  /** Remaining knockback distance and the frames to spread it over. */
  kb = 0;
  private kbFrames = 0;
  walkDir: -1 | 0 | 1 = 0;
  /** Ground speed while walking, standing or guarding: eases in and out instead of snapping. */
  vel = 0;

  // Habit bookkeeping
  trigger: Trigger = 'neutral';
  prevAction: ActionId | 'none' = 'none';
  readySince = 0;
  private walkStart = 0;
  private walkLogged = false;
  private waitLogged = false;
  private buffer: { action: Buffered; ttl: number } | null = null;
  private wasActionable = true;

  constructor(readonly id: 0 | 1, x: number, readonly stats: FighterStats = BASE_STATS) {
    this.x = x;
    this.maxHp = this.hp = stats.hp;
    this.special = stats.special;
    this.moves = buildMoves(stats);
    this.parryWin = parryWindow(stats);
    this.facing = id === 0 ? 1 : -1;
  }

  reset(x: number): void {
    this.x = x;
    this.facing = this.id === 0 ? 1 : -1;
    this.hp = this.maxHp;
    this.enter('idle');
    this.move = null;
    this.kb = 0;
    this.stun = 0;
    this.buffer = null;
    this.trigger = 'neutral';
    this.wasActionable = true;
    this.walkLogged = false;
    this.waitLogged = false;
    this.surge = 0;
    this.mirror = false;
    this.vel = 0;
  }

  /** Swap in another power (used by `copy`). */
  setSpecial(kind: SpecialKind): void {
    this.special = kind;
    this.moves = buildMoves(this.stats, kind);
  }

  get meterFull(): boolean {
    return this.meter >= METER_MAX;
  }

  gainMeter(n: number, events: SimEvent[]): void {
    if (this.meterFull) return;
    this.meter = Math.min(METER_MAX, this.meter + n);
    if (this.meterFull) events.push({ type: 'meter', who: this.id });
  }

  /** Absorbs any non-parry hit (the `quake` power). */
  get fullArmor(): boolean {
    const m = this.move;
    if (this.state !== 'attack' || !m?.armor) return false;
    return this.frame >= m.armor[0] && this.frame <= m.armor[1];
  }

  get actionable(): boolean {
    return this.state === 'idle' || this.state === 'walk' || this.state === 'block';
  }

  /** True while crouched beneath high attacks. */
  get lowProfile(): boolean {
    if (this.state === 'knockdown') return true;
    const m = this.move;
    if (this.state !== 'attack' || !m?.lowProfile) return false;
    return this.frame >= m.lowProfile[0] && this.frame <= m.lowProfile[1];
  }

  get lowArmor(): boolean {
    const m = this.move;
    if (this.state !== 'attack' || !m?.lowArmor) return false;
    return this.frame >= m.lowArmor[0] && this.frame <= m.lowArmor[1];
  }

  get attackActive(): boolean {
    const m = this.move;
    if (this.state !== 'attack' || !m) return false;
    return this.frame >= m.startup && this.frame < m.startup + m.active;
  }

  get parryActive(): boolean {
    const w = this.mirror ? MIRROR.window : this.parryWin;
    return this.state === 'parry' && this.frame >= w[0] && this.frame <= w[1];
  }

  enter(state: StateKind): void {
    this.state = state;
    this.frame = 0;
    if (state !== 'walk' && state !== 'idle' && state !== 'block') this.vel = 0;
  }

  /** A dash's late frames can be cut into a buffered attack or parry. */
  private get dashCancel(): boolean {
    const a = this.buffer?.action;
    return this.state === 'dash' && this.frame >= DASH_CANCEL_FROM && (a === 'strike' || a === 'heavy' || a === 'sweep' || a === 'parry');
  }

  /**
   * Advance one simulation frame. Collision and hit resolution happen in the
   * match after both fighters have moved.
   */
  update(intent: Intent, opp: Fighter, tick: number, events: SimEvent[]): void {
    this.bufferInputs(intent);
    if (this.actionable) this.facing = opp.x > this.x ? 1 : -1;

    const actionable = this.actionable;
    if (actionable && !this.wasActionable) {
      this.readySince = tick;
      this.waitLogged = false;
    }
    this.wasActionable = actionable;

    if (this.surge > 0) this.surge--;
    if (this.dashCancel) {
      this.trigger = 'afterDash';
      this.readySince = tick;
      this.think(intent, opp, tick, events);
    } else if (actionable) this.think(intent, opp, tick, events);
    this.advance(events);
    this.blink(opp, events);
    this.applyKnockback();
  }

  private bufferInputs(i: Intent): void {
    const pressed: Buffered | null =
      i.special ? 'special' : i.parry ? 'parry' : i.heavy ? 'heavy' : i.sweep ? 'sweep' : i.strike ? 'strike' : i.dash ? 'dash' : null;
    if (pressed) this.buffer = { action: pressed, ttl: BUFFER_FRAMES };
    else if (this.buffer && --this.buffer.ttl <= 0) this.buffer = null;
  }

  private decide(action: ActionId, opp: Fighter, delayFrom: number, events: SimEvent[]): void {
    events.push({
      type: 'decision',
      who: this.id,
      action,
      ctx: { trigger: this.trigger, dist: distBand(Math.abs(opp.x - this.x)), prev: this.prevAction },
      delay: Math.max(0, delayFrom - this.readySince),
    });
    this.prevAction = action;
    this.trigger = 'neutral';
  }

  private think(intent: Intent, opp: Fighter, tick: number, events: SimEvent[]): void {
    const b = this.buffer;
    if (b) {
      this.buffer = null;
      if (b.action === 'special') {
        if (!this.meterFull) return;
        this.meter = 0;
        events.push({ type: 'special', who: this.id, kind: this.special });
        if (this.special === 'mirror') {
          this.mirror = true;
          this.enter('parry');
        } else {
          this.startMove(this.moves.special, events);
        }
        return;
      }
      if (b.action === 'parry') {
        this.decide('parry', opp, tick, events);
        this.enter('parry');
        return;
      }
      if (b.action === 'dash') {
        const dir: 1 | -1 = intent.dir === 0 ? this.facing : intent.dir;
        this.decide(dir === this.facing ? 'dashIn' : 'dashOut', opp, tick, events);
        this.dashDir = dir;
        this.enter('dash');
        events.push({ type: 'dash', who: this.id });
        return;
      }
      this.decide(b.action, opp, tick, events);
      this.startMove(this.moves[b.action], events);
      return;
    }

    if (intent.block) {
      if (this.state !== 'block') {
        this.decide('block', opp, tick, events);
        this.enter('block');
      }
      this.walkDir = 0;
      return;
    }

    if (intent.dir !== 0) {
      if (this.state !== 'walk' || this.walkDir !== intent.dir) {
        this.enter('walk');
        this.walkDir = intent.dir;
        this.walkStart = tick;
        this.walkLogged = false;
      }
      if (!this.walkLogged && this.frame >= WALK_LOG_FRAMES) {
        this.walkLogged = true;
        this.decide(intent.dir === this.facing ? 'advance' : 'retreat', opp, this.walkStart, events);
      }
      return;
    }

    if (this.state !== 'idle') this.enter('idle');
    this.walkDir = 0;
    if (!this.waitLogged && tick - this.readySince >= WAIT_LOG_FRAMES && this.prevAction !== 'wait') {
      this.waitLogged = true;
      this.decide('wait', opp, tick, events);
    }
  }

  startMove(m: MoveDef, events: SimEvent[]): void {
    this.mirror = false;
    this.move = m;
    this.attackResult = 'none';
    this.enter('attack');
    events.push({ type: 'attackStart', who: this.id, move: m.id });
  }

  private regain(trigger: Trigger): void {
    this.trigger = trigger;
    this.enter('idle');
    this.move = null;
  }

  private advance(events: SimEvent[]): void {
    this.frame++;
    switch (this.state) {
      case 'walk': {
        const top = this.walkSpeed;
        const target = this.walkDir * top * (this.walkDir === this.facing ? 1 : 0.85);
        const step = top / WALK_ACCEL_FRAMES;
        this.vel += Math.max(-step, Math.min(step, target - this.vel));
        this.x += this.vel;
        break;
      }
      case 'idle':
      case 'block':
        this.coast();
        break;
      case 'dash': {
        // Move by the change in eased progress so collisions can stop the dash.
        const ease = (f: number) => { const t = Math.min(1, f / DASH.frames); return 1 - (1 - t) * (1 - t); };
        const dist = DASH.distance * this.stats.dash * (this.dashDir === this.facing ? 1 : 0.85);
        this.x += this.dashDir * dist * (ease(this.frame) - ease(this.frame - 1));
        if (this.frame >= DASH.frames) {
          this.regain('afterDash');
          this.vel = this.dashDir * this.walkSpeed * DASH_CARRY;
        }
        break;
      }
      case 'attack': {
        const m = this.move!;
        const travel = m.startup + m.active;
        if (this.frame <= travel) this.x += this.facing * (m.lunge / travel);
        if (m.id === 'special' && this.special === 'surge' && this.frame === m.startup) {
          this.surge = SURGE.frames;
          this.claimGround = true;
        }
        if (this.frame >= moveTotal(m)) {
          const r = this.attackResult;
          if (r === 'none' && m.active > 0) events.push({ type: 'whiff', who: this.id, move: m.id });
          this.regain(r === 'hit' || r === 'armored' ? 'afterLanding' : r === 'blocked' ? 'afterBlocked' : r === 'parried' ? 'afterWhiff' : m.id === 'riposte' ? 'afterParry' : 'afterWhiff');
        }
        break;
      }
      case 'parry':
        if (this.frame >= (this.mirror ? MIRROR.total : PARRY.total + this.stats.parry)) {
          this.enter(this.mirror ? 'idle' : 'parryWhiff');
          this.mirror = false;
        }
        break;
      case 'parryWhiff':
        if (this.frame >= PARRY.whiffRecovery) this.regain('afterWhiff');
        break;
      case 'hitstun':
        if (this.frame >= this.stun) this.regain('afterHit');
        break;
      case 'blockstun':
        if (this.frame >= this.stun) this.regain('afterBlock');
        break;
      case 'parried':
        if (this.frame >= this.stun) this.regain('afterHit');
        break;
      case 'knockdown':
        if (this.frame >= KNOCKDOWN_FRAMES) this.regain('wakeup');
        break;
      default:
        break;
    }
  }

  private get walkSpeed(): number {
    return WALK_SPEED * this.stats.walk * (this.surge > 0 ? SURGE.walk : 1);
  }

  /** Let walking speed run off over a few frames once the direction is released. */
  private coast(): void {
    if (this.vel === 0) return;
    const step = this.walkSpeed / WALK_STOP_FRAMES;
    this.vel = Math.abs(this.vel) <= step ? 0 : this.vel - Math.sign(this.vel) * step;
    this.x += this.vel;
  }

  /** `blink`: just before the blow lands, reappear on the opponent's far side. */
  private blink(opp: Fighter, events: SimEvent[]): void {
    const m = this.move;
    if (this.state !== 'attack' || m?.id !== 'special' || this.special !== 'blink' || this.frame !== m.startup - 3) return;
    const behind = opp.x + this.facing * 0.95;
    if (Math.abs(behind) > WALL_LIMIT) return;
    this.x = behind;
    this.facing = this.facing === 1 ? -1 : 1;
    this.teleported = true;
    events.push({ type: 'blink', who: this.id });
  }

  pushBack(distance: number, frames: number): void {
    this.kb = distance;
    this.kbFrames = frames;
  }

  private applyKnockback(): void {
    if (this.kbFrames <= 0) return;
    const step = this.kb / this.kbFrames;
    this.x -= this.facing * step;
    this.kb -= step;
    this.kbFrames--;
  }

  /** Damage this body actually takes from `raw`. */
  hurt(raw: number): number {
    return Math.max(1, Math.round(raw * this.stats.toughness));
  }

  takeHit(m: MoveDef, scale = 1): number {
    const dmg = this.hurt(m.damage * scale);
    this.mirror = false;
    this.hp = Math.max(0, this.hp - dmg);
    this.move = null;
    this.buffer = null;
    if (m.knockdown) {
      this.enter('knockdown');
    } else {
      this.stun = m.hitstun;
      this.enter('hitstun');
    }
    this.pushBack(m.knockback, 10);
    return dmg;
  }

  takeBlock(m: MoveDef): void {
    this.hp = Math.max(1, this.hp - m.chip);
    this.stun = m.blockstun;
    this.enter('blockstun');
    this.pushBack(m.knockback * 0.6, 8);
  }

  getParried(): void {
    this.move = null;
    this.buffer = null;
    this.stun = PARRY.parriedStun;
    this.enter('parried');
  }
}
