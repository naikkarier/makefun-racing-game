// Rendering: the track ribbon with kerbs and gravel, large cars told apart by
// silhouette with thick dark outlines, a white ring and YOU tag on the player,
// dark skid marks, dense drift smoke, scrape sparks, speed streaks with an
// edge vignette above 180 KM/H, the HUD bar that stays off the road with a
// position-change arrow, the start gantry, PERFECT APEX and FINAL LAP banners,
// the finish screen and the gold caption bar on staged screenshots. Speed must
// read in a still frame, so fast cars trail streaks and the frame edges stream.

import {
  CAPTION_BAR_HEIGHT, CAR_SPECS, COLOURS, FIELD_HEIGHT, FIELD_WIDTH,
  HUD_BAR_HEIGHT, KMH_PER_PIXEL_SPEED, RACE_LAPS, SKID_MARK_LIFE_SECONDS,
  SMOKE_LIFE_SECONDS, TRACK_SPECS,
} from './config.js';
import { formatRaceTime } from './race.js';
import { makeSeededRandom, seedFromText } from './random.js';
import { pointAtSWithLateral, queryTrackAtPoint, sampleAtS } from './track.js';

const sceneryCache = new Map();

export function createEffects(race, rng) {
  function rearWheelPositions(car) {
    const fx = Math.cos(car.heading);
    const fy = Math.sin(car.heading);
    const rx = -fy;
    const ry = fx;
    return [
      { x: car.x - fx * 15 - rx * 10, y: car.y - fy * 15 - ry * 10 },
      { x: car.x - fx * 15 + rx * 10, y: car.y - fy * 15 + ry * 10 },
    ];
  }
  function emitDrivingEffects(car, input, dt) {
    const slipping = car.drifting || Math.abs(car.slipAngle) > 0.3;
    if (slipping && car.speed > 75) {
      for (const wheel of rearWheelPositions(car)) {
        race.skidMarks.push({ x: wheel.x, y: wheel.y, angle: car.heading, life: SKID_MARK_LIFE_SECONDS });
        if (race.rng.randomChance(0.85)) {
          race.smokePuffs.push({
            x: wheel.x + rng.randomBetween(-3, 3), y: wheel.y + rng.randomBetween(-3, 3),
            radius: 6.5, life: SMOKE_LIFE_SECONDS, maxLife: SMOKE_LIFE_SECONDS,
          });
        }
      }
      if (race.skidMarks.length > 700) race.skidMarks.splice(0, race.skidMarks.length - 700);
    }
    if (car.speed > 185) {
      const fx = Math.cos(car.heading);
      const fy = Math.sin(car.heading);
      for (let i = 0; i < 2; i++) {
        race.streaks.push({
          x: car.x - fx * 26 + rng.randomBetween(-11, 11),
          y: car.y - fy * 26 + rng.randomBetween(-11, 11),
          vx: -fx * car.speed * 1.05, vy: -fy * car.speed * 1.05,
          life: 0.34, maxLife: 0.34,
        });
      }
    }
    if (car.nitroActive) {
      const fx = Math.cos(car.heading);
      const fy = Math.sin(car.heading);
      race.streaks.push({
        x: car.x - fx * 30, y: car.y - fy * 30,
        vx: -fx * 470, vy: -fy * 470, life: 0.34, maxLife: 0.34, nitro: true,
      });
    }
  }
  function spawnScrapeSparks(car) {
    for (let i = 0; i < 3; i++) {
      race.sparks.push({
        x: car.x + rng.randomBetween(-12, 12), y: car.y + rng.randomBetween(-12, 12),
        vx: rng.randomBetween(-90, 90), vy: rng.randomBetween(-90, 90),
        life: 0.3, maxLife: 0.3,
      });
    }
    if (race.sparks.length > 220) race.sparks.splice(0, race.sparks.length - 220);
  }
  function spawnGravelSpray(car) {
    race.smokePuffs.push({
      x: car.x + rng.randomBetween(-10, 10), y: car.y + rng.randomBetween(-10, 10),
      radius: 3, life: 0.5, maxLife: 0.5, gravel: true,
    });
  }
  function updateEffects(dt) {
    for (const mark of race.skidMarks) mark.life -= dt;
    race.skidMarks = race.skidMarks.filter((m) => m.life > 0);
    for (const puff of race.smokePuffs) { puff.life -= dt; puff.radius = Math.min(24, puff.radius + dt * 26); }
    race.smokePuffs = race.smokePuffs.filter((p) => p.life > 0);
    for (const spark of race.sparks) { spark.life -= dt; spark.x += spark.vx * dt; spark.y += spark.vy * dt; }
    race.sparks = race.sparks.filter((s) => s.life > 0);
    for (const streak of race.streaks) { streak.life -= dt; streak.x += streak.vx * dt; streak.y += streak.vy * dt; }
    race.streaks = race.streaks.filter((s) => s.life > 0);
  }
  return { emitDrivingEffects, spawnScrapeSparks, spawnGravelSpray, updateEffects };
}

