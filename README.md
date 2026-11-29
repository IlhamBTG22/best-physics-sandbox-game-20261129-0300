# Gizmo Forge — Physics Sandbox

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/IlhamBTG22/best-physics-sandbox-game-20261129-0300/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/IlhamBTG22/best-physics-sandbox-game-20261129-0300/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

An original 2D physics sandbox game for the browser. Spawn crates, planks, steel
beams, balls, wheels, cannonballs and bombs; drag them into place; tie them
together with ropes and rods, pin them on hinges, weld them into vehicles — then
watch your machines roll, topple and explode.

Built for the make.fun bounty
[Make the best physics sandbox game](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300).

## Play

Open `game/index.html` in a desktop browser (or serve `game/` with any static
server). No build step, no network requests, no libraries — the rigid-body
physics engine is hand-written in `game/src/physics-*.js`.

- **Tools** (left toolbar or hotkeys 1–9, Q/W/E/T, R, F, X): hand-drag, spawn
  parts, rope, rod, pin, weld, rotate, freeze, erase.
- **R** rotates the part you are about to place; **Space** pauses; **Ctrl+Z**
  undoes; **A/D** drive motor wheels.
- **Scenes**: Free Play, Tower Challenge (reach the line and hold 3 s),
  Demolition (knock all five target crates off the platform), Bridge the Gap
  (build a bridge, drive the car to the flag).
- Gravity can be Moon, Earth or Jupiter. Bombs detonate on click or hard impact
  and chain-react.

## Hand in

`main.ts` (Node 22) copies `game/` and `screenshots/` to `/output` and writes
`/output/dossier.json` with the vendored make.fun library:

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Layout

- `game/` — the playable game (static files, ES modules)
  - `src/physics-vector.js`, `physics-body.js`, `physics-collision.js`,
    `physics-constraints.js`, `physics-world.js` — the engine
  - `src/parts-catalog.js` — spawnable parts
  - `src/scenes.js` — preset scenes and challenges
  - `src/render.js`, `src/audio.js`, `src/input-tools.js`, `src/ui-toolbar.js`,
    `src/world-save.js`, `src/main.js` — presentation and glue
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged
- `screenshots/` — real renders of the game

## License

MIT. See [LICENSE](LICENSE).
