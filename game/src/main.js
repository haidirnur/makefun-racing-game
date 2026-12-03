// Boot and the one loop: input is read every frame, the race advances in
// fixed 1/60 s steps, and the renderer paints what is there. Screens:
// title, countdown + play, paused, results.
//
// ?shot=start|play|end (with &seed=N) stages that scene instead of running
// the loop, paints it twice and sets window.__shotReady for a screenshot.
import { LAPS, WORLD_H, WORLD_W } from './config.js';
import { createAudio } from './audio.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { PHASE_COUNTDOWN, PHASE_FINISHED, PHASE_RACING, createRace, formatTime, playerPosition, stepRace } from './race.js';
import { createRenderer, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { STEP } from './config.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const race = createRace();
// Debug hook for automated play-testing only: live race state.
window.__race = race;
const renderer = createRenderer(canvas, WORLD_W, WORLD_H);
const audio = createAudio();

function announce(message) {
  status.textContent = message;
}

/** Stage a deterministic scene for screenshots. */
function stageShot(name) {
  if (name === 'start') {
    // Grid, countdown on "3", HUD visible.
    race.phase = PHASE_COUNTDOWN;
    race.countdownMs = 2900;
  } else if (name === 'play') {
    // Mid-race: lap 2, cars spread through the hairpin and carousel, HUD live.
    race.phase = PHASE_RACING;
    race.raceMs = 24500;
    const spots = [
      { idx: 430, lap: 2, off: -18 },
      { idx: 412, lap: 2, off: 22 },
      { idx: 396, lap: 2, off: -24 },
      { idx: 380, lap: 2, off: 18 },
    ];
    race.cars.forEach((car, i) => {
      const s = spots[i];
      const pt = race.track.samples[s.idx];
      const nx = -Math.sin(pt.angle);
      const ny = Math.cos(pt.angle);
      car.x = pt.x + nx * s.off;
      car.y = pt.y + ny * s.off;
      car.angle = pt.angle + (i === 0 ? -0.12 : 0.1);
      car.vx = Math.cos(car.angle) * (330 + i * 14);
      car.vy = Math.sin(car.angle) * (330 + i * 14);
      car.speed = Math.hypot(car.vx, car.vy);
      car.kmh = Math.round(car.speed * 0.48);
      car.trackIndex = s.idx;
      car.progress = (s.lap - 1) * race.track.length + s.idx * race.track.spacing;
      car.lap = s.lap;
      car.lapStart = 9000;
      car.bestLapMs = 15600 + i * 700;
      car.drifting = i === 0;
      car.smoke = i === 0 ? 0.8 : 0;
    });
    // A few skid marks through the corner for the drift read.
    for (let k = 0; k < 26; k++) {
      const s = race.track.samples[418 - k];
      race.skids.push({ x: s.x + 16, y: s.y + 8, angle: s.angle, life: 0.9 - k * 0.02 });
    }
    race.message = '';
    race.messageMs = 0;
  } else if (name === 'end') {
    // Results table after a win, cars parked past the line.
    race.phase = PHASE_FINISHED;
    race.raceMs = 52100;
    race.cars.forEach((car, i) => {
      const pt = race.track.samples[26 + i * 12];
      car.x = pt.x;
      car.y = pt.y;
      car.angle = pt.angle;
      car.vx = 0; car.vy = 0; car.speed = 0; car.kmh = 0;
      car.trackIndex = 26 + i * 12;
      car.progress = LAPS * race.track.length + i * 12 * race.track.spacing;
      car.lap = LAPS;
      car.bestLapMs = 15600 + i * 800;
      car.finished = i === 0;
      car.finishMs = 52100 + i * 2600;
    });
    race.results = [
      { place: 1, name: 'VEX-9', color: '#ffb02e', time: formatTime(52100), best: formatTime(15600), you: true },
      { place: 2, name: 'BRYN', color: '#ff5d5d', time: formatTime(54700), best: formatTime(16400), you: false },
      { place: 3, name: 'KORA', color: '#2fd6c8', time: formatTime(57400), best: formatTime(17200), you: false },
      { place: 4, name: 'MISO', color: '#b07cff', time: formatTime(59900), best: formatTime(18000), you: false },
    ];
  }
  const screen = name === 'end' ? SCREEN_OVER : SCREEN_PLAY;
  let painted = 0;
  function paint() {
    renderer.draw(race, screen, playerPosition(race));
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let accumulator = 0;
  let last = performance.now();
  let lastCount = 3;

  function startRace() {
    const fresh = createRace();
    race.track = fresh.track;
    race.cars = fresh.cars;
    race.phase = PHASE_COUNTDOWN;
    race.countdownMs = 3000;
    race.raceMs = 0;
    race.lap = 1;
    race.message = '';
    race.messageMs = 0;
    race.skids = [];
    race.smoke = [];
    race.results = null;
    race.bestLapMs = 0;
    lastCount = 3;
    screen = SCREEN_PLAY;
    audio.unlock();
    audio.countBeep(false);
    announce('Duskline GP. Three laps of the Cinder Loop. Drive with WASD or the arrow keys.');
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_RESTART && screen !== SCREEN_TITLE) startRace();
    else if (actions & ACTION_CONFIRM && screen === SCREEN_TITLE) startRace();
    else if (actions & ACTION_CONFIRM && screen === SCREEN_OVER) startRace();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = 'paused';
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === 'paused') {
      screen = SCREEN_PLAY;
      announce('Racing.');
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP) {
        const before = race.phase;
        stepRace(race, STEP, input.drive());
        accumulator -= STEP;
        // Countdown beeps on each number, a high beep on GO.
        if (race.phase === PHASE_COUNTDOWN) {
          const n = Math.ceil(race.countdownMs / 1000);
          if (n < lastCount && n > 0) { lastCount = n; audio.countBeep(false); }
        } else if (before === PHASE_COUNTDOWN && race.phase === PHASE_RACING) {
          audio.countBeep(true);
        }
        if (race.phase === PHASE_FINISHED) break;
      }
      const player = race.cars[0];
      audio.update(Math.min(1, player.speed / 430), player.drifting, race.phase === PHASE_RACING);
      if (race.phase === PHASE_FINISHED) {
        screen = SCREEN_OVER;
        audio.finishFanfare();
        announce(`Race over. You finished P${playerPosition(race)} in ${formatTime(race.raceMs)}. Press R to race again.`);
      }
    } else {
      accumulator = 0;
    }
    const shown = screen === 'paused' ? SCREEN_PLAY : screen;
    renderer.draw(race, shown, playerPosition(race));
    if (screen === 'paused') {
      const g = canvas.getContext('2d');
      g.fillStyle = 'rgba(8,8,12,0.5)';
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.font = `800 ${Math.round(48 * Math.min(2, window.devicePixelRatio || 1))}px system-ui, sans-serif`;
      g.fillStyle = '#f5f2e8';
      g.textAlign = 'center';
      g.fillText('PAUSED — press P to resume', canvas.width / 2, canvas.height / 2);
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = 'paused';
      announce('Paused.');
    }
  });

  announce('Duskline GP. Press Enter or click to race.');
  requestAnimationFrame(frame);
}

if (shot) stageShot(shot);
else runGame();
