// Gizmo Forge physics: the world that steps every body and joint.
//
// One step: gravity is applied, overlapping shape pairs become contacts, then a
// sequential-impulse solver iterates joints and contacts together (warm-started
// from last step's impulses, which is what makes tall crate towers settle instead
// of buzzing). Positions integrate after velocities; a few positional passes then
// push apart anything still overlapping. Quiet bodies fall asleep and stop costing
// solver time until something bumps them.

import { collideShapes } from './physics-collision.js';
import { clamp, cross, dot, sub } from './physics-vector.js';

const SLOP = 0.4; // allowed penetration, px
const BAUMGARTE = 0.22;
const RESTITUTION_SLOP = 30; // px/s: slower impacts do not bounce
const SLEEP_SPEED = 6; // px/s
const SLEEP_ANGULAR = 0.12; // rad/s
const SLEEP_TIME = 0.6; // s

export class World {
  constructor(options = {}) {
    this.gravity = options.gravity ?? 980; // px/s^2, downward
    this.bodies = [];
    this.constraints = [];
    this.velocityIterations = options.velocityIterations ?? 10;
    this.positionIterations = options.positionIterations ?? 3;
    this.contacts = [];
    this.warmStart = new Map(); // contact key -> {normalImpulse, tangentImpulse}
    this.onImpact = null; // callback(body, speed) for sound and effects
    this.time = 0;
  }

  addBody(body) {
    this.bodies.push(body);
    return body;
  }

  removeBody(body) {
    this.bodies = this.bodies.filter((b) => b !== body);
    this.constraints = this.constraints.filter((c) => !c.involves(body));
    for (const key of [...this.warmStart.keys()]) {
      if (key.includes(`:${body.id}:`) || key.startsWith(`${body.id}:`)) this.warmStart.delete(key);
    }
  }

  addConstraint(constraint) {
    this.constraints.push(constraint);
    return constraint;
  }

  removeConstraint(constraint) {
    this.constraints = this.constraints.filter((c) => c !== constraint);
  }

  clear() {
    this.bodies = [];
    this.constraints = [];
    this.contacts = [];
    this.warmStart.clear();
  }

  // Bodies connected by a joint to `body` (used to wake whole assemblies).
  wakeAssembly(body) {
    const seen = new Set([body]);
    const queue = [body];
    while (queue.length > 0) {
      const current = queue.pop();
      current.wake();
      for (const c of this.constraints) {
        if (!c.involves(current)) continue;
        for (const other of [c.bodyA, c.bodyB]) {
          if (other && !seen.has(other)) {
            seen.add(other);
            queue.push(other);
          }
        }
      }
    }
  }

  step(dt) {
    this.time += dt;
    // Integrate forces.
    for (const body of this.bodies) {
      if (body.isStatic || body.sleeping) continue;
      body.vel.y += this.gravity * body.gravityScale * dt;
      const linDamp = Math.max(0, 1 - body.linearDamping * dt);
      const angDamp = Math.max(0, 1 - body.angularDamping * dt);
      body.vel.x *= linDamp;
      body.vel.y *= linDamp;
      body.angVel *= angDamp;
    }

    // Broadphase + narrowphase.
    this.contacts = this.findContacts();

    // Prepare contacts: effective masses, restitution and penetration biases, warm start.
    for (const contact of this.contacts) this.prepareContact(contact, dt);

    // Velocity iterations: joints and contacts together.
    for (let i = 0; i < this.velocityIterations; i++) {
      for (const c of this.constraints) c.solveVelocity(dt);
      for (const contact of this.contacts) this.solveContactVelocity(contact);
    }

    // Integrate positions.
    for (const body of this.bodies) {
      if (body.isStatic || body.sleeping) continue;
      body.pos.x += body.vel.x * dt;
      body.pos.y += body.vel.y * dt;
      body.angle += body.angVel * dt;
    }

    // Positional correction.
    for (let i = 0; i < this.positionIterations; i++) {
      for (const c of this.constraints) c.solvePosition();
      for (const contact of this.contacts) this.solveContactPosition(contact);
    }

    this.updateSleep(dt);
    this.storeWarmStart();
  }

