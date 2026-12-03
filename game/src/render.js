// Canvas renderer: a pre-rendered track layer (drawn once from the
// centreline), cars with distinct silhouettes, skid marks, smoke, and a
// HUD that stays off the road — lap, position, time, speed and minimap.
import { LAPS, PALETTE, PLAYER_INDEX, TRACK_HALF_WIDTH } from './config.js';
import { bendAhead } from './track.js';
import { formatTime } from './race.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_OVER = 'over';

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

function makeTrackLayer(track, worldW, worldH) {
  const layer = document.createElement('canvas');
  layer.width = worldW;
  layer.height = worldH;
  const g = layer.getContext('2d');

  // Dusk sand.
  g.fillStyle = PALETTE.ground;
  g.fillRect(0, 0, worldW, worldH);
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * worldW;
    const y = Math.random() * worldH;
    g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.08)' : 'rgba(255,220,160,0.05)';
    g.fillRect(x, y, 3 + Math.random() * 5, 3 + Math.random() * 5);
  }

  const path = new Path2D();
  track.samples.forEach((s, i) => (i === 0 ? path.moveTo(s.x, s.y) : path.lineTo(s.x, s.y)));
  path.closePath();

  // Sand runoff ring, then asphalt.
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.strokeStyle = PALETTE.runoff;
  g.lineWidth = (TRACK_HALF_WIDTH + 26) * 2;
  g.stroke(path);
  g.strokeStyle = PALETTE.runoffDark;
  g.lineWidth = (TRACK_HALF_WIDTH + 14) * 2;
  g.stroke(path);
  g.strokeStyle = PALETTE.asphalt;
  g.lineWidth = TRACK_HALF_WIDTH * 2;
  g.stroke(path);

  // Edge lines: offset polylines on both sides of the centreline.
  for (const side of [-1, 1]) {
    g.beginPath();
    track.samples.forEach((s, i) => {
      const nx = -Math.sin(s.angle) * side * (TRACK_HALF_WIDTH - 5);
      const ny = Math.cos(s.angle) * side * (TRACK_HALF_WIDTH - 5);
      if (i === 0) g.moveTo(s.x + nx, s.y + ny);
      else g.lineTo(s.x + nx, s.y + ny);
    });
    g.closePath();
    g.strokeStyle = PALETTE.asphaltEdge;
    g.lineWidth = 3;
    g.stroke();
  }

  // Centre dashes.
  g.setLineDash([20, 30]);
  g.strokeStyle = PALETTE.centreDash;
  g.lineWidth = 3;
  g.stroke(path);
  g.setLineDash([]);

  // Red/white kerbs where the road bends hard.
  for (let i = 0; i < track.count; i += 6) {
    if (bendAhead(track, i, 12) < 0.055) continue;
    const s = track.samples[i];
    const red = Math.floor(i / 6) % 2 === 0;
    for (const side of [-1, 1]) {
      const nx = -Math.sin(s.angle) * side;
      const ny = Math.cos(s.angle) * side;
      const ox = s.x + nx * (TRACK_HALF_WIDTH + 6);
      const oy = s.y + ny * (TRACK_HALF_WIDTH + 6);
      g.fillStyle = red ? PALETTE.kerbRed : PALETTE.kerbWhite;
      g.save();
      g.translate(ox, oy);
      g.rotate(s.angle);
      g.fillRect(-7, -7, 14, 14);
      g.restore();
    }
  }

  // Chequered start/finish line across the road at sample 0.
  const s0 = track.samples[0];
  const squares = 8;
  for (let k = 0; k < squares; k++) {
    const t = -TRACK_HALF_WIDTH + (k + 0.5) * ((TRACK_HALF_WIDTH * 2) / squares);
    const cx = s0.x + -Math.sin(s0.angle) * t;
    const cy = s0.y + Math.cos(s0.angle) * t;
    g.fillStyle = k % 2 === 0 ? '#111' : '#f5f2e8';
    g.save();
    g.translate(cx, cy);
    g.rotate(s0.angle);
    g.fillRect(-7, -((TRACK_HALF_WIDTH * 2) / squares) / 2, 14, (TRACK_HALF_WIDTH * 2) / squares);
    g.restore();
  }
  return layer;
}

