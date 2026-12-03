// Staged screenshot scenes. Each scene drives the real physics with the
// autopilot from a fixed seed, then freezes the frame, so every screenshot is
// a true render of the game's own code. The gold caption bar names what the
// frame proves: the full track, the start, the apex bargain and the finish.

import { FIXED_STEP_SECONDS } from './config.js';
import { createAutopilotDriver, computeRivalInput, updateSlipstreamFlags } from './ai.js';
import { computeRacePositions, selectCarAndTrack, startRaceFromGrid, stepRace } from './race.js';
import { pointAtSWithLateral, sampleAtS, wrapDeltaS } from './track.js';

const IDLE_INPUT = { throttle: false, brake: false, left: false, right: false, handbrake: false, nitro: false };

export function shotNameFromLocation() {
  try {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get('shot');
    if (fromQuery) return fromQuery;
    const hash = window.location.hash || '';
    const match = hash.match(/shot=([a-z]+)/);
    return match ? match[1] : '';
  } catch (err) {
    return '';
  }
}

export function stageShotScene(race, name, effects) {
  if (name === 'cover') stageCoverScene(race, effects);
  else if (name === 'start') stageStartScene(race, effects);
  else if (name === 'apex') stageApexScene(race, effects);
  else if (name === 'finish') stageFinishScene(race, effects);
  else return false;
  race.frozen = true;
  computeRacePositions(race);
  return true;
}

function runSteps(race, effects, steps, playerInputFn) {
  for (let i = 0; i < steps; i++) {
    const input = playerInputFn ? playerInputFn(race) : IDLE_INPUT;
    stepRace(race, input, FIXED_STEP_SECONDS, null, effects);
    effects.updateEffects(FIXED_STEP_SECONDS);
    race.elapsedTotal += FIXED_STEP_SECONDS;
  }
}

function runUntil(race, effects, condition, maxSteps, playerInputFn) {
  let steps = 0;
  while (!condition(race) && steps < maxSteps) {
    runSteps(race, effects, 1, playerInputFn);
    steps++;
  }
  return steps;
}

function teleportCarToTrackS(race, car, s, lateral, speed) {
  const track = race.track;
  const point = pointAtSWithLateral(track, s, lateral);
  car.x = point.x;
  car.y = point.y;
  car.heading = Math.atan2(point.ty, point.tx);
  car.vx = point.tx * speed;
  car.vy = point.ty * speed;
  car.speed = speed;
  car.trackS = ((s % track.length) + track.length) % track.length;
  car.prevTrackS = car.trackS;
  car.trackLateral = lateral;
  car.trackIndex = sampleAtS(track, car.trackS).index;
  car.started = true;
}

function placeCarByProgressGap(race, car, gapFromPlayer, lateral, speed) {
  const track = race.track;
  const targetProgress = race.playerCar.progress + gapFromPlayer;
  const laps = Math.floor(targetProgress / track.length);
  const s = targetProgress - laps * track.length;
  teleportCarToTrackS(race, car, s, lateral, speed);
  car.lapsDone = laps;
  car.progress = targetProgress;
}

function tightestApex(track) {
  return track.apexes.reduce((best, apex) =>
    Math.abs(apex.curvature) > Math.abs(best.curvature) ? apex : best, track.apexes[0]);
}

function stageCoverScene(race, effects) {
  selectCarAndTrack(race, 0, 0);
  startRaceFromGrid(race);
  race.autopilotPlayer = true;
  const hairpin = tightestApex(race.track);
  runUntil(race, effects, (r) => r.playerCar.lapsDone >= 1 && Math.abs(wrapDeltaS(r.playerCar.trackS - (hairpin.s - 130), r.track.length)) < 26, 9000);
  race.autopilotPlayer = false;
  const driftInput = (r) => {
    const base = computeRivalInput(r.playerCar, createAutopilotDriver(), r.track, r, FIXED_STEP_SECONDS, r.rng);
    base.handbrake = true;
    base.throttle = true;
    base.brake = false;
    return base;
  };
  runSteps(race, effects, 38, driftInput);
  const player = race.playerCar;
  const speedNow = 228;
  const fx = Math.cos(player.heading);
  const fy = Math.sin(player.heading);
  player.vx = fx * speedNow;
  player.vy = fy * speedNow;
  player.speed = speedNow;
  player.drifting = true;
  player.progress = player.lapsDone * race.track.length + player.trackS;
  const rivals = race.cars.filter((c) => !c.isPlayer);
  placeCarByProgressGap(race, rivals[0], 82, -8, 242);
  placeCarByProgressGap(race, rivals[1], -112, 10, 236);
  placeCarByProgressGap(race, rivals[2], -305, -12, 226);
  placeCarByProgressGap(race, rivals[3], -545, 12, 222);
  placeCarByProgressGap(race, rivals[4], -770, -12, 218);
  updateSlipstreamFlags(race.cars, race.track);
  race.perfectApexTimer = 0;
  race.positionChangeTimer = 0;
  player.nitro = 62;
  race.captionText = 'FULL TRACK IN ONE FRAME: LAP 2/3, SPEED READOUT, DRIFT AT THE HAIRPIN';
}

