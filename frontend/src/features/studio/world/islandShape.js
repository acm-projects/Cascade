// The outline of Studio Island (studioWorldScene.js): which grid tiles are land. It's a rounded blob around the box
// the clips sit in, pushed in and out by slow seeded noise so the coast gets bays and headlands instead of long
// straight cliffs, then tidied (no one-tile spikes or pinholes, no lakes, no stray islets).
//
// Some tiles must be land whatever the noise says: the `keep` set (the waterfall cliff, every pond and clip platform
// and every river, each with a margin around it). Those are always land, and the island is always the one piece of
// land joined to them, so nothing on the island can end up in the sea.
//
// Pure (no three.js), so the same graph always gives the same island, and it can be tested on its own.

const SEED = 1234;      // the same seed the scene uses for everything else
const ROUND = 2.4;      // 2 = an oval; higher = squarer
const WOBBLE = 0.34;    // how far the noise pushes the coast in and out, as a share of the radius
const BUMPS = 2.3;      // how many noise cells span from the middle to the coast (more = more bays)
const RIPPLE = 2.4;      // plus small coves and points along the coast, this many tiles in or out...
const RIPPLE_SIZE = 4.5; // ...about this many tiles apart, so even a huge island has no long straight cliff
const MIN_RADIUS = 7;    // never thinner than this, so the cliff and a lone river sit well inside the coast

/** A random number in [0, 1) for one grid corner, the same every time. */
function hash(ix, iz, seed) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ Math.imul(seed, 0x27d4eb2d);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Smooth value noise in [-1, 1]. */
export function valueNoise(x, z, seed = SEED) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz, seed);
  const b = hash(ix + 1, iz, seed);
  const c = hash(ix, iz + 1, seed);
  const d = hash(ix + 1, iz + 1, seed);
  const top = a + (b - a) * sx;
  const bottom = c + (d - c) * sx;
  return (top + (bottom - top) * sz) * 2 - 1;
}

/** Two octaves of value noise, roughly in [-1, 1]. */
const fbm = (x, z, seed) => (valueNoise(x, z, seed) * 0.68 + valueNoise(x * 2.13 + 17.3, z * 2.13 - 9.1, seed + 1) * 0.32) / 0.8;

const key = (x, z) => `${x},${z}`;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/**
 * Work out the island.
 *   center: { x, z }, half: { x, z } - the box everything sits in (its middle and half its size)
 *   keep: Set of "x,z" tiles that must be land
 * Returns { tiles: [{ x, z, coast, kept, shelf }], isLand(x, z) }
 *   coast - how many tiles in from the sea (1 = on the shore)
 *   kept  - one of the `keep` tiles (never lowered)
 *   shelf - how this stretch of coast meets the sea: "cliff", "ledge" (one step down) or "beach" (down to the sand)
 */
