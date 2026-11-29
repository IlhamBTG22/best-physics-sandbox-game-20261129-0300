// Gizmo Forge: canvas rendering.
//
// Paints the world with simple, readable materials: wood grain on planks, cross-
// braced crates, riveted steel, spoked rubber wheels, a fuse-sparked bomb. Bodies
// cast a soft offset shadow so stacks read with depth, ropes sag between their
// anchors, pins show as brass dots, and impacts kick up dust while explosions
// throw debris. Everything is drawn from the live physics state each frame.

import { GROUND_Y, WORLD_H, WORLD_W } from './scenes.js';

export class Effects {
  constructor() {
    this.particles = [];
    this.shake = 0;
    this.flash = 0;
  }

  dust(x, y, strength = 1) {
    const count = Math.min(10, Math.round(3 * strength));
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 16,
        y: y + (Math.random() - 0.5) * 6,
        vx: (Math.random() - 0.5) * 60 * strength,
        vy: -Math.random() * 50 * strength,
        life: 0.5 + Math.random() * 0.4,
        age: 0,
        size: 3 + Math.random() * 5,
        color: 'rgba(196, 170, 130,',
        gravity: -30,
      });
    }
  }

  explosion(x, y) {
    this.shake = Math.max(this.shake, 14);
    this.flash = 1;
    for (let i = 0; i < 46; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 60 + Math.random() * 380;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 60,
        life: 0.4 + Math.random() * 0.7,
        age: 0,
        size: 2 + Math.random() * 5,
        color: i % 3 === 0 ? 'rgba(255, 190, 80,' : i % 3 === 1 ? 'rgba(240, 110, 50,' : 'rgba(90, 80, 75,',
        gravity: 500,
      });
    }
  }

  update(dt) {
    this.shake = Math.max(0, this.shake - dt * 30);
    this.flash = Math.max(0, this.flash - dt * 3);
    for (const p of this.particles) {
      p.age += dt;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.particles = this.particles.filter((p) => p.age < p.life);
  }

  draw(ctx) {
    for (const p of this.particles) {
      const alpha = 1 - p.age / p.life;
      ctx.fillStyle = `${p.color}${(alpha * 0.85).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.6 + p.age), 0, Math.PI * 2);
      ctx.fill();
    }
    if (this.flash > 0) {
      ctx.fillStyle = `rgba(255, 230, 170, ${(this.flash * 0.25).toFixed(3)})`;
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    }
  }
}

function drawSky(ctx) {
  const gradient = ctx.createLinearGradient(0, 0, 0, WORLD_H);
  gradient.addColorStop(0, '#7ec8e3');
  gradient.addColorStop(0.55, '#bfe6f2');
  gradient.addColorStop(1, '#e8f6e9');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  // Sun
  ctx.fillStyle = '#fff3b0';
  ctx.beginPath();
  ctx.arc(1420, 110, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 243, 176, 0.35)';
  ctx.beginPath();
  ctx.arc(1420, 110, 70, 0, Math.PI * 2);
  ctx.fill();
  // Clouds
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  for (const [cx, cy, s] of [
    [240, 120, 1],
    [640, 80, 0.7],
    [1040, 150, 0.85],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 34 * s, 0, Math.PI * 2);
    ctx.arc(cx + 36 * s, cy + 6 * s, 26 * s, 0, Math.PI * 2);
    ctx.arc(cx - 36 * s, cy + 8 * s, 24 * s, 0, Math.PI * 2);
    ctx.fill();
  }
  // Distant hills
  ctx.fillStyle = '#9fd3a8';
  ctx.beginPath();
  ctx.moveTo(0, GROUND_Y);
  ctx.quadraticCurveTo(300, GROUND_Y - 170, 620, GROUND_Y);
  ctx.quadraticCurveTo(940, GROUND_Y - 120, 1240, GROUND_Y);
  ctx.quadraticCurveTo(1440, GROUND_Y - 150, WORLD_W, GROUND_Y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#86c492';
  ctx.beginPath();
  ctx.moveTo(0, GROUND_Y);
  ctx.quadraticCurveTo(420, GROUND_Y - 90, 860, GROUND_Y);
  ctx.quadraticCurveTo(1200, GROUND_Y - 70, WORLD_W, GROUND_Y);
  ctx.closePath();
  ctx.fill();
}

function woodFill(ctx, shape) {
  const gradient = ctx.createLinearGradient(-shape.halfW, 0, shape.halfW, 0);
  gradient.addColorStop(0, '#c98d4b');
  gradient.addColorStop(0.5, '#e0a55e');
  gradient.addColorStop(1, '#c98d4b');
  return gradient;
}

function drawShape(ctx, body, shape) {
  const center = body.shapeCenter(shape);
  const angle = body.angle + shape.offsetAngle;
  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.rotate(angle);
  if (shape.kind === 'circle') {
    const r = shape.radius;
    if (shape.material === 'wheel') {
      ctx.fillStyle = '#2f3338';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#565d66';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r - 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#9aa3ad';
      ctx.lineWidth = 4;
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 5, Math.sin(a) * 5);
        ctx.lineTo(Math.cos(a) * (r - 6), Math.sin(a) * (r - 6));
        ctx.stroke();
      }
      ctx.fillStyle = '#c8cfd6';
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fill();
    } else if (shape.material === 'bomb') {
      ctx.fillStyle = '#23262b';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.arc(-r * 0.35, -r * 0.35, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#8a6d3b';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.quadraticCurveTo(6, -r - 10, 12, -r - 8);
      ctx.stroke();
      ctx.fillStyle = '#ffb347';
      ctx.beginPath();
      ctx.arc(13, -r - 8, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e8e8e8';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('TNT', 0, 4);
    } else if (shape.material === 'iron') {
      const gradient = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
      gradient.addColorStop(0, '#6b7280');
      gradient.addColorStop(1, '#1f2329');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const gradient = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
      gradient.addColorStop(0, '#ff8a7a');
      gradient.addColorStop(1, '#d64541');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, 0.4, 2.4);
      ctx.stroke();
    }
  } else {
    const w = shape.halfW * 2;
    const h = shape.halfH * 2;
    if (shape.material === 'steel') {
      const gradient = ctx.createLinearGradient(0, -shape.halfH, 0, shape.halfH);
      gradient.addColorStop(0, '#aeb9c4');
      gradient.addColorStop(0.5, '#7e8a97');
      gradient.addColorStop(1, '#5d6773');
      ctx.fillStyle = gradient;
      ctx.fillRect(-shape.halfW, -shape.halfH, w, h);
      ctx.fillStyle = '#454e59';
      for (const rx of [-shape.halfW + 10, 0, shape.halfW - 10]) {
        ctx.beginPath();
        ctx.arc(rx, 0, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (shape.material === 'crate') {
      ctx.fillStyle = woodFill(ctx, shape);
      ctx.fillRect(-shape.halfW, -shape.halfH, w, h);
      ctx.strokeStyle = '#8a5a2b';
      ctx.lineWidth = 3;
      ctx.strokeRect(-shape.halfW + 2, -shape.halfH + 2, w - 4, h - 4);
      ctx.beginPath();
      ctx.moveTo(-shape.halfW + 2, -shape.halfH + 2);
      ctx.lineTo(shape.halfW - 2, shape.halfH - 2);
      ctx.moveTo(shape.halfW - 2, -shape.halfH + 2);
      ctx.lineTo(-shape.halfW + 2, shape.halfH - 2);
      ctx.stroke();
    } else if (shape.material === 'target') {
      ctx.fillStyle = '#d64541';
      ctx.fillRect(-shape.halfW, -shape.halfH, w, h);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, shape.halfW * 0.55, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (shape.material === 'ground') {
      ctx.fillStyle = '#7a5c38';
      ctx.fillRect(-shape.halfW, -shape.halfH, w, h);
      ctx.fillStyle = '#5d9c59';
      ctx.fillRect(-shape.halfW, -shape.halfH, w, 10);
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      for (let i = 0; i < 40; i++) {
        const gx = -shape.halfW + ((i * 173) % Math.max(1, Math.round(w)));
        ctx.fillRect(gx, -shape.halfH + 18 + ((i * 37) % 40), 10, 4);
      }
    } else if (shape.material === 'platform' || shape.material === 'pillar' || shape.material === 'ramp') {
      ctx.fillStyle = '#8d99a6';
      ctx.fillRect(-shape.halfW, -shape.halfH, w, h);
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(-shape.halfW, -shape.halfH, w, 4);
      ctx.strokeStyle = '#5d6773';
      ctx.lineWidth = 2;
      ctx.strokeRect(-shape.halfW + 1, -shape.halfH + 1, w - 2, h - 2);
    } else {
      // wood plank
      ctx.fillStyle = woodFill(ctx, shape);
      ctx.fillRect(-shape.halfW, -shape.halfH, w, h);
      ctx.strokeStyle = 'rgba(138, 90, 43, 0.55)';
      ctx.lineWidth = 1.5;
      for (const gy of [-shape.halfH * 0.45, 0, shape.halfH * 0.45]) {
        ctx.beginPath();
        ctx.moveTo(-shape.halfW + 4, gy);
        ctx.bezierCurveTo(-shape.halfW * 0.3, gy + 2, shape.halfW * 0.3, gy - 2, shape.halfW - 4, gy);
        ctx.stroke();
      }
      ctx.fillStyle = '#8a5a2b';
      for (const nx of [-shape.halfW + 8, shape.halfW - 8]) {
        ctx.beginPath();
        ctx.arc(nx, 0, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.strokeStyle = 'rgba(40, 30, 20, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-shape.halfW, -shape.halfH, w, h);
  }
  ctx.restore();
}

function drawShadow(ctx, body, shape) {
  const center = body.shapeCenter(shape);
  const angle = body.angle + shape.offsetAngle;
  const lift = Math.max(0, GROUND_Y - center.y);
  const alpha = Math.max(0.05, 0.22 - lift / 4000);
  ctx.save();
  ctx.translate(center.x + 7, center.y + 9);
  ctx.rotate(angle);
  ctx.fillStyle = `rgba(30, 40, 30, ${alpha.toFixed(3)})`;
  if (shape.kind === 'circle') {
    ctx.beginPath();
    ctx.arc(0, 0, shape.radius, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillRect(-shape.halfW, -shape.halfH, shape.halfW * 2, shape.halfH * 2);
  }
  ctx.restore();
}

function drawConstraint(ctx, c) {
  if (c.type === 'distance') {
    const a = c.anchorA();
    const b = c.anchorB();
    ctx.strokeStyle = c.mode === 'rope' ? '#a67c52' : '#5d6773';
    ctx.lineWidth = c.mode === 'rope' ? 3 : 5;
    ctx.beginPath();
    if (c.mode === 'rope') {
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      const sag = Math.max(0, (c.restLength - dist) * 0.35);
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2 + sag, b.x, b.y);
    } else {
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
    for (const p of [a, b]) {
      ctx.fillStyle = '#3c434c';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (c.type === 'revolute') {
    const a = c.anchorA();
    ctx.fillStyle = '#c9a227';
    ctx.strokeStyle = '#7a5c14';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(a.x, a.y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#7a5c14';
    ctx.beginPath();
    ctx.arc(a.x, a.y, 2, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawWorld(ctx, world, view) {
  drawSky(ctx);
  ctx.save();
  if (view.shake > 0) {
    ctx.translate((Math.random() - 0.5) * view.shake, (Math.random() - 0.5) * view.shake);
  }
  // Goal overlays first (behind bodies).
  if (view.goalLineY) {
    ctx.strokeStyle = 'rgba(255, 200, 40, 0.9)';
    ctx.lineWidth = 3;
    ctx.setLineDash([16, 10]);
    ctx.beginPath();
    ctx.moveTo(60, view.goalLineY);
    ctx.lineTo(WORLD_W - 60, view.goalLineY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(180, 130, 10, 0.95)';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('GOAL LINE', 70, view.goalLineY - 10);
  }
  if (view.goalZone) {
    const z = view.goalZone;
    ctx.fillStyle = 'rgba(80, 200, 120, 0.16)';
    ctx.fillRect(z.x0, z.y0, z.x1 - z.x0, z.y1 - z.y0);
    // Flag
    const fx = z.x0 + 30;
    const fy = z.y1;
    ctx.strokeStyle = '#444';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx, fy - 110);
    ctx.stroke();
    ctx.fillStyle = '#2ecc71';
    ctx.beginPath();
    ctx.moveTo(fx, fy - 110);
    ctx.lineTo(fx + 54, fy - 94);
    ctx.lineTo(fx, fy - 78);
    ctx.closePath();
    ctx.fill();
  }
  // Shadows, then constraints, then bodies (terrain first).
  const ordered = [...world.bodies].sort((a, b) => (a.isStatic ? 0 : 1) - (b.isStatic ? 0 : 1));
  for (const body of ordered) {
    if (body.isStatic) continue;
    for (const shape of body.shapes) drawShadow(ctx, body, shape);
  }
  for (const body of ordered) {
    for (const shape of body.shapes) drawShape(ctx, body, shape);
  }
  for (const c of world.constraints) drawConstraint(ctx, c);
  // Frozen bodies get a frost tint.
  for (const body of world.bodies) {
    if (!body.isStatic || body.kind === 'terrain') continue;
    const box = body.worldAABB();
    ctx.fillStyle = 'rgba(150, 210, 255, 0.25)';
    ctx.fillRect(box.minX, box.minY, box.maxX - box.minX, box.maxY - box.minY);
  }
  // Selection outline.
  if (view.selected) {
    const box = view.selected.worldAABB();
    ctx.strokeStyle = '#ffd23f';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([8, 6]);
    ctx.strokeRect(box.minX - 5, box.minY - 5, box.maxX - box.minX + 10, box.maxY - box.minY + 10);
    ctx.setLineDash([]);
  }
  // Ghost preview of the part about to be placed.
  if (view.ghost) {
    ctx.save();
    ctx.globalAlpha = 0.55;
    for (const shape of view.ghost.shapes) drawShape(ctx, view.ghost, shape);
    ctx.restore();
  }
  // Pending connection line (rope/rod/pin first click).
  if (view.pendingAnchor && view.pointer) {
    ctx.strokeStyle = 'rgba(60, 60, 60, 0.7)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(view.pendingAnchor.x, view.pendingAnchor.y);
    ctx.lineTo(view.pointer.x, view.pointer.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  view.effects.draw(ctx);
  ctx.restore();
}
