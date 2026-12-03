// Race state: countdown, laps, timers, positions and results. Progress is
// tracked as a continuous unwrapped distance along the centreline, so a lap
// counts only when a car genuinely drives the whole loop — no checkpoint
// cutting, no false lap from sitting on the line.
import { CAR_DEFS, LAPS, PLAYER_INDEX } from './config.js';
import { buildTrack, indexDelta, nearestIndex, onTrack, trackPointAt } from './track.js';
import { aiDrive, carSpeed, createCar, stepCar } from './car.js';
import { STEP } from './config.js';

export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACING = 'racing';
export const PHASE_FINISHED = 'finished';

const COUNTDOWN_MS = 3000;

export function createRace() {
  const track = buildTrack();
  const cars = CAR_DEFS.map((def, i) => {
    // Grid: two rows of two, just behind the start line (sample 0).
    const row = Math.floor(i / 2);
    const col = i % 2;
    const slot = trackPointAt(track, -14 - row * 16, col === 0 ? -26 : 26);
    const car = createCar(def, slot.x, slot.y, slot.angle);
    car.trackIndex = 0;
    car.progress = -14 - row * 16;
    return car;
  });
  return {
    track, cars,
    phase: PHASE_COUNTDOWN,
    countdownMs: COUNTDOWN_MS,
    raceMs: 0,
    lap: 1,
    message: '',
    messageMs: 0,
    skids: [],
    smoke: [],
    results: null,
    bestLapMs: 0,
    flash: 0,
  };
}

/** Format milliseconds as M:SS.mmm for the HUD and results. */
export function formatTime(ms) {
  if (ms == null || !Number.isFinite(ms)) return '--:--.---';
  const total = Math.max(0, Math.floor(ms));
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const mm = total % 1000;
  return `${m}:${String(s).padStart(2, '0')}.${String(mm).padStart(3, '0')}`;
}

function lapComplete(race, car, nowMs) {
  const lapMs = nowMs - car.lapStart;
  car.lapStart = nowMs;
  car.lastLapMs = lapMs;
  if (!car.bestLapMs || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
  if (car === race.cars[PLAYER_INDEX]) {
    race.bestLapMs = car.bestLapMs;
    if (car.lap < LAPS) {
      race.message = `LAP ${car.lap} — ${formatTime(lapMs)}`;
    }
    race.messageMs = 2200;
  }
}

/** Advance one car: physics, surface, progress and lap bookkeeping. */
function stepOne(race, car, dt, drive, nowMs) {
  const road = onTrack(race.track, car.x, car.y, car.trackIndex);
  stepCar(car, dt, drive, road.on);
  const prevIndex = car.trackIndex;
  const found = nearestIndex(race.track, car.x, car.y, car.trackIndex);
  car.trackIndex = found.index;
  car.progress += indexDelta(prevIndex, found.index, race.track.count) * race.track.spacing;

  // Skid marks + smoke while sliding on asphalt.
  if (car.drifting && car.speed > 200 && road.on) {
    const bx = car.x - Math.cos(car.angle) * car.def.length * 0.42;
    const by = car.y - Math.sin(car.angle) * car.def.length * 0.42;
    race.skids.push({ x: bx, y: by, angle: car.angle, life: 1 });
    if (race.skids.length > 420) race.skids.splice(0, race.skids.length - 420);
  }
  if (car.smoke > 0.3) {
    race.smoke.push({
      x: car.x - Math.cos(car.angle) * car.def.length * 0.5 + (Math.random() - 0.5) * 14,
      y: car.y - Math.sin(car.angle) * car.def.length * 0.5 + (Math.random() - 0.5) * 14,
      vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30,
      life: 1, size: 10 + Math.random() * 10,
    });
    if (race.smoke.length > 160) race.smoke.splice(0, race.smoke.length - 160);
  }

  // A lap completes when unwrapped progress passes another full loop.
  const lapLen = race.track.length;
  const lapsDone = Math.floor(car.progress / lapLen);
  if (lapsDone >= car.lap && !car.finished) {
    car.lap = lapsDone + 1;
    if (car.lap > LAPS) {
      car.finished = true;
      car.finishMs = nowMs;
    } else {
      lapComplete(race, car, nowMs);
    }
  }
}

/** Positions by progress (laps first), 1-based. */
export function positions(race) {
  const order = [...race.cars].sort((a, b) => b.progress - a.progress);
  const pos = new Map();
  order.forEach((car, i) => pos.set(car, i + 1));
  return pos;
}

export function playerPosition(race) {
  return positions(race).get(race.cars[PLAYER_INDEX]);
}

/** One fixed step of the race. `playerDrive` comes from the keyboard. */
export function stepRace(race, dt, playerDrive) {
  if (race.phase === PHASE_COUNTDOWN) {
    race.countdownMs -= dt * 1000;
    if (race.countdownMs <= 0) {
      race.phase = PHASE_RACING;
      race.raceMs = 0;
      for (const car of race.cars) {
        car.lapStart = 0;
        car.progress = -14 - Math.floor(race.cars.indexOf(car) / 2) * 16;
      }
      race.message = 'GO!';
      race.messageMs = 1200;
      race.flash = 1;
    }
    return;
  }
  if (race.phase !== PHASE_RACING) return;

  race.raceMs += dt * 1000;
  const player = race.cars[PLAYER_INDEX];
  stepOne(race, player, dt, playerDrive, race.raceMs);
  for (let i = 1; i < race.cars.length; i++) {
    const car = race.cars[i];
    if (car.finished) continue;
    stepOne(race, car, dt, aiDrive(car, race.track, player.progress, dt), race.raceMs);
  }

  // Fade particles and skids.
  for (const s of race.smoke) { s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt * 1.6; }
  race.smoke = race.smoke.filter((s) => s.life > 0);
  for (const k of race.skids) k.life -= dt * 0.12;
  race.skids = race.skids.filter((k) => k.life > 0.05);
  if (race.messageMs > 0) race.messageMs -= dt * 1000;
  if (race.flash > 0) race.flash = Math.max(0, race.flash - dt * 2);

  if (player.finished) {
    race.phase = PHASE_FINISHED;
    race.results = buildResults(race);
  }
}

function buildResults(race) {
  const order = [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishMs - b.finishMs;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  return order.map((car, i) => ({
    place: i + 1,
    name: car.def.name,
    color: car.def.color,
    time: car.finished ? formatTime(car.finishMs) : `LAP ${Math.min(car.lap, LAPS)}/${LAPS}`,
    best: car.bestLapMs ? formatTime(car.bestLapMs) : '--:--.---',
    you: car === race.cars[PLAYER_INDEX],
  }));
}

export { STEP };