export function islandShape({ center, half, keep = new Set(), seed = SEED }) {
  const reach = 2 ** (1 / ROUND);   // how much wider than the box a superellipse must be to cover its corners
  const radiusX = Math.max(MIN_RADIUS, half.x * reach + 0.6);
  const radiusZ = Math.max(MIN_RADIUS, half.z * reach + 0.6);
  // The noise is laid over the island's own shape (not the world), so a small and a big island look alike
  const blob = (x, z) => {
    const dx = (x - center.x) / radiusX;
    const dz = (z - center.z) / radiusZ;
    const size = (Math.abs(dx) ** ROUND + Math.abs(dz) ** ROUND) ** (1 / ROUND);
    const ripple = (RIPPLE * valueNoise(x / RIPPLE_SIZE + 23.1, z / RIPPLE_SIZE + 7.7, seed + 3)) / Math.min(radiusX, radiusZ);
    return size - WOBBLE * fbm(dx * BUMPS + 5.7, dz * BUMPS - 3.2, seed) - ripple <= 1;
  };

  // The grid, with a ring of sea all round it (so the coast can always be found from the outside)
  let keptMinX = Infinity, keptMaxX = -Infinity, keptMinZ = Infinity, keptMaxZ = -Infinity;
  for (const item of keep) {
    const [x, z] = item.split(",").map(Number);
    keptMinX = Math.min(keptMinX, x); keptMaxX = Math.max(keptMaxX, x);
    keptMinZ = Math.min(keptMinZ, z); keptMaxZ = Math.max(keptMaxZ, z);
  }
  const outX = radiusX * (1 + WOBBLE) + RIPPLE * (radiusX / Math.min(radiusX, radiusZ)) + 2;
  const outZ = radiusZ * (1 + WOBBLE) + RIPPLE * (radiusZ / Math.min(radiusX, radiusZ)) + 2;
  const minX = Math.floor(Math.min(center.x - outX, keptMinX - 2));
  const maxX = Math.ceil(Math.max(center.x + outX, keptMaxX + 2));
  const minZ = Math.floor(Math.min(center.z - outZ, keptMinZ - 2));
  const maxZ = Math.ceil(Math.max(center.z + outZ, keptMaxZ + 2));
  const columns = maxX - minX + 1;
  const rows = maxZ - minZ + 1;
  const index = (x, z) => (x - minX) * rows + (z - minZ);
  const inside = (x, z) => x >= minX && x <= maxX && z >= minZ && z <= maxZ;
  const isKept = (x, z) => keep.has(key(x, z));

  let land = new Uint8Array(columns * rows);
  for (let x = minX; x <= maxX; x += 1) {
    for (let z = minZ; z <= maxZ; z += 1) {
      const onEdge = x === minX || x === maxX || z === minZ || z === maxZ;
      land[index(x, z)] = !onEdge && (isKept(x, z) || blob(x, z)) ? 1 : 0;
    }
  }

  // Tidy the coast once: round off lone spikes and fill single-tile notches (corners come out rounded)
  const next = new Uint8Array(land);
  for (let x = minX + 1; x < maxX; x += 1) {
    for (let z = minZ + 1; z < maxZ; z += 1) {
      if (isKept(x, z)) continue;
      let around = 0;
      for (let ax = -1; ax <= 1; ax += 1) for (let az = -1; az <= 1; az += 1) if ((ax || az) && land[index(x + ax, z + az)]) around += 1;
      if (around >= 6) next[index(x, z)] = 1;
      else if (around <= 2) next[index(x, z)] = 0;
    }
  }
  land = next;

  // Keep only the land joined to what must be land (no stray islets)
  const start = [];
  for (const item of keep) {
    const [x, z] = item.split(",").map(Number);
    if (inside(x, z)) start.push([x, z]);
  }
  if (!start.length) start.push([Math.round(center.x), Math.round(center.z)]);
  const joined = new Uint8Array(columns * rows);
  const queue = [];
  for (const [x, z] of start) {
    const i = index(x, z);
    land[i] = 1;
    if (!joined[i]) { joined[i] = 1; queue.push([x, z]); }
  }
  for (let q = 0; q < queue.length; q += 1) {
    const [x, z] = queue[q];
    for (const [sx, sz] of SIDES) {
      const nx = x + sx, nz = z + sz;
      if (!inside(nx, nz)) continue;
      const i = index(nx, nz);
      if (land[i] && !joined[i]) { joined[i] = 1; queue.push([nx, nz]); }
    }
  }
  land = joined;

  // Fill in lakes: any water the open sea can't reach becomes land
  const sea = new Uint8Array(columns * rows);
  const water = [];
  for (let x = minX; x <= maxX; x += 1) for (const z of [minZ, maxZ]) water.push([x, z]);
  for (let z = minZ; z <= maxZ; z += 1) for (const x of [minX, maxX]) water.push([x, z]);
  for (const [x, z] of water) sea[index(x, z)] = 1;
  for (let q = 0; q < water.length; q += 1) {
    const [x, z] = water[q];
    for (const [sx, sz] of SIDES) {
      const nx = x + sx, nz = z + sz;
      if (!inside(nx, nz)) continue;
      const i = index(nx, nz);
      if (!land[i] && !sea[i]) { sea[i] = 1; water.push([nx, nz]); }
    }
  }
  for (let i = 0; i < land.length; i += 1) if (!sea[i]) land[i] = 1;

  // How far each tile is from the sea (1 = on the shore)
  const coast = new Uint8Array(columns * rows);
  const shore = [];
  for (let x = minX; x <= maxX; x += 1) {
    for (let z = minZ; z <= maxZ; z += 1) {
      if (!land[index(x, z)]) continue;
      if (SIDES.some(([sx, sz]) => !inside(x + sx, z + sz) || !land[index(x + sx, z + sz)])) {
        coast[index(x, z)] = 1;
        shore.push([x, z]);
      }
    }
  }
  for (let q = 0; q < shore.length; q += 1) {
    const [x, z] = shore[q];
    const here = coast[index(x, z)];
    if (here >= 8) continue;
    for (const [sx, sz] of SIDES) {
      const nx = x + sx, nz = z + sz;
      if (!inside(nx, nz)) continue;
      const i = index(nx, nz);
      if (land[i] && !coast[i]) { coast[i] = here + 1; shore.push([nx, nz]); }
    }
  }

  const tiles = [];
  for (let x = minX; x <= maxX; x += 1) {
    for (let z = minZ; z <= maxZ; z += 1) {
      const i = index(x, z);
      if (!land[i]) continue;
      // Stretches of coast (slow noise along it): sheer cliffs, a step down, or a sandy beach
      const zone = valueNoise(x / 7.5 + 41.2, z / 7.5 - 13.7, seed + 7);
      const shelf = zone > 0.22 ? "beach" : zone > -0.28 ? "ledge" : "cliff";
      tiles.push({ x, z, coast: coast[i] || 9, kept: isKept(x, z), shelf });
    }
  }
  return { tiles, isLand: (x, z) => inside(x, z) && land[index(x, z)] === 1 };
}

/** The tiles within `radius` of a point, added to `into` (a Set of "x,z"). */
export function keepAround(into, x, z, radius) {
  for (let tx = Math.floor(x - radius); tx <= Math.ceil(x + radius); tx += 1) {
    for (let tz = Math.floor(z - radius); tz <= Math.ceil(z + radius); tz += 1) {
      if (Math.hypot(tx - x, tz - z) <= radius) into.add(key(tx, tz));
    }
  }
  return into;
}

/** The tiles in a rectangle, added to `into`. */
export function keepBox(into, minX, maxX, minZ, maxZ) {
  for (let tx = Math.floor(minX); tx <= Math.ceil(maxX); tx += 1) {
    for (let tz = Math.floor(minZ); tz <= Math.ceil(maxZ); tz += 1) into.add(key(tx, tz));
  }
  return into;
}
