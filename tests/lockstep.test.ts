import { describe, expect, it } from 'vitest';
import { Lockstep, packIntent, unpackIntent } from '../src/net/lockstep';
import { Match } from '../src/sim/match';
import { CHAR } from '../src/roster';
import type { Intent } from '../src/sim/types';

function rngFrom(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

function randomIntent(r: () => number): Intent {
  const x = r();
  return {
    dir: r() < 0.3 ? -1 : r() < 0.6 ? 1 : 0, block: r() < 0.1,
    strike: x < 0.06, heavy: x > 0.06 && x < 0.09, sweep: x > 0.09 && x < 0.12, parry: x > 0.12 && x < 0.14, dash: x > 0.14 && x < 0.16, special: x > 0.16 && x < 0.18,
  };
}

describe('lockstep', () => {
  it('packs every intent losslessly', () => {
    const r = rngFrom(3);
    for (let i = 0; i < 500; i++) {
      const it = randomIntent(r);
      expect(unpackIntent(packIntent(it))).toEqual(it);
    }
  });

  it('keeps two simulations identical under random network delay', () => {
    const stats = [CHAR.pugilist.stats, CHAR.fencer.stats] as const;
    const peers = [new Lockstep(4), new Lockstep(4)];
    const sims = [new Match([...stats]), new Match([...stats])];
    const wire: { at: number; f: number; v: number }[][] = [[], []];
    const r = rngFrom(11);
    const players = [rngFrom(21), rngFrom(37)];
    const history: string[][] = [[], []];
    for (let t = 0; t < 6000; t++) {
      for (let p = 0; p < 2; p++) {
        const q = wire[p];
        for (let k = q.length - 1; k >= 0; k--) {
          if (q[k].at <= t) {
            peers[p].receive(q[k].f, q[k].v);
            q.splice(k, 1);
          }
        }
        const L = peers[p];
        if (L.canSample()) {
          const v = packIntent(randomIntent(players[p]));
          const f = L.push(v);
          wire[1 - p].push({ at: t + 1 + Math.floor(r() * 7), f, v });
        }
        if (L.ready()) {
          const [mine, theirs] = L.take();
          const m = sims[p];
          m.step(p === 0 ? [mine, theirs] : [theirs, mine]);
          m.drainEvents();
          if (m.phase === 'roundOver' && m.phaseFrame > 150) m.nextRound();
          history[p].push(m.fighters.map((f) => `${f.x.toFixed(6)}:${f.hp}:${f.state}`).join('|'));
        }
      }
    }
    const n = Math.min(history[0].length, history[1].length);
    expect(n).toBeGreaterThan(3000);
    // Frame by frame, both browsers saw exactly the same fight.
    expect(history[0].slice(0, n)).toEqual(history[1].slice(0, n));
    // The fight actually happened: someone got hurt.
    expect(history[0].some((s) => s.split('|').some((x) => Number(x.split(':')[1]) < 80))).toBe(true);
  });
});