function drawCar(g, car) {
  const def = car.def;
  const L = def.length;
  const W = def.width;
  const nose = L * 0.5 * def.nose;
  g.save();
  g.translate(car.x, car.y);
  g.rotate(car.angle);
  // Shadow.
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.beginPath();
  g.ellipse(2, 3, L * 0.55, W * 0.62, 0, 0, Math.PI * 2);
  g.fill();
  // Wheels (front pair steers with the wheel).
  g.fillStyle = '#14161a';
  const wy = W * 0.5 - 2;
  for (const [wx, front] of [[L * 0.28, true], [-L * 0.28, false]]) {
    for (const side of [-1, 1]) {
      g.save();
      g.translate(wx, side * wy);
      if (front) g.rotate(car.steerVisual * 0.38);
      g.fillRect(-8, -4.5, 16, 9);
      g.restore();
    }
  }
  // Body silhouette: pointed nose, wide haunches, flat tail.
  g.beginPath();
  g.moveTo(L * 0.5, 0);
  g.lineTo(L * 0.5 - nose * 0.35, -W * 0.42);
  g.lineTo(L * 0.05, -W * 0.5);
  g.lineTo(-L * 0.42, -W * 0.46);
  g.lineTo(-L * 0.5, -W * 0.34);
  g.lineTo(-L * 0.5, W * 0.34);
  g.lineTo(-L * 0.42, W * 0.46);
  g.lineTo(L * 0.05, W * 0.5);
  g.lineTo(L * 0.5 - nose * 0.35, W * 0.42);
  g.closePath();
  g.fillStyle = def.color;
  g.fill();
  g.strokeStyle = def.dark;
  g.lineWidth = 2;
  g.stroke();
  // Cockpit + nose stripe.
  g.fillStyle = '#101318';
  g.beginPath();
  g.ellipse(-L * 0.02, 0, L * 0.16, W * 0.26, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.fillRect(L * 0.18, -2, L * 0.2, 4);
  // Spoiler on the long-tail cars.
  if (def.spoiler) {
    g.fillStyle = def.dark;
    g.fillRect(-L * 0.52, -W * 0.52, 6, W * 1.04);
  }
  // Headlight dots.
  g.fillStyle = '#fff6c8';
  g.fillRect(L * 0.46, -W * 0.3, 3, 4);
  g.fillRect(L * 0.46, W * 0.3 - 4, 3, 4);
  g.restore();
}

export function createRenderer(canvas, worldW, worldH) {
  const ctx = canvas.getContext('2d');
  let trackLayer = null;
  let trackRef = null;

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(canvas.clientWidth * dpr);
    canvas.height = Math.floor(canvas.clientHeight * dpr);
  }
  window.addEventListener('resize', resize);
  resize();

  function drawWorld(race) {
    if (trackRef !== race.track) {
      trackRef = race.track;
      trackLayer = makeTrackLayer(race.track, worldW, worldH);
    }
    const W = canvas.width;
    const H = canvas.height;
    const player = race.cars[PLAYER_INDEX];
    const zoom = Math.max(0.62, Math.min(W / 1150, H / 660));
    const cx = Math.max(W / (2 * zoom), Math.min(worldW - W / (2 * zoom), player.x));
    const cy = Math.max(H / (2 * zoom), Math.min(worldH - H / (2 * zoom), player.y));

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PALETTE.groundFar;
    ctx.fillRect(0, 0, W, H);
    ctx.setTransform(zoom, 0, 0, zoom, W / 2 - cx * zoom, H / 2 - cy * zoom);
    ctx.drawImage(trackLayer, 0, 0);

    // Skid marks.
    for (const k of race.skids) {
      ctx.save();
      ctx.translate(k.x, k.y);
      ctx.rotate(k.angle);
      ctx.fillStyle = `rgba(10,10,12,${0.5 * k.life})`;
      ctx.fillRect(-14, -9, 28, 4);
      ctx.fillRect(-14, 5, 28, 4);
      ctx.restore();
    }
    // Smoke puffs.
    for (const s of race.smoke) {
      ctx.fillStyle = `rgba(230,228,220,${0.35 * s.life})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size * (1.6 - s.life * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
    // Cars, rivals first so the player paints on top.
    for (let i = race.cars.length - 1; i >= 0; i--) drawCar(ctx, race.cars[i]);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  function panel(x, y, w, h) {
    ctx.fillStyle = PALETTE.hudPanel;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
  }

  function text(str, x, y, size, color, weight = 700, align = 'left') {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(str, x, y);
  }

  function drawMinimap(race, W) {
    const mw = 216;
    const mh = 148;
    const x0 = W - mw - 16;
    const y0 = 16;
    panel(x0, y0, mw, mh);
    const sx = (mw - 24) / worldW;
    const sy = (mh - 24) / worldH;
    const s = Math.min(sx, sy);
    const ox = x0 + (mw - worldW * s) / 2;
    const oy = y0 + (mh - worldH * s) / 2;
    ctx.beginPath();
    race.track.samples.forEach((pt, i) => {
      const px = ox + pt.x * s;
      const py = oy + pt.y * s;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.strokeStyle = '#e8e4d8';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = PALETTE.asphalt;
    ctx.lineWidth = 3;
    ctx.stroke();
    for (const car of race.cars) {
      ctx.fillStyle = car.def.color;
      ctx.beginPath();
      ctx.arc(ox + car.x * s, oy + car.y * s, car === race.cars[PLAYER_INDEX] ? 6 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      if (car === race.cars[PLAYER_INDEX]) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  }

  function drawHud(race, position) {
    const W = canvas.width;
    const H = canvas.height;
    const player = race.cars[PLAYER_INDEX];
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const u = dpr; // HUD sizes are in device px; keep them big and readable.

    // Lap + position, top left.
    panel(16, 16, 300 * u, 108 * u);
    text(`LAP ${Math.min(player.lap, LAPS)}/${LAPS}`, 32, 58 * u, 34 * u, PALETTE.hudText, 800);
    text(`P${position}`, 32, 100 * u, 34 * u, PALETTE.hudAccent, 800);
    text(formatTime(race.raceMs), 300, 58 * u, 22 * u, '#cfd3da', 600, 'right');
    text(`BEST ${formatTime(player.bestLapMs)}`, 300, 100 * u, 20 * u, '#cfd3da', 600, 'right');

    // Speed, bottom right.
    panel(W - 230 * u, H - 118 * u, 214 * u, 102 * u);
    text(String(player.kmh), W - 76 * u, H - 44 * u, 58 * u, PALETTE.hudText, 800, 'right');
    text('km/h', W - 30 * u, H - 44 * u, 20 * u, '#cfd3da', 600, 'right');
    const barW = 182 * u;
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(W - 214 * u, H - 32 * u, barW, 8 * u);
    ctx.fillStyle = player.kmh > 185 ? '#ff5d5d' : PALETTE.hudAccent;
    ctx.fillRect(W - 214 * u, H - 32 * u, barW * Math.min(1, player.kmh / 210), 8 * u);

    // Lap progress bar, bottom centre.
    const pw = Math.min(520 * u, W * 0.42);
    const px = (W - pw) / 2;
    const py = H - 34 * u;
    ctx.fillStyle = 'rgba(12,14,20,0.6)';
    ctx.fillRect(px, py, pw, 10 * u);
    ctx.fillStyle = PALETTE.hudAccent;
    ctx.fillRect(px, py, pw * Math.min(1, player.progress / (race.track.length * LAPS)), 10 * u);
    text('RACE PROGRESS', px, py - 8 * u, 13 * u, '#cfd3da', 600);

    // Off-track warning.
    if (player.offTrack && race.phase === 'racing') {
      text('OFF TRACK — SLOWING', W / 2, 120 * u, 26 * u, '#ff8a5d', 800, 'center');
    }
    // Lap / GO flash message.
    if (race.messageMs > 0 && race.message) {
      const a = Math.min(1, race.messageMs / 600);
      ctx.globalAlpha = a;
      text(race.message, W / 2, H * 0.32, 44 * u, PALETTE.hudAccent, 800, 'center');
      ctx.globalAlpha = 1;
    }
    // Controls hint, bottom left (kept short so it never meets the progress bar).
    text('WASD drive · SPACE drift · P pause · R restart', 16, H - 16, 14 * u, 'rgba(245,242,232,0.75)', 600);

    drawMinimap(race, W);
  }

  function drawCountdown(race) {
    const W = canvas.width;
    const H = canvas.height;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const n = Math.ceil(race.countdownMs / 1000);
    ctx.fillStyle = 'rgba(10,10,14,0.35)';
    ctx.fillRect(0, 0, W, H);
    text(n > 0 ? String(n) : 'GO!', W / 2, H * 0.42, 150 * dpr, n > 0 ? PALETTE.hudAccent : '#7dff8a', 800, 'center');
    text('CINDER LOOP · 3 LAPS', W / 2, H * 0.42 + 70 * dpr, 30 * dpr, PALETTE.hudText, 700, 'center');
    text('First to the chequered line wins — brake early for the hairpin.', W / 2, H * 0.42 + 112 * dpr, 20 * dpr, '#cfd3da', 600, 'center');
  }

  function drawTitle(race) {
    const W = canvas.width;
    const H = canvas.height;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    drawWorld(race);
    ctx.fillStyle = 'rgba(8,8,12,0.55)';
    ctx.fillRect(0, 0, W, H);
    text('DUSKLINE GP', W / 2, H * 0.34, 96 * dpr, PALETTE.hudAccent, 800, 'center');
    text('CINDER LOOP · 3 LAPS · 4 CARS', W / 2, H * 0.34 + 56 * dpr, 28 * dpr, PALETTE.hudText, 700, 'center');
    text('VEX-9 vs KORA, BRYN and MISO — out-brake them into the hairpin,', W / 2, H * 0.52, 22 * dpr, '#e8e4d8', 600, 'center');
    text('drift the carousel, and hold the lead to the chequered line.', W / 2, H * 0.52 + 32 * dpr, 22 * dpr, '#e8e4d8', 600, 'center');
    text('WASD / ARROW KEYS TO DRIVE · SPACE TO DRIFT', W / 2, H * 0.66, 20 * dpr, PALETTE.hudAccent, 700, 'center');
    text('Press ENTER or click to race', W / 2, H * 0.74, 24 * dpr, PALETTE.hudText, 700, 'center');
  }

  function drawResults(race) {
    const W = canvas.width;
    const H = canvas.height;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    drawWorld(race);
    ctx.fillStyle = 'rgba(8,8,12,0.62)';
    ctx.fillRect(0, 0, W, H);
    const pos = race.results.findIndex((r) => r.you) + 1;
    text(pos === 1 ? 'YOU WIN THE CINDER LOOP!' : `P${pos} — RACE OVER`, W / 2, H * 0.24, 52 * dpr, pos === 1 ? PALETTE.hudAccent : PALETTE.hudText, 800, 'center');
    const bw = 560 * dpr;
    const bx = (W - bw) / 2;
    let y = H * 0.32;
    panel(bx, y - 34 * dpr, bw, (race.results.length + 1) * 44 * dpr + 20 * dpr);
    text('PLACE', bx + 24 * dpr, y, 18 * dpr, '#cfd3da', 700);
    text('DRIVER', bx + 120 * dpr, y, 18 * dpr, '#cfd3da', 700);
    text('TIME', bx + 330 * dpr, y, 18 * dpr, '#cfd3da', 700);
    text('BEST LAP', bx + 470 * dpr, y, 18 * dpr, '#cfd3da', 700);
    y += 44 * dpr;
    for (const r of race.results) {
      ctx.fillStyle = r.color;
      ctx.beginPath();
      ctx.arc(bx + 34 * dpr, y - 7 * dpr, 9 * dpr, 0, Math.PI * 2);
      ctx.fill();
      text(`P${r.place}`, bx + 56 * dpr, y, 22 * dpr, r.you ? PALETTE.hudAccent : PALETTE.hudText, r.you ? 800 : 600);
      text(r.name + (r.you ? '  (YOU)' : ''), bx + 120 * dpr, y, 22 * dpr, r.you ? PALETTE.hudAccent : PALETTE.hudText, r.you ? 800 : 600);
      text(r.time, bx + 330 * dpr, y, 22 * dpr, PALETTE.hudText, 600);
      text(r.best, bx + 470 * dpr, y, 22 * dpr, PALETTE.hudText, 600);
      y += 44 * dpr;
    }
    text('Press R to race again', W / 2, H * 0.86, 24 * dpr, PALETTE.hudText, 700, 'center');
  }

  return {
    draw(race, screen, position) {
      if (screen === SCREEN_TITLE) { drawTitle(race); return; }
      if (screen === SCREEN_OVER) { drawResults(race); return; }
      drawWorld(race);
      drawHud(race, position);
      if (race.phase === 'countdown') drawCountdown(race);
    },
  };
}
