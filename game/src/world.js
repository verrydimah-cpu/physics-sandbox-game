// Tumblelab's home-grown rigid-body engine: circles and rotated boxes with
// impulse collisions, Coulomb friction, restitution, a sequential solver run
// for several iterations, and positional correction so stacks settle instead
// of sinking or jittering. No library, no allocation inside the step loops
// beyond the contact list, which is rebuilt each substep from pooled objects.

import { BODY, BOOM, GRAVITY, PIT, SLEEP, SOLVER } from './config.js';
import { BODY_COLORS } from './config.js';
import { pick } from './random.js';

export const MODE_BOUNCY = 'bouncy';
export const MODE_STICKY = 'sticky';

let nextId = 1;

function makeBody(kind, x, y, size, random) {
  const body = {
    id: nextId++, kind, x, y, vx: 0, vy: 0,
    angle: kind === 'box' ? (random() - 0.5) * 0.6 : 0, av: 0,
    r: 0, hw: 0, hh: 0, mass: 1, invMass: 1, inertia: 1, invInertia: 1,
    rest: 0.35 + random() * 0.4, friction: 0.35 + random() * 0.35,
    color: pick(random, BODY_COLORS), sleepy: 0,
  };
  if (kind === 'circle') {
    body.r = size;
    const area = Math.PI * size * size;
    body.mass = Math.max(0.2, area * BODY.density);
    body.inertia = 0.5 * body.mass * size * size;
  } else {
    body.hw = size; body.hh = size * (0.55 + random() * 0.5);
    const area = 4 * body.hw * body.hh;
    body.mass = Math.max(0.2, area * BODY.density);
    body.inertia = (body.mass * ((2 * body.hw) ** 2 + (2 * body.hh) ** 2)) / 12;
  }
  body.invMass = 1 / body.mass;
  body.invInertia = 1 / body.inertia;
  return body;
}

