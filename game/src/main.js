// main.js — the night itself: input, the loop, pickups, endings, and the staged
// screenshot scenes (?shot=cover|hunt|map|end&seed=N) which pose the real game
// state — same world builder, same renderer, same HUD — for the entry's pictures.
//
// Don't Blink — 144 Rooms, 1 Flashlight, 0 Exits. Collect the 12 memory shards
// (one per row), ring the waking bell in the room you started in, before dawn.
// The Tenant moves only when your beam is off it or your eyes are shut, and your
// eyes dry out every seven seconds. That is the whole game, and it is enough.

import {
  BATTERY_FLICKER_AT, CONE_HALF_ANGLE, EXITS, FLASHLIGHTS, GRID_COLS,
  PLAYER_RADIUS, PLAYER_SPEED, PLAYER_SPEED_DARK, ROOM_COUNT, ROOM_WHISPERS,
  SHARD_COUNT, SHARD_MEMORIES, clamp, distance, makeRng,
} from './data.js';
import { buildWorld, countExits, moveCircle, roomAt } from './world.js';
import { createTenant, stepTenant } from './entity.js';
import {
  beamOn, collectCell, collectShardSteadiness, createNight, createVitals,
  eyelidClosure, eyesOpen, startBlink, toggleLight, updateNight, updateVitals,
} from './sim.js';
import { VIEW_H, VIEW_W, drawWorld } from './render.js';
import { drawDeath, drawEscape, drawHud, drawMap, drawPause, drawTitle } from './ui.js';
import { HouseAudio } from './audio.js';

const params = new URLSearchParams(location.search);
const baseSeed = Number.parseInt(params.get('seed') ?? '', 10) || 144144;
const shot = params.get('shot');

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');
const audio = new HouseAudio();

const BEST_KEY = 'dont-blink-best-v1';
function loadBest() {
  try {
    return JSON.parse(localStorage.getItem(BEST_KEY)) ?? { shards: 0, wakes: 0, fastestWake: null };
  } catch {
    return { shards: 0, wakes: 0, fastestWake: null };
  }
}
function saveBest(best) {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(best));
  } catch {
    // Private mode: the house forgets you. It does that anyway.
  }
}

const state = {
  mode: 'title', // title | playing | paused | dead | escaped
  world: null,
  player: { x: 0, y: 0, aim: -0.35, moving: false, walkPhase: 0 },
  tenant: null,
  vitals: createVitals(),
  night: createNight(),
  visited: new Set(),
  currentRoom: null,
  shardsCollected: 0,
  cam: { x: 0, y: 0 },
  time: 0,
  beamStrength: 1,
  message: null,
  mapOpen: false,
  muted: false,
  deathCause: null,
  best: loadBest(),
  pullTarget: null,
  rng: makeRng(baseSeed ^ 0x9e3779b9),
  runNumber: 0,
  frozen: false, // staged screenshot scenes hold still
  stepSoundTimer: 0,
  footstepTimer: 0,
};

function say(text, seconds = 4.2) {
  state.message = { text, until: state.time + seconds };
  statusLine.textContent = text;
}

function resetRun(seed) {
  state.world = buildWorld(seed);
  state.rng = makeRng(seed ^ 0x9e3779b9);
  state.player.x = state.world.start.x;
  state.player.y = state.world.start.y;
  state.player.aim = -0.35;
  state.player.moving = false;
  state.tenant = createTenant(state.world.tenantSpawn);
  state.vitals = createVitals();
  state.night = createNight();
  state.visited = new Set([state.world.start.room]);
  state.currentRoom = state.world.rooms[state.world.start.room];
  state.shardsCollected = 0;
  state.mapOpen = false;
  state.deathCause = null;
  state.message = null;
  snapCamera();
  updatePullTarget();
}

function snapCamera() {
  state.cam.x = clamp(state.player.x - VIEW_W / 2, 0, 6240 - VIEW_W);
  state.cam.y = clamp(state.player.y - VIEW_H / 2, 0, 4800 - VIEW_H);
}

function startNight() {
  audio.unlock();
  state.runNumber++;
  resetRun(baseSeed + (state.runNumber - 1) * 7919);
  state.mode = 'playing';
  say('144 rooms. One flashlight. No exits. Find the memories.', 5);
}

