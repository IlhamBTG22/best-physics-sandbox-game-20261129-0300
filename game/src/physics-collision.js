// Gizmo Forge physics: collision detection between shapes.
//
// Produces contact manifolds: a normal (pointing from body A to body B), a penetration
// depth and up to two contact points. Box-box uses the separating axis test with
// reference-face clipping, which gives the two-point contacts that make stacks of
// crates sit still instead of jittering. Circle-box transforms into the box frame.

import { clamp, dot, sub } from './physics-vector.js';

function makeContact(bodyA, shapeA, bodyB, shapeB, normal, points) {
  return {
    bodyA,
    shapeA,
    bodyB,
    shapeB,
    normal,
    points, // [{point, penetration, normalImpulse, tangentImpulse, massNormal, massTangent, bias, velocityBias}]
    friction: Math.sqrt(shapeA.friction * shapeB.friction),
    restitution: Math.max(shapeA.restitution, shapeB.restitution),
  };
}

function contactPoint(point, penetration) {
  return {
    point,
    penetration,
    normalImpulse: 0,
    tangentImpulse: 0,
    massNormal: 0,
    massTangent: 0,
    bias: 0,
    velocityBias: 0,
    rA: { x: 0, y: 0 },
    rB: { x: 0, y: 0 },
  };
}

export function collideCircleCircle(bodyA, shapeA, bodyB, shapeB) {
  const cA = bodyA.shapeCenter(shapeA);
  const cB = bodyB.shapeCenter(shapeB);
  const delta = sub(cB, cA);
  const distSq = delta.x * delta.x + delta.y * delta.y;
  const radiusSum = shapeA.radius + shapeB.radius;
  if (distSq > radiusSum * radiusSum) return null;
  const dist = Math.sqrt(distSq);
  const normal = dist > 1e-9 ? { x: delta.x / dist, y: delta.y / dist } : { x: 1, y: 0 };
  const point = {
    x: cA.x + normal.x * (shapeA.radius - (radiusSum - dist) / 2),
    y: cA.y + normal.y * (shapeA.radius - (radiusSum - dist) / 2),
  };
  return makeContact(bodyA, shapeA, bodyB, shapeB, normal, [contactPoint(point, radiusSum - dist)]);
}

// Circle (A) vs box (B). The normal points from the circle toward the box.
export function collideCircleBox(circleBody, circleShape, boxBody, boxShape) {
  const circleCenter = circleBody.shapeCenter(circleShape);
  const boxCenter = boxBody.shapeCenter(boxShape);
  const boxAngle = boxBody.angle + boxShape.offsetAngle;
  const cos = Math.cos(-boxAngle);
  const sin = Math.sin(-boxAngle);
  const dx = circleCenter.x - boxCenter.x;
  const dy = circleCenter.y - boxCenter.y;
  const local = { x: dx * cos - dy * sin, y: dx * sin + dy * cos };
  const clamped = {
    x: clamp(local.x, -boxShape.halfW, boxShape.halfW),
    y: clamp(local.y, -boxShape.halfH, boxShape.halfH),
  };
  const inside = clamped.x === local.x && clamped.y === local.y;
  let normalLocal;
  let penetration;
  let closestLocal;
  if (inside) {
    // Circle center inside the box: push out along the shallowest axis.
    const penX = boxShape.halfW - Math.abs(local.x);
    const penY = boxShape.halfH - Math.abs(local.y);
    if (penX < penY) {
      normalLocal = { x: local.x >= 0 ? 1 : -1, y: 0 };
      penetration = penX + circleShape.radius;
      closestLocal = { x: local.x >= 0 ? boxShape.halfW : -boxShape.halfW, y: local.y };
    } else {
      normalLocal = { x: 0, y: local.y >= 0 ? 1 : -1 };
      penetration = penY + circleShape.radius;
      closestLocal = { x: local.x, y: local.y >= 0 ? boxShape.halfH : -boxShape.halfH };
    }
  } else {
    const ex = local.x - clamped.x;
    const ey = local.y - clamped.y;
    const distSq = ex * ex + ey * ey;
    if (distSq > circleShape.radius * circleShape.radius) return null;
    const dist = Math.sqrt(distSq) || 1e-9;
    normalLocal = { x: ex / dist, y: ey / dist };
    penetration = circleShape.radius - dist;
    closestLocal = clamped;
  }
  // normalLocal points from the box toward the circle; flip so it points A(circle) -> B(box).
  const c = Math.cos(boxAngle);
  const s = Math.sin(boxAngle);
  const normal = {
    x: -(normalLocal.x * c - normalLocal.y * s),
    y: -(normalLocal.x * s + normalLocal.y * c),
  };
  const point = {
    x: boxCenter.x + closestLocal.x * c - closestLocal.y * s,
    y: boxCenter.y + closestLocal.x * s + closestLocal.y * c,
  };
  return makeContact(circleBody, circleShape, boxBody, boxShape, normal, [contactPoint(point, penetration)]);
}

