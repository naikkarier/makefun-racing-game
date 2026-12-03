// Track geometry: the closed centreline loop, point-to-track queries, brake
// zones and apex points. Everything that needs to know where the road is asks
// this file, so the shape of a circuit lives in exactly one place.

import { TRACK_OFFSET_X, TRACK_OFFSET_Y } from './config.js';

const SAMPLES_PER_SEGMENT = 26;

function catmullRomPoint(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function buildTrackFromSpec(spec) {
  const points = spec.controlPoints;
  const count = points.length;
  const samples = [];
  for (let i = 0; i < count; i++) {
    const p0 = points[(i - 1 + count) % count];
    const p1 = points[i];
    const p2 = points[(i + 1) % count];
    const p3 = points[(i + 2) % count];
    for (let j = 0; j < SAMPLES_PER_SEGMENT; j++) {
      const [x, y] = catmullRomPoint(p0, p1, p2, p3, j / SAMPLES_PER_SEGMENT);
      samples.push({ x: x + TRACK_OFFSET_X, y: y + TRACK_OFFSET_Y });
    }
  }
  const total = samples.length;
  let length = 0;
  for (let i = 0; i < total; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % total];
    a.s = length;
    a.segLen = Math.hypot(b.x - a.x, b.y - a.y);
    length += a.segLen;
    a.tx = (b.x - a.x) / (a.segLen || 1);
    a.ty = (b.y - a.y) / (a.segLen || 1);
  }
  for (let i = 0; i < total; i++) {
    const prev = samples[(i - 3 + total) % total];
    const next = samples[(i + 3) % total];
    const cross = prev.tx * next.ty - prev.ty * next.tx;
    const dot = prev.tx * next.tx + prev.ty * next.ty;
    const angle = Math.atan2(cross, dot);
    const span = samples[i].segLen * 6 || 1;
    samples[i].curvature = angle / span;
  }
  smoothCurvature(samples);
  const apexes = findApexPoints(samples, length);
  const brakeZones = apexes.map((apex) => ({
    apexS: apex.s,
    startS: wrapS(apex.s - 165, length),
    endS: wrapS(apex.s - 26, length),
    targetSpeed: cornerSpeedForCurvature(apex.curvature),
  }));
  const gravelZones = apexes
    .filter((apex) => Math.abs(apex.curvature) > 0.0125)
    .map((apex) => ({
      startS: wrapS(apex.s - 135, length),
      endS: wrapS(apex.s + 130, length),
      outsideSign: apex.curvature > 0 ? 1 : -1,
    }));
  for (const sample of samples) {
    sample.racingOffset = clampNumber(-sample.curvatureSmooth * 1150, -17, 17);
  }
  return {
    id: spec.id,
    name: spec.name,
    blurb: spec.blurb,
    width: spec.width,
    halfWidth: spec.width / 2,
    samples,
    length,
    apexes,
    brakeZones,
    gravelZones,
  };
}

function smoothCurvature(samples) {
  const total = samples.length;
  for (let i = 0; i < total; i++) {
    let sum = 0;
    let weight = 0;
    for (let k = -7; k <= 7; k++) {
      const w = 8 - Math.abs(k);
      sum += samples[(i + k + total) % total].curvature * w;
      weight += w;
    }
    samples[i].curvatureSmooth = sum / weight;
  }
}

function findApexPoints(samples, length) {
  const total = samples.length;
  const candidates = [];
  for (let i = 0; i < total; i++) {
    const c = Math.abs(samples[i].curvatureSmooth);
    if (c < 0.0062) continue;
    let isPeak = true;
    for (let k = -9; k <= 9; k++) {
      if (k === 0) continue;
      if (Math.abs(samples[(i + k + total) % total].curvatureSmooth) > c) { isPeak = false; break; }
    }
    if (isPeak) candidates.push({ index: i, s: samples[i].s, curvature: samples[i].curvatureSmooth, x: samples[i].x, y: samples[i].y });
  }
  const apexes = [];
  for (const cand of candidates) {
    const clash = apexes.find((a) => Math.abs(wrapDeltaS(a.s - cand.s, length)) < 130);
    if (clash) {
      if (Math.abs(cand.curvature) > Math.abs(clash.curvature)) Object.assign(clash, cand);
    } else {
      apexes.push(cand);
    }
  }
  return apexes.sort((a, b) => a.s - b.s);
}

