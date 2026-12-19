// Cockpit HUD: the big readable ALT / SPD / HDG numerals the brief asks
// for, a compass tape, artificial horizon, fuel + hull gauges, a canyon
// minimap with survivor pips, mission panel, radio line and menu screens.
// Everything is drawn in a lit-instrument style: dark glass, cyan-green
// phosphor, amber warnings.

const TAU = Math.PI * 2;
export const HUD_COLOURS = {
  glass: 'rgba(6,14,28,0.72)',
  edge: 'rgba(126,240,201,0.55)',
  phosphor: '#7ef0c9',
  amber: '#ffb347',
  red: '#ff5a5e',
  ink: '#e8f1ff',
  dim: '#8fa5c8',
};

function panel(ctx, x, y, w, h, r = 10) {
  ctx.fillStyle = HUD_COLOURS.glass;
  ctx.strokeStyle = HUD_COLOURS.edge;
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); ctx.stroke();
}

function label(ctx, text, x, y, size, colour, align = 'left', weight = 700) {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

// One big instrument readout: label over huge numerals with a unit.
export function bigReadout(ctx, x, y, w, name, value, unit, warn = false) {
  panel(ctx, x, y, w, 74);
  label(ctx, name, x + 12, y + 16, 13, HUD_COLOURS.dim);
  const colour = warn ? HUD_COLOURS.red : HUD_COLOURS.phosphor;
  ctx.save();
  ctx.shadowColor = colour; ctx.shadowBlur = 12;
  label(ctx, value, x + 12, y + 47, 36, colour, 'left', 800);
  ctx.restore();
  label(ctx, unit, x + w - 10, y + 52, 13, HUD_COLOURS.dim, 'right');
}

// Compass tape across the top centre with cardinal ticks and a lubber line.
export function compassTape(ctx, cx, y, heading) {
  const w = 430, h = 40;
  panel(ctx, cx - w / 2, y, w, h, 8);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(cx - w / 2, y, w, h, 8); ctx.clip();
  const pxPerDeg = w / 110;
  for (let d = -70; d <= 70; d += 5) {
    const deg = ((Math.round(heading / 5) * 5 + d) % 360 + 360) % 360;
    const x = cx + (deg - heading + (deg - heading > 180 ? -360 : deg - heading < -180 ? 360 : 0)) * pxPerDeg;
    if (x < cx - w / 2 + 4 || x > cx + w / 2 - 4) continue;
    const major = deg % 30 === 0;
    ctx.strokeStyle = major ? HUD_COLOURS.ink : HUD_COLOURS.dim;
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath(); ctx.moveTo(x, y + h - 6); ctx.lineTo(x, y + h - (major ? 18 : 12)); ctx.stroke();
    if (major) {
      const card = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[deg];
      label(ctx, card || String(deg / 10).padStart(2, '0'), x, y + 13, 14,
        card ? HUD_COLOURS.amber : HUD_COLOURS.ink, 'center', 800);
    }
  }
  ctx.restore();
  ctx.fillStyle = HUD_COLOURS.amber;
  ctx.beginPath();
  ctx.moveTo(cx - 7, y + h + 2); ctx.lineTo(cx + 7, y + h + 2); ctx.lineTo(cx, y + h - 8);
  ctx.closePath(); ctx.fill();
}

// Artificial horizon ball with pitch ladder, bank ticks and fixed wings.
export function artificialHorizon(ctx, cx, cy, r, bank, pitch) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-bank);
  const pitchPx = pitch * r * 2.4;
  ctx.fillStyle = '#1d4e79';
  ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#5a3d22';
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, pitchPx); ctx.lineTo(r * 1.6, pitchPx); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.4;
  for (const p of [-20, -10, 10, 20]) {
    const yy = pitchPx - p * r * 0.042;
    const half = p % 20 === 0 ? r * 0.34 : r * 0.2;
    ctx.beginPath(); ctx.moveTo(-half, yy); ctx.lineTo(half, yy); ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = HUD_COLOURS.edge; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = HUD_COLOURS.amber; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy); ctx.lineTo(cx - r * 0.2, cy); ctx.lineTo(cx - r * 0.12, cy + r * 0.14);
  ctx.moveTo(cx + r * 0.62, cy); ctx.lineTo(cx + r * 0.2, cy); ctx.lineTo(cx + r * 0.12, cy + r * 0.14);
  ctx.stroke();
  ctx.fillStyle = HUD_COLOURS.amber;
  ctx.beginPath(); ctx.arc(cx, cy, 3, 0, TAU); ctx.fill();
}

