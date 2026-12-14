import { BASE_STATS, type FighterStats } from './sim/stats';
import type { LocationId } from './render/arena';

/**
 * The laboratory's subjects. Each is a body the Examiner has catalogued: a
 * different build, a different strength, and the same rule underneath —
 * habits get read, whoever you are.
 */

export type CharId =
  | 'subject' | 'pugilist' | 'fencer' | 'acrobat'
  | 'somnambulist' | 'strongman' | 'automaton' | 'examiner';

export type Skin = 'wood' | 'porcelain' | 'brass' | 'linen' | 'iron' | 'bone' | 'leather';
export type Head = 'egg' | 'camera' | 'bowler' | 'mask' | 'tophat' | 'helmet' | 'hood' | 'cap';
export type Extra =
  | 'moustache' | 'belt' | 'gloves' | 'tails' | 'key' | 'plume' | 'scarf'
  | 'stripes' | 'epaulettes' | 'skirt' | 'goggles' | 'bib' | 'gears' | 'beard';

export interface Look {
  /** Overall height. */
  scale: number;
  /** Girth of torso and limbs. */
  build: number;
  /** Shoulder width. */
  shoulders: number;
  skin: Skin;
  /** Body, joint, accent (hats, cloth) and detail colours. */
  colors: [number, number, number, number];
  head: Head;
  extras: Extra[];
}

export type Unlock =
  | { kind: 'start' }
  | { kind: 'wins'; n: number }
  | { kind: 'parries'; n: number }
  | { kind: 'rung'; n: number }
  | { kind: 'ladder' };

export interface Character {
  id: CharId;
  /** Catalogue number on the plate. */
  no: string;
  name: string;
  epithet: string;
  bio: string;
  ability: string;
  /** 1–5 for the card's instrument bars. */
  rating: { power: number; speed: number; reach: number; guard: number };
  stats: FighterStats;
  look: Look;
  unlock: Unlock;
}

const S = (o: Partial<FighterStats>): FighterStats => ({ ...BASE_STATS, ...o });

