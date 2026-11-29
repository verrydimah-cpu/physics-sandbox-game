// Ready-made constructions the Build buttons (and the screenshot scenes)
// drop into the pit: a plank tower with a ball on top, and a stepped pyramid
// of blocks. Pieces are placed touching, never overlapping, so the structures
// stand until the player knocks them down.

import { PIT } from './config.js';

const FLOOR = PIT.y + PIT.height - 14;

export function buildTower(world, cx = PIT.x + PIT.width * 0.42) {
  // A castle wall: two touching columns of chunky blocks, a long beam across
  // the top and two crenellation blocks — stands solidly, topples dramatically.
  const size = 20;
  const rows = 5;
  for (let row = 0; row < rows; row += 1) {
    const y = FLOOR - size - row * (size * 2 + 1);
    world.spawnPlank(cx - size - 1, y, size, size);
    world.spawnPlank(cx + size + 1, y, size, size);
  }
  const topY = FLOOR - size - rows * (size * 2 + 1);
  world.spawnPlank(cx, topY - 10, size * 2 + 16, 9);
  world.spawnPlank(cx - size - 1, topY - 10 - 19 - size + 9, size, size);
  world.spawnPlank(cx + size + 1, topY - 10 - 19 - size + 9, size, size);
  const ball = world.spawnCircle(cx + 130, FLOOR - 24);
  return ball;
}

export function buildPyramid(world, cx = PIT.x + PIT.width * 0.68) {
  const size = 21;
  const rows = 6;
  for (let row = 0; row < rows; row += 1) {
    const count = rows - row;
    const y = FLOOR - size - row * (size * 2 + 1);
    for (let i = 0; i < count; i += 1) {
      const x = cx + (i - (count - 1) / 2) * (size * 2 + 1);
      world.spawnPlank(x, y, size, size);
    }
  }
}
