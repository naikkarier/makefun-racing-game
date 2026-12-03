// Rendering: the track ribbon with kerbs and gravel, cars told apart by
// silhouette, skid marks, drift smoke, scrape sparks, speed streaks, the HUD
// bar that stays off the road, the start lights, the finish screen and the
// gold caption bar on staged screenshots. Speed must read in a still frame,
// so fast cars trail streaks and the screen edges stream at high speed.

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
      { x: car.x - fx * 11 - rx * 7, y: car.y - fy * 11 - ry * 7 },
      { x: car.x - fx * 11 + rx * 7, y: car.y - fy * 11 + ry * 7 },
    ];
  }
  function emitDrivingEffects(car, input, dt) {
    const slipping = car.drifting || Math.abs(car.slipAngle) > 0.32;
    if (slipping && car.speed > 80) {
      for (const wheel of rearWheelPositions(car)) {
        race.skidMarks.push({ x: wheel.x, y: wheel.y, angle: car.heading, life: SKID_MARK_LIFE_SECONDS });
        if (race.rng.randomChance(0.5)) {
          race.smokePuffs.push({ x: wheel.x, y: wheel.y, radius: 4, life: SMOKE_LIFE_SECONDS, maxLife: SMOKE_LIFE_SECONDS });
        }
      }
      if (race.skidMarks.length > 700) race.skidMarks.splice(0, race.skidMarks.length - 700);
    }
    if (car.speed > 205) {
      const fx = Math.cos(car.heading);
      const fy = Math.sin(car.heading);
      race.streaks.push({
        x: car.x - fx * 20 + rng.randomBetween(-8, 8),
        y: car.y - fy * 20 + rng.randomBetween(-8, 8),
        vx: -fx * car.speed * 0.9, vy: -fy * car.speed * 0.9,
        life: 0.28, maxLife: 0.28,
      });
    }
    if (car.nitroActive) {
      const fx = Math.cos(car.heading);
      const fy = Math.sin(car.heading);
      race.streaks.push({
        x: car.x - fx * 22, y: car.y - fy * 22,
        vx: -fx * 420, vy: -fy * 420, life: 0.3, maxLife: 0.3, nitro: true,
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
    for (const puff of race.smokePuffs) { puff.life -= dt; puff.radius += dt * 22; }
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
  drawCarsWithEffects(ctx, race);
  drawSmokeAndSparks(ctx, race);
  drawSpeedStreaksAndEdgeLines(ctx, race);
  drawLapCounterAndSpeedReadout(ctx, race);
  if (race.screen === 'countdown' || race.countdownPhase === 'go') drawCountdownLights(ctx, race);
  if (race.perfectApexTimer > 0 && race.screen === 'racing') drawPerfectApexBanner(ctx, race);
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
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  for (const mark of race.skidMarks) {
    const alpha = Math.min(0.85, mark.life / 10);
    ctx.globalAlpha = alpha;
    const dx = Math.cos(mark.angle) * 5;
    const dy = Math.sin(mark.angle) * 5;
    ctx.beginPath();
    ctx.moveTo(mark.x - dx, mark.y - dy);
    ctx.lineTo(mark.x + dx, mark.y + dy);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawCarsWithEffects(ctx, race) {
  for (const car of race.cars) {
    ctx.save();
    const shakeX = car.shake > 0 ? (race.rng.nextRandom() - 0.5) * 4 * car.shake : 0;
    const shakeY = car.shake > 0 ? (race.rng.nextRandom() - 0.5) * 4 * car.shake : 0;
    ctx.translate(car.x + shakeX, car.y + shakeY);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(2, 3, 19, 10, car.heading, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(car.heading);
    drawCarSilhouette(ctx, car);
    ctx.restore();
    if (car.isPlayer) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(car.x, car.y - 24);
      ctx.lineTo(car.x - 7, car.y - 34);
      ctx.lineTo(car.x + 7, car.y - 34);
      ctx.closePath();
      ctx.fill();
      ctx.font = 'bold 11px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('YOU', car.x, car.y - 38);
    }
    if (car.slipstream && race.screen === 'racing' && slipstreamTagWorthShowing(race, car)) {
      ctx.fillStyle = 'rgba(20,24,31,0.85)';
      ctx.fillRect(car.x - 42, car.y - 58, 84, 16);
      ctx.fillStyle = '#7ee2ff';
      ctx.font = 'bold 9px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SLIPSTREAM', car.x, car.y - 46);
    }
  }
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
  ctx.fillStyle = '#14161c';
  const wheel = (x, y, steer) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(steer || 0);
    ctx.fillRect(-4.5, -2.6, 9, 5.2); ctx.restore();
  };
  wheel(10, -8.5, car.steerVisual * 0.45);
  wheel(10, 8.5, car.steerVisual * 0.45);
  wheel(-10, -8.5, 0);
  wheel(-10, 8.5, 0);
  ctx.fillStyle = car.colour;
  ctx.strokeStyle = 'rgba(10,10,14,0.65)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  if (car.silhouette === 'wedge') {
    ctx.moveTo(19, 0); ctx.lineTo(9, -7.5); ctx.lineTo(-13, -8.5); ctx.lineTo(-17, -4);
    ctx.lineTo(-17, 4); ctx.lineTo(-13, 8.5); ctx.lineTo(9, 7.5); ctx.closePath();
  } else if (car.silhouette === 'boxy') {
    ctx.moveTo(15, -6); ctx.lineTo(15, 6); ctx.lineTo(10, 9); ctx.lineTo(-15, 9);
    ctx.lineTo(-17, 5); ctx.lineTo(-17, -5); ctx.lineTo(-15, -9); ctx.lineTo(10, -9); ctx.closePath();
  } else {
    ctx.moveTo(22, 0); ctx.lineTo(12, -4.5); ctx.lineTo(2, -7); ctx.lineTo(-11, -7.5);
    ctx.lineTo(-14, -10); ctx.lineTo(-18, -10); ctx.lineTo(-18, 10); ctx.lineTo(-14, 10);
    ctx.lineTo(-11, 7.5); ctx.lineTo(2, 7); ctx.lineTo(12, 4.5); ctx.closePath();
  }
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = car.accent;
  ctx.fillRect(-13, -2.2, 24, 4.4);
  ctx.fillStyle = '#1d2733';
  ctx.beginPath(); ctx.ellipse(-2, 0, 6.5, 4.2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#bfe6ff';
  ctx.beginPath(); ctx.ellipse(0.5, 0, 3.2, 2.4, 0, 0, Math.PI * 2); ctx.fill();
  if (car.silhouette === 'longnose') {
    ctx.fillStyle = car.accent;
    ctx.fillRect(-19, -11, 4, 22);
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 8px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(car.position || ''), -9, 3);
}

function drawSmokeAndSparks(ctx, race) {
  for (const puff of race.smokePuffs) {
    const alpha = 0.5 * (puff.life / puff.maxLife);
    ctx.fillStyle = puff.gravel ? 'rgba(201,177,138,' + alpha + ')' : 'rgba(220,220,225,' + alpha + ')';
    ctx.beginPath(); ctx.arc(puff.x, puff.y, puff.radius, 0, Math.PI * 2); ctx.fill();
  }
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
  ctx.lineWidth = 2.2;
  for (const streak of race.streaks) {
    const alpha = 0.55 * (streak.life / streak.maxLife);
    ctx.strokeStyle = streak.nitro ? 'rgba(126,226,255,' + alpha + ')' : 'rgba(255,255,255,' + alpha + ')';
    ctx.beginPath();
    ctx.moveTo(streak.x, streak.y);
    ctx.lineTo(streak.x - streak.vx * 0.045, streak.y - streak.vy * 0.045);
    ctx.stroke();
  }
  const player = race.playerCar;
  if (player && race.screen === 'racing' && player.speed > 250) {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    const phase = (race.elapsedTotal * 420) % 90;
    for (let y = HUD_BAR_HEIGHT + 10; y < FIELD_HEIGHT - 50; y += 90) {
      ctx.beginPath(); ctx.moveTo(4, y + phase); ctx.lineTo(34, y + phase + 12); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(FIELD_WIDTH - 4, y + phase); ctx.lineTo(FIELD_WIDTH - 34, y + phase + 12); ctx.stroke();
    }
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

function drawCountdownLights(ctx, race) {
  const phase = race.countdownPhase;
  const reds = phase === 'three' ? 1 : phase === 'two' ? 2 : phase === 'one' ? 3 : 0;
  const isGo = phase === 'go';
  const cx = FIELD_WIDTH / 2;
  ctx.fillStyle = 'rgba(16,19,26,0.88)';
  ctx.fillRect(cx - 150, HUD_BAR_HEIGHT + 14, 300, 74);
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = isGo ? '#43d17c' : i < reds ? '#e8452e' : '#3a3f47';
    ctx.beginPath(); ctx.arc(cx - 70 + i * 70, HUD_BAR_HEIGHT + 48, 24, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#f2f0e9';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.fillStyle = isGo ? '#43d17c' : COLOURS.hudText;
  ctx.font = 'bold 44px Arial, sans-serif';
  ctx.textAlign = 'center';
  const label = phase === 'three' ? '3' : phase === 'two' ? '2' : phase === 'one' ? '1' : 'GO!';
  ctx.fillText(label, cx, HUD_BAR_HEIGHT + 138);
  ctx.font = 'bold 15px Arial, sans-serif';
  ctx.fillStyle = COLOURS.hudText;
  ctx.fillText(isGo ? 'GO! GO! GO!' : 'ON THE GRID. WAIT FOR GREEN.', cx, HUD_BAR_HEIGHT + 162);
}

function drawPerfectApexBanner(ctx, race) {
  const alpha = Math.min(1, race.perfectApexTimer);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(16,19,26,0.85)';
  ctx.fillRect(FIELD_WIDTH / 2 - 220, 118, 440, 50);
  ctx.fillStyle = COLOURS.gold;
  ctx.font = 'bold 30px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(race.perfectApexText, FIELD_WIDTH / 2, 154);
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
