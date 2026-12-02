import { useRef, useState } from "react";
import ProjectCard from "./ProjectCard";
import { isTrashed } from "../utils/projectViews";
import { DEMO_RIBBON_ORDER } from "../demo";
import "./ProjectRibbon.css";

// Browsing changes selection; opening remains a separate, deliberate action.
export default function ProjectRibbon({ projects: newestFirst, onOpen, onUpdate, updating, deleting }) {
  const [selectedId, setSelectedId] = useState(null);
  const [startingHue] = useState(() => Math.random() * 360);   // each card its own colour (Sai kept these over all-white cards)
  const [dragOffset, setDragOffset] = useState(null);
  const drag = useRef(null);
  const suppressClick = useRef(false);
  // Give the newest project a neighbor on each side when there are at least three.
  let middle = Math.floor(newestFirst.length / 2);
  let projects = newestFirst.slice(1);
  projects.splice(middle, 0, newestFirst[0]);
  // Demo: the past projects in their set order, with the newest real project after the first two
  const past = DEMO_RIBBON_ORDER.map((id) => newestFirst.find((project) => project.id === id)).filter(Boolean);
  if (past.length) {
    const real = newestFirst.filter((project) => !project.past);
    projects = [...past.slice(0, 2), ...real.slice(0, 1), ...past.slice(2), ...real.slice(1),
      ...newestFirst.filter((project) => project.past && !past.includes(project))];
    middle = real.length ? Math.min(2, past.length) : Math.floor(projects.length / 2);
  }
  const selectedIndex = projects.findIndex((project) => project.id === selectedId);
  const index = selectedIndex === -1 ? middle : selectedIndex;
  const select = (next) => setSelectedId(projects[Math.max(0, Math.min(projects.length - 1, next))]?.id);
  const selected = projects[index];
  const selectedBusy = deleting || updating.has(selected.id);

  function finishDrag(event, cancelled = false) {
    const gesture = drag.current;
    if (!gesture || gesture.id !== event.pointerId) return;
    drag.current = null;
    setDragOffset(null);
    if (gesture.active && !cancelled) {
      suppressClick.current = true;
      const movement = (gesture.x - event.clientX) / gesture.step;
      const steps = Math.max(1, Math.round(Math.abs(movement)));
      select(index + Math.sign(movement) * steps);
    }
  }

  return (
    <section className="project-ribbon" aria-label="Project carousel" aria-roledescription="carousel">
      <div className="ribbon-stage" data-dragging={dragOffset !== null}
        onKeyDown={(event) => {
          if (event.target instanceof HTMLInputElement) return;
          if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
            event.preventDefault(); select(index + (event.key === "ArrowRight" ? 1 : -1));
          }
        }}
        onPointerDown={(event) => {
          if (event.button !== 0 || event.target.closest(".project-card-menu")) return;
          const card = event.currentTarget.querySelector(".ribbon-slot");
          drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, step: card.offsetWidth * .94 };
          suppressClick.current = false;
        }}
        onPointerMove={(event) => {
          const gesture = drag.current;
          if (!gesture || gesture.id !== event.pointerId) return;
          const dx = gesture.x - event.clientX;
          if (!gesture.active) {
            if (Math.abs(dx) < 8 || Math.abs(dx) <= Math.abs(event.clientY - gesture.y)) return;
            gesture.active = true;
            event.currentTarget.setPointerCapture(event.pointerId);
          }
          const offset = dx / gesture.step;
          setDragOffset(Math.max(-index, Math.min(projects.length - 1 - index, offset)));
        }}
        onPointerUp={finishDrag}
        onPointerCancel={(event) => finishDrag(event, true)}
        onLostPointerCapture={(event) => finishDrag(event, true)}
        onClickCapture={(event) => {
          if (suppressClick.current && event.detail > 0) { event.preventDefault(); event.stopPropagation(); suppressClick.current = false; }
        }}>
        {projects.map((project, i) => {
          const distance = i - index - (dragOffset ?? 0);
          const depth = Math.abs(distance);
          const outerDepth = Math.max(0, depth - 1);
          // Tighten the outer spacing gradually while keeping the first step aligned with the drag distance.
          const offsetX = distance * 94 - Math.sign(distance) * (50 * outerDepth ** 2 / (1 + outerDepth));
          const visible = depth <= 2.25;
          const current = i === index;
          const angle = Math.max(-3, Math.min(3, distance));
          const style = {
            // Space neighboring hues apart so adjacent cards stay easy to distinguish.
            "--ribbon-card-hue": (startingHue + i * 137.5) % 360,
            transform: `translate(-50%, -50%) translateX(${offsetX}%) translateY(${-(Math.min(3, depth) ** 2) * 5}px) perspective(1100px) rotateY(${-angle * 11}deg) rotateZ(${angle * 4}deg) scale(${1 - Math.min(3, depth) * .12})`,
            opacity: Math.max(0, Math.min(1, (3 - depth) / 1.25)),
            zIndex: Math.round(100 - Math.min(3, depth) * 20),
            pointerEvents: visible ? undefined : "none",
          };
          return (
            <div key={project.id} className={`ribbon-slot${current ? " is-selected" : ""}`}
              role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${projects.length}: ${project.name}`}
              inert={!visible ? true : undefined} style={style}>
              <ProjectCard project={project} onOpen={current ? onOpen : () => select(i)} onUpdate={onUpdate} busy={deleting || updating.has(project.id)} />
            </div>
          );
        })}
      </div>
      {/* ← Open project →: the arrows sit beside the button; the chosen project's name is only read aloud */}
      <div className="ribbon-controls">
        <button type="button" className="ribbon-arrow" aria-label="Previous project" disabled={index === 0} onClick={() => select(index - 1)}>←</button>
        {!isTrashed(selected) && (
          <button className="ribbon-open" type="button" disabled={selectedBusy} onClick={() => onOpen(selected)}>Open project</button>
        )}
        <button type="button" className="ribbon-arrow" aria-label="Next project" disabled={index === projects.length - 1} onClick={() => select(index + 1)}>→</button>
        <span className="ribbon-status" aria-live="polite">{selected.name}</span>
      </div>
    </section>
  );
}
