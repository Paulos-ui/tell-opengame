import { BASE_STATS, type FighterStats } from './sim/stats';
import type { LocationId } from './render/arena';

/**
 * The laboratory's subjects. Each is a body the Examiner has catalogued: a
 * different build, a different strength, and the same rule underneath —
 * habits get read, whoever you are.
 */

export type CharId =
  | 'subject' | 'pugilist' | 'fencer' | 'acrobat'
  | 'somnambulist' | 'strongman' | 'automaton' | 'examiner'
  | 'visitor' | 'matchgirl' | 'medium' | 'diver';

export type Skin = 'wood' | 'porcelain' | 'brass' | 'linen' | 'iron' | 'bone' | 'leather' | 'flesh' | 'chitin';
export type Head = 'egg' | 'camera' | 'bowler' | 'mask' | 'tophat' | 'helmet' | 'hood' | 'cap' | 'bun' | 'crop' | 'alien' | 'diving' | 'veil';
export type Extra =
  | 'moustache' | 'belt' | 'gloves' | 'tails' | 'key' | 'plume' | 'scarf'
  | 'stripes' | 'epaulettes' | 'skirt' | 'goggles' | 'bib' | 'gears' | 'beard'
  /** Alien: a glowing seam down the body and a crest of fins on the skull. */
  | 'glow' | 'crest' | 'shawl';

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
  /** 'human' gives flesh, a face, hair and clothes; 'alien' a long-limbed chitin body. */
  body?: 'mannequin' | 'human' | 'alien';
  /** Human: shirt colour (bare skin when absent). */
  top?: number;
  /** Human: trouser, skirt or tights colour. */
  legs?: number;
  /** Human: hair colour. */
  hair?: number;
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
  /** The special a full meter buys. */
  power: { name: string; text: string };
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
    power: { name: 'Blank Slate', text: "Takes the opponent's power for the whole match." },
    rating: { power: 3, speed: 3, reach: 3, guard: 3 },
    stats: S({ special: 'copy' }),
    look: { scale: 1, build: 1, shoulders: 1, skin: 'wood', colors: [0xd9a46c, 0x6b3f22, 0x8a5a34, 0x2a1a10], head: 'egg', extras: [] },
    unlock: { kind: 'start' },
  },
  {
    id: 'pugilist', no: '0014', name: 'Barnaby Knox', epithet: 'the bare-knuckle pugilist',
    bio: 'Forty-one bouts on the Thames barges, forty-one wins. Hits like a dropped anvil and sees no reason to move quickly.',
    ability: 'Heavy hands: +20% damage, a little tougher, a little slower.',
    power: { name: 'Thames Haymaker', text: 'A wound-up blow that walks through low hits and floors whoever it lands on.' },
    rating: { power: 5, speed: 2, reach: 2, guard: 4 },
    stats: S({ special: 'haymaker', hp: 108, power: 1.2, toughness: 0.95, walk: 0.9, dash: 0.9, reach: 0.95 }),
    look: { scale: 1.02, build: 1.28, shoulders: 1.2, skin: 'flesh', colors: [0xc48a62, 0x9a6040, 0xa1182a, 0x161210], head: 'bowler', extras: ['moustache', 'gloves', 'belt'], body: 'human', legs: 0x2a2622, hair: 0x2a1a10 },
    unlock: { kind: 'start' },
  },
  {
    id: 'fencer', no: '0022', name: 'Céleste Vire', epithet: 'the fencing mistress',
    bio: 'Taught épée to three princes and beat all of them in public. Long arms, a longer memory, and no patience for brawlers.',
    ability: 'Longest reach and a quicker strike, but light on her feet and light on health.',
    power: { name: 'Flèche', text: 'A running thrust from twice her normal reach.' },
    rating: { power: 2, speed: 4, reach: 5, guard: 2 },
    stats: S({ special: 'fleche', hp: 90, power: 0.95, reach: 1.16, quick: 1, walk: 1.08 }),
    look: { scale: 1.06, build: 0.86, shoulders: 0.92, skin: 'flesh', colors: [0xe8c2a6, 0xd0a488, 0x1d2c5a, 0xe9e6de], head: 'mask', extras: ['bib', 'skirt'], body: 'human', top: 0xefece4, legs: 0xefece4, hair: 0x3b2416 },
    unlock: { kind: 'start' },
  },
  {
    id: 'acrobat', no: '0037', name: 'Pip Larkin', epithet: 'the Hippodrome acrobat',
    bio: 'Somersaulted off a trapeze at eight and never came down. Nobody in the laboratory covers distance faster.',
    ability: 'Long, fast dashes and a quick walk. Hits softly; cannot take much.',
    power: { name: 'Trapeze Vanish', text: 'Disappears and lands behind the opponent, striking their back.' },
    rating: { power: 2, speed: 5, reach: 3, guard: 2 },
    stats: S({ special: 'blink', hp: 86, power: 0.9, walk: 1.2, dash: 1.4, quick: 1 }),
    look: { scale: 0.9, build: 0.85, shoulders: 0.95, skin: 'flesh', colors: [0xd9a27c, 0xc48a66, 0xc0262d, 0x1b2a6b], head: 'cap', extras: ['scarf'], body: 'human', top: 0xc0262d, legs: 0x1b2a6b, hair: 0x7a3e1a },
    unlock: { kind: 'wins', n: 2 },
  },
  {
    id: 'somnambulist', no: '0049', name: 'Ada Morrow', epithet: 'the somnambulist',
    bio: 'Fights only in her sleep and remembers none of it. Something in her catches blows before they land.',
    ability: 'Widest parry window in the catalogue: four extra frames to catch anything.',
    power: { name: 'Sleepwalk', text: 'For most of a second she catches any blow and answers it.' },
    rating: { power: 3, speed: 3, reach: 4, guard: 5 },
    stats: S({ special: 'mirror', hp: 95, parry: 4, reach: 1.06, walk: 0.92 }),
    look: { scale: 1.04, build: 0.9, shoulders: 0.94, skin: 'flesh', colors: [0xeed8cc, 0xd8bcb0, 0xdfe3ea, 0x23305e], head: 'crop', extras: ['skirt'], body: 'human', top: 0xdfe3ea, legs: 0xdfe3ea, hair: 0xd8d2c4 },
    unlock: { kind: 'parries', n: 8 },
  },
  {
    id: 'strongman', no: '0058', name: 'Ivan Halloran', epithet: 'the circus strongman',
    bio: 'Lifts a piano each morning to settle his nerves. Every blow he lands is the end of an argument.',
    ability: '+30% damage and the most health in the ring. Slow to walk, slow to dash.',
    power: { name: 'Piano Drop', text: 'A slow overhead slam that nothing but a parry can stop.' },
    rating: { power: 5, speed: 1, reach: 3, guard: 4 },
    stats: S({ special: 'quake', hp: 125, power: 1.3, toughness: 0.92, walk: 0.78, dash: 0.8 }),
    look: { scale: 1.12, build: 1.45, shoulders: 1.32, skin: 'flesh', colors: [0xb8805a, 0x8e5a3a, 0xd49a2a, 0x1e1610], head: 'crop', extras: ['moustache', 'belt'], body: 'human', top: 0xb02020, legs: 0x1e1610, hair: 0x1e1610 },
    unlock: { kind: 'rung', n: 4 },
  },
  {
    id: 'automaton', no: '0063', name: 'The Grenadier', epithet: 'a clockwork soldier',
    bio: 'Built for a royal exhibition that was never held. Its brass shrugs off blows; its gears are not in a hurry.',
    ability: 'Brass hide: takes 22% less damage, with more health. Short dashes.',
    power: { name: 'Boiler Burst', text: 'Vents steam along the floor across the whole stage. Guarding will not help.' },
    rating: { power: 4, speed: 2, reach: 3, guard: 5 },
    stats: S({ special: 'shockwave', hp: 118, toughness: 0.78, power: 1.05, walk: 0.85, dash: 0.75 }),
    look: { scale: 1.08, build: 1.15, shoulders: 1.18, skin: 'brass', colors: [0xd4a24c, 0x7a5426, 0xa3121f, 0x16131a], head: 'helmet', extras: ['plume', 'epaulettes', 'key', 'gears'] },
    unlock: { kind: 'rung', n: 6 },
  },
  {
    id: 'examiner', no: '0000', name: 'The Examiner', epithet: 'the one behind the lens',
    bio: 'It has photographed every fighter in this catalogue, including you. Now you may wear its body and see what it sees.',
    ability: 'Quick hands and a wider parry: a body built to punish habits.',
    power: { name: 'Magnesium Flash', text: 'A blinding flash at long range that freezes the subject in place.' },
    rating: { power: 4, speed: 4, reach: 4, guard: 4 },
    stats: S({ special: 'flash', hp: 104, power: 1.05, quick: 1, parry: 2, reach: 1.04 }),
    look: { scale: 1.03, build: 1, shoulders: 1.05, skin: 'porcelain', colors: [0x1c1c22, 0xb88a3e, 0x2b0e0e, 0x0b0d10], head: 'camera', extras: ['tails'] },
    unlock: { kind: 'ladder' },
  },
  {
    id: 'visitor', no: '0091', name: 'The Visitor', epithet: 'fell with the meteor of 1888',
    bio: 'Found standing in a crater on Hampstead Heath, perfectly still, watching the photographers. It has been studying how we move ever since.',
    ability: 'Long limbs and a long reach, light on its feet, but its shell cracks easily.',
    power: { name: 'Abduction', text: 'A beam from across the floor that drags the opponent in and holds them there.' },
    rating: { power: 3, speed: 4, reach: 5, guard: 2 },
    stats: S({ special: 'tractor', hp: 90, reach: 1.12, walk: 1.1, dash: 1.1, toughness: 1.05 }),
    look: { scale: 1.16, build: 0.74, shoulders: 0.9, skin: 'chitin', colors: [0x2f7d78, 0x173a3f, 0x7bf2c8, 0x050807], head: 'alien', extras: ['glow', 'crest'], body: 'alien' },
    unlock: { kind: 'start' },
  },
  {
    id: 'matchgirl', no: '0102', name: 'Molly Quill', epithet: 'the matchgirl who struck back',
    bio: 'Led the Bryant & May walkout at fifteen and has been fighting factory foremen ever since. Small, quick and never, ever finished.',
    ability: 'Quick hands and quick feet. Gets stronger the longer a fight goes on.',
    power: { name: 'Strike a Light', text: 'For seven seconds every blow lands a third harder and she moves faster.' },
    rating: { power: 2, speed: 4, reach: 2, guard: 3 },
    stats: S({ special: 'surge', hp: 94, quick: 1, walk: 1.12, reach: 0.95 }),
    look: { scale: 0.92, build: 0.88, shoulders: 0.92, skin: 'flesh', colors: [0xf0c8a8, 0xd8a888, 0x5a2a1a, 0x2a1810], head: 'bun', extras: ['shawl', 'skirt'], body: 'human', top: 0x6a7a5a, legs: 0x3a2a22, hair: 0xb8441a },
    unlock: { kind: 'start' },
  },
  {
    id: 'medium', no: '0117', name: 'Madame Ostrova', epithet: 'the spirit medium',
    bio: 'Her séances fill the Egyptian Hall every night. Those who sit across the table from her leave feeling oddly tired.',
    ability: 'A wide parry and a steady guard. Not quick, but very hard to put down.',
    power: { name: 'Séance', text: 'A grasping blow; every point of damage it does is drawn back into her.' },
    rating: { power: 3, speed: 2, reach: 3, guard: 4 },
    stats: S({ special: 'drain', hp: 104, parry: 2, walk: 0.94 }),
    look: { scale: 1.02, build: 0.95, shoulders: 0.95, skin: 'flesh', colors: [0xe6c4b0, 0xcaa290, 0x4a1a3a, 0xd8b45a], head: 'veil', extras: ['skirt', 'shawl'], body: 'human', top: 0x2a1028, legs: 0x2a1028, hair: 0x140c10 },
    unlock: { kind: 'wins', n: 1 },
  },
  {
    id: 'diver', no: '0124', name: 'Ezra Vane', epithet: 'the deep-sea diver',
    bio: 'Salvaged the gold from the Royal Charter in forty fathoms of black water. On land the suit weighs as much as he does.',
    ability: 'The brass helmet takes the sting out of every blow. Slow on his feet.',
    power: { name: 'Anchor Drop', text: 'A slow, unstoppable slam that only a parry can answer.' },
    rating: { power: 4, speed: 1, reach: 3, guard: 5 },
    stats: S({ special: 'quake', hp: 116, toughness: 0.85, power: 1.1, walk: 0.8, dash: 0.8 }),
    look: { scale: 1.06, build: 1.3, shoulders: 1.2, skin: 'flesh', colors: [0xc09070, 0x9a6a4a, 0xc9a35c, 0x2a2a2a], head: 'diving', extras: ['belt', 'gloves'], body: 'human', top: 0x8a7a5a, legs: 0x8a7a5a },
    unlock: { kind: 'rung', n: 3 },
  },
];

/** Where each subject is usually photographed: their home ground in menus and fights. */
export const HOME: Record<CharId, LocationId> = {
  subject: 'club', pugilist: 'club', fencer: 'rooftop', acrobat: 'rooftop',
  somnambulist: 'street', strongman: 'club', automaton: 'street', examiner: 'street',
  visitor: 'rooftop', matchgirl: 'street', medium: 'club', diver: 'club',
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
