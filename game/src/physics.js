// Driving physics: grip that falls as speed rises, handbrake drift, braking,
// gravel, kerb scrape and nitro. The core bargain of the game lives here:
// enter a hairpin too fast and the car pushes wide; brake in the marked zone
// and the apex pays you back.

import {
  BRAKE_DECELERATION, GRAVEL_DRAG_PER_SECOND, GRASS_DRAG_PER_SECOND,
  KERB_SCRAPE_DRAG_PER_SECOND, NITRO_ACCELERATION_BONUS, NITRO_DRAIN_PER_SECOND,
  NITRO_TOP_SPEED_BONUS, REVERSE_MAX_SPEED,
} from './config.js';
import { clampNumber, gravelZoneAtPoint } from './track.js';

export function createCarState(spec, livery, isPlayer) {
  return {
    spec,
    name: livery.name,
    colour: livery.colour,
    accent: livery.accent,
    silhouette: livery.silhouette,
    isPlayer,
    x: 0, y: 0, heading: 0,
    vx: 0, vy: 0,
    speed: 0,
    steerVisual: 0,
    drifting: false,
    slipAngle: 0,
    onGravel: false,
    onGrass: false,
    scraping: false,
    shake: 0,
    nitro: 30,
    nitroActive: false,
    slipstream: false,
    trackS: 0,
    trackLateral: 0,
    trackIndex: 0,
    progress: 0,
    lapsDone: 0,
    started: false,
    midCheckpointPassed: false,
    finished: false,
    finishTime: 0,
    position: 6,
    brakedInZone: false,
    lastApexAwardedS: -9999,
    lapStartTime: 0,
    bestLap: 0,
    lastLap: 0,
  };
}

export function placeCarAtGridSlot(car, track, slot) {
  const rows = [30, 72, 114];
  const row = Math.floor(slot / 2);
  const side = slot % 2 === 0 ? -15 : 15;
  const s = track.length - rows[row];
  const base = track.samples.reduce((best, sample) =>
    Math.abs(sample.s - s) < Math.abs(best.s - s) ? sample : best, track.samples[0]);
  car.x = base.x - base.ty * side;
  car.y = base.y + base.tx * side;
  car.heading = Math.atan2(base.ty, base.tx);
  car.vx = 0; car.vy = 0; car.speed = 0;
  car.trackS = s;
  car.trackLateral = side;
  car.trackIndex = track.samples.indexOf(base);
  car.progress = -rows[row] - (slot % 2 === 0 ? 0 : 6);
  car.lapsDone = 0;
  car.started = false;
  car.midCheckpointPassed = false;
  car.finished = false;
  car.finishTime = 0;
  car.nitro = 30;
  car.brakedInZone = false;
  car.lapStartTime = 0;
  car.bestLap = 0;
  car.lastLap = 0;
}

