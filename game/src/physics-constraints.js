// Gizmo Forge physics: joints that connect bodies.
//
// DistanceConstraint keeps two anchor points at a rest length. In 'rod' mode the
// distance is exact (a rigid strut); in 'rope' mode it only pulls when stretched
// past the rest length, so the rope can sag. RevoluteConstraint pins two anchor
// points together (a nail or an axle) and can carry a motor that drives the
// relative angle — that is what makes wheels turn on a vehicle. MouseSpring is the
// soft spring the hand tool uses to drag bodies around.

import { clamp, cross, dot, length, sub } from './physics-vector.js';

let nextConstraintId = 1;

export class DistanceConstraint {
  constructor(bodyA, localA, bodyB, localB, options = {}) {
    this.id = nextConstraintId++;
    this.type = 'distance';
    this.mode = options.mode ?? 'rod'; // 'rod' | 'rope'
    this.bodyA = bodyA; // may be null: anchor fixed in the world
    this.bodyB = bodyB;
    this.localA = localA; // anchor in A's frame (or world point when bodyA is null)
    this.localB = localB;
    const a = this.anchorA();
    const b = this.anchorB();
    this.restLength = options.restLength ?? length(sub(b, a));
    this.impulse = 0;
    this.maxForce = options.maxForce ?? Infinity;
  }

  anchorA() {
    return this.bodyA ? this.bodyA.localToWorld(this.localA) : { ...this.localA };
  }

  anchorB() {
    return this.bodyB ? this.bodyB.localToWorld(this.localB) : { ...this.localB };
  }

  involves(body) {
    return this.bodyA === body || this.bodyB === body;
  }

  solveVelocity(dt) {
    const a = this.anchorA();
    const b = this.anchorB();
    const delta = sub(b, a);
    const dist = length(delta);
    if (dist < 1e-9) return;
    const axis = { x: delta.x / dist, y: delta.y / dist };
    const error = dist - this.restLength;
    if (this.mode === 'rope' && error <= 0) {
      this.impulse = 0;
      return; // slack rope does nothing
    }
    const rA = this.bodyA ? sub(a, this.bodyA.pos) : { x: 0, y: 0 };
    const rB = this.bodyB ? sub(b, this.bodyB.pos) : { x: 0, y: 0 };
    const velA = this.bodyA ? this.bodyA.velocityAtPoint(a) : { x: 0, y: 0 };
    const velB = this.bodyB ? this.bodyB.velocityAtPoint(b) : { x: 0, y: 0 };
    const relVel = dot(sub(velB, velA), axis);
    const invMassA = this.bodyA ? this.bodyA.invMass : 0;
    const invMassB = this.bodyB ? this.bodyB.invMass : 0;
    const invIA = this.bodyA ? this.bodyA.invInertia : 0;
    const invIB = this.bodyB ? this.bodyB.invInertia : 0;
    const rnA = cross(rA, axis);
    const rnB = cross(rB, axis);
    const effectiveMass = invMassA + invMassB + invIA * rnA * rnA + invIB * rnB * rnB;
    if (effectiveMass < 1e-12) return;
    const beta = 0.2;
    const bias = (beta / dt) * error;
    let lambda = -(relVel + bias) / effectiveMass;
    const maxImpulse = this.maxForce * dt;
    const oldImpulse = this.impulse;
    this.impulse = clamp(oldImpulse + lambda, -maxImpulse, maxImpulse);
    lambda = this.impulse - oldImpulse;
    const impulse = { x: axis.x * lambda, y: axis.y * lambda };
    if (this.bodyA) this.bodyA.applyImpulse({ x: -impulse.x, y: -impulse.y }, a);
    if (this.bodyB) this.bodyB.applyImpulse(impulse, b);
  }

  solvePosition() {
    const a = this.anchorA();
    const b = this.anchorB();
    const delta = sub(b, a);
    const dist = length(delta);
    if (dist < 1e-9) return;
    const error = dist - this.restLength;
    if (this.mode === 'rope' && error <= 0) return;
    const axis = { x: delta.x / dist, y: delta.y / dist };
    const invMassA = this.bodyA ? this.bodyA.invMass : 0;
    const invMassB = this.bodyB ? this.bodyB.invMass : 0;
    const total = invMassA + invMassB;
    if (total < 1e-12) return;
    const correction = error * 0.5;
    if (this.bodyA) {
      this.bodyA.pos.x += axis.x * correction * (invMassA / total);
      this.bodyA.pos.y += axis.y * correction * (invMassA / total);
    }
    if (this.bodyB) {
      this.bodyB.pos.x -= axis.x * correction * (invMassB / total);
      this.bodyB.pos.y -= axis.y * correction * (invMassB / total);
    }
  }
}

export class RevoluteConstraint {
  constructor(bodyA, localA, bodyB, localB, options = {}) {
    this.id = nextConstraintId++;
    this.type = 'revolute';
    this.bodyA = bodyA; // may be null: pin to the world
    this.bodyB = bodyB;
    this.localA = localA;
    this.localB = localB;
    this.impulse = { x: 0, y: 0 };
    this.motorSpeed = options.motorSpeed ?? 0; // target relative angular velocity, rad/s
    this.motorTorque = options.motorTorque ?? 0; // max motor impulse per second
    this.motorEnabled = options.motorEnabled ?? false;
    this.motorImpulse = 0;
  }