function recordBest(woke) {
  state.best.shards = Math.max(state.best.shards, state.shardsCollected);
  if (woke) {
    state.best.wakes++;
    if (!state.best.fastestWake || state.night.elapsed < state.best.fastestWake) {
      state.best.fastestWake = Math.round(state.night.elapsed);
    }
  }
  saveBest(state.best);
}

function die(cause) {
  if (state.mode !== 'playing') return;
  state.mode = 'dead';
  state.deathCause = cause;
  recordBest(false);
  audio.sting();
  statusLine.textContent = 'The Tenant found you.';
}

function wakeUp() {
  if (state.mode !== 'playing') return;
  state.mode = 'escaped';
  recordBest(true);
  audio.bellToll();
  audio.dawnChoir();
  statusLine.textContent = 'You woke up.';
}

function updatePullTarget() {
  const { player, world } = state;
  const roomOf = (x, y) => roomAt(world, x, y);
  const here = state.currentRoom;
  const roomsAway = (room) =>
    Math.abs(room.col - here.col) + Math.abs(room.row - here.row);
  if (state.shardsCollected >= SHARD_COUNT) {
    state.pullTarget = {
      kind: 'bell',
      angle: Math.atan2(world.bell.y - player.y, world.bell.x - player.x),
      rooms: roomsAway(roomOf(world.bell.x, world.bell.y)),
    };
    return;
  }
  let nearest = null;
  let nearestDist = Infinity;
  for (const shard of world.shards) {
    if (shard.taken) continue;
    const d = distance(player.x, player.y, shard.x, shard.y);
    if (d < nearestDist) {
      nearestDist = d;
      nearest = shard;
    }
  }
  state.pullTarget = nearest
    ? {
        kind: 'shard',
        angle: Math.atan2(nearest.y - player.y, nearest.x - player.x),
        rooms: roomsAway(world.rooms[nearest.room]),
      }
    : null;
}

// ---------------------------------------------------------------- input

const keys = new Set();
const mouse = { x: VIEW_W * 0.72, y: VIEW_H * 0.42, inside: true };

function fitCanvas() {
  const scale = Math.min(innerWidth / VIEW_W, innerHeight / VIEW_H);
  canvas.width = Math.round(VIEW_W * scale * devicePixelRatio);
  canvas.height = Math.round(VIEW_H * scale * devicePixelRatio);
  canvas.style.width = `${Math.round(VIEW_W * scale)}px`;
  canvas.style.height = `${Math.round(VIEW_H * scale)}px`;
}
addEventListener('resize', fitCanvas);
fitCanvas();

function toLogical(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * VIEW_W,
    y: ((event.clientY - rect.top) / rect.height) * VIEW_H,
  };
}

canvas.addEventListener('mousemove', (event) => {
  const p = toLogical(event);
  mouse.x = p.x;
  mouse.y = p.y;
  mouse.inside = true;
});
canvas.addEventListener('mousedown', () => {
  audio.unlock();
  if (state.mode === 'title' || state.mode === 'dead' || state.mode === 'escaped') {
    if (!state.frozen) startNight();
  }
});

addEventListener('keydown', (event) => {
  const code = event.code;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
    event.preventDefault();
  }
  if (event.repeat) return;
  keys.add(code);
  audio.unlock();
  if (state.frozen) return;

  if (code === 'Enter') {
    if (state.mode !== 'playing' && state.mode !== 'paused') startNight();
    return;
  }
  if (code === 'KeyN') {
    state.muted = audio.toggleMuted();
    return;
  }
  if (state.mode === 'playing') {
    if (code === 'Space') {
      if (startBlink(state.vitals, true)) audio.blink(false);
    } else if (code === 'KeyF') {
      const on = toggleLight(state.vitals);
      audio.torchClick(on);
      if (!on) say('Dark. It can walk now.', 2.4);
    } else if (code === 'KeyM') {
      state.mapOpen = !state.mapOpen;
    } else if (code === 'KeyP' || code === 'Escape') {
      state.mode = 'paused';
    }
  } else if (state.mode === 'paused' && (code === 'KeyP' || code === 'Escape' || code === 'Enter')) {
    state.mode = 'playing';
  }
});
addEventListener('keyup', (event) => keys.delete(event.code));
addEventListener('blur', () => keys.clear());

function moveInput() {
  let dx = 0;
  let dy = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) dx -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) dx += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) dy -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) dy += 1;
  const len = Math.hypot(dx, dy);
  return len > 0 ? { x: dx / len, y: dy / len } : { x: 0, y: 0 };
}

