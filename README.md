# Perintis — Antar Obat Sebelum Gelap

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/akhmadabid123-source/makefun-perintis/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/akhmadabid123-source/makefun-perintis/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

An original flight game about a *perintis* — the little pioneer planes
that serve Indonesia's outer islands. You fly a red-and-white medicine
plane over a sunset archipelago and must serve **4 of 5 island
villages before dark**: Kenari, Sagu, Cengkeh, Pala and Mutiara, each
with its runway, lit windows and a glowing target ring.

The verb is not dodging, it is **choosing your wind layer and weighing
cargo against fuel**. High air is a +22% tailwind that costs fuel to
climb into, especially with five crates aboard; low air is slow and
reef-close but thermal columns lift you for free; the middle is the
honest cruise. Every delivery lightens the plane and it climbs
livelier. Storm cells telegraph where they will be in twelve seconds
(arrow plus ghost outline), so getting caught is a decision, not a
dice roll. Drop a crate only inside the ring, below 230 m and under
92 kt — throttle and turn discipline decide the sortie, and the
sinking sun is the clock.

Chase view over recognisable terrain, the aircraft in frame with lit
instruments, target rings and runways ahead, and altitude, speed and
heading on the HUD. Play with keyboard (←→ turn, ↑↓ climb/descend,
W/S throttle, SPACE drop medicine, P pause, M mute) or steer with
the mouse and click to drop. All sound is synthesized with WebAudio;
no network, no dependencies, no build step.

## Run

Serve `game/` with any static server and open it in a desktop browser:

```
python3 -m http.server -d game 8080
```

Hand-in (Node 22): `MAKEFUN_OUTPUT_DIR=out node main.ts` copies
`game/` and `screenshots/` to the output directory and writes
`dossier.json` with `buildDossier` from `vendor/makefun-game.ts`.

## Layout

- `game/js/world.js` — islands, wind layers, thermals, drop and score rules
- `game/js/plane.js` — flight model: throttle, cargo weight, fuel, hazards
- `game/js/ai.js` — storm cells with readable twelve-second intent
- `game/js/audio.js` — synthesized engine, wind, chimes and thunder
- `game/js/render.js` — chase view, sunset sea, islands, HUD instruments
- `game/js/game.js` — state machine, input, sortie loop, demo frames
- `screenshots/` — real renders of the game's own code (`?demo=` states)

MIT licensed. An original entry for the make.fun
["Make the best flight game"](https://make.fun/bounty/best-flight-game-20261219-1200) bounty.
