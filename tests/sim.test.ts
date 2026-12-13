import { describe, expect, it } from 'vitest';
import { Match } from '../src/sim/match';
import { MAX_HP, MOVES } from '../src/sim/moves';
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
