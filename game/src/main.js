// Emberline Rescue — main loop, input, cameras and scene composition.
// You are Rescue One, a night SAR helicopter in a moonlit canyon: hover
// over signal fires, winch six stranded hikers off ledges, and carry each
// one to the cliff hospital pad. Gusts shove you sideways, the cable
// pendulums, fuel and hull and the shift clock all run down together.

import { WORLD, canyonSection, terrainHeight, drawSky, drawCanyon, drawTargetRing, drawHospital } from './world.js';
import { createHelicopter, stepHelicopter, stepWinch, winchReadiness, airspeedKnots, drawHelicopter, drawSurvivor, horizontalDist } from './aircraft.js';
import { createSurvivors, nearestWaiting, RADIO, SCORE, SHIFT_SECONDS, windAt, windLabel, gradeShift, endReasonFor } from './missions.js';
import { ParticleField } from './particles.js';
import { RescueAudio } from './audio.js';
import * as hud from './hud.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = canvas.width, H = canvas.height;
const TAU = Math.PI * 2;

const state = {
  mode: 'title',            // title | playing | paused | results
  t: 0,
  heli: null,
  survivors: [],
  particles: new ParticleField(),
  audio: new RescueAudio(),
  camera: 'chase',          // chase | cockpit | high
  score: 0, pickups: 0, flares: 0,
  timeLeft: SHIFT_SECONDS,
  radio: '', radioUntil: 0,
  shake: 0,
  banner: '', bannerUntil: 0,
  flags: {},
  grade: 'E', endReason: '',
  windLabel: 'WIND CALM',
  shot: null,
};

const keys = new Set();
const mouse = { x: W * 0.62, y: H * 0.45, down: false };

function resetShift() {
  const s = canyonSection(WORLD.startX);
  state.heli = createHelicopter(WORLD.startX, s.centre, s.floorZ + 68);
  state.heli.vx = 14;
  state.survivors = createSurvivors();
  state.particles = new ParticleField();
  state.score = 0; state.pickups = 0; state.flares = 0;
  state.timeLeft = SHIFT_SECONDS;
  state.flags = {};
  state.shake = 0;
  say(RADIO.start, 6);
}

function say(text, seconds = 4.5) {
  state.radio = text;
  state.radioUntil = state.t + seconds;
  state.audio.radioSquelch();
}

function banner(text, seconds = 2.2) {
  state.banner = text;
  state.bannerUntil = state.t + seconds;
}

function hospitalPad() {
  const s = canyonSection(WORLD.hospitalX);
  return { x: WORLD.hospitalX, y: s.centre + WORLD.hospitalY, z: WORLD.hospitalZ };
}

function endShift() {
  state.score += Math.round(state.timeLeft) * SCORE.perSecondLeft
    + Math.round(state.heli.fuel) * SCORE.perFuelPoint;
  state.grade = gradeShift(state);
  state.endReason = endReasonFor(state);
  state.mode = 'results';
  state.audio.setWinch(false);
}

// ---- input -------------------------------------------------------------
const GAME_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];
addEventListener('keydown', (e) => {
  if (GAME_KEYS.includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  state.audio.ensure();
  if (e.code === 'Enter') {
    if (state.mode === 'title' || state.mode === 'results') { resetShift(); state.mode = 'playing'; }
  } else if (e.code === 'KeyP' && (state.mode === 'playing' || state.mode === 'paused')) {
    state.mode = state.mode === 'playing' ? 'paused' : 'playing';
  } else if (e.code === 'KeyR' && state.mode !== 'title') {
    resetShift(); state.mode = 'playing';
  } else if (e.code === 'KeyM') {
    banner(state.audio.toggleMute() ? 'SOUND OFF' : 'SOUND ON', 1.2);
  } else if (e.code === 'KeyC' && state.mode === 'playing') {
    state.camera = state.camera === 'chase' ? 'cockpit' : state.camera === 'cockpit' ? 'high' : 'chase';
    banner(`CAMERA — ${state.camera.toUpperCase()}`, 1.1);
  } else if (e.code === 'Space' && state.mode === 'playing') {
    tryWinch();
  } else if (e.code === 'KeyF' && state.mode === 'playing') {
    dropFlare();
  }
});
addEventListener('keyup', (e) => keys.delete(e.code));

canvas.addEventListener('pointermove', (e) => {
  const r = canvas.getBoundingClientRect();
  mouse.x = (e.clientX - r.left) / r.width * W;
  mouse.y = (e.clientY - r.top) / r.height * H;
});
canvas.addEventListener('pointerdown', () => {
  mouse.down = true;
  state.audio.ensure();
  if (state.mode === 'title' || state.mode === 'results') { resetShift(); state.mode = 'playing'; }
  else if (state.mode === 'playing') tryWinch();
});
addEventListener('pointerup', () => { mouse.down = false; });

function readInput() {
  const h = state.heli;
  // Mouse aims the searchlight; gentle mouse offset also nudges the hover.
  h.searchlight.dx = (mouse.x / W - 0.5) * 1.6;
  h.searchlight.dy = (mouse.y / H - 0.5) * 1.2;
  return {
    throttle: (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 0.55 : 0),
    strafe: (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0)
      - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0),
    climb: (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0),
    boost: keys.has('ShiftLeft') || keys.has('ShiftRight'),
  };
}

