import Spinner from "../../components/ui/Spinner";

// The platforms as simple outline drawings in the island's colours (a line style like the rest of the app's
// icons), each tinted from the island palette: coral, ocean, lagoon and sunset
const OUTLINE = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" };
const TINT = { youtube: "#d9573f", linkedin: "#1b6aa0", tiktok: "#13817f", instagram: "#c8507a" };
function PlatformLogo({ platform }) {
  const glyphs = {
    youtube: <>
      <rect x="2.5" y="5" width="19" height="14" rx="4.5" {...OUTLINE} />
      <path d="M10 9.2v5.6l4.8-2.8Z" {...OUTLINE} fill="currentColor" fillOpacity=".18" />
    </>,
    linkedin: <>
      <rect x="3" y="3" width="18" height="18" rx="4" {...OUTLINE} />
      <path d="M7.8 10.5v6M7.8 7.6v.01M11.4 16.5v-6M11.4 13c0-1.6 1.1-2.6 2.5-2.6s2.3 1 2.3 2.6v3.5" {...OUTLINE} />
    </>,
    tiktok: <>
      <path d="M13.8 2.5v13.3a4.3 4.3 0 1 1-4.3-4.3" {...OUTLINE} />
      <path d="M13.8 2.5c.3 3.1 2.4 5.2 5.6 5.4" {...OUTLINE} />
    </>,
    instagram: <>
      <rect x="3" y="3" width="18" height="18" rx="5.5" {...OUTLINE} />
      <circle cx="12" cy="12" r="4" {...OUTLINE} />
      <path d="M17.3 6.7v.01" {...OUTLINE} strokeWidth="2.4" />
    </>,
  };
  return <svg className="export-publish-logo" viewBox="0 0 24 24" style={{ color: TINT[platform] }}
    aria-hidden="true" focusable="false">{glyphs[platform]}</svg>;
}

// One square tile in Export's "Publish online" grid: the platform's logo and name; clicking it publishes.
//   action - the full action, read out by screen readers ("Publish to YouTube")
//   busy   - while working, a short line under the name ("Starting upload…")
//   children - shown under the tile: the YouTube visibility select, status lines
export default function PublishTile({ platform, name, action, onClick, disabled, busy, done, children }) {
  return (
    <div className="export-publish-cell">
      <button type="button" className={`export-publish-tile${done ? " is-done" : ""}`} onClick={onClick}
        disabled={disabled} aria-label={action} aria-busy={busy ? true : undefined} title={action}>
        <PlatformLogo platform={platform} />
        <span className="export-publish-name">{name}</span>
        {busy && <span className="export-publish-busy"><Spinner size={12} label="Working" /> {busy}</span>}
      </button>
      {children}
    </div>
  );
}
