import { useEffect, useRef, useState } from "react";
import useApi from "../../api/useApi";
import Button from "../../components/ui/Button";
import Spinner from "../../components/ui/Spinner";
import { useToast } from "../../components/ui/ToastContext";
import Icon from "../../components/ui/Icon";
import { connectAndWait } from "./connectAndWait";

const WORKING = ["Rendering", "Uploading", "Processing", "Verifying"];
const POLL_MS = 3000;

// Upload one clip to YouTube (backend/social_youtube.py, Manila) with one button: if YouTube isn't connected yet,
// it opens Google's sign-in, waits for it, then starts the upload. The server renders the clip with its edits.
//   post  - { name, caption, hashtags } from PostPanel: used as the YouTube title/description
//   state - the clip's edit (draft state)
// Use with key={clip key}.
function YouTubePanel({ projectId, clip, post, state }) {
  const api = useApi();
  const toast = useToast();
  const [connection, setConnection] = useState(null); // { connected, channel } or { error }
  const [privacy, setPrivacy] = useState("public");
  const [upload, setUpload] = useState(null);         // { status, url?, error? }
  const [busy, setBusy] = useState(null);             // null | "connect" | "publish"
  const submission = useRef(null);

  useEffect(() => {
    let active = true;
    api.getYoutubeConnection(projectId)
      .then((result) => active && setConnection(result))
      .catch((err) => active && setConnection({ error: err }));
    api.getYoutubeStatus(projectId, clip.job_id, clip.clip_index)
      .then((result) => active && setUpload(result))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [api, projectId, clip.job_id, clip.clip_index]);

  // While YouTube is rendering/uploading/processing, check again every few seconds
  const working = upload && WORKING.includes(upload.status);
  const failed = upload?.status === "Failed";
  useEffect(() => {   // a failed upload may mean the YouTube sign-in ended: check whether it is still connected
    if (failed) api.getYoutubeConnection(projectId).then(setConnection).catch(() => {});
  }, [failed, api, projectId]);
  useEffect(() => {
    if (!working) return;
    const timer = setTimeout(() => {
      api.getYoutubeStatus(projectId, clip.job_id, clip.clip_index).then(setUpload).catch(() => {});
    }, upload.demo ? 1000 : POLL_MS);   // (the demo upload finishes in 7 s: check every second)
    return () => clearTimeout(timer);
  }, [working, upload, api, projectId, clip.job_id, clip.clip_index]);

  async function publish() {
    // Same submission id if you press again after a hiccup: the backend never uploads twice
    if (upload?.status === "Failed" && !upload.upload_attempted) submission.current = null;
    submission.current = submission.current ?? crypto.randomUUID();
    const result = await api.publishYoutube(projectId, clip.job_id, clip.clip_index, {
      title: (post?.name || clip.title || "Cascade clip").slice(0, 100),
      description: post?.caption ?? "",
      hashtags: post?.hashtags ?? [],
      privacy,
      submission_id: submission.current,
      edit: state,
    });
    setUpload(result);
    if (result.status === "Failed" && !result.upload_attempted) submission.current = null;
  }

  async function connectAndPublish() {
    try {
      if (!connection?.connected) {
        setBusy("connect");
        const connected = await connectAndWait({
          name: "YouTube",
          connect: () => api.connectYoutube(projectId),
          check: () => api.getYoutubeConnection(projectId),
        });
        setConnection(connected);
      }
      setBusy("publish");
      await publish();
    } catch (err) {
      setUpload((current) => (current && WORKING.includes(current.status) ? current : { status: "Failed", error: err.message }));
      submission.current = null;
      toast.show(err.message, "error");
      // a sign-in Google ended is forgotten on the server: check again, so the button offers to sign in again
      api.getYoutubeConnection(projectId).then(setConnection).catch(() => {});
    } finally {
      setBusy(null);
    }
  }

  const done = !!upload?.upload_attempted || !!upload?.video_id;
  let label = connection?.connected ? "Publish to YouTube" : "Connect & publish to YouTube";
  if (busy === "connect") label = "Waiting for Google sign-in…";
  if (busy === "publish") label = "Starting upload…";

  return (
    <div className="export-publish-row">
      <h3 className="export-social-title"><Icon name="youtube" /> YouTube</h3>
      {!connection ? <Spinner label="Checking YouTube" />
        : connection.error ? <p className="export-social-note">{connection.error.message}</p>
          : <>
            <div className="export-publish-controls">
              <Button size="sm" variant="primary" onClick={connectAndPublish} disabled={!!busy || working || !state || done}>
                {busy && <Spinner size={14} label="Working" />} {label}
              </Button>
              <select aria-label="YouTube visibility" value={privacy} onChange={(e) => setPrivacy(e.target.value)} disabled={!!busy || working || done}>
                <option value="private">Private</option>
                <option value="unlisted">Unlisted</option>
                <option value="public">Public</option>
              </select>
            </div>
            {connection.connected && <p className="export-social-note">as <b>{connection.channel}</b></p>}
          </>}
      {upload && upload.status !== "Ready" && (
        <p className={`export-upload-status${upload.status === "Failed" ? " failed" : ""}`} role="status">
          {working && <Spinner size={14} label="Uploading" />} {upload.status}
          {upload.error && `: ${upload.error}`}
          {upload.url && <> · <a href={upload.url} target="_blank" rel="noreferrer">Open on YouTube</a></>}
        </p>
      )}
    </div>
  );
}

export default YouTubePanel;
