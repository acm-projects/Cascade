// The Editor page's three arrangements (editorLayout.js picks one). ClipWorkspace builds the pieces
// (preview, timeline, tool panel, ...) and each layout places them.
import EmptyState from "../../components/ui/EmptyState";
import ClipPlayer from "./ClipPlayer";
import Icon from "../../components/ui/Icon";
import ClipLoading from "./ClipLoading";

const panelTabs = ["Trim", "Captions", "B-roll", "Trends", "Aspect Ratio", "Music", "Reel", "AI Editor"];
// Abhishri's layout has these tabs: trimming happens on the timeline, and Trends is a button on the player
export const splitTabs = ["Captions", "Aspect Ratio", "B-roll", "Music", "AI Editor"];
// The new layout's tool rail: [panel tab, label under the icon, icon]
const railTools = [
  ["Captions", "Captions", "captions"], ["Music", "Music", "headphones"], ["B-roll", "B-roll", "film"],
  ["Trim", "Trim", "scissors"], ["Aspect Ratio", "Aspect", "phone"], ["Trends", "Trends", "sparkles"],
  ["Reel", "Reel", "repeat"], ["AI Editor", "AI Editor", "send"],
];
// Panel title + a friendly tip for each tool (new layout only)
const panelInfo = {
  "Trim": ["Trim your clip", "Clips 15–30 seconds long do best on Reels and Shorts. Try trimming a slow start!"],
  "Captions": ["Captions", "Click a caption on the timeline to fix its words."],
  "Music": ["Add music", "Keep music quiet under talking so every word is easy to hear."],
  "B-roll": ["B-roll", "Drop B-roll over the boring parts to keep people watching."],
  "Aspect Ratio": ["Aspect ratio", "9:16 fills a phone screen: best for Reels, Shorts and TikTok."],
  "Reel": ["Make a reel", "Mix your best moments into one fast reel."],
  "AI Editor": ["AI Editor", "Say what you want, like \"make the captions yellow\"."],
};

// The rail's two big actions draw their own pictures, in white: a ship's wheel for Export (steer it out to sea)
// and a director's clapperboard for Trends
const railSvg = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8,
  strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true, focusable: "false", className: "es-rail-icon" };
function ShipIcon() {   // a ship's wheel: steer your clip out to sea
  return <svg {...railSvg} strokeWidth={1.3}>
    <circle cx="12" cy="12" r="6.6" />
    <circle cx="12" cy="12" r="1.7" fill="currentColor" fillOpacity=".25" />
    <path d="M13.76 12.73L19.95 15.29M12.73 13.76L15.29 19.95M11.27 13.76L8.71 19.95M10.24 12.73L4.05 15.29M10.24 11.27L4.05 8.71M11.27 10.24L8.71 4.05M12.73 10.24L15.29 4.05M13.76 11.27L19.95 8.71" />
    <path d="M19.76 15.21L21.61 15.98M15.21 19.76L15.98 21.61M8.79 19.76L8.02 21.61M4.24 15.21L2.39 15.98M4.24 8.79L2.39 8.02M8.79 4.24L8.02 2.39M15.21 4.24L15.98 2.39M19.76 8.79L21.61 8.02" strokeWidth="2.1" />
  </svg>;
}
function ClapperIcon() {
  return <svg {...railSvg}>
    <path d="M3 10.5h18v8.7a1.8 1.8 0 0 1-1.8 1.8H4.8A1.8 1.8 0 0 1 3 19.2Z" fill="currentColor" fillOpacity=".25" />
    <path d="M3 10.5 2.4 7.6a1 1 0 0 1 .8-1.2l15.1-3.2a1 1 0 0 1 1.2.8l.6 2.9Z" />
    <path d="m7 5.6 2.6 3.6M11.5 4.6l2.6 3.6M16 3.7l2.6 3.6" />
    <path d="M3 14h18" />
  </svg>;
}

