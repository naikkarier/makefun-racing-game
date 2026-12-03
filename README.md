# Emberline GP

[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/naikkarier/makefun-racing-game/rank.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/naikkarier/makefun-racing-game/reward.svg)](https://make.fun/c/best-racing-game-20261202-2000)

A top-down circuit racer for the make.fun bounty "Make the best racing game". The whole track fits in one frame: six cars, three laps, a lap counter, a speed readout and a checkered finish line. The bargain of the game is braking: grip falls as speed rises, so entering a hairpin too fast pushes the car wide onto the gravel, while braking in the marked 100 and 50 board zones and clipping the orange apex earns PERFECT APEX and fills the nitro. Three cars play differently (Sparrow balanced, Badger high grip, Falcon fast but loose at the rear) and two tracks ask different questions (Ember Ring with fast sweepers and one tight hairpin, Harbor Chicane with an S chicane and a tightening left). Five rivals follow the racing line with their own skill and small mistakes, mild rubber-banding keeps the field close, and slipstream rewards tucking in behind another car. Lap 3 opens with a FINAL LAP banner, and the HUD flashes a green or red arrow whenever your position changes. Cars are drawn large with thick outlines and distinct silhouettes (rounded Sparrow hatch, wide Badger with a roof box, long-nose Falcon with a rear wing), the player carries a white ring and YOU tag, and speed reads in a still frame through drift smoke, dark skid arcs, streaks and edge speed lines above 180 KM/H.

## Play

Open `game/index.html` in a desktop browser, or run `node serve.ts` and open http://localhost:8080.

- Title screen: Left / Right picks the car, Up / Down picks the track, Enter or click starts
- WASD or arrow keys: drive (up accelerate, down brake and reverse, left and right steer)
- Space: handbrake drift, with skid marks and tyre smoke
- Shift: nitro burst, filled by perfect apexes
- P: pause, M: mute the synth sound, R: instant restart
- After the finish: R or Enter races again, Esc returns to the title

## How it is built

Vanilla JavaScript on canvas, no libraries, no network requests, no audio files. All sound is small WebAudio synths: engine hum, skid noise, countdown beeps, an apex chime and a finish jingle. The source is split into files with one job each under `game/src/`: `config.js` (tuning numbers, colours, car and track specs), `random.js` (seeded random), `track.js` (centreline geometry, brake zones, apex points), `physics.js` (grip, drift, braking, gravel and scrape model), `ai.js` (rival drivers, rubber-banding, slipstream), `race.js` (grid, countdown, laps, checkpoints, positions, finish), `input.js` (keyboard queue), `audio.js` (WebAudio synths), `render.js` (track, cars, skid marks, smoke, HUD, screens, caption bars), `shots.js` (staged screenshot scenes driven by the real physics), `main.js` (boot and the fixed-step loop).

## Hand in

`main.ts` copies `game/` and `screenshots/` to the output directory and writes `dossier.json` with `buildDossier` from `vendor/makefun-game.ts`:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License

MIT. See LICENSE.
