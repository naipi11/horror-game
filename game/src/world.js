// world.js — building the house: 144 named rooms, interior doors, furniture,
// twelve memory shards, thirty-six spare cells, and a perimeter with no gaps.
//
// Pure module (no DOM): the Node logic test imports buildWorld and counts things —
// rooms, unique names, shards, and exits. The exit count is not a label: buildWorld
// records every gap it cuts in an outer wall in world.outerGaps, and it cuts none.
// Interior walls get exactly one door each; the outside of the house is solid.

import {
  BATTERY_PICKUPS, DOOR_W, FURNITURE, GRID_COLS, GRID_ROWS, ROOM_COUNT,
  ROOM_H, ROOM_TYPES, ROOM_W, SHARD_COUNT, WALL, WORLD_H, WORLD_W,
  makeRng, roomName, roomSuffix,
} from './data.js';

export const START_COL = 5;
export const START_ROW = 5;
export const START_ROOM = START_ROW * GRID_COLS + START_COL;

// Anchor slots inside a room, as fractions of room size, roughly where furniture
// would stand: against walls and in corners, leaving the middle to walk through.
// Doors sit mid-wall, so slots keep clear of the wall centres.
const FURNITURE_SLOTS = [
  { fx: 0.24, fy: 0.2 }, { fx: 0.76, fy: 0.2 },
  { fx: 0.24, fy: 0.8 }, { fx: 0.76, fy: 0.8 },
  { fx: 0.14, fy: 0.5 }, { fx: 0.86, fy: 0.5 },
  { fx: 0.5, fy: 0.16 }, { fx: 0.5, fy: 0.84 },
];

function shuffled(rng, list) {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// One wall run along a grid line, split into solid AABB pieces around an optional
// door gap. `gapAt` is the door centre along the run, or null for a solid run —
// which is what every outer wall gets. That null is the whole "0 exits" promise.
function wallRun(pieces, vertical, linePos, from, to, gapAt) {
  const half = WALL / 2;
  const spans = gapAt === null
    ? [[from, to]]
    : [[from, gapAt - DOOR_W / 2], [gapAt + DOOR_W / 2, to]];
  for (const [a, b] of spans) {
    if (b - a < 2) continue;
    if (vertical) pieces.push({ x: linePos - half, y: a, w: WALL, h: b - a });
    else pieces.push({ x: a, y: linePos - half, w: b - a, h: WALL });
  }
}

function buildRooms(rng) {
  const rooms = [];
  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      const index = row * GRID_COLS + col;
      const suffix = roomSuffix(index);
      rooms.push({
        index,
        col,
        row,
        name: roomName(index),
        suffix,
        type: ROOM_TYPES[suffix],
        x: col * ROOM_W,
        y: row * ROOM_H,
        w: ROOM_W,
        h: ROOM_H,
        cx: col * ROOM_W + ROOM_W / 2,
        cy: row * ROOM_H + ROOM_H / 2,
        // Per-room decoration seeds so render.js can vary stains, webs and wear
        // without consuming the build RNG in frame order.
        decorSeed: Math.floor(rng() * 1e9),
        wear: rng(), // 0 lived-in, 1 long abandoned
      });
    }
  }
  return rooms;
}

function buildWallsAndDoors(rng) {
  const walls = [];
  const doors = [];
  const outerGaps = []; // every gap cut in the perimeter. Stays empty: 0 exits.

  // Vertical grid lines, west to east. Lines 0 and 12 are the outside of the house.
  for (let c = 0; c <= GRID_COLS; c++) {
    const x = c * ROOM_W;
    const outer = c === 0 || c === GRID_COLS;
    for (let r = 0; r < GRID_ROWS; r++) {
      const from = r * ROOM_H;
      const to = from + ROOM_H;
      let gapAt = null;
      if (!outer) {
        gapAt = from + ROOM_H * (0.34 + rng() * 0.32);
        doors.push({
          x, y: gapAt, vertical: true,
          between: [r * GRID_COLS + (c - 1), r * GRID_COLS + c],
        });
      }
      wallRun(walls, true, x, from, to, gapAt);
    }
  }

  // Horizontal grid lines, north to south. Lines 0 and 12 are the outside too.
  for (let r = 0; r <= GRID_ROWS; r++) {
    const y = r * ROOM_H;
    const outer = r === 0 || r === GRID_ROWS;
    for (let c = 0; c < GRID_COLS; c++) {
      const from = c * ROOM_W;
      const to = from + ROOM_W;
      let gapAt = null;
      if (!outer) {
        gapAt = from + ROOM_W * (0.34 + rng() * 0.32);
        doors.push({
          x: gapAt, y, vertical: false,
          between: [(r - 1) * GRID_COLS + c, r * GRID_COLS + c],
        });
      }
      wallRun(walls, false, y, from, to, gapAt);
    }
  }

  return { walls, doors, outerGaps };
}

