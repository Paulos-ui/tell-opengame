import { describe, expect, it } from 'vitest';
import { Match } from '../src/sim/match';
import { MAX_HP, MOVES } from '../src/sim/moves';
import { BASE_STATS, type FighterStats } from '../src/sim/stats';
import { NO_INTENT, type Intent } from '../src/sim/types';

function fightReady(gap = 1.3): Match {
  const m = new Match();
  // Skip the round intro.
  while (m.phase !== 'fight') m.step([NO_INTENT, NO_INTENT]);
  m.fighters[0].x = -gap / 2;
  m.fighters[1].x = gap / 2;
  return m;
}

function run(m: Match, frames: number, a: (f: number) => Partial<Intent> = () => ({}), b: (f: number) => Partial<Intent> = () => ({})): void {
  for (let f = 0; f < frames; f++) m.step([{ ...NO_INTENT, ...a(f) }, { ...NO_INTENT, ...b(f) }]);
}

describe('combat rules', () => {
  it('a strike in range hits an idle opponent', () => {
    const m = fightReady();
    run(m, 30, (f) => ({ strike: f === 0 }));
    expect(m.fighters[1].hp).toBe(MAX_HP - MOVES.strike.damage);
  });

  it('block stops a strike', () => {
    const m = fightReady();
    run(m, 30, (f) => ({ strike: f === 0 }), () => ({ block: true }));
    expect(m.fighters[1].hp).toBe(MAX_HP);
  });

  it('sweep goes under block', () => {
    const m = fightReady();
    run(m, 40, (f) => ({ sweep: f === 0 }), () => ({ block: true }));
    expect(m.fighters[1].hp).toBe(MAX_HP - MOVES.sweep.damage);
  });

  it('sweep ducks under a strike thrown at the same time', () => {
    const m = fightReady();
    run(m, 40, (f) => ({ sweep: f === 0 }), (f) => ({ strike: f === 0 }));
    expect(m.fighters[0].hp).toBe(MAX_HP);
    expect(m.fighters[1].hp).toBe(MAX_HP - MOVES.sweep.damage);
  });

  it('heavy armour absorbs a sweep and still lands', () => {
    const m = fightReady();
    run(m, 60, (f) => ({ heavy: f === 0 }), (f) => ({ sweep: f === 2 }));
    expect(m.fighters[1].hp).toBe(MAX_HP - MOVES.heavy.damage);
    expect(m.fighters[0].hp).toBe(MAX_HP - Math.round(MOVES.sweep.damage / 2));
  });

  it('a timed parry triggers a riposte', () => {
    const m = fightReady();
    run(m, 90, (f) => ({ strike: f === 0 }), (f) => ({ parry: f === 0 }));
    expect(m.fighters[0].hp).toBe(MAX_HP - MOVES.riposte.damage);
    expect(m.fighters[1].hp).toBe(MAX_HP);
  });

  it('fighters never overlap or leave the arena', () => {
    const m = fightReady(0.7);
    run(m, 200, () => ({ dir: 1 }), () => ({ dir: -1, dash: true }));
    const [a, b] = m.fighters;
    expect(b.x - a.x).toBeGreaterThan(0.6);
    expect(Math.abs(a.x)).toBeLessThanOrEqual(3.1);
  });

  it('logs a decision with the trigger that preceded it', () => {
    const m = fightReady();
    run(m, 30, (f) => ({ strike: f === 0 }), () => ({ block: true }));
    m.drainEvents();
    run(m, 5, (f) => ({ sweep: f === 0 }));
    const d = m.drainEvents().find((e) => e.type === 'decision' && e.who === 0);
    expect(d && d.type === 'decision' && d.action).toBe('sweep');
    expect(d && d.type === 'decision' && d.ctx.trigger).toBe('afterBlocked');
  });
});

describe('special powers', () => {
  const press = (p: Partial<Intent>): Intent => ({ ...NO_INTENT, ...p });
  const run = (m: Match, frames: number, i0: Partial<Intent> = {}, i1: Partial<Intent> = {}) => {
    for (let f = 0; f < frames; f++) m.step([press(i0), press(i1)]);
  };
  const fight = (a: Partial<FighterStats>, b: Partial<FighterStats> = {}) => {
    const m = new Match([{ ...BASE_STATS, ...a }, { ...BASE_STATS, ...b }]);
    while (m.phase !== 'fight') m.step([NO_INTENT, NO_INTENT]);
    return m;
  };

  it('needs a full meter', () => {
    const m = fight({ special: 'haymaker' });
    const [a] = m.fighters;
    m.step([press({ special: true }), NO_INTENT]);
    expect(a.state).not.toBe('attack');
  });

  it('a landed power spends the meter and moves the fight to the user\'s ground', () => {
    const m = fight({ special: 'fleche' });
    const [a, b] = m.fighters;
    a.meter = 100;
    m.step([press({ special: true }), NO_INTENT]);
    expect(a.meter).toBe(0);
    run(m, 30);
    expect(b.hp).toBeLessThan(b.maxHp);
    expect(m.ground).toBe(0);
  });

  it('copy takes the opponent\'s power', () => {
    const m = new Match([{ ...BASE_STATS, special: 'copy' }, { ...BASE_STATS, special: 'drain' }]);
    expect(m.fighters[0].special).toBe('drain');
  });

  it('blink reappears on the far side', () => {
    const m = fight({ special: 'blink' });
    const [a, b] = m.fighters;
    a.x = -0.6; b.x = 0.6;
    a.meter = 100;
    m.step([press({ special: true }), NO_INTENT]);
    run(m, 12);
    expect(a.x).toBeGreaterThan(b.x);
  });

  it('drain heals its user', () => {
    const m = fight({ special: 'drain' });
    const [a, b] = m.fighters;
    a.hp = 50; a.x = -0.8; b.x = 0.8; a.meter = 100;
    m.step([press({ special: true }), NO_INTENT]);
    run(m, 30);
    expect(a.hp).toBeGreaterThan(50);
  });

  it('meter fills from landing blows', () => {
    const m = fight({});
    const [a, b] = m.fighters;
    a.x = -0.6; b.x = 0.6;
    m.step([press({ strike: true }), NO_INTENT]);
    run(m, 20);
    expect(a.meter).toBeGreaterThan(0);
  });
});