// ---------------------------------------------------------------- update

function collectPickups() {
  const { player, world } = state;
  for (const shard of world.shards) {
    if (shard.taken) continue;
    if (distance(player.x, player.y, shard.x, shard.y) < 44) {
      shard.taken = true;
      state.shardsCollected++;
      collectShardSteadiness(state.vitals);
      audio.shardPickup(shard.id);
      if (state.shardsCollected >= SHARD_COUNT) {
        say('All twelve. The bell is awake — go back to where you started.', 6);
      } else {
        say(SHARD_MEMORIES[shard.id], 5.2);
      }
      updatePullTarget();
    }
  }
  for (const cell of world.batteries) {
    if (cell.taken) continue;
    if (distance(player.x, player.y, cell.x, cell.y) < 38 && state.vitals.battery <= 94) {
      cell.taken = true;
      collectCell(state.vitals);
      audio.batteryPickup();
      say(`Spare cell. Battery ${Math.round(state.vitals.battery)}%.`, 2.2);
    }
  }
  if (state.shardsCollected >= SHARD_COUNT &&
      distance(player.x, player.y, world.bell.x, world.bell.y) < 62) {
    wakeUp();
  }
}

function updatePlaying(dt) {
  const { player, vitals, tenant, world } = state;

  // Aim: the beam follows the mouse, always.
  const aimX = state.cam.x + mouse.x;
  const aimY = state.cam.y + mouse.y;
  player.aim = Math.atan2(aimY - player.y, aimX - player.x);

  // Move: slower in the dark, feeling along the walls.
  const input = moveInput();
  const speed = beamOn(vitals) ? PLAYER_SPEED : PLAYER_SPEED_DARK;
  player.moving = input.x !== 0 || input.y !== 0;
  if (player.moving) {
    moveCircle(world, player, input.x * speed * dt, input.y * speed * dt, PLAYER_RADIUS);
    player.walkPhase += dt * 9;
    state.footstepTimer -= dt;
    if (state.footstepTimer <= 0) {
      state.footstepTimer = 0.34;
      audio.footstep(state.currentRoom.type.floor === 'boards');
    }
  }

  // Rooms: crossing a threshold is progress you can count, x/144.
  const room = roomAt(world, player.x, player.y);
  if (room.index !== state.currentRoom.index) {
    state.currentRoom = room;
    if (!state.visited.has(room.index)) {
      state.visited.add(room.index);
      if (state.visited.size % 12 === 0) {
        say(`${state.visited.size} of 144 rooms seen. Still no door.`, 3.4);
      } else if (state.rng() < 0.4) {
        say(ROOM_WHISPERS[Math.floor(state.rng() * ROOM_WHISPERS.length)], 3.2);
      }
    }
    updatePullTarget();
  }

  const tenantDist = distance(tenant.x, tenant.y, player.x, player.y);
  const events = updateVitals(vitals, dt, {
    holdingEyes: keys.has('ShiftLeft') || keys.has('ShiftRight'),
    tenantLit: tenant.lit,
    tenantNear: tenantDist < 300,
  });
  for (const event of events) {
    if (event === 'forced-blink') {
      audio.blink(true);
      say('Your eyes shut themselves.', 2);
    } else if (event === 'battery-dead') {
      say('The cell dies. The dark gets ideas.', 3.4);
      audio.torchClick(false);
    } else if (event === 'sanity-zero') {
      die('sanity');
    }
  }

  const nightEvents = updateNight(state.night, dt);
  if (nightEvents.includes('dawn')) die('dawn');

  const step = stepTenant(world, tenant, {
    player,
    aimAngle: player.aim,
    lightOn: beamOn(vitals),
    blinking: !eyesOpen(vitals),
    shards: state.shardsCollected,
    dt,
    now: state.time,
    rng: state.rng,
  });
  if (step.moved > 0 && step.distance < 560) {
    state.stepSoundTimer -= dt;
    if (state.stepSoundTimer <= 0) {
      state.stepSoundTimer = 0.5;
      audio.tenantStep(clamp(1 - step.distance / 560, 0, 1));
    }
  }
  if (step.relocated) say('Somewhere, a nearer dark. It found one.', 2.6);
  if (step.caught) die('caught');

  collectPickups();
  updatePullTarget();

  audio.updateHeartbeat(dt, step.distance);
  audio.setDread(clamp(
    (1 - step.distance / 700) * 0.7 + (1 - vitals.sanity / 100) * 0.5, 0, 1,
  ));
}

