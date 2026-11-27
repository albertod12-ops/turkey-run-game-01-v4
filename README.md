# Gobble Dash 3D: Farmyard Escape

[![make.fun](https://make.fun/badge/turkey-run-game-01.svg)](https://make.fun/bounty/turkey-run-game-01)
[![rank](https://make.fun/badge/turkey-run-game-01/albertod12-ops/turkey-run-game-01-v4/rank.svg)](https://make.fun/bounty/turkey-run-game-01)
[![reward](https://make.fun/badge/turkey-run-game-01/albertod12-ops/turkey-run-game-01-v4/reward.svg)](https://make.fun/bounty/turkey-run-game-01)

A 3D behind-view turkey escape game for the make.fun **turkey-run-game-01** bounty ($250).

Thanksgiving is coming and the farmer is behind you. Run 1500 m from the
farmyard to the kitchen in three stages — Farmyard, Orchard, Kitchen — dodging
hot ovens, falling carving knives, haystacks, fences, mud, laundry lines and a
charging cow, while the farmer closes in from behind. Grab corn for speed
boosts and golden feathers for big bonuses. Three hearts; if the farmer
catches up, dinner is served.

## Controls

- **A / D** or **← / →** — switch lane
- **Space / W** — jump (over ovens, hay, fences, stuck knives)
- **S** — slide under laundry lines
- **Shift** — sprint (drains stamina)
- **M** — mute

## Play

Open `game/index.html` in desktop Chrome (or `node serve.ts` and open
http://localhost:8080). No network, no build step: every file is under `game/`.

## Tech

A custom perspective renderer written from scratch in plain Canvas 2D
(`game/src/render3d.js`): the road, fences, trees, barns and every prop are
projected world points painted far-to-near. No engine, no assets, no external
files — every sprite is drawn in code, every sound is synthesized with
WebAudio.

## Layout

- `game/src/rng.js` — seeded random numbers
- `game/src/render3d.js` — perspective projection and drawing primitives
- `game/src/scenery.js` — sky, ground, road, fences, trees, barns, stages
- `game/src/sprites.js` — turkey, farmer, cow, obstacles, collectibles
- `game/src/audio.js` — synthesized WebAudio sounds
- `game/src/world.js` — game state, spawning, physics, collisions, HUD
- `game/src/main.js` — boot, input, frame loop, screenshot demo scenes
