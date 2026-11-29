// Gizmo Forge physics: rigid bodies and their shapes.
//
// A Body is one rigid piece of the world: a position (its center of mass), an angle,
// linear and angular velocity, and a list of shapes. A shape is either a circle or a
// box, placed at a local offset from the center of mass with its own local angle.
// Welding two bodies merges their shape lists into one body, which is how players
// build vehicles and contraptions that move as a single piece.

import { rotate } from './physics-vector.js';

let nextBodyId = 1;

export class Shape {
  constructor(kind, options = {}) {
    this.kind = kind; // 'circle' or 'box'
    this.radius = options.radius ?? 0; // circle only
    this.halfW = options.halfW ?? 0; // box only: half width
    this.halfH = options.halfH ?? 0; // box only: half height
    this.offsetX = options.offsetX ?? 0; // local offset from the body's center of mass
    this.offsetY = options.offsetY ?? 0;
    this.offsetAngle = options.offsetAngle ?? 0;
    this.density = options.density ?? 0.0012;
    this.friction = options.friction ?? 0.55;
    this.restitution = options.restitution ?? 0.08;
    this.material = options.material ?? 'wood'; // render material key
  }

  area() {
    if (this.kind === 'circle') return Math.PI * this.radius * this.radius;
    return 4 * this.halfW * this.halfH;
  }

  mass() {
    return this.density * this.area();
  }

  // Moment of inertia about the shape's own center.
  inertiaAboutOwnCenter() {
    const m = this.mass();
    if (this.kind === 'circle') return 0.5 * m * this.radius * this.radius;
    const w = 2 * this.halfW;
    const h = 2 * this.halfH;
    return (m * (w * w + h * h)) / 12;
  }

  // World-space axis-aligned bounding box, given the body transform.
  worldAABB(body) {
    const c = Math.cos(body.angle);
    const s = Math.sin(body.angle);
    const cx = body.pos.x + this.offsetX * c - this.offsetY * s;
    const cy = body.pos.y + this.offsetX * s + this.offsetY * c;
    if (this.kind === 'circle') {
      return { minX: cx - this.radius, minY: cy - this.radius, maxX: cx + this.radius, maxY: cy + this.radius };
    }
    const a = body.angle + this.offsetAngle;
    const ca = Math.abs(Math.cos(a));
    const sa = Math.abs(Math.sin(a));
    const ex = this.halfW * ca + this.halfH * sa;
    const ey = this.halfW * sa + this.halfH * ca;
    return { minX: cx - ex, minY: cy - ey, maxX: cx + ex, maxY: cy + ey };
  }
}

export class Body {
  constructor(options = {}) {
    this.id = nextBodyId++;
    this.pos = { x: options.x ?? 0, y: options.y ?? 0 }; // center of mass, world space
    this.angle = options.angle ?? 0;
    this.vel = { x: options.vx ?? 0, y: options.vy ?? 0 };
    this.angVel = options.angVel ?? 0;
    this.shapes = options.shapes ? [...options.shapes] : [];
    this.isStatic = options.isStatic ?? false;
    this.kind = options.kind ?? 'part'; // 'part' | 'bomb' | 'terrain' | 'target'
    this.label = options.label ?? '';
    this.mass = 0;
    this.invMass = 0;
    this.inertia = 0;
    this.invInertia = 0;
    this.sleeping = false;
    this.sleepTimer = 0;
    this.gravityScale = options.gravityScale ?? 1;
    this.linearDamping = options.linearDamping ?? 0.01;
    this.angularDamping = options.angularDamping ?? 0.05;
    this.userData = options.userData ?? {};
    this.recomputeMass();
  }

  // Recompute mass, inertia and inverse values from the shape list.
  recomputeMass() {
    if (this.isStatic) {
      this.mass = 0;
      this.invMass = 0;
      this.inertia = 0;
      this.invInertia = 0;
      return;
    }
    let totalMass = 0;
    let totalInertia = 0;
    for (const shape of this.shapes) {
      const m = shape.mass();
      totalMass += m;
      const d2 = shape.offsetX * shape.offsetX + shape.offsetY * shape.offsetY;
      totalInertia += shape.inertiaAboutOwnCenter() + m * d2;
    }
    this.mass = Math.max(totalMass, 1e-6);
    this.inertia = Math.max(totalInertia, 1e-6);
    this.invMass = 1 / this.mass;
    this.invInertia = 1 / this.inertia;
  }

  // Convert a world point into this body's local (center-of-mass) frame.
  worldToLocal(point) {
    const dx = point.x - this.pos.x;
    const dy = point.y - this.pos.y;
    const c = Math.cos(-this.angle);
    const s = Math.sin(-this.angle);
    return { x: dx * c - dy * s, y: dx * s + dy * c };
  }

  // Convert a body-local point into world space.
  localToWorld(point) {
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    return {
      x: this.pos.x + point.x * c - point.y * s,
      y: this.pos.y + point.x * s + point.y * c,
    };
  }

