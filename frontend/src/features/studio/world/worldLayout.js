// Where things go on Studio Island (StudioWorld.jsx): each prompt's clips fan out around its lily pad pond in rings,
// like the spokes of a wheel, instead of one long column. That keeps the island roughly square however many clips a
// prompt finds, so the camera doesn't have to zoom far out and the cards above the clips don't pile up.
//
//   1-4 clips    - one fan in front of the pond (1 clip sits straight ahead)
//   5 and up     - rings, each further out and holding more; outer rings hold more because they're longer
// Every clip is at least GAP away from every other one: the island just grows (it can get very big), and the
// camera (studioWorldScene.js) starts zoomed in on the newest prompt instead of shrinking everything to fit.
//
// A prompt's "wheel" is its pond plus its rings. Wheels made from the uploaded video sit in the first column; a wheel
// made from clips (a branch: "find more like this one", or combining clips) sits in the next column to the right,
// level with the clips it came from. Wheels in the same column are stacked so they never overlap.
// A branch made straight from one clip has no pond of its own, so its clips fan around an empty spot instead.
//
// Positions are in the island's units: x runs along the flow (left to right), z across it.

const FIRST_X = 8.17;            // where the first column of ponds sits (the same as before)
const ONE_CLIP = [9, 0];         // a prompt that found one clip: straight ahead of the pond
const GAP = 15;                  // any two clips are at least this far apart, so their cards never pile up
const FIRST_RING = 20;           // how far out the first ring of a big fan is
const RING_GAP = 16;             // how much further out each ring after it is
const STRETCH = 1.2;             // rings are a little wider along the flow, so the spokes have room
const SPREAD = 160;              // a ring fans out over at most this many degrees
const CARD_ROOM = 5;             // room around the outer clips for their cards
const COLUMN_GAP = 8;            // between one column's wheels and the next column's ponds
const WHEEL_GAP = 6;             // between two wheels in the same column

/** Degrees between neighbours on a ring of this radius, so they are GAP apart. */
const stepAt = (radius) => (2 * Math.asin(Math.min(1, GAP / (2 * radius))) * 180) / Math.PI;

/** Where n clips sit around their pond, as [along, across] offsets from it, in order (top of the fan first). */
export function ringOffsets(count) {
  if (count <= 0) return [];
  if (count === 1) return [ONE_CLIP];
  const fan = (here, radius, step) => Array.from({ length: here }, (_, i) => {
    const angle = ((i - (here - 1) / 2) * step * Math.PI) / 180;
    return [2 + Math.cos(angle) * radius * STRETCH, Math.sin(angle) * radius];
  });
  if (count <= 4) {
    // One small fan: up to 60 degrees apart, moved out just enough that neighbours are GAP apart
    const step = Math.min(60, SPREAD / (count - 1));
    return fan(count, Math.max(GAP, GAP / (2 * Math.sin((step * Math.PI) / 360))), step);
  }
  // Rings: each one holds as many clips as fit GAP apart inside SPREAD degrees, so outer rings hold more
  const spots = [];
  let left = count;
  for (let ring = 0; left > 0; ring += 1) {
    const radius = FIRST_RING + RING_GAP * ring;
    const step = stepAt(radius);
    const here = Math.min(left, Math.floor(SPREAD / step) + 1);
    spots.push(...fan(here, radius, step));
    left -= here;
  }
  return spots;
}

/** How much room a wheel of n clips takes: how far it reaches along the flow, and half its size across it. */
function wheelSize(count) {
  const spots = ringOffsets(count);
  if (!spots.length) return { along: 3, half: 3 };
  return {
    along: Math.max(...spots.map(([x]) => x)) + CARD_ROOM,
    half: Math.max(...spots.map(([, z]) => Math.abs(z))) + CARD_ROOM,
  };
}

