import type { MoveDef } from './moves';

/**
 * Special powers. Each fighter has one, paid for with a full meter. The meter
 * fills from landing, taking, blocking and parrying blows, so a fighter who
 * only waits never gets one. Landing a power drags the fight onto the user's
 * home ground, where their blows hit a little harder.
 */
export type SpecialKind =
  | 'haymaker' | 'quake' | 'fleche' | 'blink' | 'tractor'
  | 'drain' | 'mirror' | 'surge' | 'shockwave' | 'flash'
  /** Takes the opponent's power for the match. */
  | 'copy';

export const METER_MAX = 100;
export const METER_GAIN = { hitLanded: 11, hitTaken: 8, blocked: 4, blocking: 5, parry: 22, armor: 6 };
/** Damage bonus while fighting on your own ground. */
export const HOME_BONUS = 1.1;
/** Damage and walk bonus, and its length in frames, for `surge`. */
export const SURGE = { power: 1.35, walk: 1.25, frames: 420 };
/** The parry window `mirror` opens, and the stance's total length. */
export const MIRROR = { window: [1, 44] as [number, number], total: 48 };

const base = (o: Partial<MoveDef>): MoveDef => ({
  id: 'special', startup: 12, active: 4, recovery: 22, damage: 18, chip: 4, reach: 1.8, height: 'mid',
  hitstun: 30, blockstun: 18, knockback: 1.1, hitstop: 14, lunge: 0.5, pose: 'heavy', ...o,
});

/** Frame data for each power, before the fighter's own stats are applied. */
export const SPECIAL_MOVES: Record<Exclude<SpecialKind, 'copy'>, MoveDef> = {
  // A wound-up blow that shrugs off low hits and floors whoever it lands on.
  haymaker: base({ startup: 14, active: 5, recovery: 24, damage: 26, chip: 6, reach: 1.9, hitstun: 0, knockback: 1.6, hitstop: 16, knockdown: true, lowArmor: [2, 18], lunge: 0.7 }),
  // Slow, but nothing short of a parry stops it.
  quake: base({ startup: 22, active: 6, recovery: 26, damage: 30, chip: 8, reach: 2.0, hitstun: 0, knockback: 1.8, hitstop: 18, knockdown: true, armor: [1, 27], lunge: 0.5 }),
  // A running thrust from far outside normal reach.
  fleche: base({ startup: 8, active: 5, recovery: 22, damage: 20, reach: 3.2, hitstun: 34, knockback: 1.3, lunge: 1.6, pose: 'strike' }),
  // Vanishes and reappears behind the opponent, striking their back.
  blink: base({ startup: 11, active: 4, recovery: 18, damage: 18, reach: 1.7, hitstun: 32, knockback: 0.9, lunge: 0.2, pose: 'strike' }),
  // Pulls the opponent in from across the floor and holds them.
  tractor: base({ startup: 12, active: 6, recovery: 20, damage: 10, chip: 2, reach: 5.2, hitstun: 56, knockback: 0, lunge: 0, pose: 'strike' }),
  // Whatever it takes, it gives back to its owner.
  drain: base({ startup: 12, active: 4, recovery: 20, damage: 17, reach: 2.0, hitstun: 32, knockback: 0.8 }),
  // A stance, not a blow: frame data unused beyond the animation.
  mirror: base({ startup: 99, active: 0, recovery: 0, damage: 0, chip: 0 }),
  // A breath and a flex: no hitbox, a buff on the last wind-up frame.
  surge: base({ startup: 18, active: 0, recovery: 10, damage: 0, chip: 0, reach: 0, lunge: 0 }),
  // A low wave along the floor that reaches the whole stage.
  shockwave: base({ startup: 16, active: 8, recovery: 22, damage: 14, chip: 0, reach: 6.6, height: 'low', hitstun: 0, knockback: 0.4, knockdown: true, lunge: 0, pose: 'sweep' }),
  // A blinding flash at long range: little damage, a very long freeze.
  flash: base({ startup: 10, active: 3, recovery: 18, damage: 8, chip: 0, reach: 4.2, height: 'high', hitstun: 74, knockback: 0.2, hitstop: 10, lunge: 0, pose: 'strike' }),
};

export function specialMove(kind: SpecialKind): MoveDef {
  return SPECIAL_MOVES[kind === 'copy' ? 'haymaker' : kind];
}