  // Velocity of a world point rigidly attached to this body.
  velocityAtPoint(worldPoint) {
    const rx = worldPoint.x - this.pos.x;
    const ry = worldPoint.y - this.pos.y;
    return {
      x: this.vel.x - this.angVel * ry,
      y: this.vel.y + this.angVel * rx,
    };
  }

  // Apply an impulse at a world point (changes linear and angular velocity).
  applyImpulse(impulse, worldPoint) {
    if (this.isStatic) return;
    this.vel.x += impulse.x * this.invMass;
    this.vel.y += impulse.y * this.invMass;
    const rx = worldPoint.x - this.pos.x;
    const ry = worldPoint.y - this.pos.y;
    this.angVel += (rx * impulse.y - ry * impulse.x) * this.invInertia;
    this.wake();
  }

  applyForceAtCenter(force, dt) {
    if (this.isStatic) return;
    this.vel.x += force.x * this.invMass * dt;
    this.vel.y += force.y * this.invMass * dt;
  }

  applyTorque(torque, dt) {
    if (this.isStatic) return;
    this.angVel += torque * this.invInertia * dt;
  }

  wake() {
    this.sleeping = false;
    this.sleepTimer = 0;
  }

  // Union AABB over all shapes.
  worldAABB() {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const shape of this.shapes) {
      const box = shape.worldAABB(this);
      if (box.minX < minX) minX = box.minX;
      if (box.minY < minY) minY = box.minY;
      if (box.maxX > maxX) maxX = box.maxX;
      if (box.maxY > maxY) maxY = box.maxY;
    }
    return { minX, minY, maxX, maxY };
  }

  // True when a world point lies inside any shape (used by picking tools).
  containsPoint(point) {
    for (const shape of this.shapes) {
      const center = this.localToWorld({ x: shape.offsetX, y: shape.offsetY });
      if (shape.kind === 'circle') {
        const dx = point.x - center.x;
        const dy = point.y - center.y;
        if (dx * dx + dy * dy <= shape.radius * shape.radius) return true;
      } else {
        const local = rotate({ x: point.x - center.x, y: point.y - center.y }, -(this.angle + shape.offsetAngle));
        if (Math.abs(local.x) <= shape.halfW && Math.abs(local.y) <= shape.halfH) return true;
      }
    }
    return false;
  }

  // World-space corners of a box shape (for rendering and collision).
  boxCorners(shape) {
    const a = this.angle + shape.offsetAngle;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const center = this.localToWorld({ x: shape.offsetX, y: shape.offsetY });
    const local = [
      { x: -shape.halfW, y: -shape.halfH },
      { x: shape.halfW, y: -shape.halfH },
      { x: shape.halfW, y: shape.halfH },
      { x: -shape.halfW, y: shape.halfH },
    ];
    return local.map((p) => ({
      x: center.x + p.x * c - p.y * s,
      y: center.y + p.x * s + p.y * c,
    }));
  }

  shapeCenter(shape) {
    return this.localToWorld({ x: shape.offsetX, y: shape.offsetY });
  }
}

// Merge body B into body A (weld): B's shapes become A's, with offsets recomputed so
// the combined center of mass stays put. Returns the surviving body (A).
export function weldBodies(a, b) {
  const totalMass = a.mass + b.mass;
  const com = {
    x: (a.pos.x * a.mass + b.pos.x * b.mass) / totalMass,
    y: (a.pos.y * a.mass + b.pos.y * b.mass) / totalMass,
  };
  const mergedShapes = [];
  for (const body of [a, b]) {
    for (const shape of body.shapes) {
      const worldCenter = body.shapeCenter(shape);
      const local = a.worldToLocal(worldCenter);
      // Offset relative to the new center of mass, expressed in A's frame.
      const comLocal = a.worldToLocal(com);
      mergedShapes.push(
        new Shape(shape.kind, {
          radius: shape.radius,
          halfW: shape.halfW,
          halfH: shape.halfH,
          offsetX: local.x - comLocal.x,
          offsetY: local.y - comLocal.y,
          offsetAngle: shape.offsetAngle + (body.angle - a.angle),
          density: shape.density,
          friction: shape.friction,
          restitution: shape.restitution,
          material: shape.material,
        }),
      );
    }
  }
  // Momentum-conserving merge of velocities.
  const vx = (a.vel.x * a.mass + b.vel.x * b.mass) / totalMass;
  const vy = (a.vel.y * a.mass + b.vel.y * b.mass) / totalMass;
  a.shapes = mergedShapes;
  a.pos = com;
  a.vel = { x: vx, y: vy };
  a.angVel = (a.angVel * a.inertia + b.angVel * b.inertia) / Math.max(a.inertia + b.inertia, 1e-6);
  a.recomputeMass();
  a.wake();
  return a;
}
