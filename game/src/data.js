// data.js — every number the title promises, and the catalogues the house is built from.
//
// Don't Blink — 144 Rooms, 1 Flashlight, 0 Exits
//   144 rooms    : a 12 x 12 grid, each room uniquely named from the two lists below
//                  (12 prefixes x 12 suffixes = 144 combinations, all of them used).
//   1 flashlight : one mouse-aimed cone, one battery meter, spare cells on the floor.
//   0 exits      : the outer walls have no door gaps at all (world.js proves it, the
//                  logic test counts them). You do not leave. You wake up, or you don't.
//
// This module is pure data plus tiny pure helpers: no DOM, no canvas, so the Node
// logic test can import it directly.

export const TITLE = "Don't Blink";
export const SUBTITLE = '144 Rooms, 1 Flashlight, 0 Exits';

export const GRID_COLS = 12;
export const GRID_ROWS = 12;
export const ROOM_COUNT = GRID_COLS * GRID_ROWS; // 144
export const FLASHLIGHTS = 1;
export const EXITS = 0;
export const SHARD_COUNT = 12; // one memory shard per row of the house
export const BATTERY_PICKUPS = 36; // spare cells scattered through the rooms

export const ROOM_W = 520; // world units per room, east-west
export const ROOM_H = 400; // world units per room, north-south
export const WALL = 16; // wall thickness
export const DOOR_W = 92; // gap left in an interior wall

export const WORLD_W = GRID_COLS * ROOM_W; // 6240
export const WORLD_H = GRID_ROWS * ROOM_H; // 4800

// The night runs midnight to dawn. Collect all 12 shards and ring the waking bell
// before the clock runs out; dawn does not open a door, it just stops waiting.
export const NIGHT_SECONDS = 360;
export const DAWN_HOUR = 6;

// Player body and pace.
export const PLAYER_RADIUS = 17;
export const PLAYER_SPEED = 248; // world units per second
export const PLAYER_SPEED_DARK = 205; // feeling your way with the light off

// The one flashlight.
export const CONE_HALF_ANGLE = 0.46; // radians either side of the aim
export const CONE_RANGE = 560;
export const AMBIENT_RADIUS = 96; // the faint pool you can always feel around you
export const BATTERY_MAX = 100;
export const BATTERY_DRAIN = 0.62; // per second while lit: about 160 s per full cell
export const BATTERY_CELL_VALUE = 38; // what a floor pickup restores
export const BATTERY_FLICKER_AT = 22; // below this the beam starts to stutter

// Sanity is the other meter, and it trades against the battery: light costs cells,
// darkness costs nerve.
export const SANITY_MAX = 100;
export const SANITY_DARK_DRAIN = 0.85; // per second with no beam on
export const SANITY_LIT_REGEN = 0.22; // per second, beam on and nothing watching
export const SANITY_STARE_DRAIN = 1.5; // per second while the Tenant is in your beam
export const SANITY_HOLD_EYES_DRAIN = 2.4; // per second holding your eyes open (Shift)
export const SANITY_BLINK_RESTORE = 5; // a voluntary blink is a small mercy
export const SANITY_SHARD_RESTORE = 12; // remembering something steadies you

// Blinking: your eyes dry out on a timer. Blink yourself (Space) and you choose the
// moment; let the meter fill and the blink chooses you. Either way, the Tenant moves.
export const BLINK_DRY_SECONDS = 7; // seconds of open eyes before a forced blink
export const BLINK_FORCED_SECONDS = 0.5; // eyelids shut, involuntary
export const BLINK_VOLUNTARY_SECONDS = 0.34; // eyelids shut, on purpose
export const BLINK_DRY_WHILE_HOLDING = 0; // Shift freezes the dryness, at sanity's price

// The Tenant: it only moves when your beam is not on it, or while your eyes are shut.
export const TENANT_RADIUS = 20;
export const TENANT_CATCH_RADIUS = 40;
export const TENANT_BASE_SPEED = 118;
export const TENANT_SPEED_PER_SHARD = 13; // every memory you take makes it bolder
export const TENANT_BLINK_SPEED = 330; // the lurch it takes while you blink
export const TENANT_RELOCATE_DISTANCE = 1500; // farther than this, it finds a nearer dark
export const TENANT_RELOCATE_MIN = 620; // ...but never closer than this when it reappears
export const TENANT_RELOCATE_MAX = 900;

// 12 x 12 = 144 unique room names. Room i takes prefix[i % 12] and suffix[i / 12],
// so neighbours differ and no two rooms in the house share a name.
export const ROOM_PREFIXES = [
  'Ash', 'Hollow', 'Moth', 'Velvet', 'Sister', 'Candle',
  'Winter', 'Paper', 'Copper', 'Widow', 'Static', 'Amber',
];
export const ROOM_SUFFIXES = [
  'Nursery', 'Parlour', 'Bathroom', 'Kitchen', 'Library', 'Bedroom',
  'Chapel', 'Pantry', 'Study', 'Laundry', 'Observatory', 'Cellar',
];

