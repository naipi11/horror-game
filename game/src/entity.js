// entity.js — The Tenant, and the one rule it lives by:
//
//   It moves only when your beam is not on it, or while your eyes are shut.
//
// Aim the flashlight at it and it freezes mid-step, half-seen at the cone's edge.
// Blink — chosen or forced — and it lurches. Turn the light off to save the cell
// and it walks freely in the dark you made. Every memory shard you collect makes
// it faster, because the house notices you remembering.
//
// Pure module (no DOM): stepTenant is exercised directly by the Node logic test.

import {
  CONE_HALF_ANGLE, CONE_RANGE, GRID_COLS, TENANT_BASE_SPEED, TENANT_BLINK_SPEED,
  TENANT_CATCH_RADIUS, TENANT_RADIUS, TENANT_RELOCATE_DISTANCE,
  TENANT_RELOCATE_MAX, TENANT_RELOCATE_MIN, TENANT_SPEED_PER_SHARD,
  angleDelta, clamp, distance,
} from './data.js';
import { isFreePoint, moveCircle, roomIndexAt } from './world.js';

export function createTenant(spawn) {
  return {
    x: spawn.x,
    y: spawn.y,
    facing: Math.PI, // it is always, eventually, facing you
    lit: false, // beam currently on it (and eyes open): frozen
    seen: 0, // 0..1 render fade: how clearly you can make it out
    stepsTaken: 0, // total distance it has walked while unwatched
    blinksExploited: 0, // how many of your blinks it has used
    relocations: 0,
    relocateTimer: 0,
    tremble: 0, // shudder while held in the beam
    lastMoveAt: -Infinity,
  };
}

// Is a point inside the flashlight cone? The beam is the only thing the Tenant
// respects, so this predicate is the heart of the game. Eyes shut counts as no
// beam, however bright the torch: you cannot hold it with closed eyes.
export function isInBeam(player, aimAngle, lightOn, eyesOpen, x, y) {
  if (!lightOn || !eyesOpen) return false;
  const d = distance(player.x, player.y, x, y);
  if (d > CONE_RANGE) return false;
  if (d < 30) return true; // point blank, the spill of light is enough
  const toPoint = Math.atan2(y - player.y, x - player.x);
  return Math.abs(angleDelta(aimAngle, toPoint)) <= CONE_HALF_ANGLE;
}

export function tenantSpeed(shardsCollected, blinking) {
  if (blinking) return TENANT_BLINK_SPEED + shardsCollected * 9;
  return TENANT_BASE_SPEED + shardsCollected * TENANT_SPEED_PER_SHARD;
}

// Room adjacency from the door list, cached on the world: the Tenant knows the
// house better than you do and paths through doors instead of through walls.
function adjacency(world) {
  if (world._tenantAdjacency) return world._tenantAdjacency;
  const adj = new Map();
  const link = (a, b, door) => {
    if (!adj.has(a)) adj.set(a, []);
    adj.get(a).push({ to: b, door });
  };
  for (const door of world.doors) {
    link(door.between[0], door.between[1], door);
    link(door.between[1], door.between[0], door);
  }
  world._tenantAdjacency = adj;
  return adj;
}

// Next waypoint toward the player: the player themselves in the same room, else
// the centre of the door that starts the shortest room-path to them.
export function tenantWaypoint(world, tenant, player) {
  const from = roomIndexAt(tenant.x, tenant.y);
  const goal = roomIndexAt(player.x, player.y);
  if (from === goal) return { x: player.x, y: player.y, final: true };

  const adj = adjacency(world);
  const cameFrom = new Map([[from, null]]);
  const queue = [from];
  while (queue.length > 0) {
    const current = queue.shift();
    if (current === goal) break;
    for (const edge of adj.get(current) ?? []) {
      if (!cameFrom.has(edge.to)) {
        cameFrom.set(edge.to, { room: current, door: edge.door });
        queue.push(edge.to);
      }
    }
  }
  if (!cameFrom.has(goal)) return { x: player.x, y: player.y, final: true };

  // Walk the path back to the first door out of the Tenant's current room.
  let step = cameFrom.get(goal);
  let firstDoor = step.door;
  while (step.room !== from) {
    step = cameFrom.get(step.room);
    firstDoor = step.door;
  }
  // Aim slightly past the door, into the next room, so it commits to crossing.
  const beyond = firstDoor.vertical
    ? { x: firstDoor.x + Math.sign(player.x - firstDoor.x || 1) * 30, y: firstDoor.y }
    : { x: firstDoor.x, y: firstDoor.y + Math.sign(player.y - firstDoor.y || 1) * 30 };
  return { ...beyond, final: false };
}

