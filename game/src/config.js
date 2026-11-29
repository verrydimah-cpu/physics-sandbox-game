// Tumblelab tuning: every constant the sandbox obeys lives here so the physics,
// the renderer and the screenshot scenes all agree on the same world.
// The stage is a fixed 1280x720 logical space; the left 224 px are the tool
// panel and the remaining rectangle is the play pit the bodies live in.

export const FIELD = { width: 1280, height: 720 };
export const PANEL_W = 224;
export const PIT = { x: PANEL_W, y: 0, width: FIELD.width - PANEL_W, height: FIELD.height };

/** Fixed simulation step: 120 substeps a second keep stacks calm and tunnels rare. */
export const STEP = 1 / 120;

/** Gravity in px/s^2 at slider value 1; the slider runs -1.5 .. 1.5 (0 = float). */
export const GRAVITY = 1500;

export const BODY = {
  max: 260,
  circleMin: 10,
  circleMax: 30,
  boxMin: 18,
  boxMax: 52,
  density: 0.0016,
  airDrag: 0.08,
  restSlop: 0.6,
  restSpeed: 14,
};

export const SOLVER = { iterations: 24, percent: 0.55, slop: 0.5 };

/** Below this speed a body counts as resting and is damped hard toward sleep. */
export const SLEEP = { speed: 30, angSpeed: 0.8, delay: 0.2, damp: 14 };

export const BOOM = { radius: 190, power: 620, lift: 260 };

export const PALETTE = {
  backdrop: '#0d1020',
  skyTop: '#232a4d',
  skyBottom: '#3a2d5c',
  floor: '#171a2e',
  floorEdge: '#8f7bff',
  panel: '#161a30',
  panelEdge: '#2c3358',
  button: '#232947',
  buttonHot: '#39406e',
  buttonOn: '#7c5cff',
  text: '#f2f0ff',
  muted: '#9aa3c7',
  accent: '#ffd166',
  danger: '#ff6b81',
};

export const BODY_COLORS = [
  '#ff6b81', '#ffd166', '#6be3a5', '#4fc3f7', '#b388ff',
  '#ff9f68', '#7ee8fa', '#f78fb3', '#a3e635', '#facc15',
];

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const TITLE = 'TUMBLELAB';