export const ROSTER: Character[] = [
  {
    id: 'subject', no: '0001', name: 'The Subject', epithet: 'a lay figure of no fixed habit',
    bio: 'The drawing-room mannequin every study begins with. Balanced in all things, remarkable in none — which is exactly what makes it hard to read.',
    ability: 'Even-handed: no weakness for the Examiner to lean on.',
    rating: { power: 3, speed: 3, reach: 3, guard: 3 },
    stats: S({}),
    look: { scale: 1, build: 1, shoulders: 1, skin: 'wood', colors: [0xd9a46c, 0x6b3f22, 0x8a5a34, 0x2a1a10], head: 'egg', extras: [] },
    unlock: { kind: 'start' },
  },
  {
    id: 'pugilist', no: '0014', name: 'Barnaby Knox', epithet: 'the bare-knuckle pugilist',
    bio: 'Forty-one bouts on the Thames barges, forty-one wins. Hits like a dropped anvil and sees no reason to move quickly.',
    ability: 'Heavy hands: +20% damage, a little tougher, a little slower.',
    rating: { power: 5, speed: 2, reach: 2, guard: 4 },
    stats: S({ hp: 108, power: 1.2, toughness: 0.95, walk: 0.9, dash: 0.9, reach: 0.95 }),
    look: { scale: 1.02, build: 1.28, shoulders: 1.2, skin: 'leather', colors: [0xc98e62, 0x4a2a18, 0xa1182a, 0x161210], head: 'bowler', extras: ['moustache', 'gloves', 'belt', 'stripes'] },
    unlock: { kind: 'start' },
  },
  {
    id: 'fencer', no: '0022', name: 'Céleste Vire', epithet: 'the fencing mistress',
    bio: 'Taught épée to three princes and beat all of them in public. Long arms, a longer memory, and no patience for brawlers.',
    ability: 'Longest reach and a quicker strike, but light on her feet and light on health.',
    rating: { power: 2, speed: 4, reach: 5, guard: 2 },
    stats: S({ hp: 90, power: 0.95, reach: 1.16, quick: 1, walk: 1.08 }),
    look: { scale: 1.06, build: 0.86, shoulders: 0.92, skin: 'porcelain', colors: [0xf4f1ea, 0xaeb4c0, 0x1d2c5a, 0x101114], head: 'mask', extras: ['bib', 'skirt'] },
    unlock: { kind: 'start' },
  },
  {
    id: 'acrobat', no: '0037', name: 'Pip Larkin', epithet: 'the Hippodrome acrobat',
    bio: 'Somersaulted off a trapeze at eight and never came down. Nobody in the laboratory covers distance faster.',
    ability: 'Long, fast dashes and a quick walk. Hits softly; cannot take much.',
    rating: { power: 2, speed: 5, reach: 3, guard: 2 },
    stats: S({ hp: 86, power: 0.9, walk: 1.2, dash: 1.4, quick: 1 }),
    look: { scale: 0.9, build: 0.85, shoulders: 0.95, skin: 'linen', colors: [0xf2e2c4, 0xc9932e, 0xc0262d, 0x1b2a6b], head: 'cap', extras: ['stripes', 'scarf'] },
    unlock: { kind: 'wins', n: 2 },
  },
  {
    id: 'somnambulist', no: '0049', name: 'Ada Morrow', epithet: 'the somnambulist',
    bio: 'Fights only in her sleep and remembers none of it. Something in her catches blows before they land.',
    ability: 'Widest parry window in the catalogue: four extra frames to catch anything.',
    rating: { power: 3, speed: 3, reach: 4, guard: 5 },
    stats: S({ hp: 95, parry: 4, reach: 1.06, walk: 0.92 }),
    look: { scale: 1.04, build: 0.9, shoulders: 0.94, skin: 'bone', colors: [0xdfe3ea, 0x7d8aa6, 0x23305e, 0xc9b6e4], head: 'hood', extras: ['skirt', 'scarf'] },
    unlock: { kind: 'parries', n: 8 },
  },
  {
    id: 'strongman', no: '0058', name: 'Ivan Halloran', epithet: 'the circus strongman',
    bio: 'Lifts a piano each morning to settle his nerves. Every blow he lands is the end of an argument.',
    ability: '+30% damage and the most health in the ring. Slow to walk, slow to dash.',
    rating: { power: 5, speed: 1, reach: 3, guard: 4 },
    stats: S({ hp: 125, power: 1.3, toughness: 0.92, walk: 0.78, dash: 0.8 }),
    look: { scale: 1.12, build: 1.45, shoulders: 1.32, skin: 'leather', colors: [0xb87a4b, 0x4a2c18, 0xd49a2a, 0x1e1610], head: 'egg', extras: ['moustache', 'beard', 'belt', 'stripes'] },
    unlock: { kind: 'rung', n: 4 },
  },
  {
    id: 'automaton', no: '0063', name: 'The Grenadier', epithet: 'a clockwork soldier',
    bio: 'Built for a royal exhibition that was never held. Its brass shrugs off blows; its gears are not in a hurry.',
    ability: 'Brass hide: takes 22% less damage, with more health. Short dashes.',
    rating: { power: 4, speed: 2, reach: 3, guard: 5 },
    stats: S({ hp: 118, toughness: 0.78, power: 1.05, walk: 0.85, dash: 0.75 }),
    look: { scale: 1.08, build: 1.15, shoulders: 1.18, skin: 'brass', colors: [0xd4a24c, 0x7a5426, 0xa3121f, 0x16131a], head: 'helmet', extras: ['plume', 'epaulettes', 'key', 'gears'] },
    unlock: { kind: 'rung', n: 6 },
  },
  {
    id: 'examiner', no: '0000', name: 'The Examiner', epithet: 'the one behind the lens',
    bio: 'It has photographed every fighter in this catalogue, including you. Now you may wear its body and see what it sees.',
    ability: 'Quick hands and a wider parry: a body built to punish habits.',
    rating: { power: 4, speed: 4, reach: 4, guard: 4 },
    stats: S({ hp: 104, power: 1.05, quick: 1, parry: 2, reach: 1.04 }),
    look: { scale: 1.03, build: 1, shoulders: 1.05, skin: 'porcelain', colors: [0x1c1c22, 0xb88a3e, 0x2b0e0e, 0x0b0d10], head: 'camera', extras: ['tails'] },
    unlock: { kind: 'ladder' },
  },
];

/** Where each subject is usually photographed: their home ground in menus and fights. */
export const HOME: Record<CharId, LocationId> = {
  subject: 'club', pugilist: 'club', fencer: 'rooftop', acrobat: 'rooftop',
  somnambulist: 'street', strongman: 'club', automaton: 'street', examiner: 'street',
};

export const CHAR = Object.fromEntries(ROSTER.map((c) => [c.id, c])) as Record<CharId, Character>;

/** The ladder: eight rungs, each a harder subject with a sharper Examiner behind it. */
export const LADDER: { id: CharId; skill: number }[] = [
  { id: 'subject', skill: 0.12 },
  { id: 'acrobat', skill: 0.25 },
  { id: 'fencer', skill: 0.38 },
  { id: 'pugilist', skill: 0.5 },
  { id: 'somnambulist', skill: 0.62 },
  { id: 'strongman', skill: 0.74 },
  { id: 'automaton', skill: 0.86 },
  { id: 'examiner', skill: 1 },
];

export function unlockText(u: Unlock): string {
  switch (u.kind) {
    case 'start': return 'Available';
    case 'wins': return `Win ${u.n} matches`;
    case 'parries': return `Land ${u.n} parries`;
    case 'rung': return `Reach rung ${u.n} of the Ladder`;
    case 'ladder': return 'Clear the Ladder';
  }
}
