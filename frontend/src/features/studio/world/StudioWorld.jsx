import { useEffect, useMemo, useRef, useState } from "react";
import { createStudioWorld } from "./studioWorldScene";
import { ClipCard } from "../nodes/ClipNode";
import { SourceCard } from "../nodes/SourceNode";
import { sameRef } from "../graph";
import { layoutWorld } from "./worldLayout";
import StudioCanvas from "../StudioCanvas";
import Icon from "../../../components/ui/Icon";
import "../nodes/nodes.css";
import "./StudioWorld.css";

// AI Studio's isometric world (studioWorldScene.js draws it): the same graph as the flat canvas
// (graph.js buildGraph), but as a little jungle island. The cards are the canvas's own cards, floating
// above their spot in the world and following it as you pan and zoom.
// If the device can't draw 3D, the flat React Flow canvas (StudioCanvas) is shown instead.
//   nodes, edges - from buildGraph   onDropFile(files) - files were dropped on the world
//   insets() - optional: how much of each edge the page's panels cover, so the island is framed beside them
//   (nodeTypes, edgeTypes, onNodeDragStop are passed through to the flat canvas fallback)

// The graph's boxes are laid out in screen pixels. In the world, left-to-right (the flow) is squeezed a bit
// and top-to-bottom (clips of the same prompt) is stretched, so stacked cards sit side by side on screen.
// These are the middle of each kind of box, from its top-left corner.
const CENTER = { source: [110, 95], generation: [65, 50], clip: [95, 130] };
const ACROSS = 1.5 / 100;    // world units per graph pixel, along the flow (each prompt well apart from the next)
const DOWN = 3.4 / 100;      // world units per graph pixel, down a stack of clips (enough that cards never overlap)
const CLIFF_ROOM = 5.2;      // the waterfall cliff is big: it sits this much further back
// Card size vs. zoom: below FAR_IN the full cards turn into small labels; zooming back past FAR_OUT
// brings the full cards back
const FAR_IN = 0.55;
const FAR_OUT = 0.62;
// Zoomed out further still (pixels per world unit), the small cards would start to overlap, so clips become
// mini square cards (number, video, title, Pick clip) that shrink with the zoom: clips are 15 apart on the
// island (worldLayout.js), and a mini card at full size needs about MINI_ROOM pixels of that, so they never overlap
const TINY_IN = 20;
const TINY_OUT = 22;
const MINI_ROOM = 150 / (15 * 0.6);   // card height / (clip gap x how much the tilted view squashes it)

function toWorld(nodes, edges) {
  const flat = nodes.map((node) => {
    const [cx, cy] = CENTER[node.type] ?? [0, 0];
    const data = node.data;
    return {
      id: node.id,
      type: node.type,
      x: +((node.position.x + cx) * ACROSS - (node.type === "source" ? CLIFF_ROOM : 0)).toFixed(2),
      z: +((node.position.y + cy) * DOWN).toFixed(2),
      picked: node.type === "clip" && data.editorClips.some((item) => sameRef(item, data.ref)),
      busy: node.type === "generation" && ["queued", "processing"].includes(data.group.state),
    };
  });
  // Each prompt's clips fan out around its pond in rings (worldLayout.js), so lots of clips stay tidy
  const spots = layoutWorld(flat, edges);
  return {
    nodes: flat.map((node) => ({ ...node, ...spots.get(node.id) })),
    edges: edges.map((edge) => ({ id: edge.id, source: edge.source, target: edge.target, busy: Boolean(edge.animated) })),
  };
}

