# Release checklist — TELL

Deadline: **18 Dec 2026, 11:59 pm PT**. Target upload: Dec 18 by noon PT.

## Build
- [ ] `npm test` passes
- [ ] `npm run build` passes (typecheck + Vite build)
- [ ] `dist/index.html` at the root of the upload; all asset paths relative
- [ ] Build size well under 50 MB (currently ~1.2 MB)
- [ ] No `?bot` or other dev hooks reachable in the production build (they are gated on `import.meta.env.DEV`)

## Play-test (desktop, mouse + keyboard)
- [ ] Title → match → contact sheet → next plate → final print → another examination
- [ ] Pause / resume (Esc), mute (M), tab-away pauses
- [ ] Prediction ghost appears, tears when the read is broken, stamp shows on a confirmed read
- [ ] "Burn my file" resets the habit model
- [ ] "Save the print" downloads a PNG
- [ ] Chrome, Edge, Firefox; one low-end laptop (quality steps down, stays playable)
- [ ] Works offline after load; no console errors

## Upgrade checks (manual, two real machines)
- [ ] Online: host on one computer, join from another on a different network; play a full match and a rematch
- [ ] Online: closing one tab sends the other back to the menu with a message
- [ ] Global: sit the daily examination; result code appears; a friend's code ranks on the board
- [ ] Ladder: win a rung, lose a rung (falls to I); unlock messages appear
- [ ] Motion cursor runs on menus and in fights; touch devices show no cursor figure
- [ ] Music: waltz in menus, tango in fights, music slider works, layers rise as health drops

## Content and rules
- [ ] Made during the jam window; no pre-existing game code
- [ ] All assets owned or licensed (fonts OFL and Apache-2.0; three.js MIT; PeerJS MIT; music and SFX synthesised in code; voice lines generated with my ElevenLabs account)
- [ ] No login, payments, ads or crypto
- [ ] README, about page, credits accurate
- [ ] No secrets in the repo or upload (`.env` ignored; `.env.example` has key names only)

## Submission
- [ ] Upload via the OpenGame CLI; verify the hosted build plays
- [ ] Genre: Fighting
- [ ] Sponsor track: ElevenLabs (if the voice pack is included)
- [ ] Screenshots / trailer captured from the real build
- [ ] Optional: Chroma Awards cross-submission by 7 Jan 2027
