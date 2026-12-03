// Car physics and the AI drivers. One arcade model for every car: an engine
// force along the nose, steering that bites harder the faster you go, and a
// grip term that pulls the velocity back toward the nose — loosened while
// drifting, so a hard steer at speed slides the tail out, lays skid marks
// and costs speed unless you catch it early.
import { bendAhead, nearestIndex } from './track.js';
import { TRACK_HALF_WIDTH } from './config.js';

const KMH = 0.48; // px/s -> km/h, so the field tops out near 205 km/h
const MAX_REVERSE = 140;

export function createCar(def, x, y, angle) {
  return {
    def, x, y, angle, vx: 0, vy: 0,
    speed: 0, kmh: 0, drifting: false, offTrack: false,
    steerVisual: 0, trackIndex: 0, progress: 0, lap: 1,
    lapStart: 0, lastLapMs: 0, bestLapMs: 0, totalMs: 0,
    finished: false, finishMs: 0, smoke: 0,
  };
}

export function carSpeed(car) {
  return Math.hypot(car.vx, car.vy);
}

/**
 * Advance one car one fixed step. `drive` is { steer (-1..1), throttle 0..1,
 * brake 0..1, drift bool }. Returns true while the car is sliding.
 */
export function stepCar(car, dt, drive, onRoad) {
  const def = car.def;
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const fwdSpeed = car.vx * fx + car.vy * fy;

  // Engine and brakes act along the nose.
  if (drive.throttle > 0) {
    const pull = def.accel * drive.throttle * (onRoad ? 1 : 0.45);
    car.vx += fx * pull * dt;
    car.vy += fy * pull * dt;
  }
  if (drive.brake > 0) {
    const cut = def.accel * 1.9 * drive.brake;
    if (fwdSpeed > 0) {
      car.vx -= fx * cut * dt;
      car.vy -= fy * cut * dt;
    } else {
      // Reversing out of a spin, capped and slow.
      car.vx -= fx * cut * 0.4 * dt;
      car.vy -= fy * cut * 0.4 * dt;
    }
  }

  // Steering: sharper at low speed, lazier at the top end; useless standing still.
  const speedFactor = Math.min(1, Math.abs(fwdSpeed) / 260);
  const topEase = 1 - Math.min(0.45, Math.abs(fwdSpeed) / 1400);
  const turnRate = 2.7 * speedFactor * topEase;
  const dir = fwdSpeed >= 0 ? 1 : -1;
  car.angle += drive.steer * turnRate * dt * dir;
  car.steerVisual += (drive.steer - car.steerVisual) * Math.min(1, dt * 10);

  // Grip: velocity is pulled toward the nose each step. Drifting (hard steer
  // at speed, or the handbrake) loosens that pull, so the tail steps out.
  const hardSteer = Math.abs(drive.steer) > 0.72 && Math.abs(fwdSpeed) > 240;
  car.drifting = drive.drift || hardSteer;
  const grip = car.drifting ? def.grip * 0.30 : def.grip;
  const nx = Math.cos(car.angle);
  const ny = Math.sin(car.angle);
  const f = car.vx * nx + car.vy * ny;
  const lx = car.vx - f * nx;
  const ly = car.vy - f * ny;
  const keep = Math.exp(-grip * dt);
  car.vx = f * nx + lx * keep;
  car.vy = f * ny + ly * keep;

  // Drag: gentle on asphalt, brutal on the sand runoff.
  const drag = onRoad ? 0.22 : 1.7;
  const damp = Math.exp(-drag * dt);
  car.vx *= damp;
  car.vy *= damp;

  // Top speed and reverse caps.
  const sp = Math.hypot(car.vx, car.vy);
  const cap = fwdSpeed >= 0 ? def.topSpeed : MAX_REVERSE;
  if (sp > cap) {
    car.vx *= cap / sp;
    car.vy *= cap / sp;
  }

  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);
  car.kmh = Math.round(car.speed * KMH);
  car.offTrack = !onRoad;
  if (car.drifting && car.speed > 200) car.smoke = Math.min(1, car.smoke + dt * 6);
  else car.smoke = Math.max(0, car.smoke - dt * 4);
  return car.drifting;
}

/**
 * AI steering for one rival: chase a point ahead on the centreline, brake
 * for the bend coming up, and rubber-band gently so the field stays close
 * for the whole race instead of spreading out.
 */
export function aiDrive(car, track, playerProgress, dt) {
  const found = nearestIndex(track, car.x, car.y, car.trackIndex);
  car.trackIndex = found.index;
  const spacing = track.spacing;
  const lookDist = 130 + car.speed * 0.42;
  const lookIdx = (found.index + Math.max(6, Math.round(lookDist / spacing))) % track.count;
  const target = track.samples[lookIdx];
  const wantAngle = Math.atan2(target.y - car.y, target.x - car.x);
  let diff = wantAngle - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const steer = Math.max(-1, Math.min(1, diff * 2.4));

  // Corner speed from the bend in the next stretch of road.
  const bend = bendAhead(track, found.index, 42);
  const cornerSpeed = Math.max(150, 430 - bend * 2000);
  let targetSpeed = Math.min(car.def.topSpeed, cornerSpeed);

  // Rubber band: a rival far ahead eases off, one far behind pushes a touch.
  const gap = playerProgress - car.progress;
  if (gap > 260) targetSpeed *= 1.05;
  else if (gap < -420) targetSpeed *= 0.96;

  const throttle = car.speed < targetSpeed ? 1 : 0;
  const brake = car.speed > targetSpeed + 25 ? 1 : 0;
  const drift = Math.abs(diff) > 0.9 && car.speed > 300;
  return { steer, throttle, brake, drift };
}

export { TRACK_HALF_WIDTH };