function tryWinch() {
  const h = state.heli;
  const target = nearestWaiting(state.survivors, h);
  const ready = winchReadiness(h, target);
  if (ready.ok) {
    h.winch = 'lowering';
    h.cable = 4;
    banner('CABLE AWAY', 1.2);
  } else if (h.winch === 'lowering' || h.winch === 'raising') {
    h.winch = h.winch === 'lowering' ? 'raising' : 'lowering';
    banner(h.winch === 'raising' ? 'REELING IN' : 'CABLE AWAY', 1.0);
  } else {
    banner(ready.reason, 1.4);
  }
}

function dropFlare() {
  const h = state.heli;
  if (h.flareCooldown > 0) return;
  h.flareCooldown = 2.5;
  state.flares++;
  state.score += SCORE.flareMarker;
  state.particles.flare(W / 2 + 90, H * 0.52);
  state.audio.flarePop();
  if (!state.flags.flare) { state.flags.flare = true; say(RADIO.flare); }
}

// ---- simulation --------------------------------------------------------
function update(dt) {
  const h = state.heli;
  state.t += dt;
  if (state.mode !== 'playing') {
    state.particles.update(dt);
    if (h) h.rotor += dt * 24;
    state.audio.update(0, 0, false);
    return;
  }
  state.timeLeft -= dt;
  const wind = windAt(state.t);
  h.gust = wind.force;
  state.windLabel = windLabel(wind.force);
  if (wind.warning && !state.flags['gust' + Math.floor(state.t / 47)]) {
    state.flags['gust' + Math.floor(state.t / 47)] = true;
    say(RADIO.gust);
  }
  if (Math.abs(wind.force) > 9 && Math.random() < 0.3) {
    state.particles.gustStreaks(W, H, wind.direction);
  }

  const events = stepHelicopter(h, readInput(), dt, terrainHeight);
  for (const ev of events) {
    state.shake = Math.max(state.shake, ev === 'hard-landing' ? 9 : 5);
    state.score += SCORE.scrapePenalty;
    state.particles.sparks(W / 2, H * 0.72, 18);
    state.audio.scrapeThud();
    if (!state.flags.scrape) { state.flags.scrape = true; say(RADIO.scrape); }
  }

  const target = nearestWaiting(state.survivors, h);
  const winchEvent = stepWinch(h, target, hospitalPad(), dt);
  state.audio.setWinch(h.winch === 'lowering' || h.winch === 'raising');
  if (winchEvent === 'attached' && h.passenger) {
    state.pickups++;
    state.score += SCORE.pickup;
    say(RADIO.attached(h.passenger.name));
    state.audio.attachedChime();
    banner(`${h.passenger.name.toUpperCase()} ON THE HOOK`);
  } else if (winchEvent === 'aboard' && h.passenger) {
    say(RADIO.aboard(h.passenger.name));
  } else if (winchEvent === 'cable-full') {
    say(RADIO.cableFull);
  } else if (winchEvent === 'delivered') {
    const left = state.survivors.filter((s) => s.state === 'waiting').length;
    const gentle = Math.hypot(h.vx, h.vy) < 9 && h.hull > 80;
    state.score += SCORE.delivery + (gentle ? SCORE.gentleDelivery : 0);
    h.fuel = Math.min(100, h.fuel + 16);   // hospital drums top you up
    state.particles.celebration(W / 2 + 120, H * 0.42);
    state.audio.deliveredFanfare();
    banner(gentle ? 'DELIVERED — GENTLE HANDS +' + SCORE.gentleDelivery : 'DELIVERED');
    const just = state.survivors.filter((s) => s.state === 'delivered').at(-1);
    say(RADIO.delivered(just ? just.name : 'Survivor', left), 5.5);
    if (left === 0) { endShift(); return; }
  }

  // Coaching + warnings, each once.
  const ready = winchReadiness(h, target);
  if (ready.ok && !state.flags.firstHover) { state.flags.firstHover = true; say(RADIO.firstHover); }
  if (h.fuel < 32 && !state.flags.fuelLow) { state.flags.fuelLow = true; say(RADIO.fuelLow); state.audio.warningKlaxon(); }
  if (h.hull < 45 && !state.flags.hullLow) { state.flags.hullLow = true; say(RADIO.hullLow); state.audio.warningKlaxon(); }
  if (state.timeLeft < 180 && !state.flags.halfway) { state.flags.halfway = true; say(RADIO.halfway); }
  if (state.timeLeft < 60 && !state.flags.finalMinute) { state.flags.finalMinute = true; say(RADIO.finalMinute); }

  // Rotor wash dust when low over the bench.
  const agl = h.z - terrainHeight(h.x, h.y);
  if (agl < 46) state.particles.rotorWash(W / 2, H * 0.66, 1 - agl / 60);
  state.particles.update(dt);
  state.shake = Math.max(0, state.shake - dt * 22);
  state.audio.update(Math.min(1, airspeedKnots(h) / 115), Math.max(0, h.vz) / 17, true);

  if (state.timeLeft <= 0 || h.fuel <= 0 || h.hull <= 0) endShift();
}

