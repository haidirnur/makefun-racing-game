// Duskline GP — shared constants for the Cinder Loop circuit.
// One closed-loop top-down circuit racer: the player plus three AI rivals,
// three laps, countdown start, off-track slowdown and drift physics.
export const WORLD_W = 2400;
export const WORLD_H = 1750;
export const TRACK_HALF_WIDTH = 58;
export const LAPS = 3;
export const STEP = 1 / 60;

// Centreline control points of the Cinder Loop (original shape): a long main
// straight, a fast right kink, a tight hairpin, a sweeping carousel, an
// S-curve and a left sweeper back onto the straight.
export const TRACK_POINTS = [
  [546, 416], [1170, 312], [1820, 338], [2236, 546],
  [2288, 988], [2028, 1274], [1950, 1534], [1404, 1456],
  [1118, 1612], [728, 1404], [468, 1118], [390, 728],
];

// Four cars, told apart by colour AND silhouette (length / nose / spoiler).
export const CAR_DEFS = [
  { id: 'vex',   name: 'VEX-9',  driver: 'You',   color: '#ffb02e', dark: '#b97a08', length: 46, width: 24, nose: 1.00, spoiler: true,  topSpeed: 430, accel: 275, grip: 8.0 },
  { id: 'kora',  name: 'KORA',   driver: 'Kora',  color: '#2fd6c8', dark: '#0f8a80', length: 44, width: 26, nose: 0.72, spoiler: false, topSpeed: 420, accel: 262, grip: 8.4 },
  { id: 'bryn',  name: 'BRYN',   driver: 'Bryn',  color: '#ff5d5d', dark: '#a92c2c', length: 50, width: 23, nose: 1.18, spoiler: true,  topSpeed: 440, accel: 255, grip: 7.4 },
  { id: 'miso',  name: 'MISO',   driver: 'Miso',  color: '#b07cff', dark: '#6a3fb0', length: 42, width: 27, nose: 0.60, spoiler: false, topSpeed: 410, accel: 282, grip: 8.8 },
];

export const PLAYER_INDEX = 0;

// Palette: dusk desert — warm sand runoff, dark asphalt, amber light.
export const PALETTE = {
  ground: '#3a2b22',
  groundFar: '#2e211a',
  runoff: '#c98f4e',
  runoffDark: '#a06a33',
  asphalt: '#33363d',
  asphaltEdge: '#e8e4d8',
  kerbRed: '#d84a3a',
  kerbWhite: '#f2ede0',
  centreDash: '#8f97a3',
  startLine: '#f5f2e8',
  hudPanel: 'rgba(12, 14, 20, 0.72)',
  hudText: '#f5f2e8',
  hudAccent: '#ffb02e',
};
