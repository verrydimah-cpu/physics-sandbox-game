// Drawing only: gradient sky, the pit, soft shadows, glossy bodies, the tool
// panel with its buttons and gravity slider, and the HUD. The same layout
// table drives both painting and click hit-testing, so what you see is
// exactly what you can press.

import { FIELD, FONT, PALETTE, PANEL_W, PIT, TITLE } from './config.js';

export const SCREEN_SAND = 'sand';
export const SCREEN_TITLE = 'title';

// ---- panel layout (logical coordinates) ------------------------------------
const PAD = 16;
const INNER = PANEL_W - PAD * 2;

function button(id, label, x, y, w, h) { return { id, label, x, y, w, h }; }

export const TOOL_BUTTONS = [
  button('circle', '● Circle', PAD, 86, 92, 42),
  button('box', '■ Box', PAD + 100, 86, 92, 42),
  button('rain', '☂ Rain', PAD, 134, 92, 42),
  button('boom', '✸ Boom', PAD + 100, 134, 92, 42),
  button('grab', '✥ Grab', PAD, 182, 92, 42),
  button('eraser', '⌫ Erase', PAD + 100, 182, 92, 42),
];
export const ACTION_BUTTONS = [
  button('tower', 'Build a tower', PAD, 262, INNER, 40),
  button('pyramid', 'Build a pyramid', PAD, 308, INNER, 40),
  button('pause', 'Pause', PAD, 384, INNER, 40),
  button('clear', 'Clear the pit', PAD, 430, INNER, 40),
  button('mode', 'Surface: bouncy', PAD, 548, INNER, 40),
];
export const SLIDER = { x0: PAD + 8, x1: PANEL_W - PAD - 8, y: 516, min: -1.5, max: 1.5 };
export const ALL_BUTTONS = [...TOOL_BUTTONS, ...ACTION_BUTTONS];

export function buttonAt(x, y) {
  for (const b of ALL_BUTTONS) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
  }
  return null;
}
export function onSlider(x, y) {
  return x >= SLIDER.x0 - 8 && x <= SLIDER.x1 + 8 && Math.abs(y - SLIDER.y) <= 14;
}
export function sliderValue(x) {
  const t = Math.max(0, Math.min(1, (x - SLIDER.x0) / (SLIDER.x1 - SLIDER.x0)));
  return SLIDER.min + t * (SLIDER.max - SLIDER.min);
}