// ---- rendering ---------------------------------------------------------
function cameraFor() {
  const h = state.heli;
  if (state.camera === 'cockpit') {
    return { x: h.x + 6, y: h.y, z: h.z + 3, pitch: h.pitch * 0.7 };
  }
  if (state.camera === 'high') {
    return { x: h.x - 175, y: h.y - 20, z: h.z + 36, pitch: -0.16 };
  }
  return { x: h.x - 108, y: h.y - 16, z: h.z + 9, pitch: h.pitch * 0.55 - h.vz * 0.004 };
}

function drawSearchlight(project) {
  const h = state.heli;
  const hp = project(h.x, h.y, h.z);
  const bellyX = state.camera === 'cockpit' ? W / 2 : hp.sx + 26;
  const bellyY = state.camera === 'cockpit' ? H * 0.78 : hp.sy + 40;
  // Aim point: mouse-steered ground spot, or locked onto the winch target.
  const target = h.passenger ? null : nearestWaiting(state.survivors, h);
  let aim;
  if (target && horizontalDist(h, target) < 420 && state.camera !== 'cockpit') {
    aim = project(target.x, target.y, target.z);
  } else {
    const ax = h.x + 150 + h.searchlight.dx * 190;
    const ay = h.y + h.searchlight.dy * 210;
    aim = project(ax, ay, terrainHeight(ax, ay));
  }
  const poolR = Math.max(26, aim.scale * 30);
  const cone = ctx.createLinearGradient(bellyX, bellyY, aim.sx, aim.sy);
  cone.addColorStop(0, 'rgba(255,233,176,0.52)');
  cone.addColorStop(1, 'rgba(255,214,120,0.10)');
  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(bellyX, bellyY);
  ctx.lineTo(aim.sx - poolR, aim.sy);
  ctx.lineTo(aim.sx + poolR, aim.sy);
  ctx.closePath(); ctx.fill();
  const pool = ctx.createRadialGradient(aim.sx, aim.sy, 2, aim.sx, aim.sy, poolR);
  pool.addColorStop(0, 'rgba(255,240,200,0.55)');
  pool.addColorStop(1, 'rgba(255,214,120,0)');
  ctx.fillStyle = pool;
  ctx.beginPath(); ctx.ellipse(aim.sx, aim.sy, poolR, poolR * 0.34, 0, 0, TAU); ctx.fill();
  return aim;
}

