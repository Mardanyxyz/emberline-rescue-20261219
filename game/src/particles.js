// Atmosphere particles: rotor-wash dust, drifting embers from the valley
// floor fires, rain of sparks on a scrape, flare smoke and delivery
// confetti lights. All screen-space, pooled, allocation-light.

export class ParticleField {
  constructor(capacity = 420) {
    this.pool = [];
    this.capacity = capacity;
  }

  spawn(p) {
    if (this.pool.length >= this.capacity) this.pool.shift();
    this.pool.push({ life: 0, maxLife: 1, size: 2, gravity: 0, drag: 0, alpha: 1, ...p });
  }

  // Dust blown outward and down by the rotor disc near the ground.
  rotorWash(cx, cy, strength) {
    for (let i = 0; i < 3; i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      this.spawn({
        x: cx + side * (60 + Math.random() * 130), y: cy + 46 + Math.random() * 26,
        vx: side * (120 + Math.random() * 190) * strength, vy: 26 + Math.random() * 60,
        maxLife: 0.7 + Math.random() * 0.7, size: 5 + Math.random() * 11,
        colour: '196,178,150', alpha: 0.20, drag: 1.6,
      });
    }
  }

  // Embers rising from a survivor's signal fire.
  embers(x, y, n = 2) {
    for (let i = 0; i < n; i++) {
      this.spawn({
        x: x + (Math.random() - 0.5) * 16, y,
        vx: (Math.random() - 0.5) * 22, vy: -(34 + Math.random() * 55),
        maxLife: 1.1 + Math.random() * 1.3, size: 1.4 + Math.random() * 2.2,
        colour: '255,166,66', alpha: 0.95, gravity: -12,
      });
    }
  }

  // Spark burst when the skids kiss rock.
  sparks(x, y, n = 16) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 60 + Math.random() * 240;
      this.spawn({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 70,
        maxLife: 0.35 + Math.random() * 0.5, size: 1.3 + Math.random() * 1.8,
        colour: '255,214,120', alpha: 1, gravity: 420,
      });
    }
  }

  // A dropped flare: bright core falling under a tiny parachute, smoking.
  flare(x, y) {
    this.spawn({
      x, y, vx: 14, vy: 8, maxLife: 4.2, size: 4.5,
      colour: '255,90,70', alpha: 1, gravity: 26, drag: 0.55, kind: 'flare',
    });
  }

  // Green-gold celebration burst over the hospital pad on a delivery.
  celebration(x, y) {
    for (let i = 0; i < 46; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.9;
      const v = 90 + Math.random() * 230;
      this.spawn({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        maxLife: 0.9 + Math.random() * 1.1, size: 1.8 + Math.random() * 2.6,
        colour: ['126,240,201', '255,209,102', '159,232,255'][i % 3],
        alpha: 1, gravity: 190,
      });
    }
  }

  // Wind streaks that make a gust visible before it shoves the craft.
  gustStreaks(w, h, direction) {
    for (let i = 0; i < 5; i++) {
      this.spawn({
        x: direction > 0 ? -30 : w + 30, y: 60 + Math.random() * (h - 160),
        vx: direction * (520 + Math.random() * 320), vy: (Math.random() - 0.5) * 30,
        maxLife: 1.6, size: 1.6, colour: '190,215,255', alpha: 0.35, kind: 'streak',
      });
    }
  }

  update(dt) {
    for (const p of this.pool) {
      p.life += dt;
      p.vy += (p.gravity || 0) * dt;
      if (p.drag) { const k = Math.max(0, 1 - p.drag * dt); p.vx *= k; p.vy *= k; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'flare' && Math.random() < 0.55) {
        this.spawn({
          x: p.x, y: p.y - 4, vx: -12, vy: -26, maxLife: 1.5,
          size: 6 + Math.random() * 7, colour: '230,220,215', alpha: 0.16, drag: 0.8,
        });
      }
    }
    this.pool = this.pool.filter((p) => p.life < p.maxLife);
  }

  draw(ctx) {
    for (const p of this.pool) {
      const fade = 1 - p.life / p.maxLife;
      ctx.fillStyle = `rgba(${p.colour},${(p.alpha * fade).toFixed(3)})`;
      if (p.kind === 'streak') {
        ctx.fillRect(p.x, p.y, Math.sign(p.vx) * 46, 1.6);
      } else if (p.kind === 'flare') {
        ctx.save();
        ctx.shadowColor = '#ff5a46'; ctx.shadowBlur = 26;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      } else {
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.6 + fade * 0.4), 0, Math.PI * 2); ctx.fill();
      }
    }
  }
}