function StudioWorld({ nodes, edges, onDropFile, insets, ...flatProps }) {
  const holderRef = useRef(null);
  const sceneRef = useRef(null);
  const cardRefs = useRef(new Map());
  const farRef = useRef(false);       // zoomed far out: the cards are showing as small labels
  const tinyRef = useRef(false);      // zoomed out further: clips are mini cards that shrink with the zoom
  const insetsRef = useRef(insets);   // the latest insets(), read whenever the camera frames the island
  useEffect(() => { insetsRef.current = insets; });
  const [failed, setFailed] = useState(false);

  // Start the 3D world once
  useEffect(() => {
    const holder = holderRef.current;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const canvas = document.createElement("canvas");
    canvas.className = "studio-world-canvas";
    holder.prepend(canvas);
    try {
      sceneRef.current = createStudioWorld(canvas, {
        still,
        insets: () => insetsRef.current?.() ?? null,
        // Every frame: move each card to its spot, sized to the zoom, nearer cards on top.
        // Zoomed far out, the full cards would shrink until their words can't be read, so instead they
        // stop shrinking and turn into smaller cards (clip number, length, video, title) at normal reading size.
        // (Two switch points, so it doesn't flicker back and forth right at the edge.)
        onFrame(places, pixelsPerUnit) {
          const zoomScale = pixelsPerUnit / 80;
          farRef.current = zoomScale < (farRef.current ? FAR_OUT : FAR_IN);
          const far = farRef.current;
          holder.classList.toggle("is-far", far);
          tinyRef.current = pixelsPerUnit < (tinyRef.current ? TINY_OUT : TINY_IN);
          holder.classList.toggle("is-tiny", tinyRef.current);
          const scale = far ? 1 : Math.min(1.1, Math.max(FAR_IN, zoomScale));
          const mini = Math.min(1, Math.max(0.3, pixelsPerUnit / MINI_ROOM));
          for (const [id, element] of cardRefs.current) {
            const place = places[id];
            if (!element || !place) continue;
            const size = tinyRef.current && element.classList.contains("is-clip") ? mini : scale;
            element.style.transform = `translate(${place.x.toFixed(1)}px, ${place.y.toFixed(1)}px) translate(-50%, -100%) scale(${size.toFixed(3)})`;
            element.style.zIndex = String(Math.round(place.y));
            element.style.opacity = String(place.fade ?? 1);   // new cards fade in as their land rises
          }
        },
      });
    } catch {
      canvas.remove();
      setFailed(true);   // eslint-disable-line react-hooks/set-state-in-effect -- one-time fallback
    }
    return () => {
      sceneRef.current?.stop();
      sceneRef.current = null;
      canvas.remove();
    };
  }, []);

  const worldGraph = useMemo(() => toWorld(nodes, edges), [nodes, edges]);
  useEffect(() => {
    sceneRef.current?.setGraph(worldGraph);
  }, [worldGraph]);

  if (failed) return <StudioCanvas nodes={nodes} edges={edges} onDropFile={onDropFile} {...flatProps} />;

  function handleDrop(event) {
    event.preventDefault();
    const files = Array.from(event.dataTransfer.files || []);
    if (files.length) onDropFile?.(files);
  }

  const keep = (id) => (element) => {
    if (element) cardRefs.current.set(id, element);
    else cardRefs.current.delete(id);
  };

  return (
    <div ref={holderRef} className="studio-world" onDragOver={(e) => e.preventDefault()} onDrop={handleDrop}>
      <div className="studio-world-cards">
        {nodes.map((node) => (
          <div key={node.id} ref={keep(node.id)} className={`studio-world-card is-${node.type}`}>
            {node.type === "source" && <SourceCard data={node.data} />}
            {node.type === "clip" && <ClipCard data={node.data} />}
            {node.type === "generation" && <PadLabel data={node.data} />}
          </div>
        ))}
      </div>
      <div className="studio-world-controls" role="group" aria-label="Map view">
        <button type="button" onClick={() => sceneRef.current?.showAll()} aria-label="Show the whole island"><Icon name="grid" /></button>
        <button type="button" onClick={() => sceneRef.current?.zoomBy(1.25)} aria-label="Zoom in"><Icon name="plus" /></button>
        <button type="button" onClick={() => sceneRef.current?.zoomBy(0.8)} aria-label="Zoom out"><span aria-hidden="true">−</span></button>
      </div>
      <p className="studio-world-hint">Drag to turn · right-drag or Shift + drag to move · pinch or Ctrl + scroll to zoom</p>
    </div>
  );
}

// The little sign on a prompt's lily pad: P1, P2... Click it to jump to that prompt in the chat.
function PadLabel({ data }) {
  const { group, number, onFocusPrompt, referenceLabels = [] } = data;
  const context = referenceLabels.length > 1 ? `Combines ${referenceLabels.map((ref) => `Clip ${ref.label}`).join(" + ")}. ` : "";
  return (
    <button type="button" className={`studio-world-pad is-${group.state}`} onClick={() => onFocusPrompt?.(group.job_id)}
      title={`${context}${group.prompt}\nOpen this prompt in AI chat`} aria-label={`Go to prompt ${number} in AI chat: ${group.prompt}`}>
      P{number}
    </button>
  );
}

export default StudioWorld;