// ---- renderer ---------------------------------------------------------------

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  let skyGrad = null;

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
    view.scale = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height);
    view.x = (canvas.width - FIELD.width * view.scale) / 2;
    view.y = (canvas.height - FIELD.height * view.scale) / 2;
    skyGrad = null;
  }
  window.addEventListener('resize', resize);
  resize();

  function toLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    return {
      x: ((clientX - rect.left) * ratio - view.x) / view.scale,
      y: ((clientY - rect.top) * ratio - view.y) / view.scale,
    };
  }

  function text(value, x, y, size, color, align = 'left', weight = 400) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(value, x, y);
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  function drawBody(b) {
    // Soft shadow on the floor, tighter and darker the closer the body sits.
    const floorY = PIT.y + PIT.height - 14;
    const hFrac = Math.max(0, 1 - (floorY - b.y) / 700);
    ctx.fillStyle = `rgba(5,6,16,${0.10 + 0.22 * hFrac})`;
    ctx.beginPath();
    const sw = (b.kind === 'circle' ? b.r : b.hw) * (0.7 + 0.5 * hFrac);
    ctx.ellipse(b.x, floorY - 4, sw, 6 + 4 * hFrac, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle);
    if (b.kind === 'circle') {
      ctx.fillStyle = b.color;
      ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.arc(-b.r * 0.35, -b.r * 0.38, b.r * 0.34, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(10,10,30,0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, b.r - 1, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(b.r - 3, 0); ctx.stroke();
    } else {
      ctx.fillStyle = b.color;
      roundRect(-b.hw, -b.hh, b.hw * 2, b.hh * 2, 5); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      roundRect(-b.hw, -b.hh, b.hw * 2, b.hh * 0.8, 5); ctx.fill();
      ctx.strokeStyle = 'rgba(10,10,30,0.35)';
      ctx.lineWidth = 2;
      roundRect(-b.hw + 1, -b.hh + 1, b.hw * 2 - 2, b.hh * 2 - 2, 4); ctx.stroke();
    }
    ctx.restore();
  }

  function drawPanel(ui) {
    ctx.fillStyle = PALETTE.panel;
    ctx.fillRect(0, 0, PANEL_W, FIELD.height);
    ctx.fillStyle = PALETTE.panelEdge;
    ctx.fillRect(PANEL_W - 2, 0, 2, FIELD.height);

    text(TITLE, PAD, 42, 27, PALETTE.text, 'left', 800);
    text('physics sandbox', PAD, 64, 13, PALETTE.muted);
    text('TOOLS — keys 1-6', PAD, 80 + 0, 11, PALETTE.muted);
    // (tool buttons start at y=86; the label sits just above them)

    for (const b of TOOL_BUTTONS) {
      const active = ui.tool === b.id;
      ctx.fillStyle = active ? PALETTE.buttonOn : PALETTE.button;
      roundRect(b.x, b.y, b.w, b.h, 9); ctx.fill();
      if (active) { ctx.strokeStyle = PALETTE.accent; ctx.lineWidth = 2; roundRect(b.x, b.y, b.w, b.h, 9); ctx.stroke(); }
      text(b.label, b.x + b.w / 2, b.y + 27, 15, PALETTE.text, 'center', 600);
    }
    text('BUILD', PAD, 252, 11, PALETTE.muted);
    text('WORLD', PAD, 374, 11, PALETTE.muted);
    for (const b of ACTION_BUTTONS) {
      if (b.id === 'mode') continue;
      const hot = (b.id === 'pause' && ui.paused);
      ctx.fillStyle = hot ? PALETTE.buttonOn : PALETTE.button;
      roundRect(b.x, b.y, b.w, b.h, 9); ctx.fill();
      text(b.id === 'pause' && ui.paused ? 'Resume' : b.label, b.x + b.w / 2, b.y + 26, 15, PALETTE.text, 'center', 600);
    }
    // Gravity slider.
    text(`GRAVITY  ${ui.gravityLabel}`, PAD, 500, 12, PALETTE.muted);
    ctx.strokeStyle = PALETTE.panelEdge; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(SLIDER.x0, SLIDER.y); ctx.lineTo(SLIDER.x1, SLIDER.y); ctx.stroke();
    const t = (ui.gravity - SLIDER.min) / (SLIDER.max - SLIDER.min);
    const kx = SLIDER.x0 + t * (SLIDER.x1 - SLIDER.x0);
    ctx.fillStyle = PALETTE.accent;
    ctx.beginPath(); ctx.arc(kx, SLIDER.y, 9, 0, Math.PI * 2); ctx.fill();
    text('flip', SLIDER.x0 - 4, SLIDER.y + 26, 11, PALETTE.muted);
    text('zero', (SLIDER.x0 + SLIDER.x1) / 2, SLIDER.y + 26, 11, PALETTE.muted, 'center');
    text('heavy', SLIDER.x1 + 4, SLIDER.y + 26, 11, PALETTE.muted, 'right');

    const modeBtn = ACTION_BUTTONS.find((b) => b.id === 'mode');
    ctx.fillStyle = PALETTE.button;
    roundRect(modeBtn.x, modeBtn.y, modeBtn.w, modeBtn.h, 9); ctx.fill();
    text(`Surface: ${ui.mode}`, modeBtn.x + modeBtn.w / 2, modeBtn.y + 26, 15, PALETTE.text, 'center', 600);

    text(`Bodies  ${ui.count}`, PAD, 636, 15, PALETTE.text, 'left', 600);
    text(`FPS  ${ui.fps}`, PAD, 660, 15, PALETTE.text, 'left', 600);
    text('Drag in the pit to use a tool.', PAD, 692, 12, PALETTE.muted);
    text('Flick a grabbed body to throw it.', PAD, 708, 12, PALETTE.muted);
  }

  function draw(state, ui) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);

    if (!skyGrad) {
      skyGrad = ctx.createLinearGradient(0, 0, 0, FIELD.height);
      skyGrad.addColorStop(0, PALETTE.skyTop);
      skyGrad.addColorStop(1, PALETTE.skyBottom);
    }
    // Pit backdrop.
    ctx.fillStyle = skyGrad;
    ctx.fillRect(PIT.x, PIT.y, PIT.width, PIT.height);
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let gx = PIT.x + 64; gx < PIT.x + PIT.width; gx += 64) {
      ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, FIELD.height); ctx.stroke();
    }
    for (let gy = 64; gy < FIELD.height; gy += 64) {
      ctx.beginPath(); ctx.moveTo(PIT.x, gy); ctx.lineTo(PIT.x + PIT.width, gy); ctx.stroke();
    }
    ctx.fillStyle = PALETTE.floor;
    ctx.fillRect(PIT.x, PIT.y + PIT.height - 14, PIT.width, 14);
    ctx.fillStyle = PALETTE.floorEdge;
    ctx.fillRect(PIT.x, PIT.y + PIT.height - 14, PIT.width, 3);

    for (const b of state.bodies) drawBody(b);

    // Explosion flashes: expanding rings that fade in a third of a second.
    for (const f of ui.flashes) {
      const p = f.t / 0.35;
      if (p >= 1) continue;
      ctx.strokeStyle = `rgba(255,209,102,${0.85 * (1 - p)})`;
      ctx.lineWidth = 5 * (1 - p) + 1;
      ctx.beginPath(); ctx.arc(f.x, f.y, 20 + p * 170, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = `rgba(255,140,80,${0.30 * (1 - p)})`;
      ctx.beginPath(); ctx.arc(f.x, f.y, 14 + p * 90, 0, Math.PI * 2); ctx.fill();
    }

    // The grab rope.
    if (ui.rope) {
      ctx.strokeStyle = 'rgba(255,209,102,0.9)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 5]);
      ctx.beginPath(); ctx.moveTo(ui.rope.x1, ui.rope.y1); ctx.lineTo(ui.rope.x2, ui.rope.y2); ctx.stroke();
      ctx.setLineDash([]);
    }

    drawPanel(ui);

    if (ui.screen === SCREEN_TITLE) {
      ctx.fillStyle = 'rgba(10,12,28,0.45)';
      ctx.fillRect(PIT.x, 0, PIT.width, FIELD.height);
      text(TITLE, PIT.x + PIT.width / 2, 268, 84, PALETTE.text, 'center', 800);
      text('Stack it. Drop it. Blow it up.', PIT.x + PIT.width / 2, 316, 26, PALETTE.accent, 'center', 600);
      text('Pick a tool on the left, then click or drag in the pit.', PIT.x + PIT.width / 2, 372, 19, PALETTE.text, 'center');
      text('Circles and boxes bounce, stack and tumble under real physics —', PIT.x + PIT.width / 2, 402, 19, PALETTE.text, 'center');
      text('flip gravity, rain a hundred toys, and set off the boom.', PIT.x + PIT.width / 2, 430, 19, PALETTE.text, 'center');
      text('Click anywhere in the pit to start playing', PIT.x + PIT.width / 2, 486, 20, PALETTE.accent, 'center', 700);
    }
    if (ui.paused && ui.screen !== SCREEN_TITLE) {
      ctx.fillStyle = 'rgba(10,12,28,0.35)';
      ctx.fillRect(PIT.x, 0, PIT.width, FIELD.height);
      text('PAUSED', PIT.x + PIT.width / 2, 360, 52, PALETTE.text, 'center', 800);
    }
  }

  return { draw, toLogical, view };
}
