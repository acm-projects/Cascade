import test from "node:test";
import assert from "node:assert/strict";
import { layoutWorld, ringOffsets } from "./worldLayout.js";

const source = { id: "source", type: "source", x: -3.55, z: 14.11 };
const prompt = (id, count, from = "source") => {
  const nodes = [{ id, type: "generation", x: 0, z: 0 }, ...Array.from({ length: count }, (_, i) => ({ id: `${id}-c${i}`, type: "clip", x: 0, z: 0 }))];
  const edges = [...[from].flat().map((parent) => ({ source: parent, target: id })), ...nodes.slice(1).map((clip) => ({ source: id, target: clip.id }))];
  return { nodes, edges };
};
const spread = (spots) => Math.min(...spots.flatMap((a, i) => spots.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.z - b.z))));

test("One clip sits straight ahead of its pond; a few spread a little; never on top of each other", () => {
  assert.deepEqual(ringOffsets(1), [[6.75, 0]]);
  for (const count of [2, 3, 5, 11, 20]) {
    const spots = ringOffsets(count).map(([x, z]) => ({ x, z }));
    assert.equal(spots.length, count);
    assert.ok(spread(spots) > 4, `${count} clips are at least 4 apart`);
    assert.ok(spots.every(({ x }) => x > 2), "every clip is downstream of its pond");
  }
});

test("Small fans (2-5 clips) keep their clips well apart, so the cards don't overlap", () => {
  for (const count of [2, 3, 4, 5]) {
    const spots = ringOffsets(count).map(([x, z]) => ({ x, z }));
    assert.ok(spread(spots) >= 8.9, `${count} clips are at least 9 apart`);
  }
});

test("Lots of clips stay compact: 11 clips reach about as far across as along", () => {
  const spots = ringOffsets(11);
  const along = Math.max(...spots.map(([x]) => x));
  const across = Math.max(...spots.map(([, z]) => z)) - Math.min(...spots.map(([, z]) => z));
  assert.ok(across < along * 1.6, "not a long column");
  assert.ok(across < 11 * 10.2 * 0.5, "far shorter than the old column of 11");
});

test("The first prompt's pond is level with the uploaded video; a second prompt stacks below without overlapping", () => {
  const a = prompt("g1", 11), b = prompt("g2", 3);
  const spots = layoutWorld([source, ...a.nodes, ...b.nodes], [...a.edges, ...b.edges]);
  assert.equal(spots.get("g1").z, source.z);
  const lowest = Math.max(...a.nodes.map((node) => spots.get(node.id).z));
  const highest = Math.min(...b.nodes.map((node) => spots.get(node.id).z));
  assert.ok(highest > lowest, "the second wheel starts below the first");
});

test("A branch from a clip goes in the next column, level with that clip, with one step line for the fan", () => {
  const a = prompt("g1", 5);
  const branch = [{ id: "b0", type: "clip", x: 0, z: 0 }, { id: "b1", type: "clip", x: 0, z: 0 }];
  const edges = [...a.edges, { source: "g1-c4", target: "b0" }, { source: "g1-c4", target: "b1" }];
  const spots = layoutWorld([source, ...a.nodes, ...branch], edges);
  const furthest = Math.max(...a.nodes.map((node) => spots.get(node.id).x));
  assert.ok(spots.get("b0").x > furthest && spots.get("b1").x > furthest, "past the first wheel");
  assert.equal(spots.get("b0").cutX, spots.get("b1").cutX);
  const middle = (spots.get("b0").z + spots.get("b1").z) / 2;
  assert.ok(Math.abs(middle - spots.get("g1-c4").z) < 0.01, "level with the clip it came from");
});
