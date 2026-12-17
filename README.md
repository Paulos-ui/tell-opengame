# TELL

*Every habit is a confession.*

TELL is a one-on-one fighting game for the browser. Your opponent, the Examiner, studies you as you fight. It learns what you do after you block, after you're hit and when you get up, and once it's sure, it moves first. You see its prediction on screen as a red outline of the move it expects. Do that move and you've been read. Do something else and the outline tears apart, leaving the Examiner open.

The game looks like an 1880s motion-study photograph. Marey and Muybridge invented chronophotography to measure and predict how bodies move, which is what the Examiner does to you.

Entry for **OpenGame Game Jam #1** (Fighting genre).

**Play it:** https://tell-opengame.vercel.app

## How it plays

| Key | Action |
|---|---|
| `A` / `D` (or arrows) | Step back / forward |
| `Shift` + direction | Dash |
| `S` (hold) or `↓` | Guard: stops strike and heavy |
| `J` / left click | Strike: fast, beats heavy |
| `K` / right click | Heavy: armoured against sweeps |
| `L` / middle click | Sweep: low, beats guard and strike |
| `Space` | Parry: catches any attack if timed, answered with a riposte |
| `I` / `E` | Power, when the gold bar is full |
| `Esc` / `P` | Pause |
| `M` | Mute |

On a phone or tablet the game switches to two-thumb controls. Rest the left thumb anywhere on its side: slide to move, pull down to guard, push twice to dash. The right thumb has Strike, Heavy, Sweep, Parry, Dash and Power, and the gold ring around Power closes as the meter fills. Hold the phone sideways.

Strike, heavy and sweep beat each other in a circle, and guard and parry cover the gaps, so every habit has a counter. The match is best of three plates.

## What's real

- **Habit model.** `src/ai/habits.ts` is a backoff n-gram model. It keys each decision by what just happened, the distance and your previous action. Counts decay, so it follows you when you change, and it learns your *timing* too.
- **The Examiner plays fair.** `src/ai/examiner.ts` only produces the same inputs a player can. It sees your moves 12–16 frames late, like a human reaction time, and its frame data is the same as yours. Its edge comes only from reading your habits.
- **Your file persists.** The model is saved in `localStorage`, so the Examiner remembers you between sessions. "Burn my file" in Settings erases it.
- **Chronophotographic renderer.** `src/render/chrono.ts` and `src/render/shaders.ts` add the figures into a fading exposure buffer on every strobe (20 a second). Fast motion leaves a fan of past poses. Every predictable decision is burned into a permanent "habit plate", which becomes your end-of-match print. The final pass grades the frame like colour film (soft highlight roll-off, an S-curve, warm highlights and cool shadows), with halation, light grain, plate edges, scratches and gate weave. Settings can switch back to the original black-and-white silver-print look.
- **Four arenas.** The Laboratory (the built studio, used for the last rung of the Ladder) and three backdrop locations: Gaslight Row, the Blackfriars Club and the Rooftops. Each is a 4K backdrop (3840×2160) with its own key, rim and fill light colours, so the fighters are lit to match. A shadow catcher puts their shadows on the ground in the picture. Each fight takes place on the opponent's home ground (`HOME` in `src/roster.ts`).
- **Fighter materials.** Physically based materials with clearcoat on varnished wood and porcelain, sheen on cloth and leather, brushed metal on brass, and bump detail from the same procedural grain textures (1024 px).
- **Contact sheet.** The last twelve strobes before each knockout are shown as a Muybridge-style sheet, with the decisive frame marked.
- **Twelve subjects.** `src/roster.ts` defines twelve original fighters: mannequins, humans (flesh, faces, hair and clothes) and an alien with an iridescent shell. Each has a different body (built procedurally in `src/render/mannequin.ts`) and different stats: power, toughness, walk and dash speed, reach, a quicker strike, a wider parry. The counter cycle is the same for everyone. Seven start sealed and unlock through wins, parries, the Ladder and clearing it.
- **Special powers.** Every fighter has one power (`src/sim/specials.ts`), bought with a meter that fills from landing, taking, blocking and parrying blows: a haymaker, an armoured slam, a long-range flèche, a teleport behind the opponent, an abduction beam that drags them in, a life-draining blow, a catch-anything stance, a speed-and-power surge, a stage-wide floor wave, a blinding flash, and the Subject's Blank Slate, which copies the opponent's power. Keys: I (solo and online), R for player one and ; for player two in local versus.
- **The fight changes place.** Landing a power drags the fight to that fighter's home ground: the arena cuts to their location behind a flash, and their blows land 10% harder there. Powers and the ground are part of the deterministic simulation, so they work online too.
- **Modes.** Random match; The Ladder (eight rungs, a sharper Examiner each time, one loss and you start again); Versus on one keyboard; Versus online by room code; the Global Championship.
- **Online versus is real.** `src/net/` sends only button presses between two browsers over a WebRTC data channel. The free public PeerJS server introduces the two browsers to each other. The fight simulation is deterministic, so both sides run the same fight using delay-based lockstep (5 frames). Every 2 seconds the two sides compare a hash of the fight state to catch a desync. `tests/lockstep.test.ts` runs two simulations over a jittery fake network and checks they match frame for frame.
- **Global Championship.** Every UTC day the date picks three opponents (`src/daily.ts`), so every player faces the same gauntlet with no server. Your score becomes a code like `TELL-20261213-3412-9QK`. Paste rivals' codes to rank against them. The check letters catch typing mistakes; they do not prevent cheating.
- **Motion cursor.** With a mouse, the pointer is a small running figure that leaves strobe trails and throws a strike when you click (`src/ui/cursor.ts`). A red dot marks the exact hotspot. Touch devices keep their normal behaviour.
- **Sound and music** are synthesised with Web Audio at runtime, with no samples. The SFX include shutter, magnesium flash, clockwork and arc-lamp hum, and every body answers hits in its own material (wood knock, brass bell, porcelain clink, leather thud). The original score (`src/audio/music.ts`) has a music-box waltz for menus and a habanera "Clockwork Tango" for fights, which adds layers as health drops. The Examiner's spoken lines are MP3s (see Voice). Every line is also shown as a caption.