export function stepCarPhysics(car, input, track, dt, effects) {
  const spec = car.spec;
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  let forwardSpeed = car.vx * fx + car.vy * fy;
  let lateralSpeed = -car.vx * fy + car.vy * fx;
  const speedAbs = Math.hypot(car.vx, car.vy);
  const speedRatio = clampNumber(speedAbs / spec.topSpeed, 0, 1.25);

  car.nitroActive = input.nitro && car.nitro > 0 && forwardSpeed > 40;
  if (car.nitroActive) car.nitro = Math.max(0, car.nitro - NITRO_DRAIN_PER_SECOND * dt);
  const slipBonus = car.slipstream ? 1.09 : 1;
  const topSpeed = spec.topSpeed * (car.nitroActive ? NITRO_TOP_SPEED_BONUS : 1) * slipBonus;

  if (input.throttle) {
    const boost = car.nitroActive ? NITRO_ACCELERATION_BONUS : 1;
    const fade = clampNumber(1 - forwardSpeed / (topSpeed * 1.06), 0, 1);
    forwardSpeed += spec.acceleration * boost * (0.35 + 0.65 * fade) * dt;
  }
  if (input.brake) {
    if (forwardSpeed > 8) forwardSpeed -= BRAKE_DECELERATION * dt;
    else forwardSpeed = Math.max(-REVERSE_MAX_SPEED, forwardSpeed - spec.acceleration * 0.55 * dt);
  }
  if (!input.throttle && !input.brake) {
    forwardSpeed -= forwardSpeed * 0.55 * dt;
  }
  if (forwardSpeed > topSpeed) forwardSpeed -= (forwardSpeed - topSpeed) * 2.4 * dt;

  const steerInput = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  car.steerVisual += (steerInput - car.steerVisual) * Math.min(1, dt * 14);
  const steerAuthority = spec.steerRate * clampNumber(1.18 - speedRatio * 0.6, 0.42, 1.18);
  const directionSign = forwardSpeed < -4 ? -1 : 1;
  const movingFactor = clampNumber(Math.abs(forwardSpeed) / 55, 0, 1);
  car.heading += steerInput * steerAuthority * movingFactor * directionSign * dt * (input.handbrake ? 1.55 : 1);

  const gripFalloff = 1 - speedRatio * 0.42;
  let gripRate = spec.grip * gripFalloff;
  car.drifting = input.handbrake && speedAbs > 70;
  if (car.drifting) {
    gripRate = 1.35;
    forwardSpeed -= forwardSpeed * 0.85 * dt;
  }
  lateralSpeed *= Math.exp(-gripRate * dt);
  car.slipAngle = Math.atan2(lateralSpeed, Math.max(Math.abs(forwardSpeed), 1));

  const nfx = Math.cos(car.heading);
  const nfy = Math.sin(car.heading);
  car.vx = nfx * forwardSpeed - nfy * lateralSpeed;
  car.vy = nfy * forwardSpeed + nfx * lateralSpeed;

  applySurfaceDrag(car, track, dt, effects);

  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);
  car.shake = car.onGravel && car.speed > 40 ? Math.min(1, car.shake + dt * 6) : Math.max(0, car.shake - dt * 5);
  return car;
}

function applySurfaceDrag(car, track, dt, effects) {
  const absLat = Math.abs(car.trackLateral);
  const half = track.halfWidth;
  car.onGravel = false;
  car.onGrass = false;
  car.scraping = false;
  if (absLat > half + 4) {
    const gravel = gravelZoneAtPoint(track, car.trackS, car.trackLateral);
    if (gravel) {
      car.onGravel = true;
      const drag = Math.exp(-GRAVEL_DRAG_PER_SECOND * dt);
      car.vx *= drag; car.vy *= drag;
      if (effects && car.speed > 50) effects.spawnGravelSpray(car);
    } else {
      car.onGrass = true;
      const drag = Math.exp(-GRASS_DRAG_PER_SECOND * dt);
      car.vx *= drag; car.vy *= drag;
    }
  } else if (absLat > half - 7 && car.speed > 70) {
    car.scraping = true;
    const drag = Math.exp(-KERB_SCRAPE_DRAG_PER_SECOND * dt);
    car.vx *= drag; car.vy *= drag;
    if (effects) effects.spawnScrapeSparks(car);
  }
  if (absLat > half + 96) {
    const sample = track.samples[car.trackIndex] || track.samples[0];
    const push = (absLat - (half + 96)) * 0.55;
    const sign = Math.sign(car.trackLateral) || 1;
    car.x += sample.ty * sign * push;
    car.y -= sample.tx * sign * push;
    car.vx *= 0.82; car.vy *= 0.82;
    if (effects) effects.spawnScrapeSparks(car);
  }
}

export function awardPerfectApex(car, awardNitro) {
  car.nitro = Math.min(100, car.nitro + awardNitro);
  car.brakedInZone = false;
  return true;
}

export function resolveCarCollisions(cars, effects) {
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = 25;
      if (dist > 0.01 && dist < minDist) {
        const push = (minDist - dist) / 2;
        const nx = dx / dist;
        const ny = dy / dist;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rel < 0) {
          a.vx += nx * rel * 0.4; a.vy += ny * rel * 0.4;
          b.vx -= nx * rel * 0.4; b.vy -= ny * rel * 0.4;
          if (effects && rel < -40) effects.spawnScrapeSparks(a);
        }
      }
    }
  }
}
