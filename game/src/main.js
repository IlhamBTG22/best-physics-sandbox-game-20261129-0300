// Gizmo Forge — an original 2D physics sandbox.
//
// Spawn crates, planks, beams, balls, wheels and bombs; drag them into place;
// tie them with ropes and rods, pin them on hinges, weld them into vehicles;
// then press play and watch your machine roll, topple or explode. Three
// challenges (tower, demolition, bridge) sit beside free play. The physics is a
// hand-written rigid-body engine in the physics-*.js modules — no libraries.

import { World } from './physics-world.js';
import { Tools, CONNECT_TOOLS } from './input-tools.js';
import { Toolbar, TOOL_DEFS } from './ui-toolbar.js';
import { Effects, drawWorld } from './render.js';
import { SoundBank } from './audio.js';
import { SCENES, WORLD_H, WORLD_W, sceneById } from './scenes.js';
import { restoreWorld, serializeWorld } from './world-save.js';
import { spawnPart } from './parts-catalog.js';

const FIXED_DT = 1 / 120; // physics runs at 120 Hz in two substeps per frame
const MAX_BODIES = 260;

class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.world = new World({ gravity: 980 });
    this.effects = new Effects();
    this.sound = new SoundBank();
    this.tools = new Tools(this);
    this.pointer = { x: WORLD_W / 2, y: WORLD_H / 2 };
    this.selected = null;
    this.playing = true;
    this.sceneId = 'free';
    this.goalState = {};
    this.goalDone = false;
    this.undoStack = [];
    this.drive = 0; // -1 left, +1 right, 0 idle
    this.accumulator = 0;
    this.lastTime = performance.now();
    this.fps = 60;
    this.frameCount = 0;
    this.fpsTimer = 0;
    this.toolbar = new Toolbar(this);
    this.world.onImpact = (contact, speed, point) => {
      if (speed > 140) this.sound.thud(speed);
      if (speed > 220) this.effects.dust(point.x, point.y, Math.min(2, speed / 300));
      // Hard landings set bombs off.
      for (const body of [contact.bodyA, contact.bodyB]) {
        if (body.kind === 'bomb' && speed > 520) this.detonate(body);
      }
    };
    this.bindInput();
    this.resize();
    this.loadScene('free');
  }

  bindInput() {
    const toWorld = (event) => {
      const rect = this.canvas.getBoundingClientRect();
      const scale = Math.min(rect.width / WORLD_W, rect.height / WORLD_H);
      const offsetX = (rect.width - WORLD_W * scale) / 2;
      const offsetY = (rect.height - WORLD_H * scale) / 2;
      return {
        x: (event.clientX - rect.left - offsetX) / scale,
        y: (event.clientY - rect.top - offsetY) / scale,
      };
    };
    this.canvas.addEventListener('pointerdown', (event) => {
      this.sound.ensure();
      this.pointer = toWorld(event);
      this.tools.onPointerDown(this.pointer);
    });
    this.canvas.addEventListener('pointermove', (event) => {
      this.pointer = toWorld(event);
      this.tools.onPointerMove(this.pointer);
    });
    window.addEventListener('pointerup', () => this.tools.onPointerUp());
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('keydown', (event) => this.onKeyDown(event));
    window.addEventListener('keyup', (event) => this.onKeyUp(event));
  }

  onKeyDown(event) {
    if (event.target && (event.target.tagName === 'SELECT' || event.target.tagName === 'INPUT')) return;
    const key = event.key.toLowerCase();
    if (key === ' ') {
      event.preventDefault();
      this.togglePlay();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && key === 'z') {
      event.preventDefault();
      this.undo();
      return;
    }
    if (key === 'a' || key === 'arrowleft') this.drive = -1;
    if (key === 'd' || key === 'arrowright') this.drive = 1;
    if (key === 'r') this.tools.rotateSpawn();
    if (key === 'delete' || key === 'backspace') {
      const body = this.world.bodyAtPoint(this.pointer);
      if (body && body.kind !== 'terrain') {
        this.pushUndo();
        this.world.removeBody(body);
      }
    }
    const def = TOOL_DEFS.find((d) => d.hotkey.toLowerCase() === key);
    if (def && key !== 'r') this.tools.setTool(def.id);
    // 'R' is both the rotate tool's hotkey and the placement rotator: placement wins
    // while a spawn tool is active, the rotate tool wins otherwise.
    if (key === 'r' && !this.tools.isSpawnTool()) this.tools.setTool('rotate');
  }

  onKeyUp(event) {
    const key = event.key.toLowerCase();
    if ((key === 'a' || key === 'arrowleft') && this.drive < 0) this.drive = 0;
    if ((key === 'd' || key === 'arrowright') && this.drive > 0) this.drive = 0;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(window.innerWidth * dpr);
    this.canvas.height = Math.floor(window.innerHeight * dpr);
    this.dpr = dpr;
  }

  onToolChanged(toolId) {
    this.toolbar.setActiveTool(toolId);
  }

  togglePlay() {
    this.playing = !this.playing;
    this.toolbar.setPlaying(this.playing);
  }

  stepOnce() {
    this.playing = false;
    this.toolbar.setPlaying(false);
    this.physicsStep(FIXED_DT * 2);
  }

  setGravity(value) {
    this.world.gravity = value;
    for (const body of this.world.bodies) body.wake();
  }

  loadScene(sceneId) {
    this.sceneId = sceneId;
    this.world.clear();
    this.undoStack = [];
    this.selected = null;
    this.goalState = {};
    this.goalDone = false;
    const scene = sceneById(sceneId);
    scene.build(this.world);
    if (scene.goal) {
      this.toolbar.showBanner(`Challenge — ${scene.name}: ${scene.goal.text}`, false);
    } else {
      this.toolbar.hideBanner();
    }
    this.toolbar.sceneSelect.value = sceneId;
  }

  clearParts() {
    this.pushUndo();
    const keep = this.world.bodies.filter((b) => b.kind === 'terrain');
    const keepConstraints = this.world.constraints.filter(
      (c) => (!c.bodyA || keep.includes(c.bodyA)) && (!c.bodyB || keep.includes(c.bodyB)),
    );
    this.world.bodies = keep;
    this.world.constraints = keepConstraints;
    this.selected = null;
  }

  pushUndo() {
    this.undoStack.push(serializeWorld(this.world));
    if (this.undoStack.length > 40) this.undoStack.shift();
  }

  undo() {
    const snapshot = this.undoStack.pop();
    if (!snapshot) return;
    restoreWorld(this.world, snapshot);
    this.selected = null;
    this.tools.releaseDrag();
    this.sound.click();
  }

  detonate(bomb) {
    if (!this.world.bodies.includes(bomb)) return;
    this.world.removeBody(bomb);
    this.world.explode(bomb.pos, 240, 520);
    this.effects.explosion(bomb.pos.x, bomb.pos.y);
    this.sound.explosion();
    // Chain reactions: nearby bombs go off a beat later.
    for (const body of [...this.world.bodies]) {
      if (body.kind === 'bomb' && Math.hypot(body.pos.x - bomb.pos.x, body.pos.y - bomb.pos.y) < 200) {
        setTimeout(() => this.detonate(body), 120);
      }
    }
  }

  applyDrive() {
    const speed = this.drive * 9; // rad/s at the wheel
    for (const c of this.world.constraints) {
      if (c.type === 'revolute' && c.motorEnabled) {
        c.motorSpeed = speed;
        if (this.drive !== 0) {
          if (c.bodyA) c.bodyA.wake();
          if (c.bodyB) c.bodyB.wake();
        }
      }
    }
  }

  physicsStep(dt) {
    const substeps = 2;
    const subDt = dt / substeps;
    for (let i = 0; i < substeps; i++) {
      this.tools.applySpring(subDt);
      this.applyDrive();
      this.world.step(subDt);
    }
    this.effects.update(dt);
    this.checkGoal();
  }

  checkGoal() {
    const scene = sceneById(this.sceneId);
    if (!scene.goal || this.goalDone) return;
    const result = scene.goal.check(this.world, this.goalState);
    if (result.done) {
      this.goalDone = true;
      this.toolbar.showBanner(`Challenge complete — ${scene.name}! ${scene.blurb}`, true);
      this.sound.fanfare();
    } else {
      this.toolbar.showBanner(`Challenge — ${scene.name}: ${scene.goal.text} · ${result.progress}`, false);
    }
  }

  frame(now) {
    const elapsed = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.frameCount++;
    this.fpsTimer += elapsed;
    if (this.fpsTimer >= 0.5) {
      this.fps = Math.round(this.frameCount / this.fpsTimer);
      this.frameCount = 0;
      this.fpsTimer = 0;
      this.toolbar.setStats(this.world.bodies.length, this.fps);
    }
    if (this.playing) {
      this.accumulator += elapsed;
      while (this.accumulator >= FIXED_DT * 2) {
        this.physicsStep(FIXED_DT * 2);
        this.accumulator -= FIXED_DT * 2;
      }
    }
    this.render();
    requestAnimationFrame((t) => this.frame(t));
  }

  render() {
    const ctx = this.ctx;
    const rect = this.canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / WORLD_W, rect.height / WORLD_H) * this.dpr;
    const offsetX = (this.canvas.width - WORLD_W * scale) / 2;
    const offsetY = (this.canvas.height - WORLD_H * scale) / 2;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#20303c';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(scale, 0, 0, scale, offsetX, offsetY);
    const scene = sceneById(this.sceneId);
    drawWorld(ctx, this.world, {
      effects: this.effects,
      shake: this.effects.shake,
      selected: this.selected,
      ghost: this.tools.ghostBody(),
      pendingAnchor: this.tools.pendingAnchorPoint(),
      pointer: this.pointer,
      goalLineY: scene.goal?.lineY ?? null,
      goalZone: scene.goal?.zone ?? null,
    });
  }
}

