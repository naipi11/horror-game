// render.js — drawing the house: cold blue dark, one sickly amber beam.
//
// The world is drawn fully lit first (floors, furniture, figures), then a darkness
// layer is laid over it with the flashlight cone and a small ambient pool cut out.
// That is what makes the Tenant half-seen at the cone's edge: it is really there,
// under the dark, and the beam decides how much of it you get. Its eyes are drawn
// again after the darkness when it is close, because some things shine back.

import {
  AMBIENT_RADIUS, CONE_HALF_ANGLE, CONE_RANGE, ROOM_H, ROOM_W, WALL,
  clamp, makeRng,
} from './data.js';
import { furnitureInRooms, roomsInView } from './world.js';
import { beamOn, eyelidClosure } from './sim.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;

const AMBER = '#ffb84d';
const AMBER_SOFT = 'rgba(255,184,77,';
const PALE = '#d9dde8';
const INK = '#05070f';

let darknessCanvas = null;
let grainCanvas = null;
const decorCache = new Map();

function getDarknessCanvas() {
  if (!darknessCanvas) {
    darknessCanvas = document.createElement('canvas');
    darknessCanvas.width = VIEW_W;
    darknessCanvas.height = VIEW_H;
  }
  return darknessCanvas;
}

function getGrainCanvas() {
  if (grainCanvas) return grainCanvas;
  grainCanvas = document.createElement('canvas');
  grainCanvas.width = 256;
  grainCanvas.height = 256;
  const g = grainCanvas.getContext('2d');
  const image = g.createImageData(256, 256);
  const rng = makeRng(144144);
  for (let i = 0; i < image.data.length; i += 4) {
    const v = Math.floor(rng() * 255);
    image.data[i] = v;
    image.data[i + 1] = v;
    image.data[i + 2] = v;
    image.data[i + 3] = 255;
  }
  g.putImageData(image, 0, 0);
  return grainCanvas;
}

// Per-room set dressing, generated once from the room's decor seed: stains, cracks,
// cobwebs, a picture frame or two. Lived-in rooms keep their colours; abandoned
// ones fade toward grey and grow more webs.
function roomDecor(room) {
  if (decorCache.has(room.index)) return decorCache.get(room.index);
  const rng = makeRng(room.decorSeed);
  const decor = {
    stains: Array.from({ length: 3 }, () => ({
      x: room.x + 60 + rng() * (ROOM_W - 120),
      y: room.y + 50 + rng() * (ROOM_H - 100),
      r: 26 + rng() * 70,
      a: 0.05 + rng() * 0.12,
    })),
    cracks: Array.from({ length: 2 }, () => ({
      x: room.x + 40 + rng() * (ROOM_W - 80),
      y: room.y + 30 + rng() * (ROOM_H - 60),
      angle: rng() * Math.PI * 2,
      len: 40 + rng() * 90,
      bend: (rng() - 0.5) * 1.2,
    })),
    webs: Array.from({ length: room.wear > 0.55 ? 3 : 1 }, () => ({
      corner: Math.floor(rng() * 4),
      r: 34 + rng() * 44,
    })),
    frames: Array.from({ length: 2 }, () => ({
      x: room.x + 90 + rng() * (ROOM_W - 180),
      w: 44 + rng() * 40,
      tilt: (rng() - 0.5) * 0.14,
      dark: rng() < 0.4, // some portraits have been turned to the wall
    })),
    papers: Array.from({ length: 4 }, () => ({
      x: room.x + 50 + rng() * (ROOM_W - 100),
      y: room.y + 40 + rng() * (ROOM_H - 80),
      angle: rng() * Math.PI,
    })),
  };
  decorCache.set(room.index, decor);
  return decor;
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawFloor(ctx, room) {
  const { x, y } = room;
  ctx.fillStyle = room.type.tint;
  ctx.fillRect(x, y, ROOM_W, ROOM_H);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, ROOM_W, ROOM_H);
  ctx.clip();
  const kind = room.type.floor;
  if (kind === 'boards') {
    for (let px = x; px < x + ROOM_W; px += 52) {
      ctx.fillStyle = (Math.floor((px - x) / 52) % 2) ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.05)';
      ctx.fillRect(px, y, 52, ROOM_H);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(px, y, 2, ROOM_H);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    for (let py = y + 64; py < y + ROOM_H; py += 128) ctx.fillRect(x, py, ROOM_W, 2);
  } else if (kind === 'tiles') {
    const tile = 46;
    for (let ty = 0; ty < ROOM_H / tile; ty++) {
      for (let tx = 0; tx < ROOM_W / tile; tx++) {
        if ((tx + ty) % 2 === 0) {
          ctx.fillStyle = 'rgba(190,220,230,0.05)';
          ctx.fillRect(x + tx * tile, y + ty * tile, tile, tile);
        }
      }
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 1.5;
    for (let px = x; px <= x + ROOM_W; px += tile) {
      ctx.beginPath(); ctx.moveTo(px, y); ctx.lineTo(px, y + ROOM_H); ctx.stroke();
    }
    for (let py = y; py <= y + ROOM_H; py += tile) {
      ctx.beginPath(); ctx.moveTo(x, py); ctx.lineTo(x + ROOM_W, py); ctx.stroke();
    }
  } else if (kind === 'carpet') {
    ctx.strokeStyle = room.type.trim;
    ctx.lineWidth = 5;
    ctx.strokeRect(x + 34, y + 30, ROOM_W - 68, ROOM_H - 60);
    ctx.lineWidth = 1.6;
    ctx.strokeRect(x + 52, y + 46, ROOM_W - 104, ROOM_H - 92);
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    for (let dx = 0; dx < 6; dx++) {
      for (let dy = 0; dy < 4; dy++) {
        const cx = x + 90 + dx * 72;
        const cy = y + 80 + dy * 72;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 13); ctx.lineTo(cx + 13, cy);
        ctx.lineTo(cx, cy + 13); ctx.lineTo(cx - 13, cy);
        ctx.closePath(); ctx.fill();
      }
    }
  } else { // stone
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 2.5;
    for (let py = y; py <= y + ROOM_H; py += 66) {
      ctx.beginPath(); ctx.moveTo(x, py); ctx.lineTo(x + ROOM_W, py); ctx.stroke();
      const offset = (Math.floor((py - y) / 66) % 2) * 60;
      for (let px = x + offset; px <= x + ROOM_W; px += 120) {
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, py + 66); ctx.stroke();
      }
    }
  }

  // Wear: stains, cracks, scattered papers — the house remembering being lived in.
  const decor = roomDecor(room);
  for (const stain of decor.stains) {
    const grad = ctx.createRadialGradient(stain.x, stain.y, 2, stain.x, stain.y, stain.r);
    grad.addColorStop(0, `rgba(4,4,10,${stain.a + room.wear * 0.08})`);
    grad.addColorStop(1, 'rgba(4,4,10,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(stain.x, stain.y, stain.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.lineWidth = 1.4;
  for (const crack of decor.cracks) {
    ctx.beginPath();
    ctx.moveTo(crack.x, crack.y);
    const mx = crack.x + Math.cos(crack.angle) * crack.len * 0.5;
    const my = crack.y + Math.sin(crack.angle) * crack.len * 0.5;
    ctx.lineTo(mx, my);
    ctx.lineTo(
      mx + Math.cos(crack.angle + crack.bend) * crack.len * 0.5,
      my + Math.sin(crack.angle + crack.bend) * crack.len * 0.5,
    );
    ctx.stroke();
  }
  for (const paper of decor.papers) {
    ctx.save();
    ctx.translate(paper.x, paper.y);
    ctx.rotate(paper.angle);
    ctx.fillStyle = 'rgba(216,208,188,0.5)';
    ctx.fillRect(-11, -15, 22, 30);
    ctx.fillStyle = 'rgba(40,36,30,0.55)';
    for (let line = 0; line < 4; line++) ctx.fillRect(-7, -9 + line * 6, 14, 1.6);
    ctx.restore();
  }
  ctx.restore();

  // Skirting shadow where floor meets wall.
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 10;
  ctx.strokeRect(x + 5, y + 5, ROOM_W - 10, ROOM_H - 10);
  ctx.strokeStyle = room.type.trim;
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 11, y + 11, ROOM_W - 22, ROOM_H - 22);
}