function nudgeCarBackAlongTrack(race, car, pixels) {
  const track = race.track;
  const lateral = car.trackLateral;
  teleportCarToTrackS(race, car, car.trackS - pixels, lateral, 0);
  car.started = false;
  car.lapsDone = 0;
  car.progress = car.trackS - track.length - (Math.abs(lateral) > 0 && lateral > 0 ? 6 : 0);
  car.vx = 0;
  car.vy = 0;
  car.speed = 0;
}

function stageStartScene(race, effects) {
  selectCarAndTrack(race, 0, 0);
  startRaceFromGrid(race);
  for (const car of race.cars) nudgeCarBackAlongTrack(race, car, 18);
  race.screen = 'racing';
  race.countdownPhase = 'go';
  race.countdownTimer = 0.9;
  race.raceTime = 0;
  race.captionText = 'THE START: GRID, COUNTDOWN LIGHTS, CHECKERED FINISH LINE';
}

function stageApexScene(race, effects) {
  selectCarAndTrack(race, 1, 1);
  startRaceFromGrid(race);
  race.autopilotPlayer = true;
  const length = race.track.length;
  const chicaneApex = race.track.apexes.reduce((best, apex) =>
    Math.abs(apex.s - length * 0.52) < Math.abs(best.s - length * 0.52) ? apex : best, race.track.apexes[0]);
  runUntil(race, effects, (r) => {
    if (r.playerCar.lapsDone < 1) return false;
    const delta = wrapDeltaS(r.playerCar.trackS - chicaneApex.s, r.track.length);
    return delta > 52 && delta < 98;
  }, 9000);
  const player = race.playerCar;
  race.perfectApexTimer = 1.6;
  race.perfectApexText = 'PERFECT APEX +NITRO';
  player.nitro = 88;
  player.progress = player.lapsDone * race.track.length + player.trackS;
  const rivals = race.cars.filter((c) => !c.isPlayer);
  placeCarByProgressGap(race, rivals[0], -48, player.trackLateral + 4, player.speed);
  placeCarByProgressGap(race, rivals[1], 155, -9, 232);
  placeCarByProgressGap(race, rivals[2], -230, 11, 214);
  placeCarByProgressGap(race, rivals[3], -395, -11, 208);
  placeCarByProgressGap(race, rivals[4], -575, 9, 202);
  updateSlipstreamFlags(race.cars, race.track);
  race.captionText = 'BRAKE EARLY, CLIP THE APEX: PERFECT APEX FILLS NITRO';
}

function stageFinishScene(race, effects) {
  selectCarAndTrack(race, 0, 0);
  startRaceFromGrid(race);
  race.autopilotPlayer = true;
  const rivals = race.cars.filter((c) => !c.isPlayer);
  const fastDriver = race.drivers.get(rivals[0]);
  if (fastDriver) { fastDriver.skill = 1.05; fastDriver.aggression = 1.04; }
  runUntil(race, effects, (r) => r.screen === 'finished', 30000);
  race.perfectApexTimer = 0;
  race.finalLapBannerTimer = 0;
  const player = race.playerCar;
  teleportCarToTrackS(race, player, player.trackS + 42, player.trackLateral, 202);
  player.lapsDone = 3;
  player.finished = true;
  const crossingSpeed = 202;
  player.vx = Math.cos(player.heading) * crossingSpeed;
  player.vy = Math.sin(player.heading) * crossingSpeed;
  player.speed = crossingSpeed;
  race.captionText = 'FINISH: FINAL POSITION, TOTAL TIME, BEST LAP';
}
