// Boot and the fixed-step loop. Screens: title with car and track choice,
// countdown on the grid, racing, pause, and the finish screen. The same loop
// renders the staged screenshot scenes when a shot is requested.

import { FIELD_HEIGHT, FIELD_WIDTH, FIXED_STEP_SECONDS, KMH_PER_PIXEL_SPEED } from './config.js';
import { createAudioEngine } from './audio.js';
import { attachKeyboardListeners, createInputState, readDriveInput, takeQueuedPresses, wasPressed } from './input.js';
import { createRaceState, selectCarAndTrack, startRaceFromGrid, stepRace } from './race.js';
import { makeSeededRandom } from './random.js';
import { createEffects, drawScene } from './render.js';
import { shotNameFromLocation, stageShotScene } from './shots.js';
import { computeRivalInput, createAutopilotDriver } from './ai.js';
import { pointAtSWithLateral, sampleAtS } from './track.js';

function bootEmberlineGp() {
  const canvas = document.getElementById('game');
  const statusLine = document.getElementById('status');
  canvas.width = FIELD_WIDTH;
  canvas.height = FIELD_HEIGHT;
  const ctx = canvas.getContext('2d');
  const rng = makeSeededRandom(20261202);
  const race = createRaceState(20261202, rng);
  const input = createInputState();
  const audio = createAudioEngine();
  const effects = createEffects(race, rng);
  attachKeyboardListeners(input, canvas);

  const shotName = shotNameFromLocation();
  if (shotName) {
    stageShotScene(race, shotName, effects);
    drawScene(ctx, race);
    window.__shotReady = true;
  }

  window.__emberline = {
    race,
    getState() {
      const player = race.playerCar;
      return {
        screen: race.screen,
        countdownPhase: race.countdownPhase,
        lap: player ? player.lapsDone + 1 : 1,
        lapsDone: player ? player.lapsDone : 0,
        position: player ? player.position : 6,
        speedKmh: player ? Math.round(player.speed * KMH_PER_PIXEL_SPEED) : 0,
        speed: player ? player.speed : 0,
        x: player ? player.x : 0,
        y: player ? player.y : 0,
        heading: player ? player.heading : 0,
        trackLateral: player ? player.trackLateral : 0,
        onGravel: player ? player.onGravel : false,
        drifting: player ? player.drifting : false,
        skidCount: race.skidMarks.length,
        nitro: player ? player.nitro : 0,
        raceTime: race.raceTime,
        paused: race.paused,
        finalLapBannerTimer: race.finalLapBannerTimer,
        positionChangeTimer: race.positionChangeTimer,
        positionChangeDirection: race.positionChangeDirection,
        finishPosition: race.finishPosition,
        carCount: race.cars.length,
      };
    },
    startRace() { startRaceFromGrid(race); },
    select(carIndex, trackIndex) { selectCarAndTrack(race, carIndex, trackIndex); },
    placePlayerAt(s, lateral, speed) {
      const player = race.playerCar;
      const point = pointAtSWithLateral(race.track, s, lateral);
      player.x = point.x;
      player.y = point.y;
      player.heading = Math.atan2(point.ty, point.tx);
      player.vx = point.tx * speed;
      player.vy = point.ty * speed;
      player.speed = speed;
      player.trackS = ((s % race.track.length) + race.track.length) % race.track.length;
      player.prevTrackS = player.trackS;
      player.trackLateral = lateral;
      player.trackIndex = sampleAtS(race.track, player.trackS).index;
    },
    stepFrames(input, frames) {
      for (let i = 0; i < frames; i++) {
        stepRace(race, input, FIXED_STEP_SECONDS, audio, effects);
        effects.updateEffects(FIXED_STEP_SECONDS);
        race.elapsedTotal += FIXED_STEP_SECONDS;
      }
      return this.getState();
    },
    driveTest(brakeEarly, frames) {
      const player = race.playerCar;
      let maxAbsLateral = 0;
      let sawGravel = false;
      const startProgress = player.progress;
      for (let i = 0; i < frames; i++) {
        const input = computeRivalInput(player, createAutopilotDriver(), race.track, race, FIXED_STEP_SECONDS, rng);
        if (!brakeEarly) { input.brake = false; input.throttle = true; }
        stepRace(race, input, FIXED_STEP_SECONDS, audio, effects);
        effects.updateEffects(FIXED_STEP_SECONDS);
        race.elapsedTotal += FIXED_STEP_SECONDS;
        maxAbsLateral = Math.max(maxAbsLateral, Math.abs(player.trackLateral));
        if (player.onGravel) sawGravel = true;
      }
      return { maxAbsLateral, sawGravel, progressDelta: player.progress - startProgress, state: this.getState() };
    },
    hairpinS() {
      const apex = race.track.apexes.reduce((best, a) =>
        Math.abs(a.curvature) > Math.abs(best.curvature) ? a : best, race.track.apexes[0]);
      return apex.s;
    },
    trackLength() { return race.track.length; },
    halfWidth() { return race.track.halfWidth; },
  };

  let lastTime = performance.now();
  let accumulator = 0;
  let statusTimer = 0;

  function handleMenuPresses(presses) {
    if (race.screen === 'title') {
      if (wasPressed(presses, ['ArrowLeft', 'KeyA'])) selectCarAndTrack(race, race.selectedCarIndex - 1, race.selectedTrackIndex);
      if (wasPressed(presses, ['ArrowRight', 'KeyD'])) selectCarAndTrack(race, race.selectedCarIndex + 1, race.selectedTrackIndex);
      if (wasPressed(presses, ['ArrowUp', 'KeyW'])) selectCarAndTrack(race, race.selectedCarIndex, race.selectedTrackIndex - 1);
      if (wasPressed(presses, ['ArrowDown', 'KeyS'])) selectCarAndTrack(race, race.selectedCarIndex, race.selectedTrackIndex + 1);
      if (wasPressed(presses, ['Enter', 'Space'])) { audio.resumeOnGesture(); startRaceFromGrid(race); }
      if (input.mouseClicked) handleTitleClick();
    } else if (race.screen === 'finished') {
      if (wasPressed(presses, ['KeyR', 'Enter'])) startRaceFromGrid(race);
      if (wasPressed(presses, ['Escape'])) { race.screen = 'title'; race.captionText = ''; }
    } else {
      if (wasPressed(presses, ['KeyP'])) race.paused = !race.paused;
      if (wasPressed(presses, ['KeyR'])) startRaceFromGrid(race);
      if (wasPressed(presses, ['Escape'])) { race.screen = 'title'; race.paused = false; }
    }
    if (wasPressed(presses, ['KeyM'])) {
      race.muted = !race.muted;
      audio.setMuted(race.muted);
    }
    input.mouseClicked = false;
  }

  function handleTitleClick() {
    const x = input.mouseX;
    const y = input.mouseY;
    if (y > 330 && y < 395) {
      if (x < 560) selectCarAndTrack(race, race.selectedCarIndex - 1, race.selectedTrackIndex);
      else if (x > 720) selectCarAndTrack(race, race.selectedCarIndex + 1, race.selectedTrackIndex);
      return;
    }
    if (y > 440 && y < 505) {
      if (x < 560) selectCarAndTrack(race, race.selectedCarIndex, race.selectedTrackIndex - 1);
      else if (x > 720) selectCarAndTrack(race, race.selectedCarIndex, race.selectedTrackIndex + 1);
      return;
    }
    audio.resumeOnGesture();
    startRaceFromGrid(race);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    let frameSeconds = (now - lastTime) / 1000;
    lastTime = now;
    if (frameSeconds > 0.25) frameSeconds = 0.25;
    const presses = takeQueuedPresses(input);
    if (presses.length > 0) audio.resumeOnGesture();
    handleMenuPresses(presses);
    if (!race.frozen && !race.paused) {
      accumulator += frameSeconds;
      let steps = 0;
      while (accumulator >= FIXED_STEP_SECONDS && steps < 6) {
        stepRace(race, readDriveInput(input), FIXED_STEP_SECONDS, audio, effects);
        effects.updateEffects(FIXED_STEP_SECONDS);
        race.elapsedTotal += FIXED_STEP_SECONDS;
        accumulator -= FIXED_STEP_SECONDS;
        steps++;
      }
      if (steps === 6) accumulator = 0;
    }
    const player = race.playerCar;
    if (player) {
      audio.updateEngineSound(Math.min(1.2, player.speed / player.spec.topSpeed), player.drifting, player.scraping);
    }
    statusTimer -= frameSeconds;
    if (statusTimer <= 0 && statusLine) {
      statusTimer = 1.2;
      statusLine.textContent = race.screen === 'racing' && player
        ? 'Lap ' + (player.lapsDone + 1) + ' of 3, position ' + player.position + ' of 6, speed ' + Math.round(player.speed * KMH_PER_PIXEL_SPEED) + ' kilometres per hour.'
        : 'Emberline GP. ' + race.screen + ' screen.';
    }
    drawScene(ctx, race);
  }

  requestAnimationFrame(frame);
}

bootEmberlineGp();