export function drawScene(ctx, race) {
  ctx.clearRect(0, 0, FIELD_WIDTH, FIELD_HEIGHT);
  drawGrassBackground(ctx, race);
  drawGravelTraps(ctx, race);
  drawKerbsAndAsphalt(ctx, race);
  drawStartFinishLine(ctx, race);
  drawBrakeBoardsAndApexMarkers(ctx, race);
  drawSkidMarks(ctx, race);
  drawSmokePuffsUnderCars(ctx, race);
  drawCarsWithEffects(ctx, race);
  drawScrapeSparksOverCars(ctx, race);
  drawSpeedStreaksAndEdgeLines(ctx, race);
  drawLapCounterAndSpeedReadout(ctx, race);
  if (race.screen === 'countdown' || race.countdownPhase === 'go') drawCountdownLights(ctx, race);
  if (race.perfectApexTimer > 0 && race.screen === 'racing') drawPerfectApexBanner(ctx, race);
  if (race.finalLapBannerTimer > 0 && race.screen === 'racing') drawFinalLapBanner(ctx, race);
  if (race.screen === 'title') drawTitleScreen(ctx, race);
  if (race.screen === 'finished') drawFinishScreen(ctx, race);
  if (race.paused) drawPauseOverlay(ctx, race);
  if (race.captionText) drawGoldCaptionBar(ctx, race.captionText);
}

function sceneryForTrack(track) {
  if (sceneryCache.has(track.id)) return sceneryCache.get(track.id);
  const rng = makeSeededRandom(seedFromText(track.id));
  const trees = [];
  let guard = 0;
  while (trees.length < 34 && guard < 900) {
    guard++;
    const x = rng.randomBetween(30, FIELD_WIDTH - 30);
    const y = rng.randomBetween(HUD_BAR_HEIGHT + 16, FIELD_HEIGHT - 46);
    const query = queryTrackAtPoint(track, x, y, 0);
    if (query.distance > track.halfWidth + 30) trees.push({ x, y, r: rng.randomBetween(7, 13) });
  }
  sceneryCache.set(track.id, trees);
  return trees;
}

