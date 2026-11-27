// Seeded random numbers for Gobble Dash 3D: one deterministic stream per run,
// so the world, the scenery and every screenshot are reproducible.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A small shuffled deck: draws items without repeating until the deck empties.
export function makeDeck(rng, items) {
  let deck = [];
  return function draw() {
    if (deck.length === 0) {
      deck = items.slice();
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = deck[i];
        deck[i] = deck[j];
        deck[j] = tmp;
      }
    }
    return deck.pop();
  };
}

// Clamp a number into [lo, hi].
export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// Smooth interpolation between a and b by t in [0, 1].
export function lerp(a, b, t) {
  return a + (b - a) * t;
}
