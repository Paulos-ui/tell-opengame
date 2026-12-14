import { ROSTER, type CharId, type Character } from './roster';

const KEY = 'tell.profile.v1';

export type QualitySetting = 'auto' | 0 | 1 | 2 | 3 | 4;

export interface Settings {
  quality: QualitySetting;
  /** 0–1 master volume. */
  volume: number;
  music: number;
  voice: boolean;
  grain: boolean;
  /** The original black-and-white silver-print look instead of colour. */
  silver: boolean;
  hints: boolean;
}

/** Progress between visits: what has been won, unlocked and chosen. */
export interface Profile {
  wins: number;
  losses: number;
  parries: number;
  /** Next ladder rung to fight, 0-based. */
  rung: number;
  bestRung: number;
  ladderCleared: boolean;
  lastChar: CharId;
  seen: CharId[];
  settings: Settings;
  /** Today's Global Championship record (UTC day key). */
  daily: { key: string; best: number; tries: number } | null;
  /** Rival result codes pasted in, for the daily leaderboard. */
  rivals: { name: string; key: string; score: number }[];
}

export const DEFAULT_SETTINGS: Settings = { quality: 'auto', volume: 0.9, music: 0.6, voice: true, grain: true, silver: false, hints: true };

function fresh(): Profile {
  return { wins: 0, losses: 0, parries: 0, rung: 0, bestRung: 0, ladderCleared: false, lastChar: 'subject', seen: [], settings: { ...DEFAULT_SETTINGS }, daily: null, rivals: [] };
}

export function loadProfile(): Profile {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<Profile>;
      const f = fresh();
      return { ...f, ...p, settings: { ...f.settings, ...(p.settings ?? {}) }, seen: Array.isArray(p.seen) ? p.seen : [], rivals: Array.isArray(p.rivals) ? p.rivals.slice(-40) : [] };
    }
  } catch {
    // Storage blocked or corrupt: start fresh.
  }
  return fresh();
}

export function saveProfile(p: Profile): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Private mode: progress lasts for this visit only.
  }
}

export function isUnlocked(c: Character, p: Profile): boolean {
  const u = c.unlock;
  switch (u.kind) {
    case 'start': return true;
    case 'wins': return p.wins >= u.n;
    case 'parries': return p.parries >= u.n;
    case 'rung': return p.bestRung >= u.n - 1;
    case 'ladder': return p.ladderCleared;
  }
}

export function unlockedIds(p: Profile): CharId[] {
  return ROSTER.filter((c) => isUnlocked(c, p)).map((c) => c.id);
}