/**
 * Lay out the island.
 *   nodes - [{ id, type: "source" | "generation" | "clip", x, z }] (x, z: the source's spot is kept; the rest are replaced)
 *   edges - [{ source, target }]
 * Returns Map id -> { x, z, cutX? } for every node. cutX: where the land steps down before a branch made straight from
 * a clip (so its rivers drop in one waterfall line, not one per clip).
 */
export function layoutWorld(nodes, edges) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const parents = new Map();
  for (const edge of edges) {
    if (!parents.has(edge.target)) parents.set(edge.target, []);
    parents.get(edge.target).push(edge.source);
  }
  const children = (id) => edges.filter((edge) => edge.source === id && byId.get(edge.target)?.type === "clip").map((edge) => edge.target);

  // The wheels, in the order the prompts were made: a pond (generation node) and its clips, or clips made
  // straight from other clips (no pond: an empty spot in the middle)
  const wheels = [];
  const wheelOf = new Map();   // clip id -> its wheel
  for (const node of nodes) {
    if (node.type === "generation") {
      wheels.push({ hub: node.id, from: parents.get(node.id) ?? [], clips: children(node.id) });
    } else if (node.type === "clip") {
      const from = parents.get(node.id) ?? [];
      if (from.some((id) => byId.get(id)?.type === "generation")) continue;
      const key = [...from].sort().join("|");
      let wheel = wheels.find((item) => !item.hub && item.key === key);
      if (!wheel) wheels.push(wheel = { hub: null, key, from, clips: [] });
      wheel.clips.push(node.id);
    }
  }
  for (const wheel of wheels) for (const clip of wheel.clips) wheelOf.set(clip, wheel);

  // Which column each wheel goes in: one to the right of the furthest wheel it was made from
  const columnOf = (wheel, seen = new Set()) => {
    if (wheel.column != null) return wheel.column;
    if (seen.has(wheel)) return 0;
    seen.add(wheel);
    const before = wheel.from.map((id) => wheelOf.get(id)).filter(Boolean);
    wheel.column = before.length ? 1 + Math.max(...before.map((item) => columnOf(item, seen))) : 0;
    return wheel.column;
  };
  wheels.forEach((wheel) => columnOf(wheel));

  // Each column starts just past the furthest-reaching wheel of the column before it
  const columns = Math.max(0, ...wheels.map((wheel) => wheel.column + 1));
  const columnX = [];
  for (let c = 0; c < columns; c += 1) {
    const before = wheels.filter((wheel) => wheel.column === c - 1);
    columnX[c] = c === 0 ? FIRST_X : columnX[c - 1] + Math.max(...before.map((wheel) => wheelSize(wheel.clips.length).along)) + COLUMN_GAP;
  }

  // Place the wheels column by column, each level with what it came from, pushed down past the one above it
  const placed = new Map(nodes.filter((node) => node.type === "source").map((node) => [node.id, { x: node.x, z: node.z }]));
  const bottom = [];   // per column: where the last wheel ends
  for (let c = 0; c < columns; c += 1) {
    for (const wheel of wheels.filter((item) => item.column === c)) {
      const { half } = wheelSize(wheel.clips.length);
      const level = wheel.from.map((id) => placed.get(id)?.z).filter(Number.isFinite);
      const want = level.length ? level.reduce((sum, z) => sum + z, 0) / level.length : 0;
      const z = bottom[c] == null ? want : Math.max(want, bottom[c] + WHEEL_GAP + half);
      bottom[c] = z + half;
      const x = columnX[c];
      if (wheel.hub) placed.set(wheel.hub, { x, z });
      ringOffsets(wheel.clips.length).forEach(([along, across], i) => {
        placed.set(wheel.clips[i], { x: +(x + along).toFixed(2), z: +(z + across).toFixed(2), ...(wheel.hub ? {} : { cutX: x - 1.4 }) });
      });
    }
  }
  // Anything left over (a pond whose prompt found nothing yet is already placed; this is just a safety net)
  for (const node of nodes) if (!placed.has(node.id)) placed.set(node.id, { x: node.x, z: node.z });
  return placed;
}