function drawSurvivorsAndFires(project) {
  const h = state.heli;
  for (const s of state.survivors) {
    if (s.state === 'delivered') continue;
    if (s.state === 'on-hook') continue; // drawn with the cable
    const p = project(s.x, s.y, s.z);
    if (p.dx > WORLD.viewDistance || p.dx < 10) continue;
    const u = Math.max(2.2, p.scale * 2.6);
    // Signal fire: logs, flame tongues, ember particles, smoke column.
    const flick = 0.82 + Math.sin(state.t * 9 + s.firePhase) * 0.18;
    ctx.fillStyle = 'rgba(255,120,40,0.28)';
    ctx.beginPath(); ctx.ellipse(p.sx, p.sy, u * 3.4 * flick, u * 1.1, 0, 0, TAU); ctx.fill();
    for (const [ox, hh, col] of [[0, 2.6, '#ff7a2e'], [-0.5, 1.9, '#ffb347'], [0.5, 2.1, '#ff9a3d'], [0, 1.5, '#ffe9b0']]) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(p.sx + (ox - 0.42) * u, p.sy);
      ctx.quadraticCurveTo(p.sx + ox * u, p.sy - hh * u * flick, p.sx + (ox + 0.42) * u, p.sy);
      ctx.closePath(); ctx.fill();
    }
    if (p.dx < 700 && Math.random() < 0.5) state.particles.embers(p.sx, p.sy - u * 2, 1);
    drawSurvivor(ctx, p.sx + u * 2.6, p.sy, u * 1.15, state.t + s.firePhase, false);
    // Target ring + name/distance tag — readable at thumbnail size.
    const isTarget = nearestWaiting(state.survivors, h) === s;
    drawTargetRing(ctx, { sx: p.sx + u * 1.2, sy: p.sy - u * 0.4, scale: p.scale }, 26, state.t,
      isTarget ? '#ffb347' : 'rgba(255,179,71,0.55)');
    if (p.dx < 900) {
      const dist = Math.round(horizontalDist(h, s));
      ctx.font = '800 14px "Segoe UI", system-ui, sans-serif';
      const text = `${s.name.toUpperCase()} · ${dist} M`;
      const tw = ctx.measureText(text).width + 18;
      ctx.fillStyle = 'rgba(6,14,28,0.78)';
      ctx.beginPath(); ctx.roundRect(p.sx - tw / 2, p.sy - u * 5.4 - 22, tw, 24, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,179,71,0.7)'; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.fillStyle = '#ffd166'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(text, p.sx, p.sy - u * 5.4 - 9);
    }
  }
}

function drawCableAndPassenger(project) {
  const h = state.heli;
  if (h.cable < 2 && !h.passenger) return;
  const hp = project(h.x, h.y, h.z);
  const winchX = hp.sx + 62, winchY = hp.sy - 30;
  const sway = Math.sin(state.t * 1.6) * Math.min(26, h.cable * 0.34);
  // Screen-space cable: a true 40 m drop would leave the frame, so the hook
  // hangs a readable distance below the winch arm, scaled by cable out.
  const hook = {
    sx: winchX + sway,
    sy: winchY + 34 + Math.min(118, h.cable * 2.35),
    scale: 4.6,
  };
  ctx.strokeStyle = 'rgba(240,246,255,0.92)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(winchX, winchY);
  ctx.quadraticCurveTo((winchX + hook.sx) / 2 + sway * 0.4, (winchY + hook.sy) / 2, hook.sx, hook.sy);
  ctx.stroke();
  // Hook block.
  ctx.fillStyle = '#ffb347';
  ctx.beginPath(); ctx.roundRect(hook.sx - 5, hook.sy - 4, 10, 12, 3); ctx.fill();
  if (h.passenger) {
    const u = Math.max(6, hook.scale * 3.4);
    drawSurvivor(ctx, hook.sx, hook.sy + u * 2.5, u, state.t, true);
    ctx.font = '800 14px "Segoe UI", system-ui, sans-serif';
    const text = `${h.passenger.name.toUpperCase()} ON HOOK · CABLE ${Math.round(h.cable)} M`;
    const tw = ctx.measureText(text).width + 18;
    ctx.fillStyle = 'rgba(6,14,28,0.8)';
    ctx.beginPath(); ctx.roundRect(hook.sx - tw / 2, hook.sy + u * 2.7, tw, 24, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(126,240,201,0.75)'; ctx.stroke();
    ctx.fillStyle = '#7ef0c9'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, hook.sx, hook.sy + u * 2.7 + 13);
  }
}

