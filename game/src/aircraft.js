// The rescue helicopter: hover physics, winch state machine and the big
// chase-view airframe drawing. Unlike a fixed-wing racer this craft can
// stop in the air — the whole game is about holding a hover over a ledge
// while the cable goes down, then carrying a person on the hook.

export const HELI = {
  maxSpeed: 58,        // m/s forward
  maxClimb: 17,        // m/s vertical
  maxStrafe: 26,       // m/s lateral
  cableMax: 95,        // metres of winch cable
  cableRate: 26,       // m/s payout / reel-in
  hoverRadius: 85,     // horizontal window for a winch pickup
  fuelBurn: 0.62,      // units per second at cruise, more at boost
};

export function createHelicopter(startX, startY, startZ) {
  return {
    x: startX, y: startY, z: startZ,
    vx: 0, vy: 0, vz: 0,
    heading: 90,        // degrees, 090 = up-canyon
    bank: 0, pitch: 0,  // visual attitude, radians
    rotor: 0,           // rotor phase
    fuel: 100, hull: 100,
    cable: 0,           // metres paid out
    winch: 'stowed',    // stowed | lowering | attached | raising | carrying
    passenger: null,    // survivor object on the hook
    searchlight: { dx: 0.35, dy: 0 }, // mouse-aimed light offset
    flareCooldown: 0,
    gust: 0,            // current lateral wind push
  };
}

// Integrate one physics step. input: {throttle, strafe, climb, boost} in
// [-1,1]; wind is the gust force for this frame. Returns events that fired
// (wall scrape, ground strike) so main can score and shake.
export function stepHelicopter(h, input, dt, terrainAt) {
  const events = [];
  const accel = input.boost ? 1.7 : 1;
  const targetVx = input.throttle * HELI.maxSpeed * accel;
  const targetVy = input.strafe * HELI.maxStrafe + h.gust;
  const targetVz = input.climb * HELI.maxClimb;
  const ease = (v, target, rate) => v + (target - v) * Math.min(1, rate * dt);
  h.vx = ease(h.vx, targetVx, 0.85);
  h.vy = ease(h.vy, targetVy, 1.25);
  h.vz = ease(h.vz, targetVz, 1.6);
  // A person on the cable pendulums: drag + a slow sway the pilot feels.
  if (h.passenger) {
    h.vx = ease(h.vx, h.vx * 0.94, 1);
    h.vy += Math.sin(performance.now() * 0.0016) * 1.9 * dt;
  }
  h.x += h.vx * dt;
  h.y += h.vy * dt;
  h.z += h.vz * dt;
  h.x = Math.max(40, Math.min(6320, h.x));
  h.z = Math.min(340, h.z);
  const ground = terrainAt(h.x, h.y);
  if (h.z < ground + 7) {
    const impact = -h.vz;
    h.z = ground + 7;
    if (impact > 6) { h.hull -= (impact - 5) * 2.4; events.push('hard-landing'); }
    else if (Math.abs(h.vx) > 22 || Math.abs(h.vy) > 16) { h.hull -= 4; events.push('scrape'); }
    h.vz = Math.max(0, h.vz);
  }
  // Visual attitude follows the velocity vector, eased for weight.
  h.bank = ease(h.bank, -h.vy * 0.016, 3.2);
  h.pitch = ease(h.pitch, h.vx * 0.0042 - h.vz * 0.006, 3.2);
  h.heading = 90 + Math.atan2(h.vy, Math.max(6, Math.abs(h.vx) + 14)) * 38;
  h.rotor += dt * (26 + Math.abs(h.vz) * 0.35);
  h.fuel = Math.max(0, h.fuel - HELI.fuelBurn * dt * (input.boost ? 2.1 : 1) * (1 + Math.abs(h.vz) / 40));
  h.flareCooldown = Math.max(0, h.flareCooldown - dt);
  return events;
}

export function airspeedKnots(h) {
  return Math.hypot(h.vx, h.vy) * 1.944;
}

