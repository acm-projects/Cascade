import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import TopNav from "../components/TopNav";
import { markPageReady, useLeafNavigate } from "../context/leafTransitionValue";
import EmptyState from "../components/ui/EmptyState";
import DolphinLoader from "../components/DolphinLoader";
import { useToast } from "../components/ui/ToastContext";
import useApi from "../api/useApi";
import { combineKey, editorFirstClip, indexKey, projectKey, take } from "../api/prefetch";
import { formatTime } from "../utils/time";
import { clipKey, combinable, flattenClips, clipSeconds } from "../features/editor/clips";
import Icon from "../components/ui/Icon";
import { EDITOR_LAYOUT } from "../features/editor/editorLayout";
import UploadClipButton from "../features/editor/UploadClipButton";
import CombineClips from "../features/editor/CombineClips";
import ClipWorkspace from "../features/editor/ClipWorkspace";
import ExportPicker from "../features/export/ExportPicker";
import { savePicks } from "../features/export/exportPicks";
import "./EditorPage.css";
import "../features/editor/EditorRevamp.css";
import "../features/editor/EditorSplit.css";

// Built from the Figma "Editor" wireframe (node 560:2716), connected to backend/editor_backend.py.
// Shows the clips picked in AI Studio; every edit is saved to the backend automatically.
function EditorPage() {
  const leafNavigate = useLeafNavigate();
  const navigate = useNavigate();
  const location = useLocation();
  const { projectId } = useParams();
  const layout = EDITOR_LAYOUT;
  const api = useApi();
  const [clips, setClips] = useState(null); // null = loading
  const [error, setError] = useState(null);
  const [currentKey, setCurrentKey] = useState(null);
  const [projectName, setProjectName] = useState(null);
  const flushCurrent = useRef(null);
  const registerFlush = useCallback(value => { flushCurrent.current = value; }, []);
  const [trendsFor, setTrendsFor] = useState(null); // reopen Trend Analysis after picking another clip from inside it
  const [combining, setCombining] = useState(false);
  const [picking, setPicking] = useState(false);   // "Which clips do you want to export?" is open
  const autoCombine = useRef(Boolean(location.state?.combine)); // "Combine & edit" in AI Studio
  // ...and until that combined clip is ready, keep the loader up rather than open the first clip and then jump
  const [autoCombining, setAutoCombining] = useState(Boolean(location.state?.combine));
  const toast = useToast();

  useEffect(() => {
    let active = true;
    // (already on the way when you came here with a page change: see api/prefetch.js)
    Promise.all([take(indexKey(projectId)) ?? api.getEditorIndex(projectId, { selectedOnly: true }),
      take(projectKey(projectId)) ?? api.getProject(projectId)])
      .then(([index, project]) => {
        if (!active) return;
        setClips(flattenClips(index));
        setProjectName(project.name);
        const first = editorFirstClip(index);
        setCurrentKey(first && clipKey(first));
      })
      .catch((err) => active && setError(err));
    return () => {
      active = false;
    };
  }, [api, projectId]);

  // After "Upload a clip": reload the list and open the new clip
  async function addOwnClip(added) {
    const list = flattenClips(await api.getEditorIndex(projectId, { selectedOnly: true }));
    setClips(list);
    setCurrentKey(clipKey(added));
  }
  const saveCurrent = () => flushCurrent.current?.();

  // Multi-clip editing: join the chosen clips into one new clip and open it
  // started: the same join already on its way (prefetch.js starts it on the click from AI Studio)
  const combine = useCallback(async (chosen, started) => {
    setCombining(true);
    try {
      await flushCurrent.current?.();
      const made = await (started ?? api.combineClips(projectId, chosen));
      const list = flattenClips(await ((started && take(indexKey(projectId))) ?? api.getEditorIndex(projectId, { selectedOnly: true })));
      setClips(list);
      setCurrentKey(clipKey(made));
      if (!made.edited) toast.show(`Combined ${made.parts} clips into one edit (${formatTime(made.duration)}). Ask the AI Editor to edit it.`);
    } catch (err) {
      toast.show(`Couldn't combine the clips: ${err.message}`, "error");
      throw err;
    } finally {
      setCombining(false);
    }
  }, [api, projectId, toast]);

  // Came from "Combine & edit": join every picked clip once, then forget the request (a reload won't repeat it)
  useEffect(() => {
    if (!autoCombine.current || !clips) return;
    autoCombine.current = false;
    navigate(location.pathname, { replace: true, state: null });
    const parts = combinable(clips);
    if (parts.length >= 2) combine(parts, take(combineKey(projectId))).catch(() => {}).finally(() => setAutoCombining(false));
  }, [clips, combine, navigate, location.pathname, projectId]);
  const combineButton = (className, compact) => <CombineClips key={clips?.length} clips={clips} onCombine={combine} busy={combining} className={className} compact={compact} />;

  const current = clips?.find((clip) => clipKey(clip) === currentKey);
  const hasClips = Boolean(clips?.length);
  // Nothing more to load (an error, or no clips): let a waterfall page change fall away. With clips,
  // ClipWorkspace says so once the clip's edits have loaded.
  const settled = Boolean(error || (clips && !hasClips));
  useEffect(() => { if (settled) markPageReady(); }, [settled]);

  // Export: save the clip on screen, ask which clips to bring, then go with only those
  async function openExportPicker() {
    try { await flushCurrent.current?.(); setPicking(true); } catch (e) { toast.show(e.message, "error"); }
  }
  function goToExport(keys) {
    savePicks(projectId, keys);
    setPicking(false);
    leafNavigate(`/projects/${projectId}/export`, { style: "falls", state: { picks: keys } });
  }

  // Save the clip you're on, then open another one
  async function selectClip(clip, { trends = false } = {}) {
    try { await flushCurrent.current?.(); setTrendsFor(trends ? clipKey(clip) : null); setCurrentKey(clipKey(clip)); } catch (e) { toast.show(e.message, "error"); }
  }

  const sidebar = (
    <aside className="editor-sidebar">
      <span className="editor-sidebar-tab active">Picked clips</span>
      <div className="editor-sidebar-content">
        {clips?.map((clip, index) => (
          <button key={clipKey(clip)} type="button"
            className={`editor-media-item${clipKey(clip) === currentKey ? " active" : ""}`}
            onClick={() => selectClip(clip)} title={clip.title}>
            {index + 1}. {clip.title || "Clip"}
            <span>{clip.sessionName ? `${clip.sessionName} · ` : ""}{formatTime(clipSeconds(clip))}</span>
          </button>
        ))}
        <UploadClipButton projectId={projectId} onUploaded={addOwnClip} beforeUpload={saveCurrent}
          className="btn btn-small editor-upload-clip" label="Upload your own clip" />
        {combineButton("btn btn-small editor-upload-clip")}
      </div>
    </aside>
  );

  // New and Abhishri's layouts: the picked clips as tabs
  const clipTabs = (
    <div className="er-clip-tabs" role="tablist" aria-label="Picked clips">
      {clips?.map((clip, index) => (
        <button key={clipKey(clip)} type="button" role="tab" aria-selected={clipKey(clip) === currentKey}
          className={`er-clip-tab${clipKey(clip) === currentKey ? " active" : ""}`} onClick={() => selectClip(clip)} title={clip.title} aria-label={`Clip ${index + 1}`}>
          <span className="er-clip-tab-name">{layout === "split" ? index + 1 : clip.kind === "combined" ? `Combined ${index + 1}` : `Clip ${index + 1}`}</span>
          {layout !== "split" && <span className="er-clip-tab-time">{formatTime(clipSeconds(clip))}</span>}
        </button>
      ))}
      <UploadClipButton projectId={projectId} onUploaded={addOwnClip} beforeUpload={saveCurrent}
        className="er-clip-tab er-clip-tab-upload" label="Upload clip" iconOnly={layout === "split"} />
      {combineButton("er-clip-tab", layout === "split")}
    </div>
  );

  let body;
  if (error) {
    body = <EmptyState icon="cloud" title="Couldn't open the Editor" text={error.message} />;
  } else if (!clips) {
    body = <div className="editor-loading"><DolphinLoader label="Loading your clips" /></div>;
  } else if (autoCombining && combinable(clips).length >= 2) {
    // (covered by the page change from AI Studio, which lifts once this is done: normally never seen)
    body = <div className="editor-loading"><DolphinLoader label="Opening the Editor" /></div>;
  } else if (!hasClips) {
    body = (
      <div className="editor-empty-choices">
        <EmptyState icon="scissors" title="No clips yet"
          text="Upload your own video to edit it right away, or let Studio Island find the best clips for you." />
        <div className="editor-empty-actions">
          <UploadClipButton projectId={projectId} onUploaded={addOwnClip} className="btn btn-primary" label="Upload your own clip" />
          <button type="button" className="btn" onClick={() => leafNavigate(`/projects/${projectId}/studio`, { style: "falls" })}>
            <Icon name="sparkles" /> Find clips on Studio Island
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`editor leaf-page editor-${layout}`}>
      <TopNav projectTitle={projectName} active="editor" canOpenEditor canOpenExport={hasClips} onOpenExport={openExportPicker} />
      {body ? (
        <div className="editor-empty">{body}</div>
      ) : (
        <ClipWorkspace key={currentKey} projectId={projectId} clip={current} sidebar={sidebar} layout={layout} clipTabs={clipTabs}
          clips={clips} openTrends={trendsFor === currentKey} onSelectClipForTrends={clip => selectClip(clip, { trends: true })}
          registerFlush={registerFlush} onExport={() => setPicking(true)} />
      )}
      {picking && <ExportPicker projectId={projectId} currentKey={currentKey} onConfirm={goToExport} onClose={() => setPicking(false)} />}
    </div>
  );
}

export default EditorPage;
