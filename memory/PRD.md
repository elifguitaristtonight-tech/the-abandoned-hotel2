# The Abandoned Hotel — PRD

## Original Problem Statement
Build a small-but-deep, polished, playable pixel-art gothic **roguelite** set entirely inside one
mysterious abandoned luxury hotel. Top-down 2D action combat, controlled procedural run structure,
meaningful item/build synergies, elites, a two-phase final boss, and ONE definitive ending
("YOU ESCAPED"). Must correctly use 5 provided music files and have a polished settings menu,
pause system, save/progression, and thorough QA. Small scope + strong atmosphere + high polish.

## User Choices
- Persistence: backend/MongoDB profile (anonymous per-browser client_id).
- Art: mix of AI-generated atmosphere images + procedural canvas pixel-art.
- Scope: full loop end-to-end.
- Controls: WASD move + mouse aim + LMB attack + Shift dodge + E/Space interact/special.

## Architecture
- **Frontend**: React shell + HTML5 Canvas real-time engine.
  - `game/arena.js` — real-time top-down combat engine (player, 4 normal + 2 elite enemies, 2-phase boss, projectiles, effects, canvas HUD, dev mode).
  - `game/audio.js` — AudioManager: 5 music tracks with clean crossfade (one audible at a time) + synthesized WebAudio SFX; live volume/mute.
  - `game/rungen.js` — randomized 9-stage node map (+boss), derived-stats compute, enemy rosters.
  - `game/items.js` (22 hotel items + starts), `game/events.js` (5 events), `game/rng.js` (seeded).
  - `components/game/GameShell.jsx` — state machine + music director; `screens.jsx` — all menus/HUD/settings.
- **Backend**: FastAPI + MongoDB. `/api/profile/{id}` (get/create), `/settings` (PUT), `/run-result` (POST → unlocks).
- **Audio mapping**: menu/ending/results → main_ending.mp3, map/reward/rest → exploration.mp3, event/shop/pre-boss → tension.mp3, combat/elite → combat.mp3, boss → _boss.mp3.

## Implemented (2026-06)
- Main menu (atmospheric AI hero image), How-to-Play, polished Settings (volumes, mute, fullscreen, pixel-perfect, screen-shake, damage-flash) persisted to localStorage + backend.
- New Run → tutorial → randomized branching map (real 2-option choices per floor) → combat/elite/event/shop/rest/treasure → reward item picks → two-phase final boss → definitive "YOU ESCAPED" ending sequence → results → menu / new run.
- Real-time combat: move/aim/attack/dodge(i-frames)/special(energy), 4 enemies + 2 elites + boss with telegraphs, phases, punish windows; curse/dot/crit/dodge/sustain/reflect item synergies.
- Death → results → Retry (clean run) / Menu. Pause (Esc or map MENU) freezes sim; Resume/Settings/Menu/Abandon.
- Light permanent progression + milestone unlocks (items & starting bonuses).
- QA `?dev=1`: invincible player, Skip-to-Boss button, `K` clears enemies.

## QA Status
- Testing agent: full loop, ending, all 5 audio tracks, settings persistence, combat, pause/resume/abandon/retry — PASS.
- Fixed post-QA: CRITICAL backend mutable-default unlock leak (deepcopy), dead map MENU button (pause overlay now works on all non-arena phases), volume 0..1 validation (422), unlock display names, randomized/2-option map, arena contrast/readability.

## Backlog (P1/P2)
- P1: More boss attack variety in phase 2; more per-area prop art.
- P2: Start-bonus selection screen when multiple unlocked; more events; in-arena DOM testids.