function updateCamera(dt) {
  const lookX = Math.cos(state.player.aim) * 56;
  const lookY = Math.sin(state.player.aim) * 40;
  const targetX = clamp(state.player.x + lookX - VIEW_W / 2, 0, 6240 - VIEW_W);
  const targetY = clamp(state.player.y + lookY - VIEW_H / 2, 0, 4800 - VIEW_H);
  const ease = Math.min(1, dt * 5.5);
  state.cam.x += (targetX - state.cam.x) * ease;
  state.cam.y += (targetY - state.cam.y) * ease;
}

// Beam strength folds the switch, a dying cell's stutter, the Tenant's nearness
// and your eyelids into one number the renderer can spend.
function computeBeamStrength() {
  if (!beamOn(state.vitals)) return 0;
  let strength = 1 - eyelidClosure(state.vitals);
  if (state.vitals.battery < BATTERY_FLICKER_AT) {
    const stutter = Math.sin(state.time * 47) * Math.sin(state.time * 13.7);
    strength *= stutter > 0.72 ? 0.25 : 0.82;
  }
  const tenantDist = distance(state.tenant.x, state.tenant.y, state.player.x, state.player.y);
  if (tenantDist < 240 && state.tenant.lit) {
    strength *= 0.86 + Math.sin(state.time * 31) * 0.1;
  }
  return clamp(strength, 0, 1);
}

// ---------------------------------------------------------------- staged shots
// Real state, posed: the same world, renderer and HUD a player sees, arranged so
// each screenshot reads at a glance. Frozen, so captures are deterministic.

function stageVisited(count) {
  const start = state.world.rooms[state.world.start.room];
  const byDistance = state.world.rooms
    .slice()
    .sort((a, b) =>
      (Math.abs(a.col - start.col) + Math.abs(a.row - start.row)) -
      (Math.abs(b.col - start.col) + Math.abs(b.row - start.row)));
  state.visited = new Set(byDistance.slice(0, count).map((r) => r.index));
  if (state.currentRoom) state.visited.add(state.currentRoom.index);
}

function stageShards(count) {
  state.world.shards.forEach((shard, i) => {
    shard.taken = i < count;
  });
  state.shardsCollected = count;
}

function placePlayerInRoom(index, dx = 0, dy = 0) {
  const room = state.world.rooms[index];
  state.player.x = room.cx + dx;
  state.player.y = room.cy + dy;
  state.currentRoom = room;
  state.visited.add(index);
  return room;
}

function placeTenantAt(angle, range) {
  state.tenant.x = state.player.x + Math.cos(angle) * range;
  state.tenant.y = state.player.y + Math.sin(angle) * range;
  state.tenant.seen = 0.9;
}