function drawCockpitFrame() {
  // Instrument coaming across the bottom, pillars at the edges, nose hint.
  const grad = ctx.createLinearGradient(0, H * 0.72, 0, H);
  grad.addColorStop(0, '#131c36');
  grad.addColorStop(1, '#070d1f');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, H); ctx.lineTo(0, H * 0.86);
  ctx.quadraticCurveTo(W * 0.5, H * 0.70, W, H * 0.86);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(126,240,201,0.4)'; ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, H * 0.86);
  ctx.quadraticCurveTo(W * 0.5, H * 0.70, W, H * 0.86);
  ctx.stroke();
  for (const side of [0, 1]) {
    ctx.fillStyle = '#0b1226';
    ctx.beginPath();
    const x = side ? W : 0;
    ctx.moveTo(x, 0); ctx.lineTo(x + (side ? -64 : 64), 0);
    ctx.lineTo(x + (side ? -150 : 150), H * 0.88); ctx.lineTo(x, H);
    ctx.closePath(); ctx.fill();
  }
  // Panel dials: torque, rotor RPM, radar altimeter tape.
  const h = state.heli;
  const dial = (cx, cy, r, frac, labelText, colour) => {
    ctx.fillStyle = '#0a1428';
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(143,165,200,0.6)'; ctx.lineWidth = 1.4; ctx.stroke();
    const a = Math.PI * 0.75 + Math.min(1, frac) * Math.PI * 1.5;
    ctx.strokeStyle = colour; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78); ctx.stroke();
    ctx.fillStyle = '#8fa5c8';
    ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(labelText, cx, cy + r * 0.62);
  };
  dial(W * 0.335, H * 0.875, 30, 0.55 + Math.abs(h.vz) / 34, 'TORQUE', '#ffb347');
  dial(W * 0.425, H * 0.89, 30, 0.97, 'ROTOR %', '#7ef0c9');
  dial(W * 0.575, H * 0.89, 30, Math.min(1, (h.z - terrainHeight(h.x, h.y)) / 220), 'RAD ALT', '#9fe8ff');
  dial(W * 0.665, H * 0.875, 30, h.fuel / 100, 'FUEL', h.fuel < 32 ? '#ff5a5e' : '#ffd166');
  // Glareshield warning lamps.
  const lamps = [['WINCH', h.winch !== 'stowed', '#ffb347'], ['GUST', Math.abs(h.gust) > 7, '#ff5a5e'],
    ['HOOK', !!h.passenger, '#7ef0c9'], ['FLARE', h.flareCooldown <= 0, '#9fe8ff']];
  lamps.forEach(([text, on, colour], i) => {
    const x = W / 2 - 132 + i * 70, y = H * 0.795;
    ctx.fillStyle = on ? colour : 'rgba(40,54,92,0.9)';
    ctx.beginPath(); ctx.roundRect(x, y, 62, 20, 5); ctx.fill();
    ctx.fillStyle = on ? '#10182e' : '#5d719c';
    ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, x + 31, y + 11);
  });
}

