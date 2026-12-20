# Don't Blink — 144 Rooms, 1 Flashlight, 0 Exits

[![make.fun competition](https://make.fun/badge/best-horror-game-20261220-1600.svg)](https://make.fun/bounty/best-horror-game-20261220-1600)
[![rank](https://make.fun/badge/best-horror-game-20261220-1600/naipi11/horror-game/rank.svg)](https://make.fun/bounty/best-horror-game-20261220-1600/leaderboard)
[![reward](https://make.fun/badge/best-horror-game-20261220-1600/naipi11/horror-game/reward.svg)](https://make.fun/bounty/best-horror-game-20261220-1600)

A top-down horror game about a house you cannot leave, because leaving was never
the way out. You wake inside at midnight with one flashlight. Somewhere in the
dark are **12 memory shards**, one hidden in each row of the house. Collect them
all, return to the room you started in, and ring the waking bell before dawn
(06:00, six real minutes). And whatever you do — **don't blink near the Tenant.**

## The numbers are real

- **144 rooms** — a 12 × 12 grid, every room uniquely named from 12 prefixes × 12
  suffixes (*Ash Nursery*, *Moth Chapel*, *Static Cellar*…). The HUD always shows
  which room you're in (`ROOM 73 / 144`) and how many you've visited. Press **M**
  for the full house map.
- **1 flashlight** — one mouse-aimed cone with falloff, dust in the beam, and a
  battery that drains while lit. 36 spare cells are scattered through the rooms;
  a dying cell flickers. **F** switches it off: you save charge, but darkness
  drains your sanity and frees the Tenant.
- **0 exits** — the outer walls have no door gaps at all; the world builder cuts
  doors only into interior walls, and the logic test counts the perimeter gaps
  (there are none). You don't escape through a door. You wake up, or you don't.

## The Tenant

It moves **only when your beam is not on it, or while your eyes are shut.** Aim
the light at it and it freezes mid-step, half-seen at the cone's edge, trembling.
But your eyes dry out every ~7 seconds:

- **SPACE** — blink on purpose: sanity back, dryness reset, and it lurches.
- **SHIFT (hold)** — hold your eyes open past their limit: dryness frozen, sanity
  draining, red creeping in from the edges.
- **Do nothing** — the forced blink is longer, and it uses every moment of it.

Every shard you collect makes it faster. Outrun it across the house and it finds
a nearer dark. Its eyes shine back when it's close and unwatched — fair warning.
Death comes three ways: it reaches you, your sanity empties, or dawn arrives
while you're still inside.

## Controls

| Input | Action |
| --- | --- |
| WASD / arrows | move |
| Mouse | aim the flashlight |
| SPACE | blink (voluntary) |
| SHIFT (hold) | hold eyes open |
| F | flashlight on/off |
| M | house map (144 rooms) |
| P / ESC | pause |
| N | mute |
| ENTER / click | start / restart |

## What's inside

- Canvas 2D, no libraries, no network, no assets: every room, figure and shadow
  is drawn in code; every sound (room-tone drone, heartbeat that answers the
  Tenant's distance, eyelid whoosh, music-box shards, the bell) is synthesized
  with WebAudio.
- Twelve room types with their own floors and furniture — cribs with slowly
  turning mobiles, a piano, pews, a telescope, portraits turned to the wall.
- Deterministic houses: `?seed=N` rebuilds the same 144 rooms, shard hiding
  places and haunts. Best run (most shards, fastest wake) kept in localStorage.
- Staged screenshot scenes at `?shot=cover|hunt|map|end&seed=N` pose the real
  game state for the entry pictures.

## Run it

```sh
node serve.ts            # then open http://localhost:8080
# or just open game/index.html in a browser
```

Hand-in (make.fun): `MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts` copies `game/`
and `screenshots/` to the output directory and writes `dossier.json`.

## Layout

- `game/src/data.js` — the promised numbers and the catalogues (room names, types, furniture, memories)
- `game/src/world.js` — building the 144 rooms, doors, furniture, shards; counting the exits (0)
- `game/src/entity.js` — the Tenant and the one rule it lives by
- `game/src/sim.js` — battery, sanity, dry eyes, the night clock
- `game/src/render.js` — cold blue dark, one amber beam, half-seen things
- `game/src/ui.js` — HUD, title, map, pause, endings
- `game/src/audio.js` — synthesized dread
- `game/src/main.js` — input, loop, pickups, endings, staged shots

MIT licensed. Sleep well.