function drawWallDecor(ctx, room) {
  const decor = roomDecor(room);
  for (const frame of decor.frames) {
    ctx.save();
    ctx.translate(frame.x, room.y + 26);
    ctx.rotate(frame.tilt);
    ctx.fillStyle = '#171a26';
    ctx.fillRect(-frame.w / 2 - 3, -3, frame.w + 6, 42);
    ctx.fillStyle = frame.dark ? '#0b0d16' : '#39405c';
    ctx.fillRect(-frame.w / 2, 0, frame.w, 36);
    if (!frame.dark) {
      // A portrait: pale oval, darker shoulders. It is not looking at you.
      // Probably.
      ctx.fillStyle = 'rgba(205,200,190,0.75)';
      ctx.beginPath(); ctx.ellipse(0, 15, 7, 9, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(20,22,34,0.9)';
      ctx.beginPath(); ctx.ellipse(0, 34, 13, 8, 0, Math.PI, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  // Cobwebs in the corners.
  ctx.strokeStyle = 'rgba(200,210,230,0.28)';
  ctx.lineWidth = 1;
  for (const web of decor.webs) {
    const cx = (web.corner % 2 === 0) ? room.x + WALL : room.x + ROOM_W - WALL;
    const cy = (web.corner < 2) ? room.y + WALL : room.y + ROOM_H - WALL;
    const sx = (web.corner % 2 === 0) ? 1 : -1;
    const sy = (web.corner < 2) ? 1 : -1;
    for (let i = 0; i <= 4; i++) {
      const a = (i / 4) * Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + sx * Math.cos(a) * web.r, cy + sy * Math.sin(a) * web.r);
      ctx.stroke();
    }
    for (let ring = 1; ring <= 3; ring++) {
      ctx.beginPath();
      ctx.arc(cx, cy, (web.r / 3) * ring, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

const WOOD = '#4a3a2c';
const WOOD_DARK = '#33281e';
const CLOTH = '#3d4666';
const CLOTH_DARK = '#2b3249';

function shadowUnder(ctx, f) {
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  roundRect(ctx, f.x + 5, f.y + 7, f.w, f.h, 8);
  ctx.fill();
}

function drawFurniturePiece(ctx, f, time) {
  if (f.kind === 'rug') {
    ctx.fillStyle = 'rgba(92,52,64,0.85)';
    roundRect(ctx, f.x, f.y, f.w, f.h, 6); ctx.fill();
    ctx.strokeStyle = 'rgba(216,178,120,0.5)';
    ctx.lineWidth = 3;
    roundRect(ctx, f.x + 10, f.y + 10, f.w - 20, f.h - 20, 4); ctx.stroke();
    ctx.strokeStyle = 'rgba(216,178,120,0.28)';
    roundRect(ctx, f.x + 26, f.y + 24, f.w - 52, f.h - 48, 4); ctx.stroke();
    return;
  }
  shadowUnder(ctx, f);
  const { x, y, w, h } = f;
  switch (f.kind) {
    case 'bed': {
      ctx.fillStyle = WOOD_DARK; roundRect(ctx, x, y, w, h, 6); ctx.fill();
      ctx.fillStyle = '#6b7288'; roundRect(ctx, x + 6, y + 6, w - 12, h - 12, 5); ctx.fill();
      ctx.fillStyle = '#98a0b8'; roundRect(ctx, x + 10, y + 10, 42, h - 20, 6); ctx.fill();
      ctx.fillStyle = '#46506e'; roundRect(ctx, x + 56, y + 8, w - 64, h - 16, 5); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(x + 56, y + h / 2 - 2, w - 64, 4);
      break;
    }
    case 'crib': {
      ctx.fillStyle = '#5a4a38'; roundRect(ctx, x, y, w, h, 5); ctx.fill();
      ctx.fillStyle = '#8b93a8'; roundRect(ctx, x + 8, y + 8, w - 16, h - 16, 4); ctx.fill();
      ctx.strokeStyle = 'rgba(30,24,18,0.8)'; ctx.lineWidth = 3;
      for (let bx = x + 10; bx < x + w - 6; bx += 13) {
        ctx.beginPath(); ctx.moveTo(bx, y + 3); ctx.lineTo(bx, y + h - 3); ctx.stroke();
      }
      // A mobile, turning very slowly. There is no breeze.
      const mx = x + w / 2; const my = y + h / 2;
      ctx.strokeStyle = 'rgba(220,210,190,0.6)'; ctx.lineWidth = 1.2;
      for (let i = 0; i < 4; i++) {
        const a = time * 0.25 + f.phase + i * Math.PI / 2;
        const sx = mx + Math.cos(a) * 20; const sy = my + Math.sin(a) * 13;
        ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(sx, sy); ctx.stroke();
        ctx.fillStyle = 'rgba(255,210,130,0.85)';
        ctx.beginPath(); ctx.arc(sx, sy, 3.4, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case 'sofa': case 'armchair': {
      ctx.fillStyle = CLOTH_DARK; roundRect(ctx, x, y, w, h, 12); ctx.fill();
      ctx.fillStyle = CLOTH; roundRect(ctx, x + 8, y + 10, w - 16, h - 18, 9); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      if (w > 100) ctx.fillRect(x + w / 2 - 2, y + 12, 4, h - 22);
      ctx.fillStyle = '#59648c';
      roundRect(ctx, x + 4, y + 4, 18, h - 8, 7); ctx.fill();
      roundRect(ctx, x + w - 22, y + 4, 18, h - 8, 7); ctx.fill();
      break;
    }
    case 'piano': {
      ctx.fillStyle = '#14151d'; roundRect(ctx, x, y, w, h, 8); ctx.fill();
      ctx.fillStyle = '#22242f'; roundRect(ctx, x + 6, y + 6, w - 12, h - 30, 6); ctx.fill();
      ctx.fillStyle = '#d8d4c8'; ctx.fillRect(x + 12, y + h - 20, w - 24, 13);
      ctx.fillStyle = '#101018';
      for (let kx = x + 16; kx < x + w - 16; kx += 9) ctx.fillRect(kx, y + h - 20, 4, 8);
      break;
    }
    case 'table': case 'desk': case 'altar': case 'counter': {
      ctx.fillStyle = f.kind === 'counter' ? '#3c4048' : WOOD;
      roundRect(ctx, x, y, w, h, 5); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 2;
      roundRect(ctx, x + 5, y + 5, w - 10, h - 10, 4); ctx.stroke();
      if (f.kind === 'desk') {
        ctx.fillStyle = 'rgba(216,208,188,0.8)';
        ctx.fillRect(x + w * 0.18, y + h * 0.24, 34, 24);
        ctx.fillStyle = 'rgba(30,30,40,0.7)';
        for (let i = 0; i < 3; i++) ctx.fillRect(x + w * 0.18 + 4, y + h * 0.24 + 5 + i * 6, 26, 2);
        ctx.fillStyle = '#7a2e35';
        ctx.fillRect(x + w * 0.66, y + h * 0.3, 26, 18);
      }
      if (f.kind === 'altar') {
        ctx.fillStyle = 'rgba(230,224,210,0.9)';
        ctx.fillRect(x + 8, y + 8, w - 16, h - 16);
        ctx.fillStyle = '#8a6d2f';
        ctx.fillRect(x + w / 2 - 3, y + 14, 6, h - 28);
        ctx.fillRect(x + w / 2 - 14, y + h / 2 - 3, 28, 6);
      }
      if (f.kind === 'table') {
        ctx.fillStyle = 'rgba(200,205,220,0.65)';
        ctx.beginPath(); ctx.ellipse(x + w * 0.3, y + h * 0.5, 15, 11, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(x + w * 0.72, y + h * 0.42, 15, 11, 0, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case 'shelf': case 'wardrobe': case 'cabinet': {
      ctx.fillStyle = WOOD_DARK; roundRect(ctx, x, y, w, h, 4); ctx.fill();
      const horizontal = w >= h;
      const bookColors = ['#6e3540', '#35506e', '#4a6e4f', '#7a6238', '#54406e', '#71584a'];
      const rng = makeRng(Math.floor(f.cx * 7 + f.cy * 13));
      const along = horizontal ? w : h;
      let cursor = 8;
      while (cursor < along - 14) {
        const bw = 7 + rng() * 8;
        ctx.fillStyle = bookColors[Math.floor(rng() * bookColors.length)];
        if (horizontal) ctx.fillRect(x + cursor, y + 6, bw - 1.5, h - 12);
        else ctx.fillRect(x + 6, y + cursor, w - 12, bw - 1.5);
        cursor += bw;
      }
      break;
    }
    case 'tub': {
      ctx.fillStyle = '#9aa4b2'; roundRect(ctx, x, y, w, h, 26); ctx.fill();
      ctx.fillStyle = '#5d6d7a'; roundRect(ctx, x + 12, y + 11, w - 24, h - 22, 20); ctx.fill();
      ctx.fillStyle = 'rgba(16,26,36,0.85)';
      roundRect(ctx, x + 20, y + 18, w - 40, h - 36, 16); ctx.fill();
      ctx.strokeStyle = 'rgba(190,220,235,0.35)'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x + w / 2, y + h / 2, w / 3.4, h / 4.4, 0, 0.3, Math.PI - 0.4);
      ctx.stroke();
      break;
    }
    case 'sink': {
      ctx.fillStyle = '#a8b2c0'; roundRect(ctx, x, y, w, h, 8); ctx.fill();
      ctx.fillStyle = '#6d7b8a';
      ctx.beginPath(); ctx.ellipse(x + w / 2, y + h / 2, w / 3.2, h / 3.4, 0, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'stove': {
      ctx.fillStyle = '#26282e'; roundRect(ctx, x, y, w, h, 6); ctx.fill();
      for (const [ox, oy] of [[0.28, 0.3], [0.72, 0.3], [0.28, 0.72], [0.72, 0.72]]) {
        ctx.fillStyle = '#101116';
        ctx.beginPath(); ctx.arc(x + w * ox, y + h * oy, 13, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(200,120,70,0.4)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x + w * ox, y + h * oy, 8, 0, Math.PI * 2); ctx.stroke();
      }
      break;
    }
    case 'pew': {
      ctx.fillStyle = WOOD; roundRect(ctx, x, y, w, h, 4); ctx.fill();
      ctx.fillStyle = WOOD_DARK;
      ctx.fillRect(x + 4, y + 4, w - 8, 10);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      for (let px = x + 30; px < x + w - 10; px += 44) ctx.fillRect(px, y + 16, 3, h - 22);
      break;
    }
    case 'barrel': {
      ctx.fillStyle = '#4d3b28';
      ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, w / 2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, w / 2 - 5, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, w / 4, 0, Math.PI * 2); ctx.stroke();
      break;
    }
    case 'trunk': {
      ctx.fillStyle = '#41321f'; roundRect(ctx, x, y, w, h, 6); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(x + w * 0.22, y, 7, h);
      ctx.fillRect(x + w * 0.72, y, 7, h);
      ctx.fillStyle = '#a8842f';
      ctx.fillRect(x + w / 2 - 7, y + h / 2 - 6, 14, 12);
      break;
    }
    case 'telescope': {
      ctx.strokeStyle = '#2c2f3a'; ctx.lineWidth = 5;
      for (const a of [0.6, 2.4, 4.2]) {
        ctx.beginPath();
        ctx.moveTo(x + w / 2, y + h / 2);
        ctx.lineTo(x + w / 2 + Math.cos(a) * 34, y + h / 2 + Math.sin(a) * 24);
        ctx.stroke();
      }
      ctx.save();
      ctx.translate(x + w / 2, y + h / 2);
      ctx.rotate(-0.5 + Math.sin(f.phase) * 0.2);
      ctx.fillStyle = '#8a6d2f';
      roundRect(ctx, -44, -9, 88, 18, 8); ctx.fill();
      ctx.fillStyle = '#c8a24a';
      roundRect(ctx, 26, -11, 22, 22, 6); ctx.fill();
      ctx.restore();
      break;
    }
    case 'globe': {
      ctx.fillStyle = '#2e4a66';
      ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, w / 2 - 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#5d7a52';
      ctx.beginPath(); ctx.ellipse(x + w * 0.4, y + h * 0.42, 11, 8, 0.6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(x + w * 0.64, y + h * 0.66, 9, 6, -0.4, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'candelabrum': case 'lampstand': {
      ctx.fillStyle = '#22242e';
      ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, 13, 0, Math.PI * 2); ctx.fill();
      const flicker = 0.75 + Math.sin(time * 11 + f.phase) * 0.25;
      const grad = ctx.createRadialGradient(x + w / 2, y + h / 2, 1, x + w / 2, y + h / 2, 44);
      grad.addColorStop(0, `rgba(255,190,100,${0.5 * flicker})`);
      grad.addColorStop(1, 'rgba(255,190,100,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, 44, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffd9a0';
      ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, 4, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'rocker': {
      ctx.fillStyle = WOOD; roundRect(ctx, x + 6, y + 6, w - 12, h - 12, 8); ctx.fill();
      ctx.strokeStyle = WOOD_DARK; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2 + 16, w / 2, 0.25, Math.PI - 0.25); ctx.stroke();
      break;
    }
    default: {
      ctx.fillStyle = WOOD; roundRect(ctx, x, y, w, h, 5); ctx.fill();
    }
  }
}

function drawWalls(ctx, world, cam) {
  for (const wall of world.walls) {
    if (wall.x + wall.w < cam.x - 40 || wall.x > cam.x + VIEW_W + 40) continue;
    if (wall.y + wall.h < cam.y - 40 || wall.y > cam.y + VIEW_H + 40) continue;
    ctx.fillStyle = '#12151f';
    ctx.fillRect(wall.x - 3, wall.y - 3, wall.w + 6, wall.h + 6);
    ctx.fillStyle = '#2e3448';
    ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
    ctx.fillStyle = 'rgba(190,205,235,0.16)';
    if (wall.w > wall.h) ctx.fillRect(wall.x, wall.y, wall.w, 3);
    else ctx.fillRect(wall.x, wall.y, 3, wall.h);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    if (wall.w > wall.h) ctx.fillRect(wall.x, wall.y + wall.h - 3, wall.w, 3);
    else ctx.fillRect(wall.x + wall.w - 3, wall.y, 3, wall.h);
  }
  // Door thresholds and a slab left ajar in every interior doorway.
  for (const door of world.doors) {
    if (door.x < cam.x - 80 || door.x > cam.x + VIEW_W + 80) continue;
    if (door.y < cam.y - 80 || door.y > cam.y + VIEW_H + 80) continue;
    ctx.fillStyle = 'rgba(120,96,64,0.55)';
    if (door.vertical) ctx.fillRect(door.x - WALL / 2, door.y - 46, WALL, 92);
    else ctx.fillRect(door.x - 46, door.y - WALL / 2, 92, WALL);
    ctx.strokeStyle = 'rgba(150,118,78,0.9)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    if (door.vertical) {
      ctx.moveTo(door.x, door.y - 46);
      ctx.lineTo(door.x + 34, door.y - 46 + 62);
    } else {
      ctx.moveTo(door.x - 46, door.y);
      ctx.lineTo(door.x - 46 + 62, door.y + 34);
    }
    ctx.stroke();
  }
}

function drawShard(ctx, shard, time) {
  const bob = Math.sin(time * 2.2 + shard.phase) * 5;
  const pulse = 0.7 + Math.sin(time * 3.1 + shard.phase) * 0.3;
  const grad = ctx.createRadialGradient(shard.x, shard.y + bob, 2, shard.x, shard.y + bob, 74);
  grad.addColorStop(0, `rgba(255,226,160,${0.55 * pulse})`);
  grad.addColorStop(1, 'rgba(255,226,160,0)');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(shard.x, shard.y + bob, 74, 0, Math.PI * 2); ctx.fill();

  ctx.save();
  ctx.translate(shard.x, shard.y + bob);
  ctx.rotate(Math.sin(time * 1.4 + shard.phase) * 0.35);
  ctx.fillStyle = '#ffe9b8';
  ctx.beginPath();
  ctx.moveTo(0, -24); ctx.lineTo(13, 0); ctx.lineTo(0, 24); ctx.lineTo(-13, 0);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,170,60,0.85)';
  ctx.beginPath();
  ctx.moveTo(0, -24); ctx.lineTo(13, 0); ctx.lineTo(0, 6); ctx.lineTo(-13, 0);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff8e6';
  ctx.beginPath(); ctx.arc(0, -3, 4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawBattery(ctx, cell, time) {
  const pulse = 0.65 + Math.sin(time * 2.6 + cell.phase) * 0.35;
  const grad = ctx.createRadialGradient(cell.x, cell.y, 2, cell.x, cell.y, 40);
  grad.addColorStop(0, `rgba(140,255,170,${0.32 * pulse})`);
  grad.addColorStop(1, 'rgba(140,255,170,0)');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(cell.x, cell.y, 40, 0, Math.PI * 2); ctx.fill();

  ctx.save();
  ctx.translate(cell.x, cell.y);
  ctx.rotate(0.6 + Math.sin(cell.phase) * 0.4);
  ctx.fillStyle = '#1d2b1f';
  roundRect(ctx, -9, -17, 18, 34, 4); ctx.fill();
  ctx.fillStyle = '#57d977';
  ctx.fillRect(-9, -6, 18, 13);
  ctx.fillStyle = '#c9ccd4';
  ctx.fillRect(-4, -21, 8, 5);
  ctx.fillStyle = '#0c1a0e';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('+', 0, 1);
  ctx.restore();
}

function drawBell(ctx, bell, active, time) {
  const { x, y } = bell;
  if (active) {
    const pulse = 0.7 + Math.sin(time * 2.4) * 0.3;
    const grad = ctx.createRadialGradient(x, y, 4, x, y, 130);
    grad.addColorStop(0, `rgba(255,214,130,${0.5 * pulse})`);
    grad.addColorStop(1, 'rgba(255,214,130,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(x, y, 130, 0, Math.PI * 2); ctx.fill();
  }
  // Stand
  ctx.strokeStyle = '#2a2118';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(x - 38, y + 46); ctx.lineTo(x - 30, y - 34);
  ctx.moveTo(x + 38, y + 46); ctx.lineTo(x + 30, y - 34);
  ctx.moveTo(x - 36, y - 34); ctx.lineTo(x + 36, y - 34);
  ctx.stroke();
  // Bell body
  const sway = active ? Math.sin(time * 2.4) * 0.08 : 0;
  ctx.save();
  ctx.translate(x, y - 34);
  ctx.rotate(sway);
  ctx.fillStyle = active ? '#d9a84a' : '#6e5c34';
  ctx.beginPath();
  ctx.moveTo(-8, 0);
  ctx.quadraticCurveTo(-26, 22, -30, 52);
  ctx.lineTo(30, 52);
  ctx.quadraticCurveTo(26, 22, 8, 0);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = active ? '#f2cd7e' : '#8a7648';
  ctx.fillRect(-33, 50, 66, 9);
  ctx.beginPath(); ctx.arc(0, 66, 7, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// The Tenant, drawn upright the way you would see it standing in a doorway:
// too tall, arms too long, face too pale, eyes not reflecting anything.
export function drawTenantFigure(ctx, x, y, opts = {}) {
  const scale = opts.scale ?? 1;
  const alpha = opts.alpha ?? 1;
  const tremble = opts.tremble ?? 0;
  const rim = opts.rim ?? 0; // 0..1 amber rim light from the beam side
  const sway = Math.sin((opts.time ?? 0) * 1.7) * 2.2;
  const jx = tremble ? Math.sin(tremble) * 1.6 : 0;

  ctx.save();
  ctx.translate(x + jx, y);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;

  // Shadow that is longer than the figure casting it.
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.beginPath();
  ctx.ellipse(6, 58, 30, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  // Coat: a hanging trapezoid, hem uneven.
  const coat = ctx.createLinearGradient(0, -52, 0, 58);
  coat.addColorStop(0, '#232635');
  coat.addColorStop(1, '#0c0e16');
  ctx.fillStyle = coat;
  ctx.beginPath();
  ctx.moveTo(-15 + sway * 0.4, -46);
  ctx.quadraticCurveTo(-24, 6, -27, 56);
  ctx.lineTo(-12, 50); ctx.lineTo(-3, 58); ctx.lineTo(7, 50); ctx.lineTo(16, 57);
  ctx.quadraticCurveTo(23, 4, 15 + sway * 0.4, -46);
  ctx.quadraticCurveTo(0, -56, -15 + sway * 0.4, -46);
  ctx.closePath(); ctx.fill();

  // Arms: hanging past where hands should end, fingers like roots.
  ctx.strokeStyle = '#171a26';
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 14, -40);
    ctx.quadraticCurveTo(side * 27, -2, side * 25, 34);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(196,202,216,0.92)';
    ctx.lineWidth = 2.6;
    for (let finger = -1; finger <= 1; finger++) {
      ctx.beginPath();
      ctx.moveTo(side * 25 + finger * 3, 36);
      ctx.lineTo(side * 25 + finger * 4.4, 49 + Math.abs(finger) * -3);
      ctx.stroke();
    }
    ctx.strokeStyle = '#171a26';
    ctx.lineWidth = 9;
  }

  // Head: pale, tilted a degree too far, hair in wet strands.
  ctx.save();
  ctx.translate(sway, -62);
  ctx.rotate(0.09);
  ctx.fillStyle = PALE;
  ctx.beginPath();
  ctx.ellipse(0, 0, 14.5, 19, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(10,10,16,0.9)';
  ctx.beginPath();
  ctx.ellipse(0, -13, 15, 9, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(10,10,16,0.85)';
  ctx.lineWidth = 2.4;
  for (const hx of [-12, -6, 5, 11]) {
    ctx.beginPath();
    ctx.moveTo(hx, -14);
    ctx.quadraticCurveTo(hx + 2, 2, hx - 1, 16 + Math.abs(hx));
    ctx.stroke();
  }
  // Eyes: holes, not eyes. Mouth: a line that goes too far.
  ctx.fillStyle = INK;
  ctx.beginPath(); ctx.ellipse(-5.5, -1, 3.1, 4.6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(5.5, -1, 3.1, 4.6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-6, 11);
  ctx.quadraticCurveTo(0, 13.5, 7, 10);
  ctx.stroke();
  ctx.restore();

  if (rim > 0.02) {
    ctx.globalAlpha = alpha * rim * 0.5;
    ctx.strokeStyle = AMBER;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-16 + sway * 0.4, -44);
    ctx.quadraticCurveTo(-25, 6, -28, 54);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(sway, -62, 15.5, 20, 0.09, Math.PI * 0.65, Math.PI * 1.45);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawPlayerFigure(ctx, player, time) {
  const bob = player.moving ? Math.abs(Math.sin(player.walkPhase)) * 3 : 0;
  ctx.save();
  ctx.translate(player.x, player.y - bob);
  ctx.scale(1.24, 1.24);
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.beginPath(); ctx.ellipse(2, 24 + bob, 20, 7, 0, 0, Math.PI * 2); ctx.fill();

  // Coat shoulders, seen from above-behind.
  const coat = ctx.createLinearGradient(0, -16, 0, 24);
  coat.addColorStop(0, '#4c5878');
  coat.addColorStop(1, '#2c3450');
  ctx.fillStyle = coat;
  ctx.beginPath();
  ctx.moveTo(-16, 22);
  ctx.quadraticCurveTo(-19, -8, -9, -15);
  ctx.quadraticCurveTo(0, -20, 9, -15);
  ctx.quadraticCurveTo(19, -8, 16, 22);
  ctx.quadraticCurveTo(0, 27, -16, 22);
  ctx.closePath(); ctx.fill();

  // Amber scarf: the one warm thing you own.
  ctx.fillStyle = '#c97e2c';
  ctx.beginPath(); ctx.ellipse(0, -11, 10, 5.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(6, -9, 6, 15);

  // Head.
  ctx.fillStyle = '#d9b48f';
  ctx.beginPath(); ctx.arc(0, -19, 9.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2b2118';
  ctx.beginPath(); ctx.arc(0, -21.5, 9.5, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();

  // Arm toward the aim, torch in hand.
  const ax = Math.cos(player.aim);
  const ay = Math.sin(player.aim);
  ctx.strokeStyle = '#3c4664';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(ax * 8, -4 + ay * 6);
  ctx.lineTo(ax * 26, -2 + ay * 24);
  ctx.stroke();
  ctx.fillStyle = '#1c1e26';
  ctx.beginPath(); ctx.arc(ax * 29, -2 + ay * 27, 5.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffe2a8';
  ctx.beginPath(); ctx.arc(ax * 32, -2 + ay * 30, 3.2, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function conePath(ctx, x, y, aim, range) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.arc(x, y, range, aim - CONE_HALF_ANGLE, aim + CONE_HALF_ANGLE);
  ctx.closePath();
}

// The darkness layer with the beam cut out of it. beamStrength folds together
// switch, battery flicker and eyelids: blink and the world goes out.
function drawDarkness(ctx, state, cam) {
  const { player, vitals } = state;
  const px = player.x - cam.x;
  const py = player.y - cam.y;
  const strength = state.beamStrength;
  const layer = getDarknessCanvas();
  const d = layer.getContext('2d');
  d.clearRect(0, 0, VIEW_W, VIEW_H);
  d.globalCompositeOperation = 'source-over';
  const sanityDark = 0.92 + (1 - vitals.sanity / 100) * 0.05;
  d.fillStyle = `rgba(2,5,14,${sanityDark})`;
  d.fillRect(0, 0, VIEW_W, VIEW_H);

  d.globalCompositeOperation = 'destination-out';
  // A breath of blue ambient: silhouettes of furniture, nothing more.
  d.fillStyle = 'rgba(0,0,0,0.13)';
  d.fillRect(0, 0, VIEW_W, VIEW_H);
  // Ambient pool: what your hands know without light.
  let grad = d.createRadialGradient(px, py, 4, px, py, AMBIENT_RADIUS);
  grad.addColorStop(0, 'rgba(0,0,0,0.92)');
  grad.addColorStop(0.7, 'rgba(0,0,0,0.55)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  d.fillStyle = grad;
  d.beginPath(); d.arc(px, py, AMBIENT_RADIUS, 0, Math.PI * 2); d.fill();

  if (strength > 0.01) {
    const range = CONE_RANGE * (0.55 + 0.45 * strength);
    grad = d.createRadialGradient(px, py, 10, px, py, range);
    grad.addColorStop(0, `rgba(0,0,0,${0.98 * strength})`);
    grad.addColorStop(0.55, `rgba(0,0,0,${0.9 * strength})`);
    grad.addColorStop(0.85, `rgba(0,0,0,${0.55 * strength})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    d.fillStyle = grad;
    conePath(d, px, py, player.aim, range);
    d.fill();
    // Hot centre of the beam.
    grad = d.createRadialGradient(px, py, 4, px, py, range * 0.62);
    grad.addColorStop(0, `rgba(0,0,0,${0.5 * strength})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    d.fillStyle = grad;
    d.save();
    d.translate(px, py);
    d.rotate(player.aim);
    d.beginPath();
    d.moveTo(0, 0);
    d.arc(0, 0, range * 0.62, -CONE_HALF_ANGLE * 0.45, CONE_HALF_ANGLE * 0.45);
    d.closePath();
    d.fill();
    d.restore();
  }
  ctx.drawImage(layer, 0, 0);

  // Amber wash inside the beam, and dust turning in it.
  if (strength > 0.01) {
    const range = CONE_RANGE * (0.55 + 0.45 * strength);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    grad = ctx.createRadialGradient(px, py, 8, px, py, range);
    grad.addColorStop(0, `${AMBER_SOFT}${0.34 * strength})`);
    grad.addColorStop(0.6, `${AMBER_SOFT}${0.13 * strength})`);
    grad.addColorStop(1, `${AMBER_SOFT}0)`);
    ctx.fillStyle = grad;
    conePath(ctx, px, py, player.aim, range);
    ctx.fill();
    ctx.fillStyle = `rgba(255,230,190,${0.5 * strength})`;
    for (let i = 0; i < 46; i++) {
      const seed = i * 137.5;
      const along = ((seed + state.time * (14 + (i % 5) * 4)) % range);
      const spread = Math.sin(seed * 3.1 + state.time * 0.4) * CONE_HALF_ANGLE * 0.85;
      const a = player.aim + spread * (along / range);
      const mx = px + Math.cos(a) * along;
      const my = py + Math.sin(a) * along;
      ctx.globalAlpha = 0.25 + 0.5 * (1 - along / range);
      ctx.fillRect(mx, my, 2, 2);
    }
    ctx.restore();
  }
}

// After the darkness: the Tenant's eyes, if it is close and unwatched, and the
// shard glints your peripheral vision insists on. Fair warnings, both.
function drawAfterDark(ctx, state, cam) {
  const { tenant, player, world } = state;
  const dist = Math.hypot(tenant.x - player.x, tenant.y - player.y);
  if (!tenant.lit && dist < 520) {
    const alpha = clamp(1 - dist / 520, 0, 1) * 0.85;
    const ex = tenant.x - cam.x;
    const ey = tenant.y - cam.y - 62;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#e8ecf6';
    ctx.beginPath(); ctx.ellipse(ex - 5.5, ey, 2.6, 3.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(ex + 5.5, ey, 2.6, 3.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  for (const shard of world.shards) {
    if (shard.taken) continue;
    const sx = shard.x - cam.x;
    const sy = shard.y - cam.y;
    if (sx < -30 || sx > VIEW_W + 30 || sy < -30 || sy > VIEW_H + 30) continue;
    const pulse = 0.35 + Math.sin(state.time * 3 + shard.phase) * 0.2;
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#ffe9b8';
    ctx.beginPath();
    ctx.moveTo(sx, sy - 9); ctx.lineTo(sx + 5, sy); ctx.lineTo(sx, sy + 9); ctx.lineTo(sx - 5, sy);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

function drawVignetteAndGrain(ctx, state) {
  const grad = ctx.createRadialGradient(
    VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.42,
    VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.95,
  );
  const sanity = state.vitals.sanity / 100;
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, `rgba(1,2,8,${0.55 + (1 - sanity) * 0.3})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // Dry-eye strain: red creeping in from the edges as the blink comes due.
  const strain = state.vitals.holdingEyes
    ? 0.32 + Math.sin(state.time * 9) * 0.06
    : Math.max(0, state.vitals.dryness - 0.72) * 0.55;
  if (strain > 0.01) {
    const red = ctx.createRadialGradient(
      VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.36,
      VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.9,
    );
    red.addColorStop(0, 'rgba(120,10,10,0)');
    red.addColorStop(1, `rgba(120,10,10,${strain})`);
    ctx.fillStyle = red;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }

  ctx.save();
  ctx.globalAlpha = 0.026 + (1 - sanity) * 0.034;
  const grain = getGrainCanvas();
  const ox = Math.floor((state.time * 37) % 256);
  const oy = Math.floor((state.time * 53) % 256);
  for (let gx = -ox; gx < VIEW_W; gx += 256) {
    for (let gy = -oy; gy < VIEW_H; gy += 256) ctx.drawImage(grain, gx, gy);
  }
  ctx.restore();
}

// Eyelids: two curved black shores closing over the world.
function drawEyelids(ctx, state) {
  const closure = eyelidClosure(state.vitals);
  if (closure <= 0.005) return;
  const reach = (VIEW_H / 2 + 60) * closure;
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(VIEW_W, 0);
  ctx.lineTo(VIEW_W, reach - 70);
  ctx.quadraticCurveTo(VIEW_W / 2, reach + 46, 0, reach - 70);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, VIEW_H);
  ctx.lineTo(VIEW_W, VIEW_H);
  ctx.lineTo(VIEW_W, VIEW_H - reach + 70);
  ctx.quadraticCurveTo(VIEW_W / 2, VIEW_H - reach - 46, 0, VIEW_H - reach + 70);
  ctx.closePath(); ctx.fill();
}

// The whole world frame. state carries world/player/tenant/vitals/camera/time and
// beamStrength (0..1, computed by main from switch, battery and eyelids).
export function drawWorld(ctx, state) {
  const { world, cam, time } = state;
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  ctx.save();
  ctx.translate(-cam.x, -cam.y);
  const rooms = roomsInView(world, cam.x, cam.y, VIEW_W, VIEW_H);
  for (const room of rooms) drawFloor(ctx, room);

  const pieces = furnitureInRooms(world, rooms.map((r) => r.index));
  for (const piece of pieces) if (piece.kind === 'rug') drawFurniturePiece(ctx, piece, time);
  drawBell(ctx, world.bell, state.shardsCollected >= 12, time);
  for (const shard of world.shards) if (!shard.taken) drawShard(ctx, shard, time);
  for (const cell of world.batteries) if (!cell.taken) drawBattery(ctx, cell, time);
  for (const piece of pieces) if (piece.kind !== 'rug') drawFurniturePiece(ctx, piece, time);
  for (const room of rooms) drawWallDecor(ctx, room);
  drawWalls(ctx, world, cam);

  // Figures, sorted by feet so the Tenant looms over furniture it stands behind.
  const figures = [
    { y: state.player.y, draw: () => drawPlayerFigure(ctx, state.player, time) },
    {
      y: state.tenant.y,
      draw: () => drawTenantFigure(ctx, state.tenant.x, state.tenant.y, {
        scale: 1.14,
        alpha: 0.35 + state.tenant.seen * 0.65,
        rim: state.tenant.lit ? 1 : state.tenant.seen * 0.4,
        tremble: state.tenant.lit ? state.tenant.tremble : 0,
        time,
      }),
    },
  ].sort((a, b) => a.y - b.y);
  for (const figure of figures) figure.draw();
  ctx.restore();

  drawDarkness(ctx, state, cam);
  drawAfterDark(ctx, state, cam);
  drawVignetteAndGrain(ctx, state);
  drawEyelids(ctx, state);
}

export { beamOn };
