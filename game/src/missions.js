// The rescue manifest: six stranded hikers on canyon ledges, the radio
// script that narrates the shift, gust schedule, scoring and grading.
// Placement is hand-tuned against the canyon model so every pickup is a
// different hover problem: river bench, high ledge, narrow pinch, far wall.

import { canyonSection, hashNoise } from './world.js';

export const SHIFT_SECONDS = 360;

// name, station x, side (-1 left ledge / +1 right / 0 river bench), note
const MANIFEST = [
  ['Mara', 950, 0, 'river bench, easy first lift'],
  ['Jonas', 1750, -1, 'left ledge under the pines'],
  ['Priya', 2550, 1, 'right ledge, gusty pinch'],
  ['Tomás', 3400, -1, 'high ledge, thin air'],
  ['Wren', 4300, 1, 'far wall shelf'],
  ['Old Eli', 5150, -1, 'last ledge before the hospital cliff'],
];

export function createSurvivors() {
  return MANIFEST.map(([name, x, side, note], i) => {
    const s = canyonSection(x);
    const y = side === 0 ? s.centre + 34 : s.centre + side * (s.halfWidth * 0.86);
    const z = side === 0 ? s.floorZ + 3 : (side < 0 ? s.ledgeL : s.ledgeR) + 3;
    return {
      id: i, name, note, x, y, z, side,
      state: 'waiting',           // waiting | on-hook | delivered
      firePhase: hashNoise(i * 13 + 4) * Math.PI * 2,
      swayPhase: hashNoise(i * 29 + 7) * Math.PI * 2,
    };
  });
}

export function nearestWaiting(survivors, heli) {
  let best = null, bestD = Infinity;
  for (const s of survivors) {
    if (s.state !== 'waiting') continue;
    const d = Math.hypot(s.x - heli.x, s.y - heli.y);
    if (d < bestD) { bestD = d; best = s; }
  }
  return best;
}

export const RADIO = {
  start: 'Emberline Ops: six souls in the canyon, Rescue One. River rising — clock is running.',
  firstHover: 'Ops: steady hover, Rescue One. Cable away when you are ready.',
  attached: (name) => `Ops: ${name} is on the hook. Reel smooth, watch the sway.`,
  aboard: (name) => `${name} is aboard. Hospital pad is up-canyon, green edge lights.`,
  delivered: (name, left) => left > 0
    ? `Hospital: ${name} received, stable. ${left} still out there, Rescue One.`
    : `Hospital: ${name} received. That is everyone — outstanding flying.`,
  gust: 'Ops: gust front rolling down the canyon — brace for lateral push.',
  fuelLow: 'Ops: fuel state amber. There are drums at the hospital pad.',
  hullLow: 'Ops: hull integrity dropping. Ease off the rock, Rescue One.',
  cableFull: 'Winch: cable at full stretch — descend or reposition.',
  scrape: 'Ops: we heard that scrape from here. Careful.',
  flare: 'Ops: flare away — valley lit. Nice marker.',
  halfway: 'Ops: halfway home. The canyon narrows ahead, mind the pinch.',
  finalMinute: 'Ops: one minute of shift left. Bring them home.',
};

export const SCORE = {
  pickup: 400,
  delivery: 900,
  gentleDelivery: 250,   // delivered with low speed + hull intact bonus
  flareMarker: 40,
  perSecondLeft: 6,
  perFuelPoint: 4,
  scrapePenalty: -120,
};

// Gust schedule: calm spells, then a telegraphed lateral shove. Returns
// {force, warning} where warning is true 2.5 s before the shove lands.
export function windAt(t) {
  const cycle = t % 47;
  const dir = Math.floor(t / 47) % 2 === 0 ? 1 : -1;
  if (cycle > 38 && cycle <= 40.5) return { force: dir * 2.5, warning: true, direction: dir };
  if (cycle > 40.5 && cycle <= 45) {
    const env = Math.sin((cycle - 40.5) / 4.5 * Math.PI);
    return { force: dir * 13.5 * env, warning: false, direction: dir };
  }
  return { force: Math.sin(t * 0.23) * 2.2, warning: false, direction: dir };
}

export function windLabel(gust) {
  const kt = Math.round(Math.abs(gust) * 1.944);
  if (kt < 3) return 'WIND CALM';
  return `WIND ${gust > 0 ? '→' : '←'} ${kt} KT`;
}

export function gradeShift(state) {
  const delivered = state.survivors.filter((s) => s.state === 'delivered').length;
  const frac = delivered / state.survivors.length;
  if (frac === 1 && state.heli.hull > 72 && state.timeLeft > 60) return 'S';
  if (frac === 1) return 'A';
  if (frac >= 0.83) return 'B';
  if (frac >= 0.5) return 'C';
  if (frac > 0) return 'D';
  return 'E';
}

export function endReasonFor(state) {
  const delivered = state.survivors.filter((s) => s.state === 'delivered').length;
  if (delivered === state.survivors.length) return 'Every hiker is safe at Emberline Hospital.';
  if (state.heli.fuel <= 0) return 'Tanks dry — you put down on the river bench.';
  if (state.heli.hull <= 0) return 'Airframe written off against the canyon wall.';
  if (state.timeLeft <= 0) return 'Shift over — the relief crew takes the canyon.';
  return 'Shift complete.';
}
