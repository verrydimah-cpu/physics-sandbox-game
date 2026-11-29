// Screenshot scenes behind ?shot=title|play|action|full. Each builds a real
// scene with the game's own tools and steps the real physics forward, so the
// frame is honest gameplay and the same seed always gives the same picture.

import { PIT, STEP } from './config.js';
import { buildPyramid, buildTower } from './builds.js';
import { SCREEN_SAND, SCREEN_TITLE } from './render.js';

function settle(world, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) world.step(STEP);
}

export function stageShot(name, world) {
  world.clear();
  world.state.gravityScale = 1;

  if (name === 'play') {
    buildTower(world);
    buildPyramid(world);
    for (let i = 0; i < 7; i += 1) {
      world.spawnCircle(PIT.x + 60 + i * 44, 110 + (i % 3) * 46);
    }
    settle(world, 2.4);
    return { screen: SCREEN_SAND, flashes: [] };
  }

  if (name === 'action') {
    buildPyramid(world, PIT.x + PIT.width * 0.36);
    settle(world, 1.6);
    world.rain(46);
    settle(world, 0.55);
    const flash = world.explode(PIT.x + PIT.width * 0.40, PIT.height - 190);
    settle(world, 0.16);
    flash.t = 0.10;
    return { screen: SCREEN_SAND, flashes: [flash] };
  }

  if (name === 'full') {
    buildTower(world, PIT.x + PIT.width * 0.24);
    world.rain(130);
    settle(world, 3.2);
    return { screen: SCREEN_SAND, flashes: [] };
  }

  // title (and any unknown name): a tidy toy box under the big title.
  buildPyramid(world, PIT.x + PIT.width * 0.30);
  buildTower(world, PIT.x + PIT.width * 0.72);
  settle(world, 2.2);
  return { screen: SCREEN_TITLE, flashes: [] };
}
