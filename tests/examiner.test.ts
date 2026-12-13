import { describe, expect, it } from 'vitest';
import { Examiner } from '../src/ai/examiner';
import { HabitModel } from '../src/ai/habits';
import { Match } from '../src/sim/match';
import { NO_INTENT, type Intent } from '../src/sim/types';

function seeded(seed: number): () => number {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/** A player with strong habits: sweeps after guarding, strikes up close, otherwise walks in. */
function habitualPlayer(m: Match): Intent {
  const me = m.fighters[0];
  const opp = m.fighters[1];
  if (!me.actionable) return NO_INTENT;
  const d = Math.abs(opp.x - me.x);
  const toward: 1 | -1 = opp.x > me.x ? 1 : -1;
  if (me.trigger === 'afterBlock' || me.trigger === 'afterHit') return { ...NO_INTENT, sweep: true };
  if (d < 1.4) return { ...NO_INTENT, strike: true };
  return { ...NO_INTENT, dir: toward };
}

function play(frames: number, seed: number) {
  const m = new Match();
  const model = new HabitModel();
  const ex = new Examiner(model, seeded(seed));
  let committed = 0;
  let confirmed = 0;
  for (let i = 0; i < frames; i++) {
    if (m.phase === 'roundOver' && m.phaseFrame > 90) {
      if (m.matchWinner !== -1) break;
      m.nextRound();
    }
    const ai = m.willAdvance() ? ex.think(m) : NO_INTENT;
    m.step([habitualPlayer(m), ai]);
    for (const e of m.drainEvents()) {
      if (e.type === 'decision' && e.who === 0) {
        ex.onPlayerDecision(e.action);
        model.record(e.ctx, e.action, e.delay);
      }
    }
    for (const e of ex.events.splice(0)) {
      if (e.type === 'readCommitted') committed++;
      else if (e.read.outcome === 'confirmed') confirmed++;
    }
  }
  return { m, committed, confirmed, model };
}

describe('Examiner', () => {
  it('learns a habitual player and reads them correctly most of the time', () => {
    const { committed, confirmed, model } = play(60 * 60 * 3, 42);
    expect(model.observations).toBeGreaterThan(20);
    expect(committed).toBeGreaterThan(5);
    expect(confirmed / committed).toBeGreaterThan(0.5);
  });

  it('beats a habitual player', () => {
    let examinerWins = 0;
    for (const seed of [1, 2, 3, 4, 5]) {
      const { m } = play(60 * 60 * 4, seed);
      if (m.wins[1] > m.wins[0]) examinerWins++;
    }
    expect(examinerWins).toBeGreaterThanOrEqual(4);
  });
});