function furnishRoom(rng, room) {
  const pieces = [];
  const slots = shuffled(rng, FURNITURE_SLOTS);
  const kinds = room.type.furniture;
  for (let i = 0; i < kinds.length; i++) {
    const kind = kinds[i];
    const spec = FURNITURE[kind];
    const slot = kind === 'rug' ? { fx: 0.5, fy: 0.52 } : slots[i % slots.length];
    // Tall pieces against a side wall turn sideways, like real furniture would.
    const sideways = (slot.fx < 0.2 || slot.fx > 0.8) && spec.w > spec.h * 1.6;
    const w = sideways ? spec.h : spec.w;
    const h = sideways ? spec.w : spec.h;
    const jitterX = (rng() - 0.5) * 26;
    const jitterY = (rng() - 0.5) * 20;
    const cx = room.x + slot.fx * ROOM_W + jitterX;
    const cy = room.y + slot.fy * ROOM_H + jitterY;
    pieces.push({
      kind,
      room: room.index,
      x: cx - w / 2,
      y: cy - h / 2,
      w,
      h,
      cx,
      cy,
      solid: spec.solid,
      sideways,
      flipped: rng() < 0.5,
      phase: rng() * Math.PI * 2,
    });
  }
  return pieces;
}

function pointInRect(x, y, rect, pad = 0) {
  return x > rect.x - pad && x < rect.x + rect.w + pad &&
         y > rect.y - pad && y < rect.y + rect.h + pad;
}

// A floor point inside a room that is not buried in solid furniture, so every
// pickup can actually be reached and seen.
function freePointInRoom(rng, room, furniture, pad = 46) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const x = room.x + 70 + rng() * (ROOM_W - 140);
    const y = room.y + 64 + rng() * (ROOM_H - 128);
    const buried = furniture.some(
      (f) => f.room === room.index && f.solid && pointInRect(x, y, f, pad),
    );
    if (!buried) return { x, y };
  }
  return { x: room.cx, y: room.cy };
}

function placeShards(rng, rooms, furniture) {
  // Exactly one shard per row of the house: 12 rows, 12 memories. The column is
  // seeded, so the hunt crosses the whole grid instead of camping one corner.
  const shards = [];
  for (let row = 0; row < GRID_ROWS; row++) {
    const col = Math.floor(rng() * GRID_COLS);
    const room = rooms[row * GRID_COLS + col];
    const spot = freePointInRoom(rng, room, furniture, 52);
    shards.push({
      id: row,
      row,
      room: room.index,
      x: spot.x,
      y: spot.y,
      taken: false,
      phase: rng() * Math.PI * 2,
    });
  }
  return shards;
}

function placeBatteries(rng, rooms, furniture) {
  const candidates = shuffled(
    rng,
    rooms.map((r) => r.index).filter((i) => i !== START_ROOM),
  );
  const batteries = [];
  for (let i = 0; i < BATTERY_PICKUPS; i++) {
    const room = rooms[candidates[i]];
    const spot = freePointInRoom(rng, room, furniture, 34);
    batteries.push({
      id: i,
      room: room.index,
      x: spot.x,
      y: spot.y,
      taken: false,
      phase: rng() * Math.PI * 2,
    });
  }
  return batteries;
}

// Build the whole house from a seed. Same seed, same rooms, same Tenant haunts.
export function buildWorld(seed) {
  const rng = makeRng(seed);
  const rooms = buildRooms(rng);
  const { walls, doors, outerGaps } = buildWallsAndDoors(rng);
  const furniture = [];
  for (const room of rooms) furniture.push(...furnishRoom(rng, room));
  const shards = placeShards(rng, rooms, furniture);
  const batteries = placeBatteries(rng, rooms, furniture);

  const startRoom = rooms[START_ROOM];
  return {
    seed,
    rooms,
    walls,
    doors,
    outerGaps,
    furniture,
    shards,
    batteries,
    start: { x: startRoom.cx, y: startRoom.cy + 40, room: START_ROOM },
    // The waking bell hangs in the room you start in. It only rings true once all
    // twelve memories are back; until then it is just furniture that watches.
    bell: { x: startRoom.cx, y: startRoom.y + 86, room: START_ROOM },
    tenantSpawn: { x: rooms[GRID_COLS - 1].cx, y: rooms[GRID_COLS - 1].cy },
  };
}