// Winch logic. survivor is the nearest waiting person (or null); the pad is
// {x,y,z}. Returns a string event for radio/score handling.
export function stepWinch(h, survivor, pad, dt) {
  if (h.winch === 'lowering') {
    h.cable = Math.min(HELI.cableMax, h.cable + HELI.cableRate * dt);
    if (survivor && h.cable >= h.z - survivor.z - 4 && horizontalDist(h, survivor) < HELI.hoverRadius) {
      h.winch = 'attached';
      h.passenger = survivor;
      survivor.state = 'on-hook';
      return 'attached';
    }
    if (h.cable >= HELI.cableMax) { h.winch = 'raising'; return 'cable-full'; }
  } else if (h.winch === 'attached') {
    h.winch = 'raising';
  } else if (h.winch === 'raising') {
    h.cable = Math.max(9, h.cable - HELI.cableRate * 0.82 * dt);
    if (h.cable <= 9.5) { h.winch = h.passenger ? 'carrying' : 'stowed'; return h.passenger ? 'aboard' : 'stowed'; }
  } else if (h.winch === 'carrying') {
    const overPad = Math.hypot(h.x - pad.x, h.y - pad.y) < 46 && h.z - pad.z > 10 && h.z - pad.z < 78
      && Math.hypot(h.vx, h.vy) < 17;
    if (overPad) {
      const person = h.passenger;
      h.passenger = null;
      h.winch = 'stowed';
      h.cable = 0;
      person.state = 'delivered';
      return 'delivered';
    }
  }
  return null;
}

export function horizontalDist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// Can the winch be deployed right now? Returns {ok, reason} for the HUD hint.
export function winchReadiness(h, survivor) {
  if (h.winch !== 'stowed') return { ok: false, reason: 'WINCH BUSY' };
  if (!survivor) return { ok: false, reason: 'NO SURVIVOR IN RANGE' };
  const d = horizontalDist(h, survivor);
  const above = h.z - survivor.z;
  if (d > HELI.hoverRadius) return { ok: false, reason: `CLOSE TO ${Math.round(d)} M` };
  if (above < 22) return { ok: false, reason: 'CLIMB — TOO LOW FOR CABLE' };
  if (above > HELI.cableMax) return { ok: false, reason: 'DESCEND — CABLE TOO SHORT' };
  if (Math.hypot(h.vx, h.vy) > 15) return { ok: false, reason: 'SLOW TO A HOVER' };
  return { ok: true, reason: 'SPACE — LOWER WINCH' };
}

const TAU = Math.PI * 2;

