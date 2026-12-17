# Decisions — TELL

## 2026-12-13 — Concept
- Chosen: **TELL**, a 1v1 fighting game whose opponent learns the player's habits live and counters them. A narrator voices what it has noticed.
- Why: strongest on depth, works fully for a judge playing alone, clear hook within seconds, natural fit for the ElevenLabs sponsor track.
- Genre: Fighting (less crowded than Puzzle/Action).
- Second entry (Keyboard Sumo, Party) only after TELL is upload-ready.

## 2026-12-13 — Title
- Keep **TELL**: a "tell" is the habit that gives a player away, which is the whole mechanic. Short, readable, works as a logo.
- Pair it with a subtitle on the title card so it is searchable and self-explaining.

## 2026-12-13 — Visual identity (proposed, awaiting approval)
- Direction: **chronophotography** — the 1880s motion-study photographs (Marey, Muybridge) that were invented to analyse movement. The game's AI does the same to the player, so the look is the mechanic.
- Rejected: ink-wash / sumi look — another jam entry's name ("Sumi Washi") suggests that motif, and it is a common "stylish indie" choice.
- Rejected: neon/glow on black — generic, and against the house design rules.

- Settled on 2026-12-13.

## 2026-12-13 — Build
- Stack: Vite + TypeScript (strict) + three.js. No framework: the game is a single canvas plus a DOM overlay.
- Combat: deterministic 60 Hz sim. Five tools in a circle of counters (strike > heavy > sweep > strike/guard; guard > strike/heavy; parry > all if timed) so every habit has an answer.
- AI fairness: the Examiner only emits the same Intent a player can, and perceives the player 12–16 frames late. Its edge is the habit model alone. Measured headless: against a scripted habitual player its reads are right ~85% of the time; against random input they mostly fail.
- Habit model: backoff n-gram over (trigger, distance, previous action) with decaying counts and per-action timing. Saved to localStorage, so the Examiner remembers returning players.
- Visual signature: strobe accumulation buffer (Marey multi-exposure), a red "safelight" prediction ghost that tears when the read is broken, a permanent habit plate printed at the end, and a Muybridge contact sheet for each knockout.
- Performance: four automatic quality levels; the dev machine (Intel HD, 2013) holds 30 fps on the lowest. Build ~1.2 MB.
- Voice: optional pre-generated ElevenLabs MP3s listed in `public/voice/manifest.json`; captions always shown. No runtime API calls.
- Sound: synthesised with Web Audio, no sample files.

## 2026-12-13 — Voice
- ElevenLabs only, on my Starter plan (commercial licence). The jam's free ElevenLabs credits were already exhausted.
- Voice: "Daniel" (onwK4e9ZLuTAKqWW03F9), chosen over "George" after a two-line audition. 31 lines, 738 characters.
- Lines are pre-generated MP3s, so there are no runtime API calls and no key in the build. Playback goes through a phonograph-style filter, with the ambience ducking under it.

## 2026-12-13 — Big upgrade, phase 1 (visuals, roster, menus)
- Character art: in-engine renders. Menus show one subject as a huge live portrait (studio camera, beauty + back light, strobe trails), sharp up to native 4K. New quality tier "Ultra (native 4K)" renders at up to DPR 2; Auto starts there and steps down on slow machines.
- Roster of 8 original subjects (Subject, Pugilist, Fencer, Acrobat, Somnambulist, Strongman, Grenadier, Examiner). Differences are stat modifiers on the shared frame data (power, toughness, walk, dash, reach, quicker strike, wider parry), so the counter cycle stays intact for every body. Defaults equal the old values; existing tests unchanged.
- Unlocks: 3 open at start; others by wins, parries, ladder rung, or clearing the ladder. Sealed subjects show as silhouettes.
- Modes: Random match (any opponent, Examiner AI at random sharpness), The Ladder (8 rungs, increasing `skill`; one loss resets to rung I), Versus on one keyboard. The Examiner AI reads the player through every opponent body.
- Online play: room codes, peer-to-peer WebRTC, next phase. Global Championship: daily seeded gauntlet + online rooms, next phase.

## 2026-12-13 — Big upgrade, phase 2 (online, championship, cursor, sound)
- Online: PeerJS 1.5.5 over WebRTC, room codes of six letters (no I/O). Delay-based lockstep rather than rollback: the sim is deterministic and small, lockstep is provably in sync, and rollback would need sim snapshotting plus re-rendering of the strobe buffer. A state hash every 120 frames detects desync; NET_VERSION refuses mismatched builds.
- Global Championship needs no server. The day's gauntlet is seeded from the UTC date; scores travel as checked codes. This is honest about what it is (not anti-cheat) and costs nothing to host.
- Cursor: a canvas stick figure with strobe ghosts, hidden on touch and without trails under reduced motion.
- Music is procedural (no licensing questions, ~0 KB): a waltz in menus and a tango in fights, with layers tied to the health bars.

## 2026-12-14 — Colour and locations
- The toned monochrome grade looked too grey. The film pass now grades in colour; the old silver print stays as a Settings toggle (`mono` uniform), so the chronophotography identity is kept as an option, not forced.
- Arenas: three 4K backdrops (street at night, boxing club, rooftop at sunset) instead of modelling sets. A backdrop plane at z = −8 with its horizon set to eye height, plus a ShadowMaterial catcher, reads as one place at the fighting camera angle and costs one texture each. Lights are tuned per location. The studio stays for the final rung.
- Fighters stay procedural (they must animate from the sim) but use MeshPhysicalMaterial with clearcoat, sheen and bump, and fuller colour palettes.
- Three seamless floor textures were also made but are not used: the ground in the backdrops matched better.

## 2026-12-14 — Powers, new bodies, new fighters
- One power per fighter, paid for with a meter that only fills through contact (so turtling earns nothing). Powers are frame data plus a small hook each, inside the deterministic sim, so lockstep online still holds; NET_VERSION is 3 because the intent gained a bit.
- "Home ground": a landed power moves the fight to the user's location (a 10% damage bonus there). This makes a location change part of play rather than decoration, and it costs nothing to render: the arenas already exist.
- Bodies: the procedural rig stays (animation comes from the sim's poses), but humans now get flesh, faces, hair and clothes by giving each joint the material of the region around it; the alien gets long limbs, a swept cranium and an iridescent clearcoat shell.
- Four new fighters (Visitor, Molly Quill, Madame Ostrova, Ezra Vane); two open at start so the new bodies are visible at once.

## Open
- TURN relay for strict networks (would need a paid or self-hosted server).
- Gamepad support (optional in the rules).
- Second entry, Keyboard Sumo (Party), after TELL is upload-ready.

## Touch controls (2026-12-15)
- Phones had no controls at all, and the page between rounds only accepted Enter. Two options: block phones, or build real touch controls. Went with touch, because people will open the link on a phone.
- Two thumbs, not a keyboard drawn on glass. The left thumb's centre appears where it lands and trails it, so reversing is quick. The attacks fan around Strike. Power is its own meter.
- Touch feeds the same `Intent` as the keyboard, so the simulation, the Examiner and online play did not change.
- Phones start at Medium quality, load 1080p backdrops and draw about 53,000 triangles a frame instead of 432,000.
- Same-keyboard Versus is hidden on touch. Online Versus works.
