// Rival drivers: racing-line following, per-driver skill and small mistakes,
// mild rubber-banding so the field stays close, and slipstream so a car tucked
// behind another gains pace. The same driver code steers the player car during
// the staged screenshot scenes, with the player's own spec.

import { SLIPSTREAM_RANGE_PIXELS } from './config.js';
import { clampNumber, pointAtSWithLateral, sampleAtS, tightestCornerSpeedAhead, wrapDeltaS } from './track.js';

export function createRivalDriver(rng, index) {
  return {
    skill: 0.9 + index * 0.022 + rng.randomBetween(-0.015, 0.02),
    aggression: rng.randomBetween(0.85, 1.05),
    lineBias: rng.randomBetween(-7, 7),
    mistakeTimer: rng.randomBetween(4, 11),
    mistakeOffset: 0,
    mistakeTimeLeft: 0,
  };
}

export function computeRivalInput(car, driver, track, race, dt, rng) {
  driver.mistakeTimer -= dt;
  if (driver.mistakeTimer <= 0) {
    driver.mistakeTimer = rng.randomBetween(5, 13);
    if (rng.randomChance(0.55)) {
      driver.mistakeOffset = rng.randomBetween(-19, 19);
      driver.mistakeTimeLeft = rng.randomBetween(0.7, 1.5);
    }
  }
  if (driver.mistakeTimeLeft > 0) driver.mistakeTimeLeft -= dt;
  else driver.mistakeOffset *= Math.exp(-2.2 * dt);

  const pace = rubberBandPaceFactor(car, race);
  const lookahead = 34 + car.speed * 0.24;
  const targetSample = sampleAtS(track, car.trackS + lookahead);
  const targetLateral = clampNumber(
    targetSample.racingOffset + driver.lineBias + driver.mistakeOffset, -19, 19);
  const target = pointAtSWithLateral(track, car.trackS + lookahead, targetLateral);
  const desiredHeading = Math.atan2(target.y - car.y, target.x - car.x);
  let headingError = desiredHeading - car.heading;
  while (headingError > Math.PI) headingError -= Math.PI * 2;
  while (headingError < -Math.PI) headingError += Math.PI * 2;

  const brakingLookahead = 60 + car.speed * 0.62;
  const cornerSpeed = tightestCornerSpeedAhead(track, car.trackS, brakingLookahead);
  const skillSpeed = cornerSpeed * driver.skill * pace * driver.aggression;
  const straightSpeed = car.spec.topSpeed * driver.skill * pace;
  const targetSpeed = Math.min(straightSpeed, Math.max(skillSpeed, 92));

  const input = { throttle: false, brake: false, left: false, right: false, handbrake: false, nitro: false };
  if (headingError < -0.045) input.left = true;
  if (headingError > 0.045) input.right = true;
  const forwardSpeed = car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading);
  if (forwardSpeed > targetSpeed + 9) input.brake = true;
  else input.throttle = true;
  if (Math.abs(headingError) > 1.08 && forwardSpeed > 150 && driver.aggression > 0.97) input.handbrake = true;
  if (car.nitro > 55 && Math.abs(headingError) < 0.12 && cornerSpeed > 240) input.nitro = true;
  return input;
}

export function rubberBandPaceFactor(car, race) {
  if (!race || !race.playerCar) return 1;
  const gap = car.progress - race.playerCar.progress;
  if (gap < -320) return 1.045;
  if (gap < -160) return 1.02;
  if (gap > 340) return 0.965;
  if (gap > 170) return 0.985;
  return 1;
}

export function updateSlipstreamFlags(cars, track) {
  for (const car of cars) car.slipstream = false;
  for (const car of cars) {
    for (const other of cars) {
      if (other === car) continue;
      const gap = wrapDeltaS(other.trackS - car.trackS, track.length);
      const lateralGap = Math.abs(other.trackLateral - car.trackLateral);
      if (gap > 8 && gap < SLIPSTREAM_RANGE_PIXELS && lateralGap < 21) {
        car.slipstream = true;
        break;
      }
    }
  }
}

export function createAutopilotDriver() {
  return { skill: 1.0, aggression: 1.0, lineBias: 0, mistakeTimer: 9999, mistakeOffset: 0, mistakeTimeLeft: 0 };
}