## Requirements

- Node 22.18 or newer (developed on Node 26), npm
- A desktop browser with WebGL2

## Run locally

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # simulation, habit model and AI tests
npm run build      # static build in dist/
```

The build is fully static, with no server code, and runs from any sub-path. Its only network use is the PeerJS matchmaker, contacted only when a player hosts or joins an online match; everything else, including the first frame, works offline. Upload the contents of `dist/` to OpenGame with their CLI.

## Play online with a friend

Online versus works between any two copies of the game that can reach the internet. To try it before the game is deployed, share it on your home network:

```
npm run lan
```

This builds the game and serves it on port 4173 to the whole local network. Vite prints a `Network:` address. Open it on the other computer (Windows may ask to allow Node through the firewall), then choose Versus → Host online on one and Join online on the other.

## Voice

The Examiner is voiced with ElevenLabs text-to-speech (voice "Daniel", model `eleven_multilingual_v2`), generated on my Starter plan, which includes a commercial licence. The 31 lines ship as MP3s in `public/voice/` (about 1.1 MB). In game they play through a phonograph-style filter (band-limited, with some presence and room echo), and the lamp hum ducks under them. Every line is also shown as a caption.

To regenerate or add lines, copy `.env.example` to `.env`, fill in the key and voice id, then run:

```bash
node --env-file=.env scripts/voice-lines.mts
```

This writes `public/voice/*.mp3` and `manifest.json`. Existing files are skipped unless you pass `--force`. Without the files the game falls back to captions only.

## Performance

There are five quality levels, from Ultra (native resolution up to 4K, 4× MSAA, 2048 px shadows) down to Lowest. On Auto the renderer starts at Ultra, measures frame time and steps down if frames run slow; it never steps back up. Settings can pin any level. A 2013 Intel HD Graphics iGPU holds a steady 30 fps on the lightest level. The production build is about 2.4 MB, including the voice pack.

## Limitations

- Online play needs both browsers to reach the public PeerJS server and to open a direct WebRTC connection. Some strict corporate or mobile networks block that; no relay (TURN) server is provided. Online uses delay-based lockstep, so the game waits instead of rolling back, and high ping feels sluggish.
- Global Championship scores are self-reported codes, not a verified leaderboard.
- No gamepad support yet. On iPhones the page cannot go full screen or lock to landscape, so the browser bar stays visible.
- Quality only steps down, so a temporary stall early on can leave a fast machine on a lower level for the session.

## Credits and licences

- Code: written for this jam by Jayking ([paulos-ui](https://github.com/paulos-ui)).
- three.js (MIT). PeerJS (MIT, with webrtc-adapter, BSD-3-Clause) for the WebRTC handshake; the public PeerJS cloud server is used for matchmaking only.
- Fonts: IM Fell English and IM Fell English SC by Igino Marini (SIL Open Font License 1.1), and Special Elite by Astigmatic (Apache License 2.0), bundled through Fontsource.
- Arena backdrops (`public/arenas/`): made for this project.
- Visual reference: the public-domain motion studies of Étienne-Jules Marey and Eadweard Muybridge. No images from them are used.
