# Emberline Rescue — Night Canyon Medevac

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/Mardanyxyz/emberline-rescue-20261219/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/Mardanyxyz/emberline-rescue-20261219/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![license](https://img.shields.io/badge/license-MIT-7ef0c9)](LICENSE)
[![no build step](https://img.shields.io/badge/build-none%20(static%20files)-9fe8ff)](#play)

Entry for the make.fun bounty **Make the best flight game**
([best-flight-game-20261219-1200](https://make.fun/competitions/best-flight-game-20261219-1200)).

![Emberline Rescue cover — winching a survivor off a canyon ledge at night](screenshots/1-cover-winch.jpg)

## The game

You are **Rescue One**, a search-and-rescue helicopter working a moonlit
canyon after a hiking party was stranded by a rising river. Six survivors
wait by signal fires on ledges and the river bench. This is not a racer:
the skill is the **hover** — hold position over a ledge while gusts shove
you sideways, lower the winch cable, lift each person clear (they pendulum
on the hook), and carry them up-canyon to the cliff hospital pad before
fuel, hull, or the six-minute shift runs out.

- Pseudo-3D night canyon: stratified walls, pine ledges, moon-glitter river
- Mouse-aimed belly searchlight that locks onto the winch target
- Full instrument HUD: ALT / SPD / HDG numerals, compass tape, artificial
  horizon, fuel/hull/cable gauges, canyon minimap, mission pips
- Three cameras: chase, cockpit (lit panel, warning lamps), high
- Radio narration from Emberline Ops, gust fronts with visible streaks,
  signal flares, rotor-wash dust, delivery celebrations
- Synthesised WebAudio: rotor chop, turbine, wind, winch motor, chimes
- End-of-shift report with S–E grade

## Controls

| Key | Action |
| --- | --- |
| W / S | throttle forward / back |
| A / D or ← / → | bank & strafe |
| ↑ / ↓ | climb / sink |
| SPACE or click | lower / reel the winch |
| SHIFT | boost (burns fuel) |
| F | drop a signal flare |
| C | camera: chase → cockpit → high |
| Mouse | aim the searchlight |
| P / M / R | pause / mute / restart |

## Play

Static files, no build step, no network. Serve the `game/` folder with any
static HTTP server and open `game/index.html` in desktop Chrome:

```sh
python3 -m http.server --directory game
# open http://localhost:8000
```

Screenshot poses used for the hand-in are built in: `?shot=1` … `?shot=4`
pose real game states (winch pickup, cockpit pad approach, gust + flare,
shift report).

## Hand-in

`main.ts` (Node 22, standard library only) copies `game/` and
`screenshots/` to `/output` and writes `dossier.json` with the vendored
make.fun `buildDossier`:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Layout

- `game/index.html`, `game/style.css` — stage
- `game/src/world.js` — canyon model + night renderer
- `game/src/aircraft.js` — hover physics, winch state machine, airframe art
- `game/src/missions.js` — survivor manifest, radio script, scoring, gusts
- `game/src/hud.js` — instruments, minimap, menus
- `game/src/particles.js`, `game/src/audio.js` — atmosphere + synth sound
- `game/src/main.js` — loop, input, cameras, scene composition

MIT licensed. Original idea, art, names and sound; no commercial game assets.