// Support point of a box in a world direction.
function boxSupport(body, shape, dir) {
  const corners = body.boxCorners(shape);
  let best = corners[0];
  let bestDot = dot(best, dir);
  for (let i = 1; i < corners.length; i++) {
    const d = dot(corners[i], dir);
    if (d > bestDot) {
      bestDot = d;
      best = corners[i];
    }
  }
  return best;
}

// The two corners of the face most aligned with a world normal (the incident face).
function incidentFace(body, shape, normal) {
  const corners = body.boxCorners(shape);
  // Face normals of the box in world space.
  const a = body.angle + shape.offsetAngle;
  const faces = [
    { n: { x: Math.cos(a), y: Math.sin(a) }, i0: 1, i1: 2 }, // +x face: corners 1,2
    { n: { x: -Math.cos(a), y: -Math.sin(a) }, i0: 3, i1: 0 }, // -x face
    { n: { x: -Math.sin(a), y: Math.cos(a) }, i0: 2, i1: 3 }, // +y face
    { n: { x: Math.sin(a), y: -Math.cos(a) }, i0: 0, i1: 1 }, // -y face
  ];
  let best = faces[0];
  let bestDot = Infinity;
  for (const face of faces) {
    const d = dot(face.n, normal);
    if (d < bestDot) {
      bestDot = d;
      best = face;
    }
  }
  return [corners[best.i0], corners[best.i1]];
}

// Clip a segment to the half-plane dot(p, n) <= offset.
function clipSegment(points, n, offset) {
  const out = [];
  if (points.length === 0) return out;
  const d0 = dot(points[0], n) - offset;
  const d1 = dot(points[1], n) - offset;
  if (d0 <= 0) out.push(points[0]);
  if (d1 <= 0) out.push(points[1]);
  if (d0 * d1 < 0) {
    const t = d0 / (d0 - d1);
    out.push({
      x: points[0].x + (points[1].x - points[0].x) * t,
      y: points[0].y + (points[1].y - points[0].y) * t,
    });
  }
  return out;
}

