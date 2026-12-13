import { describe, expect, it } from 'vitest';
import { HabitModel } from '../src/ai/habits';
import type { DecisionContext } from '../src/sim/types';

const afterBlock: DecisionContext = { trigger: 'afterBlock', dist: 'close', prev: 'block' };

describe('HabitModel', () => {
  it('is uncertain with no data', () => {
    const m = new HabitModel();
    expect(m.predict(afterBlock).p).toBeCloseTo(0.1, 5);
  });

  it('learns a repeated habit within a few examples', () => {
    const m = new HabitModel();
    for (let i = 0; i < 4; i++) m.record(afterBlock, 'sweep', 8);
    const p = m.predict(afterBlock);
    expect(p.top).toBe('sweep');
    expect(p.p).toBeGreaterThan(0.6);
    expect(m.expectedDelay('afterBlock', 'sweep')).toBeCloseTo(8);
  });

  it('generalises to a similar context through backoff', () => {
    const m = new HabitModel();
    for (let i = 0; i < 5; i++) m.record(afterBlock, 'sweep', 8);
    const p = m.predict({ trigger: 'afterBlock', dist: 'mid', prev: 'strike' });
    expect(p.top).toBe('sweep');
  });

  it('follows a player who changes habit', () => {
    const m = new HabitModel();
    for (let i = 0; i < 6; i++) m.record(afterBlock, 'sweep', 8);
    for (let i = 0; i < 8; i++) m.record(afterBlock, 'parry', 4);
    expect(m.predict(afterBlock).top).toBe('parry');
  });

  it('reports readable habits and survives a save/restore', () => {
    const m = new HabitModel();
    for (let i = 0; i < 5; i++) m.record(afterBlock, 'sweep', 8);
    const h = m.habits();
    expect(h[0]).toMatchObject({ trigger: 'afterBlock', action: 'sweep', seen: 5, hits: 5 });
    const r = HabitModel.restore(JSON.parse(JSON.stringify(m.snapshot())));
    expect(r.predict(afterBlock).top).toBe('sweep');
    expect(HabitModel.restore({ junk: true }).observations).toBe(0);
  });
});