// Horizontal gauge with a coloured fill and a low warning flash.
export function gauge(ctx, x, y, w, name, frac, colour, text) {
  label(ctx, name, x, y, 12, HUD_COLOURS.dim);
  ctx.fillStyle = 'rgba(20,32,58,0.9)';
  ctx.beginPath(); ctx.roundRect(x, y + 9, w, 11, 5); ctx.fill();
  ctx.fillStyle = colour;
  if (frac > 0.01) { ctx.beginPath(); ctx.roundRect(x, y + 9, w * Math.min(1, frac), 11, 5); ctx.fill(); }
  label(ctx, text, x + w, y, 12, HUD_COLOURS.ink, 'right');
}

// Canyon minimap: the meandering corridor, hospital cross, survivor pips,
// the helicopter arrow and the active target ring.
export function minimap(ctx, x, y, w, h, state) {
  panel(ctx, x, y, w, h);
  label(ctx, 'EMBERLINE CANYON', x + 10, y + 13, 11, HUD_COLOURS.dim);
  const mapX = (wx) => x + 12 + (wx / 6400) * (w - 24);
  const mapY = (wy) => y + h / 2 + 8 + wy * 0.055;
  ctx.strokeStyle = 'rgba(110,160,230,0.75)';
  ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath();
  for (let wx = 0; wx <= 6400; wx += 160) {
    const centre = Math.sin(wx * 0.00042) * 150 + Math.sin(wx * 0.00135 + 1.7) * 62;
    const px = mapX(wx), py = mapY(centre);
    if (wx === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();
  // Hospital.
  const hx = mapX(5850), hy = mapY(Math.sin(5850 * 0.00042) * 150 + Math.sin(5850 * 0.00135 + 1.7) * 62 + 150);
  ctx.fillStyle = HUD_COLOURS.red;
  ctx.fillRect(hx - 2, hy - 6, 4, 12); ctx.fillRect(hx - 6, hy - 2, 12, 4);
  // Survivors.
  for (const s of state.survivors) {
    if (s.state === 'delivered') continue;
    ctx.fillStyle = s.state === 'waiting' ? HUD_COLOURS.amber : HUD_COLOURS.phosphor;
    ctx.beginPath(); ctx.arc(mapX(s.x), mapY(s.y), 3.4, 0, TAU); ctx.fill();
  }
  // Helicopter arrow.
  const px = mapX(state.heli.x), py = mapY(state.heli.y);
  ctx.save();
  ctx.translate(px, py);
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 8;
  ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(-5, -4.5); ctx.lineTo(-2.5, 0); ctx.lineTo(-5, 4.5);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

// Mission panel: rescued count pips, score, clock, wind readout.
export function missionPanel(ctx, x, y, w, state) {
  panel(ctx, x, y, w, 92);
  label(ctx, 'RESCUE', x + 12, y + 16, 12, HUD_COLOURS.dim);
  for (let i = 0; i < state.survivors.length; i++) {
    const s = state.survivors[i];
    const cx = x + 22 + i * 27, cy = y + 40;
    ctx.fillStyle = s.state === 'delivered' ? HUD_COLOURS.phosphor
      : s.state === 'waiting' ? 'rgba(255,179,71,0.28)' : HUD_COLOURS.amber;
    ctx.strokeStyle = s.state === 'delivered' ? HUD_COLOURS.phosphor : HUD_COLOURS.amber;
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(cx, cy, 10, 0, TAU); ctx.fill(); ctx.stroke();
    label(ctx, s.state === 'delivered' ? '✓' : String(i + 1), cx, cy + 0.5, 12,
      s.state === 'delivered' ? '#06281c' : HUD_COLOURS.amber, 'center', 800);
  }
  const mm = String(Math.floor(state.timeLeft / 60));
  const ss = String(Math.floor(state.timeLeft % 60)).padStart(2, '0');
  label(ctx, `⏱ ${mm}:${ss}`, x + w - 12, y + 16, 17,
    state.timeLeft < 45 ? HUD_COLOURS.red : HUD_COLOURS.ink, 'right', 800);
  label(ctx, `SCORE ${state.score}`, x + 12, y + 72, 16, HUD_COLOURS.amber, 'left', 800);
  const wind = state.windLabel;
  label(ctx, wind, x + w - 12, y + 72, 13,
    Math.abs(state.heli.gust) > 7 ? HUD_COLOURS.red : HUD_COLOURS.dim, 'right', 700);
}

// Radio line with a callsign chip, bottom centre.
export function radioLine(ctx, cx, y, text, t) {
  if (!text) return;
  ctx.font = '600 16px "Segoe UI", system-ui, sans-serif';
  const w = ctx.measureText(text).width + 128;
  panel(ctx, cx - w / 2, y - 17, w, 34, 8);
  ctx.fillStyle = HUD_COLOURS.amber;
  ctx.beginPath(); ctx.roundRect(cx - w / 2 + 8, y - 11, 62, 22, 5); ctx.fill();
  label(ctx, '◉ OPS', cx - w / 2 + 39, y + 0.5, 12, '#231603', 'center', 800);
  const blink = Math.sin(t * 5) > 0 ? 1 : 0.35;
  ctx.fillStyle = `rgba(255,90,94,${blink})`;
  ctx.beginPath(); ctx.arc(cx - w / 2 + 82, y, 4, 0, TAU); ctx.fill();
  label(ctx, text, cx - w / 2 + 96, y + 0.5, 16, HUD_COLOURS.ink);
}

// Centre-screen action hint (winch readiness, delivery window).
export function actionHint(ctx, cx, y, text, ok) {
  ctx.font = '800 19px "Segoe UI", system-ui, sans-serif';
  const w = ctx.measureText(text).width + 44;
  panel(ctx, cx - w / 2, y - 20, w, 40, 9);
  ctx.save();
  ctx.shadowColor = ok ? HUD_COLOURS.phosphor : HUD_COLOURS.amber;
  ctx.shadowBlur = ok ? 14 : 6;
  label(ctx, text, cx, y + 1, 19, ok ? HUD_COLOURS.phosphor : HUD_COLOURS.amber, 'center', 800);
  ctx.restore();
}

// Title / briefing screen over the live canyon backdrop.
export function titleScreen(ctx, w, h, t) {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(4,7,20,0.25)');
  grad.addColorStop(0.75, 'rgba(4,7,20,0.62)');
  grad.addColorStop(1, 'rgba(4,7,20,0.88)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.shadowColor = '#ffb347'; ctx.shadowBlur = 26;
  label(ctx, 'EMBERLINE RESCUE', w / 2, 86, 58, '#ffd166', 'center', 900);
  ctx.restore();
  label(ctx, 'NIGHT CANYON MEDEVAC · SEARCH & RESCUE', w / 2, 126, 17, HUD_COLOURS.phosphor, 'center', 700);
  const lines = [
    'Six hikers are stranded on ledges in Emberline Canyon. The river is rising.',
    'Hover over each signal fire, lower the winch with SPACE, lift them clear,',
    'and carry them to the cliff hospital pad — before fuel, hull or time runs out.',
  ];
  lines.forEach((line, i) => label(ctx, line, w / 2, 168 + i * 24, 16.5, HUD_COLOURS.ink, 'center', 600));
  panel(ctx, w / 2 - 330, 252, 660, 104);
  const controls = [
    ['W / S', 'throttle'], ['A / D', 'bank & strafe'], ['↑ / ↓', 'climb / sink'],
    ['SPACE', 'winch'], ['SHIFT', 'boost'], ['F', 'flare'], ['C', 'camera'], ['MOUSE', 'searchlight'],
  ];
  controls.forEach(([key, what], i) => {
    const col = i % 4, row = Math.floor(i / 4);
    const x = w / 2 - 300 + col * 162, y = 282 + row * 44;
    ctx.fillStyle = 'rgba(255,179,71,0.16)';
    ctx.beginPath(); ctx.roundRect(x, y - 14, 66, 28, 6); ctx.fill();
    label(ctx, key, x + 33, y + 0.5, 13, HUD_COLOURS.amber, 'center', 800);
    label(ctx, what, x + 74, y + 0.5, 13.5, HUD_COLOURS.ink);
  });
  const pulse = 0.72 + Math.sin(t * 3.4) * 0.28;
  ctx.save(); ctx.globalAlpha = pulse;
  label(ctx, 'PRESS ENTER — ROTORS UP', w / 2, 404, 24, HUD_COLOURS.phosphor, 'center', 900);
  ctx.restore();
  label(ctx, 'P pause · M mute · R restart · gusts push you sideways — watch the wind readout', w / 2, 440, 13.5, HUD_COLOURS.dim, 'center', 600);
}

// End-of-shift report with grade.
export function resultsScreen(ctx, w, h, state) {
  ctx.fillStyle = 'rgba(4,7,20,0.66)';
  ctx.fillRect(0, 0, w, h);
  const delivered = state.survivors.filter((s) => s.state === 'delivered').length;
  const all = delivered === state.survivors.length;
  panel(ctx, w / 2 - 300, 54, 600, 368, 14);
  label(ctx, all ? 'ALL SOULS HOME' : 'SHIFT REPORT', w / 2, 96, 36, all ? HUD_COLOURS.phosphor : HUD_COLOURS.amber, 'center', 900);
  label(ctx, state.endReason, w / 2, 130, 16, HUD_COLOURS.ink, 'center', 600);
  const rows = [
    ['Survivors delivered', `${delivered} / ${state.survivors.length}`],
    ['Winch pickups', String(state.pickups)],
    ['Flares dropped', String(state.flares)],
    ['Fuel remaining', `${Math.round(state.heli.fuel)}%`],
    ['Hull integrity', `${Math.max(0, Math.round(state.heli.hull))}%`],
    ['Time remaining', `${Math.floor(state.timeLeft / 60)}:${String(Math.floor(state.timeLeft % 60)).padStart(2, '0')}`],
    ['Final score', String(state.score)],
  ];
  rows.forEach(([k, v], i) => {
    const y = 172 + i * 30;
    label(ctx, k, w / 2 - 250, y, 16, HUD_COLOURS.dim);
    label(ctx, v, w / 2 + 120, y, 16, HUD_COLOURS.ink, 'right', 800);
  });
  // Grade stamp.
  const grade = state.grade;
  ctx.save();
  ctx.translate(w / 2 + 205, 262); ctx.rotate(-0.16);
  ctx.strokeStyle = grade === 'S' || grade === 'A' ? HUD_COLOURS.phosphor : HUD_COLOURS.amber;
  ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.arc(0, 0, 52, 0, TAU); ctx.stroke();
  label(ctx, grade, 0, 2, 58, ctx.strokeStyle, 'center', 900);
  ctx.restore();
  label(ctx, 'PRESS ENTER — FLY AGAIN', w / 2, 398, 19, HUD_COLOURS.phosphor, 'center', 900);
}

export function pauseScreen(ctx, w, h) {
  ctx.fillStyle = 'rgba(4,7,20,0.55)';
  ctx.fillRect(0, 0, w, h);
  panel(ctx, w / 2 - 230, h / 2 - 92, 460, 184, 14);
  label(ctx, 'HOLDING PATTERN', w / 2, h / 2 - 48, 30, HUD_COLOURS.amber, 'center', 900);
  label(ctx, 'P — resume    R — restart shift    M — mute', w / 2, h / 2 + 2, 16, HUD_COLOURS.ink, 'center', 600);
  label(ctx, 'W/S throttle · A/D strafe · ↑/↓ climb · SPACE winch · F flare · C camera', w / 2, h / 2 + 36, 14, HUD_COLOURS.dim, 'center', 600);
}