  anchorA() {
    return this.bodyA ? this.bodyA.localToWorld(this.localA) : { ...this.localA };
  }

  anchorB() {
    return this.bodyB ? this.bodyB.localToWorld(this.localB) : { ...this.localB };
  }

  involves(body) {
    return this.bodyA === body || this.bodyB === body;
  }

  solveVelocity(dt) {
    const a = this.anchorA();
    const b = this.anchorB();
    const rA = this.bodyA ? sub(a, this.bodyA.pos) : { x: 0, y: 0 };
    const rB = this.bodyB ? sub(b, this.bodyB.pos) : { x: 0, y: 0 };
    const velA = this.bodyA ? this.bodyA.velocityAtPoint(a) : { x: 0, y: 0 };
    const velB = this.bodyB ? this.bodyB.velocityAtPoint(b) : { x: 0, y: 0 };
    const invMassA = this.bodyA ? this.bodyA.invMass : 0;
    const invMassB = this.bodyB ? this.bodyB.invMass : 0;
    const invIA = this.bodyA ? this.bodyA.invInertia : 0;
    const invIB = this.bodyB ? this.bodyB.invInertia : 0;
    // 2x2 effective mass matrix for the point constraint.
    const m00 = invMassA + invMassB + invIA * rA.y * rA.y + invIB * rB.y * rB.y;
    const m11 = invMassA + invMassB + invIA * rA.x * rA.x + invIB * rB.x * rB.x;
    const m01 = -invIA * rA.x * rA.y - invIB * rB.x * rB.y;
    const det = m00 * m11 - m01 * m01;
    if (Math.abs(det) < 1e-12) return;
    const beta = 0.2;
    const error = sub(b, a);
    const bias = { x: (beta / dt) * error.x, y: (beta / dt) * error.y };
    const relVel = sub(velB, velA);
    const rhs = { x: -(relVel.x + bias.x), y: -(relVel.y + bias.y) };
    const lambda = {
      x: (m11 * rhs.x - m01 * rhs.y) / det,
      y: (m00 * rhs.y - m01 * rhs.x) / det,
    };
    this.impulse.x += lambda.x;
    this.impulse.y += lambda.y;
    if (this.bodyA) this.bodyA.applyImpulse({ x: -lambda.x, y: -lambda.y }, a);
    if (this.bodyB) this.bodyB.applyImpulse(lambda, b);

    if (this.motorEnabled && this.motorTorque > 0) {
      const angVelA = this.bodyA ? this.bodyA.angVel : 0;
      const angVelB = this.bodyB ? this.bodyB.angVel : 0;
      const relAngVel = angVelB - angVelA;
      const invInertiaSum = invIA + invIB;
      if (invInertiaSum > 1e-12) {
        let motorLambda = (this.motorSpeed - relAngVel) / invInertiaSum;
        const maxImpulse = this.motorTorque * dt;
        const old = this.motorImpulse;
        this.motorImpulse = clamp(old + motorLambda, -maxImpulse, maxImpulse);
        motorLambda = this.motorImpulse - old;
        if (this.bodyA) this.bodyA.angVel -= motorLambda * invIA;
        if (this.bodyB) this.bodyB.angVel += motorLambda * invIB;
      }
    }
  }

  solvePosition() {
    const a = this.anchorA();
    const b = this.anchorB();
    const error = sub(b, a);
    const invMassA = this.bodyA ? this.bodyA.invMass : 0;
    const invMassB = this.bodyB ? this.bodyB.invMass : 0;
    const total = invMassA + invMassB;
    if (total < 1e-12) return;
    const correction = 0.5;
    if (this.bodyA) {
      this.bodyA.pos.x += error.x * correction * (invMassA / total);
      this.bodyA.pos.y += error.y * correction * (invMassA / total);
    }
    if (this.bodyB) {
      this.bodyB.pos.x -= error.x * correction * (invMassB / total);
      this.bodyB.pos.y -= error.y * correction * (invMassB / total);
    }
  }
}

// Soft spring from a body point to a world target; the hand tool's grip.
export class MouseSpring {
  constructor(body, localPoint, target, options = {}) {
    this.body = body;
    this.localPoint = localPoint;
    this.target = { ...target };
    this.stiffness = options.stiffness ?? 14; // 1/s
    this.damping = options.damping ?? 0.85;
    this.maxForce = options.maxForce ?? 40000;
  }

  apply(dt) {
    const anchor = this.body.localToWorld(this.localPoint);
    const vel = this.body.velocityAtPoint(anchor);
    const omega = this.stiffness;
    const mass = this.body.mass;
    // Critically damped-ish spring in impulse form.
    const stiffnessK = mass * omega * omega;
    const dampingC = 2 * this.damping * mass * omega;
    let fx = stiffnessK * (this.target.x - anchor.x) - dampingC * vel.x;
    let fy = stiffnessK * (this.target.y - anchor.y) - dampingC * vel.y;
    const forceLen = Math.hypot(fx, fy);
    if (forceLen > this.maxForce) {
      fx = (fx / forceLen) * this.maxForce;
      fy = (fy / forceLen) * this.maxForce;
    }
    this.body.applyImpulse({ x: fx * dt, y: fy * dt }, anchor);
  }
}