// The headline number, counted from the built geometry rather than asserted.
export function countExits(world) {
  return world.outerGaps.length;
}

export function roomIndexAt(x, y) {
  const col = Math.min(GRID_COLS - 1, Math.max(0, Math.floor(x / ROOM_W)));
  const row = Math.min(GRID_ROWS - 1, Math.max(0, Math.floor(y / ROOM_H)));
  return row * GRID_COLS + col;
}

export function roomAt(world, x, y) {
  return world.rooms[roomIndexAt(x, y)];
}

// Rooms overlapping a view rectangle, for rendering only what the camera can see.
export function roomsInView(world, vx, vy, vw, vh) {
  const c0 = Math.max(0, Math.floor(vx / ROOM_W));
  const c1 = Math.min(GRID_COLS - 1, Math.floor((vx + vw) / ROOM_W));
  const r0 = Math.max(0, Math.floor(vy / ROOM_H));
  const r1 = Math.min(GRID_ROWS - 1, Math.floor((vy + vh) / ROOM_H));
  const found = [];
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) found.push(world.rooms[r * GRID_COLS + c]);
  }
  return found;
}

export function furnitureInRooms(world, roomIndices) {
  const wanted = new Set(roomIndices);
  return world.furniture.filter((f) => wanted.has(f.room));
}

// Solid AABBs near a point: the walls (few hundred, scanned whole) plus the solid
// furniture of the room the point is in and its neighbours.
export function solidsNear(world, x, y) {
  const index = roomIndexAt(x, y);
  const col = index % GRID_COLS;
  const row = Math.floor(index / GRID_COLS);
  const near = new Set();
  for (let r = row - 1; r <= row + 1; r++) {
    for (let c = col - 1; c <= col + 1; c++) {
      if (r >= 0 && r < GRID_ROWS && c >= 0 && c < GRID_COLS) {
        near.add(r * GRID_COLS + c);
      }
    }
  }
  const solids = world.walls.slice();
  for (const f of world.furniture) {
    if (f.solid && near.has(f.room)) solids.push(f);
  }
  return solids;
}

// Move a circle by (dx, dy), resolving against solid AABBs one axis at a time so
// sliding along a wall feels like sliding, not sticking. Mutates and returns pos.
export function moveCircle(world, pos, dx, dy, radius) {
  const solids = solidsNear(world, pos.x, pos.y);

  pos.x += dx;
  for (const s of solids) {
    if (pointInRect(pos.x, pos.y, s, radius)) {
      pos.x = dx > 0 ? s.x - radius : s.x + s.w + radius;
    }
  }

  pos.y += dy;
  for (const s of solids) {
    if (pointInRect(pos.x, pos.y, s, radius)) {
      pos.y = dy > 0 ? s.y - radius : s.y + s.h + radius;
    }
  }

  // The perimeter has no gaps, but belt and braces: nobody leaves the house.
  pos.x = Math.min(WORLD_W - WALL - radius, Math.max(WALL + radius, pos.x));
  pos.y = Math.min(WORLD_H - WALL - radius, Math.max(WALL + radius, pos.y));
  return pos;
}

export function isFreePoint(world, x, y, radius) {
  if (x < WALL + radius || y < WALL + radius) return false;
  if (x > WORLD_W - WALL - radius || y > WORLD_H - WALL - radius) return false;
  return !solidsNear(world, x, y).some((s) => pointInRect(x, y, s, radius));
}

// Sanity checks the logic test and the title screen both rely on, in one place.
export function worldFacts(world) {
  return {
    rooms: world.rooms.length,
    uniqueNames: new Set(world.rooms.map((r) => r.name)).size,
    shards: world.shards.length,
    shardRows: new Set(world.shards.map((s) => s.row)).size,
    batteries: world.batteries.length,
    interiorDoors: world.doors.length,
    exits: countExits(world),
    expectedRooms: ROOM_COUNT,
    expectedShards: SHARD_COUNT,
  };
}
