// Tumblelab boot and main loop. The world advances in fixed 1/120 s steps
// whatever the display does; input is read every frame; tools act on the pit
// through the pointer, and the panel's buttons and slider are hit-tested in
// the same logical coordinates the renderer paints them in.
//
// ?seed=N fixes the random pattern. ?shot=title|play|action|full stages that
// scene, paints it twice and sets window.__shotReady for a screenshot.

import { PANEL_W, PIT, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, MODE_BOUNCY, MODE_STICKY } from './world.js';
import { buildPyramid, buildTower } from './builds.js';
import { ACT_CLEAR, ACT_PAUSE, ACT_PYRAMID, ACT_TOWER, createInput } from './input.js';
import {
  buttonAt, createRenderer, onSlider, SCREEN_SAND, SCREEN_TITLE, sliderValue,
} from './render.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;
const MAX_THROW = 1400;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);

const ui = {
  tool: 'grab', screen: SCREEN_TITLE, paused: false,
  gravity: 1, gravityLabel: '1.00× down', mode: MODE_BOUNCY,
  count: 0, fps: 0, flashes: [], rope: null,
};

function gravityLabel(value) {
  if (value === 0) return 'zero — floating';
  if (value < 0) return `${Math.abs(value).toFixed(2)}× UP`;
  return `${value.toFixed(2)}× down`;
}

function runShot(name) {
  const scene = stageShot(name, world);
  ui.screen = scene.screen;
  ui.flashes = scene.flashes;
  ui.count = world.state.bodies.length;
  let painted = 0;
  function paint() {
    renderer.draw(world.state, ui);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, renderer.toLogical);
  let accumulator = 0;
  let last = performance.now();
  let fpsFrames = 0;
  let fpsAt = performance.now();
  let sliderDrag = false;
  let spawnTrail = null;

  // A welcome toy box so the title screen already shows the physics off.
  buildPyramid(world, PIT.x + PIT.width * 0.30);
  buildTower(world, PIT.x + PIT.width * 0.72);

  function announce(message) { status.textContent = message; }

  function setTool(tool) {
    ui.tool = tool;
    announce(`Tool: ${tool}.`);
  }

  function doBoom(x, y) {
    ui.flashes.push(world.explode(x, y));
  }

  function applyButton(id) {
    if (id === 'tower') { buildTower(world); announce('Tower built.'); }
    else if (id === 'pyramid') { buildPyramid(world); announce('Pyramid built.'); }
    else if (id === 'pause') { world.state.paused = !world.state.paused; ui.paused = world.state.paused; }
    else if (id === 'clear') { world.clear(); ui.flashes = []; announce('Pit cleared.'); }
    else if (id === 'mode') {
      world.state.mode = world.state.mode === MODE_BOUNCY ? MODE_STICKY : MODE_BOUNCY;
      ui.mode = world.state.mode;
      announce(`Surface: ${ui.mode}.`);
    } else setTool(id);
  }

  input.onDown((pointer) => {
    if (pointer.x < PANEL_W) {
      const btn = buttonAt(pointer.x, pointer.y);
      if (btn) { applyButton(btn.id); return; }
      if (onSlider(pointer.x, pointer.y)) {
        sliderDrag = true;
        world.state.gravityScale = sliderValue(pointer.x);
        ui.gravity = world.state.gravityScale;
        ui.gravityLabel = gravityLabel(ui.gravity);
      }
      return;
    }
    if (ui.screen === SCREEN_TITLE) {
      ui.screen = SCREEN_SAND;
      announce('Playing. Pick a tool and play with the pit.');
      return;
    }
    const { x, y } = pointer;
    if (ui.tool === 'circle') { world.spawnCircle(x, y); spawnTrail = 'circle'; }
    else if (ui.tool === 'box') { world.spawnBox(x, y); spawnTrail = 'box'; }
    else if (ui.tool === 'rain') world.rain(14);
    else if (ui.tool === 'boom') doBoom(x, y);
    else if (ui.tool === 'grab') world.grabAt(x, y);
    else if (ui.tool === 'eraser') world.eraseAt(x, y, 26);
  });

  input.onUp((pointer) => {
    sliderDrag = false;
    spawnTrail = null;
    if (world.grabbed) {
      const vx = Math.max(-MAX_THROW, Math.min(MAX_THROW, pointer.vx));
      const vy = Math.max(-MAX_THROW, Math.min(MAX_THROW, pointer.vy));
      world.grabRelease(vx, vy);
    }
    ui.rope = null;
  });

  function frame(now) {
    requestAnimationFrame(frame);
    const frameSeconds = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    accumulator += frameSeconds;

    fpsFrames += 1;
    if (now - fpsAt >= 500) {
      ui.fps = Math.round((fpsFrames * 1000) / (now - fpsAt));
      fpsFrames = 0; fpsAt = now;
    }

    const pick = input.takeToolPick();
    if (pick) setTool(pick);
    const actions = input.takeActions();
    if (actions & ACT_PAUSE) applyButton('pause');
    if (actions & ACT_CLEAR) applyButton('clear');
    if (actions & ACT_TOWER) applyButton('tower');
    if (actions & ACT_PYRAMID) applyButton('pyramid');

    const pointer = input.pointer;
    if (sliderDrag) {
      world.state.gravityScale = sliderValue(pointer.x);
      ui.gravity = world.state.gravityScale;
      ui.gravityLabel = gravityLabel(ui.gravity);
    }
    if (pointer.down && pointer.x >= PANEL_W && ui.screen === SCREEN_SAND) {
      if (spawnTrail === 'circle' || spawnTrail === 'box') {
        const lastBody = world.state.bodies[world.state.bodies.length - 1];
        if (!lastBody || Math.hypot(lastBody.x - pointer.x, lastBody.y - pointer.y) > 44) {
          if (spawnTrail === 'circle') world.spawnCircle(pointer.x, pointer.y);
          else world.spawnBox(pointer.x, pointer.y);
        }
      } else if (ui.tool === 'rain') world.rain(2);
      else if (ui.tool === 'eraser') world.eraseAt(pointer.x, pointer.y, 26);
      else if (ui.tool === 'grab' && world.grabbed) world.grabMove(pointer.x, pointer.y);
    }
    if (world.grabbed) {
      const b = world.grabbed;
      ui.rope = { x1: b.x, y1: b.y, x2: pointer.x, y2: pointer.y };
    } else ui.rope = null;

    while (accumulator >= STEP) {
      world.step(STEP);
      accumulator -= STEP;
    }
    for (const flash of ui.flashes) flash.t += frameSeconds;
    ui.flashes = ui.flashes.filter((f) => f.t < 0.35);
    ui.count = world.state.bodies.length;
    ui.paused = world.state.paused;
    renderer.draw(world.state, ui);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !world.state.paused) applyButton('pause');
  });

  announce('Tumblelab. Click the pit to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
