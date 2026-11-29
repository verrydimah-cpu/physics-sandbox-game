// Pointer and keyboard input for the sandbox. The pointer is tracked in
// logical stage coordinates (the renderer publishes the view transform), drag
// velocity is sampled so a flick of the mouse becomes a throw, and one-shot
// key presses queue as action flags the main loop drains once per frame.

export const ACT_PAUSE = 1;
export const ACT_CLEAR = 2;
export const ACT_TOWER = 4;
export const ACT_PYRAMID = 8;

const TOOL_KEYS = {
  Digit1: 'circle', Digit2: 'box', Digit3: 'rain',
  Digit4: 'boom', Digit5: 'grab', Digit6: 'eraser',
};

export function createInput(canvas, toLogical) {
  const pointer = { x: 0, y: 0, down: false, downX: 0, downY: 0, downAt: 0, vx: 0, vy: 0 };
  const trail = [];
  let actions = 0;
  let toolPick = null;
  const listeners = { down: [], up: [] };

  function updatePointer(event) {
    const p = toLogical(event.clientX, event.clientY);
    pointer.x = p.x; pointer.y = p.y;
    trail.push({ x: p.x, y: p.y, t: performance.now() });
    while (trail.length > 2 && performance.now() - trail[0].t > 90) trail.shift();
    if (trail.length >= 2) {
      const first = trail[0]; const last = trail[trail.length - 1];
      const dt = Math.max(1, last.t - first.t) / 1000;
      pointer.vx = (last.x - first.x) / dt;
      pointer.vy = (last.y - first.y) / dt;
    }
  }

  canvas.addEventListener('pointerdown', (event) => {
    updatePointer(event);
    pointer.down = true;
    pointer.downX = pointer.x; pointer.downY = pointer.y;
    pointer.downAt = performance.now();
    canvas.setPointerCapture(event.pointerId);
    for (const fn of listeners.down) fn(pointer);
  });
  canvas.addEventListener('pointermove', updatePointer);
  canvas.addEventListener('pointerup', (event) => {
    updatePointer(event);
    pointer.down = false;
    for (const fn of listeners.up) fn(pointer);
  });
  canvas.addEventListener('pointercancel', () => { pointer.down = false; });

  window.addEventListener('keydown', (event) => {
    if (event.code === 'Space') { if (!event.repeat) actions |= ACT_PAUSE; }
    else if (event.code === 'KeyC') actions |= ACT_CLEAR;
    else if (event.code === 'KeyT') actions |= ACT_TOWER;
    else if (event.code === 'KeyY') actions |= ACT_PYRAMID;
    else if (TOOL_KEYS[event.code]) toolPick = TOOL_KEYS[event.code];
    else return;
    event.preventDefault();
  });
  window.addEventListener('blur', () => { pointer.down = false; });

  return {
    pointer,
    onDown(fn) { listeners.down.push(fn); },
    onUp(fn) { listeners.up.push(fn); },
    takeActions() { const a = actions; actions = 0; return a; },
    takeToolPick() { const t = toolPick; toolPick = null; return t; },
  };
}
