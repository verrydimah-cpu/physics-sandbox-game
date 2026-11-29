// mulberry32: a tiny deterministic generator. Seeded runs (screenshots,
// shared links) rebuild the exact same toy box every time.

export function createRandom(seed) {
  let state = (seed | 0) || 1;
  return function next() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pick one entry of a non-empty array with the given generator. */
export function pick(random, list) {
  return list[Math.floor(random() * list.length) % list.length];
}
