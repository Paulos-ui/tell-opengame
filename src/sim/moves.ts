// Frame data for every attack. The sim runs at a fixed 60 ticks per second.
//
// The move set is a deliberate cycle so that reading a habit always has an
// answer:
//   strike  beats heavy  (faster, interrupts the wind-up)
//   heavy   beats sweep  (armoured against low hits)
//   sweep   beats strike (ducks under it) and beats block (hits low)
//   block   beats strike and heavy
//   parry   beats any attack if timed, loses badly if it whiffs

export type MoveId = 'strike' | 'heavy' | 'sweep' | 'riposte' | 'special';
export type Height = 'high' | 'mid' | 'low';

export interface MoveDef {
  id: MoveId;
  startup: number;
  active: number;
  recovery: number;
  damage: number;
  chip: number;
  /** Distance between fighter centres at which the move connects. */
  reach: number;
  height: Height;
  hitstun: number;
  blockstun: number;
  knockback: number;
  hitstop: number;
  knockdown?: boolean;
  /** Frames (inclusive) during which the attacker is crouched under high attacks. */
  lowProfile?: [number, number];
  /** Frames (inclusive) during which low attacks are absorbed. */
  lowArmor?: [number, number];
  /** Forward travel spread across startup + active frames. */
  lunge: number;
  /** Frames (inclusive) during which every non-parry hit is absorbed at half damage. */
  armor?: [number, number];
  /** Which basic animation a special borrows. */
  pose?: 'strike' | 'heavy' | 'sweep';
}

export const MOVES: Record<Exclude<MoveId, 'special'>, MoveDef> = {
  strike: {
    id: 'strike', startup: 6, active: 3, recovery: 11, damage: 7, chip: 0,
    reach: 1.45, height: 'high', hitstun: 15, blockstun: 9, knockback: 0.35, hitstop: 5,
    lunge: 0.18,
  },
  heavy: {
    id: 'heavy', startup: 17, active: 4, recovery: 21, damage: 17, chip: 3,
    reach: 1.75, height: 'mid', hitstun: 26, blockstun: 16, knockback: 0.9, hitstop: 9,
    lowArmor: [4, 20], lunge: 0.45,
  },
  sweep: {
    id: 'sweep', startup: 10, active: 4, recovery: 17, damage: 10, chip: 0,
    reach: 1.6, height: 'low', hitstun: 0, blockstun: 0, knockback: 0.25, hitstop: 7,
    knockdown: true, lowProfile: [3, 26], lunge: 0.3,
  },
  riposte: {
    id: 'riposte', startup: 3, active: 3, recovery: 14, damage: 15, chip: 0,
    reach: 2.2, height: 'mid', hitstun: 30, blockstun: 16, knockback: 1.2, hitstop: 12,
    lunge: 0.55,
  },
};

export const PARRY = {
  /** Frames (inclusive) of the parry stance that catch an attack. */
  window: [2, 11] as [number, number],
  total: 16,
  whiffRecovery: 26,
  /** Stun applied to the attacker whose move was parried. */
  parriedStun: 34,
  hitstop: 16,
};

export const DASH = { frames: 14, distance: 1.9 };
export const WALK_SPEED = 2.6 / 60;
export const KNOCKDOWN_FRAMES = 48;
export const BODY_GAP = 0.62;
export const WALL = 3.1;
export const MAX_HP = 100;
export const ROUND_SECONDS = 60;

export function moveTotal(m: MoveDef): number {
  return m.startup + m.active + m.recovery;
}