export function collideBoxBox(bodyA, shapeA, bodyB, shapeB) {
  const centerA = bodyA.shapeCenter(shapeA);
  const centerB = bodyB.shapeCenter(shapeB);
  const delta = sub(centerB, centerA);
  const angleA = bodyA.angle + shapeA.offsetAngle;
  const angleB = bodyB.angle + shapeB.offsetAngle;
  const axesA = [
    { x: Math.cos(angleA), y: Math.sin(angleA) },
    { x: -Math.sin(angleA), y: Math.cos(angleA) },
  ];
  const axesB = [
    { x: Math.cos(angleB), y: Math.sin(angleB) },
    { x: -Math.sin(angleB), y: Math.cos(angleB) },
  ];

  // Projected radius of a box on an axis.
  const radiusOn = (shape, axes, axis) =>
    shape.halfW * Math.abs(dot(axes[0], axis)) + shape.halfH * Math.abs(dot(axes[1], axis));

  let bestOverlap = Infinity;
  let bestAxis = null;
  let bestFromA = true;
  const testAxis = (axis, fromA) => {
    const dist = Math.abs(dot(delta, axis));
    const overlap = radiusOn(shapeA, axesA, axis) + radiusOn(shapeB, axesB, axis) - dist;
    if (overlap < 0) return false;
    if (overlap < bestOverlap) {
      bestOverlap = overlap;
      bestAxis = axis;
      bestFromA = fromA;
    }
    return true;
  };
  for (const axis of axesA) if (!testAxis(axis, true)) return null;
  for (const axis of axesB) if (!testAxis(axis, false)) return null;

  // Normal points from A to B.
  let normal = { ...bestAxis };
  if (dot(normal, delta) < 0) normal = { x: -normal.x, y: -normal.y };

  // Reference face on the body that owned the winning axis; incident face on the other.
  const refBody = bestFromA ? bodyA : bodyB;
  const refShape = bestFromA ? shapeA : shapeB;
  const incBody = bestFromA ? bodyB : bodyA;
  const incShape = bestFromA ? shapeB : shapeA;
  const refNormal = bestFromA ? normal : { x: -normal.x, y: -normal.y };
  const refCenter = refBody.shapeCenter(refShape);
  const refHalf = Math.abs(dot(refNormal, bestFromA ? axesA[0] : axesB[0])) > 0.5 ? refShape.halfW : refShape.halfH;
  const refFaceCenter = {
    x: refCenter.x + refNormal.x * refHalf,
    y: refCenter.y + refNormal.y * refHalf,
  };
  const tangent = { x: -refNormal.y, y: refNormal.x };
  const refTangentHalf = Math.abs(dot(refNormal, bestFromA ? axesA[0] : axesB[0])) > 0.5 ? refShape.halfH : refShape.halfW;

  let incident = incidentFace(incBody, incShape, refNormal);
  // Clip the incident face to the reference face's side planes.
  incident = clipSegment(incident, tangent, dot(refFaceCenter, tangent) + refTangentHalf);
  if (incident.length < 2) return null;
  incident = clipSegment(incident, { x: -tangent.x, y: -tangent.y }, -(dot(refFaceCenter, tangent) - refTangentHalf));
  if (incident.length === 0) return null;

  const points = [];
  for (const p of incident) {
    const separation = dot(sub(p, refFaceCenter), refNormal);
    if (separation <= 0.01) points.push(contactPoint(p, -separation));
  }
  if (points.length === 0) return null;
  return makeContact(bodyA, shapeA, bodyB, shapeB, normal, points);
}

// Dispatch by shape kinds; returns a contact or null. The normal always points A -> B.
export function collideShapes(bodyA, shapeA, bodyB, shapeB) {
  if (shapeA.kind === 'circle' && shapeB.kind === 'circle') {
    return collideCircleCircle(bodyA, shapeA, bodyB, shapeB);
  }
  if (shapeA.kind === 'circle' && shapeB.kind === 'box') {
    return collideCircleBox(bodyA, shapeA, bodyB, shapeB);
  }
  if (shapeA.kind === 'box' && shapeB.kind === 'circle') {
    const flipped = collideCircleBox(bodyB, shapeB, bodyA, shapeA);
    if (!flipped) return null;
    // Re-express with A and B swapped back.
    flipped.normal = { x: -flipped.normal.x, y: -flipped.normal.y };
    const tmpBody = flipped.bodyA;
    flipped.bodyA = flipped.bodyB;
    flipped.bodyB = tmpBody;
    const tmpShape = flipped.shapeA;
    flipped.shapeA = flipped.shapeB;
    flipped.shapeB = tmpShape;
    return flipped;
  }
  return collideBoxBox(bodyA, shapeA, bodyB, shapeB);
}
