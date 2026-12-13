import type { HabitSnapshot } from './ai/habits';

const KEY = 'tell.file.v1';

/** The subject's file: everything the Examiner remembers between visits. */
export interface SaveFile {
  plates: number;
  model: HabitSnapshot | null;
}

export function loadFile(): SaveFile {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const f = JSON.parse(raw) as Partial<SaveFile>;
      return { plates: Number(f.plates) || 0, model: f.model ?? null };
    }
  } catch {
    // Storage blocked or corrupt: start a fresh file.
  }
  return { plates: 0, model: null };
}

export function saveFile(f: SaveFile): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(f));
  } catch {
    // Private mode or quota: the game still works, it just forgets.
  }
}
