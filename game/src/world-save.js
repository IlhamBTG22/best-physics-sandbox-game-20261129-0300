// Gizmo Forge: world snapshots for undo.
//
// serializeWorld turns the whole physics state (bodies, shapes, joints) into plain
// JSON-safe data; restoreWorld rebuilds it. The game keeps a short stack of these
// snapshots taken before every structural change, so Ctrl+Z can walk the build
// back step by step.

import { Body, Shape } from './physics-body.js';
import { DistanceConstraint, RevoluteConstraint } from './physics-constraints.js';

function serializeShape(shape) {
  return {
    kind: shape.kind,
    radius: shape.radius,
    halfW: shape.halfW,
    halfH: shape.halfH,
    offsetX: shape.offsetX,
    offsetY: shape.offsetY,
    offsetAngle: shape.offsetAngle,
    density: shape.density,
    friction: shape.friction,
    restitution: shape.restitution,
    material: shape.material,
  };
}

export function serializeWorld(world) {
  const indexOf = new Map(world.bodies.map((b, i) => [b, i]));
  return {
    bodies: world.bodies.map((b) => ({
      x: b.pos.x,
      y: b.pos.y,
      angle: b.angle,
      vx: b.vel.x,
      vy: b.vel.y,
      angVel: b.angVel,
      isStatic: b.isStatic,
      kind: b.kind,
      label: b.label,
      gravityScale: b.gravityScale,
      shapes: b.shapes.map(serializeShape),
    })),
    constraints: world.constraints.map((c) => ({
      type: c.type,
      mode: c.mode ?? null,
      bodyA: c.bodyA ? indexOf.get(c.bodyA) : -1,
      bodyB: c.bodyB ? indexOf.get(c.bodyB) : -1,
      localA: { ...c.localA },
      localB: { ...c.localB },
      restLength: c.restLength ?? null,
      motorEnabled: c.motorEnabled ?? false,
      motorTorque: c.motorTorque ?? 0,
      motorSpeed: c.motorSpeed ?? 0,
    })),
  };
}

export function restoreWorld(world, data) {
  world.clear();
  const bodies = data.bodies.map((saved) => {
    const body = new Body({
      x: saved.x,
      y: saved.y,
      angle: saved.angle,
      vx: saved.vx,
      vy: saved.vy,
      angVel: saved.angVel,
      isStatic: saved.isStatic,
      kind: saved.kind,
      label: saved.label,
      gravityScale: saved.gravityScale,
      shapes: saved.shapes.map((s) => new Shape(s.kind, s)),
    });
    world.addBody(body);
    return body;
  });
  for (const saved of data.constraints) {
    const bodyA = saved.bodyA >= 0 ? bodies[saved.bodyA] : null;
    const bodyB = saved.bodyB >= 0 ? bodies[saved.bodyB] : null;
    if (saved.type === 'distance') {
      const c = new DistanceConstraint(bodyA, saved.localA, bodyB, saved.localB, {
        mode: saved.mode ?? 'rod',
        restLength: saved.restLength ?? undefined,
      });
      world.addConstraint(c);
    } else if (saved.type === 'revolute') {
      const c = new RevoluteConstraint(bodyA, saved.localA, bodyB, saved.localB, {
        motorEnabled: saved.motorEnabled,
        motorTorque: saved.motorTorque,
        motorSpeed: saved.motorSpeed,
      });
      world.addConstraint(c);
    }
  }
  return bodies;
}
