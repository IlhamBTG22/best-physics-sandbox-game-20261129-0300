// Gizmo Forge: preset scenes and challenges.
//
// The world is 1600 by 900 units. Every scene lays down static terrain (ground,
// walls, ramps, platforms) and a starting arrangement of parts. Challenges add a
// goal the game watches for: reach the height line, knock every target crate off
// its perch, or drive the car across the gap. Free play has no goal at all.

import { Body, Shape } from './physics-body.js';
import { spawnPart } from './parts-catalog.js';

export const WORLD_W = 1600;
export const WORLD_H = 900;
export const GROUND_Y = 824; // top surface of the ground

// Deterministic random source so scenes and screenshots rebuild identically.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function terrainBox(x, y, halfW, halfH, angle = 0, material = 'terrain') {
  return new Body({
    x,
    y,
    angle,
    isStatic: true,
    kind: 'terrain',
    shapes: [new Shape('box', { halfW, halfH, material, friction: 0.8, restitution: 0.02 })],
  });
}

export function addBaseTerrain(world) {
  world.addBody(terrainBox(WORLD_W / 2, GROUND_Y + 40, WORLD_W / 2 + 60, 40, 0, 'ground'));
  world.addBody(terrainBox(-30, WORLD_H / 2, 30, WORLD_H / 2 + 60, 0, 'wall'));
  world.addBody(terrainBox(WORLD_W + 30, WORLD_H / 2, 30, WORLD_H / 2 + 60, 0, 'wall'));
  world.addBody(terrainBox(WORLD_W / 2, -80, WORLD_W / 2 + 60, 40, 0, 'wall'));
}

export const SCENES = [
  {
    id: 'free',
    name: 'Free Play',
    blurb: 'An open yard with a ramp and a platform. Build anything.',
    build(world) {
      addBaseTerrain(world);
      world.addBody(terrainBox(1230, 640, 170, 16, 0, 'platform'));
      world.addBody(terrainBox(300, 700, 150, 14, -0.42, 'ramp'));
      spawnPart(world, 'crate', 520, GROUND_Y - 24);
      spawnPart(world, 'crate', 566, GROUND_Y - 24);
      spawnPart(world, 'crate', 543, GROUND_Y - 68);
      spawnPart(world, 'ball', 760, GROUND_Y - 120);
      spawnPart(world, 'car', 960, GROUND_Y - 70);
    },
    goal: null,
  },
  {
    id: 'tower',
    name: 'Tower Challenge',
    blurb: 'Stack parts until the top of your tower crosses the glowing line — and stays there for 3 seconds.',
    build(world) {
      addBaseTerrain(world);
      world.addBody(terrainBox(800, GROUND_Y - 6, 260, 6, 0, 'platform'));
      for (let i = 0; i < 5; i++) spawnPart(world, 'crate', 340 + i * 52, GROUND_Y - 24);
      spawnPart(world, 'plank', 1180, GROUND_Y - 16, 0.06);
    },
    goal: {
      text: 'Get any part above the line and keep it there 3 s',
      lineY: 300,
      check(world, state) {
        let top = Infinity;
        for (const body of world.bodies) {
          if (body.isStatic) continue;
          const box = body.worldAABB();
          if (box.minY < top) top = box.minY;
        }
        const above = top < this.lineY;
        state.holdTime = above ? (state.holdTime ?? 0) + 1 / 60 : 0;
        return {
          done: state.holdTime >= 3,
          progress: above ? `Holding… ${Math.min(3, state.holdTime).toFixed(1)} / 3.0 s` : 'Nothing above the line yet',
        };
      },
    },
  },
  {
    id: 'demolition',
    name: 'Demolition',
    blurb: 'A crate castle guards five red target crates. Knock every target off the platform — bombs help.',
    build(world) {
      addBaseTerrain(world);
      world.addBody(terrainBox(1050, 600, 240, 16, 0, 'platform'));
      const rng = mulberry32(7);
      // Castle: two towers and a bridge of crates on the platform.
      const px = 1050;
      const py = 600 - 16;
      for (let col = 0; col < 2; col++) {
        for (let row = 0; row < 4; row++) {
          spawnPart(world, 'crate', px - 150 + col * 300 + (rng() - 0.5) * 2, py - 23 - row * 45);
        }
      }
      spawnPart(world, 'plank', px, py - 190, 0);
      // Five red targets: three on the bridge, two on the towers.
      const targetSpots = [
        [px - 60, py - 220],
        [px, py - 220],
        [px + 60, py - 220],
        [px - 150, py - 205],
        [px + 150, py - 205],
      ];
      for (const [tx, ty] of targetSpots) {
        const target = new Body({
          x: tx,
          y: ty,
          kind: 'target',
          label: 'Target',
          shapes: [new Shape('box', { halfW: 20, halfH: 20, material: 'target', friction: 0.55, restitution: 0.05 })],
        });
        world.addBody(target);
      }
      spawnPart(world, 'bomb', 360, GROUND_Y - 20);
      spawnPart(world, 'bomb', 420, GROUND_Y - 20);
      spawnPart(world, 'cannonball', 260, GROUND_Y - 20);
    },
    goal: {
      text: 'Knock all 5 target crates off the platform',
      check(world) {
        const targets = world.bodies.filter((b) => b.kind === 'target');
        const down = targets.filter((b) => b.pos.y > 620).length;
        return {
          done: targets.length > 0 && down === targets.length,
          progress: `${down} / ${targets.length} targets down`,
        };
      },
    },
  },
  {
    id: 'bridge',
    name: 'Bridge the Gap',
    blurb: 'Build a bridge across the chasm, then drive the car (A / D) to the flag.',
    build(world) {
      addBaseTerrain(world);
      world.addBody(terrainBox(330, 560, 330, 18, 0, 'platform'));
      world.addBody(terrainBox(1290, 560, 310, 18, 0, 'platform'));
      // Support pillars whose tops align with the platform tops, so a beam laid
      // across rests flat on platform, pillar and platform alike.
      world.addBody(terrainBox(760, 683, 26, 141, 0, 'pillar'));
      world.addBody(terrainBox(880, 683, 26, 141, 0, 'pillar'));
      spawnPart(world, 'car', 220, 470);
      spawnPart(world, 'plank', 420, 520, 0);
      spawnPart(world, 'beam', 430, 470, 0.05);
      spawnPart(world, 'crate', 560, 520);
    },
    goal: {
      text: 'Drive the car to the flag on the far platform',
      zone: { x0: 1400, x1: 1560, y0: 380, y1: 560 },
      check(world) {
        const car = world.bodies.find((b) => b.label === 'Car chassis');
        if (!car) return { done: false, progress: 'The car is gone — spawn another from the toolbar' };
        const inZone =
          car.pos.x > this.zone.x0 && car.pos.x < this.zone.x1 && car.pos.y > this.zone.y0 && car.pos.y < this.zone.y1;
        return { done: inZone, progress: inZone ? 'Across!' : 'The car has not reached the flag yet' };
      },
    },
  },
];

export function sceneById(id) {
  return SCENES.find((s) => s.id === id) ?? SCENES[0];
}
