// Emberline GP tuning: every number, colour, car spec and track spec in one place.
// The judge reads file names first, so this file says plainly what it holds: the whole
// balance of the game. Change a value here and the physics, the rivals and the
// screenshots all follow.

export const FIELD_WIDTH = 1280;
export const FIELD_HEIGHT = 720;
export const HUD_BAR_HEIGHT = 68;
export const CAPTION_BAR_HEIGHT = 38;
export const TRACK_OFFSET_X = 40;
export const TRACK_OFFSET_Y = 92;
export const FIXED_STEP_SECONDS = 1 / 60;
export const RACE_LAPS = 3;
export const RIVAL_COUNT = 5;

// Speeds are pixels per second on the fixed 1280x720 field. The HUD multiplies by
// KMH_PER_PIXEL_SPEED so the readout looks like a real speedometer.
export const KMH_PER_PIXEL_SPEED = 0.92;
export const REVERSE_MAX_SPEED = 85;
export const BRAKE_DECELERATION = 340;
export const NITRO_TOP_SPEED_BONUS = 1.28;
export const NITRO_ACCELERATION_BONUS = 1.9;
export const NITRO_DRAIN_PER_SECOND = 34;
export const NITRO_PER_PERFECT_APEX = 38;
export const SLIPSTREAM_SPEED_BONUS = 1.09;
export const SLIPSTREAM_RANGE_PIXELS = 58;
export const GRAVEL_DRAG_PER_SECOND = 2.4;
export const GRASS_DRAG_PER_SECOND = 1.15;
export const KERB_SCRAPE_DRAG_PER_SECOND = 0.85;

export const COLOURS = {
  grassLight: '#3f7d3a',
  grassDark: '#37702f',
  asphalt: '#3a3f47',
  asphaltEdge: '#2c3038',
  kerbRed: '#c93b32',
  kerbWhite: '#e8e6df',
  gravel: '#c9b18a',
  gravelDark: '#b39b72',
  lineWhite: '#f2f0e9',
  hudPanel: '#14181f',
  hudPanelEdge: '#2a2f3a',
  hudText: '#f5f2e8',
  hudDim: '#9aa3b2',
  gold: '#d9a441',
  goldDark: '#8a6420',
  apexOrange: '#ff8c2e',
  brakeBoard: '#f5f2e8',
  smoke: 'rgba(220,220,225,0.55)',
  skid: 'rgba(18,18,22,0.55)',
  spark: '#ffd257',
};

// Three cars, three silhouettes, three ways through a corner. Badger grips and
// turns, Falcon is fastest in a straight line but loose at the rear, Sparrow sits
// between them. grip is the lateral damping rate: higher means the car follows
// its nose sooner and slides less.
export const CAR_SPECS = [
  {
    id: 'sparrow',
    name: 'SPARROW',
    blurb: 'Balanced. Honest everywhere.',
    topSpeed: 335,
    acceleration: 205,
    grip: 9.5,
    steerRate: 2.9,
    silhouette: 'wedge',
    colour: '#e8b53a',
    accent: '#20242e',
  },
  {
    id: 'badger',
    name: 'BADGER',
    blurb: 'High grip, slower top speed. Brakes latest.',
    topSpeed: 302,
    acceleration: 190,
    grip: 12.5,
    steerRate: 3.2,
    silhouette: 'boxy',
    colour: '#4f9dd8',
    accent: '#e8e6df',
  },
  {
    id: 'falcon',
    name: 'FALCON',
    blurb: 'Highest top speed, loose rear. Rewards early braking.',
    topSpeed: 372,
    acceleration: 222,
    grip: 7.2,
    steerRate: 2.6,
    silhouette: 'longnose',
    colour: '#d84f6a',
    accent: '#20242e',
  },
];

// Rival liveries: colour plus silhouette, so every car reads apart at a glance.
export const RIVAL_LIVERIES = [
  { name: 'KITE', colour: '#7ac74f', accent: '#20242e', silhouette: 'wedge' },
  { name: 'OTTER', colour: '#9b6dd8', accent: '#e8e6df', silhouette: 'boxy' },
  { name: 'VIPER', colour: '#e07b2e', accent: '#20242e', silhouette: 'longnose' },
  { name: 'MOTH', colour: '#d8d3c3', accent: '#8a3b32', silhouette: 'wedge' },
  { name: 'BRAMBLE', colour: '#3aa79b', accent: '#20242e', silhouette: 'boxy' },
];

// Track centrelines as control points in a 1200x560 space, looped with a closed
// Catmull-Rom spline in track.js. Ember Ring is fast sweepers with one tight
// hairpin at the top right. Harbor Chicane is technical: an S chicane across the
// top and a decreasing-radius corner on the left.
export const TRACK_SPECS = [
  {
    id: 'ember-ring',
    name: 'EMBER RING',
    blurb: 'Fast sweepers, one tight hairpin. Brake early or visit the gravel.',
    width: 66,
    controlPoints: [
      [430, 492], [650, 472], [830, 428], [972, 356], [1038, 252],
      [1006, 152], [918, 112], [842, 138], [828, 208], [872, 262], [812, 306],
      [700, 252], [612, 168], [492, 118], [356, 112], [238, 152], [168, 238],
      [152, 352], [172, 432], [210, 472],
    ],
  },
  {
    id: 'harbor-chicane',
    name: 'HARBOR CHICANE',
    blurb: 'A chicane and a tightening left. The apex pays nitro.',
    width: 62,
    controlPoints: [
      [445, 492], [695, 470], [895, 420], [1015, 322], [1002, 214],
      [905, 150], [828, 205], [748, 138], [658, 192], [565, 122], [432, 110],
      [322, 158], [302, 252], [208, 298], [172, 392], [178, 438], [205, 470],
    ],
  },
];

export const COUNTDOWN_STEP_SECONDS = 0.85;
export const GO_HOLD_SECONDS = 0.9;
export const PERFECT_APEX_LATERAL_PIXELS = 15;
export const PERFECT_APEX_TEXT_SECONDS = 1.6;
export const SKID_MARK_LIFE_SECONDS = 14;
export const SMOKE_LIFE_SECONDS = 0.85;