export function createWorld(random) {
  const bodies = [];
  const contacts = [];
  const state = {
    bodies, gravityScale: 1, mode: MODE_BOUNCY, paused: false,
    time: 0, spawned: 0, booms: 0,
  };
  // The mouse spring: a body held by a soft rope to the pointer.
  const grab = { body: null, lx: 0, ly: 0, tx: 0, ty: 0 };

  function addBody(kind, x, y, size) {
    if (bodies.length >= BODY.max) bodies.shift();
    const body = makeBody(kind, x, y, size, random);
    bodies.push(body);
    state.spawned += 1;
    return body;
  }

  function spawnCircle(x, y) {
    return addBody('circle', x, y, BODY.circleMin + random() * (BODY.circleMax - BODY.circleMin));
  }

  function spawnBox(x, y) {
    return addBody('box', x, y, BODY.boxMin + random() * (BODY.boxMax - BODY.boxMin));
  }

  /** A box with exact half extents, for building towers and pyramids. */
  function spawnPlank(x, y, hw, hh) {
    const body = addBody('box', x, y, hw);
    body.hw = hw; body.hh = hh; body.angle = 0;
    const area = 4 * hw * hh;
    body.mass = Math.max(0.2, area * BODY.density);
    body.invMass = 1 / body.mass;
    body.inertia = (body.mass * ((2 * hw) ** 2 + (2 * hh) ** 2)) / 12;
    body.invInertia = 1 / body.inertia;
    body.rest = 0.25; body.friction = 0.55;
    return body;
  }

  function rain(count) {
    for (let i = 0; i < count; i += 1) {
      const x = PIT.x + 30 + random() * (PIT.width - 60);
      const y = 24 + random() * 150;
      const body = random() < 0.5 ? spawnCircle(x, y) : spawnBox(x, y);
      body.vx = (random() - 0.5) * 90;
    }
  }

  function explode(x, y) {
    state.booms += 1;
    for (const body of bodies) {
      const dx = body.x - x; const dy = body.y - y;
      const dist = Math.max(24, Math.hypot(dx, dy));
      if (dist > BOOM.radius) continue;
      const fall = 1 - dist / BOOM.radius;
      const push = BOOM.power * fall;
      body.vx += (dx / dist) * push;
      body.vy += (dy / dist) * push - BOOM.lift * fall;
      body.av += (random() - 0.5) * 9 * fall;
      body.sleepy = 0;
    }
    return { x, y, t: 0 };
  }

  function eraseAt(x, y, radius) {
    for (let i = bodies.length - 1; i >= 0; i -= 1) {
      if (Math.hypot(bodies[i].x - x, bodies[i].y - y) < radius + 18) bodies.splice(i, 1);
    }
  }

  function clear() { bodies.length = 0; grab.body = null; }

  function findAt(x, y) {
    for (let i = bodies.length - 1; i >= 0; i -= 1) {
      const b = bodies[i];
      if (b.kind === 'circle') {
        if (Math.hypot(b.x - x, b.y - y) <= b.r + 4) return b;
      } else {
        const c = Math.cos(-b.angle); const s = Math.sin(-b.angle);
        const dx = x - b.x; const dy = y - b.y;
        if (Math.abs(dx * c - dy * s) <= b.hw + 4 && Math.abs(dx * s + dy * c) <= b.hh + 4) return b;
      }
    }
    return null;
  }

  function grabAt(x, y) {
    const body = findAt(x, y);
    grab.body = body;
    if (body) {
      const c = Math.cos(-body.angle); const s = Math.sin(-body.angle);
      const dx = x - body.x; const dy = y - body.y;
      grab.lx = dx * c - dy * s; grab.ly = dx * s + dy * c;
      grab.tx = x; grab.ty = y;
      body.sleepy = 0;
    }
    return body;
  }

  function grabMove(x, y) { grab.tx = x; grab.ty = y; }
  function grabRelease(vx, vy) {
    if (grab.body) { grab.body.vx = vx; grab.body.vy = vy; }
    grab.body = null;
  }

  // ---- collision detection -------------------------------------------------
  // A contact: normal (nx, ny) pointing from a to b, penetration, and the
  // world-space point the impulse acts at.

  function pushContact(a, b, nx, ny, pen, px, py) {
    contacts.push({ a, b, nx, ny, pen, px, py, jn: 0, jt: 0 });
  }

  function circleCircle(a, b) {
    const dx = b.x - a.x; const dy = b.y - a.y;
    const rr = a.r + b.r;
    const d2 = dx * dx + dy * dy;
    if (d2 >= rr * rr) return;
    const d = Math.sqrt(d2) || 0.001;
    pushContact(a, b, dx / d, dy / d, rr - d, a.x + (dx / d) * a.r, a.y + (dy / d) * a.r);
  }

  function circleBox(circle, box, flip) {
    const c = Math.cos(-box.angle); const s = Math.sin(-box.angle);
    const dx = circle.x - box.x; const dy = circle.y - box.y;
    const lx = dx * c - dy * s; const ly = dx * s + dy * c;
    const qx = Math.max(-box.hw, Math.min(box.hw, lx));
    const qy = Math.max(-box.hh, Math.min(box.hh, ly));
    const ddx = lx - qx; const ddy = ly - qy;
    const d2 = ddx * ddx + ddy * ddy;
    if (d2 > circle.r * circle.r) return;
    const bc = Math.cos(box.angle); const bs = Math.sin(box.angle);
    let nx; let ny; let pen; let px; let py;
    if (d2 > 1e-9) {
      const d = Math.sqrt(d2);
      nx = (ddx / d) * bc - (ddy / d) * bs; ny = (ddx / d) * bs + (ddy / d) * bc;
      pen = circle.r - d;
      px = box.x + qx * bc - qy * bs; py = box.y + qx * bs + qy * bc;
    } else {
      // Centre inside the box: leave through the nearest face.
      const ex = box.hw - Math.abs(lx); const ey = box.hh - Math.abs(ly);
      if (ex < ey) { nx = (lx > 0 ? 1 : -1) * bc; ny = (lx > 0 ? 1 : -1) * bs; pen = ex + circle.r; }
      else { nx = (ly > 0 ? -1 : 1) * bs; ny = (ly > 0 ? 1 : -1) * bc; pen = ey + circle.r; }
      px = circle.x; py = circle.y;
    }
    if (flip) pushContact(box, circle, -nx, -ny, pen, px, py);
    else pushContact(circle, box, nx, ny, pen, px, py);
  }

  function boxBox(a, b) {
    // SAT over both boxes' axes; keep the shallowest axis as the normal.
    let bestPen = Infinity; let bnx = 0; let bny = 0;
    const axes = [];
    for (const box of [a, b]) {
      const c = Math.cos(box.angle); const s = Math.sin(box.angle);
      axes.push([c, s], [-s, c]);
    }
    for (const [ax, ay] of axes) {
      let minA = Infinity; let maxA = -Infinity; let minB = Infinity; let maxB = -Infinity;
      for (const [box, isA] of [[a, true], [b, false]]) {
        const c = Math.cos(box.angle); const s = Math.sin(box.angle);
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
          const wx = box.x + sx * box.hw * c - sy * box.hh * s;
          const wy = box.y + sx * box.hw * s + sy * box.hh * c;
          const p = wx * ax + wy * ay;
          if (isA) { if (p < minA) minA = p; if (p > maxA) maxA = p; }
          else { if (p < minB) minB = p; if (p > maxB) maxB = p; }
        }
      }
      const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
      if (overlap <= 0) return;
      if (overlap < bestPen) { bestPen = overlap; bnx = ax; bny = ay; }
    }
    // Normal should point from a to b.
    if ((b.x - a.x) * bnx + (b.y - a.y) * bny < 0) { bnx = -bnx; bny = -bny; }
    // Contact manifold by face clipping (Box2D-lite): the face of one box
    // most facing the other is the reference; the other's facing segment is
    // clipped to the reference face's span, and the parts below it become
    // up to two contacts — both corners of a resting face, never just one.
    const axesOf = (box) => {
      const c = Math.cos(box.angle); const s = Math.sin(box.angle);
      return [{ x: c, y: s, e: box.hw }, { x: -s, y: c, e: box.hh }];
    };
    const axA = axesOf(a); const axB = axesOf(b);
    let ref = a; let inc = b; let refAxes = axA; let incAxes = axB;
    let rn = { x: bnx, y: bny };
    const alignA = Math.max(Math.abs(bnx * axA[0].x + bny * axA[0].y), Math.abs(bnx * axA[1].x + bny * axA[1].y));
    const alignB = Math.max(Math.abs(bnx * axB[0].x + bny * axB[0].y), Math.abs(bnx * axB[1].x + bny * axB[1].y));
    if (alignB > alignA) { ref = b; inc = a; refAxes = axB; incAxes = axA; rn = { x: -bnx, y: -bny }; }
    // Reference axis: the ref axis most aligned with rn (signed to face out).
    let ru = refAxes[0]; let rv = refAxes[1];
    if (Math.abs(rn.x * rv.x + rn.y * rv.y) > Math.abs(rn.x * ru.x + rn.y * ru.y)) { const t = ru; ru = rv; rv = t; }
    if (ru.x * rn.x + ru.y * rn.y < 0) ru = { x: -ru.x, y: -ru.y, e: ru.e };
    const rf = { x: ref.x + ru.x * ru.e, y: ref.y + ru.y * ru.e };
    // Incident axis: the inc axis most anti-aligned with rn (signed).
    let iu = incAxes[0]; let iv = incAxes[1];
    if (Math.abs(rn.x * iv.x + rn.y * iv.y) > Math.abs(rn.x * iu.x + rn.y * iu.y)) { const t = iu; iu = iv; iv = t; }
    if (iu.x * rn.x + iu.y * rn.y > 0) iu = { x: -iu.x, y: -iu.y, e: iu.e };
    const ic = { x: inc.x + iu.x * iu.e, y: inc.y + iu.y * iu.e };
    let p1 = { x: ic.x - iv.x * iv.e, y: ic.y - iv.y * iv.e };
    let p2 = { x: ic.x + iv.x * iv.e, y: ic.y + iv.y * iv.e };
    // Clip the incident segment to the reference face's tangent span.
    const d1 = (p1.x - rf.x) * rv.x + (p1.y - rf.y) * rv.y;
    const d2 = (p2.x - rf.x) * rv.x + (p2.y - rf.y) * rv.y;
    const clipSeg = (pA, dA, pB, dB, limit, keepBelow) => {
      const inside = (d) => (keepBelow ? d <= limit : d >= limit);
      if (inside(dA) && inside(dB)) return [pA, pB];
      if (!inside(dA) && !inside(dB)) return [];
      const t = (limit - dA) / (dB - dA);
      const mid = { x: pA.x + (pB.x - pA.x) * t, y: pA.y + (pB.y - pA.y) * t };
      return inside(dA) ? [pA, mid] : [mid, pB];
    };
    let seg = clipSeg(p1, d1, p2, d2, rv.e, true);
    if (seg.length === 2) {
      const e1 = (seg[0].x - rf.x) * rv.x + (seg[0].y - rf.y) * rv.y;
      const e2 = (seg[1].x - rf.x) * rv.x + (seg[1].y - rf.y) * rv.y;
      seg = clipSeg(seg[0], e1, seg[1], e2, -rv.e, false);
    }
    let pushed = 0;
    for (const p of seg) {
      const sep = (p.x - rf.x) * rn.x + (p.y - rf.y) * rn.y;
      if (sep <= 0.5) { pushContact(a, b, bnx, bny, Math.max(0.05, -sep), p.x, p.y); pushed += 1; }
    }
    if (pushed === 0) pushContact(a, b, bnx, bny, bestPen, (a.x + b.x) / 2, (a.y + b.y) / 2);
  }

  function collidePair(a, b) {
    if (a.kind === 'circle' && b.kind === 'circle') circleCircle(a, b);
    else if (a.kind === 'circle') circleBox(a, b, false);
    else if (b.kind === 'circle') circleBox(b, a, true);
    else boxBox(a, b);
  }

  function collideWalls(b) {
    // Walls are immovable partners (b = null). Like every contact, the normal
    // points from a (the body) toward b (the wall): down for the floor, up
    // for the ceiling, outward for the sides. The floor's top surface is the
    // drawn floor strip, 14 px above the stage's bottom edge.
    const floorY = PIT.y + PIT.height - 14;
    const ext = b.kind === 'circle' ? b.r
      : Math.abs(Math.cos(b.angle)) * b.hw + Math.abs(Math.sin(b.angle)) * b.hh;
    const extY = b.kind === 'circle' ? b.r
      : Math.abs(Math.sin(b.angle)) * b.hw + Math.abs(Math.cos(b.angle)) * b.hh;
    if (b.kind === 'box') {
      // One contact per sunk corner: two corners on the floor hold a box flat.
      const c = Math.cos(b.angle); const s = Math.sin(b.angle);
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        const wx = b.x + sx * b.hw * c - sy * b.hh * s;
        const wy = b.y + sx * b.hw * s + sy * b.hh * c;
        if (wy > floorY) pushContact(b, null, 0, 1, wy - floorY, wx, floorY);
        if (wy < PIT.y) pushContact(b, null, 0, -1, PIT.y - wy, wx, PIT.y);
      }
    } else {
      if (b.y + extY > floorY) pushContact(b, null, 0, 1, b.y + extY - floorY, b.x, floorY);
      if (b.y - extY < PIT.y) pushContact(b, null, 0, -1, PIT.y - (b.y - extY), b.x, PIT.y);
    }
    if (b.x - ext < PIT.x) pushContact(b, null, -1, 0, PIT.x - (b.x - ext), PIT.x, b.y);
    if (b.x + ext > PIT.x + PIT.width) pushContact(b, null, 1, 0, b.x + ext - (PIT.x + PIT.width), PIT.x + PIT.width, b.y);
  }

  // ---- solver ---------------------------------------------------------------

  function relVelocity(contact, out) {
    const { a, b } = contact;
    const rax = contact.px - a.x; const ray = contact.py - a.y;
    let vax = a.vx - a.av * ray; let vay = a.vy + a.av * rax;
    let vbx = 0; let vby = 0; let rbx = 0; let rby = 0;
    if (b) {
      rbx = contact.px - b.x; rby = contact.py - b.y;
      vbx = b.vx - b.av * rby; vby = b.vy + b.av * rbx;
    }
    out.vx = vbx - vax; out.vy = vby - vay;
    out.rax = rax; out.ray = ray; out.rbx = rbx; out.rby = rby;
  }

  const scratch = { vx: 0, vy: 0, rax: 0, ray: 0, rbx: 0, rby: 0 };

  function applyImpulse(contact, jx, jy) {
    const { a, b } = contact;
    const rax = contact.px - a.x; const ray = contact.py - a.y;
    a.vx -= jx * a.invMass; a.vy -= jy * a.invMass;
    a.av -= a.invInertia * (rax * jy - ray * jx);
    if (b) {
      const rbx = contact.px - b.x; const rby = contact.py - b.y;
      b.vx += jx * b.invMass; b.vy += jy * b.invMass;
      b.av += b.invInertia * (rbx * jy - rby * jx);
    }
  }

  function solveContact(contact) {
    const { a, b, nx, ny } = contact;
    relVelocity(contact, scratch);
    const rnA = scratch.rax * ny - scratch.ray * nx;
    const rnB = b ? scratch.rbx * ny - scratch.rby * nx : 0;
    let kn = a.invMass + a.invInertia * rnA * rnA;
    if (b) kn += b.invMass + b.invInertia * rnB * rnB;
    const vn = scratch.vx * nx + scratch.vy * ny;
    // The bounce target is fixed once per step from the approaching speed;
    // recomputing it each iteration would undo the impulse just applied.
    if (contact.targetVn === undefined) {
      const restScale = state.mode === MODE_STICKY ? 0 : 1;
      const rest = vn < -BODY.restSpeed ? Math.max(a.rest, b ? b.rest : 0.55) * restScale : 0;
      contact.targetVn = -rest * vn;
    }
    // vn already reflects the impulses applied so far this step: aim straight
    // at the target and accumulate, clamping the total at zero.
    const lambda = (contact.targetVn - vn) / kn;
    const oldJn = contact.jn;
    contact.jn = Math.max(0, oldJn + lambda);
    const j = contact.jn - oldJn;
    applyImpulse(contact, nx * j, ny * j);

    // Friction, clamped by the normal impulse just applied.
    relVelocity(contact, scratch);
    const tx = -ny; const ty = nx;
    const rtA = scratch.rax * ty - scratch.ray * tx;
    const rtB = b ? scratch.rbx * ty - scratch.rby * tx : 0;
    let kt = a.invMass + a.invInertia * rtA * rtA;
    if (b) kt += b.invMass + b.invInertia * rtB * rtB;
    const mu = Math.sqrt(a.friction * (b ? b.friction : 0.7)) * (state.mode === MODE_STICKY ? 1.7 : 1);
    const vt = scratch.vx * tx + scratch.vy * ty;
    const lambdaT = -vt / kt;
    const maxF = mu * contact.jn;
    const oldJt = contact.jt;
    contact.jt = Math.max(-maxF, Math.min(maxF, oldJt + lambdaT));
    const jt = contact.jt - oldJt;
    applyImpulse(contact, tx * jt, ty * jt);
  }

  function correctPositions(contact) {
    const { a, b, nx, ny, pen } = contact;
    const invSum = a.invMass + (b ? b.invMass : 0);
    if (invSum === 0 || pen <= SOLVER.slop) return;
    const mag = ((pen - SOLVER.slop) * SOLVER.percent) / invSum;
    a.x -= nx * mag * a.invMass; a.y -= ny * mag * a.invMass;
    if (b) { b.x += nx * mag * b.invMass; b.y += ny * mag * b.invMass; }
  }

  // ---- step -----------------------------------------------------------------

  function step(dt) {
    if (state.paused) return;
    state.time += dt;
    const g = GRAVITY * state.gravityScale;
    for (const b of bodies) {
      b.vy += g * dt;
      const drag = Math.max(0, 1 - BODY.airDrag * dt);
      b.vx *= drag; b.vy *= drag; b.av *= Math.max(0, 1 - 0.4 * dt);
      // Nearly-still bodies are damped hard toward sleep, so a stack's
      // leftover jitter dies out instead of walking the structure apart.
      const speed2 = b.vx * b.vx + b.vy * b.vy;
      if (speed2 < SLEEP.speed * SLEEP.speed && Math.abs(b.av) < SLEEP.angSpeed) {
        b.sleepy += dt;
        if (b.sleepy > SLEEP.delay) { const d = Math.max(0, 1 - SLEEP.damp * dt); b.vx *= d; b.vy *= d; b.av *= d; }
      } else b.sleepy = 0;
    }
    // Mouse spring: pull the grabbed body's hold-point toward the pointer.
    if (grab.body) {
      const b = grab.body;
      const c = Math.cos(b.angle); const s = Math.sin(b.angle);
      const hx = b.x + grab.lx * c - grab.ly * s;
      const hy = b.y + grab.lx * s + grab.ly * c;
      const k = 90; const damp = 12;
      const hvx = b.vx - b.av * (hy - b.y); const hvy = b.vy + b.av * (hx - b.x);
      const fx = (grab.tx - hx) * k * b.mass - hvx * damp * b.mass * 0.12;
      const fy = (grab.ty - hy) * k * b.mass - hvy * damp * b.mass * 0.12;
      b.vx += (fx / b.mass) * dt; b.vy += (fy / b.mass) * dt;
      b.av += b.invInertia * ((hx - b.x) * fy - (hy - b.y) * fx) * dt;
      b.sleepy = 0;
    }
    for (const b of bodies) {
      b.x += b.vx * dt; b.y += b.vy * dt; b.angle += b.av * dt;
    }
    contacts.length = 0;
    for (const b of bodies) collideWalls(b);
    for (let i = 0; i < bodies.length; i += 1) {
      for (let j = i + 1; j < bodies.length; j += 1) collidePair(bodies[i], bodies[j]);
    }
    for (let it = 0; it < SOLVER.iterations; it += 1) {
      for (const contact of contacts) solveContact(contact);
    }
    for (const contact of contacts) correctPositions(contact);
  }

  return {
    state, spawnCircle, spawnBox, spawnPlank, rain, explode, eraseAt, clear,
    findAt, grabAt, grabMove, grabRelease, step,
    get grabbed() { return grab.body; },
  };
}