  findContacts() {
    const contacts = [];
    const bodies = this.bodies;
    // Precompute AABBs once per step.
    const aabbs = bodies.map((b) => b.worldAABB());
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i];
        const b = bodies[j];
        if (a.isStatic && b.isStatic) continue;
        if (a.sleeping && b.sleeping) continue;
        const boxA = aabbs[i];
        const boxB = aabbs[j];
        if (boxA.maxX < boxB.minX || boxB.maxX < boxA.minX || boxA.maxY < boxB.minY || boxB.maxY < boxA.minY) continue;
        // Skip pairs joined by a pin at the same point (wheel axles): they overlap by design.
        if (this.isPinnedTogether(a, b)) continue;
        for (const shapeA of a.shapes) {
          for (const shapeB of b.shapes) {
            const contact = collideShapes(a, shapeA, b, shapeB);
            if (contact) contacts.push(contact);
          }
        }
      }
    }
    return contacts;
  }

  isPinnedTogether(a, b) {
    for (const c of this.constraints) {
      if (c.type === 'revolute' && ((c.bodyA === a && c.bodyB === b) || (c.bodyA === b && c.bodyB === a))) return true;
    }
    return false;
  }

  prepareContact(contact, dt) {
    const { bodyA, bodyB, normal } = contact;
    const tangent = { x: -normal.y, y: normal.x };
    for (const cp of contact.points) {
      cp.rA = sub(cp.point, bodyA.pos);
      cp.rB = sub(cp.point, bodyB.pos);
      const rnA = cross(cp.rA, normal);
      const rnB = cross(cp.rB, normal);
      const rtA = cross(cp.rA, tangent);
      const rtB = cross(cp.rB, tangent);
      const kn = bodyA.invMass + bodyB.invMass + bodyA.invInertia * rnA * rnA + bodyB.invInertia * rnB * rnB;
      const kt = bodyA.invMass + bodyB.invMass + bodyA.invInertia * rtA * rtA + bodyB.invInertia * rtB * rtB;
      cp.massNormal = kn > 1e-12 ? 1 / kn : 0;
      cp.massTangent = kt > 1e-12 ? 1 / kt : 0;
      // Restitution: remember the approaching speed before solving.
      const velA = bodyA.velocityAtPoint(cp.point);
      const velB = bodyB.velocityAtPoint(cp.point);
      const vn = dot(sub(velB, velA), normal);
      cp.velocityBias = vn < -RESTITUTION_SLOP ? -contact.restitution * vn : 0;
      cp.bias = (BAUMGARTE / dt) * Math.max(0, cp.penetration - SLOP);
      // Warm start from last step.
      const key = this.contactKey(contact, cp);
      const warm = this.warmStart.get(key);
      if (warm) {
        cp.normalImpulse = warm.normalImpulse;
        cp.tangentImpulse = warm.tangentImpulse;
        const impulse = {
          x: normal.x * cp.normalImpulse + tangent.x * cp.tangentImpulse,
          y: normal.y * cp.normalImpulse + tangent.y * cp.tangentImpulse,
        };
        bodyA.applyImpulse({ x: -impulse.x, y: -impulse.y }, cp.point);
        bodyB.applyImpulse(impulse, cp.point);
      }
      // Impact reporting for sound/effects (before impulses change velocities much).
      if (this.onImpact && vn < -60) this.onImpact(contact, -vn, cp.point);
    }
  }

  solveContactVelocity(contact) {
    const { bodyA, bodyB, normal } = contact;
    const tangent = { x: -normal.y, y: normal.x };
    for (const cp of contact.points) {
      // Normal impulse with accumulated clamping.
      let velA = bodyA.velocityAtPoint(cp.point);
      let velB = bodyB.velocityAtPoint(cp.point);
      const vn = dot(sub(velB, velA), normal);
      let lambda = cp.massNormal * (-(vn - cp.velocityBias) + cp.bias);
      const oldNormal = cp.normalImpulse;
      cp.normalImpulse = Math.max(0, oldNormal + lambda);
      lambda = cp.normalImpulse - oldNormal;
      bodyA.applyImpulse({ x: -normal.x * lambda, y: -normal.y * lambda }, cp.point);
      bodyB.applyImpulse({ x: normal.x * lambda, y: normal.y * lambda }, cp.point);

      // Friction impulse, clamped by the normal impulse (Coulomb).
      velA = bodyA.velocityAtPoint(cp.point);
      velB = bodyB.velocityAtPoint(cp.point);
      const vt = dot(sub(velB, velA), tangent);
      let lambdaT = cp.massTangent * -vt;
      const maxFriction = contact.friction * cp.normalImpulse;
      const oldTangent = cp.tangentImpulse;
      cp.tangentImpulse = clamp(oldTangent + lambdaT, -maxFriction, maxFriction);
      lambdaT = cp.tangentImpulse - oldTangent;
      bodyA.applyImpulse({ x: -tangent.x * lambdaT, y: -tangent.y * lambdaT }, cp.point);
      bodyB.applyImpulse({ x: tangent.x * lambdaT, y: tangent.y * lambdaT }, cp.point);
    }
  }

  solveContactPosition(contact) {
    const { bodyA, bodyB, normal } = contact;
    // Recompute penetration from current positions via stored points is approximate;
    // push bodies apart along the normal by a share of the remaining depth.
    for (const cp of contact.points) {
      const correction = Math.max(0, cp.penetration - SLOP) * 0.4;
      if (correction <= 0) continue;
      const totalInv = bodyA.invMass + bodyB.invMass;
      if (totalInv < 1e-12) continue;
      const moveA = correction * (bodyA.invMass / totalInv);
      const moveB = correction * (bodyB.invMass / totalInv);
      bodyA.pos.x -= normal.x * moveA;
      bodyA.pos.y -= normal.y * moveA;
      bodyB.pos.x += normal.x * moveB;
      bodyB.pos.y += normal.y * moveB;
    }
  }

  contactKey(contact, cp) {
    const px = Math.round(cp.point.x / 8);
    const py = Math.round(cp.point.y / 8);
    return `${contact.bodyA.id}:${contact.bodyB.id}:${px},${py}`;
  }

  storeWarmStart() {
    this.warmStart.clear();
    for (const contact of this.contacts) {
      for (const cp of contact.points) {
        if (cp.normalImpulse > 0) {
          this.warmStart.set(this.contactKey(contact, cp), {
            normalImpulse: cp.normalImpulse,
            tangentImpulse: cp.tangentImpulse,
          });
        }
      }
    }
  }

  updateSleep(dt) {
    for (const body of this.bodies) {
      if (body.isStatic || body.sleeping) continue;
      const speedSq = body.vel.x * body.vel.x + body.vel.y * body.vel.y;
      if (speedSq < SLEEP_SPEED * SLEEP_SPEED && Math.abs(body.angVel) < SLEEP_ANGULAR) {
        body.sleepTimer += dt;
        if (body.sleepTimer > SLEEP_TIME) {
          body.sleeping = true;
          body.vel.x = 0;
          body.vel.y = 0;
          body.angVel = 0;
        }
      } else {
        body.sleepTimer = 0;
      }
    }
    // A sleeping body touching a moving one wakes up.
    for (const contact of this.contacts) {
      const a = contact.bodyA;
      const b = contact.bodyB;
      if (a.sleeping && !b.sleeping && !b.isStatic) a.wake();
      if (b.sleeping && !a.sleeping && !a.isStatic) b.wake();
    }
  }

  // Topmost body containing a world point (for picking); terrain included last.
  bodyAtPoint(point) {
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const body = this.bodies[i];
      if (body.containsPoint(point)) return body;
    }
    return null;
  }

  // Radial impulse from an explosion center; returns affected bodies.
  explode(center, radius, power) {
    const affected = [];
    for (const body of this.bodies) {
      if (body.isStatic) continue;
      const delta = sub(body.pos, center);
      const dist = Math.max(Math.hypot(delta.x, delta.y), 1);
      if (dist > radius) continue;
      const falloff = 1 - dist / radius;
      const impulseMag = power * falloff * body.mass;
      const dir = { x: delta.x / dist, y: delta.y / dist - 0.25 };
      body.applyImpulse({ x: dir.x * impulseMag, y: dir.y * impulseMag }, body.pos);
      // Deterministic spin kick: sign from which side of the blast the body sits on.
      body.angVel += Math.sign(delta.x || 1) * 3.2 * falloff;
      affected.push(body);
    }
    return affected;
  }
}
