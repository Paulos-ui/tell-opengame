import { describe, expect, it } from 'vitest';
import { dailyCard, dayKey, parseCode, resultCode } from '../src/daily';

describe('daily examination', () => {
  it('gives everyone the same three different opponents for a date', () => {
    const a = dailyCard('20261213');
    const b = dailyCard('20261213');
    expect(a).toEqual(b);
    expect(new Set(a.map((f) => f.id)).size).toBe(3);
    expect(a[2].skill).toBeGreaterThan(a[0].skill);
    expect(dailyCard('20261214')).not.toEqual(a);
  });

  it('uses the UTC date', () => {
    expect(dayKey(new Date(Date.UTC(2026, 11, 3, 23, 30)))).toBe('20261203');
  });

  it('round-trips result codes and rejects typos', () => {
    const code = resultCode('20261213', 3412);
    expect(parseCode(code)).toEqual({ key: '20261213', score: 3412 });
    expect(parseCode(code.toLowerCase())).toEqual({ key: '20261213', score: 3412 });
    expect(parseCode(code.replace('3412', '3413'))).toBeNull();
    expect(parseCode('hello')).toBeNull();
  });
});
