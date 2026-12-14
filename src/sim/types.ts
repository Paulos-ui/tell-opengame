/** What a controller (keyboard or AI) asks a fighter to do this frame. */
export interface Intent {
  /** Held horizontal direction in world space. */
  dir: -1 | 0 | 1;
  block: boolean;
  /** Edge-triggered presses (true only on the frame the key went down). */
  strike: boolean;
  heavy: boolean;
  sweep: boolean;
  parry: boolean;
  dash: boolean;
  /** Spend a full meter on this fighter's power. */
  special: boolean;
}

export const NO_INTENT: Intent = {
  dir: 0, block: false, strike: false, heavy: false, sweep: false, parry: false, dash: false, special: false,
};

/** The vocabulary of decisions the habit model learns. */
export type ActionId =
  | 'strike' | 'heavy' | 'sweep' | 'block' | 'parry'
  | 'dashIn' | 'dashOut' | 'advance' | 'retreat' | 'wait';

export const ACTIONS: ActionId[] = [
  'strike', 'heavy', 'sweep', 'block', 'parry', 'dashIn', 'dashOut', 'advance', 'retreat', 'wait',
];

/** What just happened to a fighter when they regained control. */
export type Trigger =
  | 'neutral' | 'afterBlock' | 'afterHit' | 'wakeup' | 'afterWhiff'
  | 'afterLanding' | 'afterBlocked' | 'afterDash' | 'afterParry';

export type DistBand = 'close' | 'mid' | 'far';

export interface DecisionContext {
  trigger: Trigger;
  dist: DistBand;
  prev: ActionId | 'none';
}

export type StateKind =
  | 'idle' | 'walk' | 'block' | 'dash' | 'attack' | 'parry' | 'parryWhiff'
  | 'hitstun' | 'blockstun' | 'parried' | 'knockdown' | 'ko' | 'win';

export type SimEvent =
  | { type: 'decision'; who: 0 | 1; action: ActionId; ctx: DecisionContext; delay: number }
  | { type: 'attackStart'; who: 0 | 1; move: string }
  | { type: 'hit'; who: 0 | 1; move: string; damage: number; x: number }
  | { type: 'block'; who: 0 | 1; move: string; x: number }
  | { type: 'armor'; who: 0 | 1; x: number }
  | { type: 'parry'; who: 0 | 1; x: number }
  | { type: 'whiff'; who: 0 | 1; move: string }
  | { type: 'dash'; who: 0 | 1 }
  | { type: 'knockdown'; who: 0 | 1 }
  | { type: 'ko'; who: 0 | 1 }
  | { type: 'roundStart'; round: number }
  | { type: 'roundEnd'; winner: 0 | 1 | -1; timeout: boolean }
  | { type: 'matchEnd'; winner: 0 | 1 }
  | { type: 'special'; who: 0 | 1; kind: string }
  | { type: 'shift'; who: 0 | 1 }
  | { type: 'blink'; who: 0 | 1 }
  | { type: 'drain'; who: 0 | 1; amount: number }
  | { type: 'meter'; who: 0 | 1 };

export function distBand(d: number): DistBand {
  if (d < 1.7) return 'close';
  if (d < 2.9) return 'mid';
  return 'far';
}
