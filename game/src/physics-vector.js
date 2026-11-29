// Gizmo Forge physics: tiny 2D vector helpers shared by every physics module.
// Vectors are plain {x, y} objects; functions either return a new vector or write
// into an output vector passed as the last argument to avoid garbage in the solver.

export function vec(x = 0, y = 0) {
  return { x, y };
}

export function add(a, b, out = { x: 0, y: 0 }) {
  out.x = a.x + b.x;
  out.y = a.y + b.y;
  return out;
}

export function sub(a, b, out = { x: 0, y: 0 }) {
  out.x = a.x - b.x;
  out.y = a.y - b.y;
  return out;
}

export function scale(a, s, out = { x: 0, y: 0 }) {
  out.x = a.x * s;
  out.y = a.y * s;
  return out;
}

export function dot(a, b) {
  return a.x * b.x + a.y * b.y;
}

export function cross(a, b) {
  return a.x * b.y - a.y * b.x;
}

// cross of scalar angular velocity with a radius vector: w x r = (-w * r.y, w * r.x)
export function crossSV(w, r, out = { x: 0, y: 0 }) {
  out.x = -w * r.y;
  out.y = w * r.x;
  return out;
}

export function lengthSq(a) {
  return a.x * a.x + a.y * a.y;
}

export function length(a) {
  return Math.sqrt(a.x * a.x + a.y * a.y);
}

export function normalize(a, out = { x: 0, y: 0 }) {
  const len = Math.sqrt(a.x * a.x + a.y * a.y);
  if (len < 1e-9) {
    out.x = 0;
    out.y = 0;
    return out;
  }
  out.x = a.x / len;
  out.y = a.y / len;
  return out;
}

export function rotate(a, angle, out = { x: 0, y: 0 }) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  out.x = a.x * c - a.y * s;
  out.y = a.x * s + a.y * c;
  return out;
}

export function clamp(value, lo, hi) {
  return value < lo ? lo : value > hi ? hi : value;
}
