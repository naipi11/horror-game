// ui.js — everything written on the dark: HUD, title, map, pause, and the two
// ways a night can end. Canvas-drawn like the world, so a screenshot is the game
// exactly as played, HUD and all.
//
// The HUD answers, at a glance: How much light is left? How much nerve? How many
// memories (x/12)? Which of the 144 rooms is this, and how many have I seen?
// How long until dawn? And how dry are my eyes?

import {
  GRID_COLS, GRID_ROWS, ROOM_COUNT, SHARD_COUNT, clamp, formatDuration,
  nightClock,
} from './data.js';
import { VIEW_H, VIEW_W, drawTenantFigure } from './render.js';
import { beamOn, secondsToDawn } from './sim.js';

const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = 'system-ui, "Segoe UI", sans-serif';
const AMBER = '#ffb84d';
const PALE = '#d9dde8';
const DIM = 'rgba(205,212,230,0.72)';

function panel(ctx, x, y, w, h, alpha = 0.62) {
  ctx.fillStyle = `rgba(5,8,16,${alpha})`;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(150,165,200,0.28)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function meter(ctx, x, y, w, h, fraction, colour, warnAt = 0.25) {
  ctx.fillStyle = 'rgba(10,14,24,0.85)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fill();
  ctx.strokeStyle = 'rgba(170,182,212,0.4)';
  ctx.stroke();
  const filled = clamp(fraction, 0, 1);
  if (filled > 0.01) {
    ctx.fillStyle = filled <= warnAt ? '#e0483e' : colour;
    ctx.beginPath();
    ctx.roundRect(x + 2, y + 2, Math.max(h - 4, (w - 4) * filled), h - 4, (h - 4) / 2);
    ctx.fill();
  }
}

function label(ctx, text, x, y, size = 13, colour = DIM, align = 'left', font = SANS, weight = '600') {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

export function drawHud(ctx, state) {
  const { vitals, night } = state;

  // Top-left: the two meters that trade against each other.
  panel(ctx, 18, 16, 292, 92);
  label(ctx, '🔦 BATTERY', 34, 38, 13, AMBER);
  label(ctx, `${Math.round(vitals.battery)}%`, 294, 38, 15, PALE, 'right');
  meter(ctx, 34, 48, 260, 13, vitals.battery / 100, AMBER);
  label(ctx, 'SANITY', 34, 78, 13, '#9fb6dd');
  label(ctx, `${Math.round(vitals.sanity)}%`, 294, 78, 15, PALE, 'right');
  meter(ctx, 34, 88, 260, 13, vitals.sanity / 100, '#7e9cc9');
  if (!beamOn(vitals)) {
    label(ctx, vitals.battery <= 0 ? 'CELL DEAD — FIND A SPARE' : 'LIGHT OFF (F)',
      164, 122, 12, '#e0483e', 'center');
  }

  // Top-centre: where you are in the 144.
  panel(ctx, VIEW_W / 2 - 210, 16, 420, 64);
  label(ctx, state.currentRoom.name.toUpperCase(), VIEW_W / 2, 38, 21, PALE, 'center', SERIF, '700');
  label(ctx,
    `ROOM ${state.currentRoom.index + 1} / ${ROOM_COUNT}   ·   VISITED ${state.visited.size} / ${ROOM_COUNT}`,
    VIEW_W / 2, 64, 13, DIM, 'center');

  // Top-right: memories and the clock.
  panel(ctx, VIEW_W - 310, 16, 292, 92);
  label(ctx, 'MEMORY SHARDS', VIEW_W - 294, 38, 13, '#ffe2a8');
  label(ctx, `${state.shardsCollected} / ${SHARD_COUNT}`, VIEW_W - 34, 38, 19, PALE, 'right', SERIF, '700');
  for (let i = 0; i < SHARD_COUNT; i++) {
    const cx = VIEW_W - 282 + i * 22;
    const cy = 60;
    ctx.fillStyle = i < state.shardsCollected ? '#ffd98a' : 'rgba(150,160,190,0.3)';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 8); ctx.lineTo(cx + 6, cy); ctx.lineTo(cx, cy + 8); ctx.lineTo(cx - 6, cy);
    ctx.closePath(); ctx.fill();
  }
  label(ctx, `🕛 ${nightClock(night.elapsed)}`, VIEW_W - 294, 90, 15, PALE);
  label(ctx, `DAWN IN ${formatDuration(secondsToDawn(night))}`,
    VIEW_W - 34, 90, 13, secondsToDawn(night) < 60 ? '#e0483e' : DIM, 'right');

  // Bottom-centre: the blink meter, an eye filling with dryness.
  const eyeX = VIEW_W / 2;
  const eyeY = VIEW_H - 46;
  panel(ctx, eyeX - 170, eyeY - 30, 340, 58, 0.55);
  ctx.strokeStyle = vitals.dryness > 0.78 ? '#e0483e' : 'rgba(205,212,230,0.8)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(eyeX - 150, eyeY);
  ctx.quadraticCurveTo(eyeX - 118, eyeY - 17, eyeX - 86, eyeY);
  ctx.quadraticCurveTo(eyeX - 118, eyeY + 17, eyeX - 150, eyeY);
  ctx.stroke();
  ctx.fillStyle = vitals.holdingEyes ? '#e0483e' : AMBER;
  ctx.beginPath(); ctx.arc(eyeX - 118, eyeY, 6.5, 0, Math.PI * 2); ctx.fill();
  meter(ctx, eyeX - 68, eyeY - 8, 150, 15, vitals.dryness, '#d97b4a', 2);
  const blinkText = vitals.blinkLeft > 0
    ? 'EYES SHUT — IT MOVES'
    : vitals.holdingEyes
      ? 'HOLDING EYES OPEN…'
      : vitals.dryness > 0.78
        ? 'BLINK COMING — SPACE!'
        : 'SPACE blink · SHIFT hold eyes';
  label(ctx, blinkText, eyeX + 92, eyeY, 12.5,
    vitals.dryness > 0.78 || vitals.blinkLeft > 0 ? '#ff8a7a' : DIM, 'left');

  // Bottom-left: controls, small and honest.
  label(ctx, 'WASD move · MOUSE aim · F light · M map · P pause',
    22, VIEW_H - 24, 12.5, 'rgba(205,212,230,0.55)');

  // Bottom-right: the memory pull, a compass tug toward the nearest shard —
  // or toward the bell, once every memory is home.
  if (state.pullTarget) {
    const { angle, rooms, kind } = state.pullTarget;
    const cx = VIEW_W - 118;
    const cy = VIEW_H - 58;
    panel(ctx, cx - 86, cy - 34, 172, 66, 0.55);
    ctx.save();
    ctx.translate(cx - 52, cy);
    ctx.rotate(angle);
    ctx.fillStyle = kind === 'bell' ? '#ffd98a' : '#ffe2a8';
    ctx.beginPath();
    ctx.moveTo(15, 0); ctx.lineTo(-9, -8); ctx.lineTo(-4, 0); ctx.lineTo(-9, 8);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    label(ctx, kind === 'bell' ? 'RING THE BELL' : 'MEMORY PULL', cx - 26, cy - 11, 12, '#ffe2a8');
    label(ctx, `${rooms} room${rooms === 1 ? '' : 's'} away`, cx - 26, cy + 11, 12, DIM);
  }

  // A whisper or a memory, centre-low, in the house's own voice.
  if (state.message && state.time < state.message.until) {
    const fade = clamp((state.message.until - state.time) / 0.8, 0, 1);
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.font = `italic 600 21px ${SERIF}`;
    const w = ctx.measureText(state.message.text).width;
    panel(ctx, VIEW_W / 2 - w / 2 - 22, VIEW_H - 168, w + 44, 46, 0.6);
    label(ctx, state.message.text, VIEW_W / 2, VIEW_H - 144, 21, '#f0e6cf', 'center', SERIF, 'italic 600');
    ctx.restore();
  }

  if (state.muted) label(ctx, 'MUTED (N)', VIEW_W - 24, 128, 12, DIM, 'right');
}

export function drawTitle(ctx, state) {
  // A translucent shroud on the left; the live house, beam and Tenant stay
  // visible on the right. The cover is the game, not a poster for it.
  const grad = ctx.createLinearGradient(0, 0, VIEW_W * 0.78, 0);
  grad.addColorStop(0, 'rgba(3,5,12,0.88)');
  grad.addColorStop(0.72, 'rgba(3,5,12,0.62)');
  grad.addColorStop(1, 'rgba(3,5,12,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  label(ctx, 'A HOUSE WITH', 64, 138, 17, AMBER, 'left', SANS, '700');
  ctx.fillStyle = '#f2f0e9';
  ctx.font = `900 104px ${SERIF}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.8)';
  ctx.shadowBlur = 18;
  ctx.fillText("DON'T", 58, 206);
  ctx.fillText('BLINK', 58, 304);
  ctx.shadowBlur = 0;

  // The three numbers, each one true in the code.
  const numbers = [
    ['144', 'ROOMS'],
    ['1', 'FLASHLIGHT'],
    ['0', 'EXITS'],
  ];
  numbers.forEach(([num, word], i) => {
    const x = 64 + i * 168;
    ctx.fillStyle = AMBER;
    ctx.font = `900 54px ${SERIF}`;
    ctx.textAlign = 'left';
    ctx.fillText(num, x, 390);
    label(ctx, word, x + 3, 424, 15, PALE, 'left', SANS, '700');
  });

  const lines = [
    'The Tenant moves only when your beam is off it —',
    'or while your eyes are shut. And your eyes will shut.',
    'Find the 12 memory shards, one hidden in every row,',
    'then ring the waking bell before dawn. There is no door.',
  ];
  lines.forEach((line, i) => {
    label(ctx, line, 64, 464 + i * 26, 17.5, 'rgba(226,231,244,0.92)', 'left', SERIF, '500');
  });

  const pulse = 0.72 + Math.sin(state.time * 3.2) * 0.28;
  ctx.save();
  ctx.globalAlpha = pulse;
  panel(ctx, 64, 578, 356, 52, 0.72);
  label(ctx, '▶  CLICK OR PRESS ENTER — WAKE UP INSIDE', 242, 605, 16.5, '#ffe2a8', 'center', SANS, '800');
  ctx.restore();

  label(ctx, 'WASD move · mouse aim · SPACE blink · SHIFT hold eyes open · F light · M map',
    64, 660, 13.5, DIM);
  if (state.best && (state.best.shards > 0 || state.best.wakes > 0)) {
    const best = state.best.fastestWake
      ? `Best: ${state.best.shards}/12 shards · fastest wake ${formatDuration(state.best.fastestWake)} · wakes ${state.best.wakes}`
      : `Best so far: ${state.best.shards}/12 shards`;
    label(ctx, best, 64, 688, 13.5, 'rgba(255,226,168,0.8)');
  }
}

export function drawMap(ctx, state) {
  ctx.fillStyle = 'rgba(2,4,10,0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const cell = 40;
  const gridW = GRID_COLS * cell;
  const gridH = GRID_ROWS * cell;
  const ox = VIEW_W / 2 - gridW / 2 - 90;
  const oy = VIEW_H / 2 - gridH / 2 + 16;
  panel(ctx, ox - 26, oy - 74, gridW + 300, gridH + 118, 0.9);
  label(ctx, 'THE HOUSE — 144 ROOMS, 0 EXITS', ox, oy - 46, 24, PALE, 'left', SERIF, '800');
  label(ctx, `Visited ${state.visited.size} / ${ROOM_COUNT} · shards ${state.shardsCollected} / ${SHARD_COUNT} · M to close`,
    ox, oy - 18, 14, DIM);

  const shardRooms = new Map(state.world.shards.filter((s) => !s.taken).map((s) => [s.room, s]));
  for (const room of state.world.rooms) {
    const x = ox + room.col * cell;
    const y = oy + room.row * cell;
    const seen = state.visited.has(room.index);
    ctx.fillStyle = seen ? room.type.tint : 'rgba(16,20,32,0.9)';
    ctx.fillRect(x + 1.5, y + 1.5, cell - 3, cell - 3);
    ctx.strokeStyle = seen ? room.type.trim : 'rgba(90,102,140,0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 1.5, y + 1.5, cell - 3, cell - 3);
    if (seen) label(ctx, String(room.index + 1), x + cell / 2, y + cell / 2, 11, 'rgba(220,226,242,0.75)', 'center');
    else label(ctx, '?', x + cell / 2, y + cell / 2, 13, 'rgba(120,132,168,0.5)', 'center');
    if (shardRooms.has(room.index)) {
      ctx.strokeStyle = '#ffd98a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + cell / 2, y + 5); ctx.lineTo(x + cell - 5, y + cell / 2);
      ctx.lineTo(x + cell / 2, y + cell - 5); ctx.lineTo(x + 5, y + cell / 2);
      ctx.closePath(); ctx.stroke();
    }
  }
  // The perimeter, drawn thick: look, no gaps. That is the whole problem.
  ctx.strokeStyle = '#8d9cc4';
  ctx.lineWidth = 5;
  ctx.strokeRect(ox, oy, gridW, gridH);

  const playerRoom = state.currentRoom;
  const px = ox + playerRoom.col * cell + cell / 2;
  const py = oy + playerRoom.row * cell + cell / 2;
  ctx.fillStyle = AMBER;
  ctx.beginPath(); ctx.arc(px, py, 7, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#fff3d6';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(px, py, 11 + Math.sin(state.time * 4) * 2, 0, Math.PI * 2); ctx.stroke();

  if (state.shardsCollected >= SHARD_COUNT) {
    const bell = state.world.rooms[state.world.bell.room];
    label(ctx, '🔔', ox + bell.col * cell + cell / 2, oy + bell.row * cell + cell / 2, 20, '#ffd98a', 'center');
  }

  const lx = ox + gridW + 30;
  label(ctx, '◆ gold outline', lx, oy + 30, 14, '#ffd98a');
  label(ctx, 'a shard sleeps in', lx, oy + 52, 13, DIM);
  label(ctx, 'that room', lx, oy + 72, 13, DIM);
  label(ctx, '● you', lx, oy + 112, 14, AMBER);
  label(ctx, 'thick walls:', lx, oy + 152, 14, PALE);
  label(ctx, 'the outside.', lx, oy + 174, 13, DIM);
  label(ctx, 'No door in it.', lx, oy + 194, 13, DIM);
  label(ctx, 'Not one.', lx, oy + 214, 13, DIM);
  label(ctx, state.currentRoom.name, lx, oy + 268, 16, PALE, 'left', SERIF, '700');
  label(ctx, `room ${state.currentRoom.index + 1} of 144`, lx, oy + 292, 13, DIM);
}

export function drawPause(ctx, state) {
  ctx.fillStyle = 'rgba(2,4,10,0.66)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, VIEW_W / 2 - 300, 150, 600, 420, 0.92);
  label(ctx, 'EYES OPEN. BREATHE.', VIEW_W / 2, 206, 34, PALE, 'center', SERIF, '800');
  const rows = [
    ['WASD / arrows', 'move through the 144 rooms'],
    ['Mouse', 'aim the one flashlight'],
    ['SPACE', 'blink on purpose — sanity back, Tenant lurches'],
    ['SHIFT (hold)', 'hold eyes open — dryness frozen, sanity drains'],
    ['F', 'light off: save the cell, lose your nerve, free the Tenant'],
    ['M', 'map of the house (note the walls)'],
    ['N', 'mute'],
  ];
  rows.forEach(([key, what], i) => {
    label(ctx, key, VIEW_W / 2 - 262, 262 + i * 36, 15, AMBER, 'left', SANS, '800');
    label(ctx, what, VIEW_W / 2 - 92, 262 + i * 36, 15, 'rgba(226,231,244,0.92)');
  });
  label(ctx, 'P or ESC to keep going — it is patient, but dawn is not.',
    VIEW_W / 2, 532, 15, DIM, 'center', SERIF, 'italic 600');
}

function statGrid(ctx, state, cx, topY) {
  const stats = [
    ['SHARDS', `${state.shardsCollected} / ${SHARD_COUNT}`],
    ['ROOMS SEEN', `${state.visited.size} / ${ROOM_COUNT}`],
    ['BLINKS', `${state.vitals.blinks} (${state.vitals.forcedBlinks} forced)`],
    ['TIME INSIDE', formatDuration(state.night.elapsed)],
    ['CELLS USED', `${state.vitals.cellsUsed}`],
    ['IT MOVED', `${Math.round(state.tenant.stepsTaken)} paces unwatched`],
  ];
  stats.forEach(([name, value], i) => {
    const x = cx - 300 + (i % 3) * 210;
    const y = topY + Math.floor(i / 3) * 74;
    label(ctx, name, x, y, 12.5, DIM);
    label(ctx, value, x, y + 28, 21, PALE, 'left', SERIF, '700');
  });
}

export function drawDeath(ctx, state) {
  const grad = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, 80, VIEW_W / 2, VIEW_H / 2, 760);
  grad.addColorStop(0, 'rgba(20,4,8,0.55)');
  grad.addColorStop(1, 'rgba(2,2,6,0.94)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  drawTenantFigure(ctx, 300, 392, {
    scale: 2.6, alpha: 0.96, rim: 0.55, time: state.time,
    tremble: state.time * 9,
  });

  const headlines = {
    caught: 'IT FOUND YOU',
    sanity: 'YOU STOPPED BLINKING',
    dawn: 'DAWN, AND STILL INSIDE',
  };
  const sublines = {
    caught: 'You blinked. It was closer than the dark suggested.',
    sanity: 'Holding your eyes open is also a way of closing them.',
    dawn: 'The light came up outside the walls. Inside, the house kept you.',
  };
  label(ctx, headlines[state.deathCause] ?? headlines.caught, 500, 168, 62, '#f2e9e4', 'left', SERIF, '900');
  label(ctx, sublines[state.deathCause] ?? sublines.caught, 502, 222, 19,
    'rgba(240,220,210,0.85)', 'left', SERIF, 'italic 500');
  statGrid(ctx, state, 830, 300);
  const pulse = 0.72 + Math.sin(state.time * 3.2) * 0.28;
  ctx.save();
  ctx.globalAlpha = pulse;
  panel(ctx, 500, 560, 420, 54, 0.75);
  label(ctx, 'ENTER — SLEEP AGAIN, TRY AGAIN', 710, 588, 17, '#ffe2a8', 'center', SANS, '800');
  ctx.restore();
}

export function drawEscape(ctx, state) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  grad.addColorStop(0, 'rgba(64,52,74,0.82)');
  grad.addColorStop(0.55, 'rgba(146,96,72,0.78)');
  grad.addColorStop(1, 'rgba(240,178,106,0.86)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // Dawn over a house with no door: the sun comes up anyway.
  ctx.fillStyle = 'rgba(255,236,190,0.95)';
  ctx.beginPath(); ctx.arc(VIEW_W / 2, 470, 92, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(30,26,44,0.95)';
  ctx.fillRect(0, 470, VIEW_W, VIEW_H - 470);
  ctx.fillRect(VIEW_W / 2 - 150, 356, 300, 114);
  ctx.beginPath();
  ctx.moveTo(VIEW_W / 2 - 176, 356);
  ctx.lineTo(VIEW_W / 2, 272);
  ctx.lineTo(VIEW_W / 2 + 176, 356);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,214,130,0.95)';
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      ctx.fillRect(VIEW_W / 2 - 118 + c * 64, 382 + r * 30, 22, 17);
    }
  }

  label(ctx, 'YOU WOKE UP', VIEW_W / 2, 138, 84, '#fff6e2', 'center', SERIF, '900');
  label(ctx, 'Twelve memories, one bell, and the house let go of the dream.',
    VIEW_W / 2, 202, 20, 'rgba(255,240,214,0.92)', 'center', SERIF, 'italic 500');
  statGrid(ctx, state, VIEW_W / 2 + 20, 548);
  const pulse = 0.72 + Math.sin(state.time * 3.2) * 0.28;
  ctx.save();
  ctx.globalAlpha = pulse;
  label(ctx, 'ENTER — SLEEP AGAIN (A NEW HOUSE, SAME 144 ROOMS)',
    VIEW_W / 2, 686, 16, '#ffe2a8', 'center', SANS, '800');
  ctx.restore();
}
