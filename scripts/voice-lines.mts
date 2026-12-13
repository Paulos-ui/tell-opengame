/**
 * Generate the Examiner's voice lines with ElevenLabs text-to-speech.
 *
 *   ELEVENLABS_API_KEY=... ELEVENLABS_VOICE_ID=... node scripts/voice-lines.mts
 *
 * Writes public/voice/<id>.mp3 for every line in src/ai/notes.ts and a
 * manifest.json the game reads at start-up. Lines that already have a file
 * are skipped, so re-running only pays for new lines. Pass --force to redo all.
 *
 *   node --env-file=.env scripts/voice-lines.mts --list-voices
 * prints the voices on the account (free; no credits used) to choose from.
 *
 * Requires Node 22.18+ (TypeScript type stripping).
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { allLines } from '../src/ai/notes.ts';

const key = process.env.ELEVENLABS_API_KEY;
const voice = process.env.ELEVENLABS_VOICE_ID;
const model = process.env.ELEVENLABS_MODEL || 'eleven_multilingual_v2';
const force = process.argv.includes('--force');

if (!key) {
  console.error('Set ELEVENLABS_API_KEY in .env (see .env.example).');
  process.exit(1);
}

if (process.argv.includes('--list-voices')) {
  const res = await fetch('https://api.elevenlabs.io/v2/voices?page_size=100', { headers: { 'xi-api-key': key } });
  if (!res.ok) {
    console.error(`Could not list voices: ${res.status} ${await res.text()}`);
    process.exit(1);
  }
  const { voices } = (await res.json()) as { voices: { voice_id: string; name: string; category?: string; labels?: Record<string, string>; description?: string }[] };
  for (const v of voices) {
    const l = v.labels ?? {};
    console.log([v.voice_id, v.name, v.category, l.gender, l.age, l.accent, l.descriptive ?? l.description, l.use_case].filter(Boolean).join(' | '));
  }
  process.exit(0);
}

if (!voice) {
  console.error('Set ELEVENLABS_VOICE_ID in .env, or run with --list-voices to choose one.');
  process.exit(1);
}

const outDir = join(import.meta.dirname, '..', 'public', 'voice');
mkdirSync(outDir, { recursive: true });

const lines = allLines();
const done: string[] = [];
let generated = 0;

for (const line of lines) {
  const file = join(outDir, `${line.id}.mp3`);
  if (existsSync(file) && !force) {
    done.push(line.id);
    continue;
  }
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({
      text: line.text,
      model_id: model,
      // A measured, unhurried delivery: high stability, little exaggeration.
      voice_settings: { stability: 0.72, similarity_boost: 0.8, style: 0.18, use_speaker_boost: true },
    }),
  });
  if (!res.ok) {
    console.error(`Failed on "${line.id}": ${res.status} ${await res.text()}`);
    break;
  }
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  done.push(line.id);
  generated++;
  console.log(`✓ ${line.id}  ${line.text}`);
}

writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(done, null, 2) + '\n');
console.log(`${generated} generated, ${done.length}/${lines.length} available.`);