export function cornerSpeedForCurvature(curvature) {
  const latAccelMax = 560;
  const speed = Math.sqrt(latAccelMax / Math.max(Math.abs(curvature), 0.0008));
  return clampNumber(speed, 88, 390);
}

export function wrapS(s, length) {
  return ((s % length) + length) % length;
}

export function wrapDeltaS(delta, length) {
  let d = wrapS(delta, length);
  if (d > length / 2) d -= length;
  return d;
}

export function clampNumber(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

export function sampleAtS(track, s) {
  const wrapped = wrapS(s, track.length);
  const samples = track.samples;
  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].s <= wrapped) lo = mid; else hi = mid - 1;
  }
  const a = samples[lo];
  const b = samples[(lo + 1) % samples.length];
  const span = a.segLen || 1;
  const t = clampNumber((wrapped - a.s) / span, 0, 1);
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    tx: a.tx, ty: a.ty,
    curvature: a.curvatureSmooth,
    racingOffset: a.racingOffset,
    index: lo,
  };
}

export function pointAtSWithLateral(track, s, lateral) {
  const base = sampleAtS(track, s);
  return { x: base.x - base.ty * lateral, y: base.y + base.tx * lateral, tx: base.tx, ty: base.ty };
}

export function queryTrackAtPoint(track, x, y, hintIndex) {
  const samples = track.samples;
  const total = samples.length;
  let bestIndex = hintIndex || 0;
  let bestDist2 = Infinity;
  const searchRange = (from, to) => {
    for (let k = from; k <= to; k++) {
      const i = ((k % total) + total) % total;
      const dx = x - samples[i].x;
      const dy = y - samples[i].y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestDist2) { bestDist2 = d2; bestIndex = i; }
    }
  };
  searchRange(bestIndex - 34, bestIndex + 34);
  if (bestDist2 > 150 * 150) searchRange(0, total - 1);
  const a = samples[bestIndex];
  const b = samples[(bestIndex + 1) % total];
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abLen2 = abx * abx + aby * aby || 1;
  const t = clampNumber(((x - a.x) * abx + (y - a.y) * aby) / abLen2, 0, 1);
  const px = a.x + abx * t;
  const py = a.y + aby * t;
  const lateral = a.tx * (y - py) - a.ty * (x - px);
  return {
    s: a.s + a.segLen * t,
    lateral,
    index: bestIndex,
    distance: Math.hypot(x - px, y - py),
    curvature: a.curvatureSmooth,
    tx: a.tx, ty: a.ty,
  };
}

export function isSInRange(s, startS, endS, length) {
  if (startS <= endS) return s >= startS && s <= endS;
  return s >= startS || s <= endS;
}

export function brakeZoneAtS(track, s) {
  for (const zone of track.brakeZones) {
    if (isSInRange(s, zone.startS, zone.endS, track.length)) return zone;
  }
  return null;
}

export function gravelZoneAtPoint(track, s, lateral) {
  for (const zone of track.gravelZones) {
    if (!isSInRange(s, zone.startS, zone.endS, track.length)) continue;
    if (Math.sign(lateral) === zone.outsideSign && Math.abs(lateral) > track.halfWidth + 6) return zone;
  }
  return null;
}

export function tightestCornerSpeedAhead(track, s, lookaheadPixels) {
  let slowest = 400;
  for (let d = 14; d <= lookaheadPixels; d += 16) {
    const sample = sampleAtS(track, s + d);
    const speed = cornerSpeedForCurvature(sample.curvature);
    if (speed < slowest) slowest = speed;
  }
  return slowest;
}
