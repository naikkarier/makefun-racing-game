// Race control: the grid, the countdown, laps with a mid-track checkpoint so
// no shortcut counts, positions from lap plus progress, timing and the finish.
// Lap 3 raises the FINAL LAP banner and every player position change feeds the
// HUD arrow. If rivals finish first the race still ends when the player
// finishes, and the final position reflects the rivals who finished ahead.

import {
  CAR_SPECS, COUNTDOWN_STEP_SECONDS, GO_HOLD_SECONDS, NITRO_PER_PERFECT_APEX,
  PERFECT_APEX_LATERAL_PIXELS, RACE_LAPS, RIVAL_LIVERIES, TRACK_SPECS,
} from './config.js';
import { createAutopilotDriver, createRivalDriver, computeRivalInput, updateSlipstreamFlags } from './ai.js';
import { awardPerfectApex, createCarState, placeCarAtGridSlot, resolveCarCollisions, stepCarPhysics } from './physics.js';
import { brakeZoneAtS, buildTrackFromSpec, queryTrackAtPoint, wrapDeltaS } from './track.js';

export function createRaceState(seed, rng) {
  return {
    seed,
    rng,
    screen: 'title',
    selectedCarIndex: 0,
    selectedTrackIndex: 0,
    track: buildTrackFromSpec(TRACK_SPECS[0]),
    cars: [],
    playerCar: null,
    drivers: new Map(),
    countdownPhase: 'idle',
    countdownTimer: 0,
    raceTime: 0,
    perfectApexTimer: 0,
    perfectApexText: '',
    finalLapBannerTimer: 0,
    lastPlayerPosition: 6,
    positionChangeTimer: 0,
    positionChangeDirection: 0,
    frozen: false,
    captionText: '',
    skidMarks: [],
    smokePuffs: [],
    sparks: [],
    streaks: [],
    paused: false,
    muted: false,
    finishPosition: 0,
    autopilotPlayer: false,
    elapsedTotal: 0,
  };
}

export function selectCarAndTrack(race, carIndex, trackIndex) {
  race.selectedCarIndex = ((carIndex % CAR_SPECS.length) + CAR_SPECS.length) % CAR_SPECS.length;
  race.selectedTrackIndex = ((trackIndex % TRACK_SPECS.length) + TRACK_SPECS.length) % TRACK_SPECS.length;
  race.track = buildTrackFromSpec(TRACK_SPECS[race.selectedTrackIndex]);
}

export function startRaceFromGrid(race) {
  const track = race.track;
  const playerSpec = CAR_SPECS[race.selectedCarIndex];
  const playerLivery = { name: 'YOU', colour: playerSpec.colour, accent: playerSpec.accent, silhouette: playerSpec.silhouette };
  const player = createCarState(playerSpec, playerLivery, true);
  race.cars = [player];
  race.playerCar = player;
  race.drivers = new Map();
  for (let i = 0; i < RIVAL_LIVERIES.length; i++) {
    const spec = CAR_SPECS[i % CAR_SPECS.length];
    const rival = createCarState(spec, RIVAL_LIVERIES[i], false);
    race.cars.push(rival);
    race.drivers.set(rival, createRivalDriver(race.rng, i));
  }
  const gridOrder = [race.cars[1], race.cars[2], race.cars[3], player, race.cars[4], race.cars[5]];
  gridOrder.forEach((car, slot) => placeCarAtGridSlot(car, track, slot));
  race.screen = 'countdown';
  race.countdownPhase = 'three';
  race.countdownTimer = COUNTDOWN_STEP_SECONDS;
  race.raceTime = 0;
  race.perfectApexTimer = 0;
  race.finalLapBannerTimer = 0;
  race.positionChangeTimer = 0;
  race.positionChangeDirection = 0;
  race.skidMarks = [];
  race.smokePuffs = [];
  race.sparks = [];
  race.streaks = [];
  race.paused = false;
  race.finishPosition = 0;
  computeRacePositions(race);
  race.lastPlayerPosition = player.position;
}

export function stepCountdown(race, dt, audio) {
  race.countdownTimer -= dt;
  if (race.countdownTimer > 0) return;
  if (race.countdownPhase === 'three') {
    race.countdownPhase = 'two';
    race.countdownTimer = COUNTDOWN_STEP_SECONDS;
    if (audio) audio.playCountdownBeep(false);
  } else if (race.countdownPhase === 'two') {
    race.countdownPhase = 'one';
    race.countdownTimer = COUNTDOWN_STEP_SECONDS;
    if (audio) audio.playCountdownBeep(false);
  } else if (race.countdownPhase === 'one') {
    race.countdownPhase = 'go';
    race.countdownTimer = GO_HOLD_SECONDS;
    race.screen = 'racing';
    if (audio) audio.playCountdownBeep(true);
    for (const car of race.cars) car.lapStartTime = 0;
  } else if (race.countdownPhase === 'go') {
    race.countdownPhase = 'done';
  }
}

