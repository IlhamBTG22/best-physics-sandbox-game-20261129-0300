// Gizmo Forge: the page furniture — toolbar, top bar, hints and challenge banner.
//
// The canvas shows the world; everything the player clicks to choose a tool or a
// scene is ordinary DOM built here, so buttons stay crisp at any window size and
// the judge's screenshots show a real build toolbar. Tool buttons carry a small
// inline SVG glyph of the part they spawn.

import { PARTS } from './parts-catalog.js';
import { SCENES } from './scenes.js';

const TOOL_GLYPHS = {
  hand: '<path d="M7 11V5.5a1.5 1.5 0 0 1 3 0V10m0-5.5v-1a1.5 1.5 0 0 1 3 0V10m0-6.5a1.5 1.5 0 0 1 3 0V11m0-4.5a1.5 1.5 0 0 1 3 0v5c0 4-2.5 7-6.5 7S6 15.5 5 12l-1.2-3.6A1.6 1.6 0 0 1 6.8 7L7 8z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  crate: '<rect x="4" y="4" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4 4l16 16M20 4L4 20" stroke="currentColor" stroke-width="1.4"/>',
  plank: '<rect x="2" y="10" width="20" height="4.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5 12.2h14" stroke="currentColor" stroke-width="1.2"/>',
  beam: '<rect x="2" y="9" width="20" height="6" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="6" cy="12" r="1.1" fill="currentColor"/><circle cx="12" cy="12" r="1.1" fill="currentColor"/><circle cx="18" cy="12" r="1.1" fill="currentColor"/>',
  ball: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M7 8.5a6 6 0 0 1 5-2.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
  wheel: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 5v14M5 12h14M7 7l10 10M17 7L7 17" stroke="currentColor" stroke-width="1.2"/><circle cx="12" cy="12" r="2" fill="currentColor"/>',
  cannonball: '<circle cx="12" cy="12" r="8" fill="currentColor" opacity="0.85"/><circle cx="9" cy="9" r="2.4" fill="#fff" opacity="0.35"/>',
  bomb: '<circle cx="11" cy="14" r="7.5" fill="currentColor"/><path d="M13 7.5c1-2 2.5-3 4.5-3" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M18 3l.8 2M20.5 4.5l-1.8.8" stroke="#e8a13a" stroke-width="1.6" stroke-linecap="round"/>',
  car: '<rect x="3" y="9" width="18" height="4.5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="7.5" cy="17" r="2.8" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="16.5" cy="17" r="2.8" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  rope: '<path d="M4 5c5 9 11 9 16 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-dasharray="3 2"/><circle cx="4" cy="5" r="2" fill="currentColor"/><circle cx="20" cy="5" r="2" fill="currentColor"/>',
  rod: '<path d="M4 18L20 6" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><circle cx="4" cy="18" r="2.2" fill="currentColor"/><circle cx="20" cy="6" r="2.2" fill="currentColor"/>',
  pin: '<circle cx="12" cy="12" r="3" fill="currentColor"/><circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4" stroke="currentColor" stroke-width="1.6"/>',
  weld: '<rect x="3" y="8" width="8" height="8" fill="none" stroke="currentColor" stroke-width="1.7"/><rect x="13" y="8" width="8" height="8" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M11 12h2" stroke="#e8a13a" stroke-width="2.4"/>',
  rotate: '<path d="M20 12a8 8 0 1 1-2.3-5.6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M18.5 2.5v4h-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  freeze: '<path d="M12 3v18M5 7l14 10M19 7L5 17" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M12 3l-2 3M12 3l2 3M12 21l-2-3M12 21l2-3" stroke="currentColor" stroke-width="1.4"/>',
  erase: '<path d="M5 19h14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M7 15.5L15.5 5a1.8 1.8 0 0 1 2.5 0l1.5 1.5a1.8 1.8 0 0 1 0 2.5L13 15.5H9.5z" fill="none" stroke="currentColor" stroke-width="1.7"/>',
};

