import { ROSTER, type CharId } from './roster';

/**
 * The Global Championship's daily examination: three opponents chosen from
 * the date alone, so every player on Earth faces the same gauntlet on the
 * same day without any server. Results travel as short codes players swap.
 */

export const DAILY_FIGHTS = 3;

/** Today's key in UTC, e.g. "20261213". */
export function dayKey(d = new Date()): string {
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seeded(seed: number): () => number {
  let s = seed % 2147483646 + 1;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

export interface DailyFight {
  id: CharId;
  skill: number;
}

/** The day's three opponents, each sharper than the last, never repeating. */
export function dailyCard(key: string): DailyFight[] {
  const r = seeded(hash(`tell-daily-${key}`));
  const pool = ROSTER.map((c) => c.id);
  const out: DailyFight[] = [];
  for (let i = 0; i < DAILY_FIGHTS; i++) {
    const k = Math.floor(r() * pool.length);
    out.push({ id: pool.splice(k, 1)[0], skill: 0.5 + i * 0.2 + r() * 0.05 });
  }
  return out;
}

/** Points for one won fight: a win, the health left, the time left. */
export function fightScore(hpLeft: number, maxHp: number, secondsLeft: number, roundsLost: number): number {
  return 1000 + Math.round((hpLeft / maxHp) * 600) + Math.max(0, Math.round(secondsLeft)) * 4 - roundsLost * 250;
}

const CHECK_SALT = 'chronophotograph';

/**
 * A result code such as `TELL-20261213-3412-9QK`. The check letters catch
 * typing mistakes; they are not a defence against a determined cheat, and the
 * game says so.
 */
export function resultCode(key: string, score: number): string {
  const check = (hash(`${key}:${score}:${CHECK_SALT}`) % 46656).toString(36).toUpperCase().padStart(3, '0');
  return `TELL-${key}-${score}-${check}`;
}

export interface ParsedCode {
  key: string;
  score: number;
}

export function parseCode(raw: string): ParsedCode | null {
  const m = raw.trim().toUpperCase().match(/^TELL-(\d{8})-(\d{1,6})-([0-9A-Z]{3})$/);
  if (!m) return null;
  const key = m[1];
  const score = Number(m[2]);
  return resultCode(key, score) === `TELL-${key}-${score}-${m[3]}` ? { key, score } : null;
}
