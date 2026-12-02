import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { createPondScene } from "../features/howItWorks/pondScene";
import useApi from "../api/useApi";
import { useProject } from "../context/projectContextValue";
import Icon from "../components/ui/Icon";
import { useLeafNavigate } from "../context/leafTransitionValue";
import "./HowItWorksPage.css";

// "How it works": a 3D pond where a frog leaps across four lily pads, one per stage of Cascade.
// Click a pad, a stage tag, the arrows, or press the arrow keys to send the frog hopping.
// The 3D lives in features/howItWorks/pondScene.js; this page draws tags and a clickable preview on top.
const STAGES = [
  {
    name: "Upload",
    title: "Drop in one long video",
    text: "A stream, a podcast, a lecture or a vlog. Upload it once.",
    portraitAlt: "Cassie the cloud courier delivering a video parcel with an upload-cloud balloon.",
  },
  {
    name: "Find",
    title: "AI finds the best moments",
    text: "Ask for what you want, like \"10 funny clips\". Keep the ones you like.",
    portraitAlt: "Detective Cassie in a trench coat and deerstalker hat, holding a magnifying glass.",
  },
  {
    name: "Edit",
    title: "Make each clip yours",
    text: "Trim, reframe for phones, add captions, B-roll and music.",
    portraitAlt: "Director Cassie wearing a black beret and holding a clapperboard beside a director’s chair.",
  },
  {
    name: "Post",
    title: "Post a week of content",
    text: "Export every clip for TikTok, Reels and Shorts.",
    portraitAlt: "Astronaut Cassie in a spacesuit with a rocket ship ready to launch.",
  },
];

function HowItWorksPage() {
  const holderRef = useRef(null);
  const labelRefs = useRef([]);
  const sceneRef = useRef(null);
  const [stage, setStage] = useState(1);   // the pad the frog is sitting on
  const leafNavigate = useLeafNavigate();
  const portalRef = useRef(null);
  const api = useApi();
  const { project } = useProject();
  const [previewProject, setPreviewProject] = useState(project);
  useEffect(() => {
    let active = true;
    api.listProjects().then(({ projects }) => {
      if (active) setPreviewProject(projects.find((p) => p.id === project?.id && !p.trashed_at)
        ?? projects.find((p) => !p.trashed_at && !p.archived) ?? null);
    }).catch(() => {});
    return () => { active = false; };
  }, [api, project]);

  // Back to projects and Start: Cassie dives into the pond and the camera follows her down to the projects
  // underwater. (Cmd/Ctrl-click and middle-click still open it the normal way, e.g. in a new tab.)
  function diveToProjects(event) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    leafNavigate("/projects", { style: "pond", ready: import("../features/landing3d/underwaterScene") });
  }

  useEffect(() => {
    const holder = holderRef.current;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // A new canvas each time: once a canvas's 3D is shut down, it can't be started again
    const canvas = document.createElement("canvas");
    canvas.className = "hiw-canvas";
    holder.append(canvas);
    try {
      sceneRef.current = createPondScene(canvas, { still, labels: labelRefs.current, portal: portalRef.current, onStage: setStage });
    } catch {
      canvas.remove();   // no 3D on this device: the words still work
    }
    return () => {
      sceneRef.current?.stop();
      sceneRef.current = null;
      canvas.remove();
    };
  }, []);

  const goTo = useCallback((next) => {
    const target = Math.max(1, Math.min(STAGES.length, next));
    if (sceneRef.current) sceneRef.current.goTo(target);
    else setStage(target);
  }, []);

  // Left and right arrow keys hop backwards and forwards
  useEffect(() => {
    function handleKey(event) {
      if (event.key === "ArrowRight") goTo(stage + 1);
      if (event.key === "ArrowLeft") goTo(stage - 1);
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [stage, goTo]);

  const current = STAGES[stage - 1];
  const destination = previewProject ? `/projects/${encodeURIComponent(previewProject.id)}/${stage <= 2 ? "studio" : stage === 3 ? "editor" : "export"}` : "/projects";
  const pageName = stage <= 2 ? "Studio" : stage === 3 ? "Editor" : "Export";

  return (
    <div className="hiw">
      <div ref={holderRef} className="hiw-world" />

      <header className="hiw-top">
        <h1 className="hiw-title">How it works?</h1>
        <Link to="/projects" className="hiw-back" onClick={diveToProjects}><Icon name="undo" /> Back to projects</Link>
      </header>

      {/* The stage tags; the 3D scene moves each one next to its lily pad */}
      <div className="hiw-labels">
        {STAGES.map((item, i) => (
          <button key={item.name} type="button" ref={(el) => { labelRefs.current[i] = el; }}
            className={`hiw-tag${stage === i + 1 ? " active" : ""}`} onClick={() => goTo(i + 1)}>
            {i + 1} · {item.name}
          </button>
        ))}
      </div>

      <aside ref={portalRef} className="hiw-portal" aria-label="Stage portal">
        <Link to={destination} className="hiw-portal-link"
          aria-label={`Open ${previewProject ? pageName : "Projects"}: ${current.title}`}>
          <div className={`hiw-portal-preview hiw-portrait-${current.name.toLowerCase()}`}>
            <img src={`/images/cassie-stages/${current.name.toLowerCase()}-card.png`}
              alt={current.portraitAlt} width={640} height={400} decoding="async" />
          </div>
          <div className="hiw-portal-copy" aria-live="polite">
            <h2>{current.title}</h2>
            <p>{current.text}</p>
          </div>
        </Link>
        <nav className="hiw-portal-nav" aria-label="Move between stages">
          <button type="button" onClick={() => goTo(stage - 1)} disabled={stage === 1} aria-label="Previous stage">
            <Icon name="chevronRight" className="hiw-flip" /> Back
          </button>
          <span>{stage} / {STAGES.length}</span>
          {/* On the last stage there's nowhere left to hop: Cassie dives into the pond and down to the projects */}
          {stage < STAGES.length
            ? <button type="button" onClick={() => goTo(stage + 1)}>Hop <Icon name="chevronRight" /></button>
            : <button type="button" onClick={diveToProjects}>Dive in <Icon name="chevronRight" /></button>}
        </nav>
      </aside>
    </div>
  );
}

export default HowItWorksPage;