function drawGrassBackground(ctx, race) {
  ctx.fillStyle = COLOURS.grassLight;
  ctx.fillRect(0, 0, FIELD_WIDTH, FIELD_HEIGHT);
  ctx.fillStyle = COLOURS.grassDark;
  for (let x = 0; x < FIELD_WIDTH; x += 128) ctx.fillRect(x, 0, 64, FIELD_HEIGHT);
  for (const tree of sceneryForTrack(race.track)) {
    ctx.fillStyle = '#2d5c28';
    ctx.beginPath(); ctx.arc(tree.x, tree.y, tree.r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3a7033';
    ctx.beginPath(); ctx.arc(tree.x - tree.r * 0.25, tree.y - tree.r * 0.25, tree.r * 0.62, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#5a4632';
  ctx.fillRect(520, 628, 240, 26);
  ctx.fillStyle = '#e8e6df';
  for (let i = 0; i < 40; i++) {
    const x = 528 + (i * 53) % 224;
    const y = 634 + (i * 29) % 14;
    ctx.fillRect(x, y, 3, 3);
  }
  ctx.fillStyle = '#20242e';
  ctx.font = 'bold 11px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('EMBERLINE GP', 640, 624);
}

function traceCentrelinePath(ctx, track, lateralOffset) {
  ctx.beginPath();
  track.samples.forEach((sample, i) => {
    const x = sample.x - sample.ty * lateralOffset;
    const y = sample.y + sample.tx * lateralOffset;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.closePath();
}

function drawGravelTraps(ctx, race) {
  const track = race.track;
  ctx.fillStyle = COLOURS.gravel;
  for (const zone of track.gravelZones) {
    const start = zone.startS;
    const end = zone.endS;
    const span = end >= start ? end - start : track.length - start + end;
    ctx.beginPath();
    for (let d = 0; d <= span; d += 14) {
      const p = pointAtSWithLateral(track, start + d, zone.outsideSign * (track.halfWidth + 4));
      if (d === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    for (let d = span; d >= 0; d -= 14) {
      const p = pointAtSWithLateral(track, start + d, zone.outsideSign * (track.halfWidth + 34));
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = COLOURS.gravelDark;
    for (let d = 8; d < span; d += 26) {
      const p = pointAtSWithLateral(track, start + d, zone.outsideSign * (track.halfWidth + 20));
      ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = COLOURS.gravel;
  }
}

function drawKerbsAndAsphalt(ctx, race) {
  const track = race.track;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  traceCentrelinePath(ctx, track, 0);
  ctx.strokeStyle = COLOURS.asphaltEdge;
  ctx.lineWidth = track.width + 10;
  ctx.stroke();
  traceCentrelinePath(ctx, track, 0);
  ctx.strokeStyle = COLOURS.asphalt;
  ctx.lineWidth = track.width;
  ctx.stroke();
  for (const side of [-1, 1]) {
    const offset = side * (track.halfWidth + 3);
    ctx.lineWidth = 7;
    for (let s = 0; s < track.length; s += 24) {
      const a = pointAtSWithLateral(track, s, offset);
      const b = pointAtSWithLateral(track, s + 24, offset);
      ctx.strokeStyle = Math.floor(s / 24) % 2 === 0 ? COLOURS.kerbRed : COLOURS.kerbWhite;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }
  ctx.strokeStyle = 'rgba(242,240,233,0.5)';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([16, 22]);
  traceCentrelinePath(ctx, track, 0);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawStartFinishLine(ctx, race) {
  const track = race.track;
  const base = sampleAtS(track, 0);
  const rows = 3;
  const cols = 8;
  const cellW = track.width / cols;
  const cellH = 6;
  ctx.save();
  ctx.translate(base.x, base.y);
  ctx.rotate(Math.atan2(base.ty, base.tx));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#14161c' : '#f2f0e9';
      ctx.fillRect(-cellH * rows / 2 + r * cellH, -track.halfWidth + c * cellW, cellH, cellW);
    }
  }
  ctx.restore();
  const labelPoint = pointAtSWithLateral(track, 0, -(track.halfWidth + 26));
  ctx.fillStyle = '#20242e';
  ctx.fillRect(labelPoint.x - 52, labelPoint.y - 11, 104, 22);
  ctx.fillStyle = COLOURS.hudText;
  ctx.font = 'bold 13px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('START / FINISH', labelPoint.x, labelPoint.y + 4);
}

function drawBrakeBoardsAndApexMarkers(ctx, race) {
  const track = race.track;
  ctx.textAlign = 'center';
  for (const zone of track.brakeZones) {
    drawBrakeBoard(ctx, track, zone.startS, '100');
    drawBrakeBoard(ctx, track, zone.startS + 80, '50');
  }
  for (const apex of track.apexes) {
    const inside = apex.curvature > 0 ? -(track.halfWidth - 4) : track.halfWidth - 4;
    const p = pointAtSWithLateral(track, apex.s, inside);
    ctx.fillStyle = COLOURS.apexOrange;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 8);
    ctx.lineTo(p.x + 7, p.y + 6);
    ctx.lineTo(p.x - 7, p.y + 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#20242e';
    ctx.font = 'bold 9px Arial, sans-serif';
    ctx.fillText('APEX', p.x, p.y + 18);
  }
}

function drawBrakeBoard(ctx, track, s, text) {
  const sample = sampleAtS(track, s);
  const side = sample.curvature > 0 ? 1 : -1;
  const p = pointAtSWithLateral(track, s, side * (track.halfWidth + 20));
  ctx.fillStyle = '#20242e';
  ctx.fillRect(p.x - 3, p.y + 6, 6, 12);
  ctx.fillStyle = COLOURS.brakeBoard;
  ctx.fillRect(p.x - 17, p.y - 13, 34, 20);
  ctx.strokeStyle = '#c93b32';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(p.x - 17, p.y - 13, 34, 20);
  ctx.fillStyle = '#20242e';
  ctx.font = 'bold 14px Arial, sans-serif';
  ctx.fillText(text, p.x, p.y + 2);
}

function drawSkidMarks(ctx, race) {
  ctx.strokeStyle = COLOURS.skid;
  ctx.lineWidth = 4.8;
  ctx.lineCap = 'round';
  for (const mark of race.skidMarks) {
    const alpha = Math.min(0.95, mark.life / 8);
    ctx.globalAlpha = alpha;
    const dx = Math.cos(mark.angle) * 7.5;
    const dy = Math.sin(mark.angle) * 7.5;
    ctx.beginPath();
    ctx.moveTo(mark.x - dx, mark.y - dy);
    ctx.lineTo(mark.x + dx, mark.y + dy);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

const CAR_VISUAL_SCALE = 1.4;

function drawCarsWithEffects(ctx, race) {
  for (const car of race.cars) {
    ctx.save();
    const shakeX = car.shake > 0 ? (race.rng.nextRandom() - 0.5) * 4 * car.shake : 0;
    const shakeY = car.shake > 0 ? (race.rng.nextRandom() - 0.5) * 4 * car.shake : 0;
    ctx.translate(car.x + shakeX, car.y + shakeY);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(3, 4, 27, 14, car.heading, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(car.heading);
    ctx.scale(CAR_VISUAL_SCALE, CAR_VISUAL_SCALE);
    drawCarSilhouette(ctx, car);
    ctx.restore();
  }
  if (race.playerCar) drawPlayerRingAndTag(ctx, race.playerCar);
  for (const car of race.cars) {
    if (car.slipstream && race.screen === 'racing' && slipstreamTagWorthShowing(race, car)) {
      drawSlipstreamTagClearOfBoards(ctx, race, car);
    }
  }
}

function drawPlayerRingAndTag(ctx, car) {
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(car.x, car.y, 31, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(20,24,31,0.55)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(car.x, car.y, 34.5, 0, Math.PI * 2);
  ctx.stroke();
  const tagX = car.x;
  const tagY = car.y - 52;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(tagX, tagY + 12);
  ctx.lineTo(tagX - 7, tagY + 2);
  ctx.lineTo(tagX + 7, tagY + 2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#14181f';
  ctx.fillRect(tagX - 24, tagY - 17, 48, 20);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.8;
  ctx.strokeRect(tagX - 24, tagY - 17, 48, 20);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 14px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('YOU', tagX, tagY - 2);
}

function brakeBoardScreenPositions(track) {
  const positions = [];
  for (const zone of track.brakeZones) {
    for (const s of [zone.startS, zone.startS + 80]) {
      const sample = sampleAtS(track, s);
      const side = sample.curvature > 0 ? 1 : -1;
      positions.push(pointAtSWithLateral(track, s, side * (track.halfWidth + 20)));
    }
  }
  return positions;
}

function chooseClearTagCentre(race, car) {
  const candidates = [
    { x: car.x, y: car.y - 66 },
    { x: car.x, y: car.y + 66 },
    { x: car.x - 96, y: car.y - 30 },
    { x: car.x + 96, y: car.y - 30 },
    { x: car.x - 96, y: car.y + 34 },
    { x: car.x + 96, y: car.y + 34 },
  ];
  const boards = brakeBoardScreenPositions(race.track);
  let best = candidates[0];
  let bestScore = -1;
  for (const candidate of candidates) {
    if (candidate.x < 64 || candidate.x > FIELD_WIDTH - 64) continue;
    if (candidate.y < HUD_BAR_HEIGHT + 16 || candidate.y > FIELD_HEIGHT - CAPTION_BAR_HEIGHT - 18) continue;
    let nearest = Infinity;
    for (const board of boards) nearest = Math.min(nearest, Math.hypot(candidate.x - board.x, candidate.y - board.y));
    for (const other of race.cars) {
      if (other === car) continue;
      nearest = Math.min(nearest, Math.hypot(candidate.x - other.x, candidate.y - other.y) - 24);
    }
    if (nearest > bestScore) { bestScore = nearest; best = candidate; }
  }
  return best;
}

function drawSlipstreamTagClearOfBoards(ctx, race, car) {
  const centre = chooseClearTagCentre(race, car);
  ctx.strokeStyle = 'rgba(126,226,255,0.75)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(car.x, car.y);
  ctx.lineTo(centre.x, centre.y);
  ctx.stroke();
  ctx.fillStyle = 'rgba(16,20,28,0.92)';
  ctx.fillRect(centre.x - 54, centre.y - 11, 108, 22);
  ctx.strokeStyle = '#7ee2ff';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(centre.x - 54, centre.y - 11, 108, 22);
  ctx.fillStyle = '#7ee2ff';
  ctx.font = 'bold 12px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SLIPSTREAM', centre.x, centre.y + 4);
}

function slipstreamTagWorthShowing(race, car) {
  if (car.isPlayer) return true;
  const player = race.playerCar;
  if (!player) return false;
  let gap = player.trackS - car.trackS;
  const length = race.track.length;
  gap = ((gap % length) + length) % length;
  return gap > 8 && gap < 70;
}

function drawCarSilhouette(ctx, car) {
  ctx.fillStyle = '#0c0e12';
  const wheel = (x, y, steer) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(steer || 0);
    ctx.fillRect(-5, -3, 10, 6); ctx.restore();
  };
  wheel(10.5, -8.5, car.steerVisual * 0.45);
  wheel(10.5, 8.5, car.steerVisual * 0.45);
  wheel(-10.5, -8.5, 0);
  wheel(-10.5, 8.5, 0);
  if (car.silhouette === 'wedge') drawSparrowRoundedHatch(ctx, car);
  else if (car.silhouette === 'boxy') drawBadgerWideWithRoofBox(ctx, car);
  else drawFalconLongNoseWithWing(ctx, car);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 9px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(car.position || ''), -10, 3.4);
}

function strokeThickDarkOutline(ctx) {
  ctx.strokeStyle = '#0c0e12';
  ctx.lineWidth = 2.6;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function drawCabinGlass(ctx, x, rx, ry) {
  ctx.fillStyle = '#1d2733';
  ctx.beginPath(); ctx.ellipse(x, 0, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#bfe6ff';
  ctx.beginPath(); ctx.ellipse(x + 2.4, 0, rx * 0.48, ry * 0.55, 0, 0, Math.PI * 2); ctx.fill();
}

function drawSparrowRoundedHatch(ctx, car) {
  ctx.fillStyle = car.colour;
  ctx.beginPath();
  ctx.moveTo(19, 0);
  ctx.quadraticCurveTo(18, -6.5, 11, -8);
  ctx.quadraticCurveTo(2, -9.5, -7, -9);
  ctx.quadraticCurveTo(-15, -8.5, -16.5, -4);
  ctx.lineTo(-16.5, 4);
  ctx.quadraticCurveTo(-15, 8.5, -7, 9);
  ctx.quadraticCurveTo(2, 9.5, 11, 8);
  ctx.quadraticCurveTo(18, 6.5, 19, 0);
  ctx.closePath();
  ctx.fill();
  strokeThickDarkOutline(ctx);
  ctx.fillStyle = car.accent;
  ctx.fillRect(-14, -2.4, 26, 4.8);
  drawCabinGlass(ctx, -3, 7.5, 4.6);
  ctx.fillStyle = car.accent;
  ctx.fillRect(-16.5, -6, 3, 12);
}

function drawBadgerWideWithRoofBox(ctx, car) {
  ctx.fillStyle = car.colour;
  ctx.beginPath();
  ctx.moveTo(15, -7);
  ctx.lineTo(15, 7);
  ctx.lineTo(11, 10);
  ctx.lineTo(-15, 10);
  ctx.lineTo(-17.5, 6);
  ctx.lineTo(-17.5, -6);
  ctx.lineTo(-15, -10);
  ctx.lineTo(11, -10);
  ctx.closePath();
  ctx.fill();
  strokeThickDarkOutline(ctx);
  ctx.fillStyle = car.accent;
  ctx.fillRect(-13, -2.6, 24, 5.2);
  drawCabinGlass(ctx, 3, 6, 5.2);
  ctx.fillStyle = '#f2f0e9';
  ctx.fillRect(-12, -4.6, 11, 9.2);
  ctx.strokeStyle = '#0c0e12';
  ctx.lineWidth = 1.8;
  ctx.strokeRect(-12, -4.6, 11, 9.2);
}

function drawFalconLongNoseWithWing(ctx, car) {
  ctx.fillStyle = car.colour;
  ctx.beginPath();
  ctx.moveTo(24, 0);
  ctx.lineTo(14, -4);
  ctx.lineTo(4, -6.5);
  ctx.lineTo(-10, -7.5);
  ctx.lineTo(-14, -10.5);
  ctx.lineTo(-18, -10.5);
  ctx.lineTo(-18, 10.5);
  ctx.lineTo(-14, 10.5);
  ctx.lineTo(-10, 7.5);
  ctx.lineTo(4, 6.5);
  ctx.lineTo(14, 4);
  ctx.closePath();
  ctx.fill();
  strokeThickDarkOutline(ctx);
  ctx.fillStyle = car.accent;
  ctx.fillRect(-11, -2, 30, 4);
  drawCabinGlass(ctx, -4, 6.5, 4);
  ctx.fillStyle = car.accent;
  ctx.fillRect(-20.5, -12.5, 4.5, 25);
  ctx.strokeStyle = '#0c0e12';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(-20.5, -12.5, 4.5, 25);
}

function drawSmokePuffsUnderCars(ctx, race) {
  for (const puff of race.smokePuffs) {
    const fade = puff.life / puff.maxLife;
    const outerAlpha = 0.34 * fade;
    const innerAlpha = 0.62 * fade;
    ctx.fillStyle = puff.gravel ? 'rgba(201,177,138,' + outerAlpha + ')' : 'rgba(226,226,232,' + outerAlpha + ')';
    ctx.beginPath(); ctx.arc(puff.x, puff.y, puff.radius, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = puff.gravel ? 'rgba(190,164,124,' + innerAlpha + ')' : 'rgba(238,238,242,' + innerAlpha + ')';
    ctx.beginPath(); ctx.arc(puff.x, puff.y, puff.radius * 0.58, 0, Math.PI * 2); ctx.fill();
  }
}

function drawScrapeSparksOverCars(ctx, race) {
  ctx.strokeStyle = COLOURS.spark;
  ctx.lineWidth = 2;
  for (const spark of race.sparks) {
    ctx.beginPath();
    ctx.moveTo(spark.x, spark.y);
    ctx.lineTo(spark.x - spark.vx * 0.05, spark.y - spark.vy * 0.05);
    ctx.stroke();
  }
}

function drawSpeedStreaksAndEdgeLines(ctx, race) {
  for (const streak of race.streaks) {
    const alpha = 0.72 * (streak.life / streak.maxLife);
    ctx.strokeStyle = streak.nitro ? 'rgba(126,226,255,' + alpha + ')' : 'rgba(255,255,255,' + alpha + ')';
    ctx.lineWidth = streak.nitro ? 3.4 : 2.8;
    const lengthFactor = streak.nitro ? 0.05 : 0.07;
    ctx.beginPath();
    ctx.moveTo(streak.x, streak.y);
    ctx.lineTo(streak.x - streak.vx * lengthFactor, streak.y - streak.vy * lengthFactor);
    ctx.stroke();
  }
  drawSpeedVignetteLines(ctx, race);
}

function drawSpeedVignetteLines(ctx, race) {
  const player = race.playerCar;
  if (!player || race.screen !== 'racing') return;
  const kmh = player.speed * KMH_PER_PIXEL_SPEED;
  if (kmh <= 180) return;
  const strength = Math.min(1, (kmh - 180) / 90);
  const vignette = ctx.createRadialGradient(
    FIELD_WIDTH / 2, FIELD_HEIGHT / 2, FIELD_HEIGHT * 0.42,
    FIELD_WIDTH / 2, FIELD_HEIGHT / 2, FIELD_HEIGHT * 0.95);
  vignette.addColorStop(0, 'rgba(8,10,14,0)');
  vignette.addColorStop(1, 'rgba(8,10,14,' + (0.28 * strength) + ')');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, HUD_BAR_HEIGHT, FIELD_WIDTH, FIELD_HEIGHT - HUD_BAR_HEIGHT);
  ctx.strokeStyle = 'rgba(255,255,255,' + (0.3 + 0.3 * strength) + ')';
  ctx.lineWidth = 2.4;
  const phase = (race.elapsedTotal * 520) % 110;
  for (let y = HUD_BAR_HEIGHT + 8; y < FIELD_HEIGHT - 60; y += 110) {
    ctx.beginPath(); ctx.moveTo(6, y + phase); ctx.lineTo(48, y + phase + 16); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(FIELD_WIDTH - 6, y + phase); ctx.lineTo(FIELD_WIDTH - 48, y + phase + 16); ctx.stroke();
  }
  for (let x = 60; x < FIELD_WIDTH - 60; x += 150) {
    ctx.beginPath(); ctx.moveTo(x + phase * 0.5, HUD_BAR_HEIGHT + 6); ctx.lineTo(x + phase * 0.5 + 18, HUD_BAR_HEIGHT + 30); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + phase * 0.5, FIELD_HEIGHT - CAPTION_BAR_HEIGHT - 6); ctx.lineTo(x + phase * 0.5 + 18, FIELD_HEIGHT - CAPTION_BAR_HEIGHT - 30); ctx.stroke();
  }
}

export function drawLapCounterAndSpeedReadout(ctx, race) {
  ctx.fillStyle = COLOURS.hudPanel;
  ctx.fillRect(0, 0, FIELD_WIDTH, HUD_BAR_HEIGHT);
  ctx.strokeStyle = COLOURS.hudPanelEdge;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, HUD_BAR_HEIGHT); ctx.lineTo(FIELD_WIDTH, HUD_BAR_HEIGHT); ctx.stroke();
  const player = race.playerCar;
  const lap = player ? Math.min(player.lapsDone + 1, RACE_LAPS) : 1;
  const kmh = player ? Math.round(player.speed * KMH_PER_PIXEL_SPEED) : 0;
  ctx.textAlign = 'left';
  ctx.fillStyle = COLOURS.hudDim;
  ctx.font = 'bold 13px Arial, sans-serif';
  ctx.fillText('LAP', 22, 22);
  ctx.fillStyle = COLOURS.hudText;
  ctx.font = 'bold 38px Arial, sans-serif';
  ctx.fillText(lap + '/' + RACE_LAPS, 20, 58);
  ctx.fillStyle = COLOURS.hudDim;
  ctx.font = 'bold 13px Arial, sans-serif';
  ctx.fillText('POS', 150, 22);
  ctx.fillStyle = COLOURS.gold;
  ctx.font = 'bold 38px Arial, sans-serif';
  ctx.fillText((player ? player.position : 6) + '/6', 148, 58);
  if (race.positionChangeTimer > 0) drawPositionChangeArrow(ctx, race);
  ctx.fillStyle = COLOURS.hudText;
  ctx.font = 'bold 19px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(race.track.name, 395, 28);
  ctx.font = 'bold 24px monospace';
  ctx.fillText(formatRaceTime(race.raceTime), 395, 56);
  ctx.fillStyle = COLOURS.hudDim;
  ctx.font = 'bold 12px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('BEST ' + formatRaceTime(player ? player.bestLap : 0), 565, 28);
  ctx.fillText(race.muted ? 'MUTED (M)' : 'SOUND ON (M)', 565, 50);
  ctx.textAlign = 'right';
  ctx.fillStyle = COLOURS.hudDim;
  ctx.font = 'bold 12px Arial, sans-serif';
  ctx.fillText('SPEED', 900, 24);
  ctx.fillStyle = COLOURS.hudText;
  ctx.font = 'bold 42px monospace';
  ctx.fillText(String(kmh), 1010, 52);
  ctx.font = 'bold 13px Arial, sans-serif';
  ctx.fillStyle = COLOURS.hudDim;
  ctx.fillText('KM/H', 1010, 66);
  ctx.textAlign = 'left';
  ctx.fillStyle = COLOURS.hudDim;
  ctx.font = 'bold 12px Arial, sans-serif';
  ctx.fillText('NITRO (SHIFT)', 1040, 20);
  ctx.strokeStyle = COLOURS.hudPanelEdge;
  ctx.strokeRect(1040, 28, 200, 18);
  ctx.fillStyle = player && player.nitroActive ? '#7ee2ff' : COLOURS.gold;
  ctx.fillRect(1042, 30, 196 * ((player ? player.nitro : 0) / 100), 14);
  ctx.fillStyle = COLOURS.hudDim;
  ctx.font = 'bold 9px Arial, sans-serif';
  ctx.fillText('WASD DRIVE  SPACE DRIFT  P PAUSE  R RESTART', 1040, 62);
}

function drawPositionChangeArrow(ctx, race) {
  const alpha = Math.min(1, race.positionChangeTimer / 0.6);
  ctx.globalAlpha = alpha;
  const gained = race.positionChangeDirection > 0;
  ctx.fillStyle = gained ? '#43d17c' : '#e8452e';
  ctx.beginPath();
  if (gained) {
    ctx.moveTo(246, 26);
    ctx.lineTo(234, 46);
    ctx.lineTo(258, 46);
  } else {
    ctx.moveTo(246, 48);
    ctx.lineTo(234, 28);
    ctx.lineTo(258, 28);
  }
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;
}

function drawCountdownLights(ctx, race) {
  const phase = race.countdownPhase;
  const reds = phase === 'three' ? 1 : phase === 'two' ? 2 : phase === 'one' ? 3 : 0;
  const isGo = phase === 'go';
  const cx = FIELD_WIDTH / 2;
  const gantryTop = HUD_BAR_HEIGHT + 12;
  ctx.fillStyle = '#20242e';
  ctx.fillRect(cx - 216, gantryTop, 12, 108);
  ctx.fillRect(cx + 204, gantryTop, 12, 108);
  ctx.fillStyle = 'rgba(16,19,26,0.94)';
  ctx.fillRect(cx - 216, gantryTop, 432, 96);
  ctx.strokeStyle = COLOURS.gold;
  ctx.lineWidth = 3;
  ctx.strokeRect(cx - 216, gantryTop, 432, 96);
  for (let i = 0; i < 3; i++) {
    const lightX = cx - 128 + i * 128;
    const lightY = gantryTop + 48;
    ctx.fillStyle = isGo ? '#43d17c' : i < reds ? '#e8452e' : '#3a3f47';
    ctx.beginPath(); ctx.arc(lightX, lightY, 34, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#f2f0e9';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.arc(lightX - 11, lightY - 12, 9, 0, Math.PI * 2); ctx.fill();
  }
  ctx.textAlign = 'center';
  if (isGo) {
    ctx.fillStyle = 'rgba(16,19,26,0.9)';
    ctx.fillRect(cx - 120, gantryTop + 112, 240, 72);
    ctx.strokeStyle = '#43d17c';
    ctx.lineWidth = 3;
    ctx.strokeRect(cx - 120, gantryTop + 112, 240, 72);
    ctx.fillStyle = '#43d17c';
    ctx.font = 'bold 58px Arial, sans-serif';
    ctx.fillText('GO!', cx, gantryTop + 166);
  } else {
    const label = phase === 'three' ? '3' : phase === 'two' ? '2' : '1';
    ctx.fillStyle = COLOURS.hudText;
    ctx.font = 'bold 54px Arial, sans-serif';
    ctx.fillText(label, cx, gantryTop + 162);
    ctx.font = 'bold 16px Arial, sans-serif';
    ctx.fillText('ON THE GRID. WAIT FOR GREEN.', cx, gantryTop + 190);
  }
}

function drawPerfectApexBanner(ctx, race) {
  const alpha = Math.min(1, race.perfectApexTimer);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(16,19,26,0.9)';
  ctx.fillRect(FIELD_WIDTH / 2 - 255, 112, 510, 60);
  ctx.strokeStyle = COLOURS.gold;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(FIELD_WIDTH / 2 - 255, 112, 510, 60);
  ctx.fillStyle = COLOURS.gold;
  ctx.font = 'bold 36px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(race.perfectApexText, FIELD_WIDTH / 2, 154);
  ctx.globalAlpha = 1;
}

function drawFinalLapBanner(ctx, race) {
  const alpha = Math.min(1, race.finalLapBannerTimer / 0.5);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(16,19,26,0.92)';
  ctx.fillRect(FIELD_WIDTH / 2 - 210, 186, 420, 64);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.strokeRect(FIELD_WIDTH / 2 - 210, 186, 420, 64);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('FINAL LAP', FIELD_WIDTH / 2, 230);
  ctx.globalAlpha = 1;
}

function drawTitleScreen(ctx, race) {
  ctx.fillStyle = 'rgba(12,14,20,0.45)';
  ctx.fillRect(0, HUD_BAR_HEIGHT, FIELD_WIDTH, FIELD_HEIGHT - HUD_BAR_HEIGHT);
  ctx.textAlign = 'center';
  ctx.fillStyle = COLOURS.gold;
  ctx.font = 'bold 58px Arial, sans-serif';
  ctx.fillText('EMBERLINE GP', FIELD_WIDTH / 2, 150);
  ctx.fillStyle = COLOURS.hudText;
  ctx.font = 'bold 17px Arial, sans-serif';
  ctx.fillText('Brake early. Clip the apex. Fill the nitro. Three laps, six cars.', FIELD_WIDTH / 2, 178);
  const panelX = 390;
  const panelY = 300;
  const panelW = 500;
  const panelH = 238;
  ctx.fillStyle = 'rgba(16,19,26,0.94)';
  ctx.fillRect(panelX, panelY, panelW, panelH);
  ctx.strokeStyle = COLOURS.gold;
  ctx.lineWidth = 2;
  ctx.strokeRect(panelX, panelY, panelW, panelH);
  const car = CAR_SPECS[race.selectedCarIndex];
  const track = TRACK_SPECS[race.selectedTrackIndex];
  ctx.textAlign = 'left';
  ctx.fillStyle = COLOURS.hudDim;
  ctx.font = 'bold 13px Arial, sans-serif';
  ctx.fillText('CAR  (LEFT / RIGHT)', panelX + 24, panelY + 34);
  ctx.fillStyle = COLOURS.hudText;
  ctx.font = 'bold 26px Arial, sans-serif';
  ctx.fillText('<  ' + car.name + '  >', panelX + 24, panelY + 66);
  ctx.font = '14px Arial, sans-serif';
  ctx.fillText(car.blurb, panelX + 24, panelY + 90);
  ctx.fillText('Top speed ' + Math.round(car.topSpeed * KMH_PER_PIXEL_SPEED) + ' KM/H   Grip ' + car.grip.toFixed(1), panelX + 24, panelY + 112);
  ctx.save();
  ctx.translate(panelX + 400, panelY + 62);
  ctx.scale(1.7, 1.7);
  drawCarSilhouette(ctx, { colour: car.colour, accent: car.accent, silhouette: car.silhouette, steerVisual: 0, position: 1 });
  ctx.restore();
  ctx.fillStyle = COLOURS.hudDim;
  ctx.font = 'bold 13px Arial, sans-serif';
  ctx.fillText('TRACK  (UP / DOWN)', panelX + 24, panelY + 146);
  ctx.fillStyle = COLOURS.hudText;
  ctx.font = 'bold 26px Arial, sans-serif';
  ctx.fillText('<  ' + track.name + '  >', panelX + 24, panelY + 178);
  ctx.font = '14px Arial, sans-serif';
  ctx.fillText(track.blurb, panelX + 24, panelY + 202);
  ctx.fillStyle = COLOURS.gold;
  ctx.font = 'bold 19px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PRESS ENTER OR CLICK START', FIELD_WIDTH / 2, panelY + panelH - 14);
  ctx.fillStyle = COLOURS.hudText;
  ctx.font = 'bold 14px Arial, sans-serif';
  ctx.fillText('WASD / Arrows drive   Space drift   Shift nitro   P pause   M mute   R restart', FIELD_WIDTH / 2, FIELD_HEIGHT - 58);
  ctx.fillText('Brake in the 100 and 50 board zones, clip the orange apex, earn PERFECT APEX nitro.', FIELD_WIDTH / 2, FIELD_HEIGHT - 34);
}

function drawFinishScreen(ctx, race) {
  ctx.fillStyle = 'rgba(12,14,20,0.55)';
  ctx.fillRect(0, HUD_BAR_HEIGHT, FIELD_WIDTH, FIELD_HEIGHT - HUD_BAR_HEIGHT);
  const cx = FIELD_WIDTH / 2;
  ctx.fillStyle = 'rgba(16,19,26,0.96)';
  ctx.fillRect(cx - 280, 190, 560, 320);
  ctx.strokeStyle = COLOURS.gold;
  ctx.lineWidth = 3;
  ctx.strokeRect(cx - 280, 190, 560, 320);
  ctx.textAlign = 'center';
  ctx.fillStyle = COLOURS.gold;
  ctx.font = 'bold 54px Arial, sans-serif';
  ctx.fillText('FINISH', cx, 258);
  ctx.fillStyle = COLOURS.hudText;
  ctx.font = 'bold 40px Arial, sans-serif';
  ctx.fillText('P' + race.finishPosition + ' OF 6', cx, 310);
  ctx.font = 'bold 22px monospace';
  ctx.fillText('TOTAL TIME  ' + formatRaceTime(race.raceTime), cx, 356);
  ctx.fillText('BEST LAP  ' + formatRaceTime(race.playerCar ? race.playerCar.bestLap : 0), cx, 392);
  ctx.font = 'bold 17px Arial, sans-serif';
  ctx.fillStyle = COLOURS.hudDim;
  ctx.fillText(race.track.name + '  -  ' + CAR_SPECS[race.selectedCarIndex].name, cx, 430);
  ctx.fillStyle = COLOURS.gold;
  ctx.font = 'bold 20px Arial, sans-serif';
  ctx.fillText('Press R or ENTER to race again', cx, 478);
}

function drawPauseOverlay(ctx, race) {
  ctx.fillStyle = 'rgba(12,14,20,0.55)';
  ctx.fillRect(0, HUD_BAR_HEIGHT, FIELD_WIDTH, FIELD_HEIGHT - HUD_BAR_HEIGHT);
  ctx.fillStyle = COLOURS.hudText;
  ctx.font = 'bold 48px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PAUSED', FIELD_WIDTH / 2, 360);
  ctx.font = 'bold 17px Arial, sans-serif';
  ctx.fillText('Press P to resume. R restarts the race.', FIELD_WIDTH / 2, 394);
}

export function drawGoldCaptionBar(ctx, text) {
  ctx.fillStyle = COLOURS.gold;
  ctx.fillRect(0, FIELD_HEIGHT - CAPTION_BAR_HEIGHT, FIELD_WIDTH, CAPTION_BAR_HEIGHT);
  ctx.fillStyle = COLOURS.goldDark;
  ctx.fillRect(0, FIELD_HEIGHT - CAPTION_BAR_HEIGHT, FIELD_WIDTH, 3);
  ctx.fillStyle = '#1c1503';
  ctx.font = 'bold 19px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(text, FIELD_WIDTH / 2, FIELD_HEIGHT - 13);
}