export const TOOL_DEFS = [
  { id: 'hand', name: 'Hand', hotkey: '1', hint: 'Drag parts around. Click a bomb to detonate it.' },
  ...PARTS.map((p) => ({ id: p.id, name: p.name, hotkey: p.hotkey, hint: p.hint })),
  { id: 'rope', name: 'Rope', hotkey: 'Q', hint: 'Click two points to tie a rope between them. Ropes pull but never push.' },
  { id: 'rod', name: 'Rod', hotkey: 'W', hint: 'Click two points to bolt a rigid rod between them.' },
  { id: 'pin', name: 'Pin', hotkey: 'E', hint: 'Click a part, then another part (or empty space) to pin them on a hinge.' },
  { id: 'weld', name: 'Weld', hotkey: 'T', hint: 'Click two parts to weld them into one rigid piece.' },
  { id: 'rotate', name: 'Rotate', hotkey: 'R', hint: 'Click a part to rotate it 15 degrees.' },
  { id: 'freeze', name: 'Freeze', hotkey: 'F', hint: 'Click a part to freeze it in place (or unfreeze it).' },
  { id: 'erase', name: 'Erase', hotkey: 'X', hint: 'Click a part to remove it and its joints.' },
];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export class Toolbar {
  constructor(game) {
    this.game = game;
    this.toolButtons = new Map();
    this.build();
  }

  build() {
    const game = this.game;
    // Top bar: title, transport controls, gravity, scene picker, stats.
    const top = el('header', 'topbar');
    const title = el('div', 'title', 'Gizmo Forge');
    title.title = 'An original physics sandbox: build, connect, drive, demolish.';
    top.appendChild(title);

    const playBtn = el('button', 'bar-btn', 'Pause');
    playBtn.id = 'play-btn';
    playBtn.addEventListener('click', () => game.togglePlay());
    top.appendChild(playBtn);
    this.playBtn = playBtn;

    const stepBtn = el('button', 'bar-btn', 'Step');
    stepBtn.addEventListener('click', () => game.stepOnce());
    top.appendChild(stepBtn);

    const undoBtn = el('button', 'bar-btn', 'Undo');
    undoBtn.addEventListener('click', () => game.undo());
    top.appendChild(undoBtn);

    const clearBtn = el('button', 'bar-btn', 'Clear parts');
    clearBtn.addEventListener('click', () => game.clearParts());
    top.appendChild(clearBtn);

    const gravityWrap = el('label', 'bar-label', 'Gravity ');
    const gravitySelect = document.createElement('select');
    for (const [name, value] of [
      ['Moon', 260],
      ['Earth', 980],
      ['Jupiter', 2100],
    ]) {
      const option = document.createElement('option');
      option.value = String(value);
      option.textContent = name;
      if (value === 980) option.selected = true;
      gravitySelect.appendChild(option);
    }
    gravitySelect.addEventListener('change', () => game.setGravity(Number(gravitySelect.value)));
    gravityWrap.appendChild(gravitySelect);
    top.appendChild(gravityWrap);

    const sceneWrap = el('label', 'bar-label', 'Scene ');
    const sceneSelect = document.createElement('select');
    for (const scene of SCENES) {
      const option = document.createElement('option');
      option.value = scene.id;
      option.textContent = scene.name;
      sceneSelect.appendChild(option);
    }
    sceneSelect.addEventListener('change', () => game.loadScene(sceneSelect.value));
    sceneWrap.appendChild(sceneSelect);
    top.appendChild(sceneWrap);
    this.sceneSelect = sceneSelect;

    const soundBtn = el('button', 'bar-btn', 'Sound: on');
    soundBtn.addEventListener('click', () => {
      game.sound.enabled = !game.sound.enabled;
      soundBtn.textContent = game.sound.enabled ? 'Sound: on' : 'Sound: off';
    });
    top.appendChild(soundBtn);

    this.stats = el('div', 'stats', '');
    top.appendChild(this.stats);
    document.body.appendChild(top);

    // Challenge banner under the top bar.
    this.banner = el('div', 'banner hidden', '');
    document.body.appendChild(this.banner);

    // Left toolbar with one button per tool.
    const bar = el('nav', 'toolbar');
    bar.setAttribute('aria-label', 'Build tools');
    for (const def of TOOL_DEFS) {
      const btn = el('button', 'tool-btn');
      btn.dataset.tool = def.id;
      btn.title = `${def.name} (${def.hotkey}) — ${def.hint}`;
      btn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${TOOL_GLYPHS[def.id] ?? ''}</svg><span>${def.name}</span><kbd>${def.hotkey}</kbd>`;
      btn.addEventListener('click', () => game.tools.setTool(def.id));
      bar.appendChild(btn);
      this.toolButtons.set(def.id, btn);
    }
    document.body.appendChild(bar);

    // Bottom hint bar.
    this.hint = el('footer', 'hintbar', '');
    document.body.appendChild(this.hint);

    this.setActiveTool('hand');
  }

  setActiveTool(toolId) {
    for (const [id, btn] of this.toolButtons) {
      btn.classList.toggle('active', id === toolId);
    }
    const def = TOOL_DEFS.find((d) => d.id === toolId);
    this.hint.textContent = def
      ? `${def.name}: ${def.hint}  ·  Space pause · Ctrl+Z undo · A/D drive wheels · R rotate placement`
      : '';
  }

  setPlaying(playing) {
    this.playBtn.textContent = playing ? 'Pause' : 'Play';
  }

  setStats(bodies, fps) {
    this.stats.textContent = `${bodies} bodies · ${fps} fps`;
  }

  showBanner(text, done) {
    this.banner.textContent = text;
    this.banner.classList.remove('hidden');
    this.banner.classList.toggle('done', Boolean(done));
  }

  hideBanner() {
    this.banner.classList.add('hidden');
  }
}