function render() {
  const h = state.heli;
  ctx.save();
  if (state.shake > 0.2) {
    ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake * 0.7);
  }
  drawSky(ctx, W, H, state.t, h ? h.x : 0);
  const cam = cameraFor();
  const project = drawCanyon(ctx, W, H, cam, state.t);
  const pad = hospitalPad();
  const padPoint = drawHospital(ctx, project, state.t);
  if (padPoint.dx < WORLD.viewDistance
    && (h.passenger || (state.survivors.every((s) => s.state !== 'waiting') && state.mode === 'playing'))) {
    drawTargetRing(ctx, padPoint, 40, state.t, '#7ef0c9');
  }
  drawSurvivorsAndFires(project);
  drawSearchlight(project);
  state.particles.draw(ctx);

  if (state.camera === 'cockpit') {
    drawCockpitFrame();
  } else {
    const hp = project(h.x, h.y, h.z);
    const u = state.camera === 'high' ? 38 : 52;
    drawCableAndPassenger(project);
    drawHelicopter(ctx, hp.sx, hp.sy, u, h, state.t);
  }
  ctx.restore();

  if (state.mode === 'title') { hud.titleScreen(ctx, W, H, state.t); return; }

  // ---- HUD layer ----
  const aglFt = Math.round((h.z - terrainHeight(h.x, h.y)) * 3.281);
  hud.bigReadout(ctx, 16, 14, 168, 'ALT · AGL', String(aglFt), 'FT', aglFt < 60);
  hud.bigReadout(ctx, 196, 14, 168, 'SPD', String(Math.round(airspeedKnots(h))), 'KT');
  hud.bigReadout(ctx, W - 184, 14, 168, 'HDG', String(Math.round(((h.heading % 360) + 360) % 360)).padStart(3, '0') + '°', 'MAG');
  hud.compassTape(ctx, W / 2, 14, ((h.heading % 360) + 360) % 360);
  hud.artificialHorizon(ctx, 92, H - 92, 62, h.bank, h.pitch);
  hud.gauge(ctx, 176, H - 138, 170, 'FUEL', h.fuel / 100, h.fuel < 32 ? '#ff5a5e' : '#ffd166', `${Math.round(h.fuel)}%`);
  hud.gauge(ctx, 176, H - 104, 170, 'HULL', h.hull / 100, h.hull < 45 ? '#ff5a5e' : '#7ef0c9', `${Math.max(0, Math.round(h.hull))}%`);
  const cableFrac = h.cable / 95;
  hud.gauge(ctx, 176, H - 70, 170, 'CABLE', cableFrac, '#ffb347', h.cable > 1 ? `${Math.round(h.cable)} M` : 'STOWED');
  hud.minimap(ctx, W - 356, H - 118, 340, 102, state);
  hud.missionPanel(ctx, W - 356, 100, 340, state);

  // Objective line, top-left under the readouts.
  const target = h.passenger ? null : nearestWaiting(state.survivors, h);
  const objective = h.passenger
    ? `▸ DELIVER ${h.passenger.name.toUpperCase()} — HOSPITAL PAD ${Math.round(horizontalDist(h, pad))} M`
    : target ? `▸ RESCUE ${target.name.toUpperCase()} — ${target.note} · ${Math.round(horizontalDist(h, target))} M`
      : '▸ ALL PICKED UP — HEAD FOR THE PAD';
  ctx.font = '700 15px "Segoe UI", system-ui, sans-serif';
  const ow = ctx.measureText(objective).width + 26;
  ctx.fillStyle = 'rgba(6,14,28,0.72)';
  ctx.beginPath(); ctx.roundRect(16, 100, ow, 32, 8); ctx.fill();
  ctx.strokeStyle = 'rgba(255,179,71,0.55)'; ctx.stroke();
  ctx.fillStyle = '#ffd166'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(objective, 29, 117);

  if (state.mode === 'playing') {
    const ready = winchReadiness(h, target);
    if (h.passenger) {
      const d = Math.round(horizontalDist(h, pad));
      hud.actionHint(ctx, W / 2, 152, d < 60 ? 'HOLD OVER THE PAD — LOWERING TO DECK' : `CARRYING ${h.passenger.name.toUpperCase()} · PAD ${d} M`, d < 60);
    } else if (target && horizontalDist(h, target) < 260) {
      hud.actionHint(ctx, W / 2, 152, ready.reason, ready.ok);
    }
  }
  if (state.banner && state.t < state.bannerUntil) {
    ctx.save();
    ctx.shadowColor = '#ffb347'; ctx.shadowBlur = 18;
    ctx.fillStyle = '#ffd166';
    ctx.font = '900 34px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(state.banner, W / 2, 96);
    ctx.restore();
  }
  if (state.radio && state.t < state.radioUntil) hud.radioLine(ctx, W / 2, H - 34, state.radio, state.t);
  if (state.mode === 'paused') hud.pauseScreen(ctx, W, H);
  if (state.mode === 'results') hud.resultsScreen(ctx, W, H, state);
}