// ---------- New layout (Figma "Editor Page – Revamp") ----------
export function RevampLayout({ info, state, panelTab, setPanelTab, setTrendsOpen, goToExport, clipTabs, preview, statuses, timeline, panelContent, trendsModal }) {
  const tool = panelTab; // the tool that's lit up in the rail
  const [title, tip] = panelInfo[tool] ?? panelInfo["AI Editor"];
  function chooseTool(id) {
    if (id === "Trends") return setTrendsOpen(true);
    if (id === "B-roll") return setPanelTab("B-roll");
    setPanelTab(id);
  }
  const unavailable = (id) => (id === "Aspect Ratio" || id === "B-roll") && info?.has_video === false;

  return (
    <>
      <div className="er-body">
        <nav className="er-rail" aria-label="Editor tools">
          {railTools.map(([id, label, icon]) => (
            <button key={id} type="button" className={`er-tool${id === tool ? " active" : ""}`}
              aria-pressed={id === tool} disabled={!state || unavailable(id)}
              title={unavailable(id) ? "Audio recordings have no video" : undefined}
              aria-haspopup={id === "Trends" ? "dialog" : undefined} onClick={() => chooseTool(id)}>
              <Icon name={icon} size={30} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <aside className="er-panel">
          <h2 className="er-panel-title">{title}</h2>
          <div className="er-panel-content editor-panel-content">{panelContent}</div>
          <div className="er-tip">
            <span className="er-tip-mascot" aria-hidden="true"><Icon name="leaf" size={26} /></span>
            <p><strong>Tip</strong>{tip}</p>
          </div>
        </aside>

        <main className="er-stage">
          {clipTabs}
          <section className="er-preview">{preview}</section>
          <div className="er-stage-bar">
            {statuses}
            <button type="button" className="btn btn-small btn-primary er-export" onClick={goToExport}>Go to Export <Icon name="chevronRight" /></button>
          </div>
          {info?.warning && <p className="editor-warning">{info.warning}</p>}
        </main>

        {timeline && <section className="er-timeline" aria-label="Timeline">{timeline}</section>}
      </div>
      {trendsModal}
    </>
  );
}

// ---------- Abhishri's layout (from davebranch) ----------
export function SplitLayout({ info, state, draft, projectId, clip, player, setPanelTab, activeTab, trendsOpen, setTrendsOpen, goToExport, clipTabs, undoRedo, statuses, timeline, panelContent, trendsModal, onEdited }) {
  return (
    <>
      <div className="es-body">
        <section className="es-preview">
          <nav className="es-clip-rail" aria-label="Select clip">
            {clipTabs}
            <span className="es-history" role="group" aria-label="Undo and redo">{undoRedo}</span>
          </nav>
          <div className="es-preview-player">
          {draft.error ? (
            <EmptyState icon="cloud" title="Couldn't load this clip" text={draft.error.message} />
          ) : info && state ? (
            <ClipPlayer projectId={projectId} clip={clip} info={info} state={state} controlRef={player} saveStatus={statuses} onEdited={onEdited}
              framing={{ patch: draft.patch, recordUndo: draft.recordUndo }} />
          ) : (
            <ClipLoading />
          )}
          </div>
        </section>
        <aside className="es-panel">
          <div className="es-panel-workspace">
          <div className="editor-panel-tabs">
            {/* Export and Trends: the rail's two actions, same size, at the top */}
            <button type="button" className="btn btn-small btn-primary es-rail-action es-export" onClick={goToExport}>
              <ShipIcon /><span className="es-rail-label">Export</span>
            </button>
            <button type="button" className="btn btn-small es-rail-action es-trends"
              disabled={!state || info?.has_video === false} aria-haspopup="dialog" aria-expanded={trendsOpen}
              onClick={() => setTrendsOpen(true)}>
              <ClapperIcon /><span className="es-rail-label">Trends</span>
            </button>
            {splitTabs.map((tab) => (
              <button key={tab} type="button" className={`editor-panel-tab${tab === activeTab ? " active" : ""}`}
                disabled={info?.has_video === false && ["Aspect Ratio", "B-roll"].includes(tab)}
                title={info?.has_video === false && ["Aspect Ratio", "B-roll"].includes(tab) ? "Audio recordings have no video" : undefined}
                aria-label={tab} aria-pressed={tab === activeTab}
                onClick={() => setPanelTab(tab)}>
                <Icon name={railTools.find(([id]) => id === tab)?.[2]} size={22} />
                <span className="es-tab-label">{tab}</span>
              </button>
            ))}
          </div>
          <div className="editor-panel-content">
            {panelContent}
          </div>
          </div>
        </aside>
        {timeline && <section className="es-timeline" aria-label="Timeline">{timeline}</section>}
        {info?.warning && <p className="es-warning editor-warning">{info.warning}</p>}
      </div>
      {trendsModal}
    </>
  );
}

// ---------- Classic layout ----------
export function ClassicLayout({ info, state, panelTab, setPanelTab, trendsOpen, setTrendsOpen, goToExport, sidebar, preview, statuses, timeline, panelContent, trendsModal }) {
  return (
    <>
      <div className="editor-tools">
        {statuses}
        <button type="button" className="btn btn-small btn-primary editor-export" onClick={goToExport}>Go to Export →</button>
      </div>

      <div className="editor-body">
        <div className="editor-left-column">
          {sidebar}
        </div>

        <main className={`editor-center${state?.fablecut ? ' has-ai-sequence' : ''}`}>
          <section className="editor-preview">{preview}</section>
          {timeline && <section className="editor-timeline" aria-label="Timeline">{timeline}</section>}
          {info?.warning && <p className="editor-warning">{info.warning}</p>}
        </main>

        <aside className="editor-panel">
          <div className="editor-panel-tabs">
            {panelTabs.map((tab) => (
              <button key={tab} type="button" className={`editor-panel-tab${tab === panelTab ? " active" : ""}`}
                disabled={info?.has_video === false && ["Aspect Ratio", "B-roll"].includes(tab)}
                title={info?.has_video === false && ["Aspect Ratio", "B-roll"].includes(tab) ? 'Audio recordings have no video' : undefined}
                aria-haspopup={tab === 'Trends' ? 'dialog' : undefined}
                aria-expanded={tab === 'Trends' ? trendsOpen : undefined}
                onClick={() => tab === 'Trends' ? setTrendsOpen(true) : setPanelTab(tab)}>{tab}</button>
            ))}
          </div>
          <div className="editor-panel-content">{panelContent}</div>
        </aside>
      </div>
      {trendsModal}
    </>
  );
}
