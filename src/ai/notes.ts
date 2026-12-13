import type { ActionId, Trigger } from '../sim/types';
import type { Habit } from './habits';

/**
 * Everything the Examiner says. Spoken lines have stable ids so the voice
 * files in /public/voice/<id>.mp3 can be generated from this list
 * (scripts/voice-lines.mjs). Habit captions are composed at runtime and are
 * shown as text; a short spoken cue accompanies them.
 */

export interface Line {
  id: string;
  text: string;
}

const L = (id: string, text: string): Line => ({ id, text });

export const LINES = {
  firstPlate: [L('first-1', 'Plate one. Begin when ready, subject.')],
  returning: [
    L('return-1', 'Welcome back. Your file is still open.'),
    L('return-2', 'Ah. You again. I remember how you move.'),
  ],
  plate2: [L('plate2-1', 'Plate two. I have begun to see you.'), L('plate2-2', 'Second exposure. Hold still.')],
  plate3: [L('plate3-1', 'Final plate. I know how you move now.'), L('plate3-2', 'Last exposure. Surprise me.')],
  plateN: [L('platen-1', 'Again. The plate is fresh.')],
  readConfirmed: [
    L('read-1', 'As expected.'),
    L('read-2', 'Noted.'),
    L('read-3', 'There it is.'),
    L('read-4', 'Predictable.'),
    L('read-5', 'Again? Of course.'),
    L('read-6', 'I had this frame before you did.'),
  ],
  readBroken: [
    L('broken-1', 'Hm. Unexpected.'),
    L('broken-2', 'Interesting. Revising.'),
    L('broken-3', 'That was not in your file.'),
    L('broken-4', 'Good. Again.'),
  ],
  newHabit: [
    L('habit-1', 'A pattern. Let me write that down.'),
    L('habit-2', 'You do that every time.'),
    L('habit-3', 'Figure recorded.'),
  ],
  parried: [L('parry-1', 'Caught.'), L('parry-2', 'I saw it coming.')],
  wasParried: [L('parried-1', 'Clever.'), L('parried-2', 'You read me. How rude.')],
  roundWon: [L('won-1', 'Exposure complete.'), L('won-2', 'A clear image.')],
  roundLost: [L('lost-1', 'Blurred. I will adjust the shutter.'), L('lost-2', 'You moved. Good.')],
  matchWon: [L('mwon-1', 'The study is complete. You are entirely legible.')],
  matchLost: [L('mlost-1', 'Inconclusive. You must come back so I can finish.')],
} satisfies Record<string, Line[]>;

export type LineGroup = keyof typeof LINES;

export function allLines(): Line[] {
  return Object.values(LINES).flat();
}

const TRIGGER_TEXT: Record<Trigger, string> = {
  neutral: 'In open ground',
  afterBlock: 'After guarding a blow',
  afterHit: 'After being struck',
  wakeup: 'Upon rising from the floor',
  afterWhiff: 'After a missed attack',
  afterLanding: 'After landing a blow',
  afterBlocked: 'When an attack is guarded',
  afterDash: 'At the end of a dash',
  afterParry: 'After a successful parry',
};

const DIST_TEXT: Record<string, string> = {
  close: 'At close quarters',
  mid: 'At middle distance',
  far: 'From a distance',
};

export const ACTION_TEXT: Record<ActionId, string> = {
  strike: 'strikes high',
  heavy: 'commits to the heavy blow',
  sweep: 'sweeps low',
  block: 'raises the guard',
  parry: 'attempts a parry',
  dashIn: 'rushes in',
  dashOut: 'leaps away',
  advance: 'steps forward',
  retreat: 'backs away',
  wait: 'waits',
};

export function habitSentence(h: Habit): string {
  const when = h.trigger === 'neutral' ? DIST_TEXT[h.dist ?? 'mid'] : TRIGGER_TEXT[h.trigger];
  return `${when}, the subject ${ACTION_TEXT[h.action]}.`;
}

export function habitCount(h: Habit): string {
  return `${h.hits} of ${h.seen}`;
}

export function pick<T>(arr: readonly T[], rng: () => number = Math.random): T {
  return arr[Math.floor(rng() * arr.length)];
}
