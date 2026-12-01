import test from "node:test";
import assert from "node:assert/strict";
import { layoutWorld } from "./worldLayout.js";
import { islandShape, keepAround, keepBox } from "./islandShape.js";

// The same setup the scene does (studioWorldScene.js setGraph): lay out the graph, keep the cliff, ponds, clips and
// rivers, and work out the island around the box they sit in.
const source = { id: "source", type: "source", x: -3.55, z: 14.11 };
const prompt = (id, count, from = "source") => {
  const nodes = [{ id, type: "generation", x: 0, z: 0 }, ...Array.from({ length: count }, (_, i) => ({ id: `${id}-c${i}`, type: "clip", x: 0, z: 0 }))];
  const edges = [{ source: from, target: id }, ...nodes.slice(1).map((clip) => ({ source: id, target: clip.id }))];
  return { nodes, edges };
};

// A river: the scene's curve from one spot to the next (a bend with flat handles, never doubling back)
function riverPoints(a, b) {
  const dx = Math.max(0.05, Math.abs(b.x - a.x) * 0.5);
  const points = [];
  for (let i = 0; i <= 60; i += 1) {
    const t = i / 60, u = 1 - t;
    const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    points.push({
      x: w[0] * a.x + w[1] * (a.x + dx) + w[2] * (b.x - dx) + w[3] * b.x,
      z: w[0] * a.z + w[1] * a.z + w[2] * b.z + w[3] * b.z,
    });
  }
  return points;
}

function build(nodes, edges) {
  const spots = layoutWorld(nodes, edges);
  const byId = new Map(nodes.map((node) => [node.id, { ...node, ...spots.get(node.id) }]));
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const grow = (x, z) => { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); };
  for (const node of byId.values()) { grow(node.x, node.z); if (node.type === "source") grow(node.x - 4.8, node.z); }
  minX -= 1.2; maxX += 1.2; minZ -= 1.2; maxZ += 1.2;
  const keep = new Set();
  const rivers = [];
  for (const node of byId.values()) {
    if (node.type === "source") keepBox(keep, node.x - 6.5, node.x + 4.8, node.z - 3.6, node.z + 3.6);
    else keepAround(keep, node.x, node.z, 3.2);
  }
  for (const edge of edges) {
    const from = byId.get(edge.source), to = byId.get(edge.target);
    const start = from.type === "source" ? { x: from.x + 3.3, z: from.z } : { x: from.x + 0.8, z: from.z };
    for (const point of riverPoints(start, { x: to.x - 1, z: to.z })) { rivers.push(point); keepAround(keep, point.x, point.z, 2.2); }
  }
  const center = { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
  const half = { x: (maxX - minX) / 2 + 1.5, z: (maxZ - minZ) / 2 + 1.5 };
  return { shape: islandShape({ center, half, keep }), nodes: [...byId.values()], rivers, box: { minX, maxX, minZ, maxZ } };
}

// The longest straight stretch of coast: rows (or columns) in a row whose outermost land tile is in the same place
function longestStraight(tiles) {
  let best = 0;
  for (const [a, b] of [["x", "z"], ["z", "x"]]) {
    const lines = new Map();
    for (const tile of tiles) {
      const line = lines.get(tile[b]) ?? { lo: Infinity, hi: -Infinity };
      line.lo = Math.min(line.lo, tile[a]); line.hi = Math.max(line.hi, tile[a]);
      lines.set(tile[b], line);
    }
    const keys = [...lines.keys()].sort((p, q) => p - q);
    for (const side of ["lo", "hi"]) {
      let run = 1;
      for (let i = 1; i < keys.length; i += 1) {
        run = lines.get(keys[i])[side] === lines.get(keys[i - 1])[side] ? run + 1 : 1;
        best = Math.max(best, run);
      }
    }
  }
  return best;
}

const cases = {
  "one prompt, 5 clips": () => { const a = prompt("g1", 5); return [[source, ...a.nodes], a.edges]; },
  "one prompt, 1 clip": () => { const a = prompt("g1", 1); return [[source, ...a.nodes], a.edges]; },
  "one prompt, 20 clips": () => { const a = prompt("g1", 20); return [[source, ...a.nodes], a.edges]; },
  "three prompts and a branch": () => {
    const a = prompt("g1", 5), b = prompt("g2", 8), c = prompt("g3", 3, "g1-c2");
    return [[source, ...a.nodes, ...b.nodes, ...c.nodes], [...a.edges, ...b.edges, ...c.edges]];
  },
};

for (const [name, make] of Object.entries(cases)) {
  test(`${name}: the cliff, every pond, clip and river sits on land`, () => {
    const [nodes, edges] = make();
    const { shape, nodes: placed, rivers } = build(nodes, edges);
    for (const node of placed) {
      for (let dx = -2; dx <= 2; dx += 1) for (let dz = -2; dz <= 2; dz += 1) {
        if (Math.hypot(dx, dz) > 2.2) continue;
        assert.ok(shape.isLand(Math.round(node.x) + dx, Math.round(node.z) + dz), `${node.id} has land around it`);
      }
    }
    for (const point of rivers) assert.ok(shape.isLand(Math.round(point.x), Math.round(point.z)), "the river is on land");
  });

  test(`${name}: an organic coast, not a rectangle`, () => {
    const [nodes, edges] = make();
    const { shape } = build(nodes, edges);
    const xs = shape.tiles.map((tile) => tile.x), zs = shape.tiles.map((tile) => tile.z);
    const area = (Math.max(...xs) - Math.min(...xs) + 1) * (Math.max(...zs) - Math.min(...zs) + 1);
    assert.ok(shape.tiles.length / area < 0.86, `fills ${(shape.tiles.length / area).toFixed(2)} of its bounding box`);
    const longest = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
    const straight = longestStraight(shape.tiles);
    assert.ok(straight <= Math.max(8, longest * 0.16), `straightest stretch of coast: ${straight} of ${longest} tiles`);
  });
}

test("The same project always gets the same island", () => {
  const [nodes, edges] = cases["three prompts and a branch"]();
  const a = build(nodes, edges).shape.tiles, b = build(nodes, edges).shape.tiles;
  assert.deepEqual(a, b);
});

test("The island is one piece with no lakes, and fits around what it holds", () => {
  const [nodes, edges] = cases["one prompt, 5 clips"]();
  const { shape, box } = build(nodes, edges);
  const land = new Set(shape.tiles.map((tile) => `${tile.x},${tile.z}`));
  const seen = new Set([[...land][0]]);
  const queue = [[...land][0]];
  while (queue.length) {
    const [x, z] = queue.pop().split(",").map(Number);
    for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = `${x + sx},${z + sz}`;
      if (land.has(next) && !seen.has(next)) { seen.add(next); queue.push(next); }
    }
  }
  assert.equal(seen.size, land.size, "one piece");
  const xs = shape.tiles.map((tile) => tile.x);
  const width = box.maxX - box.minX;
  assert.ok(Math.max(...xs) - Math.min(...xs) < width * 1.7, "not sprawling far past the box the camera frames");
});
