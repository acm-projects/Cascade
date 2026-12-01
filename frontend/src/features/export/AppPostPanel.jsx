import { useState } from "react";
import PublishTile from "./PublishTile";
import { postText } from "./downloads";

// TikTok and Instagram on Export's "Publish online". There's no posting backend for them yet, so the button does
// what you'd do by hand: it copies the caption and hashtags, opens the app's upload page in a new tab, and
// downloads the edited video (rendered with your edits, like Download) for you to pick there.
// When direct posting is added, this panel is where its Connect & post goes.
const APPS = {
  tiktok: { name: "TikTok", upload: "https://www.tiktok.com/upload",
    steps: "On TikTok, choose the downloaded video and paste the caption." },
  instagram: { name: "Instagram", upload: "https://www.instagram.com/",
    steps: "On Instagram, click Create, choose the downloaded video and paste the caption." },
};

export default function AppPostPanel({ app, clip, clipNumber, post, state, downloads, flush }) {
  const { name, upload, steps } = APPS[app];
  const [status, setStatus] = useState(null);   // null | "working" | "done" | { error }

  async function prepare() {
    if (status === "working") return;
    const text = postText(post);
    // Both need the click itself, so they happen before the render
    const copied = text ? navigator.clipboard?.writeText(text).then(() => true, () => false) : Promise.resolve(false);
    window.open(upload, "_blank", "noopener");
    setStatus("working");
    let result = null;
    try { await flush?.(); result = await downloads.downloadOne(clip, clipNumber); } catch { /* shown below */ }
    setStatus(result ? { done: true, copied: await copied } : { error: "Couldn't render the video. Try again." });
  }

  return (
    <PublishTile platform={app} name={name} action={`Post to ${name}`} onClick={prepare}
      disabled={!state || status === "working" || downloads.working} done={!!status?.done}
      busy={status === "working" ? "Getting it ready…" : null}>
      {status?.done && (
        <p className="export-upload-status" role="status">
          Video downloaded{status.copied ? " and caption copied" : ""}. {steps}
        </p>
      )}
      {status?.error && <p className="export-upload-status failed" role="alert">{status.error}</p>}
    </PublishTile>
  );
}
