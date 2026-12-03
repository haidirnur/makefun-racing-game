// Cinder Loop track: a closed Catmull-Rom centreline sampled into a dense
// polyline, plus the geometry queries the cars and the race need — nearest
// sample, curvature ahead, and continuous lap progress.
import { TRACK_HALF_WIDTH, TRACK_POINTS } from './config.js';

const SAMPLES = 720;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Build the sampled centreline. Each sample carries x, y and tangent angle. */
export function buildTrack(points = TRACK_POINTS) {
  const n = points.length;
  const samples = [];
  const perSeg = Math.floor(SAMPLES / n);
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let j = 0; j < perSeg; j++) {
      const [x, y] = catmullRom(p0, p1, p2, p3, j / perSeg);
      samples.push({ x, y, angle: 0 });
    }
  }
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % samples.length];
    a.angle = Math.atan2(b.y - a.y, b.x - a.x);
  }
  let length = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % samples.length];
    length += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return { samples, count: samples.length, length, spacing: length / samples.length };
}

/** Nearest sample index, searching a window around a hint (fast per frame). */
export function nearestIndex(track, x, y, hint) {
  const { samples, count } = track;
  const window = 48;
  let best = hint;
  let bestD = Infinity;
  for (let k = -window; k <= window; k++) {
    const i = (((hint + k) % count) + count) % count;
    const s = samples[i];
    const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
    if (d < bestD) { bestD = d; best = i; }
  }
  // If the hint was stale (teleport / reset), fall back to a full scan.
  if (bestD > TRACK_HALF_WIDTH * TRACK_HALF_WIDTH * 9) {
    for (let i = 0; i < count; i++) {
      const s = samples[i];
      const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
      if (d < bestD) { bestD = d; best = i; }
    }
  }
  return { index: best, dist: Math.sqrt(bestD) };
}

/** True when the point is on the asphalt (inside the half width + margin). */
export function onTrack(track, x, y, hint) {
  const found = nearestIndex(track, x, y, hint);
  return { ...found, on: found.dist <= TRACK_HALF_WIDTH };
}

/**
 * How sharply the road bends ahead of sample `index`, over the next
 * `ahead` samples: the largest tangent change, in radians. AI uses it to
 * pick a corner speed; the renderer uses it for kerb placement.
 */
export function bendAhead(track, index, ahead) {
  const { samples, count } = track;
  let maxBend = 0;
  let prev = samples[index].angle;
  for (let k = 1; k <= ahead; k++) {
    const a = samples[(index + k) % count].angle;
    let d = a - prev;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    maxBend = Math.max(maxBend, Math.abs(d));
    prev = a;
  }
  return maxBend;
}

/** Wrap-aware progress delta between two sample indices. */
export function indexDelta(from, to, count) {
  let d = to - from;
  if (d > count / 2) d -= count;
  if (d < -count / 2) d += count;
  return d;
}

/** Point on the centreline at sample `index`, shifted `lateral` px sideways. */
export function trackPointAt(track, index, lateral) {
  const s = track.samples[((index % track.count) + track.count) % track.count];
  const nx = -Math.sin(s.angle);
  const ny = Math.cos(s.angle);
  return { x: s.x + nx * lateral, y: s.y + ny * lateral, angle: s.angle };
}