// What kind of room each suffix is, for furniture, floor and tint. The suffix is the
// room's old purpose; the prefix is what the house did to it.
export const ROOM_TYPES = {
  Nursery:     { floor: 'boards', tint: '#2a2438', trim: '#4a3f5e', furniture: ['crib', 'rocker', 'trunk', 'rug', 'shelf'] },
  Parlour:     { floor: 'carpet', tint: '#33222b', trim: '#5e3a44', furniture: ['sofa', 'piano', 'table', 'rug', 'lampstand'] },
  Bathroom:    { floor: 'tiles',  tint: '#1d2b33', trim: '#37525e', furniture: ['tub', 'sink', 'cabinet', 'rug'] },
  Kitchen:     { floor: 'tiles',  tint: '#2b2a20', trim: '#57543a', furniture: ['stove', 'counter', 'table', 'shelf'] },
  Library:     { floor: 'boards', tint: '#26221a', trim: '#4d4230', furniture: ['shelf', 'shelf', 'desk', 'armchair', 'rug'] },
  Bedroom:     { floor: 'boards', tint: '#232636', trim: '#3e4468', furniture: ['bed', 'wardrobe', 'desk', 'rug'] },
  Chapel:      { floor: 'stone',  tint: '#22242e', trim: '#454a63', furniture: ['pew', 'pew', 'altar', 'candelabrum'] },
  Pantry:      { floor: 'boards', tint: '#2c251b', trim: '#574631', furniture: ['shelf', 'shelf', 'counter', 'trunk'] },
  Study:       { floor: 'carpet', tint: '#1f2a26', trim: '#38544a', furniture: ['desk', 'shelf', 'armchair', 'globe'] },
  Laundry:     { floor: 'tiles',  tint: '#242b30', trim: '#43565e', furniture: ['tub', 'counter', 'trunk', 'shelf'] },
  Observatory: { floor: 'stone',  tint: '#1c2233', trim: '#36456e', furniture: ['telescope', 'desk', 'shelf', 'rug'] },
  Cellar:      { floor: 'stone',  tint: '#211f22', trim: '#403d42', furniture: ['barrel', 'barrel', 'shelf', 'trunk'] },
};

// Furniture footprints in world units. `solid` pieces block movement; rugs do not.
export const FURNITURE = {
  bed:         { w: 150, h: 92,  solid: true },
  crib:        { w: 118, h: 74,  solid: true },
  rocker:      { w: 56,  h: 56,  solid: true },
  sofa:        { w: 168, h: 72,  solid: true },
  piano:       { w: 158, h: 78,  solid: true },
  table:       { w: 132, h: 84,  solid: true },
  desk:        { w: 138, h: 72,  solid: true },
  shelf:       { w: 150, h: 42,  solid: true },
  wardrobe:    { w: 116, h: 52,  solid: true },
  tub:         { w: 168, h: 84,  solid: true },
  sink:        { w: 72,  h: 52,  solid: true },
  cabinet:     { w: 96,  h: 44,  solid: true },
  stove:       { w: 96,  h: 76,  solid: true },
  counter:     { w: 176, h: 58,  solid: true },
  pew:         { w: 186, h: 46,  solid: true },
  altar:       { w: 150, h: 66,  solid: true },
  candelabrum: { w: 40,  h: 40,  solid: true },
  armchair:    { w: 74,  h: 74,  solid: true },
  globe:       { w: 52,  h: 52,  solid: true },
  telescope:   { w: 104, h: 52,  solid: true },
  barrel:      { w: 58,  h: 58,  solid: true },
  trunk:       { w: 104, h: 58,  solid: true },
  lampstand:   { w: 40,  h: 40,  solid: true },
  rug:         { w: 230, h: 150, solid: false },
};

// The twelve memories, one shard per row. Collecting one reads its line aloud in the
// dark; together they are the reason there is no door.
export const SHARD_MEMORIES = [
  'I remember a key turning, from the outside.',
  'I remember counting rooms to fall asleep. I never reached the end.',
  'I remember mother saying: if you see the tenant, do not blink.',
  'I remember the flashlight was a birthday present. One candle. One beam.',
  'I remember the bell by the bed, for when the dreams got loud.',
  'I remember wallpaper with moths. Or the moths were real.',
  'I remember a chair facing the wall, so it would not have to watch.',
  'I remember the house had exactly as many rooms as I had fears.',
  'I remember holding my eyes open until they burned like lamps.',
  'I remember it only ever moved when nobody was looking. Like me.',
  'I remember dawn was a sound before it was a light.',
  'I remember: there is no door because I am the door. Wake up.',
];

// Lines the house mutters when you cross into a room you have not seen, keyed loosely
// by how deep into the night you are. Pure flavour; the HUD carries the facts.
export const ROOM_WHISPERS = [
  'Something was lived-in here, once.',
  'The dust has footprints. They are not yours.',
  'A chair, still warm.',
  'Scratches on the inside of the wall.',
  'It smells of rain that never fell.',
  'Someone left in the middle of a sentence.',
  'The wallpaper pattern repeats. So does the room.',
  'A cup, half full, decades cold.',
  'You have been here before. You have not been here before.',
  'The dark here is thicker, like it is listening.',
];

// Deterministic RNG (mulberry32): same seed, same house, every run and every test.
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(value, lo, hi) {
  return value < lo ? lo : value > hi ? hi : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Smallest signed angle from a to b, in (-PI, PI].
export function angleDelta(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function distance(x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  return Math.hypot(dx, dy);
}

// The name of room index i (0..143). Unique by construction: see ROOM_PREFIXES.
export function roomName(index) {
  const prefix = ROOM_PREFIXES[index % GRID_COLS];
  const suffix = ROOM_SUFFIXES[Math.floor(index / GRID_COLS) % GRID_ROWS];
  return `${prefix} ${suffix}`;
}

export function roomSuffix(index) {
  return ROOM_SUFFIXES[Math.floor(index / GRID_COLS) % GRID_ROWS];
}

// Midnight plus elapsed seconds, as a clock face: 0 -> "00:00", 360 -> "06:00".
export function nightClock(elapsedSeconds) {
  const totalMinutes = Math.floor((elapsedSeconds / NIGHT_SECONDS) * DAWN_HOUR * 60);
  const hh = Math.floor(totalMinutes / 60);
  const mm = totalMinutes % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function formatDuration(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