export function stepRace(race, playerInput, dt, audio, effects) {
  if (race.screen === 'countdown') {
    stepCountdown(race, dt, audio);
    updateCarTrackQueries(race);
    return;
  }
  if (race.screen !== 'racing') return;
  race.raceTime += dt;
  if (race.countdownPhase === 'go') stepCountdown(race, dt, audio);
  if (race.perfectApexTimer > 0) race.perfectApexTimer -= dt;
  if (race.finalLapBannerTimer > 0) race.finalLapBannerTimer -= dt;
  if (race.positionChangeTimer > 0) race.positionChangeTimer -= dt;

  updateSlipstreamFlags(race.cars, race.track);
  for (const car of race.cars) {
    let input;
    if (car.isPlayer && !race.autopilotPlayer) {
      input = playerInput;
    } else if (car.isPlayer && race.autopilotPlayer) {
      input = computeRivalInput(car, createAutopilotDriver(), race.track, race, dt, race.rng);
    } else {
      input = computeRivalInput(car, race.drivers.get(car), race.track, race, dt, race.rng);
    }
    trackBrakingAndApex(race, car, input, audio);
    stepCarPhysics(car, input, race.track, dt, effects);
    if (effects) effects.emitDrivingEffects(car, input, dt);
  }
  resolveCarCollisions(race.cars, effects);
  updateCarTrackQueries(race);
  updateLapCounting(race, audio);
  computeRacePositions(race);
  notePlayerPositionChange(race);
  if (race.playerCar.finished && race.screen === 'racing') {
    race.screen = 'finished';
    race.finishPosition = race.playerCar.position;
    if (audio) audio.playFinishJingle();
  }
}

function trackBrakingAndApex(race, car, input, audio) {
  const track = race.track;
  const zone = brakeZoneAtS(track, car.trackS);
  if (zone && input.brake) car.brakedInZone = true;
  for (const apex of track.apexes) {
    const delta = wrapDeltaS(car.trackS - apex.s, track.length);
    if (Math.abs(delta) < 9 && Math.abs(car.trackS - car.lastApexAwardedS) > 40) {
      const cleanLine = Math.abs(car.trackLateral) < PERFECT_APEX_LATERAL_PIXELS + 14;
      const apexInside = Math.abs(car.trackLateral - apexInsideLateral(apex)) < PERFECT_APEX_LATERAL_PIXELS + 8;
      const zoneForApex = track.brakeZones.find((z) => Math.abs(z.apexS - apex.s) < 1);
      const speedOk = !zoneForApex || car.speed < zoneForApex.targetSpeed * 1.22;
      if (car.brakedInZone && (cleanLine || apexInside) && speedOk) {
        car.lastApexAwardedS = car.trackS;
        awardPerfectApex(car, NITRO_PER_PERFECT_APEX);
        if (car.isPlayer) {
          race.perfectApexTimer = 1.6;
          race.perfectApexText = 'PERFECT APEX +NITRO';
          if (audio) audio.playApexChime();
        }
      }
    }
    if (delta > 30 && delta < 60) car.brakedInZone = car.brakedInZone && false;
  }
}

function apexInsideLateral(apex) {
  return apex.curvature > 0 ? -14 : 14;
}

function updateCarTrackQueries(race) {
  for (const car of race.cars) {
    const query = queryTrackAtPoint(race.track, car.x, car.y, car.trackIndex);
    car.trackS = query.s;
    car.trackLateral = query.lateral;
    car.trackIndex = query.index;
  }
}

function updateLapCounting(race, audio) {
  const length = race.track.length;
  for (const car of race.cars) {
    if (car.trackS > length * 0.42 && car.trackS < length * 0.58) car.midCheckpointPassed = true;
    const prevS = car.prevTrackS === undefined ? car.trackS : car.prevTrackS;
    const wrappedForward = prevS > length * 0.82 && car.trackS < length * 0.18;
    if (wrappedForward && !car.started) {
      car.started = true;
      car.lapStartTime = race.raceTime;
    } else if (wrappedForward && car.started && car.midCheckpointPassed) {
      car.lapsDone += 1;
      car.midCheckpointPassed = false;
      const lapTime = race.raceTime - car.lapStartTime;
      car.lastLap = lapTime;
      if (car.bestLap === 0 || lapTime < car.bestLap) car.bestLap = lapTime;
      car.lapStartTime = race.raceTime;
      if (car.lapsDone >= RACE_LAPS && !car.finished) {
        car.finished = true;
        car.finishTime = race.raceTime;
      }
      if (car.isPlayer && car.lapsDone === RACE_LAPS - 1) race.finalLapBannerTimer = 2.4;
      if (car.isPlayer && audio && car.lapsDone < RACE_LAPS) audio.playLapBell();
    }
    car.prevTrackS = car.trackS;
    car.progress = car.started ? car.lapsDone * length + car.trackS : car.trackS - length;
  }
}

function notePlayerPositionChange(race) {
  const player = race.playerCar;
  if (!player || player.position === race.lastPlayerPosition) return;
  race.positionChangeDirection = player.position < race.lastPlayerPosition ? 1 : -1;
  race.positionChangeTimer = 2;
  race.lastPlayerPosition = player.position;
}

export function computeRacePositions(race) {
  const ranked = [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  ranked.forEach((car, i) => { car.position = i + 1; });
  return ranked;
}

export function formatRaceTime(seconds) {
  if (!seconds || seconds <= 0) return '--:--.-';
  const minutes = Math.floor(seconds / 60);
  const secs = seconds - minutes * 60;
  const secText = secs < 10 ? '0' + secs.toFixed(1) : secs.toFixed(1);
  return minutes + ':' + secText;
}