// ---- Screenshot mode -------------------------------------------------------
// With ?shot=<name> the game builds a fixed scene, steps physics a fixed number
// of steps synchronously, renders once and flags readiness, so headless Chrome
// captures the same frame every time. These are real renders of the game's own
// code, taken exactly the way the starter kit's shots work.

function buildShotScene(game, shot) {
  const world = game.world;
  if (shot === 'cover') {
    // A car launching off a ramp while a crate tower topples beside it.
    game.loadScene('free');
    for (let row = 0; row < 6; row++) {
      spawnPart(world, 'crate', 1150, 824 - 24 - row * 45);
      spawnPart(world, 'crate', 1196, 824 - 24 - row * 45);
    }
    spawnPart(world, 'plank', 1173, 824 - 24 - 6 * 45 - 12, 0.05);
    spawnPart(world, 'ball', 1090, 824 - 340);
    for (const body of world.bodies) {
      if (body.label === 'Car chassis') {
        body.pos.x = 330;
        body.pos.y = 640;
        body.vel.x = 420;
        body.vel.y = -60;
      }
      if (body.label === 'Wheel') {
        body.pos.x += -630;
        body.pos.y += -150;
        body.vel.x = 420;
      }
    }
    game.drive = 1;
    for (let i = 0; i < 150; i++) game.physicsStep(FIXED_DT * 2);
  } else if (shot === 'build') {
    // Mid-build: a bridge going up over the chasm, ghost plank at the pointer.
    game.loadScene('bridge');
    spawnPart(world, 'plank', 720, 540, 0);
    spawnPart(world, 'plank', 845, 545, 0.03);
    spawnPart(world, 'crate', 690, 600);
    game.tools.setTool('plank');
    game.pointer = { x: 960, y: 500 };
    game.tools.spawnAngle = 0.12;
    for (let i = 0; i < 40; i++) game.physicsStep(FIXED_DT * 2);
  } else if (shot === 'result') {
    // The finished bridge: two beams resting on platforms and pillars, the car
    // mid-crossing on its way to the flag.
    game.loadScene('bridge');
    spawnPart(world, 'beam', 715, 530, 0);
    spawnPart(world, 'beam', 885, 530, 0);
    spawnPart(world, 'plank', 800, 512, 0);
    for (const body of world.bodies) {
      if (body.label === 'Car chassis') {
        body.pos.x = 800;
        body.pos.y = 468;
      }
      if (body.label === 'Wheel') {
        body.pos.x += 580;
        body.pos.y += -14;
      }
    }
    game.drive = 1;
    for (let i = 0; i < 55; i++) game.physicsStep(FIXED_DT * 2);
  } else if (shot === 'demolition') {
    // The castle mid-collapse: a bomb at the left tower's base brings it down.
    game.loadScene('demolition');
    spawnPart(world, 'bomb', 905, 565);
    spawnPart(world, 'ball', 700, 300);
    for (let i = 0; i < 24; i++) game.physicsStep(FIXED_DT * 2);
    const bomb = world.bodies.find((b) => b.kind === 'bomb' && b.pos.x > 800);
    if (bomb) game.detonate(bomb);
    for (let i = 0; i < 34; i++) game.physicsStep(FIXED_DT * 2);
  }
}

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('game');
const game = new Game(canvas);
window.__gizmoForge = game;

const shot = params.get('shot');
if (shot) {
  game.playing = false;
  buildShotScene(game, shot);
  game.render();
  document.title = `shot-ready:${shot}`;
  window.__shotReady = true;
} else {
  requestAnimationFrame((t) => game.frame(t));
}
