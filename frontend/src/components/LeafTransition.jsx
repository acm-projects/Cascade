import { useCallback, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import "./LeafTransition.css";
import { LeafTransitionContext, PAGE_READY } from "../context/leafTransitionValue";
import DolphinCurtain from "./DolphinCurtain";
import useApi from "../api/useApi";
import { prefetchPage } from "../api/prefetch";

// Page changes that feel like a camera moving through the world (like an isometric camera gliding across a model):
//   "dive" (Landing -> Projects): the words fade, the camera glides and zooms down into the splash where the last
//          waterfall meets the sea, the view sinks into deep blue, then on Projects the camera keeps sinking to the sea floor.
//   "push" (Projects -> AI Studio): the cards fade, the underwater camera pushes forward into the beam of light,
//          and AI Studio appears out of the water.
//   "falls" (between AI Studio, the Editor and Export): the pixel sea fades in over the screen with the 3D dolphins
//          leaping, the next page loads behind it, and the sea fades away once that page says it's ready
//          (see DolphinCurtain.jsx; it used to be a pixel waterfall, hence the name "falls").
//   "rise" (Projects or Landing -> How it works): the camera swims up / pulls away to the bright surface, then on
//          How it works the camera comes down onto the pond from above.
//   "pond" (How it works -> Projects): Cassie leaps off her lily pad into the pond, the camera swoops down after her
//          into the water, and on Projects the camera keeps sinking to the sea floor (like "dive").
// The 3D scenes do the camera part when they hear a "cascade:camera" event. This file fades the page out,
// covers the swap with a wash of water, and fades it away again.
const MOVES = {
  dive: { camera: 1000, washFrom: 650, hold: 100, reveal: 800, color: "dive" },
  push: { camera: 800, washFrom: 450, hold: 80, reveal: 550, color: "push" },
  rise: { camera: 1000, washFrom: 600, hold: 100, reveal: 800, color: "rise" },
  pond: { camera: 1500, washFrom: 950, hold: 100, reveal: 800, color: "dive" },
};
const MAX_WAIT_MS = 2000;   // never keep someone waiting on the next page's code longer than this (every move ends within 3 s)
// The dolphins: fade in, at least / at most hold, fade out. "least" only stops a quick page from flashing the
// dolphins for a split second; the real wait is the next page's data, which starts loading on the click (prefetchPage).
const FALLS = { cover: 250, reveal: 300, least: 250, most: 2400 };
const STUDIO_TO_EDITOR_MS = 3000;        // the shortest dolphin change from AI Studio to the Editor
const STUDIO_TO_EDITOR_MOST_MS = 90000;  // ...which waits for the Editor to be ready, but never longer than this

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// One cartoon leaf drawing.
export function Leaf({ color, preserveAspectRatio }) {
  return (
    <svg viewBox="0 0 100 160" preserveAspectRatio={preserveAspectRatio}>
      <path
        d="M50 3C69 16 81 31 88 47L78 50L93 62C96 76 95 88 90 100L77 99L86 113C78 128 66 143 50 157C34 143 22 128 14 113L23 99L10 100C5 88 4 76 7 62L22 50L12 47C19 31 31 16 50 3Z"
        fill={color.base}
        stroke="#0a4426"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path d="M50 3C69 16 81 31 88 47L78 50L93 62C96 76 95 88 90 100L77 99L86 113C78 128 66 143 50 157Z" fill={color.light} />
      <path
        d="M50 12V150M50 45L27 30M50 45L73 30M50 76L20 58M50 76L80 58M50 108L27 92M50 108L73 92"
        fill="none"
        stroke="#0a4426"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.65"
      />
    </svg>
  );
}

// Wraps the pages. The wash of water lives here, above the pages, so it stays on screen while the page underneath changes.
function LeafTransition({ children }) {
  const navigate = useNavigate();
  const api = useApi();
  const [phase, setPhase] = useState("idle");   // idle -> cover (-> hold) -> reveal -> idle
  const [label, setLabel] = useState("");
  const [style, setStyle] = useState("push");
  const running = useRef(false);
  const shownLocation = useLocation();   // the page to draw (App.jsx passes it to <Routes>)

  // style: "push" (the default) or "dive" (from Landing). ready: an optional promise to wait for (the next page's code).
  const leafNavigate = useCallback(async (to, { state, ready, style: chosen = "push" } = {}) => {
    if (running.current) return;   // already on the way (a double click)
    prefetchPage(api, to, state);   // the Editor's / Export's data starts loading now, while the screen is covered

    // People who turned off animations on their device just go to the page
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      navigate(to, { state });
      return;
    }

    running.current = true;

    // The dolphins: fade in, switch pages behind them, wait for the new page to be ready, then fade away
    if (chosen === "falls") {
      setStyle("falls");
      setLabel(to.endsWith("/editor") ? "Opening the Editor" : to.endsWith("/export") ? "Getting your export ready" : "Back to Studio Island");
      setPhase("cover");
      let settle;
      const pageReady = new Promise((resolve) => { settle = resolve; });
      const onReady = () => settle();
      window.addEventListener(PAGE_READY, onReady);
      await Promise.all([wait(FALLS.cover), Promise.race([Promise.resolve(ready).catch(() => {}), wait(FALLS.cover)])]);
      setPhase("hold");
      navigate(to, { state });
      // AI Studio -> Editor: at least 3 s of dolphins, and they stay until the Editor really is ready (joining the
      // picked clips can take longer), so it's one loading screen straight into the finished Editor, never the
      // Editor's own loader and top bar showing up halfway. A long safety limit keeps it from ever getting stuck.
      const fromStudio = shownLocation.pathname.includes("/studio") && to.endsWith("/editor");
      const least = fromStudio ? STUDIO_TO_EDITOR_MS - FALLS.cover - FALLS.reveal : FALLS.least;
      const most = fromStudio ? STUDIO_TO_EDITOR_MOST_MS : FALLS.most;
      await Promise.all([Promise.race([pageReady, wait(Math.max(least, most))]), wait(least)]);
      window.removeEventListener(PAGE_READY, onReady);
      setPhase("reveal");
      await wait(FALLS.reveal);
      setPhase("idle");
      running.current = false;
      return;
    }

    const move = MOVES[chosen] ?? MOVES.push;
    setStyle(chosen);
    setPhase("cover");
    document.documentElement.classList.add("is-camera-moving");   // fades the page's words and buttons
    window.dispatchEvent(new CustomEvent("cascade:camera", { detail: { move: { dive: "dive", rise: "rise", pond: "dive" }[chosen] ?? "forward", duration: move.camera } }));

    const nextPageReady = Promise.race([Promise.resolve(ready).catch(() => {}), wait(MAX_WAIT_MS)]);
    await Promise.all([wait(move.camera), nextPageReady]);
    if (chosen === "dive" || chosen === "pond") window.cascadeCameraArrive = performance.now();   // Projects' camera sinks down as it appears
    if (chosen === "rise") window.cascadePondArrive = performance.now();     // the pond's camera comes down as it appears
    navigate(to, { state });
    document.documentElement.classList.remove("is-camera-moving");
    await wait(move.hold);
    setPhase("reveal");
    await wait(move.reveal);
    setPhase("idle");
    running.current = false;
  }, [navigate, api, shownLocation.pathname]);

  const move = MOVES[style] ?? MOVES.push;
  return (
    <LeafTransitionContext.Provider value={leafNavigate}>
      {children(shownLocation)}
      {phase !== "idle" && style === "falls" && <DolphinCurtain phase={phase} label={label} />}
      {phase !== "idle" && style !== "falls" && (
        <div
          className={`camera-transition camera-transition-${move.color} camera-transition-${phase}`}
          style={{ "--wash-from": `${move.washFrom}ms`, "--wash-for": `${move.camera - move.washFrom}ms`, "--reveal-for": `${move.reveal}ms` }}
          aria-hidden="true"
        />
      )}
    </LeafTransitionContext.Provider>
  );
}

export default LeafTransition;