function stageShot(name) {
  resetRun(baseSeed);
  state.frozen = true;
  state.time = 12.34;

  if (name === 'cover') {
    // Title over the live house: beam east, Tenant half-seen at the cone's edge.
    state.mode = 'title';
    placePlayerInRoom(state.world.start.room, -60, 30);
    state.player.aim = -0.3;
    placeTenantAt(state.player.aim + CONE_HALF_ANGLE * 0.62, 348);
    state.tenant.lit = true;
    state.tenant.tremble = 4.2;
    state.vitals.battery = 76;
    state.vitals.sanity = 88;
    state.vitals.dryness = 0.34;
    state.night.elapsed = 96;
    stageVisited(41);
    stageShards(3);
    state.cam.x = state.player.x - 648;
    state.cam.y = state.player.y - 428;
  } else if (name === 'hunt') {
    // Mid-hunt in a chapel: cell dying, eyes dry, Tenant held in the beam, close.
    state.mode = 'playing';
    const chapel = state.world.rooms.find((r) => r.suffix === 'Chapel' && r.row === 6);
    placePlayerInRoom(chapel.index, -110, 96);
    state.player.aim = -0.52;
    placeTenantAt(state.player.aim + 0.06, 222);
    state.tenant.lit = true;
    state.tenant.seen = 1;
    state.tenant.tremble = 7.7;
    state.vitals.battery = 17;
    state.vitals.sanity = 41;
    state.vitals.dryness = 0.83;
    state.vitals.blinks = 29;
    state.vitals.forcedBlinks = 8;
    state.vitals.cellsUsed = 3;
    state.night.elapsed = 214;
    stageVisited(63);
    stageShards(7);
    say('It only moves when you blink.', 99);
    state.cam.x = state.player.x - 560;
    state.cam.y = state.player.y - 430;
  } else if (name === 'map') {
    state.mode = 'playing';
    state.mapOpen = true;
    const bathroom = state.world.rooms.find((r) => r.suffix === 'Bathroom' && r.row === 2);
    placePlayerInRoom(bathroom.index, 40, 20);
    state.player.aim = 0.5;
    placeTenantAt(2.6, 700);
    state.vitals.battery = 58;
    state.vitals.sanity = 67;
    state.vitals.dryness = 0.45;
    state.night.elapsed = 158;
    stageVisited(87);
    stageShards(5);
    snapCamera();
  } else if (name === 'end') {
    state.mode = 'dead';
    state.deathCause = 'caught';
    placePlayerInRoom(state.world.start.room, 30, 60);
    state.player.aim = -0.9;
    placeTenantAt(state.player.aim + 0.1, 150);
    state.tenant.lit = true;
    state.tenant.seen = 1;
    state.vitals.battery = 9;
    state.vitals.sanity = 23;
    state.vitals.blinks = 38;
    state.vitals.forcedBlinks = 11;
    state.vitals.cellsUsed = 4;
    state.tenant.stepsTaken = 4210;
    state.night.elapsed = 287;
    stageVisited(102);
    stageShards(9);
    state.cam.x = state.player.x - 640;
    state.cam.y = state.player.y - 400;
  }
  updatePullTarget();
}

// ---------------------------------------------------------------- frame

resetRun(baseSeed);
if (shot) stageShot(shot);

let lastTimestamp = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastTimestamp) / 1000);
  lastTimestamp = now;

  if (!state.frozen) {
    state.time += dt;
    if (state.mode === 'playing' && !state.mapOpen) {
      updatePlaying(dt);
      updateCamera(dt);
    } else if (state.mode === 'title') {
      // The house idles behind the title; the beam follows the mouse.
      const aimX = state.cam.x + mouse.x;
      const aimY = state.cam.y + mouse.y;
      state.player.aim = Math.atan2(aimY - state.player.y, aimX - state.player.x);
      state.tenant.seen = 0.55 + Math.sin(state.time * 0.8) * 0.2;
    }
  }
  state.beamStrength = state.frozen && shot === 'cover'
    ? 1
    : computeBeamStrength();

  const scaleX = canvas.width / VIEW_W;
  const scaleY = canvas.height / VIEW_H;
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
  drawWorld(ctx, state);
  if (state.mode === 'title') {
    drawHud(ctx, state);
    drawTitle(ctx, state);
  } else if (state.mode === 'playing') {
    drawHud(ctx, state);
    if (state.mapOpen) drawMap(ctx, state);
  } else if (state.mode === 'paused') {
    drawHud(ctx, state);
    drawPause(ctx, state);
  } else if (state.mode === 'dead') {
    drawDeath(ctx, state);
  } else if (state.mode === 'escaped') {
    drawEscape(ctx, state);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// A small handle for the playtest script: the promised numbers, counted live.
window.__dontBlink = {
  counts: {
    rooms: state.world.rooms.length,
    roomCountConstant: ROOM_COUNT,
    flashlights: FLASHLIGHTS,
    exits: countExits(state.world),
    exitsConstant: EXITS,
    shards: state.world.shards.length,
    gridCols: GRID_COLS,
  },
  start: startNight,
  snapshot: () => ({
    mode: state.mode,
    room: state.currentRoom.index + 1,
    roomName: state.currentRoom.name,
    visited: state.visited.size,
    shards: state.shardsCollected,
    battery: Math.round(state.vitals.battery),
    sanity: Math.round(state.vitals.sanity),
    dryness: Number(state.vitals.dryness.toFixed(3)),
    blinks: state.vitals.blinks,
    tenantLit: state.tenant.lit,
    tenantDistance: Math.round(distance(
      state.tenant.x, state.tenant.y, state.player.x, state.player.y,
    )),
    player: { x: Math.round(state.player.x), y: Math.round(state.player.y) },
  }),
};