// When you have outrun it across the house, it does not chase through twelve
// rooms: it finds a nearer dark, the way tenants do. Never inside your beam,
// never closer than TENANT_RELOCATE_MIN, always on free floor.
export function relocateTenant(world, tenant, player, aimAngle, lightOn, rng) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const angle = rng() * Math.PI * 2;
    const range = TENANT_RELOCATE_MIN +
      rng() * (TENANT_RELOCATE_MAX - TENANT_RELOCATE_MIN);
    const x = player.x + Math.cos(angle) * range;
    const y = player.y + Math.sin(angle) * range;
    if (!isFreePoint(world, x, y, TENANT_RADIUS)) continue;
    if (isInBeam(player, aimAngle, lightOn, true, x, y)) continue;
    tenant.x = x;
    tenant.y = y;
    tenant.relocations++;
    tenant.relocateTimer = 0;
    return true;
  }
  return false;
}

// Advance the Tenant one tick. ctx: { player, aimAngle, lightOn, blinking,
// shards, dt, now, rng }. Returns what happened, for sound and HUD to react to.
export function stepTenant(world, tenant, ctx) {
  const { player, aimAngle, lightOn, blinking, shards, dt, now, rng } = ctx;
  const dist = distance(tenant.x, tenant.y, player.x, player.y);
  tenant.lit = isInBeam(player, aimAngle, lightOn, !blinking, tenant.x, tenant.y);
  tenant.facing = Math.atan2(player.y - tenant.y, player.x - tenant.x);

  // How clearly it renders: solid in the beam, a rumour at the edge of hearing.
  const clarity = tenant.lit ? 1 : clamp(1.15 - dist / 620, 0.12, 0.75);
  tenant.seen += (clarity - tenant.seen) * Math.min(1, dt * 7);

  const result = {
    lit: tenant.lit,
    moved: 0,
    distance: dist,
    caught: dist <= TENANT_CATCH_RADIUS,
    relocated: false,
  };
  if (result.caught) return result;

  if (tenant.lit && !blinking) {
    // Held. It does not advance; it trembles, and waits for your eyelids.
    tenant.tremble += dt * 31;
    return result;
  }

  // Too far to matter: slip through the house to a nearer darkness, on a timer
  // so it feels like stalking rather than teleporting.
  if (dist > TENANT_RELOCATE_DISTANCE && !blinking) {
    tenant.relocateTimer += dt;
    if (tenant.relocateTimer > 2.2) {
      result.relocated = relocateTenant(world, tenant, player, aimAngle, lightOn, rng);
      if (result.relocated) return result;
    }
  } else {
    tenant.relocateTimer = 0;
  }

  const target = tenantWaypoint(world, tenant, player);
  const toTarget = Math.atan2(target.y - tenant.y, target.x - tenant.x);
  const speed = tenantSpeed(shards, blinking);
  const step = Math.min(speed * dt, distance(tenant.x, tenant.y, target.x, target.y));
  const beforeX = tenant.x;
  const beforeY = tenant.y;
  moveCircle(
    world, tenant,
    Math.cos(toTarget) * step, Math.sin(toTarget) * step, TENANT_RADIUS,
  );
  // Furniture should slow it, not stop it: if a wardrobe ate the step, sidestep
  // around whichever side leaves it closer to its target. It knows the house.
  if (distance(beforeX, beforeY, tenant.x, tenant.y) < step * 0.75 && step > 1) {
    let best = null;
    for (const side of [1, -1]) {
      const probe = { x: tenant.x, y: tenant.y };
      const sideAngle = toTarget + side * (Math.PI / 2.4);
      moveCircle(
        world, probe,
        Math.cos(sideAngle) * step * 0.9, Math.sin(sideAngle) * step * 0.9,
        TENANT_RADIUS,
      );
      const score = distance(probe.x, probe.y, target.x, target.y);
      if (!best || score < best.score) best = { probe, score };
    }
    if (best) {
      tenant.x = best.probe.x;
      tenant.y = best.probe.y;
    }
  }
  result.moved = distance(beforeX, beforeY, tenant.x, tenant.y);
  tenant.stepsTaken += result.moved;
  if (result.moved > 0.01) tenant.lastMoveAt = now;
  result.distance = distance(tenant.x, tenant.y, player.x, player.y);
  result.caught = result.distance <= TENANT_CATCH_RADIUS;
  return result;
}

// Column/row of the room the Tenant is haunting, for the map's cold spot.
export function tenantRoom(tenant) {
  const index = roomIndexAt(tenant.x, tenant.y);
  return { index, col: index % GRID_COLS, row: Math.floor(index / GRID_COLS) };
}
