import { MOVES, PARRY, type MoveDef, type MoveId } from './moves';
import { specialMove, type SpecialKind } from './specials';

/**
 * A fighter's physical make-up. Every value is a modifier on the shared frame
 * data, so the counter cycle (strike > heavy > sweep > strike/guard) holds for
 * every body: characters differ in how hard, fast and far, never in what beats what.
 */
export interface FighterStats {
  /** Maximum health. */
  hp: number;
  /** Outgoing damage multiplier. */
  power: number;
  /** Incoming damage multiplier: below 1 is tougher. */
  toughness: number;
  /** Walk speed multiplier. */
  walk: number;
  /** Dash distance multiplier. */
  dash: number;
  /** Attack reach multiplier. */
  reach: number;
  /** Frames shaved off the strike's start-up (0–2). */
  quick: number;
  /** Extra frames on the end of the parry window. */
  parry: number;
  /** The power a full meter buys. */
  special: SpecialKind;
}

export const BASE_STATS: FighterStats = {
  hp: 100, power: 1, toughness: 1, walk: 1, dash: 1, reach: 1, quick: 0, parry: 0, special: 'haymaker',
};

export function buildMoves(s: FighterStats, special: SpecialKind = s.special): Record<MoveId, MoveDef> {
  const out = {} as Record<MoveId, MoveDef>;
  const all = { ...MOVES, special: specialMove(special) } as Record<MoveId, MoveDef>;
  for (const id of Object.keys(all) as MoveId[]) {
    const m = all[id];
    out[id] = {
      ...m,
      damage: Math.round(m.damage * s.power),
      chip: Math.round(m.chip * s.power),
      reach: m.reach * s.reach,
      startup: id === 'strike' ? Math.max(4, m.startup - s.quick) : m.startup,
    };
  }
  return out;
}

export function parryWindow(s: FighterStats): [number, number] {
  return [PARRY.window[0], PARRY.window[1] + s.parry];
}
