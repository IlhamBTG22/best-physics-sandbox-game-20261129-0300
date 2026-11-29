// Gizmo Forge: player tools — the hand that drags, the spawner that places parts,
// and the connectors (rope, rod, pin, weld) that turn loose parts into machines.
//
// A tool is a small state machine over pointer events. Spawning shows a translucent
// ghost of the part at the pointer and drops the real part on click; R rotates the
// ghost in 15-degree steps so planks land at exact angles. Connectors take two
// clicks: the first picks an anchor (a point on a body, or bare world space), the
// second completes the joint. Every structural change first pushes an undo
// snapshot, so mistakes are one Ctrl+Z away.

import { weldBodies } from './physics-body.js';
import { DistanceConstraint, MouseSpring, RevoluteConstraint } from './physics-constraints.js';
import { PARTS, partById, spawnPart } from './parts-catalog.js';

export const CONNECT_TOOLS = ['rope', 'rod', 'pin', 'weld'];

export class Tools {
  constructor(game) {
    this.game = game;
    this.current = 'hand';
    this.spawnAngle = 0;
    this.spring = null;
    this.dragBody = null;
    this.pending = null; // first anchor of a connector: {body, local, world}
    this.weldFirst = null;
  }

  setTool(toolId) {
    this.current = toolId;
    this.pending = null;
    this.weldFirst = null;
    this.releaseDrag();
    this.game.onToolChanged(toolId);
  }

  isSpawnTool() {
    return PARTS.some((p) => p.id === this.current);
  }

  // A throwaway body used only to draw the placement ghost.
  ghostBody() {
    if (!this.isSpawnTool()) return null;
    const part = partById(this.current);
    const made = part.make(this.game.pointer.x, this.game.pointer.y, this.spawnAngle);
    const bodies = Array.isArray(made) ? made : made.bodies;
    return bodies[0] ?? null;
  }

  releaseDrag() {
    this.spring = null;
    this.dragBody = null;
  }

  rotateSpawn(step = Math.PI / 12) {
    this.spawnAngle += step;
  }

  onPointerDown(point) {
    const { world } = this.game;
    if (this.current === 'hand') {
      const body = world.bodyAtPoint(point);
      if (body && body.kind === 'bomb') {
        this.game.detonate(body);
        return;
      }
      if (body && !body.isStatic) {
        world.wakeAssembly(body);
        this.dragBody = body;
        this.spring = new MouseSpring(body, body.worldToLocal(point), point);
        this.game.selected = body;
      } else if (body) {
        this.game.selected = body;
      } else {
        this.game.selected = null;
      }
      return;
    }
    if (this.isSpawnTool()) {
      this.game.pushUndo();
      const bodies = spawnPart(world, this.current, point.x, point.y, this.spawnAngle);
      this.game.selected = bodies[0] ?? null;
      this.game.sound.place();
      return;
    }
    if (this.current === 'erase') {
      const body = world.bodyAtPoint(point);
      if (body && body.kind !== 'terrain') {
        this.game.pushUndo();
        world.removeBody(body);
        if (this.game.selected === body) this.game.selected = null;
        this.game.sound.click();
      }
      return;
    }
    if (this.current === 'freeze') {
      const body = world.bodyAtPoint(point);
      if (body && body.kind !== 'terrain') {
        this.game.pushUndo();
        body.isStatic = !body.isStatic;
        body.recomputeMass();
        body.vel.x = 0;
        body.vel.y = 0;
        body.angVel = 0;
        body.wake();
        this.game.sound.click();
      }
      return;
    }
    if (this.current === 'rotate') {
      const body = world.bodyAtPoint(point);
      if (body && !body.isStatic) {
        this.game.pushUndo();
        body.angle += Math.PI / 12;
        body.wake();
        this.game.sound.click();
      }
      return;
    }
    if (CONNECT_TOOLS.includes(this.current)) {
      this.connectorClick(point);
    }
  }

  connectorClick(point) {
    const { world } = this.game;
    const body = world.bodyAtPoint(point);
    if (this.current === 'weld') {
      if (!body || body.isStatic) return;
      if (!this.weldFirst) {
        this.weldFirst = body;
        this.game.selected = body;
        this.game.sound.click();
        return;
      }
      if (body !== this.weldFirst) {
        this.game.pushUndo();
        this.weld(this.weldFirst, body);
        this.game.sound.place();
      }
      this.weldFirst = null;
      return;
    }
    const anchor = {
      body: body && body.kind !== 'terrain' ? body : null,
      local: body && body.kind !== 'terrain' ? body.worldToLocal(point) : { ...point },
      world: { ...point },
    };
    if (!this.pending) {
      this.pending = anchor;
      this.game.sound.click();
      return;
    }
    const first = this.pending;
    this.pending = null;
    if (first.body && first.body === anchor.body) return; // same body twice: no joint
    this.game.pushUndo();
    if (this.current === 'pin') {
      // Pin the second body to the first anchor point; if the first click was on a
      // body and the second in empty space, nail that body to the world there.
      if (first.body && anchor.body) {
        world.addConstraint(new RevoluteConstraint(first.body, first.local, anchor.body, anchor.local));
      } else if (anchor.body) {
        world.addConstraint(new RevoluteConstraint(null, first.world, anchor.body, anchor.local));
      } else if (first.body) {
        world.addConstraint(new RevoluteConstraint(null, first.world, first.body, first.local));
      } else {
        return;
      }
    } else {
      const mode = this.current === 'rope' ? 'rope' : 'rod';
      world.addConstraint(new DistanceConstraint(first.body, first.local, anchor.body, anchor.local, { mode }));
    }
    this.game.sound.place();
  }

  // Merge `absorbed` into `survivor`, remapping any joints that pointed at it.
  weld(survivor, absorbed) {
    const { world } = this.game;
    const remaps = [];
    for (const c of world.constraints) {
      if (c.involves(absorbed) && !c.involves(survivor)) {
        const worldAnchor = c.bodyA === absorbed ? c.anchorA() : c.anchorB();
        remaps.push({ constraint: c, worldAnchor, wasA: c.bodyA === absorbed });
      }
    }
    weldBodies(survivor, absorbed);
    world.removeBody(absorbed);
    for (const { constraint, worldAnchor, wasA } of remaps) {
      if (!world.constraints.includes(constraint)) {
        // removeBody dropped it; rebuild an equivalent joint on the survivor.
        const other = wasA ? constraint.bodyB : constraint.bodyA;
        const otherLocal = wasA ? constraint.localB : constraint.localA;
        const survivorLocal = survivor.worldToLocal(worldAnchor);
        if (constraint.type === 'distance') {
          world.addConstraint(
            new DistanceConstraint(survivor, survivorLocal, other, otherLocal, {
              mode: constraint.mode,
              restLength: constraint.restLength,
            }),
          );
        } else {
          world.addConstraint(
            new RevoluteConstraint(survivor, survivorLocal, other, otherLocal, {
              motorEnabled: constraint.motorEnabled,
              motorTorque: constraint.motorTorque,
              motorSpeed: constraint.motorSpeed,
            }),
          );
        }
      }
    }
    this.game.selected = survivor;
  }

  onPointerMove(point) {
    if (this.spring) this.spring.target = { ...point };
  }

  onPointerUp() {
    this.releaseDrag();
  }

  // Apply the drag spring for one physics step.
  applySpring(dt) {
    if (this.spring && this.dragBody && !this.dragBody.isStatic) this.spring.apply(dt);
  }

  pendingAnchorPoint() {
    if (this.pending) return this.pending.world;
    if (this.weldFirst) return this.weldFirst.pos;
    return null;
  }
}
