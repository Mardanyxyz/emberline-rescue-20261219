// Emberline Canyon — the world model and its night renderer.
// The canyon is a meandering river corridor: every station along x has a
// centre line, a half width, wall heights and a floor height, all from
// layered sine noise so the whole valley is deterministic from one seed.
// Rendering is a painter's-algorithm pseudo-3D projection: far stations
// first, each drawn as river, floor, ledges and stratified walls.

export const WORLD = {
  length: 6400,          // metres of canyon, start pad to hospital cliff
  stationStep: 40,       // metres between cross-sections
  viewDistance: 1500,    // how far ahead stations are drawn
  ceiling: 340,          // soft altitude ceiling in metres
  hospitalX: 5850,       // cliff hospital pad station
  hospitalY: 150,        // pad lateral offset from canyon centre
  hospitalZ: 196,        // pad deck height
  startX: 120,
};

const TAU = Math.PI * 2;

// Deterministic hash noise in [0,1) — same valley every load, every shot.
export function hashNoise(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function smoothNoise(x, scale) {
  const i = Math.floor(x / scale);
  const f = x / scale - i;
  const u = f * f * (3 - 2 * f);
  return hashNoise(i) * (1 - u) + hashNoise(i + 1) * u;
}

// One cross-section of the canyon at station x.
export function canyonSection(x) {
  const centre = Math.sin(x * 0.00042) * 150 + Math.sin(x * 0.00135 + 1.7) * 62;
  const pinch = smoothNoise(x, 620);                       // narrow gates
  const halfWidth = 120 + pinch * 150;                     // 120..270 m
  const floorZ = 18 + smoothNoise(x + 9000, 480) * 26;     // river bench
  const leftWall = 210 + smoothNoise(x + 3000, 540) * 190;
  const rightWall = 210 + smoothNoise(x + 6000, 540) * 190;
  const ledgeL = floorZ + 55 + smoothNoise(x + 1200, 300) * 70;
  const ledgeR = floorZ + 55 + smoothNoise(x + 4200, 300) * 70;
  return { x, centre, halfWidth, floorZ, leftWall, rightWall, ledgeL, ledgeR };
}

// Height of the terrain surface under a world point (for collision + AGL).
export function terrainHeight(x, y) {
  const s = canyonSection(x);
  const d = Math.abs(y - s.centre);
  if (d < s.halfWidth * 0.42) return s.floorZ;                       // river bench
  if (d < s.halfWidth) {                                             // scree slope
    const t = (d - s.halfWidth * 0.42) / (s.halfWidth * 0.58);
    const ledge = y < s.centre ? s.ledgeL : s.ledgeR;
    return s.floorZ + (ledge - s.floorZ) * t * t;
  }
  const wall = y < s.centre ? s.leftWall : s.rightWall;              // cliff face
  const t = Math.min(1, (d - s.halfWidth) / 130);
  return (y < s.centre ? s.ledgeL : s.ledgeR) + (wall - 120) * t;
}

// Perspective projector for one camera. World: x along canyon, y lateral,
// z up. Camera looks along +x with a slight downward tilt.
export function makeProjector(cam, width, height) {
  const focal = height * 1.55;
  const horizon = height * 0.40 + cam.pitch * 90;
  return function project(x, y, z) {
    const dx = Math.max(6, x - cam.x);
    const scale = focal / dx;
    return {
      sx: width / 2 + (y - cam.y) * scale,
      sy: horizon + (cam.z - z) * scale,
      scale,
      dx,
    };
  };
}

const STARS = Array.from({ length: 190 }, (_, i) => ({
  x: hashNoise(i * 3 + 1), y: hashNoise(i * 3 + 2) * 0.42, r: 0.6 + hashNoise(i * 3 + 3) * 1.5,
  tw: hashNoise(i * 7) * TAU,
}));

export function drawSky(ctx, w, h, t, camX) {
  const grad = ctx.createLinearGradient(0, 0, 0, h * 0.62);
  grad.addColorStop(0, '#04071a');
  grad.addColorStop(0.45, '#0a1430');
  grad.addColorStop(0.8, '#1b2a52');
  grad.addColorStop(1, '#2c3a63');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  // Stars with a slow twinkle, parallaxed by camera travel.
  for (const s of STARS) {
    const sx = ((s.x - camX * 0.000012) % 1 + 1) % 1 * w;
    const a = 0.35 + 0.65 * Math.abs(Math.sin(t * 0.7 + s.tw));
    ctx.fillStyle = `rgba(220,232,255,${(a * 0.9).toFixed(3)})`;
    ctx.beginPath(); ctx.arc(sx, s.y * h, s.r, 0, TAU); ctx.fill();
  }
  // Moon with halo, upper right — the valley's only free light.
  const mx = w * 0.845, my = h * 0.13;
  const halo = ctx.createRadialGradient(mx, my, 8, mx, my, 120);
  halo.addColorStop(0, 'rgba(235,242,255,0.5)');
  halo.addColorStop(0.25, 'rgba(180,200,255,0.16)');
  halo.addColorStop(1, 'rgba(180,200,255,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(mx - 130, my - 130, 260, 260);
  ctx.fillStyle = '#eef3ff';
  ctx.beginPath(); ctx.arc(mx, my, 26, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(170,185,220,0.55)';
  for (const [ox, oy, r] of [[-8, -4, 6], [7, 8, 4.5], [10, -10, 3.5], [-13, 9, 3]]) {
    ctx.beginPath(); ctx.arc(mx + ox, my + oy, r, 0, TAU); ctx.fill();
  }
  // Far ridge silhouettes.
  for (const [base, amp, col, seed] of [[0.46, 46, '#131f42', 40], [0.52, 34, '#0d1734', 90]]) {
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.moveTo(0, h);
    for (let px = 0; px <= w; px += 32) {
      const n = smoothNoise(px + camX * 0.05 + seed * 100, 190);
      ctx.lineTo(px, h * base - n * amp);
    }
    ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
  }
}

// Stratified rock band colour by height — ember-lit near the floor,
// blue-grey toward the rim, with a warm bounce on the moon side.
function rockColour(z, side, shade) {
  const t = Math.max(0, Math.min(1, z / 380));
  const band = Math.floor(z / 26) % 2 === 0 ? 1 : 0.965;
  const warm = side > 0 ? 1.14 : 0.88;
  const r = Math.round((40 + t * 34) * band * warm * shade + 14);
  const g = Math.round((36 + t * 38) * band * shade + 12);
  const b = Math.round((58 + t * 58) * band * shade + 22);
  return `rgb(${r},${g},${b})`;
}

function quad(ctx, a, b, c, d, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.lineTo(c.sx, c.sy); ctx.lineTo(d.sx, d.sy);
  ctx.closePath(); ctx.fill();
}

// Draw the canyon from far to near. Each station pair becomes: left wall
// strata, right wall strata, scree slopes, river bench with moon glitter.
export function drawCanyon(ctx, w, h, cam, t) {
  const project = makeProjector(cam, w, h);
  const startX = Math.floor(cam.x / WORLD.stationStep) * WORLD.stationStep;
  const sections = [];
  for (let x = startX + WORLD.viewDistance; x >= startX - WORLD.stationStep; x -= WORLD.stationStep) {
    sections.push(canyonSection(x));
  }
  for (let i = 0; i < sections.length - 1; i++) {
    const far = sections[i], near = sections[i + 1];
    const fog = Math.max(0.25, 1 - (far.x - cam.x) / WORLD.viewDistance);
    const P = (s, yOff, z) => project(s.x, s.centre + yOff, z);
    // Walls in horizontal strata so the cliff reads as layered rock.
    for (const side of [-1, 1]) {
      const ledge = side < 0 ? 'ledgeL' : 'ledgeR';
      const wall = side < 0 ? 'leftWall' : 'rightWall';
      const bands = 5;
      for (let b = 0; b < bands; b++) {
        const f0 = b / bands, f1 = (b + 1) / bands;
        const zFar0 = far[ledge] + (far[wall] - far[ledge]) * f0;
        const zFar1 = far[ledge] + (far[wall] - far[ledge]) * f1;
        const zNear0 = near[ledge] + (near[wall] - near[ledge]) * f0;
        const zNear1 = near[ledge] + (near[wall] - near[ledge]) * f1;
        const yFar0 = side * (far.halfWidth + f0 * 150);
        const yFar1 = side * (far.halfWidth + f1 * 150);
        const yNear0 = side * (near.halfWidth + f0 * 150);
        const yNear1 = side * (near.halfWidth + f1 * 150);
        quad(ctx, P(far, yFar0, zFar0), P(far, yFar1, zFar1), P(near, yNear1, zNear1), P(near, yNear0, zNear0),
          rockColour((zFar0 + zFar1) / 2, side, 0.45 + fog * 0.75));
      }
      // Scree slope from river bench up to the ledge.
      quad(ctx, P(far, side * far.halfWidth * 0.42, far.floorZ), P(far, side * far.halfWidth, far[ledge]),
        P(near, side * near.halfWidth, near[ledge]), P(near, side * near.halfWidth * 0.42, near.floorZ),
        rockColour(far[ledge] * 0.7, side, 0.4 + fog * 0.7));
      // Pine silhouettes standing on the ledge line.
      if (hashNoise(far.x * 0.13 + side) > 0.45) {
        const base = P(far, side * (far.halfWidth + 26), far[ledge] + 26);
        const s = Math.max(2, base.scale * 15);
        ctx.fillStyle = `rgba(8,26,24,${0.55 + fog * 0.45})`;
        for (let k = 0; k < 3; k++) {
          const tw = s * (1 - k * 0.26), ty = base.sy - k * s * 0.62;
          ctx.beginPath();
          ctx.moveTo(base.sx - tw / 2, ty); ctx.lineTo(base.sx + tw / 2, ty); ctx.lineTo(base.sx, ty - s * 0.95);
          ctx.closePath(); ctx.fill();
        }
      }
    }
    // River bench + water ribbon with animated moon glitter.
    quad(ctx, P(far, -far.halfWidth * 0.42, far.floorZ), P(far, far.halfWidth * 0.42, far.floorZ),
      P(near, near.halfWidth * 0.42, near.floorZ), P(near, -near.halfWidth * 0.42, near.floorZ),
      `rgb(${Math.round(16 * fog + 6)},${Math.round(24 * fog + 8)},${Math.round(38 * fog + 12)})`);
    const glit = 0.5 + 0.5 * Math.sin(t * 2.2 + far.x * 0.05);
    quad(ctx, P(far, -far.halfWidth * 0.16, far.floorZ + 0.6), P(far, far.halfWidth * 0.2, far.floorZ + 0.6),
      P(near, near.halfWidth * 0.2, near.floorZ + 0.6), P(near, -near.halfWidth * 0.16, near.floorZ + 0.6),
      `rgba(120,180,235,${(0.10 + glit * 0.16) * fog})`);
  }
  return project;
}

// A glowing rescue ring standing over a survivor / pad — the target marker
// the brief asks for, readable at thumbnail size.
export function drawTargetRing(ctx, p, radiusM, t, colour) {
  const r = Math.max(7, radiusM * p.scale);
  const pulse = 1 + Math.sin(t * 3.2) * 0.07;
  ctx.save();
  ctx.strokeStyle = colour;
  ctx.lineWidth = Math.max(2, r * 0.09);
  ctx.shadowColor = colour;
  ctx.shadowBlur = 16;
  ctx.beginPath(); ctx.ellipse(p.sx, p.sy, r * pulse, r * 0.36 * pulse, 0, 0, TAU); ctx.stroke();
  ctx.globalAlpha = 0.5;
  ctx.beginPath(); ctx.ellipse(p.sx, p.sy, r * 0.68 * pulse, r * 0.24 * pulse, 0, 0, TAU); ctx.stroke();
  ctx.restore();
}

// Cliff hospital: lit block, red-cross beacon, pad with edge lights and a
// big H — the delivery target at the end of the canyon.
export function drawHospital(ctx, project, t) {
  const s = canyonSection(WORLD.hospitalX);
  const padY = s.centre + WORLD.hospitalY;
  const padZ = WORLD.hospitalZ;
  const c = project(WORLD.hospitalX, padY, padZ);
  if (c.dx > WORLD.viewDistance || c.dx < 8) return c;
  const u = c.scale; // pixels per metre at the pad
  // Support trestle down the cliff.
  ctx.strokeStyle = 'rgba(90,110,160,0.8)';
  ctx.lineWidth = Math.max(1, u * 1.4);
  for (const dx of [-26, 26]) {
    const top = project(WORLD.hospitalX + dx, padY, padZ - 2);
    const bot = project(WORLD.hospitalX + dx * 0.4, padY + 30, padZ - 95);
    ctx.beginPath(); ctx.moveTo(top.sx, top.sy); ctx.lineTo(bot.sx, bot.sy); ctx.stroke();
  }
  // Hospital block behind the pad, windows lit.
  const b0 = project(WORLD.hospitalX + 58, padY + 6, padZ);
  const bw = 74 * u, bh = 52 * u;
  ctx.fillStyle = '#1a2447';
  ctx.fillRect(b0.sx - bw / 2, b0.sy - bh, bw, bh);
  ctx.fillStyle = '#232f5c';
  ctx.fillRect(b0.sx - bw / 2, b0.sy - bh, bw, Math.max(2, 4 * u));
  for (let r = 0; r < 4; r++) for (let col = 0; col < 7; col++) {
    if (hashNoise(r * 17 + col * 31) < 0.32) continue;
    ctx.fillStyle = hashNoise(r + col * 7) > 0.75 ? '#bfe8ff' : '#ffd98a';
    ctx.fillRect(b0.sx - bw / 2 + (col + 0.6) * bw / 7.6, b0.sy - bh + (r + 0.7) * bh / 5.2, bw / 13, bh / 9);
  }
  // Red cross beacon on the roof, pulsing.
  const cross = project(WORLD.hospitalX + 58, padY + 6, padZ + 58);
  const cs = Math.max(5, 9 * u) * (1 + Math.sin(t * 2.4) * 0.12);
  ctx.save();
  ctx.fillStyle = '#ff4d5e'; ctx.shadowColor = '#ff4d5e'; ctx.shadowBlur = 18;
  ctx.fillRect(cross.sx - cs * 0.32, cross.sy - cs, cs * 0.64, cs * 2);
  ctx.fillRect(cross.sx - cs, cross.sy - cs * 0.32, cs * 2, cs * 0.64);
  ctx.restore();
  // Pad deck: dark octagon feel via ellipse, white ring, H, edge lights.
  const rx = 34 * u, ry = 13 * u;
  ctx.fillStyle = '#141c36';
  ctx.beginPath(); ctx.ellipse(c.sx, c.sy, rx, ry, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#e8f1ff'; ctx.lineWidth = Math.max(1.5, 1.6 * u);
  ctx.beginPath(); ctx.ellipse(c.sx, c.sy, rx * 0.86, ry * 0.86, 0, 0, TAU); ctx.stroke();
  ctx.fillStyle = '#ffd166';
  ctx.font = `700 ${Math.max(9, 26 * u)}px system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('H', c.sx, c.sy + 1);
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * TAU + t * 0.0;
    const lx = c.sx + Math.cos(a) * rx, ly = c.sy + Math.sin(a) * ry;
    const on = Math.sin(t * 4 - i * 1.3) > -0.2;
    ctx.fillStyle = on ? '#7ef0c9' : '#1d4a3a';
    ctx.beginPath(); ctx.arc(lx, ly, Math.max(1.6, 1.7 * u), 0, TAU); ctx.fill();
  }
  return c;
}