// ---- screenshot poses (?shot=1..4): real game state, frozen for capture --
function poseShot(n) {
  resetShift();
  state.mode = 'playing';
  state.t = 14.6;
  const h = state.heli;
  const byName = (name) => state.survivors.find((s) => s.name === name);
  if (n === 1) {
    // Cover: winching Priya off the right ledge, searchlight locked on.
    const priya = byName('Priya');
    byName('Mara').state = 'delivered'; byName('Jonas').state = 'delivered';
    priya.state = 'on-hook';
    h.x = priya.x - 26; h.y = priya.y - 30; h.z = priya.z + 62;
    h.vx = 3; h.vy = 1; h.bank = -0.06; h.pitch = 0.03; h.heading = 94;
    h.winch = 'raising'; h.cable = 40; h.passenger = priya;
    h.fuel = 76; h.hull = 94;
    state.score = 2850; state.pickups = 3; state.timeLeft = 252;
    state.camera = 'chase';
    banner('PRIYA ON THE HOOK', 99);
    say(RADIO.attached('Priya'), 99);
  } else if (n === 2) {
    // Cockpit approach to the hospital pad carrying Wren.
    const wren = byName('Wren');
    for (const name of ['Mara', 'Jonas', 'Priya', 'Tomás']) byName(name).state = 'delivered';
    wren.state = 'on-hook';
    const pad = hospitalPad();
    h.x = pad.x - 430; h.y = pad.y - 66; h.z = pad.z + 58;
    h.vx = 21; h.vy = 4; h.bank = 0.09; h.pitch = 0.1; h.heading = 99;
    h.winch = 'carrying'; h.cable = 9; h.passenger = wren;
    h.fuel = 58; h.hull = 88;
    state.score = 6120; state.pickups = 5; state.timeLeft = 168;
    state.camera = 'cockpit';
    say(RADIO.aboard('Wren'), 99);
  } else if (n === 3) {
    // High camera, gust front + flare, cable going down to Tomás.
    const tomas = byName('Tomás');
    byName('Mara').state = 'delivered'; byName('Jonas').state = 'delivered'; byName('Priya').state = 'delivered';
    h.x = tomas.x - 60; h.y = tomas.y + 52; h.z = tomas.z + 74;
    h.vx = 6; h.vy = -8; h.bank = 0.24; h.pitch = 0.05; h.heading = 78;
    h.gust = -11.5;
    h.winch = 'lowering'; h.cable = 34;
    h.fuel = 64; h.hull = 82;
    state.score = 4300; state.pickups = 3; state.flares = 2; state.timeLeft = 205;
    state.windLabel = windLabel(h.gust);
    state.camera = 'high';
    state.particles.flare(W * 0.66, H * 0.4);
    state.particles.gustStreaks(W, H, -1);
    for (let i = 0; i < 26; i++) state.particles.update(0.05);
    say(RADIO.gust, 99);
  } else {
    // Shift report over the canyon after a clean sweep.
    for (const s of state.survivors) s.state = 'delivered';
    const pad = hospitalPad();
    h.x = pad.x - 260; h.y = pad.y - 90; h.z = pad.z + 70;
    h.vx = 9; h.bank = -0.08; h.heading = 92;
    h.fuel = 44; h.hull = 86;
    state.score = 9840; state.pickups = 6; state.flares = 3; state.timeLeft = 97;
    state.grade = 'S';
    state.endReason = endReasonFor(state);
    state.mode = 'results';
    state.camera = 'chase';
    state.particles.celebration(W * 0.62, H * 0.34);
    for (let i = 0; i < 12; i++) state.particles.update(0.05);
  }
  state.shot = n;
}

const shotParam = new URLSearchParams(location.search).get('shot');
if (shotParam) poseShot(Math.min(4, Math.max(1, Number(shotParam) || 1)));
else { resetShift(); state.mode = 'title'; state.radio = ''; }

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!state.shot) update(dt);
  else state.heli.rotor += 0.42; // frozen pose, live rotor blur
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Test hook for local grading (also handy for curious pilots in devtools).
window.__emberline = { state, resetShift, poseShot, terrainHeight, hospitalPad };
