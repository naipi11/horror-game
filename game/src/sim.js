// sim.js — the body's arithmetic: battery, sanity, dry eyes, and the night clock.
//
// The trade at the centre of Don't Blink, as numbers:
//   beam on   -> battery drains, sanity slowly returns, the Tenant freezes if aimed at
//   beam off  -> battery saved, sanity drains, the Tenant walks wherever it likes
//   Shift     -> hold your eyes open past their limit, paying sanity by the second
//   Space     -> blink on purpose: sanity back, dryness reset, Tenant lurches
//   do nothing-> at seven dry seconds the blink happens anyway, longer and uglier
//
// Pure module (no DOM): updateVitals is stepped directly by the Node logic test,
// which asserts every meter stays inside its bounds under abuse.

import {
  BATTERY_CELL_VALUE, BATTERY_DRAIN, BATTERY_MAX, BLINK_DRY_SECONDS,
  BLINK_FORCED_SECONDS, BLINK_VOLUNTARY_SECONDS, NIGHT_SECONDS,
  SANITY_BLINK_RESTORE, SANITY_DARK_DRAIN, SANITY_HOLD_EYES_DRAIN,
  SANITY_LIT_REGEN, SANITY_MAX, SANITY_SHARD_RESTORE, SANITY_STARE_DRAIN,
  clamp,
} from './data.js';

export function createVitals() {
  return {
    battery: BATTERY_MAX,
    sanity: SANITY_MAX,
    dryness: 0, // 0 fresh eyes .. 1 the forced blink
    blinkLeft: 0, // seconds of eyelid still to serve; > 0 means eyes shut
    blinkKind: null, // 'voluntary' | 'forced'
    blinkTotal: 0,
    blinks: 0,
    forcedBlinks: 0,
    lightOn: true, // the switch position; a dead cell overrides it
    holdingEyes: false,
    cellsUsed: 0,
  };
}

// The beam actually leaves the torch only with charge in the cell. Eyes shut does
// not switch the torch off — it just means the beam holds nothing.
export function beamOn(vitals) {
  return vitals.lightOn && vitals.battery > 0;
}

export function eyesOpen(vitals) {
  return vitals.blinkLeft <= 0;
}

// How shut the eyelids are, 0 open .. 1 closed, eased for rendering: lids fall
// fast, rise slower, the way tired eyes do.
export function eyelidClosure(vitals) {
  if (vitals.blinkLeft <= 0 || vitals.blinkTotal <= 0) return 0;
  const t = 1 - vitals.blinkLeft / vitals.blinkTotal; // 0 at shut, 1 at open
  if (t < 0.22) return t / 0.22;
  if (t > 0.62) return 1 - (t - 0.62) / 0.38;
  return 1;
}

export function startBlink(vitals, voluntary) {
  if (vitals.blinkLeft > 0) return false; // already shut; you cannot blink twice
  vitals.blinkTotal = voluntary ? BLINK_VOLUNTARY_SECONDS : BLINK_FORCED_SECONDS;
  vitals.blinkLeft = vitals.blinkTotal;
  vitals.blinkKind = voluntary ? 'voluntary' : 'forced';
  vitals.dryness = 0;
  vitals.blinks++;
  if (voluntary) {
    vitals.sanity = clamp(vitals.sanity + SANITY_BLINK_RESTORE, 0, SANITY_MAX);
  } else {
    vitals.forcedBlinks++;
  }
  return true;
}

export function toggleLight(vitals) {
  vitals.lightOn = !vitals.lightOn;
  return vitals.lightOn;
}

export function collectCell(vitals) {
  vitals.battery = clamp(vitals.battery + BATTERY_CELL_VALUE, 0, BATTERY_MAX);
  vitals.cellsUsed++;
  return vitals.battery;
}

export function collectShardSteadiness(vitals) {
  vitals.sanity = clamp(vitals.sanity + SANITY_SHARD_RESTORE, 0, SANITY_MAX);
  return vitals.sanity;
}

// Advance the meters one tick. input: { holdingEyes, tenantLit, tenantNear }.
// Returns event strings the caller turns into sound, sting and game-over checks:
// 'forced-blink', 'blink-ended', 'battery-dead', 'sanity-zero'.
export function updateVitals(vitals, dt, input) {
  const events = [];
  const wasBeam = beamOn(vitals);
  vitals.holdingEyes = Boolean(input.holdingEyes) && eyesOpen(vitals);

  // Eyelids first: a blink in progress simply runs out.
  if (vitals.blinkLeft > 0) {
    vitals.blinkLeft -= dt;
    if (vitals.blinkLeft <= 0) {
      vitals.blinkLeft = 0;
      vitals.blinkKind = null;
      events.push('blink-ended');
    }
  } else if (!vitals.holdingEyes) {
    // Eyes dry on schedule unless held open at sanity's expense.
    vitals.dryness += dt / BLINK_DRY_SECONDS;
    if (vitals.dryness >= 1) {
      startBlink(vitals, false);
      events.push('forced-blink');
    }
  }

  // The cell: drains only while the switch is on, blink or no blink.
  if (vitals.lightOn && vitals.battery > 0) {
    vitals.battery = clamp(vitals.battery - BATTERY_DRAIN * dt, 0, BATTERY_MAX);
    if (vitals.battery <= 0 && wasBeam) events.push('battery-dead');
  }

  // Nerve: darkness and staring cost it, lamplight returns a little, holding
  // your eyes open costs the most of all.
  let sanityDelta = 0;
  if (beamOn(vitals) && eyesOpen(vitals)) {
    sanityDelta += input.tenantLit ? -SANITY_STARE_DRAIN : SANITY_LIT_REGEN;
  } else if (!beamOn(vitals)) {
    sanityDelta -= SANITY_DARK_DRAIN;
  }
  if (vitals.holdingEyes) sanityDelta -= SANITY_HOLD_EYES_DRAIN;
  if (input.tenantNear && eyesOpen(vitals)) sanityDelta -= 0.65;
  const before = vitals.sanity;
  vitals.sanity = clamp(vitals.sanity + sanityDelta * dt, 0, SANITY_MAX);
  if (vitals.sanity <= 0 && before > 0) events.push('sanity-zero');

  // Bounds are invariants, not hopes.
  vitals.battery = clamp(vitals.battery, 0, BATTERY_MAX);
  vitals.dryness = clamp(vitals.dryness, 0, 1);
  return events;
}

// The night itself: midnight to dawn in NIGHT_SECONDS. Dawn is a deadline, not
// a door — if it arrives before the bell, the house keeps you.
export function createNight() {
  return { elapsed: 0, dawned: false };
}

export function updateNight(night, dt) {
  night.elapsed += dt;
  if (night.elapsed >= NIGHT_SECONDS && !night.dawned) {
    night.dawned = true;
    return ['dawn'];
  }
  return [];
}

export function nightProgress(night) {
  return clamp(night.elapsed / NIGHT_SECONDS, 0, 1);
}

export function secondsToDawn(night) {
  return Math.max(0, NIGHT_SECONDS - night.elapsed);
}