// The airframe, drawn large from behind-above: fuselage with rescue livery,
// glass cockpit lit from inside, tail boom + fin, skids, blurred main rotor
// disc, tail rotor, nav lights and the belly searchlight housing.
export function drawHelicopter(ctx, cx, cy, s, h, t) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(h.bank * 0.85);
  const u = s; // unit: fuselage half-width in px
  // Rotor wash shadow glow under the craft.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(0, u * 1.5, u * 2.5, u * 0.5, 0, 0, TAU); ctx.fill();
  // Tail boom sweeping back-left with fin and tail rotor.
  ctx.fillStyle = '#d8433a';
  ctx.beginPath();
  ctx.moveTo(-u * 0.5, -u * 0.1);
  ctx.quadraticCurveTo(-u * 2.6, -u * 0.55, -u * 3.7, -u * 0.95);
  ctx.lineTo(-u * 3.62, -u * 0.55);
  ctx.quadraticCurveTo(-u * 2.4, -u * 0.05, -u * 0.45, u * 0.35);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f4f6fb';
  ctx.beginPath();
  ctx.moveTo(-u * 3.78, -u * 1.55); ctx.lineTo(-u * 3.35, -u * 1.5);
  ctx.lineTo(-u * 3.55, -u * 0.5); ctx.lineTo(-u * 3.85, -u * 0.55);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffb347';
  ctx.font = `800 ${Math.round(u * 0.42)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('SAR', -u * 3.58, -u * 0.95);
  const tr = t * 55;
  ctx.strokeStyle = 'rgba(230,238,255,0.75)';
  ctx.lineWidth = Math.max(1.5, u * 0.07);
  for (let i = 0; i < 2; i++) {
    const a = tr + i * Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(-u * 3.62 + Math.cos(a) * u * 0.52, -u * 1.05 + Math.sin(a) * u * 0.52);
    ctx.lineTo(-u * 3.62 - Math.cos(a) * u * 0.52, -u * 1.05 - Math.sin(a) * u * 0.52);
    ctx.stroke();
  }
  // Skids.
  ctx.strokeStyle = '#2b3350';
  ctx.lineWidth = Math.max(2, u * 0.11);
  for (const sx of [-0.72, 0.72]) {
    ctx.beginPath();
    ctx.moveTo(u * sx, u * 0.62); ctx.lineTo(u * (sx * 1.25), u * 1.28);
    ctx.lineTo(u * (sx * 1.25) + u * 0.9, u * 1.28);
    ctx.stroke();
  }
  // Fuselage: rescue red over white, rounded cabin.
  const body = ctx.createLinearGradient(0, -u * 1.1, 0, u * 1.05);
  body.addColorStop(0, '#ff6a55');
  body.addColorStop(0.45, '#e2483c');
  body.addColorStop(0.72, '#f4f6fb');
  body.addColorStop(1, '#c9d4ea');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-u * 1.05, u * 0.55);
  ctx.quadraticCurveTo(-u * 1.25, -u * 0.75, -u * 0.35, -u * 1.02);
  ctx.quadraticCurveTo(u * 0.75, -u * 1.12, u * 1.28, -u * 0.35);
  ctx.quadraticCurveTo(u * 1.52, u * 0.3, u * 1.05, u * 0.78);
  ctx.quadraticCurveTo(u * 0.2, u * 1.05, -u * 0.6, u * 0.9);
  ctx.quadraticCurveTo(-u * 1.0, u * 0.82, -u * 1.05, u * 0.55);
  ctx.closePath(); ctx.fill();
  // Lit cockpit glass with instrument glow and pilot silhouette.
  const glass = ctx.createLinearGradient(0, -u, 0, u * 0.2);
  glass.addColorStop(0, '#9fe8ff');
  glass.addColorStop(0.55, '#2e7fb8');
  glass.addColorStop(1, '#123a5e');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(u * 0.05, -u * 0.92);
  ctx.quadraticCurveTo(u * 0.95, -u * 0.98, u * 1.3, -u * 0.32);
  ctx.quadraticCurveTo(u * 1.38, u * 0.18, u * 0.95, u * 0.3);
  ctx.lineTo(u * 0.12, u * 0.22);
  ctx.quadraticCurveTo(-u * 0.12, -u * 0.4, u * 0.05, -u * 0.92);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(10,18,36,0.85)';
  ctx.beginPath(); ctx.arc(u * 0.62, -u * 0.28, u * 0.21, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(u * 0.62, u * 0.14, u * 0.3, u * 0.26, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(126,240,201,0.9)';
  for (let i = 0; i < 4; i++) ctx.fillRect(u * (0.98 + i * 0.001), u * (-0.05 + i * 0.11), u * 0.16, u * 0.055);
  // Cabin window + rescue cross + winch arm on the starboard side.
  ctx.fillStyle = '#bfe8ff';
  ctx.beginPath(); ctx.roundRect(-u * 0.78, -u * 0.62, u * 0.52, u * 0.5, u * 0.12); ctx.fill();
  ctx.fillStyle = '#ff4d5e';
  ctx.fillRect(-u * 0.6, u * 0.18, u * 0.16, u * 0.48);
  ctx.fillRect(-u * 0.76, u * 0.34, u * 0.48, u * 0.16);
  ctx.strokeStyle = '#39466e';
  ctx.lineWidth = Math.max(2, u * 0.13);
  ctx.beginPath(); ctx.moveTo(u * 0.55, -u * 0.55); ctx.lineTo(u * 1.45, -u * 0.72); ctx.stroke();
  ctx.fillStyle = '#ffb347';
  ctx.beginPath(); ctx.arc(u * 1.45, -u * 0.72, u * 0.14, 0, TAU); ctx.fill();
  // Engine deck + exhaust shimmer.
  ctx.fillStyle = '#39466e';
  ctx.beginPath(); ctx.roundRect(-u * 0.55, -u * 1.28, u * 1.05, u * 0.34, u * 0.14); ctx.fill();
  ctx.fillStyle = 'rgba(255,170,90,0.5)';
  ctx.beginPath(); ctx.ellipse(-u * 0.72, -u * 1.08, u * 0.22, u * 0.1, 0, 0, TAU); ctx.fill();
  // Main rotor: translucent disc + two blade sweeps + hub.
  ctx.fillStyle = 'rgba(210,225,255,0.13)';
  ctx.beginPath(); ctx.ellipse(0, -u * 1.42, u * 3.55, u * 0.42, h.bank * 0.4, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(235,242,255,0.85)';
  ctx.lineWidth = Math.max(2, u * 0.09);
  for (let i = 0; i < 2; i++) {
    const a = h.rotor + i * Math.PI / 2;
    const bx = Math.cos(a) * u * 3.5, by = Math.sin(a) * u * 0.4;
    ctx.beginPath(); ctx.moveTo(-bx, -u * 1.42 - by); ctx.lineTo(bx, -u * 1.42 + by); ctx.stroke();
  }
  ctx.fillStyle = '#232c4a';
  ctx.beginPath(); ctx.arc(0, -u * 1.42, u * 0.17, 0, TAU); ctx.fill();
  // Nav lights: red port, green starboard, white strobe.
  const strobe = (t * 1.4) % 1 < 0.08;
  for (const [lx, ly, col] of [[-u * 1.1, u * 0.4, '#ff4d5e'], [u * 1.42, u * 0.35, '#39ff9a']]) {
    ctx.save(); ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 14;
    ctx.beginPath(); ctx.arc(lx, ly, u * 0.11, 0, TAU); ctx.fill(); ctx.restore();
  }
  if (strobe) {
    ctx.save(); ctx.fillStyle = '#ffffff'; ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 22;
    ctx.beginPath(); ctx.arc(-u * 3.62, -u * 1.62, u * 0.12, 0, TAU); ctx.fill(); ctx.restore();
  }
  // Belly searchlight housing.
  ctx.fillStyle = '#232c4a';
  ctx.beginPath(); ctx.arc(u * 0.55, u * 0.92, u * 0.2, 0, TAU); ctx.fill();
  ctx.fillStyle = '#ffe9b0';
  ctx.beginPath(); ctx.arc(u * 0.55, u * 0.98, u * 0.12, 0, TAU); ctx.fill();
  ctx.restore();
}

// A survivor figure: hi-vis jacket, waving arm, headlamp — drawn at world
// scale on a ledge or hanging on the cable.
export function drawSurvivor(ctx, sx, sy, s, t, onHook) {
  const u = Math.max(3, s);
  ctx.save();
  ctx.translate(sx, sy);
  const wave = onHook ? Math.sin(t * 2.2) * 0.25 : Math.sin(t * 6.5) * 0.85;
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = Math.max(1.6, u * 0.34);
  ctx.lineCap = 'round';
  // Legs.
  ctx.beginPath(); ctx.moveTo(0, -u * 0.9); ctx.lineTo(-u * 0.34, 0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -u * 0.9); ctx.lineTo(u * 0.34, onHook ? -u * 0.22 : 0); ctx.stroke();
  // Torso hi-vis.
  ctx.strokeStyle = '#ff8c2e';
  ctx.lineWidth = Math.max(2.2, u * 0.52);
  ctx.beginPath(); ctx.moveTo(0, -u * 0.85); ctx.lineTo(0, -u * 1.75); ctx.stroke();
  // Arms: one waving hard, one holding the harness.
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = Math.max(1.6, u * 0.3);
  ctx.beginPath(); ctx.moveTo(0, -u * 1.62);
  ctx.lineTo(u * (0.75 + wave * 0.3), -u * (2.35 + Math.abs(wave) * 0.3)); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -u * 1.62); ctx.lineTo(-u * 0.55, -u * 1.05); ctx.stroke();
  // Head + headlamp beam dot.
  ctx.fillStyle = '#f2c79b';
  ctx.beginPath(); ctx.arc(0, -u * 2.05, u * 0.34, 0, TAU); ctx.fill();
  ctx.save(); ctx.fillStyle = '#fff3c4'; ctx.shadowColor = '#ffe9b0'; ctx.shadowBlur = 12;
  ctx.beginPath(); ctx.arc(u * 0.2, -u * 2.12, u * 0.13, 0, TAU); ctx.fill(); ctx.restore();
  ctx.restore();
}
