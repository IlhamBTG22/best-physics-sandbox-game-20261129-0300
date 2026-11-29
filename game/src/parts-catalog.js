// Gizmo Forge: the catalog of parts the player can spawn.
//
// Each entry knows how to build its body (or assembly of bodies) at a position and
// angle, what it looks like in the toolbar, and how the renderer should paint it.
// Parts are deliberately plain shapes with honest materials: wood crates and planks,
// a steel beam, rubber wheels, a heavy cannonball, and a bomb that goes off when it
// is clicked or lands hard.

import { Body, Shape } from './physics-body.js';
import { RevoluteConstraint } from './physics-constraints.js';

export const PARTS = [
  {
    id: 'crate',
    name: 'Crate',
    hint: 'A sturdy wooden crate. Stack them into towers and castles.',
    hotkey: '2',
    make(x, y, angle) {
      return [
        new Body({
          x,
          y,
          angle,
          label: 'Crate',
          shapes: [new Shape('box', { halfW: 22, halfH: 22, material: 'crate', friction: 0.6, restitution: 0.05 })],
        }),
      ];
    },
  },
  {
    id: 'plank',
    name: 'Plank',
    hint: 'A long wooden plank. Bridges, ramps, levers, seesaws.',
    hotkey: '3',
    make(x, y, angle) {
      return [
        new Body({
          x,
          y,
          angle,
          label: 'Plank',
          shapes: [new Shape('box', { halfW: 70, halfH: 9, material: 'wood', friction: 0.55, restitution: 0.04 })],
        }),
      ];
    },
  },
  {
    id: 'beam',
    name: 'Steel Beam',
    hint: 'Heavy and stiff. Holds up what wood cannot.',
    hotkey: '4',
    make(x, y, angle) {
      return [
        new Body({
          x,
          y,
          angle,
          label: 'Steel Beam',
          shapes: [
            new Shape('box', {
              halfW: 85,
              halfH: 11,
              material: 'steel',
              density: 0.0032,
              friction: 0.45,
              restitution: 0.02,
            }),
          ],
        }),
      ];
    },
  },
  {
    id: 'ball',
    name: 'Ball',
    hint: 'A bouncy ball. Rolls, bounces, knocks things over.',
    hotkey: '5',
    make(x, y, angle) {
      return [
        new Body({
          x,
          y,
          angle,
          label: 'Ball',
          shapes: [new Shape('circle', { radius: 20, material: 'ball', friction: 0.4, restitution: 0.55 })],
        }),
      ];
    },
  },
  {
    id: 'wheel',
    name: 'Wheel',
    hint: 'A rubber wheel. Pin it to a plank to make a cart; drive with A and D.',
    hotkey: '6',
    make(x, y, angle) {
      return [
        new Body({
          x,
          y,
          angle,
          label: 'Wheel',
          shapes: [new Shape('circle', { radius: 24, material: 'wheel', friction: 0.9, restitution: 0.1 })],
        }),
      ];
    },
  },
  {
    id: 'cannonball',
    name: 'Cannonball',
    hint: 'Very heavy iron ball. Drop it on a tower and watch.',
    hotkey: '7',
    make(x, y, angle) {
      return [
        new Body({
          x,
          y,
          angle,
          label: 'Cannonball',
          shapes: [
            new Shape('circle', { radius: 18, material: 'iron', density: 0.009, friction: 0.5, restitution: 0.05 }),
          ],
        }),
      ];
    },
  },
  {
    id: 'bomb',
    name: 'Bomb',
    hint: 'Click a placed bomb (or drop it hard) to detonate. Mind the blast radius.',
    hotkey: '8',
    make(x, y, angle) {
      return [
        new Body({
          x,
          y,
          angle,
          kind: 'bomb',
          label: 'Bomb',
          shapes: [new Shape('circle', { radius: 17, material: 'bomb', density: 0.002, friction: 0.5, restitution: 0.15 })],
        }),
      ];
    },
  },
  {
    id: 'car',
    name: 'Car',
    hint: 'A ready-made cart: plank chassis on two motor wheels. Drive with A and D.',
    hotkey: '9',
    make(x, y, angle) {
      const chassis = new Body({
        x,
        y,
        angle,
        label: 'Car chassis',
        shapes: [new Shape('box', { halfW: 58, halfH: 10, material: 'wood', friction: 0.5, restitution: 0.03 })],
      });
      const wheelL = new Body({
        x: x - 38,
        y: y + 22,
        label: 'Wheel',
        shapes: [new Shape('circle', { radius: 20, material: 'wheel', friction: 0.95, restitution: 0.08 })],
      });
      const wheelR = new Body({
        x: x + 38,
        y: y + 22,
        label: 'Wheel',
        shapes: [new Shape('circle', { radius: 20, material: 'wheel', friction: 0.95, restitution: 0.08 })],
      });
      const axleL = new RevoluteConstraint(chassis, { x: -38, y: 10 }, wheelL, { x: 0, y: 0 }, {
        motorEnabled: true,
        motorTorque: 90000,
        motorSpeed: 0,
      });
      const axleR = new RevoluteConstraint(chassis, { x: 38, y: 10 }, wheelR, { x: 0, y: 0 }, {
        motorEnabled: true,
        motorTorque: 90000,
        motorSpeed: 0,
      });
      return { bodies: [chassis, wheelL, wheelR], constraints: [axleL, axleR] };
    },
  },
];

export function partById(id) {
  return PARTS.find((p) => p.id === id) ?? null;
}

// Spawn a part into the world; returns the bodies it added.
export function spawnPart(world, partId, x, y, angle = 0) {
  const part = partById(partId);
  if (!part) return [];
  const made = part.make(x, y, angle);
  const bodies = Array.isArray(made) ? made : made.bodies;
  const constraints = Array.isArray(made) ? [] : made.constraints;
  for (const body of bodies) world.addBody(body);
  for (const c of constraints) world.addConstraint(c);
  return bodies;
}
